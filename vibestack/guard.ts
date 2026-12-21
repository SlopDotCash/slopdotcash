import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** A tool call an agent host is about to make, as its PreToolUse hook receives it. */
export interface ToolCall {
  tool: string;
  filePath?: string;
  command?: string;
  cwd: string;
}

/** What the guard says: nothing, a refusal, or a question for the user, each with the reason the agent is shown. */
export type Verdict = { kind: "allow" } | { kind: "deny" | "ask"; reason: string };

const ALLOW: Verdict = { kind: "allow" };

/** The directories and files the tools own: an edit there is undone by the next run, or makes a check pass that should not. */
const OWNED = [
  { test: (parts: string[], at: (i: number) => string) => parts.some((part, i) => part === "gen" && !parts.slice(0, i).includes("fixtures") && fs.existsSync(path.join(at(i), "package.json"))), what: "gen/ is generated from the spec: change the spec or src/ and run pnpm gen" },
  { test: (parts: string[]) => parts.includes(".spec-cache"), what: ".spec-cache/ is the tools' cache" },
  { test: (parts: string[]) => parts.includes(".studio"), what: ".studio/ is Studio's state" },
  { test: (parts: string[]) => parts.at(-1) === "lock.json" && parts.at(-2) === "spec", what: "spec/lock.json is written by pnpm check and pnpm accept" },
  { test: (parts: string[]) => parts.at(-1) === "lemmascript.json", what: "a lemmascript.json is ignored by the proof stage; the tools configure LemmaScript" },
] as const;

/** Where a new Markdown file may go: spec trees, skills, prototypes and fixtures are inputs, not documents. */
const MARKDOWN_HOMES = new Set(["spec", "std", "skills", "prototype", "fixtures", "node_modules"]);

const ROOT_MARKERS = [".git", "pnpm-workspace.yaml"];

/** The project a path belongs to: the nearest directory above it holding a git checkout or a pnpm workspace. */
function projectOf(file: string): string | undefined {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (ROOT_MARKERS.some((marker) => fs.existsSync(path.join(dir, marker)))) return dir;
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** Why the tools own this file, if they do. */
export function ownedReason(file: string): string | undefined {
  const root = projectOf(file);
  if (!root) return undefined;
  const parts = path.relative(root, file).split(path.sep);
  if (parts[0] === ".." || parts.includes("node_modules")) return undefined;
  const at = (i: number) => path.join(root, ...parts.slice(0, i));
  return OWNED.find(({ test }) => test(parts, at))?.what;
}

/** Whether writing this file would add a Markdown document that is not spec, skill, prototype or fixture input. */
export function isNewDocument(file: string): boolean {
  if (!/\.mdx?$/i.test(file) || fs.existsSync(file)) return false;
  const root = projectOf(file);
  if (!root) return false;
  const parts = path.relative(root, file).split(path.sep);
  return parts[0] !== ".." && !parts.slice(0, -1).some((part) => MARKDOWN_HOMES.has(part) || part.startsWith("."));
}

/** Where the single-quoted string opening at `i` closes. */
const endOfSingle = (s: string, i: number) => { const close = s.indexOf("'", i + 1); return close === -1 ? s.length : close; };

/** Where the backticks opening at `i` close, past escaped characters. */
function endOfBackticks(s: string, i: number): number {
  for (let j = i + 1; j < s.length; j++) { if (s[j] === "\\") j++; else if (s[j] === "`") return j; }
  return s.length;
}

/** Where the double-quoted string opening at `i` closes, past escaped characters, `$(…)` and backticks. */
function endOfDouble(s: string, i: number): number {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === '"') return j;
    else if (s[j] === "$" && s[j + 1] === "(") j = endOfSubstitution(s, j + 1);
    else if (s[j] === "`") j = endOfBackticks(s, j);
  }
  return s.length;
}

/** Where the line after `at` that holds only `tag` ends: the end of a heredoc's body. */
function endOfHeredoc(s: string, at: number, tag: string): number {
  for (;;) {
    const eol = s.indexOf("\n", at);
    const line = s.slice(at, eol === -1 ? s.length : eol);
    if (line.replace(/^\t+/, "") === tag || eol === -1) return eol === -1 ? s.length : eol;
    at = eol + 1;
  }
}

/** Where the `$(…)` whose parenthesis opens at `i` closes, past quotes, nested parentheses and heredoc bodies. */
function endOfSubstitution(s: string, i: number): number {
  let depth = 0;
  const heredocs: string[] = [];
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") j++;
    else if (c === "'") j = endOfSingle(s, j);
    else if (c === '"') j = endOfDouble(s, j);
    else if (c === "`") j = endOfBackticks(s, j);
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return j;
    else if (c === "<" && s[j + 1] === "<" && s[j + 2] !== "<") {
      const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(s.slice(j));
      if (tag) { heredocs.push(tag[2]!); j += tag[0].length - 1; }
    } else if (c === "\n" && heredocs.length) {
      for (const tag of heredocs.splice(0)) j = endOfHeredoc(s, j + 1, tag);
    }
  }
  return s.length;
}

/**
 * Words that run the command after them: each wrapper's options that take the next word as their value, and whether it
 * takes options at all. Keywords such as `then` take none; `--` ends any wrapper's options.
 */
const WRAPPERS: Record<string, { options: boolean; values: Set<string>; letters: string }> = {
  env: { options: true, values: new Set(["--unset", "--chdir", "--split-string"]), letters: "uCS" },
  sudo: { options: true, values: new Set(["--user", "--group", "--prompt", "--host", "--chdir", "--other-user", "--role", "--type"]), letters: "ugphCUrtD" },
  nice: { options: true, values: new Set(["--adjustment"]), letters: "n" },
  exec: { options: true, values: new Set(), letters: "a" },
  ...Object.fromEntries(["command", "time", "nohup"].map((name) => [name, { options: true, values: new Set<string>(), letters: "" }])),
  ...Object.fromEntries(["!", "then", "do", "else", "elif", "if", "while", "until", "{"].map((name) => [name, { options: false, values: new Set<string>(), letters: "" }])),
};

/**
 * Whether a wrapper's option takes the next word as its value, read as getopt reads it: a long option it names, or a
 * cluster of short ones whose first letter that takes a value is its last, since one before that takes the rest of the
 * cluster (`-uroot`).
 */
const takesValue = (option: string, { values, letters }: { values: Set<string>; letters: string }) => {
  if (option.startsWith("--")) return values.has(option);
  const first = [...option.slice(1)].findIndex((letter) => letters.includes(letter));
  return first !== -1 && first === option.length - 2;
};

/** A simple command as it runs: leading assignments, wrappers such as `sudo`, `/usr/bin/env` and `time -p`, and keywords such as `then` taken off, and a path verb (`/bin/rm`) by its name. */
export function simple(words: string[]): string[] {
  let at = 0;
  for (;;) {
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { at++; continue; }
    const wrapper = Object.hasOwn(WRAPPERS, path.basename(words[at] ?? "")) ? WRAPPERS[path.basename(words[at]!)]! : undefined;
    if (!wrapper) break;
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      if (takesValue(word, wrapper)) at++;
    }
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
export interface Segment { words: string[]; dir: string; writes: string[] }

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, heredocs: string[] = [];
  const subshells: string[] = [];
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else words.push(word);
    }
    word = ""; quoted = false;
  };
  const endSegment = () => {
    endWord();
    words = simple(words);
    if (words.length || writes.length) out.push({ words, dir, writes });
    if (words[0] === "cd") {
      let operand: string | undefined;
      for (let at = 1; at < words.length; at++) {
        if (words[at] === "--") { operand = words[at + 1]; break; }
        if (/^-[LPe@]+$/.test(words[at]!)) continue;
        operand = words[at];
        break;
      }
      const target = operand === undefined ? os.homedir() : operand.replace(/^~(?=$|\/)/, os.homedir());
      if (!/[$`]/.test(target) && target !== "-") dir = path.resolve(dir, target);
    }
    words = []; writes = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (c === "\\" && i + 1 < command.length) { word += command[++i]; continue; }
    if (c === "'" || c === '"') {
      const close = c === "'" ? endOfSingle(command, i) : endOfDouble(command, i);
      const body = command.slice(i + 1, close);
      word += c === '"' ? body.replace(/\\(["\\$`])/g, "$1") : body;
      quoted = true;
      i = close;
      continue;
    }
    if (c === "`" || (c === "$" && command[i + 1] === "(")) {
      const close = c === "`" ? endOfBackticks(command, i) : endOfSubstitution(command, i + 1);
      word += command.slice(i, close + 1);
      i = close;
      continue;
    }
    if (c === "<" && command[i + 1] === "<" && command[i + 2] !== "<") {
      endWord();
      const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(command.slice(i));
      if (tag) { heredocs.push(tag[2]!); i += tag[0].length - 1; }
      continue;
    }
    if (c === ">") {
      if (/^\d+$/.test(word) || word === "&") word = "";
      endWord();
      if (command[i + 1] === ">") i++;
      if (command[i + 1] === "&") {
        let at = i + 2;
        while (command[at] === " " || command[at] === "\t") at++;
        let end = at;
        if (command[end] === "-") end++;
        else {
          while (/\d/.test(command[end] ?? "")) end++;
          if (end > at && command[end] === "-") end++;
        }
        if (end > at && /[\s;|&)]/.test(command[end] ?? " ")) { i = end - 1; continue; }
        i++;
      }
      redirect = true;
      continue;
    }
    if (c === "\n" || c === ";" || c === "|" || (c === "&" && command[i + 1] !== ">")) {
      endSegment();
      if (c === "&" && command[i + 1] === "&") i++;
      if (c === "|" && (command[i + 1] === "|" || command[i + 1] === "&")) i++;
      if (c === "\n" && heredocs.length) {
        for (const tag of heredocs) i = endOfHeredoc(command, i + 1, tag);
        heredocs = [];
      }
      continue;
    }
    if (c === "(" && word === "" && !quoted) { endSegment(); subshells.push(dir); continue; }
    if (c === ")" && subshells.length) { endSegment(); dir = subshells.pop()!; continue; }
    if (c === " " || c === "\t") { endWord(); continue; }
    if (c === "#" && word === "" && !quoted && !redirect) {
      while (i + 1 < command.length && command[i + 1] !== "\n") i++;
      continue;
    }
    word += c;
  }
  endSegment();
  return out;
}

/** A package runner's options that take the next word as their value. */
const RUNNER_VALUES = new Set(["--filter", "-F", "--filter-prod", "-C", "--dir", "--prefix", "--workspace", "--cwd"]);

/**
 * A segment's command with a package runner taken off its front: `pnpm exec vibestack accept` and
 * `pnpm --filter app accept` (the project's `accept` script runs `spec accept`) are `vibestack accept` and `spec accept`.
 */
const command = (words: string[]) => {
  let at = 0;
  if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(words[at] ?? "")) {
    for (at++; words[at]?.startsWith("-"); at++) if (RUNNER_VALUES.has(words[at]!)) at++;
    if (/^(?:exec|dlx|run|run-script|x)$/.test(words[at] ?? "")) at++;
    if (words[at] === "accept") return ["spec", ...words.slice(at)];
  }
  if (words[at] === "node" && /(?:^|\/)spec\.[jt]s$/.test(words[at + 1] ?? "")) return ["spec", ...words.slice(at + 2)];
  if (/^spec\.[jt]s$/.test(words[at] ?? "")) return ["spec", ...words.slice(at + 1)];
  return words.slice(at);
};

/** Whether a sed or perl option edits its files in place: `-i`, `-i.bak`, `-pi`, `--in-place`, not perl's `-M…`, `-I…` or `-e`. */
const inPlace = (word: string) => /^--in-place(?:=|$)/.test(word) || /^-(?![MIe])[a-zA-Z]*i/.test(word);

interface BuildSub {
  files?: string[];
  outLong?: string[];
  outShort?: string;
  multiOut?: string[];
  overrideWith?: string[];
  operandDir?: number;
  colonShort?: string;
  unlessLong?: string[];
  operandParent?: number;
  operandFallback?: number[];
  stripFileUrl?: boolean;
  minOperands?: number;
  suppressShorts?: string;
  suppressWords?: string[];
  suppressSubs?: string[];
  unlessShorts?: string;
  filesUnlessLong?: string[];
  filesUnlessShorts?: string;
  filesUnlessOperands?: boolean;
  operandFile?: number;
  operandLast?: boolean;
  operandFileSkipOps?: boolean;
  extractOps?: boolean;
  suppressFirstOperandOps?: string;
  operandUnlessExplicit?: boolean;
  slashOut?: string[];
  requireLong?: string[];
  derived?: { flag?: string; words?: string[]; ext?: string; strip?: boolean; sourceDir?: boolean; lastSegment?: boolean; only?: string[]; single?: boolean };
  derivedUnlessExplicit?: boolean;
  derivedUnlessNames?: string[];
  derivedUnlessLong?: string[];
  derivedFallback?: string[];
  operandDirUnlessLong?: string[];
}

interface BuildSpec {
  subs: Record<string, BuildSub>;
  multiOut?: string[];
  valueShorts?: string;
  multiValues?: string[];
  knownFlags?: string[];
}

const buildTable = (spec: BuildSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const BUILD: Record<string, BuildSpec> = Object.assign(Object.create(null), {
  ...buildTable({"subs":{"":{"files":["a.out"],"outShort":"o","overrideWith":["o"],"minOperands":1,"suppressShorts":"ES","suppressWords":["-fsyntax-only","--syntax-only","-M","-MM","-print-prog-name","-dumpmachine","-dumpversion","-print-search-dirs","--analyze"],"derived":{"flag":"c","ext":".o","strip":true,"only":["c","cc","cpp","cxx","c++","m","mm","s","i","ii"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["o"]}},"valueShorts":"ILlDUxWfmBbVA","multiOut":["MF"],"multiValues":["isystem","idirafter","imacros","include","framework","arch","target","sysroot","gcc-toolchain","resource-dir","plugin","specs","Xclang","Xlinker","Xassembler","Xpreprocessor","Xcompiler","Xptxas","Xcudafe","Xfatbin","mllvm","analyzer-output","serialize-diagnostics","gencode","ccbin","cudart","MT","MQ"],"knownFlags":["-coverage","-export-dynamic","-export-all-symbols","-shared","-static","-pie","-no-pie","-pthread","-rdynamic","-pipe","-ansi","-pedantic"]}, ["gcc", "g++", "cc", "c++", "clang", "clang++", "tcc", "icx", "icpx", "icc", "icpc", "nvcc", "hipcc", "patscc"]),
  ...buildTable({"subs":{"":{"files":["a.out"],"outShort":"o","overrideWith":["o"],"minOperands":1,"suppressShorts":"ES","suppressWords":["-fsyntax-only","--syntax-only","-M","-MM","-print-prog-name","-dumpmachine","-dumpversion","-print-search-dirs","--analyze"],"derived":{"flag":"c","ext":".o","strip":true,"only":["c","cc","cpp","cxx","c++","m","mm","s","i","ii"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["o"]}},"valueShorts":"ILlDUxWfmBbVA","multiOut":["MF"],"multiValues":["isystem","idirafter","imacros","include","framework","arch","target","sysroot","gcc-toolchain","resource-dir","plugin","specs","Xclang","Xlinker","Xassembler","Xpreprocessor","Xcompiler","Xptxas","Xcudafe","Xfatbin","mllvm","analyzer-output","serialize-diagnostics","gencode","ccbin","cudart","MT","MQ"],"knownFlags":["-coverage","-export-dynamic","-export-all-symbols","-shared","-static","-pie","-no-pie","-pthread","-rdynamic","-pipe","-ansi","-pedantic"]}, ["zig cc", "zig c++"]),
  "gdc": {"subs":{"":{"files":["a.out"],"outShort":"o","overrideWith":["o"],"minOperands":1,"suppressShorts":"ES","suppressWords":["-fsyntax-only","--syntax-only","-M","-MM","-print-prog-name","-dumpmachine","-dumpversion","-print-search-dirs","--analyze"],"derived":{"flag":"c","ext":".o","strip":true,"only":["d"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["o"]}},"valueShorts":"ILlDUxWfmBbVA","multiOut":["MF"],"multiValues":["isystem","idirafter","imacros","include","framework","arch","target","sysroot","gcc-toolchain","resource-dir","plugin","specs","Xclang","Xlinker","Xassembler","Xpreprocessor","Xcompiler","Xptxas","Xcudafe","Xfatbin","mllvm","analyzer-output","serialize-diagnostics","gencode","ccbin","cudart","MT","MQ"],"knownFlags":["-coverage","-export-dynamic","-export-all-symbols","-shared","-static","-pie","-no-pie","-pthread","-rdynamic","-pipe","-ansi","-pedantic"]},
  ...buildTable({"subs":{"":{"files":["a.out"],"outShort":"o","overrideWith":["o"],"minOperands":1,"suppressShorts":"ES","suppressWords":["-fsyntax-only","--syntax-only","-M","-MM","-print-prog-name","-dumpmachine","-dumpversion","-print-search-dirs","--analyze"],"derived":{"flag":"c","ext":".o","strip":true,"only":["f","for","f90","f95","f03","f08","F","F90"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["o"]}},"valueShorts":"ILlDUxWfmBbVA","multiOut":["MF"],"multiValues":["isystem","idirafter","imacros","include","framework","arch","target","sysroot","gcc-toolchain","resource-dir","plugin","specs","Xclang","Xlinker","Xassembler","Xpreprocessor","Xcompiler","Xptxas","Xcudafe","Xfatbin","mllvm","analyzer-output","serialize-diagnostics","gencode","ccbin","cudart","MT","MQ"],"knownFlags":["-coverage","-export-dynamic","-export-all-symbols","-shared","-static","-pie","-no-pie","-pthread","-rdynamic","-pipe","-ansi","-pedantic"]}, ["gfortran", "flang", "ifort", "ifx"]),
  "emcc": {"subs":{"":{"files":["a.out.js"],"outShort":"o","overrideWith":["o"],"minOperands":1,"suppressShorts":"ES","suppressWords":["-fsyntax-only","--syntax-only","-M","-MM","-print-prog-name","-dumpmachine","-dumpversion","-print-search-dirs","--analyze"],"derived":{"flag":"c","ext":".o","strip":true,"only":["c","cc","cpp","cxx","c++"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["o"]}},"valueShorts":"ILlDUxWfmBbVA","multiOut":["MF"],"multiValues":["isystem","idirafter","imacros","include","framework","arch","target","sysroot","gcc-toolchain","resource-dir","plugin","specs","Xclang","Xlinker","Xassembler","Xpreprocessor","Xcompiler","Xptxas","Xcudafe","Xfatbin","mllvm","analyzer-output","serialize-diagnostics","gencode","ccbin","cudart","MT","MQ"],"knownFlags":["-coverage","-export-dynamic","-export-all-symbols","-shared","-static","-pie","-no-pie","-pthread","-rdynamic","-pipe","-ansi","-pedantic"]},
  ...buildTable({"subs":{"":{"outLong":["output"],"outShort":"o","minOperands":1,"suppressWords":["-v","--verbose-version"]}},"valueShorts":"LlAueyYhmTzbB","multiOut":["Map"],"multiValues":["soname","rpath","init","fini","plugin","sysroot","oformat","emulation","entry","undefined","script","version-script","dynamic-linker","export-dynamic-symbol","export-dynamic-symbol-list","exclude-libs","exclude-symbols","filter","auxiliary","retain-symbols-file","section-start","Tbss","Tdata","Ttext","Ttext-segment","image-base","out-implib","output-def","stack","heap","subsystem","major-image-version","minor-image-version","major-os-version","minor-os-version","major-subsystem-version","minor-subsystem-version","file-alignment","section-alignment","tsaware","nxcompat","dynamicbase","high-entropy-va","forceinteg","guard-cf","guard-longjmp","guard-ehcont","guard-ehcont-table","guard-ehcont-table-size","guard-ehcont-table-entry-size","guard-ehcont-table-entry-count"]}, ["ld", "ld.lld", "ld.gold", "mold", "gold", "wasm-ld"]),
  "ld64.lld": {"subs":{"":{"outShort":"o","minOperands":1}},"valueShorts":"LlF","multiValues":["arch","syslibroot","framework","dead_strip","exported_symbols_list","unexported_symbols_list","install_name","compatibility_version","current_version","rpath","dylib","bundle","execute","segaddr","pagezero_size","all_load","force_load","weak_library","reexport_library","sub_library","sub_umbrella","umbrella","exported_symbol","unexported_symbol","multiply_defined","undefined","bind_at_load","prebind","seg1addr","segs_read_only_addr","segs_read_write_addr","segprot","sectcreate","sectalign","sectobjectsymbols","exported_symbols_order","order_file","exported_symbols_list","unexported_symbols_list","dead_strip_dylibs","no_dead_strip_inits_and_terms","keep_private_externs","export_dynamic","dylib_install_name","dylib_compatibility_version","dylib_current_version","multiply_defined_unused","twolevel_namespace","flat_namespace","headerpad_max_install_names","headerpad","max_headerpad","install_name","compatibility_version","current_version","rpath","dylib","bundle","execute","segaddr","pagezero_size","all_load","force_load","weak_library","reexport_library","sub_library","sub_umbrella","umbrella","exported_symbol","unexported_symbol","multiply_defined","undefined","bind_at_load","prebind","seg1addr","segs_read_only_addr","segs_read_write_addr","segprot","sectcreate","sectalign","sectobjectsymbols","exported_symbols_order","order_file"]},
  ...buildTable({"subs":{"":{"operandFileSkipOps":true,"extractOps":true,"suppressFirstOperandOps":"tp","minOperands":2}}}, ["ar", "llvm-ar"]),
  ...buildTable({"subs":{"":{"operandFile":0,"minOperands":1}}}, ["ranlib", "llvm-ranlib"]),
  ...buildTable({"subs":{"":{"outShort":"o","operandFile":0,"operandUnlessExplicit":true,"minOperands":1,"suppressWords":["--help","--version"]}},"valueShorts":"KNRxX","multiValues":["keep-symbol","remove-section","only-keep-debug","strip-symbol","strip-unneeded-symbol","wildcard","regex","preserve-dates","enable-deterministic-archives","disable-deterministic-archives","plugin","target","output-target","input-target","binary-architecture","adjust-section-vma","adjust-start","adjust-vma","add-section","add-symbol","change-section-vma","change-section-address","change-section-lma","change-start","change-addresses","change-warnings","set-section-flags","set-section-alignment","set-start","keep-section","remove-relocations","keep-file-symbols","localize-hidden","localize-symbol","localize-symbols","globalize-symbol","globalize-symbols","keep-global-symbol","keep-global-symbols","weaken-symbol","weaken-symbols","redefine-symbol","redefine-syms","strip-section-headers","strip-dwo","strip-all","strip-debug","strip-unneeded","strip-symbol","strip-symbols","strip-unneeded-symbol","strip-unneeded-symbols","only-keep-debug","keep-symbol","keep-symbols","remove-section","remove-sections","wildcard","regex","preserve-dates","enable-deterministic-archives","disable-deterministic-archives","plugin","target","output-target","input-target","binary-architecture"]}, ["strip", "llvm-strip"]),
  ...buildTable({"subs":{"":{"operandLast":true,"minOperands":2}},"valueShorts":"OIFBb","multiValues":["output-target","input-target","binary-architecture","adjust-section-vma","adjust-start","adjust-vma","add-section","add-symbol","change-section-vma","change-section-address","change-section-lma","change-start","change-addresses","change-warnings","set-section-flags","set-section-alignment","set-start","keep-section","remove-relocations","keep-file-symbols","localize-hidden","localize-symbol","localize-symbols","globalize-symbol","globalize-symbols","keep-global-symbol","keep-global-symbols","weaken-symbol","weaken-symbols","redefine-symbol","redefine-syms","strip-section-headers","strip-dwo","strip-all","strip-debug","strip-unneeded","strip-symbol","strip-symbols","strip-unneeded-symbol","strip-unneeded-symbols","only-keep-debug","keep-symbol","keep-symbols","remove-section","remove-sections","wildcard","regex","preserve-dates","enable-deterministic-archives","disable-deterministic-archives","plugin","target","output-target","input-target","binary-architecture","only-section","remove-section","keep-section","add-section","dump-section","extract-section","extract-dwo","extract-symbol","extract-symbols","extract-unneeded-symbol","extract-unneeded-symbols","only-keep-debug","keep-symbol","keep-symbols","remove-section","remove-sections","wildcard","regex","preserve-dates","enable-deterministic-archives","disable-deterministic-archives","plugin","target","output-target","input-target","binary-architecture"]}, ["objcopy", "llvm-objcopy"]),
  "patchelf": {"subs":{"":{"operandLast":true,"minOperands":1,"suppressWords":["--print-rpath","--print-soname","--print-needed","--print-interpreter","--print-execstack"]}},"multiValues":["set-rpath","add-rpath","remove-rpath","replace-needed","add-needed","remove-needed","set-soname","set-interpreter","set-execstack","clear-execstack","set-os-abi","set-abi-version","set-abi-flags","set-abi-flags-value","set-abi-flags-mask","set-abi-flags-shift","set-abi-flags-mask-value","set-abi-flags-shift-value","output","page-size","debug","version","help"]},
  "codesign": {"subs":{"":{"operandLast":true,"minOperands":1,"suppressWords":["-d","--display","--verify","-v","--verbose","--help","-h"]}},"valueShorts":"s","multiValues":["sign","entitlements","options","timestamp","identifier","prefix","requirements","resource-rules","keychain","digest-algorithm","generate-entitlement-der","generate-requirement-der","generate-allowlist-der","generate-allowlist","generate-requirement","generate-entitlement","generate-allowlist-der","generate-requirement-der","generate-entitlement-der"]},
  "install_name_tool": {"subs":{"":{"operandLast":true,"minOperands":1}},"multiValues":["id","change","add_rpath","rpath","delete_rpath","install_name","compatibility_version","current_version","add_rpath","delete_rpath","rpath","id","change"]},
  "dsymutil": {"subs":{"":{"outShort":"o","minOperands":1}},"valueShorts":"f","multiValues":["arch","toolchain","symbol-map","object-prefix-map","oso-prepend-path","build-variant-suffix","threads"]},
  "lipo": {"subs":{"":{"outLong":["output"],"minOperands":1}},"multiValues":["create","thin","arch","extract","remove","replace","segalign","info","detailed_info","verify_arch","output","create","thin","arch","extract","remove","replace","segalign"]},
  "windres": {"subs":{"":{"outShort":"o"}},"valueShorts":"iOJFDLU","multiValues":["input-format","output-format","preprocessor","preprocessor-arg","include-dir","define","undefine","language","target","codepage","use-temp-file","no-use-temp-file","verbose","help","version"]},
  ...buildTable({"subs":{"":{"slashOut":["/fo:","-fo:","/fo","-fo","/Fo:","-Fo:","/Fo","-Fo"],"minOperands":1}}}, ["llvm-rc", "rc"]),
  ...buildTable({"subs":{"":{"slashOut":["/Fe:","-Fe:","/Fe","-Fe","/Fo:","-Fo:","/Fo","-Fo","/Fd:","-Fd:","/Fd","-Fd","/OUT:","-OUT:","/out:","-out:"],"minOperands":1,"suppressWords":["/E","/EP","/P","/Zs","-E","-EP","-P","-Zs","/?","/help","-help","--help"],"derived":{"words":["/c","-c"],"ext":".obj","strip":true,"only":["c","cc","cpp","cxx"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["/Fe:","-Fe:","/Fe","-Fe","/Fo:","-Fo:","/Fo","-Fo","/OUT:","-OUT:","/out:","-out:"]}}}, ["cl", "clang-cl"]),
  "link": {"subs":{"":{"slashOut":["/OUT:","-OUT:","/out:","-out:","/PDB:","-PDB:","/IMPLIB:","-IMPLIB:","/MAP:","-MAP:"],"minOperands":1}}},
  "lib": {"subs":{"":{"slashOut":["/OUT:","-OUT:","/out:","-out:"],"minOperands":1}}},
  ...buildTable({"subs":{"":{"slashOut":["/out:","-out:","--out:","/doc:","-doc:","--doc:","/generatedfilesout:","-generatedfilesout:","--generatedfilesout:"],"minOperands":1}}}, ["csc", "mcs", "fsc"]),
  "dotnet": {"subs":{"build":{"files":["bin","obj"],"outLong":["output","artifacts-path"],"outShort":"o","overrideWith":["output","artifacts-path","o"],"filesUnlessLong":["project"],"filesUnlessOperands":true},"publish":{"files":["bin","obj"],"outLong":["output","artifacts-path"],"outShort":"o","overrideWith":["output","artifacts-path","o"],"filesUnlessLong":["project"],"filesUnlessOperands":true},"pack":{"files":["bin"],"outLong":["output","artifacts-path"],"outShort":"o","overrideWith":["output","artifacts-path","o"],"filesUnlessLong":["project"],"filesUnlessOperands":true}},"valueShorts":"cfrp"},
  ...buildTable({"subs":{"":{"files":["bin","obj"],"slashOut":["/p:OutputPath=","-p:OutputPath=","/property:OutputPath=","-property:OutputPath=","/p:OutDir=","-p:OutDir=","/bl:","-bl:","/binaryLogger:","-binaryLogger:"],"filesUnlessOperands":true,"suppressWords":["/version","-version","/help","-help","/?","-?"]}},"valueShorts":"tpvmnr"}, ["msbuild", "xbuild"]),
  "nuget": {"subs":{"pack":{"files":["."],"multiOut":["OutputDirectory"],"overrideWith":["OutputDirectory"]}},"multiValues":["Version","Exclude","Properties","BasePath","MinClientVersion","Verbosity","ConfigFile"]},
  "choco": {"subs":{"pack":{"files":["."],"outLong":["output-directory"],"overrideWith":["output-directory"]}}},
  "rustc": {"subs":{"":{"outLong":["out-dir"],"outShort":"o","minOperands":1,"derived":{"strip":true,"only":["rs"],"single":true},"derivedUnlessExplicit":true,"derivedUnlessLong":["emit","crate-type"]}},"valueShorts":"LlCZAWDF"},
  "cargo": {"subs":{"build":{"files":["target"],"outLong":["target-dir"],"overrideWith":["target-dir"],"filesUnlessLong":["manifest-path"]},"check":{"files":["target"],"outLong":["target-dir"],"overrideWith":["target-dir"],"filesUnlessLong":["manifest-path"]},"run":{"files":["target"],"outLong":["target-dir"],"overrideWith":["target-dir"],"filesUnlessLong":["manifest-path"]},"package":{"files":["target/package"],"outLong":["target-dir"],"overrideWith":["target-dir"],"filesUnlessLong":["manifest-path"]}},"valueShorts":"pjZ"},
  "cargo tauri": {"subs":{"build":{"files":["src-tauri/target"]}}},
  "go": {"subs":{"build":{"outShort":"o","derived":{"lastSegment":true,"strip":false,"single":true},"derivedUnlessExplicit":true,"derivedUnlessLong":["buildmode"],"derivedFallback":["."],"unlessShorts":"C","suppressShorts":"n"}},"multiValues":["tags","ldflags","gcflags","asmflags","compiler","gccgoflags","mod","modfile","overlay","pkgdir","exec","toolexec","workfile","coverpkg","covermode","buildmode","trimpath","lang","goversion","buildid","importcfg","embedcfg","coveragecfg","spectre","race","msan","asan","shared","dynlink","linkshared","complete","nolocalimports","pack","std","live","wb","d","W","c","k","p","I","D","o"]},
  "go tool": {"subs":{"compile":{"outShort":"o","minOperands":1},"link":{"outShort":"o","minOperands":1},"asm":{"outShort":"o","minOperands":1},"pack":{"operandFileSkipOps":true,"minOperands":2}},"valueShorts":"IDpk","multiValues":["trimpath","lang","goversion","buildid","importcfg","embedcfg","coveragecfg","spectre"]},
  "tinygo": {"subs":{"build":{"outShort":"o","minOperands":1}},"valueShorts":""},
  "gopherjs": {"subs":{"build":{"outShort":"o","minOperands":1}}},
  "javac": {"subs":{"":{"outShort":"dsh","minOperands":1,"derived":{"ext":".class","strip":true,"sourceDir":true,"only":["java"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["d"]}},"valueShorts":"AJ","multiValues":["cp","classpath","sourcepath","bootclasspath","extdirs","endorseddirs","processorpath","processor","encoding","source","target","release","profile","implicit","proc","module","module-path","module-source-path","add-modules","limit-modules","add-exports","add-reads","patch-module","system","upgrade-module-path","annotationpath","default-module-for-created-files","Xlint","Xmaxerrs","Xmaxwarns","Xprefer","Xpkginfo","Xplugin"],"multiOut":["Xstdout"]},
  "kotlinc": {"subs":{"":{"outShort":"d","minOperands":1}},"valueShorts":"P","multiValues":["cp","classpath","module-name","jvm-target","api-version","language-version","opt-in","X","kotlin-home","jdk-home","java-parameters","multi-platform","expect-actual-classes","include-runtime","no-stdlib","no-reflect","progressive","script"]},
  "scalac": {"subs":{"":{"outShort":"d","minOperands":1}},"multiValues":["cp","classpath","sourcepath","encoding","release","target","bootclasspath","extdirs","endorseddirs","processorpath","processor","module","module-path","add-modules","limit-modules","X","Y","opt","language","feature","unchecked","deprecation","explaintypes","print","verbose","nowarn","optimise","optimize","g","profile","missing-dependency","source","indent","old-syntax","new-syntax","explicit-nulls","safe-init","capture-checking","erased-terms","experimental","preview"]},
  "groovyc": {"subs":{"":{"outShort":"d","multiOut":["stubdir"],"minOperands":1}},"valueShorts":"F","multiValues":["cp","classpath","encoding","configscript","indy","jointCompilation","stubdir","verbose","help","version"]},
  "jar": {"subs":{"":{"outLong":["file"],"operandFileSkipOps":true,"extractOps":true,"suppressFirstOperandOps":"t","operandUnlessExplicit":true,"minOperands":1}},"valueShorts":"Cem"},
  "jpackage": {"subs":{"":{"outLong":["dest"]}}},
  "jlink": {"subs":{"":{"outLong":["output","save-opts"]}}},
  "jmod": {"subs":{"create":{"operandLast":true,"minOperands":1}}},
  "native-image": {"subs":{"":{"outShort":"o"}},"valueShorts":"H","multiValues":["jar","cp","classpath","march","mtune","mcpu","shared","static","libc","no-fallback","allow-incomplete-classpath","report-unsupported-elements-at-runtime","initialize-at-build-time","initialize-at-run-time","trace-class-initialization","features","enable-http","enable-https","enable-url-protocols","enable-all-security-services","install-exit-handlers","native-compiler-options","verbose","diagnostics-mode","color","parallelism","gc","pgo","pgo-instrument"]},
  ...buildTable({"subs":{"bootstrap":{"outShort":"o","minOperands":1}}}, ["coursier", "cs"]),
  "scala-cli": {"subs":{"package":{"outShort":"o","minOperands":1},"compile":{"files":[".scala-build"]}}},
  "lein": {"subs":{"uberjar":{"files":["target"]},"jar":{"files":["target"]},"compile":{"files":["target"]}}},
  "boot": {"subs":{"build":{"outShort":"d"}}},
  "ant": {"subs":{"compile":{"files":["build"],"filesUnlessShorts":"f"},"jar":{"files":["build"],"filesUnlessShorts":"f"},"war":{"files":["build"],"filesUnlessShorts":"f"},"dist":{"files":["build"],"filesUnlessShorts":"f"},"build":{"files":["build"],"filesUnlessShorts":"f"}},"valueShorts":"fDs","multiValues":["lib","listener","logger","propertyfile","inputhandler","find","buildfile","file","logfile","diagnostics","projecthelp","verbose","debug","quiet","emacs","keep-going","autoproxy","noinput"],"knownFlags":["-diagnostics","-projecthelp","-p","-verbose","-v","-debug","-d","-quiet","-q","-emacs","-e","-keep-going","-k","-autoproxy","-noinput"]},
  ...buildTable({"subs":{"build":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"assemble":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"jar":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"war":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"bootJar":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"shadowJar":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"distZip":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"distTar":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"installDist":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"bundleRelease":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"assembleRelease":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"assembleDebug":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"bundleDebug":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"classes":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"compileJava":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"compileKotlin":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"compileGroovy":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"},"compileScala":{"files":["build"],"filesUnlessLong":["project-dir"],"filesUnlessShorts":"pbc"}},"valueShorts":"pbcDgI","multiValues":["project-dir","build-file","settings-file","init-script","gradle-user-home","project-cache-dir","configuration","task","exclude-task","console","warning-mode","max-workers","priority","offline","refresh-dependencies","rerun-tasks","parallel","configure-on-demand","daemon","no-daemon","foreground","stop","status","continuous","watch-fs","no-watch-fs","build-cache","no-build-cache","configuration-cache","no-configuration-cache","configuration-cache-problems","configuration-cache-parallel","configuration-cache-max-problems","configuration-cache-reuse","configuration-cache-no-reuse","configuration-cache-debug","configuration-cache-quiet","configuration-cache-verbose","configuration-cache-info","configuration-cache-warn","configuration-cache-error","configuration-cache-fail","configuration-cache-ignore","configuration-cache-report","configuration-cache-report-dir","configuration-cache-report-file"]}, ["gradle", "gradlew"]),
  ...buildTable({"subs":{"package":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"install":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"deploy":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"compile":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"jar:jar":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"war:war":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"assembly:single":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"shade:shade":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"spring-boot:repackage":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"compiler:compile":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"},"resources:resources":{"files":["target"],"filesUnlessLong":["file"],"filesUnlessShorts":"f"}},"valueShorts":"fD","multiValues":["file","define","activate-profiles","also-make","also-make-dependents","batch-mode","builder","check-plugin-updates","color","debug","define","encrypt-master-password","encrypt-password","errors","fail-at-end","fail-fast","fail-never","file","global-settings","global-toolchains","help","lax-checksums","legacy-local-repository","log-file","no-plugin-registry","no-plugin-updates","no-snapshot-updates","non-recursive","offline","projects","quiet","resume-from","settings","show-version","strict-checksums","threads","toolchains","update-plugins","update-snapshots","version","verbose","warn","warn-plugin-versions","also-make","also-make-dependents","batch-mode","builder","check-plugin-updates","color","debug","define","encrypt-master-password","encrypt-password","errors","fail-at-end","fail-fast","fail-never","file","global-settings","global-toolchains","help","lax-checksums","legacy-local-repository","log-file","no-plugin-registry","no-plugin-updates","no-snapshot-updates","non-recursive","offline","projects","quiet","resume-from","settings","show-version","strict-checksums","threads","toolchains","update-plugins","update-snapshots","version","verbose","warn","warn-plugin-versions"],"knownFlags":["-o","--offline","-U","--update-snapshots","-X","--debug","-e","--errors","-q","--quiet","-B","--batch-mode","-V","--show-version","-v","--version","-h","--help"]}, ["mvn", "mvnw"]),
  "sbt": {"subs":{"compile":{"files":["target"]},"package":{"files":["target"]},"assembly":{"files":["target"]},"publishLocal":{"files":["target"]},"universal:packageBin":{"files":["target"]},"docker:stage":{"files":["target"]},"stage":{"files":["target"]},"dist":{"files":["target"]}},"valueShorts":"DJ","multiValues":["sbt-dir","sbt-boot","ivy","mem","java-home","jvm-debug","script","supershell","batch","no-colors","client","server","debug-inc","verbose","help","version"]},
  "mill": {"subs":{"":{"files":["out"],"suppressSubs":["clean","shutdown","version","help"]}},"valueShorts":"jD"},
  ...buildTable({"subs":{"build":{"files":["bazel-bin"],"outLong":["output_base","disk_cache","repository_cache"],"filesUnlessLong":["symlink_prefix"],"minOperands":1},"run":{"files":["bazel-bin"],"outLong":["output_base","disk_cache","repository_cache"],"filesUnlessLong":["symlink_prefix"],"minOperands":1}},"valueShorts":"cj"}, ["bazel", "bazelisk"]),
  ...buildTable({"subs":{"build":{"files":["buck-out"],"minOperands":1},"run":{"files":["buck-out"],"minOperands":1}},"valueShorts":"c"}, ["buck2", "buck"]),
  "pants": {"subs":{"package":{"files":["dist"],"outLong":["distdir"],"overrideWith":["distdir"],"minOperands":1}}},
  ...buildTable({"subs":{"build":{"files":["plz-out"],"outLong":["out_dir"],"outShort":"o","overrideWith":["out_dir","o"],"minOperands":1}},"valueShorts":"pcv"}, ["please", "plz"]),
  "dune": {"subs":{"build":{"files":["_build"],"outLong":["build-dir"],"overrideWith":["build-dir"],"filesUnlessLong":["root"]},"install":{"files":["_build"],"outLong":["prefix","libdir","datadir","mandir","docdir","etcdir","sbindir","bindir"]}},"valueShorts":"j"},
  "cabal": {"subs":{"build":{"files":["dist-newstyle"],"outLong":["builddir","distdir"],"overrideWith":["builddir","distdir"],"filesUnlessLong":["project-dir","project-file"]},"v2-build":{"files":["dist-newstyle"],"outLong":["builddir","distdir"],"overrideWith":["builddir","distdir"],"filesUnlessLong":["project-dir","project-file"]},"new-build":{"files":["dist-newstyle"],"outLong":["builddir","distdir"],"overrideWith":["builddir","distdir"],"filesUnlessLong":["project-dir","project-file"]}}},
  "stack": {"subs":{"build":{"files":[".stack-work"],"outLong":["work-dir"],"overrideWith":["work-dir"],"filesUnlessLong":["stack-yaml"]}}},
  "mix": {"subs":{"compile":{"files":["_build"]},"escript.build":{"files":["_build"]},"release":{"files":["_build"]},"archive.build":{"files":["."]}}},
  "rebar3": {"subs":{"compile":{"files":["_build"]},"escriptize":{"files":["_build"]},"release":{"files":["_build"]},"tar":{"files":["_build"]}}},
  "gleam": {"subs":{"build":{"files":["build"]},"export":{"files":["build"],"outLong":["out"],"overrideWith":["out"]}}},
  "spago": {"subs":{"build":{"files":["output"],"outLong":["output"],"overrideWith":["output"]},"bundle":{"outLong":["outfile","out"]},"bundle-app":{"outLong":["outfile","out"]}}},
  "purs": {"subs":{"compile":{"files":["output"],"outLong":["output"],"overrideWith":["output"]}}},
  "rescript": {"subs":{"build":{"files":["lib"]}},"multiValues":["sourcedirs","bs-package-name","bs-package-output","with-deps","verbose","quiet","help","version","clean-first","incremental","install-deps","make-world","rebuild","watch"],"knownFlags":["-with-deps","-verbose","-quiet","-help","-version","-clean-first","-incremental","-install-deps","-make-world","-rebuild","-watch"]},
  "bsb": {"subs":{"":{"files":["lib"],"suppressWords":["-clean","-clean-world","-help","-version","-h","-v"]}},"multiValues":["sourcedirs","bs-package-name","bs-package-output"],"knownFlags":["-make-world","-install-deps","-rebuild","-watch","-verbose","-quiet"]},
  "elm": {"subs":{"make":{"files":["index.html"],"outLong":["output","docs"],"overrideWith":["output","docs"],"minOperands":1}}},
  "idris2": {"subs":{"":{"files":["build"],"outLong":["build-dir","output-dir"],"outShort":"o","overrideWith":["build-dir","output-dir","o"],"minOperands":1,"suppressWords":["--install","--install-with-src","--mkdoc","--list-packages","--list-modules","--info","--repl","--exec","--find-ipkg"]}}},
  "lake": {"subs":{"build":{"files":[".lake/build"],"filesUnlessLong":["dir"]}}},
  "coqc": {"subs":{"":{"outShort":"o","minOperands":1,"derived":{"ext":".vo","strip":true,"sourceDir":true,"only":["v"]},"derivedUnlessExplicit":true}},"valueShorts":"QRIw","knownFlags":["-verbose","-quiet","-help","-version","-config","-where","-where-prelude","-where-coqlib","-where-coqtop","-where-coqc","-where-coqdep","-where-coqdoc","-where-coqide"]},
  "lean": {"subs":{"":{"outShort":"o","minOperands":1}}},
  "koka": {"subs":{"":{"outLong":["outputdir"],"outShort":"o","minOperands":1}},"valueShorts":"i"},
  ...buildTable({"subs":{"":{"outLong":["odir"],"minOperands":1}}}, ["fstar", "fstar.exe"]),
  "dafny": {"subs":{"build":{"outLong":["output"],"outShort":"o"},"translate":{"outLong":["output"],"outShort":"o"}}},
  "why3": {"subs":{"extract":{"outShort":"o","minOperands":1}},"valueShorts":"D"},
  "raco": {"subs":{"exe":{"outLong":["output"],"outShort":"o","minOperands":1}}},
  "csc-chicken": {"subs":{"":{"outShort":"o","minOperands":1}},"valueShorts":"CLIf"},
  "guild": {"subs":{"compile":{"outShort":"o","minOperands":1}},"valueShorts":"LW"},
  "elixirc": {"subs":{"":{"outShort":"o","minOperands":1}}},
  "erlc": {"subs":{"":{"outShort":"o","minOperands":1,"derived":{"ext":".beam","strip":true,"only":["erl"]},"derivedUnlessExplicit":true}},"valueShorts":"IDW","multiValues":["pa","pz"]},
  "ocamlc": {"subs":{"":{"files":["a.out"],"outShort":"o","overrideWith":["o"],"minOperands":1,"suppressWords":["-version","-vnum","-where","-config","-help","--help","-i","-stdin"]}},"valueShorts":"I"},
  "ocamlopt": {"subs":{"":{"files":["a.out"],"outShort":"o","overrideWith":["o"],"minOperands":1,"suppressWords":["-version","-vnum","-where","-config","-help","--help","-i","-stdin"]}},"valueShorts":"I"},
  "ghc": {"subs":{"":{"outLong":["outputdir"],"outShort":"o","minOperands":1,"suppressShorts":"c","derived":{"strip":true,"only":["hs","lhs"]},"derivedUnlessExplicit":true,"suppressWords":["--version","--numeric-version","--print-libdir","--print-global-package-db"]}},"valueShorts":"ILl"},
  "zig": {"subs":{"build":{"files":["zig-out"],"outLong":["prefix"],"overrideWith":["prefix"]},"build-exe":{"multiOut":["femit-bin"],"minOperands":1,"derived":{"strip":true,"only":["zig"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["femit-bin"]},"build-lib":{"multiOut":["femit-bin"],"minOperands":1},"build-obj":{"multiOut":["femit-bin"],"minOperands":1},"objcopy":{"operandLast":true,"minOperands":2}}},
  "nim": {"subs":{"compile":{"outLong":["out"],"outShort":"o","slashOut":["--out:","--output:"],"minOperands":1},"c":{"outLong":["out"],"outShort":"o","slashOut":["--out:","--output:"],"minOperands":1},"cpp":{"outLong":["out"],"outShort":"o","slashOut":["--out:","--output:"],"minOperands":1},"js":{"outLong":["out"],"outShort":"o","slashOut":["--out:","--output:"],"minOperands":1},"objc":{"outLong":["out"],"outShort":"o","slashOut":["--out:","--output:"],"minOperands":1}},"suppressWords":["--help","--version","-h","-v"]},
  "crystal": {"subs":{"build":{"outShort":"o","minOperands":1,"derived":{"strip":true,"only":["cr"]},"derivedUnlessExplicit":true}}},
  ...buildTable({"subs":{"":{"multiOut":["of"],"minOperands":1,"derived":{"strip":true,"only":["d"]},"derivedUnlessExplicit":true,"derivedUnlessNames":["of"],"suppressWords":["-man","--help","-help","--version","-version"]}},"valueShorts":"ILJ"}, ["dmd", "ldc2"]),
  "valac": {"subs":{"":{"outShort":"o","minOperands":1,"derived":{"strip":true,"only":["vala","gs"]},"derivedUnlessExplicit":true}}},
  "fpc": {"subs":{"":{"multiOut":["FE","o"],"minOperands":1}},"valueShorts":"F"},
  "gnatmake": {"subs":{"":{"outShort":"o","minOperands":1}},"valueShorts":"aI"},
  "gprbuild": {"subs":{"":{"outLong":["relocate-build-tree"],"suppressWords":["--version","--help","-h"]}},"valueShorts":"P"},
  "cobc": {"subs":{"":{"outShort":"o","minOperands":1,"suppressWords":["--version","--help","-h","-V"]}}},
  "hare": {"subs":{"build":{"outShort":"o","minOperands":1}}},
  "roc": {"subs":{"build":{"outLong":["output"],"minOperands":1}}},
  "odin": {"subs":{"build":{"multiOut":["out"],"minOperands":1,"derived":{"lastSegment":true},"derivedUnlessExplicit":true,"derivedUnlessNames":["out"]}}},
  "v": {"subs":{"":{"outShort":"o","minOperands":1,"derived":{"strip":true,"only":["v"]},"derivedUnlessExplicit":true,"suppressWords":["--help","-help","help","version","--version","-version","run","test","fmt","vet","doc","repl"]}},"valueShorts":""},
  "mojo": {"subs":{"build":{"outShort":"o","minOperands":1}}},
  "c3c": {"subs":{"compile":{"outShort":"o","minOperands":1},"build":{"files":["build"]}}},
  "carbon": {"subs":{"compile":{"outLong":["output"],"minOperands":1},"link":{"outLong":["output"],"minOperands":1}}},
  "jakt": {"subs":{"":{"outShort":"o","minOperands":1}}},
  "austral": {"subs":{"compile":{"outLong":["output"],"minOperands":1}}},
  "grain": {"subs":{"compile":{"outShort":"o","minOperands":1}}},
  "asc": {"subs":{"":{"outLong":["outFile","textFile"],"outShort":"o","minOperands":1}}},
  ...buildTable({"subs":{"":{"outShort":"o","minOperands":1}}}, ["wat2wasm", "wasm2wat", "wasm-opt", "wasm-as", "wasm-dis", "wasm-ctor-eval", "wasm-emscripten-finalize", "wasm-metadce", "wasm-reduce", "wasm2c", "wasm-decompile", "wasm-interp", "wasm-objdump", "wasm-readobj", "wasm-strip", "wasm-validate", "wasm2js"]),
  "haxe": {"subs":{"":{"multiOut":["js","cpp","neko","python","lua","php","cs","java","swf","hl"]}},"multiValues":["main","lib","cp","D","resource","macro","each","cmd","connect","cwd","dce","debug","display","display-mode","display-position","display-file","display-args","display-stdin","display-stdin-file","display-stdin-args","display-stdin-position","display-stdin-mode","display-stdin-file-position","display-stdin-file-mode","display-stdin-file-args","display-stdin-file-position-mode","display-stdin-file-position-args","display-stdin-file-mode-args","display-stdin-file-position-mode-args"]},
  "lime": {"subs":{"build":{"files":["Export"],"minOperands":1}}},
  "nekoc": {"subs":{"":{"minOperands":1,"derived":{"ext":".n","strip":true,"sourceDir":true,"only":["neko"]}}}},
  "godot": {"subs":{"":{"operandLast":true,"minOperands":1,"requireLong":["export-release","export-debug","export-pack"]}}},
  "xcodebuild": {"subs":{"":{"multiOut":["derivedDataPath","archivePath","exportPath","resultBundlePath"],"suppressWords":["-list","-showBuildSettings","-showsdks","-version","-help","-showdestinations","-showTestPlans"]},"build":{"multiOut":["derivedDataPath","archivePath","exportPath"]},"archive":{"multiOut":["derivedDataPath","archivePath","exportPath"]},"exportArchive":{"multiOut":["derivedDataPath","archivePath","exportPath"]}},"multiValues":["scheme","project","workspace","configuration","destination","sdk","arch","exportOptionsPlist","toolchain","derivedDataPath","archivePath","exportPath","resultBundlePath","testPlan","testPlans","testDestination","testDestinations","testLanguage","testRegion","testTimeout","testTimeouts","testTimeoutValue","testTimeoutValues","testTimeoutUnit","testTimeoutUnits","testTimeoutValueUnit","testTimeoutValueUnits"]},
  "swift": {"subs":{"build":{"files":[".build"],"outLong":["scratch-path"],"overrideWith":["scratch-path"],"filesUnlessLong":["package-path"]}}},
  "swiftc": {"subs":{"":{"outLong":["emit-module-path","emit-objc-header-path","output-file-map"],"outShort":"o","minOperands":1,"derived":{"strip":true,"only":["swift"],"single":true},"derivedUnlessExplicit":true,"suppressWords":["--version","-version","--help","-help","-print-target-info","-print-target-triple"]}},"valueShorts":"LlIF","multiValues":["framework","Xcc","Xlinker","Xswiftc","import-objc-header","module-name","sdk","target","parse-as-library","emit-module","emit-library","emit-executable","emit-object","emit-assembly","emit-sil","emit-sib","emit-ir","emit-bc","emit-module-interface","emit-module-doc","emit-module-source-info","emit-module-summary","emit-module-dependencies","emit-module-interface-path","emit-module-doc-path","emit-module-source-info-path","emit-module-summary-path","emit-module-dependencies-path"]},
  "carthage": {"subs":{"build":{"files":["Carthage/Build"],"outLong":["derived-data"],"overrideWith":["derived-data"]}}},
  "flutter": {"subs":{"build":{"files":["build"],"minOperands":1},"assemble":{"outLong":["output"]}}},
  "dart compile": {"subs":{"exe":{"outShort":"o","minOperands":1},"aot-snapshot":{"outShort":"o","minOperands":1},"kernel":{"outShort":"o","minOperands":1},"js":{"outShort":"o","minOperands":1},"wasm":{"outShort":"o","minOperands":1},"jit-snapshot":{"outShort":"o","minOperands":1}}},
  "tauri": {"subs":{"build":{"files":["src-tauri/target"],"filesUnlessLong":["config"]}}},
  ...buildTable({"subs":{"copy":{"files":["ios","android"]},"sync":{"files":["ios","android"]},"update":{"files":["ios","android"]}}}, ["capacitor", "cap"]),
  "cordova": {"subs":{"build":{"files":["platforms"]},"prepare":{"files":["platforms"]},"compile":{"files":["platforms"]},"run":{"files":["platforms"]},"emulate":{"files":["platforms"]}}},
  "ionic": {"subs":{"build":{"files":["www"]}}},
  "quasar": {"subs":{"build":{"files":["dist"]}}},
  "expo": {"subs":{"export":{"files":["dist"],"outLong":["output-dir"],"overrideWith":["output-dir"]}}},
  "react-native": {"subs":{"bundle":{"outLong":["bundle-output","assets-dest"]}}},
  "eas": {"subs":{"build":{"outLong":["output"]}}},
  "electron-builder": {"subs":{"":{"files":["dist"],"outLong":["config.directories.output"],"overrideWith":["config.directories.output"],"filesUnlessLong":["projectDir","project-dir"]}}},
  "electron-packager": {"subs":{"":{"outLong":["out"],"minOperands":1}}},
  "storybook": {"subs":{"build":{"files":["storybook-static"],"outShort":"o","overrideWith":["o"]}}},
  "ng": {"subs":{"build":{"files":["dist"],"outLong":["output-path"],"overrideWith":["output-path"]}}},
  "vue-cli-service": {"subs":{"build":{"files":["dist"],"outLong":["dest"],"overrideWith":["dest"]}}},
  "react-scripts": {"subs":{"build":{"files":["build"]}}},
  "remix": {"subs":{"build":{"files":["build"]},"vite:build":{"files":["build"]}}},
  "svelte-kit": {"subs":{"build":{"files":[".svelte-kit"]},"sync":{"files":[".svelte-kit"]}}},
  "nuxt": {"subs":{"build":{"files":[".output"]},"generate":{"files":[".output"]},"prepare":{"files":[".nuxt"]}}},
  "next": {"subs":{"build":{"files":[".next"],"filesUnlessOperands":true},"export":{"files":["out"],"filesUnlessOperands":true}}},
  "gatsby": {"subs":{"build":{"files":["public"]}}},
  "webpack": {"subs":{"":{"files":["dist"],"outLong":["output-path","json"],"outShort":"o","overrideWith":["output-path","o"],"filesUnlessLong":["config"]}},"valueShorts":"c"},
  "vite": {"subs":{"build":{"files":["dist"],"outLong":["outDir"],"overrideWith":["outDir"],"filesUnlessLong":["root","config"]}}},
  "rollup": {"subs":{"":{"outLong":["file","dir","output.file","output.dir"],"outShort":"od","minOperands":1}},"valueShorts":"cwegnfim"},
  "esbuild": {"subs":{"":{"outLong":["outfile","outdir","metafile"],"minOperands":1}}},
  "parcel": {"subs":{"build":{"files":["dist"],"outLong":["dist-dir","cache-dir"],"overrideWith":["dist-dir"],"minOperands":1}}},
  "babel": {"subs":{"":{"outLong":["out-dir","out-file"],"outShort":"od","minOperands":1}}},
  "swc": {"subs":{"":{"outLong":["out-dir","out-file"],"outShort":"od","minOperands":1}}},
  "tsc": {"subs":{"":{"outLong":["outDir","outFile","declarationDir","tsBuildInfoFile"]}},"valueShorts":"p"},
  "rspack": {"subs":{"build":{"files":["dist"],"outLong":["output-path"],"overrideWith":["output-path"]}}},
  "rsbuild": {"subs":{"build":{"files":["dist"]}}},
  "farm": {"subs":{"build":{"files":["dist"],"outLong":["outDir"],"overrideWith":["outDir"]}}},
  "bun": {"subs":{"build":{"outLong":["outfile","outdir"],"minOperands":1}}},
  "deno": {"subs":{"compile":{"outLong":["output"],"outShort":"o","minOperands":1},"bundle":{"operandFile":1,"minOperands":2}}},
  "pkg": {"subs":{"":{"outLong":["output","out-path"],"outShort":"o","minOperands":1}}},
  "nexe": {"subs":{"":{"outLong":["output"],"outShort":"o","minOperands":1}}},
  "pyinstaller": {"subs":{"":{"files":["dist"],"outLong":["distpath","workpath","specpath"],"overrideWith":["distpath"],"minOperands":1}}},
  "nuitka": {"subs":{"":{"outLong":["output-dir","output-filename"],"minOperands":1}}},
  "shiv": {"subs":{"":{"outShort":"o","minOperands":1}},"valueShorts":"pec"},
  "pex": {"subs":{"":{"outShort":"o","minOperands":1}},"valueShorts":"ecDr"},
  "zipapp": {"subs":{"":{"outLong":["output"],"outShort":"o","minOperands":1}},"valueShorts":"pm"},
  "compileall": {"subs":{"":{"operandDir":0,"minOperands":1}},"valueShorts":"jxi"},
  "setup.py": {"subs":{"build":{"files":["build"],"outLong":["build-base"],"overrideWith":["build-base"]},"bdist_wheel":{"files":["dist"],"outLong":["dist-dir"],"overrideWith":["dist-dir"]},"sdist":{"files":["dist"],"outLong":["dist-dir"],"overrideWith":["dist-dir"]},"bdist_egg":{"files":["dist"],"outLong":["dist-dir"],"overrideWith":["dist-dir"]},"py2app":{"files":["dist"]},"py2exe":{"files":["dist"]}}},
  "cxfreeze": {"subs":{"build":{"files":["build"],"outLong":["build-exe"],"overrideWith":["build-exe"]},"":{"outLong":["target-dir"],"minOperands":1}}},
  "briefcase": {"subs":{"create":{"files":["build"]},"build":{"files":["build"]},"package":{"files":["dist"]}}},
  "maturin": {"subs":{"build":{"files":["target/wheels"],"outLong":["out"],"overrideWith":["out"]}}},
  "cython": {"subs":{"":{"outLong":["output-file"],"outShort":"o","minOperands":1,"derived":{"ext":".c","strip":true,"sourceDir":true,"only":["pyx","py"]},"derivedUnlessExplicit":true}}},
  "cmake": {"subs":{"":{"outLong":["prefix"],"outShort":"B","operandDir":0,"operandDirUnlessLong":["install"],"minOperands":0,"suppressShorts":"PE","suppressWords":["--version","--help","-h"]}},"valueShorts":"SGD"},
  "meson setup": {"subs":{"":{"operandDir":0,"minOperands":1}}},
  "meson compile": {"subs":{"":{"outShort":"C","minOperands":0}},"valueShorts":"j"},
  "meson install": {"subs":{"":{"outLong":["destdir"],"minOperands":0}},"valueShorts":"C"},
  "meson configure": {"subs":{"":{"operandDir":0,"minOperands":1}}},
  "ninja": {"subs":{"":{"files":["."],"outShort":"C","overrideWith":["C"],"suppressShorts":"nt","suppressSubs":["clean","test","help","version"]}},"valueShorts":"jlkdwf"},
  "samurai": {"subs":{"":{"files":["."],"outShort":"C","overrideWith":["C"],"suppressShorts":"nt","suppressSubs":["clean","test","help","version"]}},"valueShorts":"jlkdwf"},
  ...buildTable({"subs":{"":{"files":["."],"outShort":"C","overrideWith":["C"],"suppressShorts":"nqv","suppressSubs":["clean","distclean","test","check","help","install","uninstall","version","print-data-base","print-build"]}},"valueShorts":"jfloI","multiValues":["directory","file","makefile","jobs","load-average","old-file","assume-old","assume-new","what-if","new-file","include-dir","eval","environment-overrides","ignore-errors","keep-going","silent","quiet","touch","dry-run","just-print","recon","question","debug","print-data-base","print-build","warn-undefined-variables","no-builtin-rules","no-builtin-variables","no-print-directory","print-directory","output-sync","shuffle","shuffle-seed","trace","version","help"],"knownFlags":["-B","--always-make","-d","--debug","-e","--environment-overrides","-i","--ignore-errors","-k","--keep-going","-r","--no-builtin-rules","-R","--no-builtin-variables","-s","--silent","--quiet","-S","--no-keep-going","--stop","-t","--touch","-w","--print-directory","--no-print-directory","--warn-undefined-variables","--output-sync","--shuffle","--trace","--help"]}, ["make", "gmake", "bmake", "mingw32-make"]),
  "gn": {"subs":{"gen":{"operandDir":0,"minOperands":1},"args":{"operandDir":0,"minOperands":1}}},
  "premake5": {"subs":{"":{"files":["."],"suppressSubs":["clean","help","version"],"minOperands":1}}},
  "qmake": {"subs":{"":{"files":["Makefile"],"outShort":"o","overrideWith":["o"],"suppressWords":["-project","-query","-v","--version","-help","--help","-h"]}},"valueShorts":"spec"},
  "autoreconf": {"subs":{"":{"files":["configure"],"suppressWords":["--version","--help","-h"]}}},
  "autoconf": {"subs":{"":{"files":["configure"],"outShort":"o","overrideWith":["o"],"suppressWords":["--version","--help","-h"]}}},
  "automake": {"subs":{"":{"files":["Makefile.in"],"suppressWords":["--version","--help","-h"]}}},
  "libtoolize": {"subs":{"":{"files":["ltmain.sh"],"suppressWords":["--version","--help","-h"]}}},
  "aclocal": {"subs":{"":{"files":["aclocal.m4"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"],"suppressWords":["--version","--help","-h"]}}},
  "autoheader": {"subs":{"":{"files":["config.h.in"],"outShort":"o","overrideWith":["o"],"suppressWords":["--version","--help","-h"]}}},
  "autoscan": {"subs":{"":{"files":["configure.scan"],"suppressWords":["--version","--help","-h"]}}},
  "configure": {"subs":{"":{"files":["Makefile","config.status"],"suppressWords":["--version","--help","-h","--help=short","--help=recursive"]}}},
  "scons": {"subs":{"":{"files":["."],"filesUnlessShorts":"C","suppressShorts":"cn","suppressSubs":["clean","help","version"],"suppressWords":["--clean","--help","--version"]}},"valueShorts":"jCDEf"},
  "waf": {"subs":{"configure":{"files":["build"],"outLong":["out"],"overrideWith":["out"]},"build":{"files":["build"],"outLong":["out"],"overrideWith":["out"]}}},
  "xmake": {"subs":{"build":{"files":["build"]},"f":{"outLong":["buildir"]},"config":{"outLong":["buildir"]}}},
  "nix": {"subs":{"build":{"files":["result"],"outLong":["out-link"],"overrideWith":["out-link"]}}},
  "nix-build": {"subs":{"":{"files":["result"],"outLong":["out-link"],"outShort":"o","overrideWith":["out-link","o"]}}},
  "guix": {"subs":{"build":{"outLong":["root"],"minOperands":1}}},
  "conan": {"subs":{"build":{"outLong":["output-folder","of"],"minOperands":1},"create":{"outLong":["output-folder","of"],"minOperands":1}}},
  "apksigner": {"subs":{"sign":{"outLong":["out"],"minOperands":1}}},
  "zipalign": {"subs":{"":{"operandLast":true,"minOperands":2,"suppressWords":["-c","--check","-h","--help","-v","--version"]}}},
  "aapt2": {"subs":{"compile":{"outShort":"o","minOperands":1},"link":{"outShort":"o","minOperands":1}}},
  ...buildTable({"subs":{"":{"outLong":["output"],"minOperands":1}}}, ["d8", "r8"]),
  "proguard": {"subs":{"":{"multiOut":["outjars"],"minOperands":1}}},
  "dex2jar": {"subs":{"":{"outShort":"o","minOperands":1}}},
  "smali": {"subs":{"assemble":{"outShort":"o","minOperands":1}}},
  "apktool": {"subs":{"build":{"outShort":"o","minOperands":1},"b":{"outShort":"o","minOperands":1}}},
  "bundletool": {"subs":{"build-apks":{"outLong":["output"]}}},
  "jarsigner": {"subs":{"":{"outLong":["signedjar"],"operandFile":0,"operandUnlessExplicit":true,"minOperands":1,"suppressWords":["-verify","--verify","-help","--help","-version","--version"]}}},
});

const BUILD_VALUE_LONGS = new Set(["C", "OutputDirectory", "activate-profiles", "agree-tos", "allow-subset-of-names", "also-make", "also-make-dependents", "app", "application-id", "ar", "arch", "artifacts-path", "assets-dest", "auto-hsts", "batch-mode", "bindir", "branch", "build-base", "build-dir", "build-exe", "build-file", "build-type", "builddir", "builder", "buildir", "buildmode", "buildtype", "bundle-id", "bundle-output", "ca-file", "cache-dir", "cc", "cert", "cert-file", "cert-path", "certificate", "chain-path", "check-plugin-updates", "class", "classpath", "commit", "compiler", "config", "config-dir", "config.directories.output", "configuration", "crate-type", "cxx", "datadir", "debug", "declarationDir", "define", "derived-data", "dest", "destdir", "destination", "dir", "directory", "disk_cache", "dist-dir", "distdir", "distpath", "dns-challenge", "docdir", "docs", "domain", "dry-run", "dynamic-linker", "elliptic-curve", "email", "emit", "emit-module-path", "emit-objc-header-path", "emulation", "encoding", "encrypt-master-password", "encrypt-password", "entry", "env", "etcdir", "exclude", "expand", "export-debug", "export-pack", "export-release", "ext", "extension", "fail-at-end", "fail-fast", "fail-never", "file", "files", "filter", "fini", "flavor", "force-renewal", "format", "fullchain-file", "fullchain-path", "generator", "glob", "global-settings", "global-toolchains", "go-version", "gradle-user-home", "hsts", "hsts-include-subdomains", "hsts-max-age", "hsts-preload", "http-challenge", "identity", "include", "init", "init-script", "input", "inputs", "install", "java-version", "json", "keep-until-expiring", "key", "key-file", "key-path", "kotlin-version", "lang", "language", "lax-checksums", "legacy-local-repository", "libdir", "link", "linker", "log-file", "logs-dir", "main", "mandir", "manifest-path", "metafile", "mode", "module", "must-staple", "name", "namespace", "no-plugin-registry", "no-plugin-updates", "no-redirect", "no-snapshot-updates", "node-version", "non-interactive", "non-recursive", "o", "ocsp-must-staple", "odir", "of", "offline", "oformat", "opt", "optimization", "org", "out", "out-dir", "out-file", "out-link", "out-path", "outDir", "outFile", "out_dir", "outdir", "outfile", "output", "output-dir", "output-directory", "output-file", "output-file-map", "output-filename", "output-folder", "output-path", "output.dir", "output.file", "output_base", "outputdir", "package", "package-path", "password", "path", "pattern", "platform", "plugin", "preferred-challenges", "prefix", "preset", "processor", "profile", "project", "project-cache-dir", "project-dir", "project-file", "projectDir", "projects", "property", "provider", "python-version", "quiet", "ranlib", "redirect-by-default", "ref", "register-unsafely-without-email", "registry", "release", "reloadcmd", "relocate-build-tree", "renew-by-default", "repo", "repository", "repository_cache", "resume-from", "reuse-key", "root", "rpath", "rsa-key-size", "rust-version", "save-opts", "sbindir", "scala-version", "scheme", "scratch-path", "script", "sdk", "self-contained", "server", "settings", "settings-file", "show-version", "signedjar", "signing-identity", "single-file", "soname", "source", "source-version", "sourcepath", "specpath", "src", "stack-yaml", "staging", "standard", "staple-ocsp", "std", "strict-checksums", "strip", "symlink_prefix", "sysroot", "tag", "tags", "target", "target-dir", "target-version", "targetdir", "targets", "team-id", "test-cert", "textFile", "threads", "tls-challenge", "token", "toolchain", "toolchains", "tsBuildInfoFile", "uir", "uir-include-subdomains", "uir-max-age", "uir-preload", "undefined", "update-plugins", "update-snapshots", "upgrade-insecure-requests", "user", "username", "variant", "verbose", "verbosity", "version", "version-script", "version-suffix", "warn-plugin-versions", "work-dir", "workpath", "workspace"]);
const BUILD_SUPPRESS = new Set(["help", "version", "dry-run", "dryrun", "print", "check", "list", "show", "validate-only", "readonly", "read-only", "no-write", "stdout", "noEmit", "no-emit", "no-link", "no-build", "skip-build", "nobuild"]);

interface BuildScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function buildScan(args: string[], valueShorts: string, multiOut: string[] = [], multiValues: string[] = [], knownFlags: string[] = []): BuildScan {
  const scan: BuildScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
  const put = (name: string, value: string) => {
    const list = scan.opts.get(name) ?? [];
    list.push(value);
    scan.opts.set(name, list);
  };
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (BUILD_VALUE_LONGS.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    if (knownFlags.includes(word)) continue;
    const body = word.slice(1);
    const multi = [...multiOut, ...multiValues].sort((a, b) => b.length - a.length).find((name) =>
      body === name || body.startsWith(name + "=") || body.startsWith(name + ":") || (name.length >= 2 && body.startsWith(name)));
    if (multi) {
      const attached = body.slice(multi.length).replace(/^[:=]/, "");
      if (attached) put(multi, attached);
      else if (args[i + 1] !== undefined) put(multi, args[++i]!);
      continue;
    }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (valueShorts.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^[:=]/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        else scan.flags.add(letter);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const buildLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/^(?:NONE|none|null|stdout|stderr|:memory:|\/dev\/null|\/dev\/stdout|\/dev\/stderr)$/.test(target) && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function buildFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(buildLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}




function buildWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (args.includes("-help")) return [];
  if (args.includes("-h") && !/^(?:javac|ld|ld\.lld|ld\.gold|mold|gold|wasm-ld)$/.test(verb)) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? buildWrites(args.slice(at + 1)) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(BUILD, args[at]!) ? buildWrites(args.slice(at)) : [];
  }
  if (/^(?:uv|poetry|pipenv|hatch|pipx)$/.test(verb) && args[0] === "run") {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(BUILD, word) || (args[i + 1] !== undefined && Object.hasOwn(BUILD, word + " " + args[i + 1]))));
    return at === -1 ? [] : buildWrites(args.slice(at));
  }
  if (verb === "bundle" && args[0] === "exec") {
    return args[1] && Object.hasOwn(BUILD, args[1]) ? buildWrites(args.slice(1)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { PyInstaller: "pyinstaller", nuitka: "nuitka", zipapp: "zipapp", compileall: "compileall", cython: "cython" };
    const module = modules[args[1]!];
    return module ? buildWrites([module, ...args.slice(2)]) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(BUILD, word) || (args[i + 1] !== undefined && Object.hasOwn(BUILD, word + " " + args[i + 1]))));
    return at === -1 ? [] : buildWrites(args.slice(at));
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] && /(?:^|\/)setup\.py$/.test(args[0])) {
    return buildWrites(["setup.py", ...args.slice(1)]);
  }
  if (/^(?:ccache|sccache|distcc|icecc)$/.test(verb) && args[0] && Object.hasOwn(BUILD, args[0])) {
    return buildWrites(args.slice(0));
  }
  if (verb === "xcrun") {
    const at = args.findIndex((word) => Object.hasOwn(BUILD, word));
    return at === -1 ? [] : buildWrites(args.slice(at));
  }
  if (/^(?:yarn|bun)$/.test(verb) && args[0] && args[0] !== "build" && Object.hasOwn(BUILD, args[0])) {
    return buildWrites(args.slice(0));
  }
  const verbSpec = Object.hasOwn(BUILD, verb) ? BUILD[verb]! : undefined;
  const shortsOf = (spec: BuildSpec | undefined) => (spec?.valueShorts ?? "") +
    Object.values(spec?.subs ?? {}).map((sub) => (sub.outShort ?? "") + (sub.colonShort ?? "")).join("");
  const multiOf = (spec: BuildSpec | undefined) => [...(spec?.multiOut ?? []), ...Object.values(spec?.subs ?? {}).flatMap((sub) => sub.multiOut ?? [])];
  const first = buildScan(args, shortsOf(verbSpec), multiOf(verbSpec), verbSpec?.multiValues ?? [], verbSpec?.knownFlags ?? []);
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  const threeWord = first.operands[1] ? verb + " " + first.operands[0] + " " + first.operands[1] : "";
  if (threeWord && Object.hasOwn(BUILD, threeWord)) { key = threeWord; subAt = 2; }
  else if (twoWord && Object.hasOwn(BUILD, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(BUILD, key) ? BUILD[key]! : undefined;
  if (!spec) return [];
  const named = first.operands[subAt];
  const subName = named !== undefined && Object.hasOwn(spec.subs, named) ? named : Object.hasOwn(spec.subs, "") ? "" : undefined;
  if (subName === undefined) return [];
  const sub = spec.subs[subName]!;
  const scan = buildScan(args, shortsOf(spec), multiOf(spec), spec.multiValues ?? [], spec.knownFlags ?? []);
  const operands = scan.operands.slice(subAt + (subName === "" ? 0 : 1));
  if ([...scan.long].some((name) => BUILD_SUPPRESS.has(name))) return [];
  const values = (name: string) => scan.opts.get(name) ?? [];
  const hasShort = (letter: string) => scan.flags.has(letter) || values(letter).length > 0;
  const hasLong = (name: string) => scan.long.has(name) || values(name).length > 0;
  if ((sub.suppressSubs ?? []).includes(named ?? "")) return [];
  if ((sub.suppressWords ?? []).some((word) => args.includes(word))) return [];
  if ([...(sub.suppressShorts ?? "")].some(hasShort)) return [];
  if ([...(sub.unlessShorts ?? "")].some(hasShort)) return [];
  if ((sub.unlessLong ?? []).some(hasLong)) return [];
  if (sub.requireLong && !sub.requireLong.some(hasLong)) return [];
  if (sub.minOperands !== undefined && operands.length < sub.minOperands) return [];
  if ((sub.unlessLong ?? []).some((name) => scan.long.has(name) || values(name).length)) return [];
  const explicit: string[] = [];
  const explicitNames = new Set<string>();
  const addExplicit = (name: string, targets: (string | undefined)[]) => {
    explicitNames.add(name);
    explicit.push(...targets.filter((target): target is string => target !== undefined));
  };
  for (const name of sub.outLong ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.outShort ?? "") if (values(letter).length) addExplicit(letter, values(letter));
  for (const name of [...(sub.multiOut ?? []), ...(spec.multiOut ?? [])]) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.colonShort ?? "") {
    for (const value of values(letter)) {
      const colon = value.indexOf(":");
      if (colon !== -1) addExplicit(letter, [value.slice(colon + 1)]);
    }
  }
  for (const prefix of [...(sub.slashOut ?? [])].sort((a, b) => b.length - a.length)) {
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (!word.startsWith(prefix)) continue;
      if (sub.slashOut!.some((other) => other.length > prefix.length && word.startsWith(other))) continue;
      const rest = word.slice(prefix.length).replace(/^[:=]/, "");
      const value = rest || args[i + 1];
      if (value !== undefined) addExplicit(prefix, [value]);
    }
  }
  const overridden = (sub.overrideWith ?? []).some((name) => explicitNames.has(name));
  const joined = words.join(" ");
  explicit.sort((a, b) => (joined.indexOf(a) === -1 ? joined.length : joined.indexOf(a)) - (joined.indexOf(b) === -1 ? joined.length : joined.indexOf(b)));
  const targets: string[] = explicit.map((target) => sub.stripFileUrl ? target.replace(/^file:\/\//, "") : target);
  const filesSuppressed = (sub.derived?.flag !== undefined && hasShort(sub.derived.flag)) ||
    (sub.derived?.words ?? []).some((word) => args.includes(word)) ||
    (sub.filesUnlessLong ?? []).some(hasLong) ||
    [...(sub.filesUnlessShorts ?? "")].some(hasShort) ||
    (sub.filesUnlessOperands === true && operands.length > 0);
  if (sub.files && !overridden && !filesSuppressed) targets.push(...sub.files);
  if (sub.operandFallback) {
    const operand = sub.operandFallback.map((at) => operands[at]).find((value) => value !== undefined);
    if (!buildLiteral(operand)) return [];
    targets.push(operand);
  }
  if (sub.operandParent !== undefined) {
    const operand = operands[sub.operandParent];
    if (!buildLiteral(operand)) return [];
    const slash = operand.replace(/\/+$/, "").lastIndexOf("/");
    targets.push(slash === -1 ? "." : operand.slice(0, slash) || "/");
  }
  if (sub.operandDir !== undefined && !(sub.operandDirUnlessLong ?? []).some(hasLong)) {
    const operand = operands[sub.operandDir];
    if (operand === undefined) return buildFinish(targets);
    if (!buildLiteral(operand)) return [];
    const at = targets.indexOf(sub.files?.[0] ?? "");
    if (at !== -1 && sub.files?.length === 1) targets.splice(at, 1);
    targets.push(operand);
  }
  const opsLike = (word: string | undefined): word is string =>
    word !== undefined && /^[a-zA-Z0-9]+$/.test(word) && /[cdmqp rtu xi]/.test(word.replace(/ /g, ""));
  if (sub.suppressFirstOperandOps && opsLike(operands[0]) &&
      [...sub.suppressFirstOperandOps].some((letter) => operands[0]!.includes(letter))) return [];
  if (!(sub.operandUnlessExplicit && explicitNames.size > 0)) {
    if (sub.operandFileSkipOps) {
      if (sub.extractOps && opsLike(operands[0]) && operands[0]!.includes("x")) targets.push(".");
      else {
        const operand = operands[opsLike(operands[0]) ? 1 : 0];
        if (!buildLiteral(operand)) return [];
        targets.push(operand);
      }
    } else if (sub.operandFile !== undefined) {
      const operand = operands[sub.operandFile];
      if (!buildLiteral(operand)) return [];
      targets.push(operand);
    } else if (sub.operandLast) {
      const operand = operands.at(-1);
      if (!buildLiteral(operand)) return [];
      targets.push(operand);
    }
  }
  const derivedExplicit = sub.derivedUnlessNames
    ? sub.derivedUnlessNames.some((name) => explicitNames.has(name))
    : sub.derivedUnlessExplicit === true && explicitNames.size > 0;
  if (sub.derived && !derivedExplicit &&
      !(sub.derivedUnlessLong ?? []).some(hasLong)) {
    const derived = sub.derived;
    const active = (derived.flag === undefined && derived.words === undefined) ||
      (derived.flag !== undefined && hasShort(derived.flag)) ||
      (derived.words ?? []).some((word) => args.includes(word));
    if (active && (!derived.single || operands.length === 1)) {
      const before = targets.length;
      for (const operand of operands) {
        if (operand === "..." || operand === "./...") continue;
        const ext = operand.includes(".") ? operand.split(".").at(-1)! : "";
        if (derived.only && !derived.only.includes(ext)) continue;
        let base = derived.lastSegment ? operand.replace(/\/+$/, "").split("/").at(-1)! : operand.split("/").at(-1)!;
        if (base === "." || base === ".." || base === "") { targets.push("."); continue; }
        if (derived.strip && base.includes(".")) base = base.slice(0, base.lastIndexOf("."));
        const name = base + (derived.ext ?? "");
        if (derived.sourceDir && operand.includes("/")) {
          const dir = operand.slice(0, operand.lastIndexOf("/"));
          targets.push(dir === "" ? "/" + name : dir + "/" + name);
        } else targets.push(name);
      }
      if (targets.length === before && sub.derivedFallback && operands.length === 0) targets.push(...sub.derivedFallback);
    } else if (sub.derivedFallback && explicitNames.size === 0 && !sub.files && operands.length === 0) {
      targets.push(...sub.derivedFallback);
    }
  } else if (sub.derivedFallback && explicitNames.size === 0 && !sub.files && operands.length === 0) {
    targets.push(...sub.derivedFallback);
  }
  return buildFinish(targets);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...buildWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir }) => {
    let base = dir, args = rest;
    if (verb === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1)) if (args[0] === "-C" && args[1]) base = path.resolve(base, args[1]);
      if (args[0] !== "rm") return [];
      args = args.slice(1);
    } else if (verb !== "rm" && verb !== "unlink") return [];
    return args.filter((word) => !word.startsWith("-")).map((target) => path.resolve(base, target));
  });
}

/** Evidence a check recorded: a trace, a counterexample, a saved Bombadil run. */
const EVIDENCE = /(?:^|[\\/])test[\\/](?:traces|counterexamples|__traces__)(?:[\\/]|$)/;
const EVIDENCE_REASON = "Recorded traces, counterexamples and Bombadil runs are what a check found: fix the code or the rule instead, and change them only when the user asked or a check's message says to.";
/** A test file or a directory of tests. */
const TEST_FILE = /(?:^|[\\/])test(?:[\\/]|$)|\.(?:test|spec)\.[cm]?[jt]sx?$|\.test\.vibe$/;
const DELETE_TEST_REASON = "Deleting a test needs the user's word: say in your summary which test should go and why.";
/** Where a temporary directory is: a worktree there disappears on reboot and outside every registry. */
const TEMPORARY = /^(?:\/tmp|\/private\/(?:tmp|var\/folders)|\/var\/folders)(?:\/|$)/;
const TEMPORARY_WORD = /^(?:\$\{?TMPDIR\b|\$\(\s*mktemp\b|`\s*mktemp\b)/;
const TEMPORARY_REASON = "No worktree in a temporary directory: it vanishes on reboot and vibestack clean cannot find it. Put it in the repository's .worktrees/ (see the worktrees skill).";
const REMOTE_REASON = "Setting up remote boxes changes this machine, and gc --yes or destroy may delete another machine's live sandboxes: run it only when the user asked.";
const UNPROVED_REASON = "accept unproved lowers obligations from proved to simulated; run it only when the user asked.";

/** Where `git … worktree add` puts its worktree, and the directory git runs in; undefined when the segment adds none. */
function worktreeTarget(words: string[], dir: string): { target: string; base: string } | undefined {
  if (words[0] !== "git") return undefined;
  let at = 1, base = dir;
  for (; words[at]?.startsWith("-"); at++) {
    if (words[at] === "-C" && words[at + 1]) base = path.resolve(base, words[++at]!);
    else if (words[at] === "-c") at++;
  }
  if (words[at] !== "worktree" || words[at + 1] !== "add") return undefined;
  for (at += 2; at < words.length; at++) {
    if (/^(?:-b|-B|--reason)$/.test(words[at]!)) at++;
    else if (!words[at]!.startsWith("-")) return { target: words[at]!, base };
  }
  return undefined;
}

/** The guard's decision on one shell command line. */
function decideCommand(line: string, cwd: string): Verdict {
  for (const { words, dir } of segments(line, cwd)) {
    const [tool, ...args] = command(words);
    if ((tool === "vibestack" || tool === "spec") && args[0] === "accept" && args.some((arg) => /^(?:--)?unproved$/.test(arg))) return { kind: "ask", reason: UNPROVED_REASON };
    const remoteArgs = tool === "vibestack-remote" ? args
      : (tool === "vibestack" || tool === "spec") && args[0] === "remote" ? args.slice(1) : undefined;
    if (remoteArgs && (/^(?:destroy|setup|add|enable|disable)$/.test(remoteArgs[0] ?? "")
      || (remoteArgs[0] === "gc" && remoteArgs.includes("--yes")))) return { kind: "ask", reason: REMOTE_REASON };
    const worktree = worktreeTarget(words, dir);
    if (worktree) {
      const target = path.resolve(worktree.base, worktree.target);
      const repository = projectOf(path.join(worktree.base, "-"));
      const inside = repository !== undefined && !path.relative(repository, target).startsWith("..");
      if (TEMPORARY_WORD.test(worktree.target) || (TEMPORARY.test(target) && !inside)) return { kind: "deny", reason: TEMPORARY_REASON };
    }
  }
  for (const target of shellWrites(line, cwd)) {
    const owned = ownedReason(target);
    if (owned) return { kind: "deny", reason: `Not editable: ${owned}.` };
    if (EVIDENCE.test(target)) return { kind: "ask", reason: EVIDENCE_REASON };
  }
  for (const file of shellDeletes(line, cwd)) {
    if (EVIDENCE.test(file)) return { kind: "ask", reason: EVIDENCE_REASON };
    const root = projectOf(file);
    const inProject = root && path.relative(root, file);
    if (inProject && !inProject.startsWith("..") && !inProject.split(path.sep).includes("node_modules") && TEST_FILE.test(inProject)) return { kind: "ask", reason: DELETE_TEST_REASON };
  }
  return ALLOW;
}

/** The guard's decision on one tool call. */
export function decide(call: ToolCall): Verdict {
  if (call.filePath) {
    const file = path.resolve(call.cwd, call.filePath);
    const owned = ownedReason(file);
    if (owned) return { kind: "deny", reason: `Not editable: ${owned}.` };
    if (/^(write|create|notebookedit)$/i.test(call.tool) && isNewDocument(file)) {
      return { kind: "deny", reason: "No new Markdown documents: put this in the spec, an existing document, a test or the tool's own output." };
    }
    if (EVIDENCE.test(file) && fs.existsSync(file)) return { kind: "ask", reason: EVIDENCE_REASON };
  }
  return call.command ? decideCommand(call.command, call.cwd) : ALLOW;
}

/** The tool call in a Claude Code or Factory Droid PreToolUse payload. */
export function readCall(input: Record<string, unknown>, fallbackCwd: string): ToolCall {
  const toolInput = (typeof input.tool_input === "object" && input.tool_input !== null ? input.tool_input : {}) as Record<string, unknown>;
  const text = (value: unknown) => typeof value === "string" && value !== "" ? value : undefined;
  return {
    tool: text(input.tool_name) ?? "",
    filePath: text(toolInput.file_path) ?? text(toolInput.notebook_path) ?? text(toolInput.path),
    command: text(toolInput.command),
    cwd: text(input.cwd) ?? fallbackCwd,
  };
}

/** The hook's reply in the PreToolUse schema Claude Code and Factory Droid share; nothing when the call may go ahead. */
export function reply(verdict: Verdict): string {
  if (verdict.kind === "allow") return "";
  return JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: verdict.kind, permissionDecisionReason: verdict.reason } });
}

/** `vibestack worktrees hook pre-tool`: read the host's PreToolUse payload on stdin and print the guard's reply. It never fails the tool call itself. */
export function preToolCommand(cwd: string): number {
  let input: unknown;
  try { input = JSON.parse(fs.readFileSync(0, "utf8")); } catch { return 0; }
  if (typeof input !== "object" || input === null) return 0;
  process.stdout.write(reply(decide(readCall(input as Record<string, unknown>, cwd))));
  return 0;
}
