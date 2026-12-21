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

/** One archive tool's arguments read as the tool reads them. */
interface ArScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** Scan arguments past settings' values; `--out=gen/x`, `--out gen/x`, `-ogen/x`, `-out gen/x` and `--target:cs` read alike, and `--` ends the options. */
function arScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): ArScan {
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

/** A segment's command with a delegating runner taken off its front; a package script is not a archive tool. */
function arCommand(words: string[]): { words: string[]; extra: string[] } {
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
const arNamed = ({ options }: ArScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/** A file a archive tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
function arLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const arTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(arLocal).filter((target): target is string => target !== undefined))];

/** Whether a scan only asks for help or a version, or is a dry run; read from the scan, so a value spelling `--help` never suppresses a write. */
const arAsking = (scan: ArScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version. */
const arAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's base name. */
const arBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const arPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** Strip a known archive suffix, or the last suffix, from a decompressed file's name. */
function arStrip(file: string, suffixes: string[]): string {
  const suffix = suffixes.find((known) => file.toLowerCase().endsWith(known));
  if (suffix) return file.slice(0, -suffix.length);
  const at = file.lastIndexOf(".");
  return at > file.lastIndexOf("/") ? file.slice(0, at) : file;
}

/** Settings archive tools commonly take a value for, so the value is never read as a file written. */
const AR_VALUES = {
  exclude: 1, include: 1, password: 1, "exclude-from": 1, "files-from": 1, format: 1, owner: 1,
  group: 1, mode: 1, threads: 1, level: 1, dictionary: 1, "block-size": 1, "record-size": 1,
} as const;

/**
 * A compressor that rewrites each operand beside itself (`gzip gen/a` writes `gen/a.gz`, `gunzip gen/a.gz` writes
 * `gen/a`), or the one output a setting names; printing, listing and testing write nothing.
 */
function arCompressor(suffix: string, decompress = false, operandOutput = false) {
  return (args: string[]): string[] => {
    const scan = arScan(args, {
      ...AR_VALUES, S: 1, suffix: 1, o: 1, output: 1, "output-file": 1, q: 1, quality: 1, w: 1, window: 1,
      T: 1, B: 1, b: 1, p: 1, D: 1, "target-compressed-block-size": 1, "block-size": 1, memlimit: 1,
      "memlimit-compress": 1, "memlimit-decompress": 1, format: 1, "format-version": 1,
    });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    if (["c", "stdout", "to-stdout", "t", "test", "l", "list"].some((flag) => scan.flags.has(flag))) return [];
    const out = arNamed(scan, "o", "output", "output-file").at(-1);
    if (out !== undefined) return arTargets([out]);
    if (operandOutput && scan.operands.length === 2) return arTargets([scan.operands[1]]);
    const undo = decompress || scan.flags.has("d") || scan.flags.has("decompress") || scan.flags.has("uncompress");
    const named = arNamed(scan, "S", "suffix").at(-1);
    return arTargets(scan.operands.map((file) => undo
      ? arStrip(file, [named ?? suffix, ".tgz", ".taz", ".tbz2", ".tbz", ".txz", ".tzst"])
      : file + (named ?? suffix)));
  };
}

/** tar's mode and archive: creating, appending and updating write the `-f` file; extracting writes its members under `-C`. */
function arTar(args: string[]): string[] {
  const bundle = /^[a-zA-Z]+$/.test(args[0] ?? "") && /[cxtrudA]/.test(args[0]!) ? args[0]! : undefined;
  const scan = arScan(bundle ? [`-${bundle}`, ...args.slice(1)] : args, {
    ...AR_VALUES, f: 1, file: 1, C: 1, directory: 1, T: 1, transform: 1, s: 1, mtime: 1, b: 1,
    "blocking-factor": 1, "checkpoint-action": 1, "info-script": 1, "newer-mtime": 1, N: 1, "after-date": 1,
    "starting-file": 1, K: 1, label: 1, V: 1, "volume-label": 1, "index-file": 1, "listed-incremental": 1,
    g: 1, "use-compress-program": 1, I: 1, "exclude-tag": 1, "exclude-tag-under": 1, "exclude-tag-all": 1,
    "exclude-vcs-ignores": 0, "occurrence": 1, "sparse-version": 1, "xattrs-exclude": 1, "xattrs-include": 1,
    "acls": 0, "selinux": 0, "xattrs": 0, "pax-option": 1, "sort": 1, "clamp-mtime": 0, "hard-dereference": 0,
  });
  if (arAsking(scan)) return [];
  const mode = ["c", "create", "x", "extract", "get", "t", "list", "r", "append", "u", "update", "d", "diff",
    "compare", "A", "concatenate", "catenate", "delete"].find((name) => scan.flags.has(name));
  if (mode === undefined || ["t", "list", "d", "diff", "compare"].includes(mode)) return [];
  if (["x", "extract", "get"].includes(mode)) {
    if (scan.flags.has("O") || scan.flags.has("to-stdout")) return [];
    const dir = arNamed(scan, "C", "directory").at(-1);
    return arTargets(scan.operands.length ? scan.operands.map((member) => arPlace(dir, member)) : [dir ?? "."]);
  }
  return arTargets([arNamed(scan, "f", "file").at(-1)]);
}

/** zip's archive operand, or the `--out` file a repair writes; testing writes nothing. */
function arZip(args: string[]): string[] {
  const scan = arScan(args, {
    ...AR_VALUES, x: 1, i: 1, P: 1, n: 1, b: 1, s: 1, t: 1, tt: 1, out: 1, logfile: 1, O: 1, "temp-path": 1,
  });
  if (arAskingFirst(args) || arAsking(scan) || scan.flags.has("T")) return [];
  return arTargets([arNamed(scan, "out").at(-1) ?? scan.operands[0]]);
}

/** unzip's members under `-d`, or that directory; listing, testing and piping write nothing. */
function arUnzip(args: string[]): string[] {
  const scan = arScan(args, { ...AR_VALUES, d: 1, x: 1, P: 1 });
  if (arAskingFirst(args) || arAsking(scan)) return [];
  if (["l", "v", "t", "p", "c", "Z"].some((flag) => scan.flags.has(flag))) return [];
  const dir = arNamed(scan, "d").at(-1);
  const members = scan.operands.slice(1);
  if (!members.length) return arTargets([dir ?? "."]);
  const junk = scan.flags.has("j");
  return arTargets(members.map((member) => arPlace(dir, junk ? arBase(member) : member)));
}

/** A 7-Zip command: adding, updating, deleting and renaming write the archive; extracting writes members under `-o`. */
function arSevenZip(args: string[]): string[] {
  const scan = arScan(args.filter((arg) => !/^-(?:ao|ax|ai|an|am|ar|as|at|au|av|aw|sdel|sfx)/.test(arg)), {
    ...AR_VALUES, o: 1, p: 1, x: 1, i: 1, t: 1, v: 1, m: 1, w: 1, s: 1, b: 1,
  }, new Set(["p", "x", "i"]));
  if (arAskingFirst(args) || arAsking(scan)) return [];
  const [sub, archive, ...members] = scan.operands;
  if (sub === undefined || ["l", "t", "b", "h", "i"].includes(sub)) return [];
  if (["a", "u", "d", "rn"].includes(sub)) return arTargets([archive]);
  if (sub === "x" || sub === "e") {
    const dir = arNamed(scan, "o").at(-1);
    if (!members.length) return arTargets([dir ?? "."]);
    return arTargets(members.map((member) => arPlace(dir, sub === "e" ? arBase(member) : member)));
  }
  return [];
}

/** A RAR command: adding and updating write the archive; extracting writes members in the destination directory. */
function arRar(args: string[]): string[] {
  const scan = arScan(args, { ...AR_VALUES, p: 1, hp: 1, x: 1, v: 1, m: 1, ap: 1, id: 1, log: 1 });
  if (arAskingFirst(args) || arAsking(scan)) return [];
  const [sub, archive, ...rest] = scan.operands;
  if (sub === undefined || ["l", "v", "t", "p", "i", "c", "k", "r", "rc", "rr", "s"].includes(sub)) return [];
  if (["a", "u", "f", "d", "m", "rn"].includes(sub)) return arTargets([archive]);
  if (sub === "x" || sub === "e") {
    const dest = rest.at(-1)?.endsWith("/") ? rest.at(-1) : undefined;
    const members = dest === undefined ? rest : rest.slice(0, -1);
    if (!members.length) return arTargets([dest ?? "."]);
    return arTargets(members.map((member) => arPlace(dest, sub === "e" ? arBase(member) : member)));
  }
  return [];
}

/** ar's archive operand, or the members it extracts; listing and printing write nothing. */
function arAr(args: string[]): string[] {
  const bundle = /^[a-zA-Z]+$/.test(args[0] ?? "") ? args[0]! : undefined;
  const scan = arScan(bundle ? [`-${bundle}`, ...args.slice(1)] : args, { ...AR_VALUES, X: 1, plugin: 1, target: 1 });
  if (arAsking(scan)) return [];
  if (scan.flags.has("t") || scan.flags.has("p")) return [];
  if (scan.flags.has("x")) {
    const members = scan.operands.slice(1);
    return arTargets(members.length ? members : ["."]);
  }
  if (["r", "q", "d", "m", "s"].some((flag) => scan.flags.has(flag))) return arTargets([scan.operands[0]]);
  return [];
}

/** cpio's `-O` archive, its extracted patterns under `-D`, or a pass-through destination. */
function arCpio(args: string[]): string[] {
  const scan = arScan(args, {
    ...AR_VALUES, O: 1, F: 1, file: 1, H: 1, D: 1, directory: 1, R: 1, E: 1, "pattern-file": 1, "block-size": 1,
    "rename-batch-file": 1, "io-size": 1, "owner": 1,
  });
  if (arAskingFirst(args) || arAsking(scan) || scan.flags.has("t") || scan.flags.has("list")) return [];
  if (scan.flags.has("o") || scan.flags.has("create")) return arTargets([arNamed(scan, "O", "F", "file").at(-1)]);
  if (scan.flags.has("p") || scan.flags.has("pass-through")) return arTargets([scan.operands.at(-1)]);
  if (scan.flags.has("i") || scan.flags.has("extract")) {
    if (scan.flags.has("to-stdout")) return [];
    const dir = arNamed(scan, "D", "directory").at(-1);
    return arTargets(scan.operands.length ? scan.operands.map((member) => arPlace(dir, member)) : [dir ?? "."]);
  }
  return [];
}

/** pax's `-f` archive when writing, its extracted patterns when reading, or a copy destination. */
function arPax(args: string[]): string[] {
  const scan = arScan(args, { ...AR_VALUES, f: 1, s: 1, o: 1, b: 1, t: 1, "block-size": 1 });
  if (arAskingFirst(args) || arAsking(scan)) return [];
  const writing = scan.flags.has("w"), reading = scan.flags.has("r");
  if (writing && reading) return arTargets([scan.operands.at(-1)]);
  if (writing) return arTargets([arNamed(scan, "f").at(-1)]);
  if (reading) return arTargets(scan.operands.length ? scan.operands : ["."]);
  return [];
}

/** jar's bundle letters, each value letter taking the next word in turn; listing writes nothing. */
function arJar(args: string[]): string[] {
  if ((args[0] ?? "").startsWith("--")) {
    const scan = arScan(args, { ...AR_VALUES, f: 1, file: 1, e: 1, "main-class": 1, m: 1, manifest: 1, C: 1 });
    if (arAsking(scan) || scan.flags.has("t") || scan.flags.has("list")) return [];
    if (scan.flags.has("c") || scan.flags.has("create") || scan.flags.has("u") || scan.flags.has("update")) {
      return arTargets([arNamed(scan, "f", "file").at(-1)]);
    }
    if (scan.flags.has("x") || scan.flags.has("extract")) return arTargets(scan.operands.length ? scan.operands : ["."]);
    return [];
  }
  const bundle = (args[0] ?? "").replace(/^-/, "");
  if (!/^[ctxu][a-zA-Z0-9]*$/.test(bundle)) return [];
  const rest = args.slice(1);
  let archive: string | undefined;
  for (const letter of bundle) {
    if (letter === "f") archive = rest.shift();
    else if (letter === "e" || letter === "m" || letter === "C") rest.shift();
  }
  if (bundle.includes("t")) return [];
  if (bundle.includes("c") || bundle.includes("u")) return arTargets([archive]);
  if (bundle.includes("x")) return arTargets(rest.length ? rest : ["."]);
  return [];
}

/** An extractor that writes its members in a named directory, or here; listing, testing and piping write nothing. */
function arExtractor(dirNames: string[], silent: string[], takes: Record<string, number> = {}, sub?: string[]) {
  return (args: string[]): string[] => {
    const scan = arScan(args, { ...AR_VALUES, ...takes });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    if (silent.some((flag) => scan.flags.has(flag))) return [];
    const operands = sub && sub.includes(scan.operands[0] ?? "") ? scan.operands.slice(1)
      : sub && scan.operands[0] !== undefined && /^[a-z]+$/.test(scan.operands[0]) && scan.operands.length > 1
        && ["l", "t", "v", "list", "test"].includes(scan.operands[0]) ? [] : scan.operands;
    if (operands.length === 0) return [];
    const dir = arNamed(scan, ...dirNames).at(-1);
    const members = operands.slice(1);
    return arTargets(members.length ? members.map((member) => arPlace(dir, member)) : [dir ?? "."]);
  };
}

/** A bundle-letter archiver (lha, zoo, arj): adding writes the archive, extracting writes here, listing nothing. */
function arBundle(args: string[]): string[] {
  const scan = arScan(args, { ...AR_VALUES, x: 1, p: 1 });
  if (arAskingFirst(args) || arAsking(scan)) return [];
  const [sub, archive, ...members] = scan.operands;
  if (sub === undefined || /^[ltvp]/.test(sub)) return [];
  if (/^[aufdm]/.test(sub)) return arTargets([archive]);
  if (/^[xe]/.test(sub)) return arTargets(members.length ? members : ["."]);
  return [];
}

/** How one archive or compression tool names the file it writes. */
const AR_TOOLS: Record<string, (args: string[]) => string[]> = {
  tar: arTar, gtar: arTar, bsdtar: arTar,
  zip: arZip, unzip: arUnzip,
  "7z": arSevenZip, "7za": arSevenZip, "7zr": arSevenZip, "7zz": arSevenZip,
  rar: arRar, unrar: arRar,
  ar: arAr,
  ranlib: (args) => {
    const scan = arScan(args, { ...AR_VALUES, X: 1, plugin: 1, target: 1, D: 0, U: 0 });
    return arAskingFirst(args) || arAsking(scan) ? [] : arTargets(scan.operands);
  },
  cpio: arCpio, pax: arPax, jar: arJar,
  gzip: arCompressor(".gz"), gunzip: arCompressor(".gz", true), pigz: arCompressor(".gz"),
  unpigz: arCompressor(".gz", true), bgzip: arCompressor(".gz"), igzip: arCompressor(".gz"),
  zopfli: arCompressor(".gz"),
  bzip2: arCompressor(".bz2"), bunzip2: arCompressor(".bz2", true), pbzip2: arCompressor(".bz2"),
  lbzip2: arCompressor(".bz2"),
  xz: arCompressor(".xz"), unxz: arCompressor(".xz", true), pxz: arCompressor(".xz"),
  lzma: arCompressor(".lzma"), unlzma: arCompressor(".lzma", true),
  zstd: arCompressor(".zst"), unzstd: arCompressor(".zst", true),
  lz4: arCompressor(".lz4", false, true), unlz4: arCompressor(".lz4", true, true),
  brotli: arCompressor(".br"), lzip: arCompressor(".lz"), plzip: arCompressor(".lz"),
  lunzip: arCompressor(".lz", true), lzop: arCompressor(".lzo"),
  compress: arCompressor(".Z"), uncompress: arCompressor(".Z", true),
  lrzip: arCompressor(".lrz"), rzip: arCompressor(".rz"), snzip: arCompressor(".sz"),
  pixz: arCompressor(".xz", false, true),
  mksquashfs: (args) => {
    const scan = arScan(args, {
      ...AR_VALUES, b: 1, comp: 1, p: 1, pf: 1, ef: 1, "exclude-file": 1, processors: 1, "block-size": 1,
      "fragment-size": 1, "root-mode": 1, "root-uid": 1, "root-gid": 1, "mkfs-time": 1, "all-time": 1,
    });
    if (arAskingFirst(args) || arAsking(scan) || scan.operands.length < 2) return [];
    return arTargets([scan.operands.at(-1)]);
  },
  unsquashfs: (args) => {
    const scan = arScan(args, { ...AR_VALUES, d: 1, dest: 1, p: 1, processors: 1, e: 1, "extract-file": 1, o: 1, offset: 1 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    if (["l", "ll", "lln", "s", "stat", "list"].some((flag) => scan.flags.has(flag))) return [];
    const dir = arNamed(scan, "d", "dest").at(-1) ?? "squashfs-root";
    const members = scan.operands.slice(1);
    return arTargets(members.length ? members.map((member) => arPlace(dir, member)) : [dir]);
  },
  genisoimage: (args) => arIso(args), mkisofs: (args) => arIso(args), xorrisofs: (args) => arIso(args),
  xorriso: (args) => {
    const scan = arScan(args, {
      ...AR_VALUES, o: 1, outdev: 1, map: 2, add: -1, "volid": 1, V: 1, "boot_image": 2, "eltorito-boot": 1,
      "isohybrid-mbr": 1, "grub2-mbr": 1, "partition_offset": 1, "read_fs": 1, "indev": 1, "dev": 1,
    });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    return arTargets([arNamed(scan, "o", "outdev").at(-1)]);
  },
  cabextract: arExtractor(["d", "directory"], ["l", "list", "t", "test", "p", "pipe"], { d: 1, directory: 1, F: 1, filter: 1, e: 1, encoding: 1 }),
  innoextract: arExtractor(["d", "output-dir"], ["l", "list", "t", "test"], {
    d: 1, "output-dir": 1, I: 1, include: 1, X: 1, exclude: 1, "password-file": 1, "codepage": 1,
  }),
  unshield: arExtractor(["d"], [], { d: 1, g: 1, group: 1 }, ["x", "e"]),
  xar: (args) => {
    const scan = arScan(args, { ...AR_VALUES, f: 1, file: 1, C: 1, "exclude": 1, "toc-cksum": 1, "compression": 1 });
    if (arAskingFirst(args) || arAsking(scan) || scan.flags.has("t") || scan.flags.has("list")) return [];
    if (scan.flags.has("c") || scan.flags.has("create")) return arTargets([arNamed(scan, "f", "file").at(-1)]);
    if (scan.flags.has("x") || scan.flags.has("extract")) {
      const dir = arNamed(scan, "C").at(-1);
      return arTargets(scan.operands.length ? scan.operands.map((member) => arPlace(dir, member)) : [dir ?? "."]);
    }
    return [];
  },
  makeself: (args) => {
    const scan = arScan(args, { ...AR_VALUES, header: 1, "tar-extra": 1, "packaging-date": 1, "license": 1, "help-header": 1 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    return arTargets([scan.operands[1]]);
  },
  lha: arBundle, lzh: arBundle, zoo: arBundle, arj: arBundle,
  zpaq: (args) => {
    const scan = arScan(args, { ...AR_VALUES, to: 1, method: 1, threads: 1, fragment: 1, key: 1, "until": 1 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    const [sub, archive, ...members] = scan.operands;
    if (sub === "a") return arTargets([archive]);
    if (sub === "x") {
      const dir = arNamed(scan, "to").at(-1);
      return arTargets(members.length ? members.map((member) => arPlace(dir, member)) : [dir ?? "."]);
    }
    return [];
  },
  dar: (args) => {
    const scan = arScan(args, {
      ...AR_VALUES, c: 1, create: 1, x: 1, extract: 1, R: 1, root: 1, B: 1, batch: 1, X: 1, I: 1, s: 1,
      "slice": 1, z: 1, "compression": 1, K: 1, J: 1, "crypto": 1, "min-digits": 1, "ref": 1, A: 1,
    });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    const created = arNamed(scan, "c", "create").at(-1);
    if (created !== undefined) return arTargets([`${created}.1.dar`]);
    if (arNamed(scan, "x", "extract").length || scan.flags.has("x")) {
      return arTargets([arNamed(scan, "R", "root").at(-1) ?? "."]);
    }
    return [];
  },
  "dpkg-deb": (args) => {
    const scan = arScan(args, { ...AR_VALUES, Z: 1, z: 1, S: 1, "root-owner-group": 0 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    if (["c", "contents", "I", "info", "f", "field", "fsys-tarfile", "ctrl-tarfile"].some((flag) => scan.flags.has(flag))) return [];
    if (scan.flags.has("b") || scan.flags.has("build")) {
      return arTargets([scan.operands[1] ?? (scan.operands[0] === undefined ? undefined : `${scan.operands[0]}.deb`)]);
    }
    if (scan.flags.has("x") || scan.flags.has("extract") || scan.flags.has("X") || scan.flags.has("vextract")) {
      return arTargets([scan.operands[1] ?? "."]);
    }
    if (scan.flags.has("e") || scan.flags.has("control")) return arTargets([scan.operands[1] ?? "DEBIAN"]);
    return [];
  },
  zipcloak: (args) => {
    const scan = arScan(args, { ...AR_VALUES, b: 1, O: 1, P: 1 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    return arTargets([arNamed(scan, "O").at(-1) ?? scan.operands[0]]);
  },
  zipnote: (args) => {
    const scan = arScan(args, { ...AR_VALUES, b: 1 });
    if (arAskingFirst(args) || arAsking(scan) || !scan.flags.has("w")) return [];
    return arTargets([scan.operands[0]]);
  },
  advzip: (args) => {
    const scan = arScan(args, { ...AR_VALUES, p: 1, i: 1 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    if (["l", "list", "t", "test"].some((flag) => scan.flags.has(flag))) return [];
    if (["z", "recompress", "a", "add", "x", "extract", "d", "delete"].some((flag) => scan.flags.has(flag))) {
      return arTargets(scan.operands);
    }
    return [];
  },
  wimcapture: (args) => {
    const scan = arScan(args, { ...AR_VALUES, config: 1, "image-property": 1, "boot": 0, "check": 0 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    return arTargets([scan.operands[1]]);
  },
  wimapply: (args) => {
    const scan = arScan(args, { ...AR_VALUES, "image-property": 1, "check": 0 });
    if (arAskingFirst(args) || arAsking(scan)) return [];
    return arTargets([scan.operands[2] ?? scan.operands[1]]);
  },
};

/** An ISO image tool's `-o` file; its volume, boot and path settings name inputs, not the image. */
function arIso(args: string[]): string[] {
  const scan = arScan(args, {
    ...AR_VALUES, o: 1, output: 1, V: 1, volid: 1, A: 1, appid: 1, p: 1, publisher: 1, preparer: 1, b: 1,
    "eltorito-boot": 1, c: 1, "eltorito-catalog": 1, e: 1, "efi-boot": 1, "exclude-list": 1, "path-list": 1,
    "boot-load-size": 1, "boot-info-table": 0, "isohybrid-mbr": 1, "grub2-mbr": 1, "mbr-force-bootable": 0,
    "partition_offset": 1, "sysid": 1, "abstract": 1, "biblio": 1, "copyright": 1, "input-charset": 1,
    "output-charset": 1, "sort": 1, "hide": 1, "hide-joliet": 1, "hide-list": 1, "graft-points": 0,
  });
  if (arAskingFirst(args) || arAsking(scan)) return [];
  return arTargets([arNamed(scan, "o", "output").at(-1)]);
}

function archiveWrites(words: string[]): string[] {
  const { words: command, extra } = arCommand(words);
  const tool = Object.hasOwn(AR_TOOLS, command[0] ?? "") ? AR_TOOLS[command[0]!]! : undefined;
  return arTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an archive or compression tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...archiveWrites(words)]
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
