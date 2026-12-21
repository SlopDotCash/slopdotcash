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

interface BuildSpec {
  mode?: "option" | "never" | "cc" | "inplace" | "last" | "archive" | "jar" | "go";
  subs?: Record<string, BuildSpec>;
  outLong?: string[];
  outShort?: string;
  dirLong?: string[];
  dirShort?: string;
  extraLong?: string[];
  extraShort?: string;
  longValues?: string[];
  shortValues?: string;
  singleValues?: string[];
  suppressLong?: string[];
  suppressShort?: string;
  suppressOpts?: string[];
  suppressOperands?: string[];
  defaultDir?: string;
  derivedExt?: string;
  stemDefault?: boolean;
  stemBeside?: boolean;
  stdoutDefault?: boolean;
  inplaceSingle?: boolean;
  requireShort?: string;
  operandAt?: number;
  operandDir?: boolean;
  chdirShort?: string;
  chdirLong?: string[];
  projectLong?: string[];
  projectShort?: string;
  operandProject?: boolean;
}

const buildTable = (spec: BuildSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const CC: BuildSpec = { mode: "cc", outShort: "o", shortValues: "ILlxFTQ", singleValues: ["isystem", "iquote", "idirafter", "imacros", "include", "target", "arch", "std", "march", "mtune", "mabi", "mcpu", "Xcompiler", "Xlinker", "Xassembler", "Xpreprocessor"] };

const BUILD: Record<string, BuildSpec> = Object.assign(Object.create(null), {
  ...buildTable(CC, ["gcc", "g++", "cc", "c++", "clang", "clang++", "tcc", "icc", "icx", "icpc", "emcc", "em++", "nvcc", "hipcc", "dpcpp", "gfortran", "flang", "ifort", "ifx", "gccgo", "gdc", "zigcc"]),
  ...buildTable({ outShort: "o", defaultDir: "a.out", longValues: ["output"], outLong: ["output"], shortValues: "Llyu", singleValues: ["oformat", "m", "plugin", "sysroot"] }, ["ld", "ld.lld", "lld", "gold", "mold", "ld64.lld", "wasm-ld"]),
  ...buildTable({ mode: "archive" }, ["ar", "llvm-ar", "gcc-ar"]),
  ...buildTable({ mode: "inplace", outShort: "o", outLong: ["output"], longValues: ["set-rpath", "add-rpath", "remove-rpath", "replace-needed", "add-needed", "remove-needed", "set-interpreter", "set-soname", "output"] }, ["ranlib", "llvm-ranlib", "gcc-ranlib", "strip", "llvm-strip", "patchelf"]),
  ...buildTable({ mode: "last", inplaceSingle: true, shortValues: "OIF", longValues: ["output-target", "input-target", "only-section", "remove-section", "add-section", "set-section-flags", "change-section-address", "redefine-sym", "prefix-symbols", "keep-symbols", "strip-symbols", "add-symbol"] }, ["objcopy", "llvm-objcopy"]),
  ...buildTable({ mode: "never" }, ["nm", "llvm-nm", "readelf", "llvm-readelf", "objdump", "llvm-objdump", "addr2line", "llvm-symbolizer", "c++filt", "size", "strings", "ldd", "java", "node", "php", "perl", "ruby", "lua", "Rscript"]),
  ...buildTable({ outShort: "o", defaultDir: "a.out", shortValues: "mf", longValues: ["32", "64"] }, ["as", "llvm-mc"]),
  ...buildTable({ outShort: "o", derivedExt: ".o", shortValues: "fFpiIlD", longValues: ["format", "include", "define", "prefix", "postfix", "listing", "depend"] }, ["nasm", "yasm"]),
  ...buildTable({ outShort: "o", derivedExt: ".bc" }, ["llvm-as"]),
  ...buildTable({ outShort: "o", derivedExt: ".wasm", longValues: ["debug-names"] }, ["wat2wasm"]),
  ...buildTable({ outShort: "o", stdoutDefault: true, shortValues: "O", longValues: ["enable", "disable", "pass-arg"] }, ["wasm-opt", "wasm2wat", "wasm-as", "wasm-dis"]),
  ...buildTable({ outShort: "o", outLong: ["out-dir", "out"], dirLong: ["out-dir"], longValues: ["crate-type", "crate-name", "edition", "emit", "target", "cfg", "extern", "codegen", "cap-lints", "remap-path-prefix", "error-format", "color", "sysroot"], shortValues: "LCl", stemDefault: true }, ["rustc"]),
  ...buildTable({ longValues: ["manifest-path", "target-dir", "package", "features", "target", "color", "message-format", "jobs", "profile", "bin", "example", "test", "bench", "config"], shortValues: "pj", projectLong: ["manifest-path"], subs: {
    build: { dirLong: ["target-dir"], defaultDir: "target" },
    check: { dirLong: ["target-dir"], defaultDir: "target" },
    test: { dirLong: ["target-dir"], defaultDir: "target" },
    bench: { dirLong: ["target-dir"], defaultDir: "target" },
    clippy: { dirLong: ["target-dir"], defaultDir: "target" },
    doc: { dirLong: ["target-dir"], defaultDir: "target/doc" },
    run: { dirLong: ["target-dir"], defaultDir: "target" },
    rustc: { dirLong: ["target-dir"], defaultDir: "target" },
  } }, ["cargo"]),
  ...buildTable({ longValues: ["tags", "ldflags", "gcflags", "asmflags", "mod", "modfile", "coverprofile", "cpuprofile", "memprofile", "trace", "o", "C", "exec", "run", "count", "timeout"], shortValues: "oC", chdirShort: "C", subs: {
    build: { mode: "go", outShort: "o" },
    install: { outShort: "o", stdoutDefault: true },
    test: { outShort: "o", extraLong: ["coverprofile", "cpuprofile", "memprofile", "trace", "testlogfile"], stdoutDefault: true },
    generate: { defaultDir: "." },
  } }, ["go"]),
  ...buildTable({ longValues: ["target", "opt", "scheduler", "gc", "tags", "o", "port", "baudrate", "serial"], shortValues: "o", subs: { build: { outShort: "o", stdoutDefault: true }, flash: { outShort: "o", stdoutDefault: true } } }, ["tinygo"]),
  ...buildTable({ dirShort: "d", longValues: ["classpath", "class-path", "sourcepath", "bootclasspath", "extdirs", "endorseddirs", "processorpath", "processor", "release", "source", "target", "encoding", "module-path", "add-modules", "limit-modules", "patch-module"], shortValues: "cp", derivedExt: ".class" }, ["javac"]),
  ...buildTable({ mode: "jar", longValues: ["file", "main-class", "manifest", "module-version", "hashes", "release", "date"], shortValues: "C" }, ["jar"]),
  ...buildTable({ dirLong: ["output"], longValues: ["add-modules", "module-path", "launcher", "compress", "endian", "vm", "release-info", "exclude-files", "exclude-resources", "strip-native-commands", "strip-debug", "no-header-files", "no-man-pages", "bind-services", "limit-modules", "suggest-providers"], stdoutDefault: true }, ["jlink"]),
  ...buildTable({ dirLong: ["dest"], longValues: ["input", "main-jar", "main-class", "name", "type", "app-version", "vendor", "copyright", "description", "icon", "arguments", "java-options", "runtime-image", "temp", "resource-dir", "install-dir"], defaultDir: "." }, ["jpackage"]),
  ...buildTable({ longValues: ["classpath", "class-path", "sourcepath", "jdk-home", "jvm-target", "api-version", "language-version", "module-name", "friend-paths", "opt-in", "P", "Xplugin", "Xallow-unstable-dependencies", "Xuse-14-inline-classes-mangling"], dirShort: "d", defaultDir: "." }, ["kotlinc", "kotlinc-jvm"]),
  ...buildTable({ dirShort: "d", longValues: ["classpath", "sourcepath", "bootclasspath", "extdirs", "encoding", "target", "release", "opt", "deprecation", "feature", "language", "source", "outdir", "d"], derivedExt: ".class" }, ["scalac"]),
  ...buildTable({ dirShort: "d", longValues: ["classpath", "encoding", "sourcepath", "configscript", "indy", "jointCompilationOptions"], derivedExt: ".class" }, ["groovyc"]),
  ...buildTable({ longValues: ["config", "output", "project", "solution", "framework", "runtime", "source", "verbosity", "nologo", "property", "p", "restore", "no-restore", "self-contained", "os", "arch"], shortValues: "cop", operandProject: true, subs: {
    build: { outLong: ["output", "artifacts-path"], outShort: "o", defaultDir: "bin" },
    publish: { outLong: ["output", "artifacts-path"], outShort: "o", defaultDir: "bin" },
    pack: { outLong: ["output", "artifacts-path"], outShort: "o", defaultDir: "bin" },
    test: { outLong: ["output", "artifacts-path"], outShort: "o", defaultDir: "bin" },
  } }, ["dotnet"]),
  ...buildTable({ singleValues: ["out", "target", "reference", "r", "define", "d", "platform", "langversion", "main", "keyfile", "doc", "nowarn", "warn", "optimize", "debug", "checked"], outLong: ["out"], stemDefault: true }, ["csc", "mcs", "dmcs"]),
  ...buildTable({ outLong: ["out"], longValues: ["target", "reference", "define", "platform", "langversion", "main", "keyfile", "doc", "nowarn", "warn", "optimize", "debug", "checked", "lib", "nologo"], stemDefault: true }, ["fsharpc", "fsc"]),
  ...buildTable({ outShort: "o", longValues: ["target", "sdk", "module-name", "module-link-name", "emit-module-path", "emit-objc-header-path", "import-objc-header", "F", "I", "L", "l", "Xcc", "Xlinker", "Xfrontend", "swift-version", "num-threads"], shortValues: "FILl", stemDefault: true }, ["swiftc"]),
  ...buildTable({ longValues: ["package-path", "build-path", "scratch-path", "configuration", "product", "target", "triple", "sdk", "toolchain", "destination", "jobs", "enable-test-discovery", "sanitize", "arch", "xcconfig"], shortValues: "cj", subs: {
    build: { dirLong: ["build-path", "scratch-path"], defaultDir: ".build" },
    test: { dirLong: ["build-path", "scratch-path"], defaultDir: ".build" },
    run: { dirLong: ["build-path", "scratch-path"], defaultDir: ".build" },
  } }, ["swift"]),
  ...buildTable({ dirLong: ["derivedDataPath", "archivePath"], longValues: ["project", "workspace", "scheme", "configuration", "sdk", "destination", "derivedDataPath", "archivePath", "exportPath", "exportOptionsPlist", "resultBundlePath", "jobs", "toolchain", "xcconfig", "target", "alltargets"], shortValues: "j", stdoutDefault: true }, ["xcodebuild"]),
  ...buildTable({ outShort: "o", dirLong: ["outputdir", "odir", "hidir", "stubdir", "dumpdir"], longValues: ["package", "package-id", "package-env", "hide-package", "trust", "distrust", "ignore-package", "plugin-opt", "ghc-options", "outputdir", "odir", "hidir", "stubdir", "dumpdir", "o", "output"], shortValues: "LliI", stemDefault: true }, ["ghc"]),
  ...buildTable({ longValues: ["builddir", "project-file", "project-dir", "package-env", "compiler", "with-compiler", "with-hc", "with-ghc", "ghc-options", "haddock-options", "jobs", "constraint", "preference", "allow-newer"], shortValues: "j", subs: {
    build: { dirLong: ["builddir"], defaultDir: "dist-newstyle" },
    test: { dirLong: ["builddir"], defaultDir: "dist-newstyle" },
    bench: { dirLong: ["builddir"], defaultDir: "dist-newstyle" },
    haddock: { dirLong: ["builddir"], defaultDir: "dist-newstyle" },
  } }, ["cabal"]),
  ...buildTable({ longValues: ["stack-yaml", "work-dir", "jobs", "ghc-options", "flag", "package", "resolver", "compiler", "system-ghc", "install-ghc", "arch", "os", "docker", "nix"], shortValues: "j", subs: {
    build: { dirLong: ["work-dir"], defaultDir: ".stack-work" },
    test: { dirLong: ["work-dir"], defaultDir: ".stack-work" },
    bench: { dirLong: ["work-dir"], defaultDir: ".stack-work" },
    haddock: { dirLong: ["work-dir"], defaultDir: ".stack-work" },
  } }, ["stack"]),
  ...buildTable({ outShort: "o", longValues: ["I", "cc", "cclib", "ccopt", "output-obj", "output-complete-obj", "output-complete-exe", "runtime-variant", "use-runtime", "use-prims", "prims", "dllpath", "make-runtime", "make-complete-lib", "make-complete-exe", "pack"], shortValues: "I", derivedExt: ".cmo" }, ["ocamlc"]),
  ...buildTable({ outShort: "o", longValues: ["I", "cc", "cclib", "ccopt", "output-obj", "output-complete-obj", "output-complete-exe", "runtime-variant", "use-runtime", "use-prims", "prims", "dllpath", "make-runtime", "make-complete-lib", "make-complete-exe", "pack"], shortValues: "I", derivedExt: ".cmx" }, ["ocamlopt"]),
  ...buildTable({ longValues: ["root", "profile", "build-dir", "only-packages", "display", "promotion-file", "diff-command", "workspace", "context", "instrument-with", "always-show-command-line", "show-output", "trace-file", "config-file", "config", "pkg-config-path"], subs: {
    build: { dirLong: ["build-dir"], defaultDir: "_build" },
    test: { dirLong: ["build-dir"], defaultDir: "_build" },
    runtest: { dirLong: ["build-dir"], defaultDir: "_build" },
  } }, ["dune"]),
  ...buildTable({ longValues: ["I", "pa", "o", "outdir", "bin_opt_info", "debug_info", "native", "no_code_generation", "warnings_as_errors", "warn_error_list", "warn_missing_spec", "warn_unused_vars", "warn_unused_import", "warn_obsolete_guard", "warn_export_all", "warn_export_vars"], dirShort: "o", derivedExt: ".beam" }, ["erlc"]),
  ...buildTable({ dirShort: "o", longValues: ["ignore-module-conflict", "warnings-as-errors", "no-prune-code-paths", "no-optional-deps", "verbose", "compiler-opts"], defaultDir: "." }, ["elixirc"]),
  ...buildTable({ longValues: ["profile", "as", "dir", "config", "jobs", "keep-going", "verbose", "quiet", "color", "warnings-as-errors", "no-prune-code-paths", "no-optional-deps", "no-archives-check", "no-deps-check", "no-checkout-deps", "no-symlink-deps"], subs: {
    compile: { defaultDir: "_build" },
    escriptize: { defaultDir: "_build" },
    release: { defaultDir: "_build" },
    eunit: { defaultDir: "_build" },
    ct: { defaultDir: "_build" },
  } }, ["rebar3"]),
  ...buildTable({ longValues: ["warnings-as-errors", "force", "parallel", "verbose", "quiet", "color", "no-prune-code-paths", "no-optional-deps", "no-archives-check", "no-deps-check", "no-checkout-deps", "no-symlink-deps", "no-update-deps", "no-upgrade-deps", "no-fetch-deps", "no-compile-deps"], subs: {
    compile: { defaultDir: "_build" },
    test: { defaultDir: "_build" },
    "escript.build": { defaultDir: "." },
    release: { defaultDir: "_build" },
  } }, ["mix"]),
  ...buildTable({ longValues: ["target", "warnings-as-errors", "no-print-progress", "package", "module", "out", "path", "compiler", "mode", "runtime", "erlang", "javascript", "deno", "node", "bun"], subs: {
    build: { defaultDir: "build" },
    test: { defaultDir: "build" },
    run: { defaultDir: "build" },
    check: { defaultDir: "build" },
  } }, ["gleam"]),
  ...buildTable({ longValues: ["prefix", "libdir", "includedir", "bindir", "datadir", "mandir", "infodir", "sysconfdir", "localstatedir", "sharedstatedir", "runstatedir", "oldincludedir", "docdir", "htmldir", "dvidir", "pdfdir"], subs: {
    build: { dirLong: ["prefix"], defaultDir: "zig-out" },
    test: { dirLong: ["prefix"], defaultDir: ".zig-cache" },
    "build-exe": { longValues: ["femit-bin", "femit-asm", "femit-llvm-ir", "femit-llvm-bc", "femit-h", "femit-docs", "name", "target", "mcpu", "ofmt", "O", "mod", "dep", "pkg-begin", "pkg-end", "main-pkg-path"], outLong: ["femit-bin"], stemDefault: true, suppressLong: ["fno-emit-bin"] },
    "build-lib": { longValues: ["femit-bin", "name", "target", "mcpu", "ofmt", "O"], outLong: ["femit-bin"], stemDefault: true },
    "build-obj": { longValues: ["femit-bin", "name", "target", "mcpu", "ofmt", "O"], outLong: ["femit-bin"], derivedExt: ".o" },
    cc: CC,
    "c++": CC,
  } }, ["zig"]),
  ...buildTable({ longValues: ["out", "outdir", "nimcache", "path", "define", "d", "opt", "cpu", "os", "cc", "gcc.exe", "gcc.linkerexe", "clang.exe", "clang.linkerexe", "vcc.exe", "vcc.linkerexe"], outLong: ["out"], dirLong: ["outdir"], stemDefault: true, stemBeside: true, subs: {
    c: { outLong: ["out"], dirLong: ["outdir"], stemDefault: true, stemBeside: true },
    compile: { outLong: ["out"], dirLong: ["outdir"], stemDefault: true, stemBeside: true },
    cpp: { outLong: ["out"], dirLong: ["outdir"], stemDefault: true, stemBeside: true },
    js: { outLong: ["out"], dirLong: ["outdir"], derivedExt: ".js" },
  } }, ["nim"]),
  ...buildTable({ longValues: ["output", "o", "release", "debug", "no-debug", "single-module", "threads", "target", "mcpu", "mattr", "link-flags", "define", "D", "prelude", "warnings", "error-trace"], shortValues: "oD", subs: {
    build: { outShort: "o", stemDefault: true },
    docs: { dirLong: ["output"], defaultDir: "docs" },
  } }, ["crystal"]),
  ...buildTable({ singleValues: ["of", "od", "op", "oq", "ox", "Xf", "X", "I", "J", "L", "P", "version", "debug", "release", "unittest", "cov"], outLong: ["of"], dirLong: ["od"], stemDefault: true }, ["dmd", "ldc2", "ldmd2"]),
  ...buildTable({ outShort: "o", longValues: ["pkg", "girdir", "vapidir", "metadatadir", "target-glib", "profile", "cc", "cc-options", "Xcc", "Xlinker", "define", "D", "enable-experimental", "enable-experimental-non-null", "enable-gobject-tracing", "enable-mem-profiler"], shortValues: "oD", stemDefault: true }, ["valac"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "prod", "debug", "g", "cg", "shared", "static", "cc", "cflags", "ldflags", "define", "d", "os", "arch", "target"], shortValues: "od", stemDefault: true, stemBeside: true }, ["v"]),
  ...buildTable({ longValues: ["out", "o", "target", "microarch", "opt", "debug", "release", "sanitize", "define", "collection", "extra-linker-flags", "extra-assembler-flags", "build-mode", "no-bounds-check", "no-type-assert", "no-crt"], outLong: ["out"], subs: {
    build: { outLong: ["out"], stemDefault: true },
    run: { outLong: ["out"], stemDefault: true },
    test: { outLong: ["out"], stemDefault: true },
    check: { mode: "never" },
  } }, ["odin"]),
  ...buildTable({ outLong: ["outDir", "outFile", "declarationDir", "tsBuildInfoFile"], dirLong: ["outDir", "declarationDir"], longValues: ["project", "p", "target", "module", "moduleResolution", "lib", "types", "typeRoots", "rootDir", "baseUrl", "paths", "jsx", "sourceMap", "inlineSourceMap", "declaration", "emitDeclarationOnly"], shortValues: "p", suppressLong: ["noEmit", "showConfig"], derivedExt: ".js" }, ["tsc"]),
  ...buildTable({ outLong: ["outfile", "outdir", "metafile"], dirLong: ["outdir"], longValues: ["bundle", "format", "platform", "target", "external", "loader", "define", "alias", "banner", "footer", "global-name", "main-fields", "conditions", "resolve-extensions", "tsconfig", "log-level"], stdoutDefault: true, suppressLong: ["analyze"] }, ["esbuild"]),
  ...buildTable({ outLong: ["file", "dir", "output.file", "output.dir"], outShort: "o", dirShort: "d", longValues: ["config", "c", "format", "f", "name", "n", "globals", "g", "external", "e", "plugin", "p", "input", "i", "output", "sourcemap"], shortValues: "cfngepi", stdoutDefault: true }, ["rollup"]),
  ...buildTable({ outLong: ["output-path", "output-filename"], dirLong: ["output-path"], longValues: ["config", "c", "mode", "env", "entry", "output-path", "output-filename", "output-public-path", "output-library", "output-library-target", "output-chunk-filename", "output-asset-module-filename", "devtool", "target", "watch", "w"], shortValues: "c", defaultDir: "dist", suppressLong: ["serve"] }, ["webpack"]),
  ...buildTable({ longValues: ["config", "c", "base", "mode", "m", "logLevel", "l", "clearScreen", "debug", "d", "filter", "f", "host", "port", "strictPort", "https"], shortValues: "cmldf", subs: {
    build: { dirLong: ["outDir"], defaultDir: "dist" },
  } }, ["vite"]),
  ...buildTable({ longValues: ["dist-dir", "public-url", "target", "log-level", "cache-dir", "config", "mode", "profile", "detailed-report", "reporter", "feature-flag", "env", "no-cache", "no-minify", "no-scope-hoist", "no-content-hash"], shortValues: "p", subs: {
    build: { dirLong: ["dist-dir"], defaultDir: "dist" },
    watch: { dirLong: ["dist-dir"], defaultDir: "dist" },
  } }, ["parcel"]),
  ...buildTable({ outLong: ["out-dir", "out-file"], dirLong: ["out-dir"], outShort: "o", dirShort: "d", longValues: ["config-file", "filename", "source-file-name", "source-root", "source-maps", "ignore", "only", "extensions", "copy-files", "include-dotfiles", "watch", "quiet", "verbose", "retain-lines", "compact", "minified"], stdoutDefault: true }, ["babel"]),
  ...buildTable({ outLong: ["out-dir"], dirLong: ["out-dir"], outShort: "o", dirShort: "d", longValues: ["config-file", "filename", "source-file-name", "source-root", "source-maps", "ignore", "only", "extensions", "copy-files", "watch", "quiet", "verbose", "log-watch-compilation", "is-module", "module", "script"], stdoutDefault: true }, ["swc"]),
  ...buildTable({ outLong: ["out-dir", "outDir"], dirLong: ["out-dir", "outDir"], longValues: ["format", "target", "platform", "entry", "config", "tsconfig", "external", "noExternal", "dts", "sourcemap", "minify", "clean", "splitting", "treeshake", "legacy-output", "cjsInterop"], defaultDir: "dist" }, ["tsup"]),
  ...buildTable({ outShort: "o", longValues: ["debug", "standalone", "s", "node", "no-browser-field", "browser-field", "ignore-missing", "transform", "t", "global-transform", "g", "plugin", "p", "external", "x", "require"], shortValues: "stgpxrueo", stdoutDefault: true }, ["browserify", "watchify"]),
  ...buildTable({ outShort: "o", longValues: ["compress", "c", "mangle", "m", "output", "o", "source-map", "toplevel", "name-cache", "ie8", "safari10", "module", "wrap", "enclose", "keep-fnames", "keep-classnames"], shortValues: "cmobfd", stdoutDefault: true }, ["terser", "uglifyjs"]),
  ...buildTable({ outLong: ["js_output_file"], longValues: ["js", "js_output_file", "compilation_level", "warning_level", "language_in", "language_out", "externs", "define", "D", "entry_point", "dependency_mode", "module_resolution", "process_common_js_modules", "transform_amd_modules", "angular_pass", "polymer_pass"], shortValues: "D", stdoutDefault: true }, ["closure-compiler", "google-closure-compiler"]),
  ...buildTable({ longValues: ["outdir", "outfile", "target", "format", "external", "packages", "splitting", "minify", "sourcemap", "root", "entrypoints", "public-path", "env", "define", "loader", "banner"], subs: {
    build: { outLong: ["outfile"], dirLong: ["outdir"], stdoutDefault: true },
  } }, ["bun"]),
  ...buildTable({ longValues: ["output", "o", "target", "config", "import-map", "lock", "vendor", "no-remote", "cached-only", "reload", "unstable", "allow-all", "allow-env", "allow-ffi", "allow-hrtime", "allow-net"], shortValues: "o", subs: {
    compile: { outLong: ["output"], outShort: "o", stemDefault: true },
    bundle: { mode: "last", stdoutDefault: true },
  } }, ["deno"]),
  ...buildTable({ longValues: ["out-dir", "target", "mode", "scope", "weak-refs", "reference-types", "multivalue", "bulk-memory", "threads", "simd", "relaxed-simd", "exception-handling", "gc", "function-references", "tail-call", "extended-const"], subs: {
    build: { dirLong: ["out-dir"], defaultDir: "pkg" },
    pack: { dirLong: ["out-dir"], defaultDir: "pkg" },
    test: { dirLong: ["out-dir"], defaultDir: "pkg" },
  } }, ["wasm-pack"]),
  ...buildTable({ longValues: ["dist", "release", "public-url", "filehash", "root-certificate", "tls-key-path", "tls-cert-path", "address", "port", "open", "no-autoreload", "watch", "offline", "frozen", "locked", "config"], subs: {
    build: { dirLong: ["dist"], defaultDir: "dist" },
    serve: { dirLong: ["dist"], defaultDir: "dist" },
    watch: { dirLong: ["dist"], defaultDir: "dist" },
  } }, ["trunk"]),
  ...buildTable({ longValues: ["experimental-https", "experimental-https-key", "experimental-https-cert", "experimental-https-ca", "turbo", "turbopack", "webpack", "debug", "profile", "experimental-build-mode", "experimental-app-only", "experimental-debug-memory-usage", "experimental-upload-trace", "experimental-next-config-strip-types", "experimental-cpu-prof", "experimental-test-mode"], subs: {
    build: { defaultDir: ".next" },
  } }, ["next"]),
  ...buildTable({ longValues: ["preset", "dotenv", "logLevel", "cwd", "rootDir", "srcDir", "buildDir", "modulesDir", "workspaceDir", "alias", "extensions", "ignore", "ignorePrefix", "ignoreOptions", "watch", "watchers"], subs: {
    build: { defaultDir: ".output" },
    generate: { defaultDir: ".output" },
    prepare: { defaultDir: ".nuxt" },
  } }, ["nuxt", "nuxi"]),
  ...buildTable({ mode: "last", stdoutDefault: true, longValues: ["load-path", "style", "source-map", "embed-source-map", "embed-sources", "error-css", "update", "watch", "poll", "stop-on-error", "interactive", "color", "no-color", "unicode", "trace", "quiet"], shortValues: "I" }, ["sass", "scss"]),
  ...buildTable({ mode: "last", stdoutDefault: true, longValues: ["include-path", "source-map", "source-map-rootpath", "source-map-basepath", "source-map-include-source", "source-map-inline", "source-map-url", "source-map-map-inline", "rootpath", "relative-urls", "strict-imports", "insecure", "no-js", "lint", "clean-css", "compress"], shortValues: "I" }, ["lessc"]),
  ...buildTable({ outLong: ["out"], dirShort: "o", longValues: ["out", "compress", "watch", "sourcemap", "include", "I", "use", "u", "define", "D", "import", "i", "prefix", "P", "css", "c"], shortValues: "oIuDiPc", stdoutDefault: true }, ["stylus"]),
  ...buildTable({ outLong: ["output", "dir"], outShort: "o", dirShort: "d", longValues: ["config", "c", "use", "u", "parser", "syntax", "stringifier", "map", "no-map", "ext", "base", "replace", "r", "verbose", "w", "watch"], shortValues: "cuodrw", stdoutDefault: true }, ["postcss"]),
  ...buildTable({ outLong: ["output", "o"], outShort: "o", longValues: ["input", "i", "output", "o", "config", "c", "postcss", "p", "content", "minify", "m", "watch", "w", "poll", "help", "version"], shortValues: "iocpmw", stdoutDefault: true }, ["tailwindcss"]),
  ...buildTable({ outLong: ["output-file", "o"], outShort: "o", longValues: ["minify", "bundle", "sourcemap", "targets", "drafts", "custom-media", "custom-selectors", "nesting", "is-selector", "logical-properties", "colors", "alpha-colors", "color-function", "clamp", "lab-colors", "oklab-colors"], stdoutDefault: true }, ["lightningcss"]),
  ...buildTable({ outLong: ["output-dir", "compile-dir", "output", "o"], dirShort: "o", longValues: ["compile", "compile-dir", "output-dir", "output", "o", "bare", "map", "no-header", "watch", "w", "print", "p", "stdio", "s", "interactive", "i"], shortValues: "owpsiejrt", requireShort: "c", derivedExt: ".js" }, ["coffee"]),
  ...buildTable({ longValues: ["output", "optimize", "debug", "docs", "report", "compiler", "elm-version", "package", "packages", "source-directories", "test-dependencies", "dependencies", "exact-dependencies", "elm-home", "elm-stuff", "elm-json"], subs: {
    make: { outLong: ["output"], defaultDir: "index.html" },
  } }, ["elm"]),
  ...buildTable({ longValues: ["output", "o", "comments", "censor-lib", "censor-code", "no-prefix", "prefix", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", subs: {
    compile: { dirLong: ["output"], dirShort: "o", defaultDir: "output" },
  } }, ["purs"]),
  ...buildTable({ longValues: ["output", "source-maps", "comments", "censor-lib", "censor-code", "no-prefix", "prefix"], subs: {
    build: { defaultDir: "output" },
    test: { defaultDir: "output" },
    run: { defaultDir: "output" },
    bundle: { outLong: ["output"], stdoutDefault: true },
  } }, ["spago"]),
  ...buildTable({ longValues: ["R", "Q", "I", "load", "require", "top", "batch", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "RQI", derivedExt: ".vo" }, ["coqc"]),
  ...buildTable({ outShort: "o", longValues: ["f", "o", "R", "Q", "I", "load", "require", "top", "batch"], shortValues: "foRQI", defaultDir: "Makefile" }, ["coq_makefile"]),
  ...buildTable({ outShort: "o", longValues: ["root", "D", "o", "c", "deps", "print-prefix", "print-libdir"], shortValues: "Doc", stdoutDefault: true }, ["lean"]),
  ...buildTable({ longValues: ["dir", "d", "file", "f", "config", "root", "package", "target", "jobs", "verbose", "quiet", "silent", "dry-run", "check", "test", "run"], shortValues: "df", subs: {
    build: { defaultDir: ".lake" },
    test: { defaultDir: ".lake" },
    exe: { defaultDir: ".lake" },
  } }, ["lake"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "debug", "release", "optimize", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", stemDefault: true, stemBeside: true }, ["fpc", "ppcx64", "ppc386"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "debug", "release", "optimize", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", stemDefault: true }, ["gnatmake"]),
  ...buildTable({ longValues: ["P", "X", "j", "v", "q", "s", "n", "f", "c", "l", "a", "b", "d", "e", "g", "h"], shortValues: "PXj", defaultDir: "obj" }, ["gprbuild"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "debug", "release", "optimize", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", defaultDir: "luac.out" }, ["luac", "luajit"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "debug", "release", "optimize", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", derivedExt: ".mrb" }, ["mrbc"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "debug", "release", "optimize", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", defaultDir: "a.out" }, ["pp"]),
  ...buildTable({ operandDir: true, longValues: ["d", "ddir", "f", "force", "q", "quiet", "l", "legacy", "b", "invalidation-mode", "j", "jobs", "x", "exclude", "i", "include"], shortValues: "dfqlbjxispeo" }, ["compileall"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "debug", "release", "optimize", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", derivedExt: ".c" }, ["cython", "cythonize"]),
  ...buildTable({ dirLong: ["output-dir"], longValues: ["output-dir", "output-filename", "mode", "standalone", "onefile", "module", "package", "include-package", "include-module", "include-plugin", "enable-plugin", "disable-plugin", "nofollow-import-to", "follow-import-to", "follow-imports", "show-progress"], defaultDir: "." }, ["nuitka"]),
  ...buildTable({ dirLong: ["distpath"], longValues: ["distpath", "workpath", "specpath", "name", "n", "onefile", "F", "onedir", "D", "spec-file", "a", "ascii", "clean", "log-level", "upx-dir", "noupx"], shortValues: "nFDacwispr", defaultDir: "dist" }, ["pyinstaller", "PyInstaller"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "console-script", "c", "entry-point", "e", "python", "p", "site-packages", "s", "compressed", "no-compress", "preamble", "root", "build-id", "no-build-id"], shortValues: "oceps", stdoutDefault: true }, ["shiv"]),
  ...buildTable({ outShort: "o", longValues: ["o", "output", "python", "p", "main", "m", "compress", "c", "help", "version", "verbose", "quiet", "silent", "dry-run", "check", "test"], shortValues: "opm", derivedExt: ".pyz" }, ["zipapp"]),
  ...buildTable({ longValues: ["C", "f", "file", "makefile", "j", "jobs", "l", "load-average", "o", "old-file", "assume-old", "W", "what-if", "new-file", "assume-new", "I"], shortValues: "CfjloWIBstwOrRpEVh", chdirShort: "C", suppressShort: "nq", suppressLong: ["dry-run", "just-print", "recon", "question", "print-data-base", "print-targets"], defaultDir: "." }, ["make", "gmake", "bmake", "nmake"]),
  ...buildTable({ longValues: ["C", "f", "file", "j", "jobs", "l", "load-average", "k", "keep-going", "n", "dry-run", "t", "tool", "d", "debug", "v"], shortValues: "Cfjlktdvh", chdirShort: "C", suppressShort: "n", suppressLong: ["dry-run"], suppressOpts: ["t"], defaultDir: "." }, ["ninja", "samu"]),
  ...buildTable({ dirLong: ["build", "B", "install-prefix", "prefix"], dirShort: "B", longValues: ["S", "B", "G", "T", "A", "D", "U", "C", "build", "install", "open", "find-package", "graphviz", "system-information", "log-level", "preset"], shortValues: "SBGTADUCjtvh", defaultDir: "." }, ["cmake"]),
  ...buildTable({ longValues: ["C", "prefix", "libdir", "includedir", "bindir", "datadir", "mandir", "infodir", "sysconfdir", "localstatedir", "sharedstatedir", "runstatedir", "oldincludedir", "docdir", "htmldir", "dvidir"], shortValues: "C", subs: {
    setup: { operandAt: 0 },
    configure: { operandAt: 0 },
    compile: { dirShort: "C", defaultDir: "." },
    test: { dirShort: "C", defaultDir: "." },
    install: { dirLong: ["destdir"], defaultDir: "." },
  } }, ["meson"]),
  ...buildTable({ longValues: ["file", "f", "pom-file", "settings", "s", "global-settings", "gs", "toolchains", "t", "define", "D", "property", "activate-profiles", "P", "offline", "o"], shortValues: "fstDPoUCcbeXVvh", projectLong: ["file", "pom-file"], projectShort: "f", subs: {
    compile: { defaultDir: "target" },
    test: { defaultDir: "target" },
    package: { defaultDir: "target" },
    verify: { defaultDir: "target" },
    install: { defaultDir: "target" },
    deploy: { defaultDir: "target" },
  } }, ["mvn", "mvnw"]),
  ...buildTable({ longValues: ["project-dir", "p", "settings-file", "c", "build-file", "b", "init-script", "I", "gradle-user-home", "g", "offline", "parallel", "max-workers", "configure-on-demand", "build-cache", "no-build-cache"], shortValues: "pcbIgxtqidsSvh", projectLong: ["project-dir"], projectShort: "p", suppressLong: ["dry-run"], suppressShort: "m", subs: {
    build: { defaultDir: "build" },
    assemble: { defaultDir: "build" },
    test: { defaultDir: "build" },
    check: { defaultDir: "build" },
    jar: { defaultDir: "build" },
    war: { defaultDir: "build" },
    ear: { defaultDir: "build" },
    bootJar: { defaultDir: "build" },
    bootWar: { defaultDir: "build" },
  } }, ["gradle", "gradlew"]),
  ...buildTable({ longValues: ["sbt-dir", "sbt-boot", "sbt-global", "sbt-ivy", "ivy", "mem", "debug", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval", "playground"], subs: {
    compile: { defaultDir: "target" },
    test: { defaultDir: "target" },
    package: { defaultDir: "target" },
    assembly: { defaultDir: "target" },
    publishLocal: { defaultDir: "target" },
  } }, ["sbt"]),
  ...buildTable({ longValues: ["home", "j", "jobs", "keep-going", "k", "offline", "bsp", "interactive", "i", "help", "h", "version", "v", "verbose", "quiet", "silent"], shortValues: "jkihv", defaultDir: "out" }, ["mill", "millw"]),
  ...buildTable({ longValues: ["output_base", "output_user_root", "install_base", "repository_cache", "distdir", "experimental_repository_cache_hardlinks", "experimental_repository_cache_urls_as_default_canonical_id", "experimental_repository_disable_download", "experimental_repository_disable_execute", "experimental_repository_disable_fetch", "experimental_repository_disable_extract", "experimental_repository_disable_patch", "experimental_repository_disable_build", "experimental_repository_disable_test", "experimental_repository_disable_run", "experimental_repository_disable_query"], subs: {
    build: { defaultDir: "bazel-bin" },
    test: { defaultDir: "bazel-testlogs" },
    run: { defaultDir: "bazel-bin" },
    coverage: { defaultDir: "bazel-out" },
  } }, ["bazel", "bazelisk"]),
  ...buildTable({ longValues: ["isolation-dir", "config-file", "config", "modifier", "target-platforms", "modifier-platforms", "show-output", "show-full-output", "show-simple-output", "show-json-output", "show-output-format", "show-output-template", "show-output-file", "show-output-dir", "show-output-path", "show-output-location"], subs: {
    build: { defaultDir: "buck-out" },
    test: { defaultDir: "buck-out" },
    run: { defaultDir: "buck-out" },
  } }, ["buck2", "buck"]),
  ...buildTable({ longValues: ["pants-config-files", "pantsrc-files", "pants-workdir", "pants-distdir", "pants-local-store-dir", "pants-named-caches-dir", "pants-ca-certs-path", "pants-ignore-warnings", "pants-print-stacktrace", "pants-dynamic-ui", "pants-dynamic-ui-renderer", "pants-colors", "pants-level", "pants-log-level", "pants-logdir", "pants-log-files"], subs: {
    package: { defaultDir: "dist" },
    test: { defaultDir: "dist" },
    run: { defaultDir: "dist" },
  } }, ["pants"]),
  ...buildTable({ longValues: ["repo_root", "config", "profile", "verbosity", "v", "quiet", "q", "plain_output", "colour", "color", "no_colour", "no_color", "show_all_output", "show_output", "show_full_output", "show_simple_output"], shortValues: "vq", subs: {
    build: { defaultDir: "plz-out" },
    test: { defaultDir: "plz-out" },
    run: { defaultDir: "plz-out" },
  } }, ["plz", "please"]),
  ...buildTable({ longValues: ["buildfile", "f", "file", "lib", "listener", "logger", "inputhandler", "property", "D", "keep-going", "k", "quiet", "q", "silent", "S", "verbose"], shortValues: "fDkqSvdehs", suppressShort: "p", suppressLong: ["projecthelp", "diagnostics"], defaultDir: "." }, ["ant"]),
  ...buildTable(CC, ["aocc", "armclang", "xlc", "xlC", "pgcc", "pgc++", "nvc", "nvc++", "nvfortran", "ftn", "mpicc", "mpicxx", "mpic++", "mpifort", "mpif90", "mpif77", "h5cc", "h5c++", "h5fc", "craycc", "crayc++", "crayftn"]),
  ...buildTable({ outShort: "o", defaultDir: "a.out", longValues: ["output"], outLong: ["output"], shortValues: "Llyu", singleValues: ["oformat", "m", "plugin", "sysroot"] }, ["ld.gold", "ld.bfd", "ld.mold"]),
  ...buildTable({ mode: "never" }, ["llvm-size", "llvm-strings", "wasm-objdump", "otool", "dumpbin", "file", "lddtree", "scanelf"]),
  ...buildTable({ mode: "inplace", longValues: ["output", "o"] }, ["wasm-strip"]),
  ...buildTable({ outShort: "o", stdoutDefault: true, longValues: ["output", "name", "debug-names", "enable", "disable"] }, ["wasm2c", "wasm-decompile"]),
  ...buildTable({ outLong: ["output"], longValues: ["thin", "remove", "extract", "arch", "output", "create", "info", "detailed_info", "archs", "verify_arch", "segalign", "sectcreate", "segaddr", "segprot", "pagezero_size", "headerpad", "headerpad_max_install_names"], stdoutDefault: true }, ["lipo"]),
  ...buildTable({ mode: "last", inplaceSingle: true, longValues: ["id", "change", "add_rpath", "rpath", "delete_rpath", "install_name", "compatibility_version", "current_version"] }, ["install_name_tool"]),
  ...buildTable({ mode: "last", longValues: ["d", "m", "s", "i", "e", "o"] }, ["fasm"]),
  ...buildTable({ dirLong: ["out-dir"], dirShort: "o", longValues: ["out-dir", "edition", "crate-name", "crate-type", "theme", "markdown-css", "html-in-header", "html-before-content", "html-after-content", "default-theme", "check", "test", "passes", "no-defaults"], defaultDir: "doc" }, ["rustdoc"]),
  ...buildTable({ outShort: "o", stdoutDefault: true, longValues: ["output", "header", "crate", "style", "config", "language", "prefix", "sys-include", "include", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD" }, ["bindgen"]),
  ...buildTable({ outShort: "o", outLong: ["output"], stdoutDefault: true, longValues: ["output", "header", "crate", "style", "config", "language", "prefix", "sys-include", "include", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD" }, ["cbindgen"]),
  ...buildTable({ dirLong: ["out-dir"], longValues: ["out-dir", "out-name", "target", "mode", "weak-refs", "reference-types", "multivalue", "bulk-memory", "threads", "simd", "exception-handling", "gc", "typescript", "no-typescript", "nodejs", "web", "bundler", "deno", "no-modules", "global"], defaultDir: "." }, ["wasm-bindgen"]),
  ...buildTable({ outLong: ["cpp_out", "python_out", "java_out", "csharp_out", "js_out", "ts_out", "go_out", "ruby_out", "php_out", "objc_out", "swift_out", "kotlin_out", "scala_out", "rust_out", "descriptor_set_out", "grpc_out", "grpc_cpp_out", "grpc_python_out", "grpc_java_out", "grpc_go_out", "grpc_node_out", "grpc_web_out", "grpc_ruby_out", "grpc_php_out", "grpc_csharp_out", "grpc_objc_out", "grpc_swift_out", "grpc_kotlin_out", "grpc_scala_out", "grpc_rust_out", "grpc_ts_out"], longValues: ["proto_path", "plugin", "descriptor_set_in", "experimental_allow_proto3_optional", "cpp_opt", "python_opt", "java_opt", "csharp_opt", "js_opt", "go_opt", "ruby_opt", "php_opt", "objc_opt", "swift_opt", "kotlin_opt", "scala_opt", "rust_opt", "grpc_opt", "grpc_cpp_opt", "grpc_python_opt", "grpc_java_opt", "grpc_go_opt", "grpc_node_opt", "grpc_web_opt", "grpc_ruby_opt", "grpc_php_opt", "grpc_csharp_opt", "grpc_objc_opt", "grpc_swift_opt", "grpc_kotlin_opt", "grpc_scala_opt", "grpc_rust_opt", "grpc_ts_opt", "dependency_out", "error_format", "print_free_field_numbers", "decode", "decode_raw", "encode"], shortValues: "I", stdoutDefault: true }, ["protoc"]),
  ...buildTable({ longValues: ["template", "path", "config", "image", "output", "o", "type", "exclude-paths", "exclude-imports", "error-format", "timeout", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", subs: {
    generate: { defaultDir: "." },
    build: { outShort: "o", stdoutDefault: true },
  } }, ["buf"]),
  ...buildTable({ dirShort: "o", longValues: ["cpp", "python", "go", "java", "csharp", "rust", "ts", "swift", "kotlin", "php", "dart", "lua", "lobster", "nim", "json", "jsonschema", "proto", "grpc", "filename-suffix", "filename-ext", "include-prefix", "keep-prefix", "reflect-names", "gen-mutable", "gen-object-api", "gen-compare", "gen-name-strings", "defaults-json", "unknown-json", "natural-utf8", "defaults", "strict-json", "allow-non-utf8", "natural-utf8", "force-empty", "force-empty-vectors", "flex-buffers", "no-prefix", "scoped-enums", "gen-onefile", "filename", "path", "include-path", "I", "output-path", "o"], shortValues: "Io", defaultDir: "." }, ["flatc"]),
  ...buildTable({ dirLong: ["out"], dirShort: "o", longValues: ["gen", "out", "I", "include", "r", "recurse", "strict", "nowarn", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oI", defaultDir: "." }, ["thrift"]),
  ...buildTable({ dirShort: "o", longValues: ["package", "lib", "encoding", "message-format", "long-messages", "atn", "no-atn", "visitor", "no-visitor", "listener", "no-listener", "depend", "D", "Werror", "Xlog", "XdbgST", "XdbgSTWait", "Xforce-atn", "Xexact-output-dir"], shortValues: "o", defaultDir: "." }, ["antlr4", "antlr"]),
  ...buildTable({ outShort: "o", longValues: ["python", "go", "java", "csharp", "ruby", "php", "lua", "perl", "tcl", "r", "octave", "scilab", "guile", "mzscheme", "chicken", "pike", "javascript", "d", "xml", "c++", "objc", "outdir", "outfile", "o", "I", "include", "define", "D", "module", "namespace", "package", "interface", "header", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oID", defaultDir: "." }, ["swig"]),
  ...buildTable({ outShort: "o", longValues: ["defines", "file-prefix", "name-prefix", "output", "graph", "report", "warnings", "feature", "language", "skeleton", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD", derivedExt: ".tab.c" }, ["bison", "yacc"]),
  ...buildTable({ outShort: "o", longValues: ["outfile", "header-file", "tables-file", "tables-serialize", "prefix", "yyclass", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oDP", defaultDir: "lex.yy.c" }, ["flex", "lex"]),
  ...buildTable({ outShort: "o", longValues: ["output", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD", derivedExt: ".c" }, ["ragel"]),
  ...buildTable({ outShort: "o", stdoutDefault: true, longValues: ["output", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD" }, ["re2c"]),
  ...buildTable({ outLong: ["output-file"], stdoutDefault: true, longValues: ["output-file", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "D" }, ["gperf"]),
  ...buildTable({ outShort: "o", longValues: ["output", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD", derivedExt: ".hs" }, ["alex"]),
  ...buildTable({ outShort: "o", outLong: ["outfile"], longValues: ["outfile", "info", "array", "ghc", "coerce", "strict", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD", derivedExt: ".hs" }, ["happy"]),
  ...buildTable({ dirLong: ["odir"], dirShort: "o", longValues: ["odir", "title", "package-name", "package-version", "prologue", "css", "theme", "source-base", "source-module", "source-entity", "source-entity-line", "comments", "ignore-all-exports", "optghc", "ghc-options", "ghc-version", "ghc-libdir", "verbosity", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", defaultDir: "." }, ["haddock"]),
  ...buildTable({ outShort: "o", longValues: ["output", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD", derivedExt: ".ml" }, ["ocamllex"]),
  ...buildTable({ longValues: ["define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "D", derivedExt: ".ml" }, ["ocamlyacc"]),
  ...buildTable({ outLong: ["base"], longValues: ["base", "external-tokens", "infer", "list-errors", "table", "code", "grammar", "suggest-ocamlyacc", "explain", "trace", "dump", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], derivedExt: ".ml" }, ["menhir"]),
  ...buildTable({ longValues: ["config", "c", "schema", "s", "document", "d", "output", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "csdo", subs: {
    generate: { defaultDir: "." },
  } }, ["sqlc"]),
  ...buildTable({ longValues: ["config", "out", "schema", "dialect", "driver", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], subs: {
    generate: { dirLong: ["out"], defaultDir: "drizzle" },
    push: { defaultDir: "drizzle" },
    migrate: { defaultDir: "drizzle" },
  } }, ["drizzle-kit"]),
  ...buildTable({ longValues: ["config", "c", "schema", "s", "document", "d", "output", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "csdo", defaultDir: "." }, ["graphql-codegen", "graphql-code-generator"]),
  ...buildTable({ longValues: ["generator-name", "g", "input-spec", "i", "output", "o", "config", "c", "template-dir", "t", "api-package", "model-package", "invoker-package", "group-id", "artifact-id", "artifact-version", "library", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "gioc", subs: {
    generate: { dirShort: "o", defaultDir: "." },
  } }, ["openapi-generator-cli", "openapi-generator", "swagger-codegen", "swagger-codegen-cli"]),
  ...buildTable({ longValues: ["destination", "d", "package", "p", "version", "app-version", "sign", "key", "keyring", "passphrase-file", "dependency-update", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "dp", subs: {
    package: { dirShort: "d", defaultDir: "." },
    dependency: { defaultDir: "charts" },
  } }, ["helm"]),
  ...buildTable({ longValues: ["output", "o", "enable-helm", "enable-alpha-plugins", "enable-exec", "load-restrictor", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", subs: {
    build: { outShort: "o", stdoutDefault: true },
  } }, ["kustomize"]),
  ...buildTable({ outShort: "o", longValues: ["output", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oDILl", stemDefault: true }, ["cobc"]),
  ...buildTable({ longValues: ["scala", "jvm", "java-home", "dependency", "dep", "repository", "repo", "resource-dir", "main-class", "output", "o", "assembly", "native", "js", "python", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", subs: {
    compile: { defaultDir: ".scala-build" },
    package: { outShort: "o", defaultDir: "." },
    run: { defaultDir: ".scala-build" },
    test: { defaultDir: ".scala-build" },
  } }, ["scala-cli"]),
  ...buildTable({ longValues: ["output", "o", "launcher", "embed-dlls", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", subs: {
    exe: { outShort: "o", stemDefault: true },
    make: { defaultDir: "compiled" },
    setup: { defaultDir: "compiled" },
  } }, ["raco"]),
  ...buildTable({ outShort: "o", longValues: ["output", "exe", "link", "define", "D", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oD", stemDefault: true }, ["gsc", "bigloo", "gosh"]),
  ...buildTable({ dirShort: "d", longValues: ["classpath", "class-path", "sourcepath", "bootclasspath", "extdirs", "endorseddirs", "processorpath", "processor", "release", "source", "target", "encoding", "module-path", "add-modules", "limit-modules", "patch-module", "cp"], shortValues: "cp", derivedExt: ".class" }, ["ecj", "ajc"]),
  ...buildTable({ outShort: "o", longValues: ["output", "class-path", "cp", "module-path", "p", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "ocp", stemDefault: true }, ["native-image"]),
  ...buildTable({ longValues: ["module-path", "p", "class-path", "cp", "compress", "hashes", "date", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "p", subs: {
    create: { operandAt: 0 },
  } }, ["jmod"]),
  ...buildTable({ longValues: ["config", "c", "mode", "env", "entry", "output-path", "output-filename", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { dirLong: ["output-path"], defaultDir: "dist" },
  } }, ["rspack", "rsbuild", "farm"]),
  ...buildTable({ longValues: ["config", "c", "mode", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { defaultDir: "build" },
  } }, ["snowpack"]),
  ...buildTable({ longValues: ["config", "root", "outDir", "site", "base", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], subs: {
    build: { dirLong: ["outDir"], defaultDir: "dist" },
    check: { defaultDir: ".astro" },
    sync: { defaultDir: ".astro" },
  } }, ["astro"]),
  ...buildTable({ longValues: ["config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { defaultDir: ".svelte-kit" },
    sync: { defaultDir: ".svelte-kit" },
  } }, ["svelte-kit"]),
  ...buildTable({ longValues: ["config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    "vite:build": { defaultDir: "build" },
    build: { defaultDir: "build" },
  } }, ["remix"]),
  ...buildTable({ longValues: ["config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { defaultDir: "public" },
  } }, ["gatsby"]),
  ...buildTable({ dirShort: "d", longValues: ["destination", "d", "source", "s", "config", "theme", "t", "baseURL", "b", "environment", "e", "contentDir", "layoutDir", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "dsteb", defaultDir: "public", suppressOperands: ["server", "new", "version", "env", "config", "list", "completion", "gen", "mod", "import", "convert"] }, ["hugo"]),
  ...buildTable({ longValues: ["destination", "d", "source", "s", "config", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "ds", subs: {
    build: { dirShort: "d", defaultDir: "_site" },
    serve: { dirShort: "d", defaultDir: "_site" },
  } }, ["jekyll"]),
  ...buildTable({ outLong: ["output"], longValues: ["output", "input", "i", "config", "c", "pathprefix", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "ic", defaultDir: "_site", suppressLong: ["serve", "watch", "dryrun", "version", "help"] }, ["eleventy", "11ty"]),
  ...buildTable({ longValues: ["config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    generate: { defaultDir: "public" },
    g: { defaultDir: "public" },
    deploy: { defaultDir: "public" },
    d: { defaultDir: "public" },
  } }, ["hexo"]),
  ...buildTable({ longValues: ["site-dir", "d", "config-file", "f", "theme", "t", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "dft", subs: {
    build: { dirShort: "d", dirLong: ["site-dir"], defaultDir: "site" },
    "gh-deploy": { dirShort: "d", dirLong: ["site-dir"], defaultDir: "site" },
  } }, ["mkdocs"]),
  ...buildTable({ longValues: ["b", "builder", "d", "doctree-dir", "c", "config-dir", "C", "D", "define", "t", "tag", "j", "jobs", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "bdcCDtj", operandAt: 1 }, ["sphinx-build"]),
  ...buildTable({ longValues: ["dest-dir", "d", "open", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "do", subs: {
    build: { dirShort: "d", dirLong: ["dest-dir"], defaultDir: "book" },
  } }, ["mdbook"]),
  ...buildTable({ longValues: ["output-dir", "o", "base-url", "u", "config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "ouc", subs: {
    build: { dirShort: "o", dirLong: ["output-dir"], defaultDir: "public" },
  } }, ["zola"]),
  ...buildTable({ dirShort: "o", longValues: ["output", "o", "settings", "s", "theme", "t", "theme-path", "path", "p", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "ostp", defaultDir: "output" }, ["pelican"]),
  ...buildTable({ longValues: ["config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { defaultDir: "output" },
  } }, ["nikola"]),
  ...buildTable({ longValues: ["config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { defaultDir: "build" },
  } }, ["docusaurus"]),
  ...buildTable({ longValues: ["config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { defaultDir: ".vitepress/dist" },
  } }, ["vitepress"]),
  ...buildTable({ longValues: ["config", "c", "output-dir", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "co", subs: {
    build: { dirShort: "o", dirLong: ["output-dir"], defaultDir: "storybook-static" },
  } }, ["storybook", "sb"]),
  ...buildTable({ longValues: ["configuration", "c", "output-path", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "c", subs: {
    build: { dirLong: ["output-path"], defaultDir: "dist" },
  } }, ["ng"]),
  ...buildTable({ longValues: ["output-path", "o", "environment", "e", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "oe", subs: {
    build: { dirShort: "o", dirLong: ["output-path"], defaultDir: "dist" },
  } }, ["ember"]),
  ...buildTable({ longValues: ["mode", "m", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "m", subs: {
    build: { defaultDir: "dist" },
  } }, ["quasar"]),
  ...buildTable({ longValues: ["prod", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], subs: {
    build: { defaultDir: "www" },
  } }, ["ionic"]),
  ...buildTable({ longValues: ["target", "bundles", "b", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "b", subs: {
    build: { defaultDir: "src-tauri/target" },
  } }, ["tauri", "cargo-tauri"]),
  ...buildTable({ longValues: ["config", "c", "publish", "p", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "cp", defaultDir: "dist" }, ["electron-builder"]),
  ...buildTable({ outShort: "o", dirLong: ["out-path"], longValues: ["out-path", "output", "o", "target", "t", "compress", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "otc", stemDefault: true }, ["pkg"]),
  ...buildTable({ outShort: "o", longValues: ["output", "o", "target", "t", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "ot", stemDefault: true }, ["nexe"]),
  ...buildTable({ dirShort: "o", dirLong: ["output-dir"], longValues: ["output-dir", "o", "template-dir", "t", "config", "c", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "otc", defaultDir: "html" }, ["pdoc"]),
  ...buildTable({ longValues: ["format", "f", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "f", subs: {
    build: { defaultDir: "dist" },
    publish: { defaultDir: "dist" },
  } }, ["flit"]),
  ...buildTable({ longValues: ["target", "t", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "t", subs: {
    build: { defaultDir: "dist" },
    publish: { defaultDir: "dist" },
  } }, ["hatch"]),
  ...buildTable({ longValues: ["format", "f", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "f", subs: {
    build: { defaultDir: "dist" },
    publish: { defaultDir: "dist" },
  } }, ["poetry", "pdm"]),
  ...buildTable({ longValues: ["out-dir", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", subs: {
    build: { dirLong: ["out-dir"], dirShort: "o", defaultDir: "dist" },
    publish: { defaultDir: "dist" },
  } }, ["uv"]),
  ...buildTable({ dirLong: ["outdir"], dirShort: "o", longValues: ["outdir", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", defaultDir: "dist" }, ["pybuild"]),
  ...buildTable({ longValues: ["verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], subs: {
    build: { defaultDir: "." },
  } }, ["gem"]),
  ...buildTable({ longValues: ["rakefile", "f", "libdir", "I", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "fI", suppressShort: "T", suppressLong: ["tasks", "describe", "dry-run"], defaultDir: "." }, ["rake"]),
  ...buildTable({ longValues: ["justfile", "f", "working-directory", "d", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "fd", suppressShort: "l", suppressLong: ["list", "summary", "dry-run", "evaluate", "show"], defaultDir: "." }, ["just"]),
  ...buildTable({ longValues: ["taskfile", "t", "dir", "d", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "td", suppressShort: "l", suppressLong: ["list", "summary", "dry", "dry-run"], defaultDir: "." }, ["task", "go-task"]),
  ...buildTable({ longValues: ["working-dir", "d", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "d", subs: {
    install: { defaultDir: "vendor" },
    update: { defaultDir: "vendor" },
    require: { defaultDir: "vendor" },
    remove: { defaultDir: "vendor" },
    "dump-autoload": { defaultDir: "vendor" },
    dumpautoload: { defaultDir: "vendor" },
  } }, ["composer"]),
  ...buildTable({ longValues: ["path", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], subs: {
    install: { defaultDir: "vendor/bundle" },
    update: { defaultDir: "vendor/bundle" },
  } }, ["bundle"]),
  ...buildTable({ outShort: "o", longValues: ["output", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", defaultDir: "configure" }, ["autoconf"]),
  ...buildTable({ longValues: ["verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], defaultDir: "." }, ["autoreconf", "automake", "libtoolize", "aclocal"]),
  ...buildTable({ outShort: "o", longValues: ["output", "o", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "o", defaultDir: "Makefile" }, ["qmake", "qmake6"]),
  ...buildTable({ longValues: ["verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], defaultDir: "." }, ["premake5", "premake"]),
  ...buildTable({ longValues: ["root", "args", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], subs: {
    gen: { operandAt: 0 },
  } }, ["gn"]),
  ...buildTable({ longValues: ["verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], subs: {
    build: { defaultDir: "build" },
    configure: { defaultDir: "build" },
  } }, ["waf"]),
  ...buildTable({ longValues: ["file", "f", "directory", "C", "verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], shortValues: "fC", suppressShort: "n", suppressLong: ["dry-run", "just-print", "recon", "question"], defaultDir: "." }, ["scons"]),
  ...buildTable({ longValues: ["verbose", "quiet", "silent", "dry-run", "check", "test", "run", "eval"], defaultDir: "build", suppressOperands: ["clean", "config", "create", "update", "show", "info"] }, ["xmake"]),
});

interface BuildScan {
  operands: string[];
  flags: Set<string>;
  long: Set<string>;
  opts: Map<string, string[]>;
}

function buildScan(args: string[], spec: BuildSpec): BuildScan {
  const scan: BuildScan = { operands: [], flags: new Set(), long: new Set(), opts: new Map() };
  const put = (key: string, value: string) => scan.opts.set(key, [...(scan.opts.get(key) ?? []), value]);
  const subs = Object.values(spec.subs ?? {});
  const all = [spec, ...subs];
  const longValues = new Set(all.flatMap((s) => [...(s.longValues ?? []), ...(s.outLong ?? []), ...(s.dirLong ?? []), ...(s.extraLong ?? []), ...(s.chdirLong ?? []), ...(s.projectLong ?? [])]));
  const singleValues = [...new Set(all.flatMap((s) => s.singleValues ?? []))].sort((a, b) => b.length - a.length);
  const shortValues = all.map((s) => (s.shortValues ?? "") + (s.outShort ?? "") + (s.dirShort ?? "") + (s.extraShort ?? "") + (s.chdirShort ?? "") + (s.projectShort ?? "")).join("");
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-") || /^-\d/.test(word)) { scan.operands.push(word); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const colon = word.indexOf(":");
      const cut = eq !== -1 ? eq : colon !== -1 && longValues.has(word.slice(2, colon)) ? colon : -1;
      const name = cut === -1 ? word.slice(2) : word.slice(2, cut);
      if (cut !== -1) put(name, word.slice(cut + 1));
      else if (longValues.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    const single = singleValues.find((name) => body === name || body.startsWith(name + "=") || body.startsWith(name + ":") || (name.length > 2 && body.startsWith(name) && /[:=]/.test(body[name.length] ?? "")));
    if (single) {
      const tail = body.slice(single.length).replace(/^[:=]/, "");
      if (tail) put(single, tail);
      else if (args[i + 1] !== undefined) put(single, args[++i]!);
      continue;
    }
    const eq = body.indexOf("=");
    if (eq !== -1 && longValues.has(body.slice(0, eq))) { put(body.slice(0, eq), body.slice(eq + 1)); continue; }
    const colon = body.indexOf(":");
    if (colon !== -1 && longValues.has(body.slice(0, colon))) { put(body.slice(0, colon), body.slice(colon + 1)); continue; }
    if (longValues.has(body) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) { put(body, args[++i]!); continue; }
    if (longValues.has(body)) { scan.long.add(body); for (const letter of body) scan.flags.add(letter); continue; }
    const attached = singleValues.find((name) => ["of", "od", "op", "oq", "ox"].includes(name) && body.startsWith(name) && body.length > name.length);
    if (attached) { put(attached, body.slice(attached.length).replace(/^[:=]/, "")); continue; }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (shortValues.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^[:=]/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const buildLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

const buildStem = (file: string) => path.basename(file).replace(/\.[^.]+$/, "");
const buildDerived = (file: string, ext: string) => file.replace(/\.[^/.]+$/, "") + ext;

function buildWrites(words: string[], dir: string): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? buildWrites(args.slice(at + 1), dir) : [];
  }
  if (["ccache", "sccache", "distcc", "icecc"].includes(verb) && args[0]) return buildWrites(args, dir);
  if (/^(?:pnpm|npx|pnpx|npm|yarn|bunx)$/.test(verb)) {
    let at = 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--filter|-F|--filter-prod|-C|--dir|--prefix|--workspace|--cwd|--package|-p|--call|-c)$/.test(args[at]!)) at++;
    if (/^(?:exec|dlx|run|run-script|x)$/.test(args[at] ?? "")) at++;
    return args[at] && Object.hasOwn(BUILD, args[at]!) ? buildWrites(args.slice(at), dir) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb)) {
    const at = args.findIndex((word) => word === "-m");
    const modules: Record<string, string> = { compileall: "compileall", PyInstaller: "pyinstaller", cython: "cython", nuitka: "nuitka", zipapp: "zipapp", shiv: "shiv", build: "pybuild" };
    const mapped = at !== -1 ? modules[args[at + 1] ?? ""] : undefined;
    return mapped ? buildWrites([mapped, ...args.slice(at + 2)], dir) : [];
  }
  if (verb === "bundle" && args[0] === "exec" && args[1]) return buildWrites(args.slice(1), dir);
  if (verb === "xcrun" && args[0]) return buildWrites(args, dir);
  if (/^(?:poetry|uv|pipx)$/.test(verb) && args[0] === "run") {
    let at = 1;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--with|--python|-p|--extra|--group|--project|--directory|--package|--from|--index|--index-url|--find-links|--constraint|--override|--cache-dir|--config-file|--env-file|--with-editable|--with-requirements)$/.test(args[at]!)) at++;
    return args[at] ? buildWrites(args.slice(at), dir) : [];
  }
  let spec = Object.hasOwn(BUILD, verb) ? BUILD[verb]! : undefined;
  if (!spec) {
    if (/(?:^|-)(?:gcc|g\+\+|clang|clang\+\+|cc|c\+\+)(?:-\d+(?:\.\d+)?)?$/.test(verb)) spec = CC;
    else if (/(?:^|-)(?:ld|ld\.lld)$/.test(verb)) spec = BUILD["ld"]!;
    else if (/(?:^|-)ar$/.test(verb)) spec = BUILD["ar"]!;
    else if (/(?:^|-)ranlib$/.test(verb)) spec = BUILD["ranlib"]!;
    else if (/(?:^|-)strip$/.test(verb)) spec = BUILD["strip"]!;
    else if (/(?:^|-)objcopy$/.test(verb)) spec = BUILD["objcopy"]!;
    else if (/(?:^|-)as$/.test(verb)) spec = BUILD["as"]!;
    else if (/(?:^|-)(?:nm|readelf|objdump)$/.test(verb)) spec = BUILD["nm"]!;
    else return [];
  }
  const scan = buildScan(args, spec);
  if (scan.long.has("help") || scan.long.has("version") || scan.flags.has("h") && verb === "make") return [];
  let merged: BuildSpec = spec;
  let operands = scan.operands;
  if (spec.subs) {
    const sub = operands[0];
    if (!sub || !Object.hasOwn(spec.subs, sub)) return [];
    merged = { ...spec, ...spec.subs[sub]!, subs: undefined };
    operands = operands.slice(1);
  }
  if ((merged.suppressLong ?? []).some((name) => scan.long.has(name) || scan.opts.has(name))) return [];
  if ([...(merged.suppressShort ?? "")].some((letter) => scan.flags.has(letter))) return [];
  if ((merged.suppressOpts ?? []).some((name) => scan.opts.has(name))) return [];
  if ((merged.suppressOperands ?? []).includes(operands[0] ?? "")) return [];
  const optValues = (names: string[] | undefined) => (names ?? []).flatMap((name) => scan.opts.get(name) ?? []);
  const chdir = optValues(merged.chdirLong)[0] ?? (merged.chdirShort ? scan.opts.get(merged.chdirShort)?.[0] : undefined);
  const project = optValues(merged.projectLong)[0] ?? (merged.projectShort ? scan.opts.get(merged.projectShort)?.[0] : undefined);
  const projectDir = project ? (/\.[^/.]+$/.test(project) ? path.dirname(project) : project) : undefined;
  const operandProject = merged.operandProject && operands[0] && /\.(?:csproj|fsproj|vbproj|sln)$/.test(operands[0]) ? path.dirname(operands[0]) : undefined;
  const base = chdir ?? projectDir ?? operandProject;
  const finish = (targets: (string | undefined)[]) => [...new Set(targets.filter(buildLiteral).map((target) => {
    const expanded = target.replace(/^~(?=$|\/)/, os.homedir());
    return base && !path.isAbsolute(expanded) ? path.join(base, expanded) : expanded;
  }))];
  const outputs = [...optValues(merged.outLong), ...optValues(merged.dirLong), ...optValues(merged.extraLong),
    ...(merged.outShort ? scan.opts.get(merged.outShort) ?? [] : []),
    ...(merged.dirShort ? scan.opts.get(merged.dirShort) ?? [] : []),
    ...(merged.extraShort ? scan.opts.get(merged.extraShort) ?? [] : [])];
  if (verb === "tsc" && scan.long.has("init")) return finish(["tsconfig.json"]);
  if (verb === "tsc" && (scan.opts.has("p") || scan.opts.has("project") || scan.flags.has("b"))) return finish(outputs.length ? outputs : ["."]);
  if (verb === "webpack" && operands[0] === "serve") return [];
  if (verb === "v" && ["run", "test", "fmt", "check"].includes(operands[0] ?? "")) return [];
  if (verb === "ghc" && scan.flags.has("c") && !outputs.length) return finish(operands.map((operand) => buildDerived(operand, ".o")));
  const mode = merged.mode ?? "option";
  if (mode === "never") return [];
  if (mode === "cc") {
    const out = scan.opts.get("o")?.[0];
    const dep = scan.opts.get("F")?.[0];
    const sources = operands.filter((word) => word !== "-");
    if (args.some((word) => ["-fsyntax-only", "-print-file-name", "-dumpmachine", "-dumpversion", "-print-search-dirs", "-print-multi-lib", "-print-sysroot"].includes(word) || word.startsWith("-print-file-name=")) || scan.long.has("fsyntax-only") || scan.long.has("print-file-name") || scan.long.has("print-prog-name") || scan.long.has("dumpmachine") || scan.long.has("dumpversion") || scan.long.has("print-search-dirs") || scan.long.has("print-multi-lib") || scan.long.has("print-multi-directory") || scan.long.has("print-sysroot") || scan.long.has("print-libgcc-file-name")) return finish([dep]);
    if (scan.flags.has("E") || args.some((word) => word === "-M" || word === "-MM")) return finish([out, dep]);
    const targets: (string | undefined)[] = [dep];
    if (scan.flags.has("c")) targets.push(out ?? undefined, ...(out ? [] : sources.map((source) => buildStem(source) + ".o")));
    else if (scan.flags.has("S")) targets.push(out ?? undefined, ...(out ? [] : sources.map((source) => buildStem(source) + ".s")));
    else if (sources.length) targets.push(out ?? "a.out");
    else if (out) targets.push(out);
    if ((scan.flags.has("D") || scan.long.has("MMD") || scan.long.has("MD")) && !dep && targets.some(Boolean)) {
      const main = targets.find(Boolean)!;
      targets.push(main.replace(/\.[^/.]+$/, "") + ".d");
    }
    return finish(targets);
  }
  if (mode === "archive") {
    const op = operands[0] ?? "";
    if (/^[a-z]*t/.test(op) || scan.long.has("help")) return [];
    if (/^[a-z]*x/.test(op)) return finish(["."]);
    return finish([operands[1]]);
  }
  if (mode === "jar") {
    const file = scan.opts.get("file")?.[0];
    const op = operands[0] ?? "";
    if (/^[a-z]*t/.test(op)) return [];
    if (/^[a-z]*x/.test(op)) return finish(["."]);
    if (file) return finish([file]);
    return finish([operands[1]]);
  }
  if (mode === "go") {
    if (outputs.length) return finish(outputs);
    const pkg = operands.find((word) => !word.includes("="));
    if (!pkg || pkg === ".") return finish([path.basename(dir)]);
    if (/\.go$/.test(pkg)) return finish([buildStem(pkg)]);
    return finish([path.basename(pkg.replace(/\/$/, ""))]);
  }
  if (mode === "inplace") return finish(outputs.length ? outputs : operands);
  if (mode === "last") {
    if (outputs.length) return finish(outputs);
    if (operands.length >= 2) return finish([operands.at(-1)]);
    return merged.inplaceSingle && operands.length === 1 ? finish(operands) : [];
  }
  if (outputs.length) return finish(outputs);
  if (merged.requireShort && !scan.flags.has(merged.requireShort)) return [];
  if (merged.operandAt !== undefined) return finish([operands[merged.operandAt]]);
  if (merged.operandDir) return finish(operands.map((operand) => path.join(operand, "__pycache__")));
  if (merged.defaultDir) return finish([merged.defaultDir]);
  if (merged.derivedExt) return finish(operands.filter((word) => word !== "-").map((operand) => buildDerived(operand, merged.derivedExt!)));
  if (merged.stemDefault) {
    const source = operands.find((word) => word !== "-");
    if (!source) return [];
    return finish([merged.stemBeside ? path.join(path.dirname(source), buildStem(source)) : buildStem(source)]);
  }
  return [];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...buildWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
