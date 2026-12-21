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

/** One file-operation tool's arguments read as the tool reads them. */
interface FsScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** Scan arguments past settings' values; `--out=gen/x`, `--out gen/x`, `-ogen/x`, `-out gen/x` and `--target:cs` read alike, and `--` ends the options. */
function fsScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): FsScan {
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
      if (count === 0) flags.add(name);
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
      if (count === 0) flags.add(name);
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

/** A segment's command with a delegating runner taken off its front; a package script is not a file-operation tool. */
function fsCommand(words: string[]): { words: string[]; extra: string[] } {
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
const fsNamed = ({ options }: FsScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/** A file a file-operation tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
function fsLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const fsTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(fsLocal).filter((target): target is string => target !== undefined))];

/** Whether a scan only asks for help or a version, or is a dry run; read from the scan, so a value spelling `--help` never suppresses a write. */
const fsAsking = (scan: FsScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version. */
const fsAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's base name. */
const fsBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const fsPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A file-operation tool that names no file this guard can count: it only prints, or writes where only it knows. */
const FS_SILENT = (): string[] => [];

/** Whether a destination names another machine: `host:path` or `user@host:path`, a slash before the colon staying local. */
const fsRemote = (target: string) => /^[^/:]+:/.test(target) && !target.startsWith("./") && !target.startsWith("../");

/** The files a copy-like tool writes: its destination, each source's name inside a target directory, and a backup beside it. */
const fsCopy = (takes: Record<string, number>, options: {
  optional?: string[]; directory?: boolean; single?: boolean; remote?: boolean; silentFlags?: string[];
} = {}) => (args: string[]): string[] => {
  if (fsAskingFirst(args)) return [];
  const scan = fsScan(args, takes, new Set(options.optional ?? []));
  if (fsAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const targetDir = fsNamed(scan, "t", "target-directory").at(-1);
  const suffix = fsNamed(scan, "S", "suffix").at(-1) ?? "~";
  const backup = scan.flags.has("b") || scan.flags.has("backup") || fsNamed(scan, "backup").length > 0;
  const withBackup = (files: string[]) => fsTargets(backup ? files.flatMap((file) => [file, file + suffix]) : files);
  if (options.directory && (scan.flags.has("d") || scan.flags.has("directory"))) return withBackup(scan.operands);
  if (targetDir !== undefined) {
    return withBackup(scan.operands.map((source) => fsPlace(targetDir, fsBase(source.replace(/\/$/, "")))));
  }
  if (!scan.operands.length) return [];
  if (options.single && scan.operands.length === 1) {
    return withBackup([fsBase(scan.operands[0]!.replace(/\/$/, ""))]);
  }
  const destination = scan.operands.at(-1)!;
  if (options.remote && fsRemote(destination)) return [];
  const sources = scan.operands.slice(0, -1);
  if (!sources.length) return [];
  const intoDirectory = !scan.flags.has("T") && !scan.flags.has("no-target-directory")
    && (sources.length > 1 || destination.endsWith("/"));
  if (!intoDirectory) return withBackup([destination]);
  const parents = scan.flags.has("parents");
  return withBackup(sources.map((source) => fsPlace(destination.replace(/\/$/, ""),
    parents ? source.replace(/^\//, "") : fsBase(source.replace(/\/$/, "")))));
};

/** Every operand a tool rewrites in place, past the settings that take a value and any leading mode or owner word. */
const fsInPlace = (takes: Record<string, number>, options: {
  optional?: string[]; skip?: number; reference?: boolean; silentFlags?: string[];
} = {}) => (args: string[]): string[] => {
  if (fsAskingFirst(args)) return [];
  const scan = fsScan(args, takes, new Set(options.optional ?? []));
  if (fsAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const skip = options.reference && fsNamed(scan, "reference").length ? 0 : options.skip ?? 0;
  return fsTargets(scan.operands.slice(skip));
};

/** The file an option names, past the tool's other settings' values. */
const fsOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; extraNames?: string[]; silentFlags?: string[];
} = {}) => (args: string[]): string[] => {
  if (fsAskingFirst(args)) return [];
  const scan = fsScan(args, takes, new Set(options.optional ?? []));
  if (fsAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  return fsTargets([...fsNamed(scan, ...outNames), ...fsNamed(scan, ...(options.extraNames ?? []))]);
};

/**
 * The file-operation tools: each name's settings that take a value, and where the file it writes goes.
 * A destination is read as the tool reads it, so a source, a mode, a reference file or a setting's
 * value is never mistaken for the file written, and a remote destination writes nothing here.
 */
const FS_TOOLS: Record<string, (args: string[]) => string[]> = {
  // Copying, moving, installing and linking: the destination operand, or each source inside a target directory.
  cp: fsCopy({ t: 1, "target-directory": 1, S: 1, suffix: 1, reflink: 1, sparse: 1, preserve: 1, "no-preserve": 1 },
    { optional: ["reflink", "preserve"] }),
  mv: fsCopy({ t: 1, "target-directory": 1, S: 1, suffix: 1 }),
  install: fsCopy({ t: 1, "target-directory": 1, S: 1, suffix: 1, m: 1, mode: 1, o: 1, owner: 1, g: 1, group: 1, "strip-program": 1 },
    { directory: true }),
  ln: fsCopy({ t: 1, "target-directory": 1, S: 1, suffix: 1 }, { single: true }),
  link: fsCopy({}),
  ditto: fsCopy({ arch: 1 }),
  // Creating and stamping: every operand is the file or directory made.
  touch: fsInPlace({ d: 1, date: 1, t: 1, r: 1, reference: 1, time: 1 }),
  mkdir: fsInPlace({ m: 1, mode: 1 }),
  mkfifo: fsInPlace({ m: 1, mode: 1 }),
  mknod: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, { m: 1, mode: 1 });
    return fsAsking(scan) ? [] : fsTargets([scan.operands[0]]);
  },
  // Rewriting in place: the operands past a size, a count, a mode or an owner word.
  truncate: fsInPlace({ s: 1, size: 1, r: 1, reference: 1 }),
  shred: fsInPlace({ n: 1, iterations: 1, s: 1, size: 1, "random-source": 1 }),
  chmod: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, { reference: 1 });
    if (fsAsking(scan)) return [];
    const mode = scan.operands[0] ?? "";
    const skip = fsNamed(scan, "reference").length ? 0
      : /^(?:[0-7]{3,4}|[ugoa]*[-+=][rwxXstugo]*)$/.test(mode) ? 1 : 0;
    return fsTargets(scan.operands.slice(skip));
  },
  chown: fsInPlace({ reference: 1, from: 1 }, { skip: 1, reference: true }),
  chgrp: fsInPlace({ reference: 1 }, { skip: 1, reference: true }),
  chattr: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, { v: 1, p: 1 });
    if (fsAsking(scan)) return [];
    return fsTargets(scan.operands.filter((word) => !/^[+=][a-zA-Z]+$/.test(word)));
  },
  setfattr: fsInPlace({ n: 1, name: 1, v: 1, value: 1, x: 1, "restore": 1 }),
  getfattr: FS_SILENT,
  lsattr: FS_SILENT,
  // dd names its output as an operand setting; its input and block settings write nothing.
  dd: (args) => {
    if (fsAskingFirst(args)) return [];
    return fsTargets(args.filter((word) => word.startsWith("of=")).map((word) => word.slice(3)));
  },
  // Synchronising and remote copying: only a local destination writes here, and a dry run writes nothing.
  rsync: (args) => {
    if (fsAskingFirst(args)) return [];
    const takes = { e: 1, rsh: 1, "rsync-path": 1, exclude: 1, include: 1, filter: 1, f: 1, "files-from": 1,
      "log-file": 1, "out-format": 1, "password-file": 1, port: 1, timeout: 1, bwlimit: 1, chmod: 1, chown: 1,
      usermap: 1, groupmap: 1, "temp-dir": 1, "backup-dir": 1, suffix: 1, "partial-dir": 1, "link-dest": 1,
      "copy-dest": 1, "compare-dest": 1, "max-size": 1, "min-size": 1, "block-size": 1, B: 1, "write-batch": 1,
      "only-write-batch": 1, "read-batch": 1, "iconv": 1, "max-alloc": 1, "stop-at": 1, "stop-after": 1, "modify-window": 1 };
    const scan = fsScan(args, takes);
    if (fsAsking(scan) || scan.flags.has("n") || scan.flags.has("daemon")) return [];
    const destination = scan.operands.at(-1);
    const sources = scan.operands.slice(0, -1);
    if (destination === undefined || !sources.length || fsRemote(destination)) return [];
    const extra = fsNamed(scan, "log-file", "write-batch", "only-write-batch");
    const intoDirectory = sources.length > 1 || destination.endsWith("/");
    const files = intoDirectory
      ? sources.filter((source) => !source.endsWith("/")).map((source) => fsPlace(destination.replace(/\/$/, ""), fsBase(source)))
      : [destination];
    return fsTargets([...(files.length ? files : [destination]), ...extra]);
  },
  scp: fsCopy({ P: 1, i: 1, o: 1, F: 1, l: 1, c: 1, J: 1, S: 1 }, { remote: true }),
  rcp: fsCopy({}, { remote: true }),
  // Splitting: the first chunk's name is the prefix plus its first suffix.
  split: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, { b: 1, bytes: 1, C: 1, "line-bytes": 1, l: 1, lines: 1, n: 1, chunks: 1,
      t: 1, separator: 1, a: 1, "suffix-length": 1, filter: 1, "additional-suffix": 1,
      "numeric-suffixes": 1, "hex-suffixes": 1 }, new Set(["numeric-suffixes", "hex-suffixes"]));
    if (fsAsking(scan) || fsNamed(scan, "filter").length) return [];
    const width = Number(fsNamed(scan, "a", "suffix-length").at(-1) ?? 2) || 2;
    const numeric = fsNamed(scan, "numeric-suffixes");
    const hex = fsNamed(scan, "hex-suffixes");
    const start = numeric[0] || hex[0] || "";
    const suffix = scan.flags.has("d") || numeric.length || hex.length
      ? start.padStart(width, "0") || "0".repeat(width) : "a".repeat(width);
    const prefix = scan.operands[1] ?? "x";
    return fsTargets([prefix + suffix + (fsNamed(scan, "additional-suffix").at(-1) ?? "")]);
  },
  csplit: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, { f: 1, prefix: 1, b: 1, "suffix-format": 1, n: 1, digits: 1 });
    if (fsAsking(scan)) return [];
    const prefix = fsNamed(scan, "f", "prefix").at(-1) ?? "xx";
    const format = fsNamed(scan, "b", "suffix-format").at(-1);
    const digits = Number(fsNamed(scan, "n", "digits").at(-1) ?? 2) || 2;
    const suffix = format === undefined ? "0".repeat(digits)
      : format.replace(/%0(\d+)d/, (_all, count: string) => "0".repeat(Number(count))).replace(/%d/, "0");
    return fsTargets([prefix + suffix]);
  },
  // Renaming by replacement: util-linux rename rewrites each name; a Perl expression's result only it knows.
  rename: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, {});
    if (fsAsking(scan) || scan.flags.has("n") || scan.flags.has("no-act")) return [];
    const [from, to, ...files] = scan.operands;
    if (from === undefined || to === undefined || !files.length || /^[sy][/|#]/.test(from)) return [];
    const all = scan.flags.has("a") || scan.flags.has("all");
    const last = scan.flags.has("l") || scan.flags.has("last");
    return fsTargets(files.map((file) => {
      const at = last ? file.lastIndexOf(from) : file.indexOf(from);
      if (at === -1) return undefined;
      return all ? file.split(from).join(to) : file.slice(0, at) + to + file.slice(at + from.length);
    }));
  },
  // Soaking up stdin into a named file, and the text tools that name an output file.
  sponge: fsInPlace({}),
  sort: fsOption({ o: 1, output: 1, k: 1, key: 1, t: 1, "field-separator": 1, T: 1, "temporary-directory": 1,
    S: 1, "buffer-size": 1, parallel: 1, "random-source": 1, "compress-program": 1, "batch-size": 1 }, ["o", "output"]),
  uniq: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, { f: 1, "skip-fields": 1, s: 1, "skip-chars": 1, w: 1, "check-chars": 1, D: 1 }, new Set(["D"]));
    return fsAsking(scan) ? [] : fsTargets([scan.operands[1]]);
  },
  iconv: fsOption({ o: 1, output: 1, f: 1, "from-code": 1, t: 1, "to-code": 1 }, ["o", "output"],
    { silentFlags: ["l", "list"] }),
  uudecode: fsOption({ o: 1, "output-file": 1 }, ["o", "output-file"]),
  uuencode: FS_SILENT,
  // xxd's second operand is its output; its -o names a display offset, not a file.
  xxd: (args) => {
    if (fsAskingFirst(args)) return [];
    const scan = fsScan(args, { c: 1, cols: 1, g: 1, groupsize: 1, l: 1, len: 1, o: 1, s: 1, seek: 1, n: 1, name: 1, R: 1 });
    return fsAsking(scan) ? [] : fsTargets([scan.operands[1]]);
  },
  // Patching: an output or reject file is named; the files a patch touches only the patch knows.
  patch: fsOption({ o: 1, output: 1, i: 1, input: 1, d: 1, directory: 1, p: 1, strip: 1, r: 1, "reject-file": 1,
    B: 1, prefix: 1, z: 1, suffix: 1, g: 1, get: 1, V: 1, "version-control": 1, "quoting-style": 1, "read-only": 1 },
    ["o", "output"], { extraNames: ["r", "reject-file"] }),
  // awk rewrites its files only with gawk's inplace extension; -i otherwise includes a library.
  awk: (args) => fsAwk(args),
  gawk: (args) => fsAwk(args),
  mawk: FS_SILENT,
  // Line-ending converters rewrite each file, or write each new-file pair's second name.
  dos2unix: (args) => fsLineEndings(args),
  unix2dos: (args) => fsLineEndings(args),
  mac2unix: (args) => fsLineEndings(args),
  unix2mac: (args) => fsLineEndings(args),
  dos2mac: (args) => fsLineEndings(args),
  mac2dos: (args) => fsLineEndings(args),
};

/** awk's files, when its inplace extension is loaded; the script word is not a file. */
function fsAwk(args: string[]): string[] {
  if (fsAskingFirst(args)) return [];
  const scan = fsScan(args, { F: 1, "field-separator": 1, v: 1, assign: 1, f: 1, file: 1, i: 1, include: 1,
    l: 1, load: 1, E: 1, exec: 1, e: 1, source: 1, d: 1, "dump-variables": 1, L: 1, lint: 1, O: 1, optimize: 1 },
    new Set(["d", "dump-variables", "L", "lint", "O", "optimize"]));
  if (fsAsking(scan)) return [];
  if (!fsNamed(scan, "i", "include").includes("inplace")) return [];
  const scripted = fsNamed(scan, "f", "file", "e", "source").length > 0;
  return fsTargets(scripted ? scan.operands : scan.operands.slice(1));
}

/** A line-ending converter's files: each operand in place, or each `-n` pair's new name. */
function fsLineEndings(args: string[]): string[] {
  if (fsAskingFirst(args)) return [];
  const scan = fsScan(args, { c: 1, convmode: 1 });
  if (fsAsking(scan)) return [];
  if (scan.flags.has("n") || scan.flags.has("newfile")) {
    return fsTargets(scan.operands.filter((_file, at) => at % 2 === 1));
  }
  return fsTargets(scan.operands);
}

/** The files a file-operation tool in this segment writes, runner and all. */
function fileOperationWrites(words: string[]): string[] {
  const { words: command, extra } = fsCommand(words);
  const tool = Object.hasOwn(FS_TOOLS, command[0] ?? "") ? FS_TOOLS[command[0]!]! : undefined;
  return fsTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a file-operation tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...fileOperationWrites(words)]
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
