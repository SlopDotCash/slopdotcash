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

const namedTarget = (target: string | undefined): string | undefined =>
  target && target !== "-" && target !== "/dev/stdout" && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^~[^/]/.test(target)
    ? target.replace(/^~(?=$|\/)/, os.homedir())
    : undefined;

const namedTargets = (targets: (string | undefined)[]): string[] =>
  targets.map(namedTarget).filter((target): target is string => target !== undefined);

interface Scanned { operands: string[]; values: Map<string, string[]>; flags: Set<string> }

function scanArgs(args: string[], longValues: Set<string>, valueLetters: string): Scanned {
  const operands: string[] = [], values = new Map<string, string[]>(), flags = new Set<string>();
  const add = (name: string, value: string | undefined) => { if (value !== undefined) values.set(name, [...(values.get(name) ?? []), value]); };
  for (let at = 0; at < args.length; at++) {
    const arg = args[at]!;
    if (arg === "--") { operands.push(...args.slice(at + 1)); break; }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const name = eq === -1 ? arg : arg.slice(0, eq);
      if (longValues.has(name)) add(name, eq === -1 ? args[++at] : arg.slice(eq + 1));
      else flags.add(name);
    } else if (/^-\d+$/.test(arg)) flags.add(arg);
    else if (/^-[a-zA-Z]/.test(arg)) {
      for (let i = 1; i < arg.length; i++) {
        const letter = arg[i]!;
        if (valueLetters.includes(letter)) {
          const rest = arg.slice(i + 1).replace(/^=/, "");
          add(`-${letter}`, rest === "" ? args[++at] : rest);
          break;
        }
        flags.add(letter);
      }
    } else operands.push(arg);
  }
  return { operands, values, flags };
}

const firstValue = (scanned: Scanned, ...names: string[]) => names.flatMap((name) => scanned.values.get(name) ?? [])[0];
const allValues = (scanned: Scanned, ...names: string[]) => names.flatMap((name) => scanned.values.get(name) ?? []);
const hasFlag = (scanned: Scanned, ...names: string[]) => names.some((name) => scanned.flags.has(name));

function tarWrites(args: string[]): string[] {
  let rest = args;
  const scanned0 = scanArgs(rest, new Set(["--file", "--directory", "--one-top-level", "--files-from", "--exclude-from", "--exclude", "--transform", "--owner", "--group", "--mode", "--mtime", "--sort", "--format", "--use-compress-program", "--listed-incremental", "--starting-file", "--newer", "--info-script", "--blocking-factor", "--tape-length", "--label", "--checkpoint-action", "--record-size", "--volno-file"]), "fCTXbLVgKNFI");
  let modes = new Set([...scanned0.flags].filter((flag) => /^[cxtrudA]$/.test(flag)));
  for (const [long, mode] of [["--create", "c"], ["--extract", "x"], ["--get", "x"], ["--list", "t"], ["--append", "r"], ["--update", "u"], ["--diff", "d"], ["--compare", "d"], ["--delete", "r"], ["--catenate", "A"], ["--concatenate", "A"]] as const)
    if (scanned0.flags.has(long)) modes.add(mode);
  let scanned = scanned0;
  if (modes.size === 0 && /^[a-zA-Z]+$/.test(args[0] ?? "") && /[cxtrudA]/.test(args[0]!)) {
    const old = args[0]!;
    modes = new Set([...old].filter((letter) => "cxtrudA".includes(letter)));
    rest = args.slice(1);
    if (old.includes("f")) {
      scanned = scanArgs(rest.slice(1), new Set(["--directory", "--one-top-level"]), "C");
      scanned.values.set("-f", rest[0] === undefined ? [] : [rest[0]]);
    } else scanned = scanArgs(rest, new Set(["--directory", "--one-top-level"]), "C");
  }
  if (hasFlag(scanned, "h", "--help", "--version")) return [];
  if (modes.has("t") || modes.has("d")) return [];
  if (modes.has("x")) return namedTargets([...allValues(scanned, "-C", "--directory"), ...allValues(scanned, "--one-top-level")]);
  if ([...modes].some((mode) => "cruA".includes(mode))) return namedTargets([firstValue(scanned, "-f", "--file")]);
  return [];
}

function zipWrites(verb: string, args: string[]): string[] {
  if (verb === "unzip") {
    const scanned = scanArgs(args, new Set(["-d", "-P", "--password"]), "dP");
    if (hasFlag(scanned, "l", "t", "v", "z", "c", "p", "h", "--help", "--version")) return [];
    return namedTargets([firstValue(scanned, "-d")]);
  }
  const scanned = scanArgs(args, new Set(["--out", "-b", "-n", "-t", "-x", "-i", "-P", "-s", "--password", "--temp-path", "--suffixes", "--exclude", "--include", "--split-size"]), "bntxiPs");
  if (hasFlag(scanned, "T", "h", "--help", "--version", "--test", "--show-files")) return [];
  const out = firstValue(scanned, "--out");
  if (out !== undefined) return namedTargets([out]);
  return namedTargets([scanned.operands[0]]);
}

function sevenZipWrites(args: string[]): string[] {
  const at = args.findIndex((arg) => !arg.startsWith("-"));
  const sub = at === -1 ? "" : args[at]!;
  const scanned = scanArgs(args.filter((_, i) => i !== at), new Set(["-o", "-p", "-x", "-i", "-t", "-v", "-w", "-m", "-s", "-r"]), "opxitvwms");
  if (hasFlag(scanned, "h", "--help")) return [];
  if ("aud".includes(sub) && sub.length === 1) return namedTargets([scanned.operands[0]]);
  if (sub === "rn") return namedTargets([scanned.operands[0]]);
  if (sub === "x" || sub === "e") return namedTargets([firstValue(scanned, "-o")]);
  return [];
}

function rarWrites(args: string[]): string[] {
  const at = args.findIndex((arg) => !arg.startsWith("-"));
  const sub = at === -1 ? "" : args[at]!;
  const operands = args.filter((arg, i) => i !== at && !arg.startsWith("-"));
  if (args.some((arg) => arg === "-h" || arg === "--help" || arg === "-?")) return [];
  if (["a", "u", "f", "m", "d", "rn", "c", "s", "k", "rr", "rv"].includes(sub)) return namedTargets([operands[0]]);
  if (sub === "x" || sub === "e") {
    const rest = operands.slice(1);
    if (rest.length === 1) return namedTargets([rest[0]]);
    const last = rest.at(-1);
    return last?.endsWith("/") ? namedTargets([last]) : [];
  }
  return [];
}

function arWrites(args: string[]): string[] {
  const first = /^[a-zA-Z]+$/.test(args[0] ?? "") || /^-[a-zA-Z]+$/.test(args[0] ?? "") ? args[0] : undefined;
  const operation = (first ?? "").replace(/^-/, "");
  const scanned = scanArgs(args.filter((arg) => arg !== first), new Set(["--output", "--plugin", "--target"]), "");
  if (hasFlag(scanned, "h", "--help", "--version")) return [];
  if (/[tp]/.test(operation)) return [];
  if (operation.includes("x")) return namedTargets([firstValue(scanned, "--output")]);
  if (/[rqamds]/.test(operation)) return namedTargets([scanned.operands[0]]);
  return [];
}

function cpioWrites(args: string[]): string[] {
  const scanned = scanArgs(args, new Set(["-O", "-I", "-F", "-D", "-H", "-E", "-R", "-M", "--file", "--directory", "--format", "--owner", "--message", "--pattern-file", "--rsh-command"]), "OIFDHERM");
  if (hasFlag(scanned, "t", "--list", "h", "--help", "--version")) return [];
  if (hasFlag(scanned, "p", "--pass-through")) return namedTargets([scanned.operands.at(-1)]);
  if (hasFlag(scanned, "i", "--extract")) return namedTargets([firstValue(scanned, "-D", "--directory")]);
  if (hasFlag(scanned, "o", "--create")) return namedTargets([firstValue(scanned, "-O", "-F", "--file")]);
  return [];
}

function jarWrites(args: string[]): string[] {
  let rest = args;
  let operation = "";
  if (/^[a-zA-Z]+$/.test(args[0] ?? "") && /[cxtu]/.test(args[0]!)) { operation = args[0]!; rest = args.slice(1); }
  const scanned = scanArgs(rest, new Set(["-f", "-C", "-e", "-m", "--file", "--main-class", "--manifest", "--release", "--module-version", "--hashes", "--describe-module"]), "fCem");
  for (const [long, mode] of [["--create", "c"], ["--extract", "x"], ["--list", "t"], ["--update", "u"]] as const)
    if (scanned.flags.has(long)) operation += mode;
  for (const letter of scanned.flags) if (/^[cxtu]$/.test(letter)) operation += letter;
  if (hasFlag(scanned, "h", "--help", "--version")) return [];
  if (operation.includes("t") || operation.includes("x")) return [];
  if (/[cu]/.test(operation)) {
    const file = firstValue(scanned, "-f", "--file") ?? (operation.includes("f") ? rest.find((arg) => !arg.startsWith("-")) : undefined);
    return namedTargets([file]);
  }
  return [];
}

interface Compressor { added: string; stripped: [string, string][]; decompresses: boolean; outputOption: boolean }

const COMPRESSORS: Record<string, Compressor> = {
  gzip: { added: ".gz", stripped: [[".tgz", ".tar"], [".taz", ".tar"], [".gz", ""], [".z", ""], [".zz", ""], ["-gz", ""], ["_z", ""]], decompresses: false, outputOption: false },
  pigz: { added: ".gz", stripped: [[".tgz", ".tar"], [".gz", ""], [".z", ""]], decompresses: false, outputOption: false },
  gunzip: { added: ".gz", stripped: [[".tgz", ".tar"], [".taz", ".tar"], [".gz", ""], [".z", ""], [".zz", ""], ["-gz", ""], ["_z", ""]], decompresses: true, outputOption: false },
  unpigz: { added: ".gz", stripped: [[".tgz", ".tar"], [".gz", ""], [".z", ""]], decompresses: true, outputOption: false },
  bzip2: { added: ".bz2", stripped: [[".tbz2", ".tar"], [".tbz", ".tar"], [".bz2", ""], [".bz", ""]], decompresses: false, outputOption: false },
  bunzip2: { added: ".bz2", stripped: [[".tbz2", ".tar"], [".tbz", ".tar"], [".bz2", ""], [".bz", ""]], decompresses: true, outputOption: false },
  xz: { added: ".xz", stripped: [[".txz", ".tar"], [".xz", ""]], decompresses: false, outputOption: false },
  unxz: { added: ".xz", stripped: [[".txz", ".tar"], [".xz", ""]], decompresses: true, outputOption: false },
  lzma: { added: ".lzma", stripped: [[".tlz", ".tar"], [".lzma", ""]], decompresses: false, outputOption: false },
  unlzma: { added: ".lzma", stripped: [[".tlz", ".tar"], [".lzma", ""]], decompresses: true, outputOption: false },
  zstd: { added: ".zst", stripped: [[".tzst", ".tar"], [".zst", ""]], decompresses: false, outputOption: true },
  unzstd: { added: ".zst", stripped: [[".tzst", ".tar"], [".zst", ""]], decompresses: true, outputOption: true },
  lz4: { added: ".lz4", stripped: [[".lz4", ""]], decompresses: false, outputOption: true },
  unlz4: { added: ".lz4", stripped: [[".lz4", ""]], decompresses: true, outputOption: true },
  brotli: { added: ".br", stripped: [[".br", ""]], decompresses: false, outputOption: true },
  compress: { added: ".Z", stripped: [[".Z", ""]], decompresses: false, outputOption: false },
  uncompress: { added: ".Z", stripped: [[".Z", ""]], decompresses: true, outputOption: false },
};

function compressorWrites(verb: string, args: string[]): string[] {
  const tool = COMPRESSORS[verb]!;
  const scanned = scanArgs(args, new Set(["-S", "-o", "-T", "-p", "-b", "-M", "-D", "--suffix", "--output", "--threads", "--processes", "--blocksize", "--memory", "--format", "--output-dir-flat", "--output-dir-mirror", "--dictionary", "--long", "--window-log", "--chain-log", "--hash-log", "--search-log", "--target-compressed-block-size", "--job-size", "--quality"]), "So" + (verb === "brotli" ? "qw" : verb === "pigz" || verb === "unpigz" ? "pTb" : verb === "lz4" || verb === "unlz4" ? "B" : verb === "compress" || verb === "uncompress" ? "b" : "TM"));
  if (hasFlag(scanned, "c", "t", "l", "h", "V", "--stdout", "--to-stdout", "--test", "--list", "--help", "--version")) return [];
  const decompressing = tool.decompresses || hasFlag(scanned, "d", "--decompress", "--uncompress");
  const suffix = firstValue(scanned, "-S", "--suffix");
  const explicit = tool.outputOption ? firstValue(scanned, "-o", "--output") : undefined;
  if (explicit !== undefined) return namedTargets([explicit]);
  const outDir = firstValue(scanned, "--output-dir-flat", "--output-dir-mirror");
  const inputs = verb === "lz4" && scanned.operands.length === 2 ? scanned.operands.slice(0, 1) : scanned.operands;
  if (verb === "lz4" && scanned.operands.length === 2) return namedTargets([scanned.operands[1]]);
  const written = inputs.map((input) => {
    if (input === "-") return undefined;
    let name: string | undefined;
    if (decompressing) {
      if (suffix && input.endsWith(suffix)) name = input.slice(0, -suffix.length);
      else {
        const hit = tool.stripped.find(([ending]) => input.toLowerCase().endsWith(ending.toLowerCase()));
        if (hit) name = input.slice(0, -hit[0].length) + hit[1];
      }
    } else name = input + (suffix ?? tool.added);
    if (name === undefined) return undefined;
    return outDir === undefined ? name : `${outDir.replace(/\/$/, "")}/${name.split("/").at(-1)}`;
  });
  return namedTargets(written);
}

function archiveWrites(verb: string | undefined, rawArgs: string[]): string[] {
  const args: string[] = [];
  for (let at = 0; at < rawArgs.length; at++) {
    if (rawArgs[at] === "<") at++;
    else if (!rawArgs[at]!.startsWith("<")) args.push(rawArgs[at]!);
  }
  if (verb === "tar" || verb === "bsdtar" || verb === "gtar") return tarWrites(args);
  if (verb === "zip" || verb === "unzip") return zipWrites(verb, args);
  if (verb === "7z" || verb === "7za" || verb === "7zr" || verb === "7zz") return sevenZipWrites(args);
  if (verb === "rar" || verb === "unrar") return rarWrites(args);
  if (verb === "ar") return arWrites(args);
  if (verb === "cpio") return cpioWrites(args);
  if (verb === "jar") return jarWrites(args);
  if (verb !== undefined && Object.hasOwn(COMPRESSORS, verb)) return compressorWrites(verb, args);
  return [];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and what an archive or compression tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...archiveWrites(verb, rest)].filter(Boolean).map((target) => path.resolve(dir, target));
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
