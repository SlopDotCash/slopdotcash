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

/** One mathematics tool's arguments read as the tool reads them. */
interface MaScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** Scan arguments past settings' values; `--out=gen/x`, `--out gen/x`, `-ogen/x`, `-out gen/x` and `--target:cs` read alike, and `--` ends the options. */
function maScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): MaScan {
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

/** A segment's command with a delegating runner taken off its front; a package script is not a mathematics tool. */
function maCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (verb === "xvfb-run") {
      at++;
      const values = new Set(["-n", "--server-num", "-s", "--server-args", "-e", "--error-file", "-f", "--auth-file", "-w", "--wait"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        const eq = word.indexOf("=");
        const name = eq === -1 ? word : word.slice(0, eq);
        if (/^(?:-e|--error-file)$/.test(name)) extra.push(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1));
        if (eq === -1 && values.has(name)) at++;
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
  if (/^python[0-9.]*$/.test(rest[0] ?? "") && rest[1] === "-m" && rest[2] !== undefined) {
    return { words: rest, extra };
  }
  if (rest[0] === "flatpak" && rest[1] === "run") {
    let at2 = 2;
    for (; rest[at2]?.startsWith("-"); at2++) if (/^(?:--env|--filesystem|--device|--socket|--share|--talk-name|--own-name|--system-talk-name|--system-own-name|--persist|--branch|--arch|--command)$/.test(rest[at2]!.split("=")[0]!) && !rest[at2]!.includes("=")) at2++;
    const app = (rest[at2] ?? "").split(".").at(-1)?.toLowerCase() ?? "";
    return { words: [app, ...rest.slice(at2 + 1)], extra };
  }
  if (rest[0] === "snap" && rest[1] === "run") return { words: [path.basename(rest[2] ?? ""), ...rest.slice(3)], extra };
  if (/^(?:busybox|toybox)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const maNamed = ({ options }: MaScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/** A file a mathematics tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
function maLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const maTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(maLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it. */
function maSubcommand(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += (Object.hasOwn(takes, body) ? takes[body]! : 0);
      continue;
    }
    const body = word.slice(1), eq = body.indexOf("=");
    const name = eq === -1 ? body : body.slice(0, eq);
    if (body.length > 1 && Object.hasOwn(takes, name)) {
      if (eq === -1) at += takes[name]!;
      continue;
    }
    const first = [...body].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === body.length - 1) at += takes[body[first]!]!;
  }
  return ["", []];
}

/** Whether a scan only asks for help or a version, or is a dry run; read from the scan, so a value spelling `--help` never suppresses a write. */
const maAsking = (scan: MaScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version. */
const maAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/clip.mp4` is `gen/clip`. */
const maStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name. */
const maBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const maPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A mathematics tool that names no file this guard can count: it only prints, proves, or writes under the home directory. */
const MA_SILENT = (): string[] => [];

/** The file a mathematics tool writes when an option names it, past its other settings' values. */
const maOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[];
  defaultFile?: string | ((operands: string[]) => string | undefined);
  needsOperand?: boolean; extraNames?: string[];
} = {}) => (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, takes, new Set(options.optional ?? []));
  if (maAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = maNamed(scan, ...(options.extraNames ?? []));
  const rawNamed = maNamed(scan, ...outNames);
  if (rawNamed.length) return maTargets([...rawNamed, ...extra]);
  if (options.needsOperand && !scan.operands.length) return maTargets(extra);
  const fallback = typeof options.defaultFile === "function"
    ? options.defaultFile(scan.operands) : options.defaultFile;
  return maTargets([fallback, ...extra]);
};

/** The destination operand a tool writes at a fixed place among its inputs. */
const maOperand = (index: number, takes: Record<string, number> = {}, options: { silentFlags?: string[] } = {}) =>
  (args: string[]): string[] => {
    if (maAskingFirst(args)) return [];
    const scan = maScan(args, takes);
    if (maAsking(scan)) return [];
    if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
    return maTargets([index < 0 ? scan.operands.at(index) : scan.operands[index]]);
  };

/** A subcommand tool: only the subcommands in the table write a file this guard can name. */
const maSub = (subs: Record<string, (args: string[]) => string[]>, globalTakes: Record<string, number> = {}) =>
  (args: string[]): string[] => {
    if (maAskingFirst(args)) return [];
    const [sub, rest] = maSubcommand(args, globalTakes);
    const [next, afterNext] = maSubcommand(rest);
    const two = `${sub} ${next}`;
    if (Object.hasOwn(subs, two)) return subs[two]!(afterNext);
    return Object.hasOwn(subs, sub) ? subs[sub]!(rest) : [];
  };

/** coqc and rocq compile: each `.v` operand becomes a `.vo` beside it, a `.vos` or `.vok` under those flags, and `-o` names it. */
const maCoqc = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    o: 1, Q: 2, R: 2, I: 1, l: 1, load: 1, "load-vernac-source": 1, "dump-glob": 1,
    "native-compiler": 1, "w": 1, "set": 1, vos: 0, vok: 0, noglob: 0, batch: 0,
    verbose: 0, quiet: 0, "noinit": 0, "emacs": 0, "impredicative-set": 0,
  });
  if (maAsking(scan)) return [];
  const named = maNamed(scan, "o");
  const glob = scan.flags.has("noglob") ? [] : maNamed(scan, "dump-glob");
  if (named.length) return maTargets([...named, ...glob]);
  const ext = scan.flags.has("vos") ? "vos" : scan.flags.has("vok") ? "vok" : "vo";
  return maTargets([...scan.operands.map((input) => `${maStem(input)}.${ext}`), ...glob]);
};

/** agda: `--compile` writes an executable named for the module, and `--html`/`--latex` a page under their directory; a plain check prints. */
const maAgda = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    "compile-dir": 1, "html-dir": 1, "latex-dir": 1, i: 1, "include-path": 1,
    "library": 1, l: 1, "library-file": 1, "dependency-graph": 1, "local-interfaces": 0,
    compile: 0, c: 0, html: 0, latex: 0, "only-scope-checking": 0, "no-main": 0,
    "ghc-flag": 1, "ghc-dont-call-ghc": 0, "js": 0, "cubical": 0, "safe": 0,
  });
  if (maAsking(scan)) return [];
  const input = scan.operands[0];
  if (input === undefined) return [];
  const graph = maNamed(scan, "dependency-graph");
  if (scan.flags.has("compile") || scan.flags.has("c")) {
    const dir = maNamed(scan, "compile-dir")[0];
    return maTargets([dir ? maPlace(dir, maStem(maBase(input))) : maStem(maBase(input)), ...graph]);
  }
  if (scan.flags.has("html")) {
    const dir = maNamed(scan, "html-dir")[0] ?? "html";
    return maTargets([maPlace(dir, `${maStem(maBase(input))}.html`), ...graph]);
  }
  if (scan.flags.has("latex")) {
    const dir = maNamed(scan, "latex-dir")[0] ?? "latex";
    return maTargets([maPlace(dir, `${maStem(maBase(input))}.tex`), ...graph]);
  }
  return maTargets(graph);
};

/** dafny: `build` writes an executable named for the first file unless `--output` names it, and `translate` only what `--output` names. */
const maDafny = maSub({
  build: maOption({ output: 1, target: 1, "no-verify": 0, verify: 0, "spill-translation": 0,
    "resource": 1, "library": 1, "unicode-char": 1, "function-syntax": 1 },
    ["output"], { defaultFile: (operands) => operands[0] ? maStem(operands[0]) : undefined }),
  translate: maOption({ output: 1, target: 1, "no-verify": 0, "spill-translation": 0,
    "resource": 1, "library": 1 }, ["output"]),
  test: maOption({ output: 1, target: 1, "spill-translation": 0 }, ["output"]),
});

/** isabelle: `mkroot` creates the named session directory; building and checking write only under the home directory. */
const maIsabelle = maSub({
  mkroot: maOperand(0, { A: 1, a: 1, b: 1, d: 1, n: 1, p: 1, s: 1, t: 1, v: 0, f: 0 }),
});

/** lake: `new`/`init` create the named package, `build` its `.lake/build`, and `update` rewrites the manifest. */
const maLake = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const [sub, rest] = maSubcommand(args, { d: 1, dir: 1, f: 1, file: 1, K: 1, "log-level": 1 });
  if (sub === "new" || sub === "init") {
    const scan = maScan(rest, { "lean-toolchain": 1 });
    return maAsking(scan) ? [] : maTargets([scan.operands[0]]);
  }
  if (sub === "build") return [".lake/build"];
  if (sub === "update") return ["lake-manifest.json"];
  return [];
};

/** spin: `-a` generates the verifier source `pan.c` here, and `-o` is an optimization level, not a file. */
const maSpin = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    a: 0, p: 0, l: 0, g: 0, r: 0, s: 0, t: 0, x: 0, v: 0, n: 1, N: 1, u: 1,
    o: 1, m: 1, D: 1, I: 1, f: 1, F: 1, c: 0, d: 0, i: 0, j: 1, k: 1, w: 1,
  });
  if (maAsking(scan) || !scan.flags.has("a") || !scan.operands.length) return [];
  return ["pan.c"];
};

/** boogie: a `/print:` or `/printCFG:` setting names the file it writes; the program itself only prints. */
const maBoogie = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const named = args.flatMap((word) => {
    const match = /^\/(?:print|printCFG|printInstrumented|printUnstructured):(.+)$/.exec(word);
    return match ? [match[1]] : [];
  });
  return maTargets(named);
};

/** fstar: `--codegen` or `--extract` writes under `--odir`, and `--cache_checked_modules` a `.checked` beside each input. */
const maFstar = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    odir: 1, codegen: 1, extract: 1, include: 1, "cache_checked_modules": 0,
    "cache-dir": 1, "checked_hint_dir": 1, hint_dir: 1, "use_hints": 0,
    "record_hints": 0, "query_stats": 0, lax: 0, "MLish": 0, dep: 1,
    "print_in_place": 0, "print_full_names": 0, "output": 1,
  });
  if (maAsking(scan)) return [];
  const named = maNamed(scan, "output");
  if (named.length) return maTargets(named);
  if (scan.options.has("codegen") || scan.options.has("extract")) {
    return maTargets([maNamed(scan, "odir")[0] ?? "."]);
  }
  if (scan.flags.has("cache_checked_modules")) {
    return maTargets(scan.operands.map((input) => `${input}.checked`));
  }
  return [];
};

/** sage: a `.sage` script is preparsed to a `.sage.py` beside it before it runs. */
const maSage = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    preparse: 0, python: 0, sh: 0, c: 1, notebook: 0, pip: 0, upgrade: 0,
    "optional": 0, "list-packages": 0, "run": 0, "load": 1, "attach": 1,
  });
  if (maAsking(scan) || scan.options.has("c") || scan.flags.has("notebook")
    || scan.flags.has("pip") || scan.flags.has("upgrade")) return [];
  return maTargets(scan.operands.filter((input) => input.endsWith(".sage"))
    .map((input) => `${input}.py`));
};

/** mkoctfile: `-o` names the module, else a `.oct` named for the first source, a `.o` under `-c`, a `.mex` under `--mex`; `-p` only prints. */
const maMkoctfile = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    o: 1, output: 1, I: 1, D: 1, L: 1, l: 1, p: 1, print: 1, c: 0, compile: 0,
    mex: 0, s: 0, strip: 0, g: 0, n: 0, "dry-run": 0, "just-print": 0,
    "link-stand-alone": 0, "depend": 0,
  });
  if (maAsking(scan) || scan.options.has("p") || scan.options.has("print")
    || scan.flags.has("n") || scan.flags.has("dry-run") || scan.flags.has("just-print")) return [];
  const named = maNamed(scan, "o", "output");
  if (named.length) return maTargets(named);
  const input = scan.operands[0];
  if (input === undefined) return [];
  const ext = scan.flags.has("c") || scan.flags.has("compile") ? "o"
    : scan.flags.has("mex") ? "mex" : "oct";
  return maTargets([`${maStem(maBase(input))}.${ext}`]);
};

/** gnuplot: only a `set output` in an `-e` command names a file this guard can count; a script's output is its own business. */
const maGnuplot = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, { e: 1, c: 1, d: 0, p: 0, persist: 0, "raise-window": 0 });
  if (maAsking(scan)) return [];
  return maTargets(maNamed(scan, "e").flatMap((command) => {
    const match = /\bset\s+output\s+(?:'([^']+)'|"([^"]+)")/.exec(command);
    return match ? [match[1] ?? match[2]] : [];
  }));
};

/** R: `CMD BATCH` writes its transcript, `Sweave`/`Stangle`/`Rd2pdf` a derived file here, `check` its `.Rcheck`, and `--save` the workspace. */
const maR = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  if (args[0] === "CMD") {
    const [sub, rest] = [args[1] ?? "", args.slice(2)];
    const scan = maScan(rest, { output: 1, o: 1, l: 1, "output-dir": 1, "no-manual": 0,
      "no-vignettes": 0, "no-build-vignettes": 0, "ignore-errors": 0, "no-multiarch": 0,
      "library": 1, "no-test-load": 0, "no-clean": 0, "compact-vignettes": 1 });
    if (maAsking(scan)) return [];
    const input = scan.operands[0];
    if (sub === "BATCH") {
      return maTargets([scan.operands[1]
        ?? (input ? `${maStem(maBase(input))}.Rout` : undefined)]);
    }
    if (sub === "Sweave" || sub === "Stangle" || sub === "Rd2pdf") {
      const named = maNamed(scan, "output", "o");
      if (named.length) return maTargets(named);
      const ext = sub === "Sweave" ? "tex" : sub === "Stangle" ? "R" : "pdf";
      return maTargets([input ? `${maStem(maBase(input))}.${ext}` : undefined]);
    }
    if (sub === "check") {
      const dir = maNamed(scan, "output-dir")[0];
      const name = input ? `${maStem(maBase(input))}.Rcheck` : undefined;
      return maTargets([dir && name ? maPlace(dir, name) : name]);
    }
    return [];
  }
  const scan = maScan(args, { f: 1, file: 1, e: 1, "encoding": 1, save: 0, "no-save": 0,
    restore: 0, "no-restore": 0, quiet: 0, q: 0, slave: 0, vanilla: 0, "no-environ": 0 });
  if (maAsking(scan)) return [];
  return scan.flags.has("save") ? [".RData"] : [];
};

/** stata: `-b do` or `-b run` saves its log here named for the do-file; `-e` and a plain run print. */
const maStata = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const at = args.findIndex((word) => word === "-b" || word === "--batch");
  if (at === -1 || !/^(?:do|run)$/.test(args[at + 1] ?? "")) return [];
  const input = args[at + 2];
  return maTargets([input ? `${maStem(maBase(input))}.log` : undefined]);
};

/** sas: a program writes its log and listing here named for it, unless `-log`/`-print` name them. */
const maSas = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    sysin: 1, log: 1, print: 1, config: 1, autoexec: 1, work: 1, sasuser: 1,
    nodms: 0, batch: 0, noterminal: 0, linesize: 1, pagesize: 1, formchar: 1,
  });
  if (maAsking(scan)) return [];
  const input = maNamed(scan, "sysin")[0] ?? scan.operands[0];
  if (input === undefined) return [];
  const stem = maStem(maBase(input));
  return maTargets([maNamed(scan, "log")[0] ?? `${stem}.log`,
    maNamed(scan, "print")[0] ?? `${stem}.lst`]);
};

/** gurobi_cl: `ResultFile=` and `LogFile=` settings name the files it writes; the model operand is read. */
const maGurobi = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  return maTargets(args.flatMap((word) => {
    const match = /^(?:ResultFile|LogFile)=(.+)$/.exec(word);
    return match ? [match[1]] : [];
  }));
};

/** cplex: a `write` command inside `-c` names the solution file; an interactive session prints. */
const maCplex = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, { c: -1, i: 1, f: 1 });
  if (maAsking(scan)) return [];
  return maTargets(maNamed(scan, "c").flatMap((command) => {
    const match = /^\s*write\s+(\S+)/.exec(command);
    return match ? [match[1]] : [];
  }));
};

/** tlc: `-dump dot file` writes the state graph; checking a spec otherwise prints. */
const maTlc = (args: string[]): string[] => {
  if (maAskingFirst(args)) return [];
  const scan = maScan(args, {
    dump: 2, config: 1, workers: 1, depth: 1, coverage: 1, seed: 1, fp: 1,
    "generate-spec-te": 0, deadlock: 0, "noGenerateSpec": 0, cleanup: 0,
  });
  if (maAsking(scan)) return [];
  return maTargets(maNamed(scan, "dump").filter((_, at) => at % 2 === 1));
};


/** A graph generator: counts and ranges come first, and a trailing non-numeric operand is the output file. */
const maGenerator = (counts: number, takes: Record<string, number> = {}) =>
  (args: string[]): string[] => {
    if (maAskingFirst(args)) return [];
    const scan = maScan(args, takes);
    if (maAsking(scan) || scan.flags.has("u")) return [];
    const last = scan.operands.at(-1);
    if (last === undefined || scan.operands.length <= counts
      || /^[\d][\d:./,-]*$/.test(last)) return [];
    return maTargets([last]);
  };

/** The mathematics, computer-algebra, theorem-proving and solver tools and the file each writes, read with `Object.hasOwn` so `constructor` is no tool. */
const MA_TOOLS: Record<string, (args: string[]) => string[]> = {
  coqc: maCoqc,
  rocq: maSub({ compile: maCoqc }),
  coqtop: MA_SILENT,
  coqchk: MA_SILENT,
  coqnative: MA_SILENT,
  coq_makefile: maOption({ f: 1, o: 1, "arg-file": 1 }, ["o"]),
  coqdep: maOption({ f: 1, o: 1, R: 2, Q: 2, I: 1, "boot": 0, "dyndep": 1 }, ["o"]),
  coqdoc: maOption({ o: 1, d: 1, "output-directory": 1, "lib-name": 1, "lib-subtitles": 1,
    "toc-depth": 1, "latex": 0, "html": 0, "gallina": 0, "no-index": 0, "utf8": 0 }, ["o", "d", "output-directory"]),
  lean: maOption({ o: 1, root: 1, "deps": 0, "json": 0, "quiet": 0, "stats": 0,
    "profile": 0, "threads": 1, "memory": 1, "timeout": 1, "max-memory": 1 }, ["o"]),
  lake: maLake,
  elan: MA_SILENT,
  agda: maAgda,
  idris: maOption({ o: 1, output: 1, p: 1, package: 1, i: 1, "codegen": 1,
    "build": 1, "install": 1, "check": 1, "typecheck": 1, "port": 1, "host": 1 }, ["o", "output"]),
  idris2: maOption({ o: 1, output: 1, p: 1, package: 1, "source-dir": 1, "build-dir": 1,
    "codegen": 1, "build": 1, "install": 1, "check": 0, "typecheck": 0, "exec": 1,
    "directive": 1, "profile": 0, "timing": 0, "dumpcases": 1, "dump-ttimp": 1 }, ["o", "output", "dumpcases", "dump-ttimp"]),
  isabelle: maIsabelle,
  dafny: maDafny,
  why3: maSub({
    extract: maOption({ o: 1, output: 1, D: 1, driver: 1, L: 1, library: 1, "modular": 0 }, ["o", "output"]),
    prove: MA_SILENT,
    replay: MA_SILENT,
  }),
  "frama-c": maOption({ save: 1, load: 1, "machdep": 1, "kernel-warn-key": 1,
    "print": 0, "no-autoload-plugins": 0 }, ["save"]),
  cbmc: maOption({ dimacs: 1, "unwind": 1, "depth": 1, "function": 1, "trace": 0,
    "json-ui": 0, "xml-ui": 0, "smt2": 0, "sat-solver": 1, "z3": 0, "cover": 1 }, ["dimacs"]),
  "goto-cc": maOption({ o: 1, I: 1, D: 1, L: 1, l: 1, c: 0, g: 0, "m32": 0, "m64": 0 }, ["o"]),
  "goto-instrument": maOperand(1, { "unwind": 1, "function": 1, "cover": 1 }),
  "goto-analyzer": MA_SILENT,
  spin: maSpin,
  nuXmv: MA_SILENT,
  tlc: maTlc,
  tlapm: MA_SILENT,
  boogie: maBoogie,
  fstar: maFstar,
  "fstar.exe": maFstar,
  jasminc: maOption({ o: 1, "lea": 0, "check-safety": 0, "print": 1, "debug": 0 }, ["o"]),
  "tamarin-prover": maOption({ output: 1, prove: 1, "bound": 1, "heuristic": 1,
    "partial-evaluation": 1, interactive: 0, "port": 1, "interface": 1 }, ["output"]),
  proverif: maOption({ graph: 1, in: 1, "test": 0, "color": 0 }, ["graph"]),
  cryptoverif: MA_SILENT,
  easycrypt: MA_SILENT,
  acl2: MA_SILENT,
  pvs: MA_SILENT,
  maude: MA_SILENT,
  polyml: MA_SILENT,
  holmake: MA_SILENT,
  kompile: maOption({ o: 1, "output-definition": 1, "backend": 1, "syntax-module": 1,
    "main-module": 1, "md-selector": 1, "gen-glr-bison-parser": 0 }, ["o", "output-definition"]),
  krun: MA_SILENT,
  verus: (args: string[]): string[] => {
    if (maAskingFirst(args)) return [];
    const scan = maScan(args, { output: 1, "output-dir": 1, compile: 0,
      "crate-type": 1, "log-dir": 1, "verify-root": 0, "single-threaded": 0 });
    if (maAsking(scan)) return [];
    const named = maNamed(scan, "output", "output-dir");
    if (named.length) return maTargets(named);
    return scan.flags.has("compile") && scan.operands[0]
      ? maTargets([maStem(maBase(scan.operands[0]))]) : [];
  },
  kani: MA_SILENT,
  creusot: MA_SILENT,
  prusti: MA_SILENT,
  patsopt: maOption({ o: 1, d: 1, s: 1, "output-w": 1, "static": 0, "dynamic": 0 }, ["o"]),
  patscc: maOption({ o: 1, I: 1, D: 1, L: 1, l: 1, c: 0, g: 0 }, ["o"]),
  maxima: MA_SILENT,
  wxmaxima: MA_SILENT,
  sage: maSage,
  sagemath: maSage,
  gap: MA_SILENT,
  gap4: MA_SILENT,
  gp: MA_SILENT,
  singular: MA_SILENT,
  Singular: MA_SILENT,
  magma: MA_SILENT,
  maple: MA_SILENT,
  cmaple: MA_SILENT,
  wolframscript: MA_SILENT,
  mathics: MA_SILENT,
  fricas: MA_SILENT,
  axiom: MA_SILENT,
  reduce: MA_SILENT,
  macaulay2: MA_SILENT,
  M2: MA_SILENT,
  polymake: MA_SILENT,
  octave: MA_SILENT,
  "octave-cli": MA_SILENT,
  mkoctfile: maMkoctfile,
  scilab: MA_SILENT,
  "scilab-cli": MA_SILENT,
  freemat: MA_SILENT,
  genius: MA_SILENT,
  calc: MA_SILENT,
  qalc: MA_SILENT,
  units: MA_SILENT,
  bc: MA_SILENT,
  dc: MA_SILENT,
  gnuplot: maGnuplot,
  geogebra: MA_SILENT,
  R: maR,
  rstudio: MA_SILENT,
  stata: maStata,
  "stata-mp": maStata,
  "stata-se": maStata,
  "stata-be": maStata,
  sas: maSas,
  pspp: maOption({ o: 1, output: 1, "output-format": 1, b: 0, batch: 0, e: 1 }, ["o", "output"]),
  psppire: MA_SILENT,
  gretlcli: MA_SILENT,
  gretl: MA_SILENT,
  jasp: MA_SILENT,
  z3: MA_SILENT,
  cvc5: MA_SILENT,
  cvc4: MA_SILENT,
  yices: MA_SILENT,
  "yices-smt2": MA_SILENT,
  "yices-sat": MA_SILENT,
  boolector: MA_SILENT,
  bitwuzla: MA_SILENT,
  stp: MA_SILENT,
  minisat: (args: string[]): string[] => {
    if (maAskingFirst(args)) return [];
    const scan = maScan(args, { dimacs: 1, verb: 1, "cpu-lim": 1, "mem-lim": 1,
      pre: 0, "no-pre": 0, "help-verb": 0 });
    if (maAsking(scan)) return [];
    const named = maNamed(scan, "dimacs");
    return maTargets(named.length ? named : [scan.operands[1]]);
  },
  minisat2: maOperand(1, { verb: 1, "cpu-lim": 1, "mem-lim": 1 }),
  glucose: maOperand(1, { verb: 1, "cpu-lim": 1, "mem-lim": 1, "certified": 0, "certified-output": 1 }),
  cryptominisat: MA_SILENT,
  cryptominisat5: MA_SILENT,
  kissat: MA_SILENT,
  cadical: MA_SILENT,
  picosat: maOption({ o: 1, output: 1, "trace-file": 1, n: 0, v: 0, q: 0 }, ["o", "output"], { extraNames: ["trace-file"] }),
  lingeling: MA_SILENT,
  riss: MA_SILENT,
  sharpSAT: MA_SILENT,
  ganak: MA_SILENT,
  d4: MA_SILENT,
  approxmc: MA_SILENT,
  highs: maOption({ solution_file: 1, options_file: 1, read_solution_file: 1,
    model_file: 1, time_limit: 1, threads: 1, solver: 1, parallel: 1,
    presolve: 1, "write_solution_to_file": 1, "output_flag": 1 }, ["solution_file"]),
  glpsol: maOption({ o: 1, output: 1, w: 1, log: 1, wglp: 1, wmps: 1, wlp: 1,
    wcpxlp: 1, wcnf: 1, lp: 1, mps: 1, model: 1, data: 1, cnf: 1, glp: 1,
    tmlim: 1, memlim: 1, seed: 1, minisat: 0, check: 0, nomip: 0, exact: 0 },
    ["o", "output", "w", "wglp", "wmps", "wlp", "wcpxlp", "wcnf"], { extraNames: ["log"] }),
  cbc: maOption({ solu: 1, solve: 0, sec: 1, seconds: 1, ratio: 1, allowableGap: 1,
    threads: 1, cut: 1, printingOptions: 1, import: 1, export: 1, quit: 0, stop: 0 },
    ["solu", "export"]),
  scip: maOption({ f: 1, l: 1, s: 1, c: 1, q: 0, quiet: 0, b: 1, "read": 1 }, ["l"]),
  gurobi_cl: maGurobi,
  cplex: maCplex,
  lp_solve: MA_SILENT,
  minizinc: maOption({ fzn: 1, ozn: 1, solver: 1, "output-mode": 1, "fzn-flags": 1,
    "ozn-flags": 1, "solver-config": 1, "data": 1, d: 1, "statistics": 0, "all-solutions": 0 },
    ["fzn", "ozn"]),
  "fzn-gecode": MA_SILENT,
  "fzn-chuffed": MA_SILENT,
  chuffed: MA_SILENT,
  sat_runner: maOption({ input: 1, output: 1, params: 1, "log_search_progress_to_stdout": 0 }, ["output"]),
  bonmin: MA_SILENT,
  couenne: MA_SILENT,
  ipopt: MA_SILENT,
  symphony: MA_SILENT,
  baron: MA_SILENT,
  mosek: MA_SILENT,
  xpress: MA_SILENT,
  knitro: MA_SILENT,
  geng: maGenerator(1, { c: 0, d: 1, D: 1, f: 0, q: 0, u: 0, l: 0, v: 0, g: 0, s: 0, h: 0 }),
  genbg: maGenerator(2, { c: 0, d: 1, D: 1, f: 0, q: 0, u: 0, l: 0, v: 0, g: 0, s: 0, z: 0 }),
  gentourng: maGenerator(1, { c: 0, f: 0, q: 0, u: 0 }),
  showg: maOperand(1, { a: 0, e: 0, f: 0, q: 0, s: 0, "show-automorphisms": 0 }),
  pickg: maOperand(1, { f: 1, q: 0, v: 0, "girth": 2, "deg": 2 }),
  countg: maOperand(1, { f: 0, q: 0, s: 0 }),
  labelg: maOperand(1, { f: 0, g: 0, q: 0 }),
  amtog: maOperand(1, { f: 0, q: 0, s: 0 }),
  complg: maOperand(1, { f: 0, q: 0 }),
  directg: maOperand(1, { f: 0, q: 0 }),
  productg: maOperand(1, { f: 0, q: 0 }),
  sumg: maOperand(1, { f: 0, q: 0 }),
  biplabg: maOperand(1, { f: 0, q: 0 }),
  catg: maOperand(1, { f: 0, q: 0 }),
  copyg: maOperand(1, { f: 0, q: 0 }),
  deltg: maOperand(1, { f: 0, q: 0 }),
  edgeg: maOperand(1, { f: 0, q: 0 }),
  genrang: maGenerator(2, { f: 0, q: 0, e: 1, r: 1, R: 1, d: 1, l: 1, m: 1, S: 1, P: 1, t: 0, a: 0, g: 0, s: 0, z: 0 }),
  genspecialg: maGenerator(0, { f: 1, q: 0, s: 0, g: 0, z: 0, d: 0, p: 1, c: 1, e: 1, k: 1, b: 1, Q: 1, J: 1, P: 1, C: 1, G: 1, T: 1 }),
  listg: maOperand(1, { a: 0, e: 0, f: 0, q: 0 }),
  multig: maOperand(1, { f: 0, q: 0, m: 1 }),
  planarg: maOperand(1, { f: 0, q: 0 }),
  shortg: maOperand(1, { f: 0, q: 0, v: 0 }),
  subdivideg: maOperand(1, { f: 0, q: 0 }),
  twohamg: maOperand(1, { f: 0, q: 0 }),
  vcolg: maOperand(1, { f: 0, q: 0, T: 0 }),
  newgroup: maOperand(1, { f: 0, q: 0 }),
  plantri: maGenerator(1, { a: 0, m: 1, c: 1, g: 1, q: 0 }),
  fullgen: maGenerator(1, { a: 0, m: 1, c: 1, g: 1, q: 0 }),
  quadrigen: maGenerator(1, { a: 0, m: 1, c: 1, g: 1, q: 0 }),
  buckygen: maGenerator(1, { a: 0, m: 1, c: 1, g: 1, q: 0 }),
  bliss: MA_SILENT,
  dreadnaut: MA_SILENT,
};

/** The files a mathematics tool in this segment writes, runner and all. */
function mathWrites(words: string[]): string[] {
  const { words: command, extra } = maCommand(words);
  const tool = Object.hasOwn(MA_TOOLS, command[0] ?? "") ? MA_TOOLS[command[0]!]! : undefined;
  return maTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a mathematics tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...mathWrites(words)]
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
