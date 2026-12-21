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

/** One document tool's arguments read as the tool reads them. */
interface DcScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** Scan arguments past settings' values; `--out=gen/x`, `--out gen/x`, `-ogen/x`, `-out gen/x` and `--target:cs` read alike, and `--` ends the options. */
function dcScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): DcScan {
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

/** A segment's command with a delegating runner taken off its front; a package script is not a document tool. */
function dcCommand(words: string[]): { words: string[]; extra: string[] } {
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
    const modules: Record<string, string> = { sphinx: "sphinx-build", mkdocs: "mkdocs", weasyprint: "weasyprint", nbconvert: "nbconvert", jupytext: "jupytext" };
    const tool = Object.hasOwn(modules, rest[2]) ? modules[rest[2]]! : undefined;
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
const dcNamed = ({ options }: DcScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/** A file a document tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
function dcLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const dcTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(dcLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it. */
function dcSubcommand(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const dcAsking = (scan: DcScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version. */
const dcAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/clip.mp4` is `gen/clip`. */
const dcStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name. */
const dcBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const dcPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A document tool that names no file this guard can count: it only prints, checks, or opens a window. */
const DC_SILENT = (): string[] => [];

/** The file a document tool writes when an option names it, past its other settings' values. */
const dcOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[];
  defaultFile?: string | ((operands: string[]) => string | undefined);
  needsOperand?: boolean; extraNames?: string[];
} = {}) => (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, takes, new Set(options.optional ?? []));
  if (dcAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = dcNamed(scan, ...(options.extraNames ?? []));
  const rawNamed = dcNamed(scan, ...outNames);
  if (rawNamed.length) return dcTargets([...rawNamed, ...extra]);
  if (options.needsOperand && !scan.operands.length) return dcTargets(extra);
  const fallback = typeof options.defaultFile === "function"
    ? options.defaultFile(scan.operands) : options.defaultFile;
  return dcTargets([fallback, ...extra]);
};

/** The destination operand a tool writes at a fixed place among its inputs. */
const dcOperand = (index: number, takes: Record<string, number> = {}, options: { silentFlags?: string[] } = {}) =>
  (args: string[]): string[] => {
    if (dcAskingFirst(args)) return [];
    const scan = dcScan(args, takes);
    if (dcAsking(scan)) return [];
    if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
    return dcTargets([index < 0 ? scan.operands.at(index) : scan.operands[index]]);
  };

/** A subcommand tool: only the subcommands in the table write a file this guard can name. */
const dcSub = (subs: Record<string, (args: string[]) => string[]>, globalTakes: Record<string, number> = {}) =>
  (args: string[]): string[] => {
    if (dcAskingFirst(args)) return [];
    const [sub, rest] = dcSubcommand(args, globalTakes);
    const [next, afterNext] = dcSubcommand(rest);
    const two = `${sub} ${next}`;
    if (Object.hasOwn(subs, two)) return subs[two]!(afterNext);
    return Object.hasOwn(subs, sub) ? subs[sub]!(rest) : [];
  };

/**
 * The file a tool derives from its input's name: beside the input, or here under
 * its base name (`cwd`), or in a named directory; an option naming the file wins.
 * The extension may follow a format setting read from the scan.
 */
const dcDerived = (ext: string | ((scan: DcScan) => string), takes: Record<string, number> = {}, options: {
  out?: string[]; dir?: string[]; cwd?: boolean; extraNames?: string[]; silentFlags?: string[];
} = {}) => (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, takes);
  if (dcAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = dcNamed(scan, ...(options.extraNames ?? []));
  const named = dcNamed(scan, ...(options.out ?? []));
  if (named.length) return dcTargets([...named, ...extra]);
  const dir = dcNamed(scan, ...(options.dir ?? [])).at(-1);
  const suffix = typeof ext === "function" ? ext(scan) : ext;
  return dcTargets([...scan.operands.filter((input) => input !== "-").map((input) => {
    const name = `${dcStem(options.cwd || dir ? dcBase(input) : input)}.${suffix}`;
    return dir ? dcPlace(dir, name) : name;
  }), ...extra]);
};

/** A TeX engine: the job's file here, named for the input, `-jobname`, or `-output-directory`; `-output-format` picks its kind and `-draftmode` leaves only the log. */
const dcTex = (ext: string) => (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, {
    jobname: 1, "output-directory": 1, "output-format": 1, interaction: 1, progname: 1,
    fmt: 1, "cnf-line": 1, "kpathsea-debug": 1, synctex: 1, "file-line-error": 0,
    "halt-on-error": 0, "shell-escape": 0, "no-shell-escape": 0, "draftmode": 0,
    ini: 0, etex: 0, mltex: 0, enc: 0, "parse-first-line": 0, "no-parse-first-line": 0,
  });
  if (dcAsking(scan)) return [];
  const operand = scan.operands.find((word) => !word.startsWith("&"));
  const input = operand?.match(/^\\input\{?([^}\s]+)\}?$/)?.[1] ?? (operand?.startsWith("\\") ? undefined : operand);
  const job = dcNamed(scan, "jobname").at(-1) ?? (input ? dcStem(dcBase(input)) : undefined);
  if (job === undefined) return [];
  const format = dcNamed(scan, "output-format").at(-1);
  const kind = scan.flags.has("draftmode") ? "log" : format === "dvi" || format === "pdf" ? format : ext;
  const dir = dcNamed(scan, "output-directory").at(-1);
  return dcTargets([dir ? dcPlace(dir, `${dcBase(job)}.${kind}`) : `${job}.${kind}`]);
};

/** latexmk: the mode flag picks the kind (plain latexmk makes DVI), `-outdir`/`-jobname` place and name it, and `-c`/`-C` only clean. */
const dcLatexmk = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, {
    outdir: 1, "output-directory": 1, auxdir: 1, jobname: 1, r: 1, e: 1, latex: 1,
    pdflatex: 1, lualatex: 1, xelatex: 1, "latexoption": 1, "pdflatexoption": 1,
    pdf: 0, pdflua: 0, pdfxe: 0, pdfdvi: 0, pdfps: 0, dvi: 0, ps: 0, c: 0, C: 0,
    pvc: 0, f: 0, g: 0, gg: 0, silent: 0, quiet: 0, "halt-on-error": 0, "shell-escape": 0,
  });
  if (dcAsking(scan) || scan.flags.has("c") || scan.flags.has("C")) return [];
  const input = scan.operands[0];
  const job = dcNamed(scan, "jobname").at(-1) ?? (input ? dcStem(dcBase(input)) : undefined);
  if (job === undefined) return [];
  const kind = ["pdf", "pdflua", "pdfxe", "pdfdvi"].some((name) => scan.flags.has(name)) ? "pdf"
    : scan.flags.has("ps") || scan.flags.has("pdfps") ? "ps" : "dvi";
  const dir = dcNamed(scan, "outdir", "output-directory").at(-1);
  return dcTargets([dir ? dcPlace(dir, `${dcBase(job)}.${kind}`) : `${job}.${kind}`]);
};

/** typst: `compile`/`watch` write the second operand or the input's PDF beside it (`-f` picks the kind, `--deps` its list); `init` creates the named directory. */
const dcTypst = dcSub({
  compile: (args: string[]): string[] => {
    const scan = dcScan(args, {
      f: 1, format: 1, root: 1, input: 1, "font-path": 1, "package-path": 1,
      "package-cache-path": 1, "creation-timestamp": 1, pages: 1, "pdf-standard": 1,
      ppi: 1, deps: 1, "deps-format": 1, j: 1, jobs: 1, features: 1,
      "diagnostic-format": 1, timings: 1, pretty: 0, open: 0,
    });
    if (dcAsking(scan)) return [];
    const [input, output] = scan.operands;
    const deps = dcNamed(scan, "deps");
    if (output !== undefined) return dcTargets([output, ...deps]);
    if (input === undefined || input === "-") return dcTargets(deps);
    const format = dcNamed(scan, "f", "format").at(-1);
    const kind = format && /^(?:pdf|png|svg|html)$/.test(format) ? format : "pdf";
    return dcTargets([`${dcStem(input)}.${kind}`, ...deps]);
  },
  watch: (args: string[]) => dcTypstCompile(args),
  init: dcOperand(1, { "font-path": 1 }),
});
const dcTypstCompile = (args: string[]): string[] => {
  const scan = dcScan(args, { f: 1, format: 1, root: 1, input: 1, "font-path": 1, deps: 1, ppi: 1, pages: 1 });
  if (dcAsking(scan)) return [];
  const [input, output] = scan.operands;
  const deps = dcNamed(scan, "deps");
  if (output !== undefined) return dcTargets([output, ...deps]);
  if (input === undefined || input === "-") return dcTargets(deps);
  const format = dcNamed(scan, "f", "format").at(-1);
  const kind = format && /^(?:pdf|png|svg|html)$/.test(format) ? format : "pdf";
  return dcTargets([`${dcStem(input)}.${kind}`, ...deps]);
};

/** LibreOffice: only `--convert-to` (and `--print-to-file`) write, each input named here or in `--outdir` with the new extension; opening a document prints nothing this guard counts. */
const dcLibreOffice = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, {
    "convert-to": 1, outdir: 1, infilter: 1, "printer-name": 1, accept: 1,
    headless: 0, norestore: 0, invisible: 0, nologo: 0, "print-to-file": 0,
    writer: 0, calc: 0, impress: 0, draw: 0, base: 0, math: 0, global: 0, web: 0,
  });
  if (dcAsking(scan)) return [];
  const convert = dcNamed(scan, "convert-to").at(-1);
  const ext = convert ? convert.split(":")[0]! : scan.flags.has("print-to-file") ? "pdf" : undefined;
  if (!ext) return [];
  const dir = dcNamed(scan, "outdir").at(-1);
  return dcTargets(scan.operands.filter((input) => input !== "-").map((input) => {
    const name = `${dcStem(dcBase(input))}.${ext}`;
    return dir ? dcPlace(dir, name) : name;
  }));
};

/** sphinx-build: the output directory is the second operand, under the builder in make mode (`-M html src build`). */
const dcSphinxBuild = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, {
    b: 1, builder: 1, M: 1, d: 1, "doctree-dir": 1, c: 1, "conf-dir": 1, D: 1,
    define: 1, A: 1, t: 1, j: 1, w: 1, "warning-file": 1, a: 0, E: 0, q: 0, Q: 0,
    "fail-on-warning": 0, "keep-going": 0, color: 0, "no-color": 0,
  });
  if (dcAsking(scan)) return [];
  const outdir = scan.operands[1];
  if (outdir === undefined) return [];
  const make = dcNamed(scan, "M").at(-1);
  return dcTargets([make ? dcPlace(outdir, make) : outdir]);
};

/** qpdf: the outfile after the infile, the sole operand with `--empty`, the infile itself with `--replace-input`, and the word after `--` with `--pages`; inspection writes nothing. */
const dcQpdf = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  if (args.includes("--pages")) {
    const sep = args.indexOf("--");
    return sep === -1 ? [] : dcTargets([args[sep + 1]]);
  }
  const scan = dcScan(args, {
    password: 1, "job-json-file": 1, "object-stream": 1, "stream-data": 1,
    "decode-level": 1, "compress-streams": 1, "recompress-flate": 0,
    "compression-level": 1, "linearize": 0, decrypt: 0, empty: 0,
    "replace-input": 0, check: 0, json: 0, "show-encryption": 0, "is-encrypted": 0,
    "split-pages": 1, collate: 1, rotate: 1, "underlay": 1, overlay: 1,
    "add-attachment": 1, "remove-attachment": 1, "copy-attachments-from": 1,
  }, new Set(["split-pages", "collate"]));
  if (dcAsking(scan)) return [];
  if (["check", "json", "show-encryption", "is-encrypted"].some((name) => scan.flags.has(name))) return [];
  if (scan.flags.has("replace-input")) return dcTargets([scan.operands[0]]);
  if (scan.flags.has("empty")) return dcTargets([scan.operands[0]]);
  return dcTargets([scan.operands[1]]);
};

/** pdftk: the file after its `output` word; without one it prints. */
const dcPdftk = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const at = args.indexOf("output");
  return at === -1 ? [] : dcTargets([args[at + 1]]);
};

/** tesseract: the output base plus the kind its config operand names (`.txt` plain, `.pdf`, `.hocr`, `.tsv`); `stdout` prints. */
const dcTesseract = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, { l: 1, psm: 1, oem: 1, c: 1, dpi: 1, "tessdata-dir": 1, "user-words": 1, "user-patterns": 1 });
  if (dcAsking(scan)) return [];
  const base = scan.operands[1];
  if (base === undefined || base === "stdout") return [];
  const config = scan.operands[2] ?? "";
  const ext = /^(?:pdf|hocr|tsv|alto|box|makebox|osd|unlv|txt)$/.test(config) ? config : "txt";
  return dcTargets([base.endsWith(`.${ext}`) ? base : `${base}.${ext}`]);
};

/** A graphviz layout engine: `-o` names the file, `-O` derives it by appending the `-T` kind to the input's name; plain it prints. */
const dcGraphviz = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, { o: 1, T: 1, K: 1, l: 1, G: 1, N: 1, E: 1, s: 1, n: 1, O: 0, v: 0, q: 0, x: 0, y: 0 });
  if (dcAsking(scan)) return [];
  const named = dcNamed(scan, "o");
  if (named.length) return dcTargets(named);
  if (!scan.flags.has("O")) return [];
  const format = (dcNamed(scan, "T").at(-1) ?? "dot").split(":")[0]!;
  return dcTargets(scan.operands.filter((input) => input !== "-").map((input) => `${input}.${format}`));
};

/** plantuml: each input's diagram beside it or in `-o`'s directory, kind from `-t`; `-pipe` and `-checkonly` print. */
const dcPlantuml = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, {
    o: 1, t: 1, charset: 1, config: 1, D: 1, S: 1, pipe: 0, checkonly: 0,
    syntax: 0, language: 0, verbose: 0, quiet: 0, overwrite: 0, failfast: 0,
  });
  if (dcAsking(scan) || scan.flags.has("pipe") || scan.flags.has("checkonly") || scan.flags.has("syntax")) return [];
  const dir = dcNamed(scan, "o").at(-1);
  const format = dcNamed(scan, "t").at(-1) ?? "png";
  const ext = format === "utxt" || format === "atxt" ? "txt" : format;
  return dcTargets(scan.operands.filter((input) => input !== "-").map((input) => {
    const name = `${dcStem(dcBase(input))}.${ext}`;
    return dir ? dcPlace(dir, name) : `${dcStem(input)}.${ext}`;
  }));
};

/** Ghostscript: `-sOutputFile=` or `-o` names the file; the device and the rest are settings. */
const dcGhostscript = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, { o: 1, sOutputFile: 1, sDEVICE: 1, sPAPERSIZE: 1, r: 1, dBATCH: 0, dNOPAUSE: 0, dSAFER: 0, q: 0 });
  if (dcAsking(scan)) return [];
  return dcTargets(dcNamed(scan, "o", "sOutputFile"));
};

/** mutool: `draw`/`convert`/`merge`/`create` write what `-o` names, `clean`/`poster` their second operand; `show` and friends print. */
const dcMutool = dcSub({
  draw: dcOption({ o: 1, F: 1, r: 1, w: 1, h: 1, c: 1, A: 1, B: 1, P: 1, S: 1, "O": 1 }, ["o"]),
  convert: dcOption({ o: 1, F: 1, O: 1 }, ["o"]),
  merge: dcOption({ o: 1 }, ["o"]),
  create: dcOption({ o: 1 }, ["o"]),
  clean: dcOperand(1, { p: 1, i: 0, d: 0, s: 0, a: 0, g: 0, l: 0, D: 0, z: 0 }),
  poster: dcOperand(1, { x: 1, y: 1 }),
});

/** Apache FOP: the format option itself names the file (`-pdf out.pdf`), past `-xml`/`-xsl`/`-fo` inputs. */
const dcFop = dcOption(
  { xml: 1, xsl: 1, fo: 1, pdf: 1, ps: 1, txt: 1, rtf: 1, png: 1, tiff: 1, pcl: 1, afp: 1, c: 1, "param": 2 },
  ["pdf", "ps", "txt", "rtf", "png", "tiff", "pcl", "afp"],
);

/** jupyter nbconvert: `--output`/`--output-dir` place it, else the notebook's name with the `--to` kind beside it. */
const dcNbconvert = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, {
    to: 1, output: 1, "output-dir": 1, template: 1, execute: 0, inplace: 0,
    "allow-errors": 0, clear_output: 0, stdin: 0, stdout: 0,
  });
  if (dcAsking(scan) || scan.flags.has("stdout")) return [];
  if (scan.flags.has("inplace") || scan.flags.has("clear_output")) return dcTargets(scan.operands);
  const kinds: Record<string, string> = {
    html: "html", pdf: "pdf", latex: "tex", markdown: "md", rst: "rst",
    asciidoc: "asciidoc", script: "py", slides: "slides.html", notebook: "nbconvert.ipynb",
  };
  const to = dcNamed(scan, "to").at(-1) ?? "html";
  const ext = Object.hasOwn(kinds, to) ? kinds[to]! : to;
  const dir = dcNamed(scan, "output-dir").at(-1);
  const named = dcNamed(scan, "output").at(-1);
  return dcTargets(scan.operands.filter((input) => input !== "-").map((input) => {
    const name = named ? (named.includes(".") ? named : `${named}.${ext}`) : `${dcStem(dcBase(input))}.${ext}`;
    return dir ? dcPlace(dir, dcBase(name)) : named ? name : `${dcStem(input)}.${ext}`;
  }));
};

/** quarto: `render` writes the input's HTML beside it unless `--output`/`--output-dir` say otherwise; `create` makes the named project. */
const dcQuarto = dcSub({
  render: dcDerived((scan) => { const to = dcNamed(scan, "to").at(-1) ?? "html"; return to === "latex" ? "tex" : to === "revealjs" ? "html" : to; }, { output: 1, "output-dir": 1, to: 1, profile: 1, "execute-dir": 1, quiet: 0 },
    { out: ["output"], dir: ["output-dir"] }),
  create: dcOperand(1),
  "create-project": dcOperand(0),
});

/** ebook-meta: a setting option rewrites the book in place, `--to-opf` writes the metadata file; plain it prints. */
const dcEbookMeta = (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, {
    "to-opf": 1, "from-opf": 1, title: 1, authors: 1, author: 1, isbn: 1,
    publisher: 1, series: 1, tags: 1, language: 1, cover: 1, rating: 1, date: 1,
  });
  if (dcAsking(scan)) return [];
  const opf = dcNamed(scan, "to-opf");
  if (opf.length) return dcTargets(opf);
  const setting = ["from-opf", "title", "authors", "author", "isbn", "publisher", "series", "tags", "language", "cover", "rating", "date"]
    .some((name) => dcNamed(scan, name).length);
  return setting ? dcTargets([scan.operands[0]]) : [];
};

/** A converter whose second operand names the file, else derived from the first: beside it, or here under its base name. */
const dcPair = (ext: string, takes: Record<string, number> = {}, cwd = false, infix = "") =>
  (args: string[]): string[] => {
    if (dcAskingFirst(args)) return [];
    const scan = dcScan(args, takes);
    if (dcAsking(scan)) return [];
    const [input, output] = scan.operands;
    if (output !== undefined) return dcTargets([output]);
    if (input === undefined || input === "-") return [];
    return dcTargets([`${dcStem(cwd ? dcBase(input) : input)}${infix}.${ext}`]);
  };

/** A converter whose last operand is the file it writes, after one or more inputs. */
const dcLast = (takes: Record<string, number> = {}) => (args: string[]): string[] => {
  if (dcAskingFirst(args)) return [];
  const scan = dcScan(args, takes);
  if (dcAsking(scan) || scan.operands.length < 2) return [];
  return dcTargets([scan.operands.at(-1)]);
};

/** Every document tool this guard reads, by the name it is run under. */
const DC_TOOLS: Record<string, (args: string[]) => string[]> = {
  // TeX engines and their companions: the job's file here.
  tex: dcTex("dvi"), pdftex: dcTex("pdf"), xetex: dcTex("pdf"), luatex: dcTex("pdf"),
  luahbtex: dcTex("pdf"), latex: dcTex("dvi"), pdflatex: dcTex("pdf"), xelatex: dcTex("pdf"),
  lualatex: dcTex("pdf"), platex: dcTex("dvi"), uplatex: dcTex("dvi"),
  context: dcDerived("pdf", { result: 1, path: 1, mode: 1, interface: 1, purge: 0, batch: 0, silent: 0 },
    { out: ["result"], dir: ["path"], cwd: true }),
  texexec: dcDerived("pdf", { result: 1, path: 1, mode: 1, batch: 0, silent: 0 },
    { out: ["result"], dir: ["path"], cwd: true }),
  latexmk: dcLatexmk,
  tectonic: dcDerived("pdf", { o: 1, outdir: 1, keep_intermediates: 0, "keep-intermediates": 0, print: 0, "only-cached": 0, bundle: 1, X: 0 },
    { dir: ["o", "outdir"], cwd: true, silentFlags: ["X"] }),
  arara: dcDerived("pdf", { l: 0, log: 0, v: 0, verbose: 0, "working-directory": 1 }, { cwd: true, dir: ["working-directory"] }),
  rubber: dcDerived((scan) => scan.flags.has("pdf") ? "pdf" : scan.flags.has("ps") ? "ps" : "dvi",
    { into: 1, pdf: 0, ps: 0, dvi: 0, f: 0, force: 0, q: 0, quiet: 0, W: 1, c: 1 },
    { dir: ["into"], cwd: true }),
  bibtex: dcDerived("bbl", { "min-crossrefs": 1, terse: 0 }, { cwd: true }),
  bibtex8: dcDerived("bbl", { "min-crossrefs": 1, terse: 0, c: 1, B: 0, W: 0 }, { cwd: true }),
  pbibtex: dcDerived("bbl", { "min-crossrefs": 1, terse: 0 }, { cwd: true }),
  upbibtex: dcDerived("bbl", { "min-crossrefs": 1, terse: 0 }, { cwd: true }),
  biber: dcDerived("bbl", { "output-file": 1, "output-directory": 1, "input-directory": 1, "output-format": 1, quiet: 0, "onlylog": 0 },
    { out: ["output-file"], dir: ["output-directory"], cwd: true }),
  makeindex: dcDerived("ind", { o: 1, t: 1, s: 1, c: 0, q: 0, r: 0, g: 0, L: 1, p: 1 },
    { out: ["o"], cwd: true }),
  xindy: dcOption({ o: 1, L: 1, C: 1, M: 1, I: 1, t: 1, q: 0, v: 0 }, ["o"]),
  texindy: dcOption({ o: 1, L: 1, C: 1, M: 1, t: 1, q: 0 }, ["o"]),
  mendex: dcDerived("ind", { o: 1, t: 1, s: 1, d: 1, c: 0, q: 0, r: 0, g: 0 }, { out: ["o"], cwd: true }),
  makeglossaries: dcDerived("gls", { d: 1, q: 0, Q: 0, L: 1 }, { dir: ["d"], cwd: true }),
  bib2gls: dcDerived("glstex", { o: 1, d: 1, "record-count": 1, q: 0 }, { out: ["o"], dir: ["d"], cwd: true }),
  mpost: dcDerived("1", { "output-directory": 1, jobname: 1, interaction: 1, progname: 1, ini: 0 },
    { dir: ["output-directory"], cwd: true }),
  mf: dcDerived("tfm", { "output-directory": 1, jobname: 1, interaction: 1, progname: 1, ini: 0 },
    { dir: ["output-directory"], cwd: true }),
  metafont: dcDerived("tfm", { "output-directory": 1, jobname: 1, interaction: 1, progname: 1, ini: 0 },
    { dir: ["output-directory"], cwd: true }),
  asy: dcDerived((scan) => dcNamed(scan, "f", "outformat").at(-1) ?? "pdf",
    { o: 1, outname: 1, f: 1, outformat: 1, dir: 1, globalwrite: 0, V: 0, view: 0 },
    { out: ["o", "outname"], dir: ["dir"], cwd: true }),
  latexpand: dcOption({ o: 1, output: 1, "expand-usepackage": 0, "expand-bbl": 1, "makeatletter": 0 }, ["o", "output"]),
  latexindent: (args) => {
    const scan = dcScan(args, { o: 1, outputfile: 1, l: 1, local: 1, s: 0, silent: 0, w: 0, overwrite: 0, wd: 0, "overwriteIfDifferent": 0, c: 1, cruft: 1 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    const named = dcNamed(scan, "o", "outputfile");
    if (named.length) return dcTargets(named);
    return ["w", "overwrite", "wd", "overwriteIfDifferent"].some((name) => scan.flags.has(name))
      ? dcTargets(scan.operands) : [];
  },
  bibtool: dcOption({ i: 1, o: 1, r: 1, "resource": 1, s: 0, sort: 0, q: 0, quiet: 0 }, ["o"]),
  chktex: DC_SILENT, lacheck: DC_SILENT, texcount: DC_SILENT, detex: DC_SILENT,
  latexdiff: DC_SILENT, bibclean: DC_SILENT,
  dvips: dcDerived("ps", { o: 1, p: 1, l: 1, n: 1, t: 1, T: 1, D: 1, e: 1, E: 0, P: 1, q: 0, r: 0 },
    { out: ["o"], cwd: true }),
  dvipdfmx: dcDerived("pdf", { o: 1, p: 1, s: 1, f: 1, C: 1, d: 1, q: 0, v: 0, z: 1 },
    { out: ["o"], cwd: true }),
  dvipdf: dcPair("pdf", {}, true),
  dvisvgm: dcDerived("svg", { o: 1, output: 1, p: 1, pages: 1, f: 1, fontformat: 1, b: 1, bbox: 1, n: 0, "no-fonts": 0 },
    { out: ["o", "output"], cwd: true }),
  dvipng: dcDerived("png", { o: 1, D: 1, T: 1, p: 1, l: 1, bg: 1, fg: 1, gamma: 1, q: 0, "truecolor": 0 },
    { out: ["o"], cwd: true }),
  epstopdf: dcDerived("pdf", { outfile: 1, "gsopt": 1, debug: 0 }, { out: ["outfile"] }),
  repstopdf: dcDerived("pdf", { outfile: 1, "gsopt": 1, debug: 0 }, { out: ["outfile"] }),
  epspdf: dcDerived("pdf", { o: 1, outfile: 1, scale: 1 }, { out: ["o", "outfile"] }),
  mptopdf: dcDerived("pdf", {}, {}),
  // Markup converters: an option names the file, or the input's name derives it.
  pandoc: dcOption({ o: 1, output: 1, f: 1, from: 1, r: 1, read: 1, t: 1, to: 1, w: 1, write: 1,
    template: 1, "data-dir": 1, d: 1, defaults: 1, "metadata-file": 1, M: 1, metadata: 1,
    V: 1, variable: 1, "pdf-engine": 1, "pdf-engine-opt": 1, "reference-doc": 1,
    "syntax-definition": 1, "highlight-style": 1, "css": 1, c: 1, "include-in-header": 1,
    H: 1, "include-before-body": 1, B: 1, "include-after-body": 1, A: 1, "resource-path": 1,
    "extract-media": 1, log: 1, "file-scope": 0, s: 0, standalone: 0, toc: 0,
    "table-of-contents": 0, "dump-args": 0, "list-input-formats": 0, "list-output-formats": 0 },
    ["o", "output"], { extraNames: ["log"],
      silentFlags: ["dump-args", "list-input-formats", "list-output-formats"] }),
  typst: dcTypst,
  asciidoc: dcDerived((scan) => (dcNamed(scan, "b", "backend").at(-1) ?? "html5").startsWith("docbook") ? "xml" : "html",
    { o: 1, "out-file": 1, b: 1, backend: 1, a: 1, attribute: 1, d: 1, doctype: 1, f: 1, "conf-file": 1, v: 0, verbose: 0 },
    { out: ["o", "out-file"] }),
  asciidoctor: dcDerived((scan) => {
      const backend = dcNamed(scan, "b", "backend").at(-1) ?? "html5";
      return backend.startsWith("docbook") ? "xml" : backend === "manpage" ? "1" : "html";
    },
    { o: 1, "out-file": 1, D: 1, "destination-dir": 1, b: 1, backend: 1, d: 1, doctype: 1,
      a: 1, attribute: 1, B: 1, "base-dir": 1, R: 1, "source-dir": 1, r: 1, require: 1, e: 0, embedded: 0 },
    { out: ["o", "out-file"], dir: ["D", "destination-dir"] }),
  "asciidoctor-pdf": dcDerived("pdf",
    { o: 1, "out-file": 1, D: 1, "destination-dir": 1, a: 1, attribute: 1, r: 1, require: 1 },
    { out: ["o", "out-file"], dir: ["D", "destination-dir"] }),
  "asciidoctor-epub3": dcDerived("epub",
    { o: 1, "out-file": 1, D: 1, "destination-dir": 1, a: 1, attribute: 1, r: 1, require: 1 },
    { out: ["o", "out-file"], dir: ["D", "destination-dir"] }),
  "asciidoctor-revealjs": dcDerived("html",
    { o: 1, "out-file": 1, D: 1, "destination-dir": 1, a: 1, attribute: 1, r: 1, require: 1 },
    { out: ["o", "out-file"], dir: ["D", "destination-dir"] }),
  rst2html: dcOperand(1, { stylesheet: 1, "stylesheet-path": 1, template: 1 }),
  rst2html4: dcOperand(1, { stylesheet: 1, template: 1 }),
  rst2html5: dcOperand(1, { stylesheet: 1, template: 1 }),
  rst2latex: dcOperand(1, { stylesheet: 1, template: 1, "documentoptions": 1 }),
  rst2xetex: dcOperand(1, { stylesheet: 1, template: 1 }),
  rst2man: dcOperand(1, {}), rst2odt: dcOperand(1, { stylesheet: 1 }),
  rst2pseudoxml: dcOperand(1, {}), rst2s5: dcOperand(1, { theme: 1, "theme-url": 1 }),
  rst2xml: dcOperand(1, {}),
  rst2pdf: dcDerived("pdf", { o: 1, output: 1, s: 1, stylesheets: 1, "font-path": 1, "repeat-table-rows": 0 },
    { out: ["o", "output"] }),
  multimarkdown: dcDerived((scan) => {
      const format = dcNamed(scan, "t", "to").at(-1) ?? "html";
      return format === "latex" ? "tex" : format === "mmd" ? "mmd" : format;
    },
    { o: 1, output: 1, t: 1, to: 1, b: 0, batch: 0, f: 0, full: 0, s: 0, snippet: 0 },
    { out: ["o", "output"] }),
  cmark: DC_SILENT, "cmark-gfm": DC_SILENT, markdown: DC_SILENT,
  quarto: dcQuarto,
  nbconvert: dcNbconvert,
  jupyter: dcSub({ nbconvert: dcNbconvert }),
  jupytext: dcDerived((scan) => {
      const to = (dcNamed(scan, "to").at(-1) ?? "py").split(":")[0]!;
      return to === "notebook" || to === "ipynb" ? "ipynb" : to === "markdown" ? "md" : to;
    },
    { to: 1, output: 1, "output-dir": 1, "set-formats": 1, formats: 1, sync: 0, "from": 1 },
    { out: ["output"], dir: ["output-dir"] }),
  marp: dcDerived((scan) => scan.flags.has("pdf") ? "pdf" : scan.flags.has("pptx") ? "pptx"
      : scan.flags.has("png") ? "png" : scan.flags.has("jpeg") ? "jpg" : "html",
    { o: 1, output: 1, pdf: 0, pptx: 0, png: 0, jpeg: 0, html: 0, theme: 1, "theme-set": 1, "allow-local-files": 0 },
    { out: ["o", "output"] }),
  slidev: dcSub({
    export: dcOption({ output: 1, format: 1, theme: 1, timeout: 1, "with-clicks": 0 }, ["output"],
      { defaultFile: "slides-export.pdf" }),
    build: dcOption({ out: 1, "out-dir": 1, base: 1, theme: 1 }, ["out", "out-dir"], { defaultFile: "dist" }),
  }),
  "reveal-md": dcOption({ static: 1, print: 1, theme: 1, highlightTheme: 1, port: 1 }, ["static", "print"]),
  makeinfo: dcDerived((scan) => scan.flags.has("html") ? "html" : scan.flags.has("plaintext") ? "txt"
      : scan.flags.has("xml") ? "xml" : scan.flags.has("docbook") ? "xml" : "info",
    { o: 1, output: 1, html: 0, plaintext: 0, xml: 0, docbook: 0, "no-split": 0, css: 1, I: 1, "include-dir": 1 },
    { out: ["o", "output"], cwd: true }),
  texi2pdf: dcDerived("pdf", { o: 1, output: 1, "build-dir": 1, c: 0, clean: 0, q: 0, quiet: 0, I: 1 },
    { out: ["o", "output"], cwd: true, silentFlags: ["c", "clean"] }),
  texi2dvi: dcDerived("dvi", { o: 1, output: 1, "build-dir": 1, c: 0, clean: 0, q: 0, quiet: 0, I: 1 },
    { out: ["o", "output"], cwd: true, silentFlags: ["c", "clean"] }),
  texindex: dcDerived("cps", {}, {}),
  "install-info": DC_SILENT,
  ronn: (args) => {
    const scan = dcScan(args, { r: 0, roff: 0, "5": 0, html: 0, markdown: 0, manual: 1, organization: 1, date: 1, style: 1, pipe: 0, build: 0 });
    if (dcAskingFirst(args) || dcAsking(scan) || scan.flags.has("pipe")) return [];
    if (scan.flags.has("roff") || scan.flags.has("r")) return dcTargets(scan.operands.map((input) => /\.\d+$/.test(dcStem(input)) ? dcStem(input) : `${dcStem(input)}.1`));
    if (scan.flags.has("html") || scan.flags.has("5")) return dcTargets(scan.operands.map((input) => `${dcStem(input)}.html`));
    return [];
  },
  pod2man: dcOption({ outfile: 1, section: 1, release: 1, center: 1, name: 1, utf8: 0 }, ["outfile"]),
  pod2html: dcOption({ outfile: 1, title: 1, css: 1, index: 0, "noindex": 0 }, ["outfile"]),
  pod2text: dcOption({ outfile: 1, width: 1, loose: 0, alt: 0 }, ["outfile"]),
  groff: DC_SILENT, troff: DC_SILENT, nroff: DC_SILENT, pic: DC_SILENT, eqn: DC_SILENT,
  tbl: DC_SILENT, refer: DC_SILENT, soelim: DC_SILENT, preconv: DC_SILENT, grops: DC_SILENT,
  gropdf: DC_SILENT, grohtml: DC_SILENT, grotty: DC_SILENT, mandoc: DC_SILENT, man2html: DC_SILENT,
  xsltproc: dcOption({ o: 1, output: 1, "stringparam": 2, param: 2, path: 1, catalogs: 0, html: 0, xml: 0, nonet: 0 }, ["o", "output"]),
  xmlto: (args) => {
    const scan = dcScan(args, { o: 1, "output-dir": 1, m: 1, x: 1, "skip-validation": 0, verbose: 0, "noextensions": 0 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    const dir = dcNamed(scan, "o", "output-dir").at(-1);
    if (dir) return dcTargets([dir]);
    const input = scan.operands[1];
    const format = scan.operands[0] ?? "html";
    const ext = format.startsWith("html") ? "html" : format === "fo" ? "fo" : format;
    return input ? dcTargets([`${dcStem(dcBase(input))}.${ext}`]) : [];
  },
  dblatex: dcDerived("pdf", { o: 1, output: 1, t: 1, type: 1, p: 1, param: 1, s: 1, style: 1, b: 1, backend: 1 },
    { out: ["o", "output"], cwd: true }),
  fop: dcFop,
  dita: dcOption({ input: 1, output: 1, format: 1, "filter": 1, "propertyfile": 1, temp: 1, "clean.temp": 1 },
    ["output"]),
  // Office, ebook and HTML-to-PDF converters.
  libreoffice: dcLibreOffice, soffice: dcLibreOffice,
  unoconv: dcDerived((scan) => dcNamed(scan, "f", "format").at(-1) ?? "pdf",
    { o: 1, output: 1, f: 1, format: 1, "doctype": 1, e: 1, "export": 1, port: 1, server: 1 },
    { out: ["o", "output"] }),
  wkhtmltopdf: dcLast( { "page-size": 1, orientation: 1, margin: 1, "margin-top": 1,
    "margin-bottom": 1, "margin-left": 1, "margin-right": 1, encoding: 1, "zoom": 1,
    "header-html": 1, "footer-html": 1, "cover": 1, toc: 0, quiet: 0, "enable-local-file-access": 0 }),
  wkhtmltoimage: dcLast( { format: 1, width: 1, height: 1, quality: 1, encoding: 1, quiet: 0 }),
  weasyprint: dcOperand(1, { f: 1, format: 1, s: 1, stylesheet: 1, "base-url": 1, "pdf-variant": 1, "pdf-version": 1, presentational_hints: 0 }),
  prince: dcOption({ o: 1, output: 1, s: 1, style: 1, "baseurl": 1, "page-size": 1, "pdf-profile": 1, javascript: 0, "no-network": 0 }, ["o", "output"]),
  "ebook-convert": dcOperand(1, {}),
  "ebook-meta": dcEbookMeta,
  "ebook-polish": dcOperand(1, { subset: 0, compress: 0, "remove-unused-css": 0 }),
  kindlegen: dcDerived("mobi", { o: 1, c: 1, verbose: 0, western: 0, gif: 0, locale: 1 }, { out: ["o"] }),
  docx2txt: dcOperand(1, {}),
  antiword: DC_SILENT, catdoc: DC_SILENT, odt2txt: DC_SILENT, sigil: DC_SILENT, calibredb: DC_SILENT,
  // PDF, DjVu and PostScript tools.
  qpdf: dcQpdf, pdftk: dcPdftk,
  pdfunite: dcLast({}),
  pdfseparate: dcOperand(1, { f: 1, l: 1 }),
  pdftotext: dcPair("txt", { f: 1, l: 1, r: 1, x: 1, y: 1, W: 1, H: 1, layout: 0, raw: 0, htmlmeta: 0, bbox: 0, enc: 1, upw: 1, opw: 1 }),
  pdftohtml: (args) => {
    const scan = dcScan(args, { f: 1, l: 1, zoom: 1, xml: 0, s: 0, c: 0, i: 0, "noframes": 0, stdout: 0, enc: 1, upw: 1, opw: 1 });
    if (dcAskingFirst(args) || dcAsking(scan) || scan.flags.has("stdout")) return [];
    const [input, prefix] = scan.operands;
    if (prefix !== undefined) return dcTargets([prefix]);
    return input ? dcTargets([`${dcStem(input)}.${scan.flags.has("xml") ? "xml" : "html"}`]) : [];
  },
  pdfimages: dcOperand(1, { f: 1, l: 1, r: 1, png: 0, jpg: 0, j: 0, p: 0, list: 0, all: 0, tiff: 0, "jbig2": 0, "jp2": 0 },
    { silentFlags: ["list"] }),
  pdfdetach: dcOption({ save: 1, o: 1, list: 0, saveall: 0, upw: 1, opw: 1 }, ["o"],
    { silentFlags: ["list", "saveall"] }),
  pdfcrop: dcPair("pdf", { margins: 1, bbox: 1, "pdftexcmd": 1, xetex: 0, luatex: 0, ghostscript: 0, resolution: 1, verbose: 0 }, false, "-crop"),
  pdfjam: (args) => {
    const scan = dcScan(args, { o: 1, outfile: 1, suffix: 1, nup: 1, paper: 1, landscape: 0, scale: 1 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    const named = dcNamed(scan, "o", "outfile");
    if (named.length) return dcTargets(named);
    const input = scan.operands[0];
    const suffix = dcNamed(scan, "suffix").at(-1) ?? "pdfjam";
    return input ? dcTargets([`${dcStem(dcBase(input))}-${suffix}.pdf`]) : [];
  },
  ps2pdf: dcPair("pdf"), ps2pdf12: dcPair("pdf"),
  ps2pdf13: dcPair("pdf"), ps2pdf14: dcPair("pdf"),
  ps2epsi: dcPair("epsi"), eps2eps: dcOperand(1, {}), ps2ascii: dcOperand(1, {}),
  gs: dcGhostscript, ghostscript: dcGhostscript,
  mutool: dcMutool,
  pdftocairo: (args) => {
    const scan = dcScan(args, { f: 1, l: 1, r: 1, rx: 1, ry: 1, png: 0, jpeg: 0, tiff: 0, pdf: 0, ps: 0, eps: 0, svg: 0, singlefile: 0, cropbox: 0, "transp": 0, gray: 0, mono: 0, upw: 1, opw: 1 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    const prefix = scan.operands[1];
    if (prefix === undefined) return [];
    const ext = ["png", "jpeg", "tiff", "pdf", "ps", "eps", "svg"].find((name) => scan.flags.has(name));
    return dcTargets([ext ? `${prefix}.${ext === "jpeg" ? "jpg" : ext}` : prefix]);
  },
  pdf2svg: dcOperand(1, {}),
  pdf2htmlex: dcDerived("html", { "dest-dir": 1, "page-filename": 1, f: 1, l: 1, zoom: 1, "embed-css": 1 },
    { dir: ["dest-dir"], cwd: true }),
  ocrmypdf: (args) => {
    const scan = dcScan(args, { l: 1, language: 1, j: 1, jobs: 1, "output-type": 1, sidecar: 1,
      "tesseract-config": 1, "deskew": 0, "clean": 0, "rotate-pages": 0, "force-ocr": 0, "skip-text": 0, quiet: 0 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    return dcTargets([scan.operands[1], ...dcNamed(scan, "sidecar")]);
  },
  tesseract: dcTesseract,
  ddjvu: dcOperand(1, { format: 1, page: 1, mode: 1, size: 1, scale: 1, quality: 1, verbose: 0 }),
  djvutxt: dcOperand(1, { page: 1, detail: 1 }),
  cjb2: dcOperand(1, { dpi: 1, losslevel: 1, verbose: 0 }),
  cpaldjvu: dcOperand(1, { dpi: 1, slices: 1, verbose: 0 }),
  djvm: (args) => {
    const scan = dcScan(args, { c: 0, i: 0, d: 0, l: 0, v: 0, verbose: 0 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    return scan.flags.has("c") || scan.flags.has("i") ? dcTargets([scan.operands[0]]) : [];
  },
  djvused: (args) => {
    const scan = dcScan(args, { e: 1, f: 1, s: 0, u: 0, v: 0, verbose: 0 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    return scan.flags.has("s") ? dcTargets([scan.operands[0]]) : [];
  },
  a2ps: dcOption({ o: 1, output: 1, P: 1, printer: 1, M: 1, medium: 1, "font-size": 1, landscape: 0, portrait: 0 }, ["o", "output"]),
  enscript: dcOption({ o: 1, output: 1, p: 1, P: 1, printer: 1, f: 1, font: 1, landscape: 0, portrait: 0 }, ["o", "output", "p"]),
  mpage: DC_SILENT,
  psbook: dcOperand(1, { s: 1, q: 0 }), psnup: dcOperand(1, { n: 1, p: 1, P: 1, l: 0, r: 0, q: 0, "2": 0, "4": 0, "8": 0, "9": 0, "16": 0 }),
  psselect: dcOperand(1, { p: 1, e: 0, o: 0, r: 0, q: 0 }), pstops: dcOperand(2, { p: 1, q: 0 }),
  psresize: dcOperand(1, { p: 1, P: 1, w: 1, h: 1, W: 1, H: 1, q: 0 }),
  pdfinfo: DC_SILENT, pdffonts: DC_SILENT, pdfsig: DC_SILENT,
  // Documentation and site generators: the output directory they build into.
  "sphinx-build": dcSphinxBuild,
  "sphinx-quickstart": dcOperand(0, { p: 1, project: 1, a: 1, author: 1, v: 1, version: 1, r: 1, release: 1, l: 1, language: 1, sep: 0, "no-sep": 0, q: 0, quiet: 0, "no-batchfile": 0 }),
  "sphinx-apidoc": dcOption({ o: 1, "output-dir": 1, d: 1, "maxdepth": 1, s: 1, suffix: 1, f: 0, force: 0, e: 0, separate: 0, T: 0, "no-toc": 0 }, ["o", "output-dir"]),
  "sphinx-autogen": dcOption({ o: 1, "output-dir": 1, s: 1, suffix: 1, t: 1, templates: 1 }, ["o", "output-dir"]),
  mkdocs: dcSub({
    build: dcOption({ d: 1, "site-dir": 1, f: 1, "config-file": 1, strict: 0, clean: 0, "no-directory-urls": 0 },
      ["d", "site-dir"], { defaultFile: "site" }),
    new: dcOperand(0),
  }),
  hugo: (args) => {
    if (dcAskingFirst(args)) return [];
    const [sub, rest] = dcSubcommand(args, { s: 1, source: 1, config: 1 });
    if (sub === "new") {
      const [kind, after] = dcSubcommand(rest);
      return kind ? dcOperand(0)(after) : dcOperand(0)(rest);
    }
    if (sub === "server" || sub === "serve" || sub === "version" || sub === "env") return [];
    const scan = dcScan(sub === "build" ? rest : args, { d: 1, destination: 1, s: 1, source: 1,
      config: 1, b: 1, baseURL: 1, e: 1, environment: 1, "minify": 0, "gc": 0, D: 0, buildDrafts: 0 });
    if (dcAsking(scan)) return [];
    return dcTargets([dcNamed(scan, "d", "destination").at(-1) ?? "public"]);
  },
  jekyll: dcSub({
    build: dcOption({ d: 1, destination: 1, s: 1, source: 1, config: 1, drafts: 0, future: 0, unpublished: 0 },
      ["d", "destination"], { defaultFile: "_site" }),
    new: dcOperand(0, { force: 0, blank: 0, skip_bundle: 0 }),
  }),
  zola: dcSub({
    build: dcOption({ o: 1, "output-dir": 1, u: 1, "base-url": 1, drafts: 0, "minify": 0 },
      ["o", "output-dir"], { defaultFile: "public" }),
    init: dcOperand(0, { force: 0 }),
  }),
  mdbook: dcSub({
    build: dcOption({ d: 1, "dest-dir": 1, open: 0 }, ["d", "dest-dir"], { defaultFile: "book" }),
    init: dcOperand(0, { force: 0, theme: 0, "ignore": 1, title: 1 }),
    test: DC_SILENT,
  }),
  eleventy: dcOption({ output: 1, input: 1, config: 1, format: 1, pathprefix: 1, serve: 0, watch: 0, dryrun: 0 },
    ["output"], { defaultFile: "_site" }),
  "11ty": dcOption({ output: 1, input: 1, config: 1, format: 1, pathprefix: 1, serve: 0, watch: 0, dryrun: 0 },
    ["output"], { defaultFile: "_site" }),
  docusaurus: dcSub({
    build: (args) => {
      const scan = dcScan(args, { "out-dir": 1, config: 1, locale: 1, "bundle-analyzer": 0 });
      if (dcAsking(scan)) return [];
      const named = dcNamed(scan, "out-dir").at(-1);
      if (named) return dcTargets([named]);
      const root = scan.operands[0];
      return dcTargets([root ? dcPlace(root, "build") : "build"]);
    },
    init: dcOperand(0, { "use-npm": 0, "use-yarn": 0, "use-pnpm": 0, skipInstall: 0 }),
  }),
  vitepress: dcSub({
    build: (args) => {
      const scan = dcScan(args, { outDir: 1, base: 1, "mpa": 0 });
      if (dcAsking(scan)) return [];
      const named = dcNamed(scan, "outDir").at(-1);
      if (named) return dcTargets([named]);
      const root = scan.operands[0];
      return dcTargets([root ? dcPlace(root, ".vitepress/dist") : ".vitepress/dist"]);
    },
    init: dcOperand(0),
  }),
  vuepress: dcSub({
    build: (args) => {
      const scan = dcScan(args, { d: 1, dest: 1, debug: 0, silent: 0 });
      if (dcAsking(scan)) return [];
      const named = dcNamed(scan, "d", "dest").at(-1);
      if (named) return dcTargets([named]);
      const root = scan.operands[0];
      return dcTargets([root ? dcPlace(root, ".vuepress/dist") : ".vuepress/dist"]);
    },
  }),
  astro: dcSub({
    build: dcOption({ outDir: 1, root: 1, config: 1, mode: 1 }, ["outDir"], { defaultFile: "dist" }),
    check: DC_SILENT,
  }),
  gatsby: dcSub({
    build: dcOption({ prefix_paths: 0, "prefix-paths": 0, "open-tracing-config-file": 1 }, [],
      { defaultFile: "public" }),
    new: dcOperand(0),
  }),
  hexo: dcSub({
    generate: dcOption({ d: 0, deploy: 0, w: 0, watch: 0, b: 0, bail: 0, f: 0, force: 0 }, [],
      { defaultFile: "public" }),
    g: dcOption({ d: 0, deploy: 0, w: 0, watch: 0, f: 0, force: 0 }, [], { defaultFile: "public" }),
    init: dcOperand(0),
  }),
  // Document figures: diagram renderers.
  dot: dcGraphviz, neato: dcGraphviz, twopi: dcGraphviz, circo: dcGraphviz, fdp: dcGraphviz,
  sfdp: dcGraphviz, patchwork: dcGraphviz, osage: dcGraphviz, nop: dcGraphviz,
  nop1: dcGraphviz, nop2: dcGraphviz,
  gvpack: dcOption({ o: 1, n: 1, u: 0, v: 0 }, ["o"]),
  plantuml: dcPlantuml,
  mmdc: dcOption({ i: 1, input: 1, o: 1, output: 1, c: 1, configFile: 1, p: 1, puppeteerConfigFile: 1,
    t: 1, theme: 1, b: 1, backgroundColor: 1, w: 1, width: 1, H: 1, height: 1, s: 1, scale: 1, e: 1, outputFormat: 1 },
    ["o", "output"]),
  d2: dcOperand(1, { layout: 1, theme: 1, "dark-theme": 1, sketch: 0, watch: 0, center: 0, pad: 1, scale: 1 }),
  ditaa: dcOperand(1, { s: 1, scale: 1, o: 0, overwrite: 0, "no-shadows": 0, "no-separation": 0, "round-corners": 0, encoding: 1, background: 1 }),
  blockdiag: dcOption({ o: 1, T: 1, f: 1, font: 1, "fontmap": 1, antialias: 0 }, ["o"]),
  seqdiag: dcOption({ o: 1, T: 1, f: 1, font: 1, antialias: 0 }, ["o"]),
  actdiag: dcOption({ o: 1, T: 1, f: 1, font: 1, antialias: 0 }, ["o"]),
  nwdiag: dcOption({ o: 1, T: 1, f: 1, font: 1, antialias: 0 }, ["o"]),
  packetdiag: dcOption({ o: 1, T: 1, f: 1, font: 1, antialias: 0 }, ["o"]),
  rackdiag: dcOption({ o: 1, T: 1, f: 1, font: 1, antialias: 0 }, ["o"]),
  // Spell checkers that correct the file in place.
  aspell: (args) => {
    const scan = dcScan(args, { c: 0, check: 0, list: 0, pipe: 0, d: 1, master: 1, p: 1, personal: 1, lang: 1, mode: 1 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    if (scan.operands[0] === "check") return dcTargets([scan.operands[1]]);
    return scan.flags.has("c") ? dcTargets([scan.operands[0]]) : [];
  },
  ispell: (args) => {
    const scan = dcScan(args, { l: 0, list: 0, a: 0, A: 0, d: 1, p: 1, personal: 1, t: 0, n: 0, x: 0 });
    if (dcAskingFirst(args) || dcAsking(scan)) return [];
    return scan.flags.has("l") || scan.flags.has("a") ? [] : dcTargets([scan.operands[0]]);
  },
};

/** The files a document tool in this segment writes, runner and all. */
function documentWrites(words: string[]): string[] {
  const { words: command, extra } = dcCommand(words);
  const tool = Object.hasOwn(DC_TOOLS, command[0] ?? "") ? DC_TOOLS[command[0]!]! : undefined;
  return dcTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a document tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...documentWrites(words)]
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
