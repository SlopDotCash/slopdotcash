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

/** One media tool's arguments read as the tool reads them. */
interface MdScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** Scan arguments past settings' values; `--out=gen/x`, `--out gen/x`, `-ogen/x`, `-out gen/x` and `-c:v libx264` read alike, and `--` ends the options. */
function mdScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): MdScan {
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

/** A segment's command with a delegating runner taken off its front; a package script is not a media tool. */
function mdCommand(words: string[]): { words: string[]; extra: string[] } {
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
    const tool = rest[2] === "yt_dlp" ? "yt-dlp" : rest[2] === "gallery_dl" ? "gallery-dl" : "";
    return { words: tool ? [tool, ...rest.slice(3)] : rest, extra };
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
const mdNamed = ({ options }: MdScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/** A file a media tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
function mdLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const mdTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(mdLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it. */
function mdSubcommand(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const mdAsking = (scan: MdScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version. */
const mdAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/clip.mp4` is `gen/clip`. */
const mdStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name. */
const mdBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const mdPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A media tool that names no file this guard can count: it only prints, plays, or writes under the home directory. */
const MD_SILENT = (): string[] => [];

/** The file a media tool writes when an option names it, past its other settings' values. */
const mdOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[];
  defaultFile?: string | ((operands: string[]) => string | undefined);
  needsOperand?: boolean; extraNames?: string[];
} = {}) => (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, takes, new Set(options.optional ?? []));
  if (mdAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = mdNamed(scan, ...(options.extraNames ?? []));
  const rawNamed = mdNamed(scan, ...outNames);
  if (rawNamed.length) return mdTargets([...rawNamed, ...extra]);
  if (options.needsOperand && !scan.operands.length) return mdTargets(extra);
  const fallback = typeof options.defaultFile === "function"
    ? options.defaultFile(scan.operands) : options.defaultFile;
  return mdTargets([fallback, ...extra]);
};

/** The destination operand a tool writes at a fixed place among its inputs. */
const mdOperand = (index: number, takes: Record<string, number> = {}, options: { silentFlags?: string[] } = {}) =>
  (args: string[]): string[] => {
    if (mdAskingFirst(args)) return [];
    const scan = mdScan(args, takes);
    if (mdAsking(scan)) return [];
    if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
    return mdTargets([index < 0 ? scan.operands.at(index) : scan.operands[index]]);
  };

/** A subcommand tool: only the subcommands in the table write a file this guard can name. */
const mdSub = (subs: Record<string, (args: string[]) => string[]>, globalTakes: Record<string, number> = {}) =>
  (args: string[]): string[] => {
    if (mdAskingFirst(args)) return [];
    const [sub, rest] = mdSubcommand(args, globalTakes);
    const [next, afterNext] = mdSubcommand(rest);
    const two = `${sub} ${next}`;
    if (Object.hasOwn(subs, two)) return subs[two]!(afterNext);
    return Object.hasOwn(subs, sub) ? subs[sub]!(rest) : [];
  };

/** Settings an ffmpeg line takes values for, so only its output operands remain. */
const MD_FFMPEG_TAKES: Record<string, number> = {
  i: 1, f: 1, c: 1, codec: 1, vf: 1, af: 1, filter: 1, "filter_complex": 1, "filter_complex_script": 1,
  lavfi: 1, map: 1, ss: 1, to: 1, t: 1, r: 1, s: 1, aspect: 1, b: 1, ar: 1, ac: 1, vol: 1, q: 1,
  crf: 1, preset: 1, tune: 1, profile: 1, level: 1, pix_fmt: 1, movflags: 1, metadata: 1,
  disposition: 1, attach: 1, target: 1, frames: 1, vframes: 1, aframes: 1, pass: 1,
  "passlogfile": 1, progress: 1, "stats_period": 1, loglevel: 1, v: 1, "max_muxing_queue_size": 1,
  bufsize: 1, maxrate: 1, minrate: 1, g: 1, keyint_min: 1, sc_threshold: 1, "force_key_frames": 1,
  "video_size": 1, framerate: 1, "input_format": 1, channel_layout: 1, sample_fmt: 1, "audio_service_type": 1,
  "itsoffset": 1, timestamp: 1, program: 1, streamid: 1, "dump_attachment": 1, "filter_threads": 1,
  threads: 1, "codec_tag": 1, tag: 1, language: 1, "metadata:s": 1, "qscale": 1, "qscale:v": 1,
  "qscale:a": 1, "b:v": 1, "b:a": 1, "c:v": 1, "c:a": 1, "c:s": 1, "codec:v": 1, "codec:a": 1,
  "filter:v": 1, "filter:a": 1, "profile:v": 1, "profile:a": 1, "level:v": 1, "frames:v": 1,
  "frames:a": 1, "q:v": 1, "q:a": 1, "r:v": 1, "s:v": 1, "aspect:v": 1, "pix_fmt:v": 1,
  "stream_loop": 1, "readrate": 1, "seek_timestamp": 1, "copyts": 0, "start_at_zero": 0,
  y: 0, n: 0, vn: 0, an: 0, sn: 0, dn: 0, shortest: 0, nostdin: 0, stdin: 0, hide_banner: 0,
  "ignore_unknown": 0, "copy_unknown": 0, benchmark: 0, "benchmark_all": 0, report: 0,
};

/** ffmpeg and avconv: every operand that is not an `-i` input is an output. */
const mdFfmpeg = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, MD_FFMPEG_TAKES);
  if (mdAsking(scan) || scan.flags.has("formats") || scan.flags.has("codecs")
    || scan.flags.has("encoders") || scan.flags.has("decoders") || scan.flags.has("filters")
    || scan.flags.has("protocols") || scan.flags.has("devices") || scan.flags.has("muxers")
    || scan.flags.has("demuxers") || scan.flags.has("bsfs") || scan.flags.has("sample_fmts")
    || scan.flags.has("layouts") || scan.flags.has("colors")) return [];
  const progress = mdNamed(scan, "progress").filter((name) => !name.startsWith("pipe:"));
  return mdTargets([...scan.operands, ...progress]);
};

/** Settings an ImageMagick line takes values for. */
const MD_MAGICK_TAKES: Record<string, number> = {
  resize: 1, quality: 1, format: 1, path: 1, gravity: 1, crop: 1, background: 1, fill: 1,
  stroke: 1, strokewidth: 1, font: 1, pointsize: 1, label: 1, define: 1, set: 2, geometry: 1,
  tile: 1, extent: 1, rotate: 1, blur: 1, sharpen: 1, threshold: 1, level: 1, gamma: 1,
  modulate: 1, "sigmoidal-contrast": 1, draw: 1, annotate: 2, size: 1, depth: 1, density: 1,
  units: 1, colorspace: 1, type: 1, alpha: 1, compose: 1, blend: 1, dissolve: 1, metric: 1,
  "highlight-color": 1, "lowlight-color": 1, frame: 1, title: 1, caption: 1, comment: 1,
  profile: 1, "sampling-factor": 1, interlace: 1, compress: 1, endian: 1, orientation: 1,
  page: 1, border: 1, bordercolor: 1, shadow: 1, vignette: 1, wave: 1, swirl: 1, implode: 1,
  spread: 1, noise: 1, median: 1, paint: 1, charcoal: 1, sketch: 1, solarize: 1, posterize: 1,
  quantize: 1, dither: 1, remap: 1, "color-matrix": 1, function: 1, evaluate: 2, fx: 1,
  "morphology": 2, convolve: 1, "gaussian-blur": 1, "adaptive-resize": 1, thumbnail: 1,
  sample: 1, scale: 1, "liquid-rescale": 1, "distort": 2, "sparse-color": 2, "unique-colors": 0,
  write: 1, clone: 1, delete: 1, insert: 1, swap: 1, window: 1, display: 1, delay: 1,
  loop: 1, dispose: 1, layers: 1, flatten: 0, append: 0, strip: 0, flip: 0, flop: 0,
  transpose: 0, transverse: 0, "auto-orient": 0, normalize: 0, enhance: 0, equalize: 0,
  negate: 0, monochrome: 0, grayscale: 1, "sepia-tone": 1, tint: 1, colorize: 1, opacity: 1,
  transparent: 1, floodfill: 2, mattecolor: 1, fuzz: 1, "virtual-pixel": 1, "interpolate": 1,
  "define:": 1, limit: 2, "regard-warnings": 0, verbose: 0, monitor: 0, quiet: 0,
  "list": 1, "ping": 0, "format:": 1,
};

/** An ImageMagick output name with any `format:` prefix taken off; `null:` and a pseudo-image write no file. */
const mdMagickName = (name: string | undefined): string | undefined => {
  if (name === undefined) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):(.*)$/i.exec(name);
  if (!scheme) return name;
  if (/^(?:null|info|txt|histogram|mpr|fd|inline|label|caption|xc|gradient|radial-gradient|plasma|pattern|rose|logo|wizard|granite|netscape|pango|vid|show|win|x|clipboard|scan|https?|ftp)$/i.test(scheme[1]!)) return undefined;
  return scheme[2];
};

/** convert, composite, montage, compare and stream: the last operand is the output, and `-write` names another. */
const mdMagickLast = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, MD_MAGICK_TAKES);
  if (mdAsking(scan) || scan.options.has("list")) return [];
  const written = mdNamed(scan, "write").map(mdMagickName);
  const last = scan.operands.length > 1 ? mdMagickName(scan.operands.at(-1)) : undefined;
  return mdTargets([...written, last]);
};

/** mogrify: each operand is rewritten, under `-path` or with `-format`'s extension when either is given. */
const mdMogrify = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, MD_MAGICK_TAKES);
  if (mdAsking(scan)) return [];
  const dir = mdNamed(scan, "path")[0];
  const format = mdNamed(scan, "format")[0];
  const written = mdNamed(scan, "write").map(mdMagickName);
  const files = scan.operands.map(mdMagickName).filter((name): name is string => name !== undefined)
    .map((name) => {
      const renamed = format ? `${mdStem(mdBase(name))}.${format}` : mdBase(name);
      return dir ? mdPlace(dir, renamed) : format ? mdPlace(name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : undefined, renamed) : name;
    });
  return mdTargets([...written, ...files]);
};

/** The ImageMagick tools, bare or as a `magick` or `gm` subcommand. */
const MD_MAGICK_SUBS: Record<string, (args: string[]) => string[]> = {
  convert: mdMagickLast,
  composite: mdMagickLast,
  montage: mdMagickLast,
  compare: mdMagickLast,
  stream: mdMagickLast,
  mogrify: mdMogrify,
  import: mdOperand(-1, MD_MAGICK_TAKES),
  identify: MD_SILENT,
  display: MD_SILENT,
  animate: MD_SILENT,
  conjure: MD_SILENT,
  version: MD_SILENT,
};

/** magick: a named tool runs as that tool, otherwise the line itself converts. */
const mdMagick = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const [sub, rest] = mdSubcommand(args, MD_MAGICK_TAKES);
  if (Object.hasOwn(MD_MAGICK_SUBS, sub)) return MD_MAGICK_SUBS[sub]!(rest);
  return mdMagickLast(args);
};

/** gm: the first operand names the GraphicsMagick tool. */
const mdGm = mdSub(MD_MAGICK_SUBS);

/** sox: the second operand is the output, the first after `-n`, and the last before an effect when inputs combine. */
const MD_SOX_EFFECTS = new Set(["gain", "trim", "rate", "norm", "silence", "fade", "pad", "repeat",
  "reverse", "speed", "tempo", "pitch", "bass", "treble", "equalizer", "highpass", "lowpass",
  "bandpass", "bandreject", "allpass", "compand", "contrast", "dcshift", "delay", "dither",
  "downsample", "upsample", "earwax", "echo", "echos", "fir", "firfit", "flanger", "hilbert",
  "loudness", "mcompand", "noisered", "oops", "overdrive", "phaser", "reverb", "riaa", "sinc",
  "spectrogram", "splice", "stat", "stats", "stretch", "swap", "synth", "tremolo", "vad",
  "vol", "channels", "remix", "divide", "newfile", "restart"]);
const mdSox = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    t: 1, r: 1, c: 1, b: 1, e: 1, v: 1, V: 1, combine: 1, buffer: 1, "input-buffer": 1,
    norm: 0, guard: 0, "no-clobber": 0, clobber: 0, "single-threaded": 0, "multi-threaded": 0,
    "replay-gain": 1, comments: 1, comment: 1, "add-comment": 1, encoding: 1, bits: 1,
    channels: 1, rate: 1, type: 1, endian: 1, compression: 1, "no-glob": 0, glob: 0,
  });
  if (mdAsking(scan) || scan.flags.has("i") || scan.flags.has("info")) return [];
  if (scan.flags.has("n")) return mdTargets([scan.operands[0]]);
  if (scan.options.has("combine") || scan.flags.has("m") || scan.flags.has("M")) {
    const at = scan.operands.findIndex((word, index) => index > 0 && MD_SOX_EFFECTS.has(word));
    return mdTargets([at === -1 ? scan.operands.at(-1) : scan.operands[at - 1]]);
  }
  return mdTargets([scan.operands[1]]);
};

/** A tool whose output operand may be omitted for a fixed derived name: `lame in.wav` writes `in.mp3`. */
const mdDerived = (takes: Record<string, number>, ext: string, options: {
  decodeExt?: string; silentFlags?: string[];
} = {}) => (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, takes);
  if (mdAsking(scan) || (options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  if (scan.operands[1] !== undefined) return mdTargets([scan.operands[1]]);
  const input = scan.operands[0];
  if (input === undefined) return [];
  const decoding = scan.flags.has("decode") || scan.flags.has("d");
  return mdTargets([`${mdStem(input)}.${decoding && options.decodeExt ? options.decodeExt : ext}`]);
};

/** exiftool: a tag assignment rewrites each operand, `-o` names where the copy lands, and a plain read prints. */
const mdExiftool = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    o: 1, out: 1, tagsFromFile: 1, geotag: 1, csv: 1, json: 0, xml: 0, htmlDump: 1,
    config: 1, lang: 1, charset: 1, d: 1, dateFormat: 1, p: 1, printFormat: 1, sep: 1,
    separator: 1, api: 1, ext: 1, i: 1, ignore: 1, X: 0, b: 0, binary: 0, s: 0, S: 0,
    t: 0, T: 0, G: 0, g: 0, a: 0, f: 0, forcePrint: 0, q: 0, quiet: 0, r: 0, recurse: 0,
    P: 0, preserve: 0, overwrite_original: 0, "overwrite_original_in_place": 0, m: 0,
    ignoreMinorErrors: 0, progress: 0, stay_open: 1, common_args: 0, argfile: 1, "@": 1,
  });
  if (mdAsking(scan)) return [];
  const named = mdNamed(scan, "o", "out");
  const writing = args.some((word) => /^-[A-Za-z][\w:]*[-+<]?=/.test(word)
    || /^-[A-Za-z][\w:]*</.test(word))
    || scan.options.has("tagsFromFile") || scan.options.has("geotag")
    || scan.flags.has("overwrite_original") || scan.flags.has("overwrite_original_in_place");
  if (named.length) return writing || scan.operands.length ? mdTargets(named) : [];
  return writing ? mdTargets(scan.operands) : [];
};

/** mkvextract: each `track:file` operand after the input names a file it writes. */
const mdMkvextract = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, { "parse-mode": 1, "raw": 0, "fullraw": 0, "cuesheet": 0 });
  if (mdAsking(scan)) return [];
  const modes = new Set(["tracks", "attachments", "chapters", "tags", "cuesheet", "timestamps_v2"]);
  const operands = scan.operands.filter((word) => !modes.has(word));
  return mdTargets(operands.slice(1).map((word) => {
    const at = word.indexOf(":");
    return at > 0 && /^\d+$/.test(word.slice(0, at)) ? word.slice(at + 1) : word;
  }));
};

/** yt-dlp and "youtube-dl": a plain `-o` name is the file, a template's name is not guessed, and `-P` names its directory. */
const mdYtDlp = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    o: 1, output: 1, P: 1, paths: 1, f: 1, format: 1, S: 1, "format-sort": 1, a: 1,
    "batch-file": 1, cookies: 1, "cookies-from-browser": 1, proxy: 1, r: 1, "limit-rate": 1,
    R: 1, retries: 1, "fragment-retries": 1, "merge-output-format": 1, "recode-video": 1,
    "audio-format": 1, "audio-quality": 1, "write-thumbnail": 0, "write-thumbnails": 0,
    "write-info-json": 0, "write-description": 0, "write-subs": 0, "write-auto-subs": 0,
    "sub-langs": 1, "sub-format": 1, "convert-subs": 1, "embed-thumbnail": 0, "embed-subs": 0,
    "embed-metadata": 0, "embed-chapters": 0, "extract-audio": 0, x: 0, "keep-video": 0, k: 0,
    "playlist-items": 1, I: 1, "playlist-start": 1, "playlist-end": 1, "max-downloads": 1,
    "dateafter": 1, "datebefore": 1, "match-filters": 1, "download-archive": 1, "load-info-json": 1,
    "print": 1, "print-to-file": 2, "dump-json": 0, j: 0, "dump-single-json": 0, J: 0,
    simulate: 0, s: 0, "get-url": 0, g: 0, "get-title": 0, "get-id": 0, "get-thumbnail": 0,
    "get-description": 0, "get-duration": 0, "get-filename": 0, "list-formats": 0, F: 0,
    "list-subs": 0, "list-thumbnails": 0, "extractor-args": 1, "downloader": 1,
    "external-downloader": 1, "external-downloader-args": 1, "ffmpeg-location": 1,
    "postprocessor-args": 1, "replace-in-metadata": 3, "parse-metadata": 1, "sponsorblock-mark": 1,
    "sponsorblock-remove": 1, "chapter-title": 1, "no-playlist": 0, "yes-playlist": 0,
  });
  if (mdAsking(scan) || ["simulate", "s", "get-url", "g", "get-title", "get-id", "dump-json",
    "j", "dump-single-json", "J", "list-formats", "F", "list-subs", "get-filename"]
    .some((name) => scan.flags.has(name)) || scan.options.has("print")) {
    return mdTargets(mdNamed(scan, "print-to-file").filter((_, at) => at % 2 === 1));
  }
  const named = mdNamed(scan, "o", "output").filter((name) => !name.includes("%"));
  const archive = mdNamed(scan, "download-archive");
  if (named.length) return mdTargets([...named, ...archive]);
  const dir = mdNamed(scan, "P", "paths")[0];
  return mdTargets([scan.operands.length ? dir : undefined, ...archive]);
};

/** vips: an operation's second operand is its output, a creation operation's first is, and `-o` names vipsthumbnail's. */
const mdVips = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const [sub, rest] = mdSubcommand(args);
  if (/^(?:header|list|version|help)$/.test(sub)) return [];
  const scan = mdScan(rest, {
    o: 1, output: 1, width: 1, height: 1, size: 1, band: 1, format: 1, compression: 1,
    Q: 1, q: 1, background: 1, extend: 1, centre: 1, interesting: 1, crop: 1, page: 1,
    n: 1, dpi: 1, scale: 1, angle: 1, text: 1, font: 1, "export-profile": 1,
    "import-profile": 1, strip: 0, linear: 0, "no-rotate": 0, "fail-on": 1,
  });
  if (mdAsking(scan)) return [];
  const named = mdNamed(scan, "o", "output");
  if (named.length) return mdTargets(named);
  const creating = /^(?:black|gaussnoise|xyz|text|identity|eye|zone|sines|fractsurf|worley|perlin|mask_ideal|mask_ideal_ring|mask_ideal_band|mask_gaussian|mask_gaussian_ring|mask_gaussian_band|mask_butterworth|mask_butterworth_ring|mask_butterworth_band|buildlut|tonelut|invertlut)$/.test(sub);
  return mdTargets([creating ? scan.operands[0] : scan.operands[1]]);
};

/** "gst-launch": a filesink's `location=` names the file the pipeline writes. */
const mdGstLaunch = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const out: string[] = [];
  let sink = false;
  for (const word of args) {
    if (/^(?:multi)?filesink$/.test(word)) sink = true;
    else if (word === "!") sink = false;
    else if (sink) {
      const match = /^location=(.+)$/.exec(word);
      if (match) out.push(match[1]!);
    }
  }
  return mdTargets(out);
};

/** melt: a consumer such as `avformat:gen/out.mp4` names the file it renders. */
const mdMelt = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, { consumer: 1, profile: 1, query: 1, progress: 0, silent: 0 });
  if (mdAsking(scan) || scan.options.has("query")) return [];
  return mdTargets(mdNamed(scan, "consumer").map((value) => {
    const at = value.indexOf(":");
    return at > 0 ? value.slice(at + 1) : undefined;
  }));
};

/** vlc and cvlc: a sout chain's `dst=` names the file, and playing alone writes none. */
const mdVlc = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    sout: 1, "sout-all": 0, "sout-keep": 0, "scene-path": 1, "scene-prefix": 1,
    "scene-format": 1, "video-filter": 1, "audio-filter": 1, start: 1, stop: 1,
    "run-time": 1, rate: 1, volume: 1, gain: 1, "sout-transcode-vcodec": 1,
    "sout-transcode-acodec": 1, "sout-transcode-vb": 1, "sout-transcode-ab": 1,
    "sout-transcode-scale": 1, "sout-transcode-width": 1, "sout-transcode-height": 1,
    "sout-std-access": 1, "sout-std-mux": 1, "sout-std-dst": 1, "sout-file-dst": 1,
    "sout-mux-caching": 1, mux: 1, access: 1, dst: 1, I: 1, "intf": 1, "dummy": 0,
  });
  if (mdAsking(scan)) return [];
  const fromChain = mdNamed(scan, "sout").flatMap((value) => {
    const match = /(?:^|[,{])dst=([^,}]+)/.exec(value);
    if (match) return [match[1]];
    return value.startsWith("file:") ? [value.slice(5)] : [];
  });
  return mdTargets([...fromChain, ...mdNamed(scan, "sout-std-dst", "sout-file-dst")]);
};

/** mplayer: `-dumpfile` and an `pcm:file=` audio output name the file, and playing alone writes none. */
const mdMplayer = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    dumpfile: 1, ao: 1, vo: 1, ss: 1, endpos: 1, speed: 1, volume: 1, af: 1, vf: 1,
    aid: 1, sid: 1, alang: 1, slang: 1, sub: 1, playlist: 1, loop: 1, frames: 1,
    dumpstream: 0, dumpaudio: 0, dumpvideo: 0, identify: 0, quiet: 0, slave: 0,
  });
  if (mdAsking(scan) || scan.flags.has("identify")) return [];
  const pcm = mdNamed(scan, "ao").flatMap((value) => {
    const match = /(?:^|:)file=([^:]+)/.exec(value);
    return match ? [match[1]] : [];
  });
  return mdTargets([...mdNamed(scan, "dumpfile"), ...pcm]);
};

/** metaflac: a tag edit rewrites the file, and an export option names its own file. */
const mdMetaflac = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    "set-tag": 1, "remove-tag": 1, "remove-all-tags": 0, "import-tags-from": 1,
    "export-tags-to": 1, "export-picture-to": 1, "import-picture-from": 1,
    "show-tag": 1, "show-all-tags": 0, "list": 0, "add-seekpoint": 1,
    "remove-all-seekpoints": 0, "add-replay-gain": 0, "remove-replay-gain": 0,
    "set-md5sum": 1, "show-md5sum": 0, "show-sample-rate": 0, "show-channels": 0,
    "show-bps": 0, "show-total-samples": 0, "show-length": 0, "show-streaminfo": 0,
    "block-type": 1, "except-block-type": 1, "data-format": 1, "no-utf8-convert": 0,
    "preserve-modtime": 0, "dont-use-padding": 0,
  });
  if (mdAsking(scan)) return [];
  const exported = mdNamed(scan, "export-tags-to", "export-picture-to");
  const editing = ["set-tag", "remove-tag", "import-tags-from", "import-picture-from",
    "add-seekpoint", "set-md5sum"].some((name) => scan.options.has(name))
    || ["remove-all-tags", "remove-all-seekpoints", "add-replay-gain", "remove-replay-gain"]
      .some((name) => scan.flags.has(name));
  return mdTargets([...exported, ...(editing ? scan.operands : [])]);
};

/** inkscape: an export filename, or an export type's derived name, is the file it writes. */
const mdInkscape = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    "export-filename": 1, o: 1, "export-type": 1, "export-pdf": 1, "export-png": 1,
    "export-ps": 1, "export-eps": 1, "export-svg": 1, "export-emf": 1, "export-wmf": 1,
    "export-area": 1, "export-width": 1, "export-height": 1, w: 1, h: 1, "export-dpi": 1,
    "export-background": 1, "export-background-opacity": 1, actions: 1, "batch-process": 0,
    "export-plain-svg": 0, "export-id": 1, "export-id-only": 0, "export-use-hints": 0,
    "export-text-to-path": 0, "export-latex": 0, "export-overwrite": 0, "pdf-page": 1,
    "pdf-poppler": 0, "vacuum-defs": 0, "query-all": 0, "query-id": 1, "query-x": 1,
    "query-y": 1, "query-width": 1, "query-height": 1, "shell": 0, "with-gui": 0,
  });
  if (mdAsking(scan)) return [];
  const named = mdNamed(scan, "export-filename", "o", "export-pdf", "export-png",
    "export-ps", "export-eps", "export-svg", "export-emf", "export-wmf");
  const fromActions = mdNamed(scan, "actions").flatMap((value) => {
    const match = /export-filename:([^;]+)/.exec(value);
    return match ? [match[1]] : [];
  });
  if (named.length || fromActions.length) return mdTargets([...named, ...fromActions]);
  const type = mdNamed(scan, "export-type")[0];
  const input = scan.operands[0];
  return type && input ? mdTargets([`${mdStem(input)}.${type}`]) : [];
};

/** blender: only a render with a named output path writes a file this guard can name. */
const mdBlender = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    o: 1, "render-output": 1, f: 1, "render-frame": 1, s: 1, "frame-start": 1,
    e: 1, "frame-end": 1, j: 1, "frame-jump": 1, E: 1, engine: 1, F: 1, "render-format": 1,
    x: 1, "use-extension": 1, t: 1, threads: 1, P: 1, python: 1, "python-expr": 1,
    "python-text": 1, "addons": 1, "log-level": 1, "log-file": 1, a: 0, "render-anim": 0,
    b: 0, background: 0, "factory-startup": 0, "noaudio": 0, "enable-autoexec": 0,
    "disable-autoexec": 0, "debug": 0, "debug-cycles": 0, "render-layer": 1, "scene": 1,
  });
  if (mdAsking(scan)) return [];
  const rendering = scan.flags.has("a") || scan.flags.has("render-anim")
    || scan.options.has("f") || scan.options.has("render-frame");
  return rendering ? mdTargets(mdNamed(scan, "o", "render-output")) : [];
};

/** povray: `+Ofile` names the render, and without it the input's stem takes a `.png`. */
const mdPovray = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  let input: string | undefined, output: string | undefined;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    const match = /^[+-]([IO])(.*)$/.exec(word);
    if (match) {
      const value = match[2] || args[++at];
      if (match[1] === "I") input = value;
      else output = value;
    } else if (!word.startsWith("-") && !word.startsWith("+")) input = word;
  }
  if (output) return mdTargets([output]);
  return input ? mdTargets([`${mdStem(input)}.png`]) : [];
};

/** pngquant: `-o` names the output, `--ext` renames it, and the default adds `-fs8`. */
const mdPngquant = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    o: 1, output: 1, ext: 1, quality: 1, speed: 1, posterize: 1, ncolors: 1,
    "skip-if-larger": 0, strip: 0, force: 0, f: 0, verbose: 0, v: 0, quiet: 0,
    "ordered": 0, "floyd": 1, "transbug": 0, "iebug": 0,
  });
  if (mdAsking(scan)) return [];
  const named = mdNamed(scan, "o", "output");
  if (named.length) return mdTargets(named);
  const ext = mdNamed(scan, "ext")[0];
  return mdTargets(scan.operands.map((input) => ext
    ? `${mdStem(input)}${ext.startsWith(".") ? ext : `.${ext}`}`
    : `${mdStem(input)}-fs8.png`));
};

/** A batch image tool that rewrites its operands, or writes them under a named directory. */
const mdBatch = (takes: Record<string, number>, dirNames: string[], outNames: string[] = [],
  silentFlags: string[] = []) => (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, takes);
  if (mdAsking(scan) || silentFlags.some((name) => scan.flags.has(name))) return [];
  const named = mdNamed(scan, ...outNames);
  if (named.length) return mdTargets(named);
  const dir = mdNamed(scan, ...dirNames)[0];
  return mdTargets(dir
    ? scan.operands.map((input) => mdPlace(dir, mdBase(input)))
    : scan.operands);
};

/** dcraw: a raw file becomes a `.ppm` beside it, a `.tiff` with `-T`, and `-c` prints instead. */
const mdDcraw = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    o: 1, q: 1, s: 1, b: 1, r: 1, C: 2, k: 1, S: 1, n: 1, H: 1, t: 1, j: 1,
    P: 1, K: 1, p: 1, z: 1, A: 4, W: 0, w: 0, a: 0, e: 0, T: 0, c: 0, i: 0,
    v: 0, D: 0, d: 0, E: 0, g: 2, m: 1, M: 0, L: 0, h: 0, f: 0, "6": 0, "4": 0,
  });
  if (mdAsking(scan) || scan.flags.has("c") || scan.flags.has("i")) return [];
  const ext = scan.flags.has("e") ? "thumb.jpg" : scan.flags.has("T") ? "tiff" : "ppm";
  return mdTargets(scan.operands.map((input) => `${mdStem(input)}.${ext}`));
};

/** sips: `--out` names the result, and a rotate or resample without it rewrites the operand. */
const mdSips = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    out: 1, s: 2, setProperty: 2, g: 1, getProperty: 1, r: 1, rotate: 1, f: 1, flip: 1,
    z: 2, resampleHeightWidth: 2, resampleWidth: 1, resampleHeight: 1, "resampleHeightWidthMax": 1,
    c: 2, cropToHeightWidth: 2, p: 2, padToHeightWidth: 2, "padColor": 1, i: 0,
    addIcon: 0, e: 1, extractProfile: 1, "matchTo": 1, "deleteColorManagementProperties": 0,
    "optimizeColorForSharing": 0, "repair": 0, "verify": 0, "inPlace": 0,
  });
  if (mdAsking(scan)) return [];
  const named = mdNamed(scan, "out", "extractProfile", "e");
  if (named.length) return mdTargets(named);
  const editing = ["r", "rotate", "f", "flip", "z", "resampleHeightWidth", "resampleWidth",
    "resampleHeight", "resampleHeightWidthMax", "c", "cropToHeightWidth", "p",
    "padToHeightWidth"].some((name) => scan.options.has(name))
    || scan.flags.has("inPlace") || scan.flags.has("addIcon");
  return editing ? mdTargets(scan.operands) : [];
};

/** A metadata editor that rewrites its operands only when a setter is present. */
const mdTagEdit = (takes: Record<string, number>, setters: string[], outNames: string[] = []) =>
  (args: string[]): string[] => {
    if (mdAskingFirst(args)) return [];
    const scan = mdScan(args, takes);
    if (mdAsking(scan)) return [];
    const named = mdNamed(scan, ...outNames);
    if (named.length) return mdTargets(named);
    const editing = setters.some((name) => scan.options.has(name) || scan.flags.has(name));
    return editing ? mdTargets(scan.operands) : [];
  };

/** "shaka-packager": each `output=` in a stream description and each manifest option names a file. */
const mdPackager = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    mpd_output: 1, hls_master_playlist_output: 1, segment_template: 1,
    default_segment_duration: 1, segment_duration: 1, fragment_duration: 1,
    time_shift_buffer_depth: 1, preserved_segments_outside_live_window: 1,
    minimum_update_period: 1, suggested_presentation_delay: 1, base_urls: 1,
    utc_timings: 1, generate_static_live_mpd: 0, allow_codec_switching: 0,
    clear_lead: 1, protection_scheme: 1, keys: 1, enable_raw_key_encryption: 0,
    enable_raw_key_decryption: 0, enable_widevine_encryption: 0, enable_widevine_decryption: 0,
    key_server_url: 1, content_id: 1, policy: 1, signer: 1, aes_signing_key: 1,
    aes_signing_iv: 1, rsa_signing_key_path: 1, crypto_period_duration: 1,
    protection_systems: 1, max_sd_pixels: 1, max_hd_pixels: 1, max_uhd1_pixels: 1,
    v: 1, logging_level: 1, dump_stream_info: 0, test: 0, single_segment: 0,
  });
  if (mdAsking(scan) || scan.flags.has("dump_stream_info")) return [];
  const streams = scan.operands.flatMap((word) => {
    const match = /(?:^|,)output=([^,]+)/.exec(word);
    return match ? [match[1]] : [];
  });
  return mdTargets([...streams, ...mdNamed(scan, "mpd_output", "hls_master_playlist_output")]);
};

/** godot: an export option's last value is the file it writes. */
const mdGodot = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    "export-release": 2, "export-debug": 2, "export-pack": 1, "export-patch": 2,
    path: 1, scene: 1, script: 1, s: 1, resolution: 1, position: 1, screen: 1,
    "display-driver": 1, "rendering-driver": 1, "rendering-method": 1, "audio-driver": 1,
    headless: 0, editor: 0, e: 0, quit: 0, "quit-after": 1, verbose: 0, v: 0,
    "check-only": 0, "import": 0, "doctool": 1, "gdscript-docs": 1, "build-solutions": 0,
    "validate-conversion-3to4": 0, "convert-3to4": 0, "max-fps": 1, "time-scale": 1,
  });
  if (mdAsking(scan)) return [];
  const pairs = ["export-release", "export-debug", "export-patch"]
    .flatMap((name) => mdNamed(scan, name).filter((_, at) => at % 2 === 1));
  return mdTargets([...pairs, ...mdNamed(scan, "export-pack")]);
};

/** An output option, else a destination operand, else a derived name. */
const mdOptionDerived = (takes: Record<string, number>, outNames: string[], ext: string,
  decodeExt?: string) => (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, takes);
  if (mdAsking(scan) || scan.flags.has("test") || scan.flags.has("t")) return [];
  const named = mdNamed(scan, ...outNames);
  if (named.length) return mdTargets(named);
  if (scan.operands[1] !== undefined) return mdTargets([scan.operands[1]]);
  const input = scan.operands[0];
  if (input === undefined) return [];
  const decoding = scan.flags.has("decode") || scan.flags.has("d");
  return mdTargets([`${mdStem(input)}.${decoding && decodeExt ? decodeExt : ext}`]);
};

/** vorbiscomment: `-w` with one operand rewrites it, with two the second is the output, and `-l` lists. */
const mdVorbiscomment = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    t: 1, tag: 1, c: 1, commentfile: 1, e: 0, edit: 0, w: 0, write: 0, a: 0,
    append: 0, l: 0, list: 0, R: 0, raw: 0, q: 0, quiet: 0,
  });
  if (mdAsking(scan) || scan.flags.has("l") || scan.flags.has("list")) return [];
  if (!scan.flags.has("w") && !scan.flags.has("write") && !scan.flags.has("a")
    && !scan.flags.has("append") && !scan.flags.has("e") && !scan.flags.has("edit")) return [];
  return mdTargets([scan.operands.at(-1)]);
};

/** "kid3-cli": a `set` command rewrites the file, a `get` command only prints. */
const mdKid3 = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, { c: 1, command: 1 });
  if (mdAsking(scan)) return [];
  const editing = mdNamed(scan, "c", "command")
    .some((value) => /^(?:set|copy|remove|albumart|lyrics|syncedlyrics)\b/.test(value.trim()));
  return editing ? mdTargets(scan.operands) : [];
};

/** pngcrush: the second operand is the output, `-d` a directory, `-e` a new extension, and `-ow` in place. */
const mdPngcrush = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    d: 1, e: 1, ow: 0, overwrite: 0, reduce: 0, brute: 0, q: 0, quiet: 0, v: 0,
    verbose: 0, f: 0, force: 0, m: 1, method: 1, c: 1, color_type: 1, bit_depth: 1,
    b: 1, bkGD: 1, g: 1, gama: 1, i: 1, itxt: 1, l: 1, locs: 1, n: 0, nofilecheck: 0,
    p: 1, phys: 1, rem: 1, res: 1, s: 1, sBIT: 1, srgb: 1, text: 2, trns: 1, z: 1,
    zlib: 1, already: 1, "new": 0, oldtimestamp: 0, timestamp: 0, check: 0,
  });
  if (mdAsking(scan)) return [];
  const dir = mdNamed(scan, "d")[0];
  if (dir) return mdTargets(scan.operands.map((input) => mdPlace(dir, mdBase(input))));
  const ext = mdNamed(scan, "e")[0];
  if (ext) return mdTargets(scan.operands.map((input) =>
    `${mdStem(input)}${ext.startsWith(".") ? ext : `.${ext}`}`));
  if (scan.flags.has("ow") || scan.flags.has("overwrite")) return mdTargets(scan.operands);
  return mdTargets([scan.operands[1]]);
};

/** gifsicle: `-o` names the output, `-b` rewrites each operand, and neither prints to stdout. */
const mdGifsicle = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    o: 1, output: 1, b: 0, batch: 0, resize: 1, "resize-width": 1, "resize-height": 1,
    scale: 1, crop: 1, rotate: 1, flip: 1, colors: 1, optimize: 1, O: 1, delay: 1,
    loopcount: 1, loop: 1, dither: 1, gamma: 1, "color-method": 1, "lossy": 1,
    "no-extensions": 0, "no-names": 0, "conserve-memory": 0, verbose: 0, V: 0,
    info: 0, I: 0, "no-info": 0, "change-color": 2, "use-colormap": 1, transparency: 1,
    background: 1, disposal: 1, comment: 1, name: 1, position: 1, "same-size": 0,
    "same-loopcount": 0, "same-delay": 0, unoptimize: 0, U: 0, explode: 0, E: 0,
    "explode-by-name": 0, merge: 0, m: 0,
  });
  if (mdAsking(scan) || scan.flags.has("info") || scan.flags.has("I")) return [];
  const named = mdNamed(scan, "o", "output");
  if (named.length) return mdTargets(named);
  return scan.flags.has("b") || scan.flags.has("batch") ? mdTargets(scan.operands) : [];
};

/** svgo: `-o` names the output or its folder, and a bare file is optimized in place. */
const mdSvgo = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, {
    o: 1, output: 1, f: 1, folder: 1, config: 1, multipass: 0, pretty: 0, indent: 1,
    precision: 1, disable: 1, enable: 1, "show-plugins": 0, recursive: 0, r: 0,
    quiet: 0, q: 0, "datauri": 1, "eol": 1, "final-newline": 0,
  });
  if (mdAsking(scan) || scan.flags.has("show-plugins")) return [];
  const named = mdNamed(scan, "o", "output");
  if (named.length) return mdTargets(named);
  const folder = mdNamed(scan, "f", "folder")[0];
  return folder ? mdTargets([folder]) : mdTargets(scan.operands);
};

/** qlmanage: `-t` writes a `<file>.png` thumbnail in the `-o` directory, and `-p` only previews. */
const mdQlmanage = (args: string[]): string[] => {
  if (mdAskingFirst(args)) return [];
  const scan = mdScan(args, { o: 1, s: 1, size: 1, t: 0, p: 0, r: 0, x: 0, h: 0 });
  if (mdAsking(scan) || !scan.flags.has("t")) return [];
  const dir = mdNamed(scan, "o")[0];
  return mdTargets(scan.operands.map((input) => mdPlace(dir, `${mdBase(input)}.png`)));
};

/** The media tools and the file each writes, read with `Object.hasOwn` so `constructor` is no tool. */
const MD_TOOLS: Record<string, (args: string[]) => string[]> = {
  ffmpeg: mdFfmpeg,
  avconv: mdFfmpeg,
  "gst-launch-1.0": mdGstLaunch,
  "gst-launch": mdGstLaunch,
  melt: mdMelt,
  mpv: mdOption({ o: 1, of: 1, oac: 1, ovc: 1, ofps: 1, "oautofps": 0, start: 1, end: 1,
    length: 1, speed: 1, volume: 1, aid: 1, vid: 1, sid: 1, alang: 1, slang: 1,
    "sub-file": 1, "audio-file": 1, playlist: 1, "screenshot-format": 1,
    "screenshot-template": 1, "screenshot-directory": 1, profile: 1, "config-dir": 1,
    "input-conf": 1, "ytdl-format": 1, "stream-record": 1 }, ["o", "stream-record"]),
  vlc: mdVlc,
  cvlc: mdVlc,
  mplayer: mdMplayer,
  mencoder: mdOption({ o: 1, ovc: 1, oac: 1, of: 1, ss: 1, endpos: 1, vf: 1, af: 1,
    aid: 1, sid: 1, alang: 1, slang: 1, sub: 1, lavcopts: 1, x264encopts: 1,
    xvidencopts: 1, mp3lameopts: 1, faacopts: 1, ofps: 1, fps: 1, srate: 1, channels: 1,
    volume: 1, quiet: 0, really_quiet: 0 }, ["o"]),
  HandBrakeCLI: mdOption({ i: 1, input: 1, o: 1, output: 1, preset: 1, Z: 1,
    "preset-import-file": 1, "preset-import-gui": 0, f: 1, format: 1, e: 1, encoder: 1,
    E: 1, aencoder: 1, q: 1, quality: 1, r: 1, rate: 1, w: 1, width: 1, l: 1, height: 1,
    crop: 1, "maxWidth": 1, "maxHeight": 1, "keep-display-aspect": 0, anamorphic: 1,
    modulus: 1, B: 1, ab: 1, R: 1, arate: 1, "mixdown": 1, "normalize-mix": 1,
    "drc": 1, gain: 1, "audio-lang-list": 1, "all-audio": 0, "subtitle-lang-list": 1,
    "all-subtitles": 0, "subtitle-burned": 1, "subtitle-default": 1, srt: 1,
    "srt-codeset": 1, "srt-offset": 1, "srt-lang": 1, "srt-default": 1, "srt-burn": 1,
    start: 1, stop: 1, chapter: 1, chapters: 1, title: 1, t: 1, "main-feature": 0,
    scan: 0, "min-duration": 1, json: 0, verbose: 1, v: 1, optimize: 0, O: 0,
    ipod_atom: 0, I: 0, "large-file": 0, "align-av": 0, "two-pass": 0, turbo: 0,
    "encoder-preset": 1, "encoder-tune": 1, "encoder-profile": 1, "encoder-level": 1,
    x264opts: 1, "decomb": 1, deinterlace: 1, "detelecine": 1, denoise: 1, sharpen: 1,
    grayscale: 0, rotate: 1 }, ["o", "output"]),
  handbrakecli: mdOption({ i: 1, input: 1, o: 1, output: 1, preset: 1, Z: 1, f: 1,
    format: 1, e: 1, encoder: 1, E: 1, aencoder: 1, q: 1, quality: 1, scan: 0,
    title: 1, t: 1, chapter: 1, chapters: 1 }, ["o", "output"]),
  mkvmerge: mdOption({ o: 1, output: 1, title: 1, split: 1, link: 0, "append-to": 1,
    "chapter-language": 1, chapters: 1, "global-tags": 1, tags: 1, "attachment-name": 1,
    "attach-file": 1, "attach-file-once": 1, "attachment-description": 1,
    "attachment-mime-type": 1, language: 1, "track-name": 1, "default-track": 1,
    "forced-track": 1, "track-enabled": 1, compression: 1, "display-dimensions": 1,
    crop: 1, "aspect-ratio": 1, sync: 1, "default-duration": 1, "reduce-to-core": 1,
    blockadd: 1, fourcc: 1, "sub-charset": 1, i: 1, identify: 1, F: 1,
    "identification-format": 1, J: 0, w: 0, webm: 0, q: 0, quiet: 0, v: 0, verbose: 0,
    "segmentinfo": 1, "segment-uid": 1, "previous-segment-uid": 1, "next-segment-uid": 1,
    "generate-chapters": 1, "generate-chapters-name-template": 1, "track-order": 1,
    "disable-track-statistics-tags": 0, "enable-track-statistics-tags": 0,
    "cluster-length": 1, "cluster-size": 1, "no-clusters": 0, "no-cues": 0,
    "clusters-in-meta-seek": 0, "meta-seek-size": 1, "timestamp-scale": 1,
    "enable-durations": 0, "disable-lacing": 0, "disable-language-ietf": 0 }, ["o", "output"]),
  mkvextract: mdMkvextract,
  mkvpropedit: mdTagEdit({ set: 1, edit: 1, "add-attachment": 1, "replace-attachment": 1,
    "delete-attachment": 1, "attachment-name": 1, "attachment-description": 1,
    "attachment-mime-type": 1, chapters: 1, tags: 1, "add-track-statistics-tags": 0,
    "delete-track-statistics-tags": 0, "parse-mode": 1, quiet: 0, q: 0, verbose: 0, v: 0 },
    ["set", "add-attachment", "replace-attachment", "delete-attachment", "chapters", "tags",
      "add-track-statistics-tags", "delete-track-statistics-tags"]),
  MP4Box: mdOption({ new: 1, out: 1, add: 1, cat: 1, rem: 1, split: 1, size: 1,
    splitx: 1, inter: 1, flat: 0, brand: 1, created: 1, "set-meta": 1, "set-kv": 1,
    itunes: 1, "ipod": 0, "psp": 0, "3gp": 0, "hint": 0, "mtu": 1, "mpeg4": 0,
    "rap": 1, "dref": 0, "no-sys": 0, "no-ocr": 0, "no-iod": 0, "no-frags": 0,
    "dash": 1, "dash-live": 1, "segment-name": 1, "segment-ext": 1, "mpd-title": 1,
    "mpd-info": 1, "profile": 1, "buf": 1, "fps": 1, "timescale": 1, "delay": 1,
    "par": 1, "add-image": 1, "add-chap": 1, "chap": 1, "xml": 0, "info": 0,
    "stats": 0, "std": 0, "quiet": 0, "verbose": 0 }, ["new", "out"]),
  mp4box: mdOption({ new: 1, out: 1, add: 1, cat: 1, rem: 1, split: 1, inter: 1,
    brand: 1, dash: 1, "segment-name": 1, info: 0, std: 0, quiet: 0 }, ["new", "out"]),
  gpac: mdOption({ i: 1, o: 1, output: 1, "graph": 0, "stats": 0, "quiet": 0,
    "log": 1, "cfg": 1, "sai": 0, "threads": 1, "fps": 1, "dur": 1, "start": 1,
    "speed": 1, "source": 1, "sink": 1, "alias": 1 }, ["o", "output"]),
  packager: mdPackager,
  "shaka-packager": mdPackager,
  AtomicParsley: mdTagEdit({ output: 1, overWrite: 0, artist: 1, title: 1, album: 1,
    genre: 1, year: 1, tracknum: 1, disk: 1, composer: 1, comment: 1, artwork: 1,
    lyrics: 1, bpm: 1, copyright: 1, encodingTool: 1, podcastFlag: 1, category: 1,
    keyword: 1, podcastURL: 1, podcastGUID: 1, description: 1, longdesc: 1, tvNetwork: 1,
    tvShowName: 1, tvEpisode: 1, tvSeason: 1, tvEpisodeNum: 1, stik: 1, rating: 1,
    advisory: 1, compilation: 1, gapless: 1, sortOrder: 1, "freeform": 1, rDNSatom: 1,
    metaEnema: 0, test: 0, "show": 0, "extractPix": 0, "extractPixsToPath": 1 },
    ["overWrite"], ["output", "extractPixsToPath"]),
  ccextractor: mdOption({ o: 1, output: 1, stdout: 0, "in": 1, "input": 1, "out": 1,
    "stream": 1, "pid": 1, "datapid": 1, "program": 1, "codec": 1, "format": 1,
     "srt": 0, "sami": 0, "smptett": 0, "webvtt": 0, "ttml": 0, "spupng": 0,
    "dvdraw": 0, "null": 0, "report": 0,     "segment": 1, "startat": 1, "endat": 1, "screenfuls": 1, "bufferinput": 0,
    "no-bufferinput": 0, "buffersize": 1, "koc": 0, "latin1": 0, "utf8": 0, "unicode": 0,
    "bom": 0, "no-bom": 0, "lf": 0, "crlf": 0, "autoprogram": 0, "hauppauge": 0,
    "wtv": 0, "mp4": 0, "mkv": 0, "myth": 0, "tivo": 0, "dvr-ms": 0, "bin": 0 },
    ["o", "output", "out"], { silentFlags: ["stdout"] }),

  sox: mdSox,
  rec: mdOperand(0, { t: 1, r: 1, c: 1, b: 1, e: 1, v: 1, V: 1, buffer: 1, norm: 0,
    guard: 0, "no-clobber": 0, clobber: 0, comments: 1, comment: 1, encoding: 1,
    bits: 1, channels: 1, rate: 1, type: 1 }),
  lame: mdDerived({ b: 1, B: 1, V: 1, q: 1, preset: 1, tt: 1, ta: 1, tl: 1, ty: 1,
    tc: 1, tg: 1, tn: 1, ti: 1, decode: 0, "mp3input": 0, "silent": 0, "quiet": 0,
    "verbose": 0, "cbr": 0, "abr": 1, "vbr-new": 0, "vbr-old": 0, "replaygain-fast": 0,
    "replaygain-accurate": 0, "noreplaygain": 0, "clipdetect": 0, "lowpass": 1,
    "highpass": 1, "resample": 1, "scale": 1, "scale-l": 1, "scale-r": 1, "mode": 1,
    "freeformat": 0, "strictly-enforce-ISO": 0, "buffer-constraint": 1, "athonly": 0,
    "noath": 0, "athshort": 0, "athlower": 1, "cwlimit": 1, "nspsytune": 0,
    "ns-bass": 1, "ns-alto": 1, "ns-treble": 1, "ns-sfb21": 1, "shortthreshold": 2,
    "priority": 1, "flush": 0, "swap-channel": 0, "ignore-tag-errors": 0,
    "add-id3v2": 0, "id3v1-only": 0, "id3v2-only": 0, "space-id3v1": 0, "pad-id3v2": 0,
    "pad-id3v2-size": 1, "genre-list": 0, "longhelp": 0, "license": 0 }, "mp3", { decodeExt: "wav" }),
  flac: mdOptionDerived({ o: 1, output: 1, "output-name": 1, "output-prefix": 1,
    d: 0, decode: 0, t: 0, test: 0, a: 0, analyze: 0, "analysis-filename": 1,
    f: 0, force: 0, s: 0, silent: 0, "totally-silent": 0, w: 0, warnings: 0,
    "no-utf8-convert": 0, "replay-gain": 0, "no-replay-gain": 0, "sector-align": 0,
    "no-sector-align": 0, "delete-input-file": 0, "no-delete-input-file": 0,
    "preserve-modtime": 0, "no-preserve-modtime": 0, "keep-foreign-metadata": 0,
    "no-keep-foreign-metadata": 0, "lax": 0, "no-lax": 0, "apply-replaygain-which-is-not-lossless": 0,
    "cuesheet": 1, "tag": 1, T: 1, "tag-from-file": 1, "picture": 1, "seekpoint": 1,
    "skip": 1, "until": 1, "verify": 0, "no-verify": 0, "best": 0, "fast": 0,
    "compression-level-0": 0, "compression-level-1": 0, "compression-level-2": 0,
    "compression-level-3": 0, "compression-level-4": 0, "compression-level-5": 0,
    "compression-level-6": 0, "compression-level-7": 0, "compression-level-8": 0,
    "compression-level-9": 0, "lpc": 1, "qlp-coeff-precision": 1, "blocksize": 1,
    "mid-side": 0, "adaptive-mid-side": 0, "exhaustive-model-search": 0,
    "qlp-coeff-precision-search": 0, "min-residual-partition-order": 1,
    "max-residual-partition-order": 1, "rice-partition-order": 1, "limit-min-bitrate": 0,
    "bps": 1, "channels": 1, "sample-rate": 1, "sign": 1, "endian": 1, "input-size": 1,
    "force-raw-format": 0, "force-aiff-format": 0, "force-rf64-format": 0,
    "force-wave64-format": 0, "force-legacy-wave-format": 0, "force-extensible-wave-format": 0,
    "no-md5": 0, "md5": 0, "threads": 1, "padding": 1, "no-padding": 0 },
    ["o", "output", "output-name"], "flac", "wav"),
  metaflac: mdMetaflac,
  opusenc: mdOperand(1, { bitrate: 1, framesize: 1, comp: 1, downmix: 1, "save-range": 1,
    serial: 1, title: 1, artist: 1, album: 1, date: 1, genre: 1, comment: 1, picture: 1,
    padding: 1, "discard-comments": 0, "discard-pictures": 0, "max-delay": 1,
    "expect-loss": 1, "cvbr": 0, "vbr": 0, "hard-cbr": 0, "speech": 0, "music": 0,
    "quiet": 0, "raw": 0, "raw-bits": 1, "raw-rate": 1, "raw-chan": 1, "ignorelength": 0 }),
  opusdec: mdOperand(1, { "force-wav": 0, rate: 1, gain: 1, "no-dither": 0, quiet: 0,
    "save-range": 1, "packet-loss": 1 }),
  oggenc: mdOptionDerived({ o: 1, output: 1, b: 1, bitrate: 1, m: 1, "min-bitrate": 1,
    M: 1, "max-bitrate": 1, q: 1, quality: 1, r: 0, raw: 0, R: 1, "raw-rate": 1,
    B: 1, "raw-bits": 1, C: 1, "raw-chan": 1, "raw-endianness": 1, s: 1, serial: 1,
    k: 0, skeleton: 0, "discard-comments": 0, "discard-pictures": 0, a: 1, artist: 1,
    t: 1, title: 1, l: 1, album: 1, d: 1, date: 1, G: 1, genre: 1, N: 1, tracknum: 1,
    c: 1, comment: 1, "comment-file": 1, "picture": 1, "downmix": 0, "resample": 1,
    "advanced-encode-option": 1, "utf8": 0, "quiet": 0, Q: 0, "name-remove": 1,
    "name-replace": 1, "output-dir": 1, "name-template": 1 }, ["o", "output"], "ogg"),
  oggdec: mdOptionDerived({ o: 1, output: 1, b: 1, bits: 1, e: 1, endianness: 1,
    R: 1, rate: 1, s: 1, sign: 1, Q: 0, quiet: 0 }, ["o", "output"], "wav"),
  vorbiscomment: mdVorbiscomment,
  opustags: mdTagEdit({ o: 1, output: 1, set: 1, add: 1, delete: 1, "delete-all": 0,
    i: 0, "in-place": 0, quiet: 0, q: 0, "set-cover": 1, "delete-cover": 0 },
    ["i", "in-place"], ["o", "output"]),
  faac: mdOptionDerived({ o: 1, output: 1, b: 1, bitrate: 1, q: 1, quality: 1,
    cutoff: 1, tns: 0, ms: 0, artist: 1, title: 1, album: 1, year: 1, genre: 1,
    track: 1, comment: 1, "cover-art": 1, "mpeg-version": 1, "obj-type": 1,
    "shortctl": 1, "bandwidth": 1, "pns": 1, "ipf": 0, "no-midside": 0, "joint": 1,
    "raw": 0, "raw-channels": 1, "raw-rate": 1, "raw-bits": 1, "ignorelength": 0,
    "quiet": 0, "verbose": 0, "overwrite": 0, "no-overwrite": 0 }, ["o", "output"], "aac"),
  fdkaac: mdOption({ o: 1, output: 1, b: 1, bitrate: 1, p: 1, profile: 1, bandwidth: 1,
    afterburner: 0, artist: 1, title: 1, album: 1, year: 1, genre: 1, track: 1,
    comment: 1, "cover-art": 1, "raw": 0, "raw-channels": 1, "raw-rate": 1,
    "raw-bits": 1, "ignorelength": 0, "quiet": 0, "verbose": 0, "overwrite": 0,
    "no-overwrite": 0, "lowdelay": 1, "sbr-ratio": 1, "transport-format": 1,
    "header-period": 1, "gapless-mode": 1 }, ["o", "output"]),
  mpg123: mdOption({ w: 1, wav: 1, r: 1, rate: 1, b: 1, buffer: 1, timeout: 1,
    preload: 1, verbose: 0, v: 0, quiet: 0, q: 0, stdout: 0, s: 0, test: 0, t: 0,
    list: 1, "listentry": 1, "title": 0, "longtag": 0, "cpu": 1, "reopen": 0,
    "continue": 0, "skip": 1, "frames": 1, n: 1, "gain": 1, f: 1, "pitch": 1,
    "doublespeed": 0, d: 0, "halfspeed": 0, h: 0, "8bit": 0, "4bit": 0, "2to1": 0,
    "mono": 0, m: 0, "left": 0, "right": 0, "mix": 0, "stereo": 0, "channel": 1,
    "equalizer": 1, E: 1, "gapless": 0, "no-gapless": 0, "resync": 0, "check": 0,
    "no-icy": 0, "icy-interval": 1, "shoutcast": 0, "auth": 1, "proxy": 1,
     "output": 1, o: 1, "devbuffer": 1, "audio-device": 1, a: 1,
    "audiodevice": 1, "driver": 1,   "fuzzy": 0,
    "no-fuzzy": 0, "seekindex": 1, "index-size": 1, "preframes": 1, "streamdump": 1,
    "record": 1, "fifo": 1, R: 0, "remote": 0, C: 0, "control": 0, "term-control": 0,
    "aggressive": 0, "force-rate": 1, "force-stereo": 0, "force-8bit": 0,
    "force-float": 0, "encoding": 1, "output-encoding": 1, "float": 0, "int": 0,
    "scale": 1, "rva": 1, "keep-open": 0, "loop": 1, "shuffle": 0, z: 0,
    "random": 0, Z: 0, "no-random": 0, "smooth": 0, "limit": 1, "cache": 1 },
    ["w", "wav", "streamdump", "record"]),
  mpg321: mdOption({ w: 1, wav: 1, r: 1, rate: 1, b: 1, buffer: 1, verbose: 0, v: 0,
    quiet: 0, q: 0, stdout: 0, s: 0, test: 0, t: 0, list: 1, gain: 1, pitch: 1,
    mono: 0, m: 0, stereo: 0, channel: 1, equalizer: 1, E: 1, loop: 1, shuffle: 0,
    z: 0, random: 0, Z: 0, "audio-device": 1, a: 1, driver: 1, output: 1, o: 1 },
    ["w", "wav"]),
  "sndfile-convert": mdOperand(1, { endian: 1, normalize: 0, "no-normalize": 0,
    pcmu8: 0, pcms8: 0, pcm16: 0, pcm24: 0, pcm32: 0, float: 0, double: 0,
    ulaw: 0, alaw: 0, ima_adpcm: 0, ms_adpcm: 0, gsm610: 0, vox_adpcm: 0,
    g721_32: 0, g723_24: 0, g723_40: 0, dwvw12: 0, dwvw16: 0, dwvw24: 0,
    dpcm8: 0, dpcm16: 0, vorbis: 0, opus: 0, "compression-level": 1, "bitrate-mode": 1 }),
  timidity: mdOption({ o: 1, output: 1, O: 1, A: 1, EF: 1, a: 0, "anti-alias": 0,
    B: 1, buffer: 1, c: 1, config: 1, C: 1, control: 1, D: 1, drumset: 1, e: 0,
    evil: 0, f: 0, fast: 0, F: 0, "fast-decay": 0, g: 1, spectrogram: 1, G: 1,
    gain: 1, i: 1, interface: 1, I: 1, "ext": 1, j: 0, realtime: 0, k: 1,
    voice: 1, K: 1, key: 1, l: 0, loop: 0, L: 1, path: 1, m: 1, mono: 1,
    M: 1, "mute": 1, n: 1, "noisy": 1, N: 1, "channel": 1, p: 1, polyphony: 1,
    P: 1, preset: 1, Q: 1, quiet: 1, r: 1, random: 1, R: 1, reverb: 1, s: 1,
    sampling: 1, S: 1, cache: 1, t: 1, tempo: 1, T: 1, adjust: 1, U: 0, unload: 0,
    v: 0, verbose: 0, V: 1, volume: 1, w: 1, "wave": 1, W: 1, "wheel": 1,
    x: 1, config_string: 1, Z: 1, "freq-table": 1, "output-24bit": 0,
    "output-32bit": 0, "output-float": 0, "output-stereo": 0, "output-mono": 0,
    "output-signed": 0, "output-unsigned": 0, "output-linear": 0, "output-ulaw": 0,
    "output-alaw": 0, "resample": 1, "envelope": 1, "polyphony-reduction": 0,
    "drum-power": 1, "voice-queue": 1, "no-voice-queue": 0, "buffer-fragments": 1,
    "sequencer-ports": 1, "sequencer-queue": 1, "realtime-priority": 1,
    "background": 0, "daemon": 0, "signal": 1, }, ["o", "output"]),
  fluidsynth: mdOption({ F: 1, "fast-render": 1, a: 1, "audio-driver": 1, m: 1,
    "midi-driver": 1, g: 1, gain: 1, r: 1, "sample-rate": 1, c: 1, "audio-bufcount": 1,
    z: 1, "audio-bufsize": 1, shell: 0, i: 0, "no-shell": 0, n: 0, "no-midi-in": 0,
    s: 0, server: 0, p: 1, port: 1, o: 1, option: 1, v: 0, verbose: 0, q: 0,
    quiet: 0, d: 0, dump: 0, f: 1, "load-config": 1, "disable-lash": 0,
    "connect-jack-outputs": 0, "audio-channels": 1, "midi-channels": 1,
    "polyphony": 1, "chorus": 1, "reverb": 1, "sysex": 0, "bank-select": 1 },
    ["F", "fast-render"]),
  csound: mdOption({ o: 1, output: 1, O: 1, logfile: 1, W: 0, A: 0, format: 1,
    orc: 1, sco: 1, score: 1, tempo: 1, "sample-rate": 1, r: 1, "control-rate": 1,
    k: 1, "ksmps": 1, b: 1, B: 1, "buffer": 1, "hardware-buffer": 1, "dac": 1,
    "adc": 1, "midi-device": 1, M: 1, "midi-file": 1, F: 1, "midi-velocity": 1,
    "midi-velocity-amp": 1, "midi-key": 1, "midi-key-cps": 1, "midi-key-oct": 1,
    "midi-key-pch": 1, "midi-velocity-amp2": 1, "limiter": 1, "limiter-threshold": 1,
    "realtime": 0, "no-realtime": 0, "daemon": 0, "no-daemon": 0, "udp": 1,
    "udp-console": 1, "udp-echo": 0, "udp-mirror-console": 0, "sched": 1,
    "sched-verbose2": 1 },
    ["o", "output"], { extraNames: ["O", "logfile"] }),
  arecord: mdOperand(0, { d: 1, duration: 1, f: 1, format: 1, r: 1, rate: 1, c: 1,
    channels: 1, D: 1, device: 1, t: 1, "file-type": 1, "max-file-time": 1,
    "use-strftime": 0, "process-id-file": 1, "separate-channels": 0, "fatal-errors": 0,
    "disable-resample": 0, "disable-channels": 0, "disable-format": 0,
    "disable-softvol": 0, "test-position": 0, "test-nowait": 0, "start-delay": 1,
    "stop-delay": 1, "avail-min": 1, "buffer-size": 1, "period-size": 1,
    "buffer-time": 1, "period-time": 1, "no-wait": 0, quiet: 0, q: 0, verbose: 0, v: 0,
    "mmap": 0, M: 0, "nonblock": 0, N: 0, "interleaved": 0, I: 0, "dump-hw-params": 0,
    "vumeter": 1, V: 1, "chmap": 1, "disable-file": 0, "force-file": 0 }),
  parecord: mdOperand(0, { rate: 1, channels: 1, format: 1, device: 1, d: 1,
    "latency-msec": 1, "process-time-msec": 1, "fragment-size-msec": 1,
    "channel-map": 1, volume: 1, raw: 0, verbose: 0, v: 0, "monitor-stream": 1,
    "no-remap": 0, "no-remix": 0, "fix-format": 0, "fix-rate": 0, "fix-channels": 0,
    "no-move": 0, "variable-rate": 0, "early-requests": 0, "fail": 0,
    "property": 1, "client-name": 1, "stream-name": 1 }),
  "pw-record": mdOperand(0, { rate: 1, channels: 1, format: 1, target: 1, volume: 1,
    quality: 1, latency: 1, "channel-map": 1, verbose: 0, v: 0, remote: 1,
    "media-type": 1, "media-category": 1, "media-role": 1, props: 1, config: 1 }),
  espeak: mdOption({ w: 1, v: 1, voice: 1, s: 1, speed: 1, p: 1, pitch: 1, a: 1,
    amplitude: 1, g: 1, gap: 1, l: 1, line: 1, k: 1, capitals: 1, f: 1, file: 1,
    stdout: 0, stdin: 0, path: 1, compile: 1, "compile-mbrola": 1, "compile-debug": 1,
    "sep": 1, "punct": 1, "split": 1, "ipa": 1, "phonout": 1, "pho": 0, "xml": 0,
    "mb": 0, "q": 0, "quiet": 0, "version": 0, "voices": 1, "test": 0, "config": 1 },
    ["w"], { silentFlags: ["stdout"] }),
  "espeak-ng": mdOption({ w: 1, v: 1, voice: 1, s: 1, speed: 1, p: 1, pitch: 1,
    a: 1, amplitude: 1, g: 1, gap: 1, l: 1, line: 1, k: 1, capitals: 1, f: 1,
    file: 1, stdout: 0, stdin: 0, path: 1, compile: 1, "compile-mbrola": 1,
    "compile-debug": 1, sep: 1, punct: 1, split: 1, ipa: 1, phonout: 1, pho: 0,
    xml: 0, mb: 0, q: 0, quiet: 0, version: 0, voices: 1, test: 0, config: 1,
    "dictmin": 0, "compile-phonemes": 1,  "list-voices": 1 },
    ["w"], { silentFlags: ["stdout"] }),
  flite: mdOption({ o: 1, output: 1, t: 1, text: 1, voice: 1, v: 1, setf: 1,
    ssml: 0, lv: 0, "list-voices": 0, "help": 0, "version": 0, "verbose": 0,
    "quiet": 0, "play": 0, "dump": 0, "dump-wav": 0, "dump-ulaw": 0, "dump-alaw": 0,
    "dump-s16": 0, "dump-u8": 0, "dump-s8": 0, "dump-float": 0, "dump-double": 0 },
    ["o", "output"], { defaultFile: (operands) => operands[1] }),
  pico2wave: mdOption({ w: 1, wave: 1, l: 1, lang: 1 }, ["w", "wave"]),
  say: mdOption({ o: 1, "output-file": 1, v: 1, voice: 1, r: 1, rate: 1, f: 1,
    "input-file": 1, "data-format": 1, channels: 1, "bit-rate": 1, quality: 1,
    interactive: 1, progress: 0, "audio-device": 1, a: 1, "network-send": 1,
    n: 1, "file-format": 1,   },
    ["o", "output-file"]),
  "gtts-cli": mdOption({ o: 1, output: 1, l: 1, lang: 1, tld: 1, slow: 0, file: 1,
    f: 1, debug: 0, all: 0, "nocheck": 0, "timeout": 1, "proxy": 1, "retries": 1 },
    ["o", "output"]),
  piper: mdOption({ f: 1, output_file: 1, "output-file": 1, "output-dir": 1,
    output_dir: 1, m: 1, model: 1, c: 1, config: 1, s: 1, speaker: 1,
    "length-scale": 1, "noise-scale": 1, "noise-w": 1, "sentence-silence": 1,
    "output-raw": 0, "json-input": 0, debug: 0, "data-dir": 1, "download-dir": 1,
    "voice": 1, "update-voices": 0, "list-voices": 0, "espeak-ng-data": 1 },
    ["f", "output_file", "output-file", "output-dir", "output_dir"]),
  eyeD3: mdTagEdit({ a: 1, artist: 1, A: 1, album: 1, t: 1, title: 1, n: 1, track: 1,
    G: 1, genre: 1, Y: 1, year: 1, "recording-date": 1, composer: 1, lyrics: 1,
    "remove-all": 0, "remove-images": 0, "add-image": 1, "to-v2.4": 0, "to-v1.1": 0,
    "to-v2.3": 0, "write-images": 1, "preserve-file-times": 0, "no-preserve-file-times": 0,
    "force-update": 0, "encoding": 1, "bpm": 1, "publisher": 1, "copyright": 1,
    "encoded-by": 1, "original-artist": 1, "album-artist": 1, "disc-num": 1,
    "play-count": 1, "popularity": 1, "unique-file-id": 1, "user-text-frame": 1,
    "text-frame": 1, "url-frame": 1, "comment": 1, "remove-comment": 1,
    "remove-lyrics": 0, "remove-object": 1, "remove-frame": 1, "rename": 1,
    "plugin": 1, P: 1, "list-plugins": 0, Q: 0,
    "verbose": 0, "version": 0, "help": 0, "recursive": 0, r: 0, "allow-same-file": 0 },
    ["a", "artist", "A", "album", "t", "title", "n", "track", "G", "genre", "Y", "year",
      "recording-date", "composer", "lyrics", "remove-all", "remove-images", "add-image",
      "to-v2.4", "to-v1.1", "to-v2.3", "bpm", "publisher", "copyright", "encoded-by",
      "original-artist", "album-artist", "disc-num", "play-count", "comment"],
    ["write-images"]),
  id3v2: mdTagEdit({ a: 1, artist: 1, A: 1, album: 1, t: 1, song: 1, T: 1, track: 1,
    g: 1, genre: 1, y: 1, year: 1, c: 1, comment: 1, "delete-all": 0, D: 0,
    delete: 1, list: 0, l: 0, R: 0, "list-genres": 0, L: 0, "list-frames": 0,
    "convert": 0, C: 0, "remove-frame": 1, "frame": 1, "id3v1-only": 0,
    "id3v2-only": 0, "space-id3v1": 0, "pad-id3v2": 0, "pad-id3v2-size": 1,
    "genre-list": 0, "longhelp": 0, "license": 0, "version": 0, "help": 0 },
    ["a", "artist", "A", "album", "t", "song", "T", "track", "g", "genre", "y", "year",
      "c", "comment", "delete-all", "D", "delete", "remove-frame", "frame", "convert", "C"]),
  "kid3-cli": mdKid3,

  magick: mdMagick,
  convert: mdMagickLast,
  mogrify: mdMogrify,
  composite: mdMagickLast,
  montage: mdMagickLast,
  compare: mdMagickLast,
  import: mdOperand(-1, MD_MAGICK_TAKES),
  stream: mdMagickLast,
  gm: mdGm,
  vips: mdVips,
  vipsthumbnail: mdOption({ o: 1, output: 1, s: 1, size: 1, smartcrop: 1,
    "export-profile": 1, "import-profile": 1, linear: 0, "no-rotate": 0, strip: 0,
    Q: 1, q: 1, "intent": 1, "page": 1, n: 1, "dpi": 1, "fail-on": 1,
    "interpolate": 1, "background": 1, "extend": 1, "centre": 1, "interesting": 1,
    "crop": 1, "compression": 1, "band": 1 },
    ["o", "output"],
    { defaultFile: (operands) => operands[0] ? `tn_${mdStem(mdBase(operands[0]))}.jpg` : undefined }),
  cwebp: mdOption({ o: 1, q: 1, quality: 1, preset: 1, m: 1, lossless: 0,
    sharpness: 1, strong: 0, nostrong: 0, "partition-limit": 1, map: 0,
    "print-psnr": 0, "print-ssim": 0, "print-lsim": 0, d: 1, "blend-alpha": 1,
    bgcolor: 1, exact: 0, "low-memory": 0, af: 0, progress: 0, quiet: 0, short: 0,
    v: 0, version: 0, longhelp: 0, help: 0, h: 0, H: 0, mt: 0, "metadata": 1,
    "partition_limit": 1, "print_psnr": 0, "print_ssim": 0, "print_lsim": 0,
    "blend_alpha": 1, "low_memory": 0, "use_ocl": 0, "xclbin": 1 }, ["o"]),
  dwebp: mdOption({ o: 1, mt: 0, crop: 4, resize: 2, flip: 0, alpha: 0, noalpha: 0,
    ppm: 0, pam: 0, bmp: 0, tiff: 0, yuv: 0, pgm: 0, metadata: 1, v: 0, quiet: 0,
    "print_ssim": 0, "print_lsim": 0, "blend_alpha": 1, "low_memory": 0 }, ["o"]),
  gif2webp: mdOption({ o: 1, q: 1, quality: 1, m: 1, lossy: 0, metadata: 1, mt: 0,
    "min-size": 0, kmin: 1, kmax: 1, f: 1, filter: 1, verbose: 0, v: 0, quiet: 0,
    "print_ssim": 0, "print_lsim": 0, "blend_alpha": 1, "low_memory": 0 }, ["o"]),
  img2webp: mdOption({ o: 1, loop: 1, d: 1, duration: 1, lossy: 0, q: 1, quality: 1,
    m: 1, lossless: 0, exact: 0, "init-mux": 0, "min-size": 0, kmin: 1, kmax: 1,
    f: 1, filter: 1, verbose: 0, v: 0, quiet: 0, version: 0, longhelp: 0, help: 0,
    "near_lossless": 1, "partition_limit": 1, "print_psnr": 0, "print_ssim": 0,
    "print_lsim": 0, "blend_alpha": 1, "low_memory": 0, "mixed": 0, "sharp_yuv": 0,
    "sharp-yuv": 0, "metadata": 1, "segments": 1, "sns": 1, "pass": 1, "size": 1,
    "print-psnr": 0, "print-ssim": 0, "print-lsim": 0, "blend-alpha": 1,
    "bgcolor": 1, "low-memory": 0, "af": 0, "progress": 0, "short": 0, "mt": 0 }, ["o"]),
  webpmux: mdOption({ o: 1, set: 2, get: 1, strip: 1, frame: 1, loop: 1, bgcolor: 1,
    "print_psnr": 0, "print_ssim": 0, "print_lsim": 0, "blend_alpha": 1,
    "low_memory": 0, "metadata": 1, "segments": 1, "sns": 1, "pass": 1, "size": 1,
    "print-psnr": 0, "print-ssim": 0, "print-lsim": 0, "blend-alpha": 1,
    "low-memory": 0, "af": 0, "progress": 0, "short": 0, "mt": 0, "q": 1,
    "quality": 1, "m": 1, "lossless": 0, "exact": 0, "verbose": 0, "v": 0,
    "quiet": 0, "f": 1, "filter": 1, "lossy": 0, "min-size": 0, "kmin": 1, "kmax": 1 },
    ["o"], { silentFlags: ["info"] }),
  avifenc: mdOperand(1, { min: 1, max: 1, a: 1, codec: 1, s: 1, speed: 1, j: 1,
    jobs: 1, d: 1, depth: 1, y: 1, sharpyuv: 0, premultiply: 0, "ignore-exif": 0,
    "ignore-xmp": 0, lossless: 0, q: 1, quality: 1, tilerowslog2: 1, tilecolslog2: 1,
    "matrix-coefficients": 1, "colour-primaries": 1, "transfer-characteristics": 1,
    "target-icc": 1 }),
  avifdec: mdOperand(1, { j: 1, jobs: 1, info: 0, "ignore-exif": 0, "ignore-xmp": 0,
    "cicp": 1, "nclx": 1, "range": 1, "matrix-coefficients": 1, "colour-primaries": 1,
    "transfer-characteristics": 1, "full-range": 0, "limited-range": 0, "yuv": 1,
    "target-icc": 1 },
    { silentFlags: ["info"] }),
  "heif-convert": mdOperand(1, { q: 1, quality: 1, "bit-depth": 1, "with-aux": 0,
    "with-thumbnail": 0, "skip-transformations": 0, "disable-limits": 0,
    "matrix-coefficients": 1, "colour-primaries": 1, "transfer-characteristics": 1,
    "target-icc": 1 }),
  "heif-enc": mdOption({ o: 1, output: 1, q: 1, quality: 1, lossless: 0, p: 1,
    plugin: 1, L: 0, "list-encoders": 0, thumb: 1, "with-aux": 0,
    "matrix-coefficients": 1, "colour-primaries": 1, "transfer-characteristics": 1,
    "target-icc": 1 },
    ["o", "output"], { defaultFile: (operands) => operands[1] }),

  cjxl: mdOperand(1, { d: 1, distance: 1, q: 1, quality: 1, e: 1, effort: 1, E: 1,
    modular: 1, progressive: 0, responsive: 1, "group-order": 1, "photon-noise": 1,
    "dec-hints": 1, x: 1, container: 1, "compress-boxes": 1, "brotli-effort": 1,
    "keep-exif": 1, strip: 0, "lossless-jpeg": 1, "allow-expert-options": 0,
    "num-threads": 1, quiet: 0, verbose: 0, "override-bitdepth": 1, "faster-decoding": 1,
    "resampling": 1, "already-downsampled": 0, "upsampling-mode": 1, "epf": 1,
    "gaborish": 1, "iterations": 1, "patch-size": 1, "color-transform": 1 }),
  djxl: mdOperand(1, { "num-threads": 1, "allow-expert-options": 0, "display-nits": 1,
    "color-space": 1, quiet: 0, verbose: 0, icc_out: 1, "jpeg-quality": 1,
    "bits-per-sample": 1, "downsampling": 1, "allow-partial-files": 0 }),
  cjpeg: mdOption({ outfile: 1, quality: 1, grayscale: 0, optimize: 0, progressive: 0,
    targa: 0, rgb: 0, restart: 1, smooth: 1, maxmemory: 1, memdst: 0, verbose: 0,
    version: 0, arith: 0, "sample": 1, "qtables": 1, "qslots": 1, "scans": 1,
    "dc-scan-opt": 1, "tune": 1, "rgb1": 0 }, ["outfile"]),
  djpeg: mdOption({ outfile: 1, colors: 1, fast: 0, grayscale: 0, scale: 1, ppm: 0,
    pnm: 0, gif: 0, bmp: 0, targa: 0, rle: 0, dct: 1, dither: 1, maxmemory: 1,
    verbose: 0, version: 0, arith: 0, "nosmooth": 0, "onepass": 0, "twopass": 0 },
    ["outfile"]),
  jpegtran: mdOption({ outfile: 1, copy: 1, optimize: 0, progressive: 0, perfect: 0,
    trim: 0, crop: 1, rotate: 1, flip: 1, transpose: 0, transverse: 0, grayscale: 0,
    restart: 1, arithmetic: 0, scan: 1, verbose: 0, version: 0, arith: 0,
    "maxmemory": 1, "memdst": 0, "rgb": 0, "rgb1": 0 }, ["outfile"]),
  pngquant: mdPngquant,
  optipng: mdBatch({ o: 1, backup: 0, clobber: 0, fix: 0, force: 0, f: 0, full: 0,
    simulate: 0, quiet: 0, v: 0, verbose: 0, preserve: 0, p: 0, dir: 1, out: 1,
    log: 1, nb: 0, nc: 0, np: 0, nz: 0, "strip": 1, "snip": 0, "zs": 1, "zc": 1,
    "zm": 1, "zw": 1, "i": 1, "interlace": 1, "bit-depth": 1, "color-type": 1 },
    ["dir"], ["out"], ["simulate"]),
  pngcrush: mdPngcrush,
  zopflipng: mdOperand(1, { y: 0, m: 0, lossy_transparent: 0, lossy_8bit: 0,
    iterations: 1, filters: 1, keepchunks: 1, verbose: 0, q: 0, "always_zopflify": 0 }),
  oxipng: mdBatch({ o: 1, opt: 1, dir: 1, out: 1, fix: 0, force: 0, preserve: 0,
    p: 0, quiet: 0, q: 0, verbose: 0, v: 0, recursive: 0, r: 0, strip: 1, alpha: 0,
    a: 0, interlace: 1, i: 1, scale: 1, backoff: 0, error: 0, check: 0, c: 0,
    pretend: 0, "nc": 0, "nb": 0, "np": 0, "nz": 0, "zs": 1, "zc": 1, "zm": 1,
    "zw": 1, "f": 1, "filter": 1, "fast": 0, "threads": 1, "timeout": 1,
    "max-size": 1, "bit-depth": 1, "color-type": 1, "palette": 1 },
    ["dir"], ["out"], ["check", "pretend"]),
  jpegoptim: mdBatch({ d: 1, dest: 1, m: 1, max: 1, S: 1, size: 1, T: 1, threshold: 1,
    "strip-all": 0, "strip-com": 0, "strip-exif": 0, "strip-iptc": 0, "strip-icc": 0,
    "strip-xmp": 0, "all-progressive": 0, "all-normal": 0, force: 0, f: 0,
    overwrite: 0, o: 0, preserve: 0, p: 0, "preserve-perms": 0, totals: 0, t: 0,
    verbose: 0, v: 0, quiet: 0, q: 0, noaction: 0, n: 0, stdin: 0, stdout: 0,
    "retry": 0, "workers": 1, "csv": 0, "keep-icc": 0, "keep-exif": 0, "keep-iptc": 0,
    "keep-xmp": 0, "keep-com": 0 }, ["d", "dest"], [], ["noaction", "n", "stdout"]),
  gifsicle: mdGifsicle,
  gifski: mdOption({ o: 1, output: 1, fps: 1, quality: 1, width: 1, height: 1,
    repeat: 1, fast: 0, "motion-quality": 1, "lossy-quality": 1, once: 0, extra: 0,
    "resize-method": 1, "max-width": 1, "max-height": 1, "min-width": 1,
    "min-height": 1, "crop": 1, "pad": 1, "background": 1, "foreground": 1,
    "matte": 1, "transparent": 1, "dither": 1, "palette": 1, "colors": 1,
    "threads": 1, "verbose": 0, "quiet": 0, "progress": 0, "no-progress": 0 },
    ["o", "output"]),
  "rsvg-convert": mdOption({ o: 1, output: 1, w: 1, width: 1, h: 1, height: 1,
    f: 1, format: 1, b: 1, "background-color": 1, zoom: 1, z: 1, "x-zoom": 1,
    "y-zoom": 1, "dpi-x": 1, "dpi-y": 1, "keep-image-data": 0, unlimited: 0,
    "stylesheet": 1, "base-uri": 1, "background": 1, "dpi": 1, 
        
       }, ["o", "output"]),
  inkscape: mdInkscape,
  resvg: mdOperand(1, { width: 1, height: 1, zoom: 1, dpi: 1, background: 1,
    "fit-to": 1, "resources-dir": 1, "font-family": 1, "font-size": 1,
    "serif-family": 1, "sans-serif-family": 1, "monospace-family": 1,
    "use-fonts-dir": 1, "use-font-file": 1, "skip-system-fonts": 0, stylesheet: 1,
    "languages": 1, "shape-rendering": 1, "text-rendering": 1, "image-rendering": 1,
    "query-all": 0, "query-id": 1, "export-id": 1, "export-area": 1,
    "export-area-drawing": 0, "export-area-page": 0, "export-area-snap": 0 }),
  cairosvg: mdOption({ o: 1, output: 1, f: 1, format: 1, W: 1, "output-width": 1,
    H: 1, "output-height": 1, scale: 1, s: 1, dpi: 1, "background-color": 1, b: 1,
    "parent-width": 1, "parent-height": 1, url: 1, "negate-colors": 0,
    "invert-images": 0, "unsafe": 0, "stylesheet": 1, "font-family": 1,
    "font-size": 1, "serif-family": 1, "sans-serif-family": 1, "monospace-family": 1 },
    ["o", "output"]),
  svgo: mdSvgo,
  potrace: mdOption({ o: 1, output: 1, s: 0, svg: 0, b: 1, backend: 1, eps: 0,
    ps: 0, pdf: 0, dxf: 0, geojson: 0, pgm: 0, gimppath: 0, x: 1, width: 1, y: 1,
    height: 1, r: 1, resolution: 1, scale: 1, W: 1, H: 1, rotate: 1, angle: 1,
    tight: 0, flat: 0, opaque: 0, blacklevel: 1, k: 1, turnpolicy: 1, z: 1,
    alphamax: 1, opttolerance: 1, O: 1, unit: 1, longcurve: 0, debug: 1,
    progress: 0, q: 0, quiet: 0, "invert": 0,   
        
           },
    ["o", "output"]),
  autotrace: mdOption({ "output-file": 1, "input-format": 1, "output-format": 1,
    "background-color": 1, centerline: 0, "color-count": 1, "corner-always-threshold": 1,
    "corner-surround": 1, "corner-threshold": 1, "despeckle-level": 1,
    "despeckle-tightness": 1, "error-threshold": 1, "filter-iterations": 1,
    "line-reversion-threshold": 1, "line-threshold": 1, "preserve-width": 0,
    "remove-adjacent-corners": 0, silent: 0, "tangent-surround": 1, version: 0,
    "output": 1, "input": 1,     "help": 0 },
    ["output-file"]),
  vtracer: mdOption({ output: 1, o: 1, input: 1, i: 1, colormode: 1, hierarchical: 1,
    mode: 1, "filter-speckle": 1, "color-precision": 1, "gradient-step": 1,
    "corner-threshold": 1, "segment-length": 1, "splice-threshold": 1,
    "path-precision": 1,     "help": 0 },
    ["output", "o"]),
  dcraw: mdDcraw,
  "darktable-cli": mdOperand(1, { width: 1, height: 1, hq: 1, "apply-custom-presets": 1,
    style: 1, "style-overwrite": 0, core: 0, configdir: 1, cachedir: 1, tmpdir: 1,
    library: 1, noiseprofiles: 1, luacmd: 1, verbose: 0, version: 0, 
      }),
  "rawtherapee-cli": mdOption({ o: 1, O: 1, output: 1, p: 1, profile: 1, s: 1,
    sidecar: 1, q: 1, quality: 1, j: 1, js: 1, t: 1, compression: 1, b: 1, bits: 1,
    f: 0, "fast-export": 0, Y: 0, overwrite: 0, a: 0, "auto-exposure": 0, d: 0,
    verbose: 0, v: 0, h: 0, help: 0,     "core": 0 },
    ["o", "O", "output"]),
  gmic: mdOption({ output: 1, o: 1, input: 1, i: 1, display: 1, verbose: 1, v: 1,
    debug: 0, version: 0, help: 1,     "tmpdir": 1 },
    ["output", "o"]),
  nconvert: mdTagEdit({ o: 1, out: 1, overwrite: 0, D: 0, quiet: 0, verbose: 0,
    resize: 2, ratio: 0, keepfiledate: 0, keepcspace: 0, c: 1, colors: 1, q: 1,
    quality: 1, bgcolor: 3, crop: 4, rotate: 1, flip: 1, "width": 1, "height": 1,
    "tmpdir": 1 }, ["overwrite"], ["o"]),
  sips: mdSips,
  qlmanage: mdQlmanage,
  exiftool: mdExiftool,
  exiv2: mdTagEdit({ M: 1, m: 1, e: 1, r: 1, extract: 1, rename: 1, print: 1, p: 1,
    grep: 1, g: 1, key: 1, K: 1, comment: 1, c: 1, insert: 1, i: 1, delete: 1, d: 1,
    target: 1, l: 1, verbose: 0, v: 0, force: 0, f: 0, keep: 0, k: 0, timestamp: 0,
    t: 0, adjust: 1, a: 1, version: 0,     "cachedir": 1, "tmpdir": 1 }, ["M", "m", "c", "comment", "d", "delete"]),
  jhead: mdTagEdit({ autorot: 0, ft: 0, de: 0, purejpg: 0, tr: 1, cl: 1, ci: 1,
    cs: 1, te: 1, nf: 1, exifmap: 0, dc: 0, di: 0, ds: 0, dt: 0, du: 0, da: 0,
    "tmpdir": 1 }, ["autorot", "ft", "de", "purejpg", "tr", "cl", "ci", "cs", "te"]),
  screencapture: mdOperand(0, { t: 1, type: 1, R: 1, T: 1, delay: 1, i: 0, w: 0,
    s: 0, c: 0, C: 0, m: 0, M: 0, o: 0, P: 0, S: 0, W: 0, x: 0, u: 0, a: 0, l: 1,
    window: 1,     "cachedir": 1, "tmpdir": 1 }),
  scrot: mdOperand(0, { d: 1, delay: 1, c: 0, count: 0, s: 0, select: 0, u: 0,
    focused: 0, m: 0, multidisp: 0, q: 1, quality: 1, t: 1, thumb: 1, e: 1,
    exec: 1, z: 0, silent: 0, k: 0, stack: 0, a: 1, autoselect: 1, l: 1, line: 1,
    p: 0, pointer: 0, b: 0, border: 0, f: 0, freeze: 0, "width": 1, "height": 1,
    "tmpdir": 1 }),
  grim: mdOperand(0, { g: 1, geometry: 1, o: 1, output: 1, t: 1, type: 1, q: 1,
    quality: 1, l: 1, level: 1, c: 0, cursor: 0, s: 1, scale: 1, "width": 1,
    "tmpdir": 1 }),
  maim: mdOperand(0, { g: 1, geometry: 1, s: 0, select: 0, d: 1, delay: 1, u: 0,
    hidecursor: 0, m: 1, mask: 1, c: 1, color: 1, b: 1, bordersize: 1, n: 1,
    nodecorations: 1, o: 0, opengl: 0, q: 1, quality: 1, t: 1, tolerance: 1, x: 1,
    format: 1,     "tmpdir": 1 }),
  "gnome-screenshot": mdOption({ f: 1, file: 1, a: 0, area: 0, w: 0, window: 0,
    d: 1, delay: 1, e: 1, effect: 1, i: 0, interactive: 0, B: 0, "include-border": 0,
    p: 0, "include-pointer": 0,     "cachedir": 1, "tmpdir": 1 }, ["f", "file"]),
  spectacle: mdOption({ o: 1, output: 1, r: 0, region: 0, f: 0, fullscreen: 0,
    a: 0, activewindow: 0, c: 0, current: 0, m: 0, monitor: 0, b: 0, background: 0,
    n: 0, nonotify: 0, d: 1, delay: 1, s: 0, pointer: 0, e: 0, edit: 0, "width": 1,
    "tmpdir": 1 }, ["o", "output"]),
  flameshot: mdOption({ p: 1, path: 1, c: 0, clipboard: 0, d: 1, delay: 1, n: 1,
    number: 1, r: 0, raw: 0,     "cachedir": 1, "tmpdir": 1 }, ["p", "path"]),
  shutter: mdOption({ o: 1, output: 1, s: 0, select: 0, f: 0, full: 0, w: 1,
    window: 1, d: 1, delay: 1, e: 0, "exit-after-capture": 0, min_at_startup: 0,
    "tmpdir": 1 }, ["o", "output"]),
  "wf-recorder": mdOption({ f: 1, file: 1, g: 1, geometry: 1, o: 1, output: 1,
    c: 1, codec: 1, C: 1, "codec-param": 1, p: 1, "pixel-format": 1, r: 1,
    framerate: 1, a: 1, audio: 1, device: 1, D: 0, damage: 0, b: 1, buffer: 1,
    filter: 1,     "cachedir": 1, "tmpdir": 1 }, ["f", "file"]),
  "gpu-screen-recorder": mdOption({ o: 1, output: 1, w: 1, window: 1, f: 1, fps: 1,
    a: 1, audio: 1, c: 1, container: 1, k: 1, codec: 1, q: 1, quality: 1, r: 1,
    replay: 1, cr: 1, region: 1, df: 1, "framerate-mode": 1, v: 0, verbose: 0,
    "tmpdir": 1 }, ["o", "output"]),
  recordmydesktop: mdOption({ o: 1, output: 1, x: 1, y: 1, width: 1, height: 1,
    windowid: 1, fps: 1, channels: 1, freq: 1, "buffer-size": 1, "ring-buffer-size": 1,
    device: 1, v_bitrate: 1, v_quality: 1, s_quality: 1, delay: 1, "no-sound": 0,
    "no-cursor": 0, "no-frame": 0, "full-shots": 0, "quick-subsampling": 0,
    overwrite: 0, "pause-shortcut": 1, "stop-shortcut": 1, "on-the-fly-encoding": 0,
    workdir: 1,     "tmpdir": 1 }, ["o", "output"], { defaultFile: "out.ogv" }),
  "byzanz-record": mdOperand(0, { d: 1, duration: 1, x: 1, y: 1, w: 1, width: 1,
    h: 1, height: 1, c: 0, cursor: 0, a: 0, audio: 0, delay: 1, exec: 1, verbose: 0,
    "tmpdir": 1 }),
  asciinema: mdSub({ rec: mdOperand(0, { overwrite: 0, append: 0, "idle-time-limit": 1,
    i: 1, title: 1, t: 1, command: 1, c: 1, env: 1, cols: 1, rows: 1, raw: 0,
    quiet: 0, q: 0, return: 0, stdin: 0, headless: 0, "output-format": 1,
    "tmpdir": 1 }) }),
  agg: mdOperand(1, { speed: 1, cols: 1, rows: 1, "font-family": 1, "font-size": 1,
    "line-height": 1, theme: 1, "idle-time-limit": 1, "last-frame-duration": 1,
    renderer: 1, select: 1,     "cachedir": 1, "tmpdir": 1 }),
  termtosvg: mdOperand(0, { c: 1, command: 1, g: 1, geometry: 1, t: 1, template: 1,
    m: 1, "min-frame-duration": 1, M: 1, "max-frame-duration": 1, l: 1,
    "loop-delay": 1, s: 0, "still-frames": 0,     "tmpdir": 1 }),

  blender: mdBlender,
  openscad: mdOption({ o: 1, output: 1, "export-format": 1, D: 1, imgsize: 1,
    camera: 1, projection: 1, colorscheme: 1, render: 0, preview: 0, animate: 1,
    csglimit: 1, quiet: 0, q: 0, hardwarnings: 0, "check-parameters": 1,
    "check-parameter-ranges": 1, summary: 1, backend: 1, enable: 1, info: 0 },
    ["o", "output"]),
  povray: mdPovray,
  synfig: mdOption({ o: 1, output: 1, t: 1, target: 1, time: 1, fps: 1,
    "begin-time": 1, "end-time": 1, dpi: 1, antialias: 1, quality: 1, verbose: 1,
    threads: 1, "canvas-info": 1, append: 1, workarea: 0, info: 0 }, ["o", "output"]),
  krita: mdOption({ "export-filename": 1, "export-pdf": 1, export: 0,
    "export-sequence": 0, nosplash: 0, canvasonly: 0, fullscreen: 0, workspace: 1,
    session: 1, template: 1 }, ["export-filename", "export-pdf"]),
  aseprite: mdOption({ "save-as": 1, sheet: 1, data: 1, b: 0, batch: 0, format: 1,
    scale: 1, trim: 0, "ignore-empty": 0, "sheet-type": 1, "sheet-width": 1,
    "sheet-height": 1, "sheet-pack": 0, "sheet-padding": 1, "shape-padding": 1,
    "border-padding": 1, "inner-padding": 1, extrude: 0, "merge-duplicates": 0,
    "split-layers": 0, "split-tags": 0, "split-slices": 0, layer: 1,
    "ignore-layer": 1, tag: 1, "frame-range": 1, "filename-format": 1,
    "list-layers": 0, "list-tags": 0, "list-slices": 0, "all-layers": 0,
    oneframe: 0, verbose: 0 }, ["save-as", "sheet", "data"]),
  assimp: mdSub({ export: mdOperand(1, { f: 1, format: 1, pp: 1, "post-process": 1 }) }),
  meshlabserver: mdOption({ o: 1, output: 1, i: 1, input: 1, s: 1, script: 1,
    om: 1, im: 1, server: 0 }, ["o", "output"]),
  admesh: mdOption({ "write-binary-stl": 1, "write-ascii-stl": 1, "write-off": 1,
    "write-dxf": 1, "write-vrml": 1, "write-obj": 1, near: 1, tolerance: 1,
    exact: 0, "fill-holes": 0, "remove-unconnected": 0, "normal-directions": 0,
    "normal-values": 0, "reverse-all": 0, "xy-mirror": 0, "yz-mirror": 0,
    "xz-mirror": 0, scale: 1, translate: 3, "rotate-x": 1, "rotate-y": 1,
    "rotate-z": 1 }, ["write-binary-stl", "write-ascii-stl", "write-off",
      "write-dxf", "write-vrml", "write-obj"]),
  slic3r: mdOption({ o: 1, output: 1, save: 1, load: 1, "export-gcode": 0,
    "export-stl": 0, "export-obj": 0, "export-amf": 0, "export-pov": 0,
    "export-svg": 0, datadir: 1, gui: 0, info: 0 }, ["o", "output", "save"]),
  "prusa-slicer": mdOption({ o: 1, output: 1, save: 1, load: 1, "export-gcode": 0,
    "export-stl": 0, "export-obj": 0, "export-amf": 0, "export-3mf": 0,
    "export-pov": 0, "export-svg": 0, "export-sla": 0, slice: 0, datadir: 1,
    gui: 0, info: 0, "query-printer-models": 0 }, ["o", "output", "save"]),
  curaengine: mdSub({ slice: mdOption({ o: 1, output: 1, j: 1, json: 1, l: 1,
    load: 1, s: 1, setting: 1, g: 1, search: 1, verbose: 0, v: 0, progress: 0 },
    ["o", "output"]) }),
  "orca-slicer": mdOption({ "export-3mf": 1, outputdir: 1, slice: 1,
    "load-settings": 1, "load-filaments": 1, arrange: 1, orient: 1,
    "export-slicedata": 1, datadir: 1, gui: 0, info: 0 },
    ["export-3mf", "outputdir", "export-slicedata"]),
  bambustudio: mdOption({ "export-3mf": 1, outputdir: 1, slice: 1,
    "load-settings": 1, "load-filaments": 1, arrange: 1, orient: 1,
    "export-slicedata": 1, datadir: 1, gui: 0, info: 0 },
    ["export-3mf", "outputdir", "export-slicedata"]),
  godot: mdGodot,
  godot4: mdGodot,
  "yt-dlp": mdYtDlp,
  "youtube-dl": mdYtDlp,
  streamlink: mdOption({ o: 1, output: 1, record: 1, stdout: 0, player: 1, p: 1,
    "default-stream": 1, "retry-streams": 1, "retry-max": 1,
    "stream-segment-threads": 1, "hls-live-edge": 1, "http-proxy": 1,
    "https-proxy": 1, "twitch-disable-ads": 0, locale: 1, loglevel: 1, json: 0,
    "stream-url": 0, "can-handle-url": 0, "player-args": 1, "player-fifo": 0,
    "player-http": 0, "player-passthrough": 1, "player-external-http": 0,
    "player-external-http-port": 1, "player-external-http-interface": 1,
    "ringbuffer-size": 1, "stream-timeout": 1, "stream-segment-attempts": 1,
    "stream-segment-timeout": 1, "stream-segment-queue-deadline": 1,
    "hls-start-offset": 1, "hls-duration": 1, "hls-segment-stream-data": 0,
    "hls-segment-ignore-names": 0, "hls-playlist-reload-time": 1,
    "dash-manifest-reload-attempts": 1, "ffmpeg-verbose": 0, "ffmpeg-verbose-path": 1,
    "ffmpeg-fout": 1, "ffmpeg-video-transcode": 1, "ffmpeg-audio-transcode": 1,
    "ffmpeg-copyts": 0, "ffmpeg-start-at-zero": 0, "ffmpeg-no-validation": 0 },
    ["o", "output", "record"], { silentFlags: ["stdout"] }),
  "gallery-dl": mdOption({ d: 1, destination: 1, directory: 1, D: 1, o: 1, option: 1,
    config: 1, cookies: 1, proxy: 1, range: 1, filter: 1, "chapter-filter": 1,
    "write-metadata": 0, "write-info-json": 0, "write-tags": 0, "write-pages": 0,
    "write-log": 1, "download-archive": 1, "skip": 1, "sleep": 1, "sleep-request": 1,
    "sleep-extractor": 1, "retries": 1, "http-timeout": 1, "user-agent": 1,
    "username": 1, "password": 1, "netrc": 0, "netrc-file": 1, "input-file": 1,
    i: 1, "input-file-comment": 1, "input-file-delete": 0, "input-file-append": 0,
    "no-input": 0, "no-skip": 0, "no-download": 0, simulate: 0, s: 0, "get-urls": 0,
    g: 0, "dump-json": 0, j: 0, "dump-single-json": 0, J: 0, "list-keywords": 0,
    K: 0, "list-modules": 0, "list-extractors": 0, E: 0, "list-postprocessors": 0,
    "config-ignore": 0, "config-file": 1, c: 1, "config-load": 1, "config-save": 0,
    "config-status": 0, "config-show": 0, "config-check": 0, "config-dump": 0,
    "config-export": 0, "config-import": 0, "config-reset": 0, "config-clear": 0 },
    ["d", "destination", "directory"],
    { silentFlags: ["simulate", "s", "get-urls", "g", "dump-json", "j",
      "dump-single-json", "J", "list-keywords", "K"], extraNames: ["download-archive"] }),
  ffprobe: MD_SILENT,
  ffplay: MD_SILENT,
  mediainfo: MD_SILENT,
  mkvinfo: MD_SILENT,
  webpinfo: MD_SILENT,
  jxlinfo: MD_SILENT,
  vipsheader: MD_SILENT,
  identify: MD_SILENT,
  play: MD_SILENT,
  soxi: MD_SILENT,
  aplay: MD_SILENT,
  paplay: MD_SILENT,
  "pw-play": MD_SILENT,
  "sndfile-info": MD_SILENT,
  "sndfile-play": MD_SILENT,
  exif: MD_SILENT,
  totem: MD_SILENT,
  celluloid: MD_SILENT,
  haruna: MD_SILENT,
  smplayer: MD_SILENT,
  eog: MD_SILENT,
  feh: MD_SILENT,
  ristretto: MD_SILENT,
  obs: MD_SILENT,
  gimp: MD_SILENT,
  darktable: MD_SILENT,
  rawtherapee: MD_SILENT,
  digikam: MD_SILENT,
  shotwell: MD_SILENT,
  kdenlive: MD_SILENT,
  shotcut: MD_SILENT,
  audacity: MD_SILENT,
};

/** The files a media tool in this segment writes, runner and all. */
function mediaWrites(words: string[]): string[] {
  const { words: command, extra } = mdCommand(words);
  const tool = Object.hasOwn(MD_TOOLS, command[0] ?? "") ? MD_TOOLS[command[0]!]! : undefined;
  return mdTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a media tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...mediaWrites(words)]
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
