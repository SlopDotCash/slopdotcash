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

/** One formatter tool's arguments read as the tool reads them. */
interface FmScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** Scan arguments past settings' values; `--out=gen/x`, `--out gen/x`, `-ogen/x`, `-out gen/x` and `--target:cs` read alike, and `--` ends the options. */
function fmScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): FmScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  const countOf = (name: string) => (Object.hasOwn(takes, name) ? takes[name] : undefined);
  const valueLike = (word: string | undefined) => word !== undefined && (!word.startsWith("-") || /^-\d/.test(word) || word === "-");
  const consume = (name: string, count: number, at: number): number => {
    if (count === -1) {
      let taken = 0;
      while (valueLike(args[at + 1])) { record(name, args[++at]!); taken++; }
      if (taken === 0) record(name, "");
      return at;
    }
    if (optional.has(name)) { record(name, ""); return at; }
    if (args[at + 1] === undefined) record(name, "");
    for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(name, args[++at]!);
    return at;
  };
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-") && !word.startsWith("+")
      || (/^-\d/.test(word) && countOf(word[1]!) === undefined && countOf(word.slice(1).split("=")[0]!) === undefined)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("+")) {
      const body = word.slice(1), eq = body.indexOf("=");
      const name = eq === -1 ? body.split("+")[0]! : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0 && eq !== -1 && /^(?:false|0|no|off|none)$/i.test(body.slice(eq + 1))) record(name, body.slice(eq + 1));
      else if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (body.includes("+")) record(name, body.slice(body.indexOf("+") + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const candidate = word.slice(word.startsWith("--") ? 2 : 1).split(/[:=]/)[0]!;
    if (word.startsWith("--") || (word.length > 2 && countOf(candidate) !== undefined)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name) ?? countOf(candidate);
      if (count === 0 && eq !== -1 && /^(?:false|0|no|off|none)$/i.test(body.slice(eq + 1))) record(name, body.slice(eq + 1));
      else if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (body.includes(":") && countOf(candidate) !== undefined) record(candidate, body.slice(body.indexOf(":") + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = countOf(letter);
      if (count === undefined || count === 0) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached && !attached.startsWith(":")) record(letter, attached);
      else at = consume(attached ? letter + attached : letter, count, at);
      break;
    }
  }
  return { operands, options, flags };
}

/** A segment's command with a delegating runner taken off its front; a package script is not a formatter tool. */
function fmCommand(words: string[]): { words: string[]; extra: string[] } {
  const extra: string[] = [];
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
      let next = at + 1;
      for (; words[next]?.startsWith("-"); next++) if (RUNNER_VALUES.has(words[next]!)) next++;
      if (/^(?:exec|dlx|x)$/.test(words[next] ?? "")) { at = next + 1; continue; }
      if (/^(?:npx|pnpx|bunx|yarn)$/.test(verb) && words[next] !== undefined && !/^(?:run|run-script)$/.test(words[next]!)) { at = next; continue; }
      break;
    }
    if (verb === "bun" && words[at + 1] === "x") { at += 2; continue; }
    if (verb === "deno" && words[at + 1] === "x") { at += 2; continue; }
    if (/^(?:uv|pipx|poetry|hatch)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (verb === "uvx") {
      at++;
      const values = new Set(["--from", "--with", "--python", "--package"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (/^(?:conda|micromamba|mamba)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["-n", "--name", "-p", "--prefix", "--cwd"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    if (verb === "stdbuf") {
      at++;
      const values = new Set(["-i", "--input", "-o", "--output", "-e", "--error"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (!word.includes("=") && values.has(word)) at++;
      }
      continue;
    }
    if (verb === "timeout") {
      at++;
      const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (!word.includes("=") && values.has(word)) at++;
      }
      if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
      continue;
    }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (/^(?:busybox|toybox|coreutils)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const fmNamed = ({ options }: FmScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/** A file a formatter tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
function fmLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const fmTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(fmLocal).filter((target): target is string => target !== undefined))];

/** Whether a scan only asks for help or a version, or is a dry run; read from the scan, so a value spelling `--help` never suppresses a write. */
const fmAsking = (scan: FmScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version. */
const fmAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's base name. */
const fmBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const fmPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A formatter that names no file this guard can count: it only prints, or writes where only it knows. */
const FM_SILENT = (): string[] => [];

/** How one formatter or auto-fixer names the files it rewrites. */
interface FmSpec {
  /** Settings that take a value (1), or are flags whose `=false` form must not set them (0). */
  takes?: Record<string, number>;
  /** Rewrite flags: without one of these the tool only prints, checks or lists. */
  require?: string[];
  /** An option value that switches rewriting on, as ormolu's `--mode inplace`. */
  requireValues?: Record<string, string[]>;
  /** Check, diff, dry-run and stdout flags: with one of these nothing is written. */
  silent?: string[];
  /** An option value that only checks or prints, as rustfmt's `--emit stdout`. */
  silentValues?: Record<string, string[]>;
  /** Subcommands that rewrite, each with its own spec merged over this one; others write nothing here. */
  sub?: Record<string, FmSpec>;
  /** A two-word subcommand, as crystal's `tool format`. */
  subSeq?: string[];
  /** The same tool without its subcommand word, as swift-format's bare form. */
  allowNoSub?: boolean;
  /** Options naming an output file or directory beside the rewritten operands. */
  out?: string[];
  /** Options naming an input the rewrite flag turns into a rewritten file, as detekt's `--input`. */
  inputNames?: string[];
  /** With no operand the tool rewrites here, or the directory a setting names. */
  dir?: boolean;
  /** The file rewritten when no operand is named, as sort-package-json's package.json. */
  defaultFile?: string;
  /** Operands are inputs only: count the named output, never them. */
  operands?: boolean;
  /** An output option replaces the operand as the file written, as nimpretty's `--outFile`. */
  operandsUnlessOut?: boolean;
  /** A flag that writes a fixed file, as rubocop's `--auto-gen-config`. */
  flagFiles?: Record<string, string>;
  /** A backup suffix a flag leaves beside each operand, as rustfmt's `--backup`. */
  backup?: { flag: string; suffix: string };
  /** A setting naming the directory the tool runs in, as terraform's `-chdir`. */
  chdirNames?: string[];
  /** Words after `--` belong to another tool, as clang-tidy's compiler arguments. */
  stopAtDashDash?: boolean;
  /** A word after `--` that turns the run into a check, as cargo fmt's `-- --check`. */
  afterDashDashSilent?: string[];
}

/** Whether a flag is set, by its bare form or a value that is not false. */
const fmFlag = (scan: FmScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

/** Whether an option was given one of these values. */
const fmValue = (scan: FmScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

/** One formatter read as it reads itself: its settings' values skipped, its rewrite mode, and the operands it rewrites. */
const fmTool = (spec: FmSpec) => (args: string[]): string[] => {
  if (fmAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = fmScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, spec.takes ?? {});
  if (fmAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.subSeq) {
    if (operands[0] !== spec.subSeq[0] || operands[1] !== spec.subSeq[1]) return [];
    operands = operands.slice(2);
  } else if (spec.sub) {
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => fmFlag(scan, name))) return [];
  if (fmValue(scan, active.silentValues)) return [];
  const out = fmNamed(scan, ...(active.out ?? []));
  const flagFiles = Object.entries(active.flagFiles ?? {})
    .filter(([name]) => fmFlag(scan, name)).map(([, file]) => file);
  const rewriting = (active.require === undefined && active.requireValues === undefined)
    || (active.require ?? []).some((name) => fmFlag(scan, name))
    || fmValue(scan, active.requireValues);
  if (!rewriting) return fmTargets([...out, ...flagFiles]);
  const chdir = fmNamed(scan, ...(active.chdirNames ?? [])).at(-1);
  let files = active.operands === false || (active.operandsUnlessOut && out.length) ? []
    : [...operands, ...fmNamed(scan, ...(active.inputNames ?? []))];
  if (!files.length && active.defaultFile) files = [active.defaultFile];
  if (!files.length && active.dir) files = [chdir ?? "."];
  else if (chdir) files = files.map((file) => fmPlace(chdir, file));
  if (active.backup && fmFlag(scan, active.backup.flag)) {
    files = [...files, ...files.map((file) => file + active.backup!.suffix)];
  }
  return fmTargets([...out, ...flagFiles, ...files]);
};

/** buildifier rewrites by default; only `-mode=check` or `-mode=diff` holds it back, and `-r` with no path walks here. */
const fmBuildifier = (args: string[]): string[] => {
  if (fmAskingFirst(args)) return [];
  const scan = fmScan(args, { mode: 1, lint: 1, tables: 1, type: 1, "buildifier-version": 0 });
  if (fmAsking(scan) || fmValue(scan, { mode: ["check", "diff"] })) return [];
  const files = scan.operands.length ? scan.operands : scan.flags.has("r") ? ["."] : [];
  return fmTargets(files);
};

/** go fmt rewrites the packages it names: a directory pattern names its directory, a standard package names nothing here, and `-n` only prints the commands. */
const fmGo = (args: string[]): string[] => {
  if (fmAskingFirst(args)) return [];
  const scan = fmScan(args, { C: 1, tags: 1, mod: 1, overlay: 1 });
  if (fmAsking(scan) || scan.operands[0] !== "fmt" || scan.flags.has("n")) return [];
  const dirs = scan.operands.slice(1).flatMap((pattern) => {
    const dir = pattern.replace(/\/\.\.\.$/, "");
    return dir.startsWith(".") || dir.startsWith("/") ? [dir === "." && pattern !== "." ? "." : dir] : [];
  });
  return fmTargets(dirs.length ? dirs : scan.operands.length > 1 ? [] : ["."]);
};

/** cargo fmt, clippy --fix and fix rewrite the crate: the manifest's directory, or here; `-- --check` only checks. */
const fmCargo = (args: string[]): string[] => {
  if (fmAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && args.slice(dashDash + 1).includes("--check")) return [];
  const scan = fmScan(dashDash === -1 ? args : args.slice(0, dashDash),
    { "manifest-path": 1, p: 1, package: 1, edition: 1, target: 1, features: 1, message: 1,
      "message-format": 1, color: 1, config: 1, Z: 1 });
  if (fmAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "clippy" && !fmFlag(scan, "fix")) return [];
  if (sub !== "fmt" && sub !== "clippy" && sub !== "fix") return [];
  if (fmFlag(scan, "check")) return [];
  const manifest = fmNamed(scan, "manifest-path").at(-1);
  const dir = manifest === undefined ? "." : manifest.includes("/") ? manifest.slice(0, manifest.lastIndexOf("/")) || "/" : ".";
  return fmTargets([dir]);
};

/** kustomize edit rewrites the kustomization.yaml here, whatever it is told to set. */
const fmKustomize = (args: string[]): string[] => {
  if (fmAskingFirst(args)) return [];
  const scan = fmScan(args, {});
  if (fmAsking(scan) || scan.operands[0] !== "edit") return [];
  return fmTargets(["kustomization.yaml"]);
};

/** perltidy writes a .tdy beside each file by default, the file itself under `-b`, and a named output under `-o`; `-st` prints. */
const fmPerltidy = (args: string[]): string[] => {
  if (fmAskingFirst(args)) return [];
  const scan = fmScan(args, { st: 0, stdout: 0, b: 0, o: 1, outfile: 1, p: 1, profile: 1, i: 1, "indent-columns": 1,
    l: 1, "maximum-line-length": 1, bext: 1, "backup-file-extension": 1, "logfile": 1,
    "error-file": 1, "dump-profile": 1 });
  if (fmAsking(scan) || fmFlag(scan, "st") || fmFlag(scan, "stdout")) return [];
  const out = fmNamed(scan, "o", "outfile");
  if (out.length) return fmTargets(out);
  const inPlace = fmFlag(scan, "b") || fmNamed(scan, "bext", "backup-file-extension").length > 0;
  return fmTargets(scan.operands.map((file) => inPlace ? file : file + ".tdy"));
};

/** remark writes only where `-o`/`--output` names, or over its input when that flag names nothing. */
const fmRemark = (args: string[]): string[] => {
  if (fmAskingFirst(args)) return [];
  const scan = fmScan(args, { o: 1, output: 1, u: 1, use: 1, s: 1, setting: 1, r: 1, rc: 1,
    i: 1, ignore: 1, e: 1, ext: 1, frail: 0, quiet: 0, silent: 0, watch: 0, color: 0, "no-color": 0 });
  if (fmAsking(scan) || fmFlag(scan, "watch")) return [];
  const out = fmNamed(scan, "o", "output").filter(Boolean);
  if (out.length) return fmTargets(out);
  if (fmNamed(scan, "o", "output").length) return fmTargets(scan.operands);
  return [];
};

/**
 * The formatter and auto-fixer family: each tool's settings that take a value, the flag or subcommand that turns
 * printing into rewriting, and the check, diff and dry-run forms that write nothing. A format word, a config, a
 * rule list or a report file is a setting's value, never the file rewritten.
 */
const FM_TOOLS: Record<string, (args: string[]) => string[]> = {
  // JavaScript, TypeScript and the web.
  prettier: fmTool({ takes: { write: 0, w: 0, check: 0, c: 0, "list-different": 0, l: 0, "debug-check": 0,
      config: 1, "ignore-path": 1, parser: 1, plugin: 1, "stdin-filepath": 1, "log-level": 1,
      "tab-width": 1, "print-width": 1, "trailing-comma": 1, "arrow-parens": 1, "end-of-line": 1,
      "quote-props": 1, "prose-wrap": 1, "html-whitespace-sensitivity": 1, "embedded-language-formatting": 1,
      "cache-location": 1, "cache-strategy": 1 },
    require: ["write", "w"], silent: ["check", "c", "list-different", "l", "debug-check"] }),
  eslint: fmTool({ takes: { fix: 0, "fix-dry-run": 0, config: 1, c: 1, rule: 1, plugin: 1, format: 1, f: 1,
      "output-file": 1, o: 1, ext: 1, "ignore-pattern": 1, "ignore-path": 1, "max-warnings": 1,
      "fix-type": 1, "resolve-plugins-relative-to": 1, "stdin-filename": 1, cache: 0,
      "cache-location": 1, "cache-strategy": 1, "flag": 1 },
    require: ["fix"], silent: ["fix-dry-run"] }),
  stylelint: fmTool({ takes: { fix: 0, config: 1, "config-basedir": 1, formatter: 1, f: 1, "output-file": 1,
      o: 1, "ignore-pattern": 1, "ignore-path": 1, "fix-type": 1, "max-warnings": 1, cache: 0,
      "cache-location": 1, "cache-strategy": 1, "stdin-filename": 1, "custom-syntax": 1 },
    require: ["fix"] }),
  biome: fmTool({ takes: { write: 0, unsafe: 0, "config-path": 1, "stdin-file-path": 1,
      "formatter-enabled": 1, "linter-enabled": 1, "assist-enabled": 1, "organize-imports-enabled": 1,
      "max-diagnostics": 1, "diagnostic-level": 1, "skip-parse-errors": 0, "no-errors-on-unmatched": 0,
      "files-max-size": 1, "indent-style": 1, "indent-width": 1, "line-width": 1, "line-ending": 1,
      "quote-style": 1, "trailing-commas": 1, "semicolons": 1, "arrow-parentheses": 1 },
    sub: { format: { require: ["write"], dir: true }, check: { require: ["write"], dir: true },
      lint: { require: ["write"], dir: true } } }),
  rome: fmTool({ takes: { write: 0, apply: 0, "config-path": 1, "stdin-file-path": 1, "max-diagnostics": 1 },
    sub: { format: { require: ["write"], dir: true }, check: { require: ["apply"], dir: true },
      lint: { require: ["apply"], dir: true } } }),
  dprint: fmTool({ takes: { config: 1, c: 1, "config-discovery": 0, "allow-no-files": 0, incremental: 0 },
    sub: { fmt: { dir: true }, format: { dir: true } } }),
  deno: fmTool({ takes: { check: 0, config: 1, c: 1, ext: 1, "no-semicolons": 0, "single-quote": 0,
      "prose-wrap": 1, "line-width": 1, "indent-width": 1, "use-tabs": 0 },
    sub: { fmt: { silent: ["check"], silentValues: { write: ["false"] }, dir: true } } }),
  oxlint: fmTool({ takes: { fix: 0, "fix-suggestions": 0, "fix-dangerously": 0, config: 1, c: 1,
      format: 1, f: 1, "deny-warnings": 0, "max-warnings": 1, ignore: 1, "ignore-path": 1 },
    require: ["fix", "fix-suggestions", "fix-dangerously"] }),
  oxfmt: fmTool({ takes: { write: 0, check: 0, "list-different": 0, config: 1, c: 1, "ignore-path": 1 },
    require: ["write"], silent: ["check", "list-different"] }),
  standard: fmTool({ takes: { fix: 0, verbose: 0, v: 0, parser: 1, env: 1, global: 1, plugin: 1 },
    require: ["fix"] }),
  semistandard: fmTool({ takes: { fix: 0, verbose: 0, v: 0, parser: 1, env: 1, global: 1, plugin: 1 },
    require: ["fix"] }),
  xo: fmTool({ takes: { fix: 0, space: 1, semicolon: 0, prettier: 0, env: 1, global: 1, ignores: 1,
      rules: 1, extends: 1, reporter: 1, "stdin-filename": 1 },
    require: ["fix"] }),
  tslint: fmTool({ takes: { fix: 0, config: 1, c: 1, project: 1, p: 1, format: 1, t: 1, out: 1, o: 1,
      exclude: 1, e: 1, rules: 1, r: 1, "formatters-dir": 1, s: 1 },
    require: ["fix"] }),
  markdownlint: fmTool({ takes: { fix: 0, config: 1, c: 1, ignore: 1, i: 1, output: 1, o: 1,
      disable: 1, d: 1, enable: 1, e: 1, "rules": 1, r: 1, "stdin-filename": 1 },
    require: ["fix"] }),
  "markdownlint-cli2": fmTool({ takes: { fix: 0, config: 1, "no-globs": 0 },
    require: ["fix"] }),
  textlint: fmTool({ takes: { fix: 0, config: 1, c: 1, rule: 1, preset: 1, plugin: 1, format: 1, f: 1,
      "output-file": 1, o: 1, "ignore-path": 1, "stdin-filename": 1, "dry-run": 0 },
    require: ["fix"], silent: ["dry-run"] }),
  djlint: fmTool({ takes: { reformat: 0, check: 0, lint: 0, profile: 1, extension: 1, e: 1, exclude: 1,
      configuration: 1, indent: 1, "indent-css": 1, "indent-js": 1, "max-line-length": 1,
      "max-attribute-length": 1, "format-css": 0, "format-js": 0, "preserve-blank-lines": 0 },
    require: ["reformat"], silent: ["check", "lint"] }),
  "erb_lint": fmTool({ takes: { autocorrect: 0, a: 0, "lint-all": 0, config: 1, c: 1, format: 1, f: 1,
      "enable-all-linters": 0, "disable-all-linters": 0, "enable-linters": 1, "disable-linters": 1 },
    require: ["autocorrect", "a"], dir: true }),
  svgo: fmTool({ takes: { output: 1, o: 1, folder: 1, f: 1, config: 1, precision: 1, indent: 1, eol: 1,
      datauri: 1, multipass: 0, pretty: 0, recursive: 0, r: 0, quiet: 0, q: 0 },
    out: ["output", "o"], operands: false }),
  postcss: fmTool({ takes: { replace: 0, r: 0, output: 1, o: 1, dir: 1, d: 1, use: 1, u: 1, parser: 1,
      syntax: 1, stringifier: 1, config: 1, c: 1, ext: 1, map: 1, env: 1, verbose: 0 },
    require: ["replace", "r"], out: ["output", "o", "dir", "d"] }),
  fixjson: fmTool({ takes: { write: 0, w: 0, indent: 1, i: 1, "sort-order": 1 },
    require: ["write", "w"] }),
  "sort-package-json": fmTool({ takes: { check: 0, quiet: 0, q: 0 },
    silent: ["check"], defaultFile: "package.json" }),
  syncpack: fmTool({ takes: { config: 1, c: 1, source: 1, s: 1, "indent": 1 },
    sub: { format: { dir: true }, "fix-mismatches": { dir: true } } }),
  manypkg: fmTool({ takes: {}, sub: { fix: { dir: true } } }),
  sherif: fmTool({ takes: { fix: 0, path: 1, p: 1, "ignore-package": 1, "ignore-dependency": 1 },
    require: ["fix"], dir: true }),
  knip: fmTool({ takes: { fix: 0, "fix-type": 1, config: 1, c: 1, reporter: 1, workspace: 1, "no-progress": 0 },
    require: ["fix"], dir: true }),
  doctoc: fmTool({ takes: { dryrun: 0, "dry-run": 0, title: 1, t: 1, maxlevel: 1, m: 1, mode: 1,
      "update-only": 0, "notitle": 0, entryprefix: 1 },
    silent: ["dryrun", "dry-run"] }),
  "markdown-toc": fmTool({ takes: { i: 0, "in-place": 0, maxdepth: 1, bullets: 1, append: 1,
      "firsth1": 0, "no-firsth1": 0, "strip-heading-tags": 0 },
    require: ["i", "in-place"] }),
  mdformat: fmTool({ takes: { check: 0, wrap: 1, number: 0, "end-of-line": 1, extensions: 1 },
    silent: ["check"] }),
  remark: fmRemark,
  // Python.
  black: fmTool({ takes: { check: 0, diff: 0, code: 1, c: 1, "line-length": 1, l: 1, "target-version": 1,
      t: 1, config: 1, exclude: 1, extend: 1, "force-exclude": 1, "stdin-filename": 1,
      "skip-string-normalization": 0, S: 0, "skip-magic-trailing-comma": 0, C: 0, pyi: 0, ipynb: 0,
      quiet: 0, q: 0, verbose: 0, v: 0, fast: 0, "no-cache": 0, color: 0, "no-color": 0,
      "preview": 0, "unstable": 0, "enable-unstable-feature": 1, workers: 1, W: 1 },
    silent: ["check", "diff"] }),
  pyink: fmTool({ takes: { check: 0, diff: 0, code: 1, "line-length": 1, l: 1, config: 1,
      "pyink-indentation": 1, "pyink-use-majority-quotes": 0, quiet: 0, q: 0 },
    silent: ["check", "diff"] }),
  blue: fmTool({ takes: { check: 0, diff: 0, code: 1, "line-length": 1, l: 1, config: 1, exclude: 1,
      quiet: 0, q: 0 },
    silent: ["check", "diff"] }),
  ruff: fmTool({ takes: { fix: 0, "fix-only": 0, "unsafe-fixes": 0, check: 0, diff: 0, config: 1,
      select: 1, extend: 1, ignore: 1, "extend-select": 1, "extend-ignore": 1, "output-format": 1,
      "output-file": 1, "target-version": 1, "line-length": 1, "stdin-filename": 1, exclude: 1,
      "extend-exclude": 1, "cache-dir": 1, "fixable": 1, unfixable: 1, "add-noqa": 0, watch: 0,
      "exit-zero": 0, "exit-non-zero-on-fix": 0, "exit-non-zero-on-format": 0, statistics: 0,
      "show-fixes": 0, "no-cache": 0, quiet: 0, q: 0, verbose: 0, v: 0, isolated: 0, preview: 0 },
    sub: { format: { silent: ["check", "diff"], dir: true },
      check: { require: ["fix", "fix-only", "add-noqa"], silent: ["diff", "watch"], dir: true } } }),
  isort: fmTool({ takes: { check: 0, "check-only": 0, c: 0, diff: 0, d: 0, stdout: 0, profile: 1,
      settings: 1, settings_path: 1, sp: 1, "line-length": 1, l: 1, "multi-line": 1, m: 1,
      "known-first-party": 1, "known-third-party": 1, "known-local-folder": 1, skip: 1, s: 1,
      "skip-glob": 1, sg: 1, "extend-skip": 1, "extend-skip-glob": 1, "filter-files": 0,
      "atomic": 0, "dont-follow-links": 0, quiet: 0, q: 0, verbose: 0, v: 0, "show-config": 0,
      "show-files": 0, df: 0, "resolve-all-configs": 0 },
    silent: ["check", "check-only", "c", "diff", "d", "stdout", "show-config", "show-files"] }),
  yapf: fmTool({ takes: { i: 0, "in-place": 0, diff: 0, d: 0, output: 1, o: 1, style: 1, "lines": 1,
      l: 1, recursive: 0, r: 0, parallel: 0, p: 0, verbose: 0, v: 0, quiet: 0, q: 0,
      "no-local-style": 0, "print-modified": 0, m: 0 },
    require: ["i", "in-place"], silent: ["diff", "d"], out: ["output", "o"] }),
  autopep8: fmTool({ takes: { i: 0, "in-place": 0, diff: 0, d: 0, "exit-code": 0, recursive: 0, r: 0,
      "max-line-length": 1, select: 1, ignore: 1, "global-config": 1, "ignore-local-config": 0,
      "list-fixes": 0, "hang-closing": 0, aggressive: 0, a: 0, verbose: 0, v: 0, jobs: 1, j: 1,
      "exclude": 1, "indent-size": 1 },
    require: ["i", "in-place"], silent: ["diff", "d", "list-fixes"] }),
  autoflake: fmTool({ takes: { i: 0, "in-place": 0, "check-diff": 0, c: 0, check: 0, recursive: 0, r: 0,
      "expand-star-imports": 0, "remove-all-unused-imports": 0, "remove-duplicate-keys": 0,
      "remove-unused-variables": 0, "ignore-init-module-imports": 0, "imports": 1, exclude: 1,
      "exit-zero-even-if-changed": 0, "config": 1 },
    require: ["i", "in-place"], silent: ["check-diff", "c", "check"] }),
  pyupgrade: fmTool({ takes: { "exit-zero-even-if-changed": 0, "py39-plus": 0, "py310-plus": 0,
      "py311-plus": 0, "py312-plus": 0, "py313-plus": 0, "py314-plus": 0, "py38-plus": 0,
      "py37-plus": 0, "py36-plus": 0, "py3-plus": 0, "py3-only": 0, "keep-runtime-typing": 0,
      "keep-percent-format": 0, "keep-mock": 0, "keep-assign": 0 } }),
  "reorder-python-imports": fmTool({ takes: { "application-directories": 1, "add-import": 1,
      "remove-import": 1, "replace-import": 1, "unclassifiable-application-module": 1,
      "exit-zero-even-if-changed": 0, "py39-plus": 0, "py310-plus": 0, "py311-plus": 0,
      "py312-plus": 0, "py313-plus": 0, "py314-plus": 0 } }),
  "add-trailing-comma": fmTool({ takes: { "exit-zero-even-if-changed": 0, "py35-plus": 0,
      "py36-plus": 0, "py37-plus": 0 } }),
  "absolufy-imports": fmTool({ takes: { "application-directories": 1, "never": 1,
      "exit-zero-even-if-changed": 0 } }),
  usort: fmTool({ takes: { check: 0, diff: 0, config: 1, "first-party": 1, "known-first-party": 1 },
    sub: { format: { silent: ["check", "diff"] } } }),
  docformatter: fmTool({ takes: { i: 0, "in-place": 0, check: 0, c: 0, recursive: 0, r: 0,
      "wrap-summaries": 1, "wrap-descriptions": 1, "blank": 0, "pre-summary-newline": 0,
      "make-summary-multi-line": 0, "force-wrap": 0, "range": 1, "non-strict": 0,
      "config": 1, "exclude": 1, "exit-zero-even-if-changed": 0 },
    require: ["i", "in-place"], silent: ["check", "c"] }),
  darker: fmTool({ takes: { check: 0, diff: 0, config: 1, revision: 1, r: 1, isort: 0, lint: 1,
      "skip-string-normalization": 0, S: 0, "line-length": 1, l: 1, "target-version": 1,
      "exclude": 1, quiet: 0, q: 0, verbose: 0, v: 0 },
    silent: ["check", "diff"] }),
  flynt: fmTool({ takes: { "dry-run": 0, d: 0, check: 0, "fail-on-change": 0, "transform-concats": 0,
      tc: 0, "aggressive": 0, a: 0, "line-length": 1, l: 1, verbose: 0, v: 0, quiet: 0, q: 0,
      "exclude": 1, "no-multiline": 0 },
    silent: ["dry-run", "d", "check"] }),
  // Go, Rust and C.
  gofmt: fmTool({ takes: { w: 0, l: 0, d: 0, e: 0, s: 0, r: 1, cpuprofile: 1 },
    require: ["w"] }),
  goimports: fmTool({ takes: { w: 0, l: 0, d: 0, e: 0, local: 1, "format-only": 0, srcdir: 1,
      verbose: 0, v: 0, cpuprofile: 1, memprofile: 1 },
    require: ["w"] }),
  gofumpt: fmTool({ takes: { w: 0, l: 0, d: 0, e: 0, s: 0, r: 1, extra: 0, lang: 1, "module-path": 1 },
    require: ["w"] }),
  goreturns: fmTool({ takes: { w: 0, l: 0, d: 0, e: 0, local: 1, "remove-unused": 0 },
    require: ["w"] }),
  golines: fmTool({ takes: { w: 0, "write-output": 0, l: 0, "list-files": 0, "dry-run": 0, d: 0,
      "max-len": 1, m: 1, "base-formatter": 1, "shorten-comments": 0, "chain-split-dots": 0,
      "no-reformat-tags": 0, "ignored-dirs": 1, "debug": 0, "profile": 1 },
    require: ["w", "write-output"], silent: ["dry-run"] }),
  go: fmGo,
  rustfmt: fmTool({ takes: { check: 0, emit: 1, edition: 1, "config-path": 1, config: 1, color: 1,
      "file-lines": 1, backup: 0, "skip-children": 0, "unstable-features": 0, verbose: 0, v: 0,
      quiet: 0, q: 0, "print-config": 1, "error-on-unformatted": 0 },
    silent: ["check", "print-config"],
    silentValues: { emit: ["stdout", "checkstyle", "coverage"] },
    backup: { flag: "backup", suffix: ".bk" } }),
  cargo: fmCargo,
  "cargo-fmt": fmTool({ takes: { check: 0, "manifest-path": 1, p: 1, package: 1, all: 0, verbose: 0, v: 0,
      quiet: 0, q: 0, message: 1, "message-format": 1 },
    silent: ["check"], dir: true }),
  "clang-format": fmTool({ takes: { i: 0, "dry-run": 0, n: 0, "dump-config": 0,
      "output-replacements-xml": 0, style: 1, "assume-filename": 1, cursor: 1, length: 1,
      offset: 1, lines: 1, "fallback-style": 1, files: 1, Werror: 0, "sort-includes": 1,
      "qualifier-alignment": 1, "verbose": 0 },
    require: ["i"], silent: ["dry-run", "n", "dump-config", "output-replacements-xml"] }),
  "clang-tidy": fmTool({ takes: { fix: 0, "fix-errors": 0, p: 1, "config-file": 1, checks: 1,
      "header-filter": 1, "format-style": 1, "export-fixes": 1, "warnings-as-errors": 1,
      "line-filter": 1, "system-headers": 0, quiet: 0, "list-checks": 0, "dump-config": 0,
      "allow-no-checks": 0, "use-color": 0, "vfsoverlay": 1, "extra-arg": 1, "extra-arg-before": 1 },
    require: ["fix", "fix-errors"], silent: ["list-checks", "dump-config"], stopAtDashDash: true }),
  uncrustify: fmTool({ takes: { replace: 0, check: 0, o: 1, c: 1, l: 1, f: 1, F: 1, "if-changed": 0,
      "no-backup": 0, "suffix": 1, "show-config": 0, "universalindent": 0, "detect": 0, q: 0 },
    require: ["replace"], silent: ["check", "show-config"], out: ["o"], inputNames: ["f"] }),
  astyle: fmTool({ takes: { "dry-run": 0, options: 1, suffix: 1, mode: 1, style: 1, indent: 1,
      "attach-namespaces": 0, "attach-classes": 0, "attach-inlines": 0, "attach-extern-c": 0,
      "attach-closing-while": 0, "indent-classes": 0, "indent-switches": 0, "indent-cases": 0,
      "indent-namespaces": 0, "indent-labels": 0, "indent-preproc-block": 0, "indent-col1-comments": 0,
      "min-conditional-indent": 1, "max-instatement-indent": 1, "break-blocks": 0, "pad-oper": 0,
      "pad-paren": 0, "pad-header": 0, "unpad-paren": 0, "delete-empty-lines": 0, "align-pointer": 1,
      "align-reference": 1, "convert-tabs": 0, "close-templates": 0, "remove-brackets": 0,
      "break-return-type": 0, "attach-return-type": 0, "keep-one-line-blocks": 0,
      "keep-one-line-statements": 0, "max-code-length": 1, "break-after-logical": 0, recursive: 0,
      "exclude": 1, "errors-to-stdout": 0, verbose: 0, formatted: 0, quiet: 0, "lineend": 1 },
    silent: ["dry-run"] }),
  indent: fmTool({ takes: { o: 1, "output-file": 1, "indent-level": 1, "tab-size": 1, "line-length": 1, "comment-line-length": 1, "declaration-comment-column": 1, "case-indentation": 1, "case-brace-indentation": 1, "braces-on-if-line": 0, "braces-on-struct-decl-line": 0, "braces-on-func-def-line": 0, "blank-lines-after-declarations": 0, "blank-lines-before-block-comments": 0, "blank-lines-after-procedures": 0, "blank-lines-around-conditional-compilation": 0, "no-blank-lines-after-declarations": 0, "procnames-start-lines": 0, "dont-break-procedure-type": 0, "break-before-boolean-operator": 0, "honour-newlines": 0, "ignore-newlines": 0, "indent-labels": 1, "continuation-indentation": 1, "declaration-indentation": 1, "else-endif-column": 1, "comment-indentation": 1, "line-comments-indentation": 1, "struct-brace-indentation": 1, "brace-indent": 1, "cuddle-else": 0, "cuddle-do-while": 0, "space-after-for": 0, "space-after-if": 0, "space-after-while": 0, "no-space-after-for": 0, "no-space-after-if": 0, "no-space-after-while": 0, "space-after-cast": 0, "no-space-after-cast": 0, "space-after-comma": 0, "no-space-after-comma": 0, "pointer-align-right": 0, "pointer-align-left": 0, "use-tabs": 0, "no-tabs": 0, verbose: 0, v: 0 },
    out: ["o", "output-file"], operandsUnlessOut: true }),
  // Shell, configuration and data.
  shfmt: fmTool({ takes: { w: 0, write: 0, l: 0, list: 0, d: 0, diff: 0, i: 1, indent: 1,
      bn: 0, "binary-next-line": 0, ci: 0, "case-indent": 0, sr: 0, "space-redirects": 0,
      kp: 0, "keep-padding": 0, fn: 0, "func-next-line": 0, mn: 0, "minify": 0, "apply-ignore": 0,
      "filename": 1, language: 1, ln: 1 },
    require: ["w", "write"] }),
  shellharden: fmTool({ takes: { replace: 0, check: 0, "syntax-check": 0, transform: 1, "default-case": 1 },
    require: ["replace"], silent: ["check", "syntax-check"] }),
  taplo: fmTool({ takes: { check: 0, diff: 0, config: 1, c: 1, colors: 1, schema: 1,
      "schema-catalog": 1, verbose: 0, v: 0 },
    sub: { fmt: { silent: ["check", "diff"], dir: true },
      format: { silent: ["check", "diff"], dir: true } } }),
  tombi: fmTool({ takes: { check: 0, diff: 0, config: 1, verbose: 0, v: 0, quiet: 0, q: 0 },
    sub: { format: { silent: ["check", "diff"], dir: true },
      fmt: { silent: ["check", "diff"], dir: true } } }),
  yamlfmt: fmTool({ takes: { dry: 0, lint: 0, conf: 1, exclude: 1, dstar: 0, "continue-on-error": 0,
      quiet: 0, verbose: 0, print_conf: 0, "print-conf": 0 },
    silent: ["dry", "lint", "print_conf", "print-conf"], dir: true }),
  tidy: fmTool({ takes: { m: 0, modify: 0, o: 1, output: 1, config: 1, "output-xml": 0, "output-xhtml": 0,
      "output-html": 0, indent: 1, wrap: 1, "error-file": 1, f: 1, "gnu-emacs": 0, e: 0,
      "errors": 0, quiet: 0, q: 0, "show-body-only": 1, "doctype": 1, "char-encoding": 1 },
    require: ["m", "modify"], out: ["o", "output"] }),
  xmllint: fmTool({ takes: { output: 1, schema: 1, relaxng: 1, schematron: 1, encode: 1, format: 0, xinclude: 0, recover: 0, noout: 0, "no-blanks": 0, dropdtd: 0, valid: 0, postvalid: 0, dtdvalid: 1, dtdattr: 0, timing: 0, repeat: 1, debug: 0, shell: 0, xpath: 1, stream: 0, walker: 0, pattern: 1, chkregister: 0, catalogs: 0, nocatalogs: 0, auto: 0, html: 0, xmlout: 0, push: 0, pushsmall: 0, memory: 0, maxmem: 1, nowarning: 0, noblanks: 0, nsclean: 0, testIO: 0, "load-trace": 0, nonet: 0, loaddtd: 0, dtdvalidfpi: 1 },
    out: ["output"], operands: false }),
  sqlformat: fmTool({ takes: { o: 1, output: 1, k: 1, "keyword-case": 1, i: 1, "identifier-case": 1,
      r: 0, reindent: 0, s: 0, "strip-comments": 0, l: 1, language: 1, "indent-width": 1,
      "indent_width": 1, "wrap-after": 1, "wrap_after": 1, "comma-first": 0, "indent-after-first": 0,
      "indent-columns": 0, "indent-tabs": 0, "indent-spaces": 1, "reindent-aligned": 0 },
    out: ["o", "output"], operands: false }),
  pg_format: fmTool({ takes: { o: 1, output: 1, "in-place": 0, i: 0, config: 1, c: 1,
      "keyword-case": 1, "type-case": 1, "function-case": 1, placeholder: 1, "extra-function": 1,
      "wrap-limit": 1, indent: 1, spaces: 1, tabs: 0, "comma-start": 0, "comma-end": 0,
      "comma-break": 0, "no-space-function": 0, "keep-newline": 0, "format-type": 1,
      "anonymize": 0, "no-extra-line": 0, "extra-line": 0, "no-comment": 0, "redshift": 0,
      "placeholder-regex": 1, "wrap-comment": 0, "wrap-after": 1, "wrap-before": 1 },
    require: ["in-place", "i"], out: ["o", "output"] }),
  sqlfluff: fmTool({ takes: { dialect: 1, d: 1, rules: 1, r: 1, "exclude-rules": 1, e: 1, config: 1,
      templater: 1, t: 1, "library-path": 1, "disable-noqa": 0, encoding: 1, processes: 1, p: 1,
      logger: 1, bench: 0, "disable-progress-bar": 0, force: 0, f: 0, "code-only": 0,
      "nofail": 0, format: 1, "write-output": 1, "annotation-level": 1, "recursion-limit": 1 },
    sub: { fix: { dir: true } } }),
  sqlfmt: fmTool({ takes: { check: 0, diff: 0, "line-length": 1, l: 1, dialect: 1, fast: 0,
      "reset-cache": 0, exclude: 1, "single-process": 0, verbose: 0, v: 0, quiet: 0, q: 0},
    silent: ["check", "diff"], dir: true }),
  buf: fmTool({ takes: { w: 0, write: 0, d: 0, diff: 0, config: 1, path: 1,
      "exclude-path": 1, "disable-symlinks": 0, "error-format": 1, "log-format": 1, "log-level": 1,
      timeout: 1 },
    sub: { format: { require: ["w", "write"], silent: ["d", "diff"], dir: true } } }),
  protolint: fmTool({ takes: { fix: 0, "config-path": 1, config_path: 1, reporter: 1, output: 1,
      "fix-mode": 1, "no-cache": 0, "cache-dir": 1 },
    require: ["fix"] }),
  buildifier: fmBuildifier,
  gazelle: fmTool({ takes: { mode: 1, repo_root: 1, "repo-root": 1, build_file_name: 1,
      "build-file-name": 1, prefix: 1, go_prefix: 1, "go-prefix": 1, "go-visibility": 1,
      "external": 1, "index": 1, "lang": 1, "proto": 1, "proto-strip-import-prefix": 1,
      "proto-file-mode": 1, "proto-package-mode": 1, "proto-import-prefix": 1, "proto-visibility": 1,
      "build-tags": 1, "exclude": 1, "follow": 1, "follow-symlinks": 0, "generation-mode": 1,
      "map-kind": 1, "module": 1, "resolve": 1, "subcommand": 1, "verbose": 0, v: 0 },
    silentValues: { mode: ["check", "diff"] }, dir: true }),
  terraform: fmTool({ takes: { chdir: 1, check: 0, write: 0, diff: 0, recursive: 0, list: 0 },
    sub: { fmt: { silent: ["check"], silentValues: { write: ["false"] }, dir: true } }, chdirNames: ["chdir"] }),
  packer: fmTool({ takes: { check: 0, write: 0, diff: 0, recursive: 0, list: 0 },
    sub: { fmt: { silent: ["check"], silentValues: { write: ["false"] }, dir: true } } }),
  nomad: fmTool({ takes: { check: 0, write: 0, diff: 0, recursive: 0, list: 0, address: 1, region: 1,
      namespace: 1, token: 1, "ca-cert": 1, "ca-path": 1, "client-cert": 1, "client-key": 1,
      "tls-server-name": 1, "tls-skip-verify": 0 },
    sub: { fmt: { silent: ["check"], silentValues: { write: ["false"] }, dir: true } } }),
  cue: fmTool({ takes: { diff: 0, d: 0, check: 0, simplify: 0, s: 0 },
    sub: { fmt: { silent: ["diff", "d", "check"] } } }),
  jsonnetfmt: fmTool({ takes: { i: 0, "in-place": 0, test: 0, indent: 1, "max-blank-lines": 1,
      "string-style": 1, "comment-style": 1, "no-pad-arrays": 0, "pad-arrays": 0, "no-pad-objects": 0,
      "pad-objects": 0, "sort-imports": 0, "no-sort-imports": 0, "debug-ast": 0 },
    require: ["i", "in-place"], silent: ["test"] }),
  dhall: fmTool({ takes: { inplace: 0, "in-place": 0, check: 0, ascii: 0, alpha: 0, "cache": 0 },
    sub: { format: { require: ["inplace", "in-place"], silent: ["check"] } } }),
  nickel: fmTool({ takes: { check: 0, color: 1 },
    sub: { format: { silent: ["check"] } } }),
  alejandra: fmTool({ takes: { check: 0, c: 0, quiet: 0, q: 0, verbosity: 1, v: 1, exclude: 1,
      threads: 1, j: 1, "experimental-config": 1 },
    silent: ["check", "c"] }),
  statix: fmTool({ takes: { config: 1, c: 1, format: 1, f: 1, ignore: 1 },
    sub: { fix: { dir: true } } }),
  deadnix: fmTool({ takes: { e: 0, edit: 0, check: 0, exclude: 1, "no-lambda-arg": 0,
      "no-lambda-pattern-names": 0, "no-underscore": 0, quiet: 0, q: 0, hidden: 0 },
    require: ["e", "edit"], silent: ["check"] }),
  treefmt: fmTool({ takes: { "config-file": 1, "tree-root": 1, walk: 1, formatters: 1, f: 1,
      "clear-cache": 0, "allow-missing-formatter": 0, "no-cache": 0, "fail-on-change": 0,
      ci: 0, verbose: 0, v: 0, quiet: 0, q: 0, "stdin": 1, "working-dir": 1, "exclude": 1 },
    dir: true }),
  "cmake-format": fmTool({ takes: { i: 0, "in-place": 0, check: 0, o: 1, outfile: 1, c: 1,
      "config-files": 1, "dump-config": 1, "dump": 1, "no-default": 0 },
    require: ["i", "in-place"], silent: ["check"], out: ["o", "outfile"] }),
  gersemi: fmTool({ takes: { i: 0, "in-place": 0, check: 0, diff: 0, config: 1, definitions: 1,
      "list-unknown-commands": 0, "no-warn-about-unknown-commands": 0, quiet: 0, q: 0, color: 0,
      "no-color": 0, "warnings-as-errors": 0 },
    require: ["i", "in-place"], silent: ["check", "diff"] }),
  meson: fmTool({ takes: { i: 0, inplace: 0, "in-place": 0, check: 0, editor: 0, recursive: 0, r: 0,
      "configuration": 1, c: 1, "force-object": 0 },
    sub: { format: { require: ["i", "inplace", "in-place"], silent: ["check"] } } }),
  kustomize: fmKustomize,
  "ansible-lint": fmTool({ takes: { fix: 0, "config-file": 1, c: 1, profile: 1, p: 1, "rules-dir": 1, r: 1, tags: 1, t: 1, "skip-list": 1, x: 1, exclude: 1, format: 1, f: 1, "output-file": 1, "write-list": 1, "warn-list": 1, "enable-list": 1, "disable-list": 1, strict: 0, offline: 0, nocolor: 0, "force-color": 0, quiet: 0, q: 0, verbose: 0, v: 0, "project-dir": 1, kinds: 1, "exclude-paths": 1, "exclude-tags": 1 },
    require: ["fix"] }),
  zizmor: fmTool({ takes: { fix: 0, config: 1, c: 1, format: 1, f: 1, persona: 1, "min-severity": 1,
      "min-confidence": 1, "no-online-audits": 0, collect: 1, "fix-mode": 1, verbose: 0, v: 0,
      quiet: 0, q: 0, "color": 1, "no-progress": 0, "strict-collection": 0 },
    require: ["fix"] }),
  codespell: fmTool({ takes: { w: 0, "write-changes": 0, "ignore-words": 1, I: 1, "ignore-regex": 1,
      skip: 1, S: 1, "quiet-level": 1, q: 1, builtin: 1, b: 1, dictionary: 1, D: 1,
      "exclude-file": 1, x: 1, "uri-ignore-words-list": 1, "uri-regex": 1, "check-filenames": 0,
      "check-hidden": 0, "enable-colors": 0, c: 0, count: 0, "disable-colors": 0, "hard-encoding-detection": 0,
      "ignore-multiline-regex": 1, "ignore-words-list": 1, L: 1, "summary": 0, "toml": 1 },
    require: ["w", "write-changes"] }),
  typos: fmTool({ takes: { w: 0, "write-changes": 0, config: 1, format: 1, exclude: 1, "ignore-file": 1,
      "binary-files": 0, hidden: 0, "no-ignore": 0, "no-ignore-files": 0, "no-ignore-dot": 0,
      "no-ignore-vcs": 0, "no-ignore-parent": 0, "no-ignore-global": 0, "force-exclude": 0,
      threads: 1, j: 1, color: 1, locale: 1, "check-file": 0, "check-filenames": 0, files: 0,
      "file-types": 0, "type-list": 0, "sort": 0, diff: 0 },
    require: ["w", "write-changes"] }),
  misspell: fmTool({ takes: { w: 0, locale: 1, source: 1, o: 1, "error": 0 },
    require: ["w"] }),
  "dotenv-linter": fmTool({ takes: { "skip-checks": 1, s: 1, exclude: 1, e: 1, recursive: 0, r: 0,
      quiet: 0, q: 0, color: 1, "no-backup": 0, "show-checks": 0 },
    sub: { fix: { dir: true } } }),
  // JVM, Kotlin and Scala.
  "google-java-format": fmTool({ takes: { i: 0, replace: 0, "dry-run": 0, n: 0, "set-exit-if-changed": 0,
      aosp: 0, a: 0, "skip-javadoc-formatting": 0, "skip-reflowing-long-strings": 0,
      "skip-sorting-imports": 0, "skip-removing-unused-imports": 0, "fix-imports-only": 0,
      lines: 1, offset: 1, length: 1, "column-limit": 1, stdin: 1 },
    require: ["i", "replace"], silent: ["dry-run", "n"] }),
  "palantir-java-format": fmTool({ takes: { i: 0, replace: 0, "dry-run": 0, n: 0, "set-exit-if-changed": 0,
      aosp: 0, a: 0, "skip-javadoc-formatting": 0, "skip-reflowing-long-strings": 0,
      "skip-sorting-imports": 0, "skip-removing-unused-imports": 0, "fix-imports-only": 0,
      lines: 1, offset: 1, length: 1, stdin: 1 },
    require: ["i", "replace"], silent: ["dry-run", "n"] }),
  "spring-javaformat": fmTool({ takes: { "files": 1 },
    sub: { format: { dir: true } } }),
  ktlint: fmTool({ takes: { F: 0, format: 0, relative: 0, editorconfig: 1, ruleset: 1, R: 1,
      "disabled-rules": 1, output: 1, "log-level": 1, color: 0, "color-name": 1, "stdin": 0,
      "baseline": 1, "code-style": 1, "experimental": 0, "limit": 1, "patterns-from-stdin": 1},
    require: ["F", "format"], silent: ["stdin"] }),
  ktfmt: fmTool({ takes: { "dry-run": 0, "set-exit-if-changed": 0, "google-style": 0,
      "kotlinlang-style": 0, "dropbox-style": 0, "max-width": 1, indent: 1, "continuation-indent": 1,
      "manage-trailing-commas": 0, "remove-unused-imports": 0, "stdin-name": 1 },
    silent: ["dry-run"] }),
  detekt: fmTool({ takes: { "auto-correct": 0, ac: 0, input: 1, i: 1, config: 1, c: 1, baseline: 1,
      b: 1, excludes: 1, ex: 1, parallel: 0, report: 1, "build-upon-default-config": 0,
      "all-rules": 0, ar: 0, "disable-default-rulesets": 0, ddr: 0, "language-version": 1,
      "jvm-target": 1, classpath: 1, cp: 1, plugins: 1, p: 1, "max-issues": 1, debug: 0,
      "generate-config": 0, gc: 0, "create-baseline": 0, cb: 0 },
    require: ["auto-correct", "ac"], inputNames: ["input", "i"] }),
  scalafmt: fmTool({ takes: { config: 1, c: 1, mode: 1, stdout: 0, test: 0, check: 0, list: 0,
      diff: 0, "non-interactive": 0, "respect-project-filters": 0, "ignore": 1, "exclude": 1,
      "git": 0, "diff-branch": 1, "diff-base": 1, "version": 0, "help": 0, "debug": 0,
      "quiet": 0, q: 0, "verbose": 0, v: 0, "error": 0, "warn": 0, "info": 0 },
    silent: ["stdout", "test", "check"],
    silentValues: { mode: ["check", "test"] }, dir: true }),
  // Ruby and PHP.
  rubocop: fmTool({ takes: { a: 0, A: 0, autocorrect: 0, "autocorrect-all": 0, "fix-layout": 0, "auto-gen-config": 0, "regenerate-todo": 0, only: 1, except: 1, "force-exclusion": 0, format: 1, f: 1, out: 1, o: 1, config: 1, c: 1, parallel: 0, P: 0, "display-cop-names": 0, D: 0, "extra-details": 0, E: 0, "fail-level": 1, require: 1, r: 1, stdin: 1, cache: 1, "cache-root": 1, "ignore-parent-exclusion": 0, "ignore-unrecognized-cops": 0, "list-target-files": 0, "show-cops": 0, "show-docs-url": 0, server: 0, "start-server": 0, "stop-server": 0, "restart-server": 0, "no-server": 0, lint: 0, l: 0, rails: 0, R: 0, safe: 0, "safe-auto-correct": 0, "auto-correct": 0, "auto-correct-all": 0, "disable-uncorrectable": 0, "enable-pending-cops": 0, "disable-pending-cops": 0, "only-guide-cops": 0, "display-only-fail-level-offenses": 0, "display-only-correctable": 0, "display-only-safe-correctable": 0, "display-time": 0, stderr: 0, "fail-fast": 0, debug: 0, d: 0 },
    require: ["a", "A", "autocorrect", "autocorrect-all", "fix-layout", "auto-correct", "auto-correct-all", "safe-auto-correct"],
    silent: ["list-target-files", "show-cops"],
    flagFiles: { "auto-gen-config": ".rubocop_todo.yml", "regenerate-todo": ".rubocop_todo.yml" } }),
  standardrb: fmTool({ takes: { fix: 0, "generate-todo": 0, config: 1, format: 1, f: 1, out: 1, o: 1,
      parallel: 0, "only": 1, except: 1, require: 1, r: 1, stdin: 1, "list-target-files": 0 },
    require: ["fix"], silent: ["list-target-files"],
    flagFiles: { "generate-todo": ".standard_todo.yml" } }),
  stree: fmTool({ takes: { config: 1, plugins: 1, "print-width": 1, "target-ruby-version": 1,
      "ignore-files": 1, "ignore-globs": 1, "single-quotes": 0, "double-quotes": 0, "trailing-comma": 1},
    sub: { write: {} } }),
  "php-cs-fixer": fmTool({ takes: { "dry-run": 0, config: 1, rules: 1, "path-mode": 1, "using-cache": 1,
      "cache-file": 1, format: 1, "show-progress": 1, "stop-on-violation": 0, "allow-risky": 1,
      verbose: 0, v: 0, quiet: 0, q: 0, "ansi": 0, "no-ansi": 0, "no-interaction": 0, n: 0,
      "diff": 0, "sequential": 0, "parallel": 1},
    sub: { fix: { silent: ["dry-run"], dir: true } } }),
  phpcbf: fmTool({ takes: { standard: 1, extensions: 1, ignore: 1, "error-severity": 1,
      "warning-severity": 1, "tab-width": 1, encoding: 1, report: 1, "report-file": 1, colors: 0,
      "no-colors": 0, interactive: 0, i: 0, "exclude": 1, sniffs: 1, "runtime-set": 2, bootstrap: 1,
      "parallel": 1, "basepath": 1, "cache": 1, "ignore-annotations": 0},
    dir: true }),
  pint: fmTool({ takes: { test: 0, config: 1, preset: 1, dirty: 0, bail: 0, repair: 0, verbose: 0,
      v: 0, quiet: 0, q: 0, format: 1, "output-format": 1 },
    silent: ["test"], dir: true }),
  rector: fmTool({ takes: { "dry-run": 0, config: 1, c: 1, "clear-cache": 0, debug: 0,
      "output-format": 1, parallel: 0, "no-progress-bar": 0, "no-diffs": 0, "autoload-file": 1,
      a: 1, only: 1, skip: 1, "rule-generator": 0, "ansi": 0, "no-ansi": 0, "no-interaction": 0,
      n: 0, verbose: 0, v: 0, quiet: 0, q: 0 },
    sub: { process: { silent: ["dry-run"], dir: true } } }),
  ecs: fmTool({ takes: { fix: 0, config: 1, c: 1, "clear-cache": 0, "output-format": 1, parallel: 0,
      "ansi": 0, "no-ansi": 0, "no-interaction": 0, n: 0, verbose: 0, v: 0, quiet: 0, q: 0 },
    sub: { check: { require: ["fix"], dir: true } } }),
  // Haskell, OCaml, Erlang, Elixir and friends.
  ormolu: fmTool({ takes: { i: 0, mode: 1, config: 1, "check-idempotence": 0, "color": 1,
      "start-line": 1, "end-line": 1, "unsafe": 0, "debug": 0, "ghc-opt": 1, "fixity": 1,
      "package": 1, "cabal-default-extensions": 0, "no-cabal": 0 },
    require: ["i"], requireValues: { mode: ["inplace"] },
    silentValues: { mode: ["check", "stdout"] } }),
  fourmolu: fmTool({ takes: { i: 0, mode: 1, config: 1, "check-idempotence": 0, "color": 1,
      "start-line": 1, "end-line": 1, "unsafe": 0, "debug": 0, "ghc-opt": 1, "fixity": 1,
      "package": 1, "cabal-default-extensions": 0, "no-cabal": 0, "indentation": 1,
      "column-limit": 1, "function-arrows": 1, "comma-style": 1, "import-export-style": 1,
      "indent-wheres": 1, "record-brace-space": 1, "newlines-between-decls": 1, "haddock-style": 1,
      "let-style": 1, "in-style": 1, "single-constraint-parens": 1, "unicode": 1,
      "respectful": 1, "fixities": 1, "reexports": 1 },
    require: ["i"], requireValues: { mode: ["inplace"] },
    silentValues: { mode: ["check", "stdout"] } }),
  "stylish-haskell": fmTool({ takes: { i: 0, "in-place": 0, config: 1, c: 1, verbose: 0, v: 0,
      "defaults": 0 },
    require: ["i", "in-place"] }),
  hindent: fmTool({ takes: { validate: 0, style: 1, "indent-size": 1, "line-length": 1,
      "sort-imports": 0, "no-sort-imports": 0, "chris-done": 0, "gibiansky": 0, "johan-tibell": 0,
      "fundamental": 0, "exts": 1, "extensions": 1 },
    silent: ["validate"] }),
  brittany: fmTool({ takes: { "write-mode": 1, config: 1, "config-file": 1, indent: 1, columns: 1,
      "ghc-options": 1, "extensions": 1, "check": 0, "diff": 0, "verbose": 0, v: 0 },
    requireValues: { "write-mode": ["inplace"] },
    silentValues: { "write-mode": ["display-diff", "check", "stdout"] } }),
  "cabal-fmt": fmTool({ takes: { i: 0, inplace: 0, check: 0, indent: 1, "tab-width": 1 },
    require: ["i", "inplace"], silent: ["check"] }),
  ocamlformat: fmTool({ takes: { i: 0, inplace: 0, check: 0, name: 1, profile: 1, config: 1, "enable-outside-detected-project": 0, quiet: 0, q: 0, disable: 0, margin: 1, "max-indent": 1, "indent-after-in": 1, "indent-cases": 1, "indent-nested-match": 1, "break-cases": 1, "break-collection-expressions": 1, "break-fun-decl": 1, "break-fun-sig": 1, "break-infix": 1, "break-separators": 1, "break-struct": 1, "cases-exp-indent": 1, "cases-matching-exp-indent": 1, "doc-comments": 1, "exp-grouping": 1, "field-space": 1, "function-indent": 1, "if-then-else": 1, "indicate-multiline-delimiters": 1, "indicate-nested-or-patterns": 1, "let-and": 1, "let-binding-spacing": 1, "let-module": 1, "line-endings": 1, "match-indent": 1, "module-item-spacing": 1, "nested-match": 1, "sequence-blank-line": 1, "sequence-style": 1, "single-case": 1, "space-around-arrays": 0, "space-around-lists": 0, "space-around-records": 0, "space-around-variants": 0, "strict-comments": 0, "strict-sequence": 0, "type-decl-indent": 1, "wrap-comments": 0, "wrap-fun-args": 0 },
    require: ["i", "inplace"], silent: ["check"] }),
  refmt: fmTool({ takes: { i: 0, "in-place": 0, width: 1, parse: 1, print: 1, interface: 0,
      "reason-file": 0, "assume-explicit-arity": 0, "explicit-arity": 0,
      "inplace": 0, "print-width": 1},
    require: ["i", "in-place", "inplace"] }),
  mix: fmTool({ takes: { "check-formatted": 0, "dry-run": 0, "dot-formatter": 1,
      "check-equivalent": 0, "verbose": 0 },
    sub: { format: { silent: ["check-formatted", "dry-run"], dir: true } } }),
  erlfmt: fmTool({ takes: { w: 0, write: 0, check: 0, "print-width": 1, verbose: 0, v: 0,
      "exclude-files": 1, "no-print-width": 0, "pragma": 1, "require-pragma": 0, "insert-pragma": 0 },
    require: ["w", "write"], silent: ["check"] }),
  gleam: fmTool({ takes: { check: 0, stdin: 0 },
    sub: { format: { silent: ["check", "stdin"], dir: true } } }),
  "elm-format": fmTool({ takes: { yes: 0, validate: 0, stdin: 0, "elm-version": 1, output: 1,
      report: 1 },
    require: ["yes"], silent: ["validate", "stdin"], out: ["output"] }),
  "purs-tidy": fmTool({ takes: { "import-sort": 1, "import-wrap": 1, arrows: 1, width: 1,
      "unicode": 1, "check": 0, "diff": 0 },
    sub: { "format-in-place": {} } }),
  cljfmt: fmTool({ takes: { config: 1, indents: 1, "alias-map": 1, parallel: 0, quiet: 0, q: 0,
      "project-root": 1, "file-pattern": 1, "indentation?": 0, "remove-consecutive-blank-lines?": 0,
      "remove-multiple-non-indenting-spaces?": 0, "split-keypairs-over-multiple-lines?": 0,
      "sort-ns-references?": 0 },
    sub: { fix: { dir: true } } }),
  zprint: fmTool({ takes: { w: 0, write: 0, width: 1, style: 1, config: 1, "search-config": 0,
      "list": 0, "check": 0, "diff": 0, "verbose": 0, v: 0, "quiet": 0, q: 0, "color": 1,
      "no-color": 0, "ansi": 0, "no-ansi": 0 },
    require: ["w", "write"], silent: ["check", "diff", "list"] }),
  kibit: fmTool({ takes: { replace: 0, reporter: 1, interactive: 0, "config": 1, "rules": 1 },
    require: ["replace"] }),
  // Swift, Dart, Lua and the rest.
  "swift-format": fmTool({ takes: { i: 0, "in-place": 0, configuration: 1, "assume-filename": 1,
      mode: 1, recursive: 0, r: 0, parallel: 0, p: 0, "ignore-unparsable-files": 0,
      "color-diagnostics": 0, "enable-experimental-feature": 1, "disable-experimental-feature": 1,
      "debug": 0, "verbose": 0, v: 0, "quiet": 0, q: 0 },
    require: ["i", "in-place"], allowNoSub: true,
    sub: { format: { require: ["i", "in-place"] }, lint: { silent: ["i", "in-place"] } } }),
  swiftformat: fmTool({ takes: { lint: 0, dryrun: 0, "dry-run": 0, config: 1, swiftversion: 1, indent: 1, tabwidth: 1, allman: 0, stripunusedargs: 1, fragment: 0, stdinpath: 1, output: 1, exclude: 1, rules: 1, disable: 1, enable: 1, verbose: 0, quiet: 0, lenient: 0, cache: 1, linebreaks: 1, semicolons: 1, trimwhitespace: 1, wrapcollections: 1, "wrap-arguments": 1, "wrap-parameters": 1, "wrap-return-type": 1, "wrap-conditions": 1, "wrap-switch-cases": 1, "wrap-enum-cases": 1, "wrap-string-interpolation": 1, "wrap-ternary": 1, "self-required": 1, "self-insert": 1, "self-remove": 1, "import-grouping": 1, "trailing-commas": 1, "commas": 1, "ranges": 1, "linebreaks": 1, "decimal-grouping": 1, "hex-grouping": 1, "octal-grouping": 1, "binary-grouping": 1, "fraction-grouping": 1, "exponent-grouping": 1 },
    silent: ["lint", "dryrun", "dry-run"], out: ["output"], operandsUnlessOut: true }),
  dart: fmTool({ takes: { output: 1, o: 1, "line-length": 1, l: 1, indent: 1, "page-width": 1,
      "set-exit-if-changed": 0, show: 1, apply: 0, code: 1, "dry-run": 0, n: 0, verbose: 0, v: 0,
      "fatal-infos": 0, "fatal-warnings": 0, "enable-experiment": 1 },
    sub: { format: { silent: ["set-exit-if-changed"], silentValues: { output: ["none"], o: ["none"] }, dir: true },
      fix: { require: ["apply"], silent: ["dry-run", "n"], dir: true } } }),
  flutter: fmTool({ takes: { output: 1, o: 1, "line-length": 1, l: 1, indent: 1, "page-width": 1,
      "set-exit-if-changed": 0, show: 1 },
    sub: { format: { silent: ["set-exit-if-changed"], silentValues: { output: ["none"], o: ["none"] }, dir: true } } }),
  stylua: fmTool({ takes: { check: 0, c: 0, "config-path": 1, "search-parent-directories": 0, s: 0,
      "stdin-filepath": 1, "range-start": 1, "range-end": 1, verify: 0, "respect-ignores": 0,
      "no-ignore-vcs": 0, "glob": 1, "threads": 1, "num-threads": 1, verbose: 0, v: 0, quiet: 0, q: 0 },
    silent: ["check", "c"] }),
  "lua-format": fmTool({ takes: { i: 0, "in-place": 0, config: 1, c: 1, "indent-width": 1, "tab-width": 1, "continuation-indent-width": 1, "column-limit": 1, "table-separator": 1, "chop-all-parameter": 0, "chop-all-table": 0, "chop-all-args": 0, "keep-simple-control-block-one-line": 0, "keep-simple-function-one-line": 0, "extra-sep-at-table-end": 0, "break-after-table-lb": 0, "break-before-table-rb": 0, "align-table-field": 0, "align-parameter": 0, "align-args": 0, "align-function-define-params": 0, "align-continuous-assign-statement": 0, "align-continuous-requires": 0, "align-continuous-similar-call-args": 0, "align-continuous-line-space": 1, "align-if-branch": 0, "align-array-table": 0, "align-continuous-assign": 0, "align-continuous-declaration": 0, "align-continuous-expression": 0 },
    require: ["i", "in-place"] }),
  luafmt: fmTool({ takes: { w: 0, write: 0, check: 0, "indent-count": 1, stdin: 0, l: 0, lint: 0,
      "line-width": 1, "column-limit": 1 },
    require: ["w", "write"], silent: ["check"] }),
  zig: fmTool({ takes: { check: 0, color: 1, "ast-check": 0 },
    sub: { fmt: { silent: ["check"], silentValues: { write: ["false"] }, dir: true } } }),
  crystal: fmTool({ takes: { check: 0 },
    subSeq: ["tool", "format"], silent: ["check"] }),
  nimpretty: fmTool({ takes: { indent: 1, "max-line-len": 1, outFile: 1, backup: 1, "out-file": 1,
      "output": 1, o: 1 },
    out: ["outFile", "out-file", "output", "o"], operandsUnlessOut: true }),
  dfmt: fmTool({ takes: { i: 0, inplace: 0, "in-place": 0, indent_size: 1, brace_style: 1,
      space_after_cast: 0, split_operator_at_line_end: 0, compact_labeled_statements: 0,
      template_constraint_style: 1, single_template_constraint_indent: 0,
      space_before_function_parameters: 0, selective_import_space: 0, compact_arrays: 0,
      align_switch_statements: 0, outdent_attributes: 0, space_after_keywords: 0,
      space_before_aa_colon: 0, keep_line_breaks: 0, single_indent: 0, soft_max_line_length: 1,
      max_line_length: 1, editorconfig: 1, end_of_line: 1 },
    require: ["i", "inplace", "in-place"] }),
  odinfmt: fmTool({ takes: { w: 0, write: 0, check: 0, config: 1 },
    require: ["w", "write"], silent: ["check"] }),
  v: fmTool({ takes: { w: 0, write: 0, diff: 0, d: 0, "in-place": 0, i: 0 },
    sub: { fmt: { require: ["w", "write", "in-place", "i"], silent: ["diff", "d"] } } }),
  forge: fmTool({ takes: { check: 0, raw: 0, root: 1, "config-path": 1, "config": 1 },
    sub: { fmt: { silent: ["check", "raw"], dir: true } } }),
  solhint: fmTool({ takes: { fix: 0, config: 1, c: 1, formatter: 1, f: 1, "max-warnings": 1,
      "ignore-path": 1, quiet: 0, q: 0, init: 0, "noPoster": 0 },
    require: ["fix"], flagFiles: { init: ".solhint.json" } }),
  perltidy: fmPerltidy,
  // Print-only neighbours: a format word, a report or a diff is never a rewritten file.
  jq: FM_SILENT,
  shellcheck: FM_SILENT,
  hadolint: FM_SILENT,
  yamllint: FM_SILENT,
  actionlint: FM_SILENT,
  phpcs: FM_SILENT,
};

/** A Python module run as a formatter: `python3 -m black …` is black. */
const FM_MODULES: Record<string, string> = {
  black: "black", ruff: "ruff", isort: "isort", autopep8: "autopep8", yapf: "yapf",
  autoflake: "autoflake", pyupgrade: "pyupgrade", docformatter: "docformatter",
  sqlfluff: "sqlfluff", mdformat: "mdformat", codespell: "codespell", djlint: "djlint",
  darker: "darker", flynt: "flynt", usort: "usort",
};

/** The files a formatter or auto-fixer in this segment rewrites, runner and all. */
function formatterWrites(words: string[]): string[] {
  const { words: command, extra } = fmCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m"
    && Object.hasOwn(FM_MODULES, command[2] ?? "")) {
    const tool = FM_TOOLS[FM_MODULES[command[2]!]!]!;
    return fmTargets([...extra, ...tool(command.slice(3))]);
  }
  if (command[0] === "uv" && command[1] === "format") {
    return fmTargets([...extra, ...FM_TOOLS.ruff!(command.slice(1))]);
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = fmBase(command[at]!.split("@")[0]!);
      const tool = Object.hasOwn(FM_TOOLS, name) ? FM_TOOLS[name]! : undefined;
      if (tool) return fmTargets([...extra, ...tool(command.slice(at + 1))]);
    }
  }
  const tool = Object.hasOwn(FM_TOOLS, command[0] ?? "") ? FM_TOOLS[command[0]!]! : undefined;
  return fmTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the files a formatter or auto-fixer rewrites, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...formatterWrites(words)]
      .filter(Boolean).map((target) => path.resolve(dir, target));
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
