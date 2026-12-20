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

/** One archive or compression tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface ArcScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan an archive tool's arguments past its settings' values, so
 * `tar -cf gen/app.tar src`, `zip -P secret gen/app.zip src/app.js` and
 * `gzip --suffix=.zz gen/app.log` write only what they name:
 * `--file=gen/app.tar`, `--file gen/app.tar`, `-fgen/app.tar` and a
 * single-dash long option all name the same setting, an option that takes
 * several values takes them all (a count of -1 takes every word up to the
 * next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the
 * tool's: tar's `-f` names the archive where zip's `-f` only freshens it,
 * and unzip's `-l` only lists where gzip's `-l` only lists too but tar's
 * `-t` lists where gzip's `-t` tests. Option tables are read with
 * `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting,
 * and a known setting's value is consumed even when it spells `--help` or
 * `--dry-run`, so neither suppresses the write it merely names.
 */
function arcScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): ArcScan {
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
    if (optional.has(name) && !valueLike(args[at + 1])) { record(name, ""); return at; }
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
    if (word.startsWith("--") || (word.length > 2 && countOf(word.slice(1).split("=")[0]!) !== undefined)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name);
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
      if (attached) record(letter, attached);
      else at = consume(letter, count, at);
      break;
    }
  }
  return { operands, options, flags };
}

/**
 * A segment's command with a delegating runner taken off its front, and a
 * tool fetched or run by name read as the tool itself: `uv run ouch compress
 * src gen/app.zip`, `python3 -m zipfile -c gen/app.zip src`,
 * `xvfb-run -a -e gen/xvfb.err 7z a gen/app.7z src` (whose own `-e` error
 * file is a write too) and `timeout 60 tar -cf gen/app.tar src`. A package
 * script (`pnpm run archive`) is not an archive tool.
 */
function arcCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (/^(?:mpirun|mpiexec|orterun|srun|aprun|jsrun)$/.test(verb)) {
      at++;
      const values = new Set(["-np", "-n", "-N", "--np", "--n", "-hostfile", "--hostfile", "-machinefile", "--machinefile",
        "-ppn", "--map-by", "--bind-to", "--rank-by", "-x", "--export", "-env", "--chdir", "-w", "--wd", "--workdir",
        "-p", "--partition", "-A", "--account", "-t", "--time", "-c", "--cpus-per-task", "--mem", "-J", "--job-name",
        "--nodes", "--ntasks", "--ntasks-per-node", "--gpus", "--gres", "-d", "--dependency", "-q", "--qos"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        const eq = word.indexOf("=");
        const name = eq === -1 ? word : word.slice(0, eq);
        if (/^(?:-o|--output|-e|--error)$/.test(name)) extra.push(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1));
        if (eq === -1 && (values.has(name) || /^(?:-o|--output|-e|--error)$/.test(name))) at++;
        else if (eq === -1 && /^-[a-zA-Z]$/.test(word) && "npNwptcAJ".includes(word[1]!)) at++;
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
    const mod = rest[2];
    if (mod === "zipfile") return { words: ["zipfile", ...rest.slice(3)], extra };
    if (mod === "tarfile") return { words: ["tarfile", ...rest.slice(3)], extra };
    if (mod === "gzip") return { words: ["gzip", ...rest.slice(3)], extra };
    return { words: rest, extra };
  }
  if (/^(?:busybox|toybox)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  if (/^(?:python[0-9.]*|perl|ruby|node)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const arcNamed = ({ options }: ArcScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file an archive tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function arcLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const arcTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(arcLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function arcSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += (Object.hasOwn(takes, body) ? takes[body]! : 0);
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === letters.length - 1) at += takes[letters[first]!]!;
  }
  return ["", []];
}

/**
 * Whether a scan only asks for help or a version, or is a dry run, so it
 * writes nothing. Read from the scan, not the raw words: `--help` or
 * `--dry-run` consumed as a known setting's value (`tar --label --help -cf
 * gen/app.tar src`, `zip --comment --dry-run gen/app.zip src`) is a value,
 * never a request, and does not suppress the write.
 */
const arcAsking = (scan: ArcScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version (`7z --help`, `zip help`). */
const arcAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/app.tar.gz` is `gen/app.tar`, and a name with no extension is itself. */
const arcStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name: `gen/app.tar` is `app.tar`. */
const arcBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there; a member's own path is kept under the directory it extracts into. */
const arcPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;
/** A print-only archive reader or inspector: what a pipeline names is the pipeline's, so nothing here. */
const ARC_SILENT = () => [] as string[];

/** The values of a tool's named output options: `shar -o gen/app.shar src` writes `gen/app.shar`, and the sources are only read. */
const arcNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => {
    const scan = arcScan(args, takes);
    return arcAsking(scan) ? [] : arcTargets(arcNamed(scan, ...names));
  };

/** Whether a member name is a pattern the shell or tool expands, so no single file can be named for it. */
const arcPattern = (name: string) => /[*?[\]]/.test(name);

/**
 * Where an extraction lands: the members it names under the destination
 * directory, the destination itself when it names none (their names are the
 * archive's, not the command's), or the working directory (`.`) with neither.
 */
function arcExtracted(dest: string | undefined, members: string[]): string[] {
  const named = members.filter((member) => member !== "-" && !arcPattern(member));
  if (named.length) return arcTargets(named.map((member) => arcPlace(dest, member)));
  return arcTargets([dest ?? "."]);
}

/** An archive name with its extension supplied when it carries none: `zip gen/app src` writes `gen/app.zip`. */
const arcWithExt = (archive: string, ext: string) =>
  arcBase(archive).includes(".") || archive === "-" ? archive : `${archive}${ext}`;

/** A remote archive (`tar -cf host:gen/app.tar src`) is another machine's file, not this repository's. */
const arcRemote = (archive: string | undefined) =>
  archive !== undefined && /^[A-Za-z][\w.-]*:(?!\/\/)/.test(archive) && !archive.startsWith("./");

interface ArcComp {
  suffix: string;
  strip: [RegExp, string][];
  decompress?: boolean;
  unknownOut?: boolean;
  takes?: Record<string, number>;
}

/**
 * One single-file compressor (`gzip`, `xz`, `zstd`, `brotli`, …): compressing
 * appends its suffix beside each operand (`gzip gen/app.log` writes
 * `gen/app.log.gz`, `--suffix=.zz` writes `gen/app.log.zz`), decompressing
 * strips it (`gunzip gen/app.log.gz` writes `gen/app.log`, `.tgz` becoming
 * `.tar`), and `-o`/`--output` or an output directory names where it lands
 * instead. `-c`/`--stdout` streams, `-t` tests and `-l` lists, so those
 * write nothing; a bare `-` or no operand is stdin to stdout. A recursive
 * run over a directory writes inside that directory, whose members the
 * command does not name. The level digits (`-9`) are settings, not files.
 */
function arcCompressor(cfg: ArcComp) {
  return (args: string[]): string[] => {
    const scan = arcScan(args, {
      o: 1, output: 1, S: 1, suffix: 1, D: 1, dictionary: 1, T: 1, threads: 1,
      p: 1, processes: 1, format: 1, "output-dir-flat": 1, "output-dir": 1,
      d: 0, decompress: 0, uncompress: 0, z: 0, compress: 0, c: 0, stdout: 0,
      "to-stdout": 0, t: 0, test: 0, l: 0, list: 0, k: 0, keep: 0, f: 0, force: 0,
      q: 0, quiet: 0, v: 0, verbose: 0, r: 0, recursive: 0, N: 0, name: 0,
      n: 0, "no-name": 0, rm: 0, "no-check": 0, check: 0, "rsyncable": 0,
      "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0, "8": 0, "9": 0,
      ...(cfg.takes ?? {}),
    });
    if (arcAsking(scan)) return [];
    if (["t", "test", "l", "list", "c", "stdout", "to-stdout"].some((name) => scan.flags.has(name))) return [];
    const named = arcNamed(scan, "o", "output");
    if (named.length) return arcTargets(named);
    const decompress = cfg.decompress === true
      || ["d", "decompress", "uncompress"].some((name) => scan.flags.has(name));
    const suffixValue = arcNamed(scan, "S", "suffix").at(-1);
    const format = arcNamed(scan, "format").at(-1);
    const formatSuffix: Record<string, string> = { gzip: ".gz", xz: ".xz", lzma: ".lzma", lz4: ".lz4", zstd: ".zst" };
    const suffix = suffixValue !== undefined && suffixValue !== ""
      ? suffixValue
      : (format !== undefined && Object.hasOwn(formatSuffix, format) ? formatSuffix[format]! : cfg.suffix);
    const dir = arcNamed(scan, "output-dir-flat", "output-dir").at(-1);
    const recursive = scan.flags.has("r") || scan.flags.has("recursive");
    const out: (string | undefined)[] = [];
    for (const operand of scan.operands) {
      if (operand === "-") continue;
      if (recursive && (operand.endsWith("/") || !arcBase(operand).includes("."))) { out.push(operand.replace(/\/$/, "")); continue; }
      let derived: string | undefined;
      if (!decompress) derived = `${operand}${suffix}`;
      else {
        const hit = cfg.strip.find(([pattern]) => pattern.test(operand));
        derived = hit ? operand.replace(hit[0], hit[1]) : (cfg.unknownOut ? `${operand}.out` : undefined);
      }
      if (derived !== undefined) out.push(dir === undefined ? derived : arcPlace(dir, arcBase(derived)));
    }
    return arcTargets(out);
  };
}

const arcGzip = arcCompressor({
  suffix: ".gz", unknownOut: true,
  strip: [[/\.tgz$/i, ".tar"], [/\.taz$/i, ".tar"], [/\.(?:gz|z|zz|gzip)$/i, ""], [/-gz$/i, ""], [/_z$/i, ""]],
  takes: { "level": 1 },
});
const arcGunzip = arcCompressor({
  suffix: ".gz", decompress: true, unknownOut: true,
  strip: [[/\.tgz$/i, ".tar"], [/\.taz$/i, ".tar"], [/\.(?:gz|z|zz|gzip)$/i, ""], [/-gz$/i, ""], [/_z$/i, ""]],
});
const arcBzip2 = arcCompressor({
  suffix: ".bz2", unknownOut: true,
  strip: [[/\.tbz2?$/i, ".tar"], [/\.(?:bz2|bz)$/i, ""]],
  takes: { s: 0, small: 0 },
});
const arcBunzip2 = arcCompressor({
  suffix: ".bz2", decompress: true, unknownOut: true,
  strip: [[/\.tbz2?$/i, ".tar"], [/\.(?:bz2|bz)$/i, ""]],
  takes: { s: 0, small: 0 },
});
const arcXz = arcCompressor({
  suffix: ".xz", unknownOut: true,
  strip: [[/\.txz$/i, ".tar"], [/\.(?:xz|lzma)$/i, ""]],
  takes: {
    C: 1, check: 1, F: 1, "block-size": 1, "block-list": 1, memlimit: 1,
    "memlimit-compress": 1, "memlimit-decompress": 1, "format": 1, "filters": 1,
    "filters1": 1, "filters2": 1, "delta": 1, "lzma1": 1, "lzma2": 1, "x86": 1,
    "powerpc": 1, "ia64": 1, "arm": 1, "armthumb": 1, "sparc": 1, "robot": 0,
    "single-thread": 0, "no-adjust": 0, "ignore-check": 0, "info-memory": 0, "long-help": 0,
  },
});
const arcUnxz = arcCompressor({
  suffix: ".xz", decompress: true, unknownOut: true,
  strip: [[/\.txz$/i, ".tar"], [/\.(?:xz|lzma)$/i, ""]],
  takes: { C: 1, check: 1, F: 1, memlimit: 1, "memlimit-decompress": 1, "ignore-check": 0, "robot": 0 },
});
const arcLzma = arcCompressor({
  suffix: ".lzma", unknownOut: true,
  strip: [[/\.tlz$/i, ".tar"], [/\.lzma$/i, ""]],
  takes: { C: 1, check: 1, F: 1, "block-size": 1, memlimit: 1, "format": 1, "filters": 1, "lzma1": 1, "lzma2": 1 },
});
const arcUnlzma = arcCompressor({
  suffix: ".lzma", decompress: true, unknownOut: true,
  strip: [[/\.tlz$/i, ".tar"], [/\.lzma$/i, ""]],
  takes: { C: 1, check: 1, F: 1, memlimit: 1 },
});
const arcZstd = arcCompressor({
  suffix: ".zst",
  strip: [[/\.zst$/i, ""], [/\.gz$/i, ""], [/\.xz$/i, ""], [/\.lzma$/i, ""], [/\.lz4$/i, ""]],
  takes: {
    "long": 1, "window-log": 1, "chain-log": 1, "hash-log": 1, "search-log": 1,
    "min-match": 1, "target-cdict-size": 1, "dictid": 1, "maxdict": 1, "train": 0,
    "ultra": 0, "no-checksum": 0, "checksum": 0, "no-progress": 0, "progress": 0,
    "single-thread": 0, "adapt": 0, "rsyncable": 0, "sparse": 0, "no-sparse": 0,
    "patch-from": 1, "output-dir-mirror": 1, "filelist": 1, "exclude-compressed": 0,
  },
});
const arcUnzstd = arcCompressor({
  suffix: ".zst", decompress: true,
  strip: [[/\.zst$/i, ""], [/\.gz$/i, ""], [/\.xz$/i, ""], [/\.lzma$/i, ""], [/\.lz4$/i, ""]],
  takes: { "patch-from": 1, "output-dir-mirror": 1, "filelist": 1 },
});
const arcBrotli = arcCompressor({
  suffix: ".br", unknownOut: true,
  strip: [[/\.br$/i, ""]],
  takes: { w: 1, window: 1, "lgwin": 1, "mode": 1, q: 1, "quality": 1, "size-hint": 1, "large-window": 1 },
});
const arcLzip = arcCompressor({
  suffix: ".lz", unknownOut: true,
  strip: [[/\.tlz$/i, ".tar"], [/\.lz$/i, ""]],
  takes: { m: 1, "dictionary-size": 1, b: 1, "match-length-limit": 1, B: 1, "data-size": 1, "volume-size": 1, "member-size": 1, n: 1, threads: 1 },
});
const arcLunzip = arcCompressor({
  suffix: ".lz", decompress: true, unknownOut: true,
  strip: [[/\.tlz$/i, ".tar"], [/\.lz$/i, ""]],
  takes: { B: 1, "data-size": 1 },
});
const arcCompress = arcCompressor({
  suffix: ".Z", unknownOut: true,
  strip: [[/\.Z$/i, ""]],
  takes: { b: 1, "bits": 1 },
});
const arcUncompress = arcCompressor({
  suffix: ".Z", decompress: true, unknownOut: true,
  strip: [[/\.Z$/i, ""]],
});
const arcLrzip = arcCompressor({
  suffix: ".lrz", unknownOut: true,
  strip: [[/\.lrz$/i, ""]],
  takes: {
    L: 1, level: 1, w: 1, window: 1, N: 1, "nice": 1, U: 1, "unlimited": 0,
    "zpaq": 0, "bzip2": 0, "gzip": 0, "lzo": 0, "lzma": 0, "no-compress": 0,
    "threshold": 1, "hash": 0, "info": 0, "check": 0,
  },
});
const arcLrunzip = arcCompressor({
  suffix: ".lrz", decompress: true, unknownOut: true,
  strip: [[/\.lrz$/i, ""]],
});
const arcSnzip = arcCompressor({
  suffix: ".sz", unknownOut: true,
  strip: [[/\.sz$/i, ""]],
  takes: { "format": 1 },
});
const arcFreeze = arcCompressor({
  suffix: ".F", unknownOut: true,
  strip: [[/\.F$/i, ""]],
});
const arcMelt = arcCompressor({
  suffix: ".F", decompress: true, unknownOut: true,
  strip: [[/\.F$/i, ""]],
});

/**
 * `zstd --train` writes its dictionary (`-o` or `dictionary`), not a `.zst`
 * beside each sample; every other zstd run is the compressor above.
 */
function zstdWrites(args: string[]): string[] {
  const scan = arcScan(args, { o: 1, output: 1, train: 0, maxdict: 1, "target-cdict-size": 1, dictid: 1 });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("train")) {
    const named = arcNamed(scan, "o", "output");
    return arcTargets(named.length ? named : ["dictionary"]);
  }
  return arcZstd(args);
}

/**
 * `lz4` names its output as a second operand (`lz4 gen/app.log gen/app.lz4`,
 * `lz4 -d gen/app.lz4 gen/app.log`), derives `.lz4` beside a lone input
 * unless `-m` derives beside each of several, and streams under `-c`.
 */
function lz4Writes(args: string[], decompress = false): string[] {
  const scan = arcScan(args, {
    o: 1, output: 1, D: 1, dictionary: 1, B: 1, "block-size": 1, "block-dependence": 0,
    "block-independence": 0, "content-size": 0, "no-content-size": 0, "content-checksum": 0,
    "no-frame-crc": 0, "frame-crc": 0, "favor-decSpeed": 0, d: 0, decompress: 0,
    z: 0, compress: 0, c: 0, stdout: 0, t: 0, test: 0, l: 0, list: 0, k: 0, keep: 0,
    f: 0, force: 0, q: 0, v: 0, m: 0, multiple: 0, rm: 0, "no-sparse": 0, sparse: 0,
    "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0, "8": 0, "9": 0,
  });
  if (arcAsking(scan)) return [];
  if (["t", "test", "l", "list", "c", "stdout"].some((name) => scan.flags.has(name))) return [];
  const named = arcNamed(scan, "o", "output");
  if (named.length) return arcTargets(named);
  const un = decompress || scan.flags.has("d") || scan.flags.has("decompress");
  const inputs = scan.operands.filter((operand) => operand !== "-");
  if (!inputs.length) return [];
  if (!(scan.flags.has("m") || scan.flags.has("multiple")) && inputs.length >= 2) return arcTargets([inputs[1]]);
  return arcTargets(inputs.map((input) => un ? input.replace(/\.lz4$/i, "") : `${input}.lz4`)
    .filter((derived, at) => derived !== inputs[at]));
}

/**
 * `bgzip` is gzip with an index: `-I` names the `.gzi` it writes beside the
 * compressed file, and `-r` only reindexes, writing `<file>.gz.gzi` alone.
 */
function bgzipWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    I: 1, index: 1, r: 0, reindex: 0, c: 0, stdout: 0, d: 0, decompress: 0,
    t: 0, test: 0, l: 1, level: 1, s: 1, size: 1, "@": 1, threads: 1, f: 0, force: 0, k: 0, keep: 0,
    "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0, "8": 0, "9": 0,
  });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("r") || scan.flags.has("reindex")) {
    const named = arcNamed(scan, "I", "index");
    return arcTargets(named.length ? named : scan.operands.filter((operand) => operand !== "-").map((operand) => `${operand}.gzi`));
  }
  const rest: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (/^(?:-I|--index|-l|--level|-s|--size|-@|--threads)$/.test(word)) { at++; continue; }
    if (/^(?:-I|--index=|-l|--level=|-s|--size=|-@|--threads=)/.test(word) && word.length > 2) continue;
    rest.push(word);
  }
  return arcTargets([...arcGzip(rest), ...arcNamed(scan, "I", "index")]);
}

/** `zopfli` writes the `.gz` beside its operand, `.deflate` or `.zz` under those flags, and streams under `-c`. */
function zopfliWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    i: 1, "iterations": 1, c: 0, stdout: 0, gzip: 0, zlib: 0, deflate: 0,
    v: 0, verbose: 0, "splitting": 1, "blocksplitting": 0, "blocksplittinglast": 0,
    "blocksplittingmax": 1, "lazy": 0,
  });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("c") || scan.flags.has("stdout")) return [];
  const suffix = scan.flags.has("deflate") ? ".deflate" : scan.flags.has("zlib") ? ".zz" : ".gz";
  return arcTargets(scan.operands.filter((operand) => operand !== "-").map((operand) => `${operand}${suffix}`));
}

/**
 * Old-style mode letters (`tar cf gen/app.tar src`, `jar xf gen/app.jar`,
 * `ar rcs gen/libapp.a src/app.o`): each letter is a flag, and the letters
 * that take a value take the following words in order.
 */
function arcOldStyle(args: string[], valueLetters: string): string[] | undefined {
  const first = args[0] ?? "";
  if (!/^[A-Za-z0-9]+$/.test(first) || first.includes(".") || first.includes("/")) return undefined;
  const out: string[] = [];
  let at = 1;
  for (const letter of first) {
    if (valueLetters.includes(letter)) { out.push(`-${letter}`, args[at++] ?? ""); }
    else out.push(`-${letter}`);
  }
  return [...out, ...args.slice(at)];
}

/**
 * `tar` and its kin: `-c`/`-r`/`-u`/`-A` write the archive `-f` names
 * (`tar -cf gen/app.tar src`, `tar cf gen/app.tar src` old-style, a remote
 * `host:` archive or `-f -` writing no local file), `-x` extracts the
 * members it names into `-C`'s directory (or `--one-top-level`'s, or the
 * archive's stem under a bare `--one-top-level`, or the working directory),
 * and `-t` lists and `-d` compares without writing. A `-g` snapshot and an
 * `--index-file` are writes of their own in any mode; `--to-stdout` streams
 * an extraction. The `-C` of a creation is where sources are read from,
 * never where the archive lands, and an `--exclude` pattern is not a file.
 * `-W` is the one letter the kin disagree on: GNU tar's `-W`/`--verify`
 * (like `-w`/`--interactive`/`--confirmation`) is a bare flag, so the word
 * after it is the next option or a member operand, while bsdtar's
 * `-W longopt=value` takes that long option as its value.
 */
function tarWrites(args: string[], bsd = false): string[] {
  const old = /^[A-Za-z]*[cxtruAd][A-Za-z0-9]*$/.test(args[0] ?? "") && !args[0]!.startsWith("-")
    ? arcOldStyle(args, bsd ? "fbCTXILVgFW" : "fbCTXILVgF") : undefined;
  const scan = arcScan(old ?? args, {
    f: 1, file: 1, C: 1, directory: 1, T: 1, "files-from": 1, X: 1, "exclude-from": 1,
    exclude: 1, transform: 1, I: 1, "use-compress-program": 1, L: 1, "tape-length": 1,
    b: 1, "blocking-factor": 1, V: 1, label: 1, g: 1, "listed-incremental": 1,
    "index-file": 1, "checkpoint-action": 1, warning: 1, owner: 1, group: 1, mode: 1,
    format: 1, sort: 1, "strip-components": 1, "one-top-level": 1, "add-file": 1,
    "atime-preserve": 1, "clamp-mtime": 1, mtime: 1, "newer": 1, N: 1, "newer-mtime": 1,
    "exclude-vcs-ignores": 0, "exclude-vcs": 0, "exclude-caches": 0, "exclude-caches-all": 0,
    "exclude-caches-under": 0, "exclude-backups": 0, "exclude-tag": 1, "exclude-tag-all": 1,
    "exclude-tag-under": 1, "hard-dereference": 0, h: 0, dereference: 0, p: 0,
    "preserve-permissions": 0, s: 0, "same-order": 0, "seek": 0, "no-seek": 0,
    "occurrence": 1, "delay-directory-restore": 0, "overwrite": 0, "overwrite-dir": 0,
    "remove-files": 0, "skip-old-files": 0, "keep-newer-files": 0, "keep-old-files": 0,
    "no-overwrite-dir": 0, "recursive-unlink": 0, "anchored": 0, "no-anchored": 0,
    "ignore-case": 0, "no-ignore-case": 0, "wildcards": 0, "no-wildcards": 0,
    "wildcards-match-slash": 0, "no-wildcards-match-slash": 0, "verbatim-files-from": 0,
    "null": 0, "no-null": 0, "same-owner": 0, "no-same-owner": 0,
    "numeric-owner": 0, "delay": 0, "totals": 1, "checkpoint": 1, "record-size": 1,
    R: 0, "block-number": 0, "show-omitted-dirs": 0, "show-snapshot-field-ranges": 0,
    "show-transformed-names": 0, "show-defaults": 0, "test-label": 1, "utc": 0,
    "full-time": 0, "quoting-style": 1, "backup": 1, "suffix": 1, "force-local": 0,
    "rsh-command": 1, "multi-volume": 0, M: 0, "read-full-records": 0, B: 0,
    "ignore-zeros": 0, i: 0, "ignore-failed-read": 0, "one-file-system": 0,
    "no-recursion": 0, "recursion": 0, "sparse": 0, S: 0, "absolute-names": 0, P: 0,
    "preserve": 0, "same-permissions": 0, "touch": 0, m: 0, "modification-time": 0,
    "level": 1, "incremental": 0, G: 0, "new-volume-script": 1,
    F: 1, "info-script": 1, "volno-file": 1, "auto-compress": 0, a: 0, z: 0, gzip: 0,
    gunzip: 0, ungzip: 0, j: 0, bzip2: 0, J: 0, xz: 0, lzma: 0, lzip: 0, lzop: 0,
    zstd: 0, v: 0, verbose: 0, w: 0, interactive: 0,
    confirmation: 0, k: 0, U: 0, "unlink-first": 0,
    W: bsd ? 1 : 0, "verify": 0, "compare": 0, diff: 0, d: 0, delete: 0, c: 0, create: 0,
    x: 0, extract: 0, get: 0, t: 0, list: 0, r: 0, append: 0, u: 0, update: 0,
    A: 0, catenate: 0, concatenate: 0, "to-stdout": 0, O: 0, "to-command": 1,
    "restrict": 0, "no-auto-compress": 0, "no-check-device": 0, "check-device": 0,
    "no-delay-directory-restore": 0, "no-ignore-command-error": 0, "ignore-command-error": 0,
    "no-quote-chars": 1, "quote-chars": 1, "no-same-permissions": 0, "pax-option": 1,
    "posix": 0, "acls": 0, "no-acls": 0, "selinux": 0, "no-selinux": 0, "xattrs": 0,
    "no-xattrs": 0, "xattrs-exclude": 1, "xattrs-include": 1, "hole-detection": 1,
    "sparse-version": 1, "show-stored-names": 0, "keep-directory-symlink": 0,
    "insecure": 0, "secure": 0, "chroot": 0, "clear-nochange-fflags": 0, "fflags": 0,
    "hfsCompression": 0, "mac-metadata": 0, "no-mac-metadata": 0, "norecurse": 0,
    "options": 1, "passphrase": 1, "resync": 0, "safe-writes": 0, "strip": 0,
    "fast-read": 0,
  }, new Set(["one-top-level", "totals", "atime-preserve", "backup"]));
  if (arcAsking(scan)) return [];
  const extra = arcTargets([...arcNamed(scan, "g", "listed-incremental"), ...arcNamed(scan, "index-file"), ...arcNamed(scan, "volno-file")]);
  const archive = arcNamed(scan, "f", "file").at(-1);
  const mode = ["c", "create", "r", "append", "u", "update", "A", "catenate", "concatenate"]
    .some((name) => scan.flags.has(name)) ? "create"
    : ["x", "extract", "get"].some((name) => scan.flags.has(name)) ? "extract"
    : scan.flags.has("delete") ? "delete"
    : ["t", "list", "d", "compare", "diff"].some((name) => scan.flags.has(name)) ? "read" : "";
  if (mode === "create" || mode === "delete") {
    return arcTargets([...(arcRemote(archive) ? [] : [archive]), ...extra]);
  }
  if (mode === "extract") {
    if (scan.flags.has("O") || scan.flags.has("to-stdout") || arcNamed(scan, "to-command").length) return extra;
    const top = arcNamed(scan, "one-top-level").at(-1);
    const dest = arcNamed(scan, "C", "directory").at(-1)
      ?? (top === undefined ? undefined : top !== "" ? top : archive === undefined ? undefined : arcStem(arcBase(archive)).replace(/\.tar$/i, ""));
    return arcTargets([...arcExtracted(dest, scan.operands), ...extra]);
  }
  if (mode === "read") return extra;
  return [];
}

/**
 * `zip` writes the archive that is its first operand, supplying `.zip` when
 * the name carries no extension (`zip gen/app src/app.js` writes
 * `gen/app.zip`), a split run also writing its first volume (`gen/app.z01`),
 * and a repair (`-FF`) only the `--out` archive it names. `-T` only tests,
 * `-P`'s password and the `-x`/`-i` patterns are not files, and `-` streams.
 */
function zipWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    P: 1, password: 1, b: 1, "temp-path": 1, n: 1, suffixes: 1, t: 1, tt: 1,
    x: -1, exclude: -1, i: -1, include: -1, s: 1, "split-size": 1, O: 1, out: 1,
    "archive-comment": 0, r: 0, recurse: 0, "recurse-paths": 0, j: 0, "junk-paths": 0,
    f: 0, freshen: 0, u: 0, update: 0, m: 0, move: 0, d: 0, delete: 0, e: 0, encrypt: 0,
    q: 0, quiet: 0, v: 0, verbose: 0, y: 0, symlinks: 0, o: 0, "latest-time": 0,
    z: 0, c: 0, A: 0, "adjust-sfx": 0, T: 0, test: 0, F: 0, fix: 0, FF: 0, "fixfix": 0,
    FS: 0, "filesync": 0, LA: 0, "log-append": 0, LF: 1, "log-filepath": 1,
    "names-stdin": 0, "unicode": 0, UN: 1, "show-files": 0, SF: 0, "copy": 0,
    "copy-entries": 0, "must-match": 0, MM: 0, "grow": 0, g: 0, "no-dir-entries": 0, D: 0,
    "no-extra": 0, X: 0, "extra-fields": 0, "no-time": 0, UT: 0, "local-time": 0,
    "set-os": 0, "os": 1, "scan-no-count": 0, "scan-count": 0, "key": 1, "cert": 1,
    "sign": 0, "verify": 0, "encryption": 1, "compression": 1, "method": 1,
    "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0, "8": 0, "9": 0,
  });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("T") || scan.flags.has("test")) return [];
  if (scan.flags.has("FF") || scan.flags.has("fixfix") || scan.flags.has("F") || scan.flags.has("fix")) {
    return arcTargets(arcNamed(scan, "O", "out"));
  }
  const archive = scan.operands[0];
  if (archive === undefined || archive === "-") return [];
  const named = arcWithExt(archive, ".zip");
  const split = arcNamed(scan, "s", "split-size").length > 0;
  return arcTargets(split ? [`${arcStem(named)}.z01`, named] : [named]);
}

/**
 * `unzip` extracts the members it names into `-d`'s directory or the working
 * directory; `-l`, `-v`, `-t`, `-z`, `-Z`, `-p` and `-c` only list, test or
 * stream, and `-P`'s password and the `-x` patterns are not files.
 */
function unzipWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    d: 1, P: 1, x: -1, S: 1, "charset": 1, O: 1, I: 1, "cmod": 1,
    l: 0, v: 0, t: 0, z: 0, Z: 0, p: 0, c: 0, j: 0, o: 0, n: 0, q: 0, qq: 0,
    a: 0, aa: 0, b: 0, f: 0, u: 0, X: 0, K: 0, M: 0, L: 0, U: 0, "1": 0, "2": 0,
  });
  if (arcAsking(scan)) return [];
  if (["l", "v", "t", "z", "Z", "p", "c"].some((name) => scan.flags.has(name))) return [];
  const [archive, ...members] = scan.operands;
  if (archive === undefined) return [];
  return arcExtracted(arcNamed(scan, "d").at(-1), members);
}

/** `zipnote -w` rewrites the archive's comments in place; without `-w` it only prints them. */
function zipnoteWrites(args: string[]): string[] {
  const scan = arcScan(args, { w: 0, "write": 0 });
  if (arcAsking(scan)) return [];
  return scan.flags.has("w") || scan.flags.has("write") ? arcTargets([scan.operands[0]]) : [];
}

/** `zipcloak` encrypts or decrypts its archive in place, or into the `-O` archive it names; `-P` is a password. */
function zipcloakWrites(args: string[]): string[] {
  const scan = arcScan(args, { P: 1, password: 1, O: 1, out: 1, d: 0, decrypt: 0, q: 0, quiet: 0, v: 0, verbose: 0 });
  if (arcAsking(scan)) return [];
  const named = arcNamed(scan, "O", "out");
  return arcTargets(named.length ? named : [scan.operands[0]]);
}

/** `zipsplit` writes its volumes beside the archive (`gen/app.z01` onward, the last `gen/app.zip`), or under `-b`'s basename. */
function zipsplitWrites(args: string[]): string[] {
  const scan = arcScan(args, { n: 1, b: 1, p: 0, t: 0, v: 0, q: 0, s: 0 });
  if (arcAsking(scan)) return [];
  const archive = scan.operands[0];
  if (archive === undefined) return [];
  const base = arcNamed(scan, "b").at(-1) ?? arcStem(archive);
  return arcTargets([`${base}.z01`, `${base}.zip`]);
}

/**
 * `7z` and its kin take a command letter first: `a`/`u`/`d`/`rn` write the
 * archive operand, `x`/`e` extract into the `-o` directory (attached, as
 * `-ogen/out`, or the working directory) unless `-so` streams, and
 * `l`/`t`/`h`/`b`/`i` only list, test, hash or benchmark. Switches carry
 * their values attached (`-tzip`, `-mx=9`, `-psecret`, `-x!*.log`), so a
 * switch word is never an operand and its value is never a file.
 */
function sevenZipWrites(args: string[]): string[] {
  let command = "";
  const operands: string[] = [];
  let dest: string | undefined;
  let stream = false;
  let ended = false;
  for (const word of args) {
    if (!ended && word === "--") { ended = true; continue; }
    if (!ended && word.startsWith("-") && word !== "-") {
      if (word === "-so") stream = true;
      else if (word.startsWith("-o") && word.length > 2) dest = word.slice(2);
      else if (word === "-o") dest = "";
      else if (dest === "") dest = word;
      continue;
    }
    if (dest === "") { dest = word; continue; }
    if (!command && operands.length === 0 && /^[a-z]+$/.test(word)) { command = word; continue; }
    operands.push(word);
  }
  if (["l", "t", "h", "b", "i"].includes(command)) return [];
  const [archive, ...members] = operands;
  if (archive === undefined) return [];
  if (["a", "u", "d", "rn"].includes(command)) return arcTargets([archive === "-" ? undefined : archive]);
  if (command === "x" || command === "e") {
    if (stream) return [];
    return arcExtracted(dest === "" ? undefined : dest, members);
  }
  return [];
}

interface ArcCommandCfg {
  create: string[];
  extract: string[];
  silent: string[];
  inplace?: string[];
  ext?: string;
  takes?: Record<string, number>;
}

/**
 * A command-letter archiver (`rar`, `arj`, `lha`, `zoo`, `arc`, `unrar`,
 * `unace`, `unarj`): its create commands write the archive operand
 * (supplying the extension when the name carries none), its delete and
 * comment commands rewrite it in place, its extract commands land the
 * members they name in a trailing destination directory or the working
 * directory, and its list and test commands write nothing. A password or
 * exclusion switch carries its value attached, never as a file.
 */
function arcCommandArchive(cfg: ArcCommandCfg) {
  return (args: string[]): string[] => {
    const [command, ...rest] = args;
    if (command === undefined || command.startsWith("-")) return [];
    const scan = arcScan(rest, {
      p: 1, x: 1, i: 1, v: 1, m: 1, o: 0, r: 0, y: 0, ep: 0, ep1: 0, ep2: 0, ep3: 0,
      "password": 1, "exclude": 1, "include": 1, ...(cfg.takes ?? {}),
    });
    if (arcAsking(scan)) return [];
    const [archive, ...tail] = scan.operands;
    if (archive === undefined) return [];
    if (cfg.silent.includes(command)) return [];
    if (cfg.create.includes(command)) return arcTargets([arcWithExt(archive, cfg.ext ?? "")]);
    if ((cfg.inplace ?? []).includes(command)) return arcTargets([archive]);
    if (cfg.extract.includes(command)) {
      const dest = tail.length && tail.at(-1)!.endsWith("/") ? tail.at(-1)!.replace(/\/$/, "") : undefined;
      const members = dest === undefined ? tail : tail.slice(0, -1);
      return arcExtracted(dest, members);
    }
    return [];
  };
}

const arcRar = arcCommandArchive({
  create: ["a", "u", "f", "m"], extract: ["x", "e"], silent: ["l", "v", "t", "p", "i"],
  inplace: ["d", "k", "s", "c", "rr", "rv"], ext: ".rar",
  takes: { s: 1, t: 1, z: 1, w: 1, "workdir": 1, "log": 1, "cfg": 1 },
});
const arcUnrar = arcCommandArchive({
  create: [], extract: ["x", "e"], silent: ["l", "v", "t", "p", "i"], ext: ".rar",
  takes: { w: 1 },
});
const arcArj = arcCommandArchive({
  create: ["a", "u", "m", "f"], extract: ["x", "e"], silent: ["l", "v", "t", "p", "w"],
  inplace: ["d", "c", "k", "y"], ext: ".arj",
  takes: { w: 1, "workdir": 1, g: 1, "garble": 1, "password": 1 },
});
const arcLha = arcCommandArchive({
  create: ["c", "a", "u", "m", "f"], extract: ["x", "e"], silent: ["l", "v", "t", "p"],
  inplace: ["d"], ext: ".lzh",
  takes: { w: 1, "workdir": 1, g: 1 },
});
const arcLhasa = arcCommandArchive({
  create: [], extract: ["x", "e"], silent: ["l", "v", "t", "p"], ext: ".lzh",
});
const arcZoo = arcCommandArchive({
  create: ["a", "u", "f"], extract: ["x", "e"], silent: ["l", "v", "t", "p"],
  inplace: ["d", "c"], ext: ".zoo",
});
const arcArc = arcCommandArchive({
  create: ["a", "u", "m", "f"], extract: ["x", "e"], silent: ["l", "v", "t", "p"],
  inplace: ["d", "c", "k"], ext: ".arc",
});
const arcUnace = arcCommandArchive({
  create: [], extract: ["x", "e"], silent: ["l", "v", "t", "p"], ext: ".ace",
});
const arcUnarj = arcCommandArchive({
  create: [], extract: ["x", "e"], silent: ["l", "v", "t", "p"], ext: ".arj",
});

/**
 * `ar` writes the archive operand of its create, replace, delete and move
 * modes (`ar rcs gen/libapp.a src/app.o`, `ar d gen/libapp.a app.o`),
 * extracts the members it names into the working directory, and only lists
 * or prints under `t`/`p`. `ranlib` rewrites each archive's index in place.
 */
function arWrites(args: string[]): string[] {
  const old = /^[A-Za-z]+$/.test(args[0] ?? "") && !args[0]!.startsWith("-")
    ? arcOldStyle(args, "X") : undefined;
  const scan = arcScan(old ?? args, {
    plugin: 1, X: 1, "target": 1, "output": 1, "record-libdeps": 1,
    r: 0, q: 0, d: 0, m: 0, x: 0, t: 0, p: 0, s: 0, c: 0, v: 0, u: 0, a: 0, b: 0,
    i: 0, o: 0, P: 0, T: 0, D: 0, U: 0, "deterministic": 0, "thin": 0,
  });
  if (arcAsking(scan)) return [];
  const [archive, ...members] = scan.operands;
  if (archive === undefined) return [];
  if (scan.flags.has("t") || scan.flags.has("p")) return [];
  if (scan.flags.has("x")) return arcExtracted(undefined, members);
  if (["r", "q", "d", "m", "s"].some((name) => scan.flags.has(name))) {
    return arcTargets([...arcNamed(scan, "output"), archive]);
  }
  return [];
}

/** `ranlib` rewrites the symbol index of each archive it names, in place. */
function ranlibWrites(args: string[]): string[] {
  const scan = arcScan(args, { plugin: 1, target: 1, D: 0, U: 0, deterministic: 0, t: 0, v: 0, V: 0 });
  if (arcAsking(scan)) return [];
  return arcTargets(scan.operands);
}

/**
 * `jar` writes the archive its `f` letter names on create and update
 * (`jar cf gen/app.jar -C classes .`, `--create --file=gen/app.jar`),
 * extracts the members it names into the working directory, only lists
 * under `t`, and `-i` rewrites the archive's index in place. The `-C`
 * directory and `-m` manifest of a creation are only read.
 */
function jarWrites(args: string[]): string[] {
  const old = /^[A-Za-z0-9]+$/.test(args[0] ?? "") && !args[0]!.startsWith("-")
    ? arcOldStyle(args, "fmeCi") : undefined;
  const scan = arcScan(old ?? args, {
    f: 1, file: 1, m: 1, manifest: 1, e: 1, "main-class": 1, C: 1, i: 1,
    release: 1, "module-version": 1, "hashes": 1, "describe-module": 0,
    c: 0, create: 0, u: 0, update: 0, x: 0, extract: 0, t: 0, list: 0,
    v: 0, verbose: 0, M: 0, "no-manifest": 0, "0": 0, "store-only": 0,
    J: 0, "multi-release": 0, "validate": 0, "generate-index": 1,
  });
  if (arcAsking(scan)) return [];
  const archive = arcNamed(scan, "f", "file").at(-1);
  const index = arcNamed(scan, "i", "generate-index");
  if (scan.flags.has("t") || scan.flags.has("list")) return [];
  if (scan.flags.has("x") || scan.flags.has("extract")) {
    return arcExtracted(undefined, scan.operands);
  }
  if (["c", "create", "u", "update"].some((name) => scan.flags.has(name))) return arcTargets([archive]);
  if (index.length) return arcTargets(index);
  return [];
}

/**
 * `cpio` writes the archive `-O`/`-F` names on copy-out (stdout with
 * neither), extracts into `-D`'s directory or the working directory on
 * copy-in, copies into the destination operand on pass-through, and only
 * lists under `-t`. The `-H` format and `-E` pattern file are not outputs.
 */
function cpioWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    O: 1, I: 1, F: 1, file: 1, H: 1, format: 1, E: 1, "pattern-file": 1,
    R: 1, owner: 1, D: 1, directory: 1, "message": 1, M: 1, "rsh-command": 1,
    "io-size": 1, B: 0, "block-size": 1, C: 1, "create": 0, o: 0, i: 0, p: 0,
    "pass-through": 0, t: 0, list: 0, d: 0, "make-directories": 0, m: 0,
    "preserve-modification-time": 0, v: 0, verbose: 0, u: 0, unconditional: 0,
    a: 0, "reset-access-time": 0, A: 0, append: 0, c: 0, f: 0, "nonmatching": 0,
    k: 0, L: 0, dereference: 0, l: 0, link: 0, n: 0, numeric: 0, q: 0, r: 0,
    rename: 0, s: 0, S: 0, b: 0, "swap": 0, "sparse": 0, "only-verify-crc": 0,
    "no-absolute-filenames": 0, "quiet": 0, "warning": 1,
    "reproducible": 0, "force-local": 0, "absolute-filenames": 0, "no-preserve-owner": 0,
    "preserve-owner": 0, "null": 0, "0": 0, "one-file-system": 0, "ignore-devno": 0,
    "ignore-dir": 0, "renumber-inodes": 0, "delay": 0, "insecure": 0,
  });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("t") || scan.flags.has("list")) return [];
  if (scan.flags.has("p") || scan.flags.has("pass-through")) {
    const dest = scan.operands.at(-1);
    return dest === undefined ? [] : arcTargets([dest]);
  }
  if (scan.flags.has("o") || scan.flags.has("create")) {
    return arcTargets(arcNamed(scan, "O", "F", "file"));
  }
  if (scan.flags.has("i")) {
    return arcExtracted(arcNamed(scan, "D", "directory").at(-1), scan.operands);
  }
  return [];
}

/**
 * `pax` writes the archive `-f` names on `-w` (stdout with none), extracts
 * into the working directory on `-r`, copies into the destination operand
 * on `-rw`, and only lists with neither. An `-s` substitution and an `-o`
 * option string are not files.
 */
function paxWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    f: 1, s: 1, o: 1, x: 1, b: 1, T: 1, U: 1, g: 1, "format": 1, "options": 1,
    r: 0, read: 0, w: 0, write: 0, a: 0, append: 0, v: 0, verbose: 0, d: 0,
    "no-recurse": 0, i: 0, interactive: 0, k: 0, l: 0, link: 0, L: 0, dereference: 0,
    n: 0, p: 1, t: 0, u: 0, update: 0, X: 0, "one-file-system": 0, z: 0, j: 0, J: 0,
    "insecure": 0, "secure": 0, "chroot": 0,
  });
  if (arcAsking(scan)) return [];
  const read = scan.flags.has("r") || scan.flags.has("read");
  const write = scan.flags.has("w") || scan.flags.has("write") || scan.flags.has("a") || scan.flags.has("append");
  if (read && write) {
    const dest = scan.operands.at(-1);
    return dest === undefined ? [] : arcTargets([dest]);
  }
  if (write) return arcTargets(arcNamed(scan, "f"));
  if (read) return arcExtracted(undefined, scan.operands);
  return [];
}

/**
 * `dar` writes the first slice of the archive base `-c` names
 * (`dar -c gen/app -R src` writes `gen/app.1.dar`), extracts `-x`'s base
 * into `-R`'s root or the working directory, and only lists, tests or
 * compares under `-l`/`-t`/`-d`. A `-B` configuration is only read.
 */
function darWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    c: 1, create: 1, x: 1, extract: 1, l: 1, list: 1, t: 1, test: 1, d: 1, diff: 1,
    R: 1, root: 1, B: 1, config: 1, s: 1, "slice-size": 1, z: 1, compression: 1,
    g: 1, P: 1, X: 1, I: 1, u: 1, "user": 1, e: 1, "encryption": 1, K: 1, "key": 1,
    "crypto": 1, "hash": 1, "sign": 1, "verify": 1, "slice": 1, "first-slice": 1,
    "min-digits": 1, "backup-hook": 1, "execute": 1, E: 1, "on-fly-isolate": 1,
    "isolate": 1, C: 1, "merge": 1, "add": 1, "ref": 1, A: 1, "auxiliary": 1,
    "aux-ref": 1, "overwriting-policy": 1, "comparison-field": 1, "alter": 1,
    n: 0, "no-warn": 0, w: 0, "no-overwrite": 0, D: 0, "empty": 0, "empty-dir": 0,
    a: 0, "sequential-read": 0, "in-place": 0, "delta": 0, "nodelta": 0,
    "sparse": 0, "no-sparse": 0, "fsa-scope": 1, "ignore-owner": 0, "same-owner": 0,
  });
  if (arcAsking(scan)) return [];
  const created = arcNamed(scan, "c", "create").at(-1);
  if (created !== undefined) return arcTargets([`${created}.1.dar`]);
  const extracted = arcNamed(scan, "x", "extract").at(-1);
  if (extracted !== undefined) return arcExtracted(arcNamed(scan, "R", "root").at(-1), scan.operands);
  return [];
}

/** `unar` extracts each archive it names into `-o`'s directory or the working directory; `-p` is a password and `-e` an encoding. */
function unarWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    o: 1, "output-directory": 1, p: 1, password: 1, e: 1, encoding: 1, i: 1, indexes: 1,
    f: 0, force: 0, r: 0, "force-rename": 0, d: 0, "force-directory": 0,
    s: 0, "no-directory": 0, k: 0, "skip": 0, q: 0, quiet: 0, D: 0, "no-recursion": 0,
    "copy-time": 0, "no-copy-time": 0,
  });
  if (arcAsking(scan)) return [];
  if (!scan.operands.length) return [];
  return arcExtracted(arcNamed(scan, "o", "output-directory").at(-1), []);
}

/** `cabextract` extracts into `-d`'s directory or the working directory; `-l` lists, `-t` tests and `-p` streams. */
function cabextractWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    d: 1, directory: 1, F: 1, filter: 1, f: 0, "lowercase": 0, l: 0, list: 0,
    t: 0, test: 0, p: 0, pipe: 0, q: 0, quiet: 0, v: 0, verbose: 0, "fix": 0,
    "single": 0, "list-sizes": 0, "encoding": 1, e: 1,
  });
  if (arcAsking(scan)) return [];
  if (["l", "list", "t", "test", "p", "pipe"].some((name) => scan.flags.has(name))) return [];
  if (!scan.operands.length) return [];
  return arcExtracted(arcNamed(scan, "d", "directory").at(-1), []);
}

/**
 * `gcab` writes the archive `-c` names (or `-f`'s), extracts `-x`'s archive
 * into `-C`'s directory or the working directory, and only lists under `-l`.
 * `lcab` writes the archive that is its last operand.
 */
function gcabWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    c: 1, create: 1, x: 0, extract: 0, l: 0, list: 0, f: 1, file: 1, C: 1, directory: 1,
    z: 0, compress: 0, v: 0, verbose: 0, "reserved": 1, "set-id": 1,
  });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("l") || scan.flags.has("list")) return [];
  const created = arcNamed(scan, "c", "create").at(-1) ?? (scan.operands.length && !scan.flags.has("x") && !scan.flags.has("extract") ? arcNamed(scan, "f", "file").at(-1) : undefined);
  if (created !== undefined) return arcTargets([created]);
  if (scan.flags.has("x") || scan.flags.has("extract")) {
    return arcExtracted(arcNamed(scan, "C", "directory").at(-1), []);
  }
  return [];
}

function lcabWrites(args: string[]): string[] {
  const scan = arcScan(args, { r: 0, recursive: 0, n: 0, "no-compress": 0, q: 0, quiet: 0, v: 0, verbose: 0 });
  if (arcAsking(scan)) return [];
  return scan.operands.length >= 2 ? arcTargets([scan.operands.at(-1)]) : [];
}

/** `shar` streams its archive unless `-o` names the file; `unshar` extracts into `-d`'s directory or the working directory. */
function unsharWrites(args: string[]): string[] {
  const scan = arcScan(args, { d: 1, directory: 1, c: 0, overwrite: 0, f: 0, force: 0 });
  if (arcAsking(scan)) return [];
  if (!scan.operands.length) return [];
  return arcExtracted(arcNamed(scan, "d", "directory").at(-1), []);
}

/**
 * `zpaq` and `zpaqfranz` write the archive operand of `a`/`add`, extract
 * `x`'s archive into `-to`'s directory or the working directory, and only
 * list, test or verify under `l`/`t`/`v`. A `-key` and `-method` are settings.
 */
function zpaqWrites(args: string[]): string[] {
  const [command, ...rest] = args;
  if (command === undefined || command.startsWith("-")) return [];
  const scan = arcScan(rest, {
    to: 1, method: 1, key: 1, until: 1, since: 1, index: 1, config: 1, "output": 1,
    f: 0, force: 0, r: 0, recursive: 0, "all": 0, "summary": 0, "quiet": 0,
  });
  if (arcAsking(scan)) return [];
  const [archive, ...members] = scan.operands;
  if (archive === undefined) return [];
  if (["a", "add"].includes(command)) return arcTargets([arcWithExt(archive, ".zpaq")]);
  if (["x", "extract"].includes(command)) return arcExtracted(arcNamed(scan, "to").at(-1), members);
  return [];
}

/**
 * `ouch` writes the output operand of `compress` and extracts `decompress`'s
 * archive into `-d`'s directory or the working directory; `list` only prints.
 * The atool family packs into `apack`'s archive operand, unpacks into
 * `aunpack`'s `-X` directory, and repacks into `arepack`'s second archive.
 */
function ouchWrites(args: string[]): string[] {
  if (/^(?:--dry-run|--help|--version)$/.test(args[0] ?? "")) return [];
  const [command, rest] = arcSub(args, { format: 1, dir: 1, d: 1 });
  const scan = arcScan(rest, {
    d: 1, dir: 1, format: 1, "password": 1, y: 0, yes: 0, q: 0, quiet: 0,
    "gitignore": 0, "hidden": 0, "level": 1, l: 1,
  });
  if (arcAsking(scan)) return [];
  if (command === "compress" || command === "c") {
    return scan.operands.length >= 2 ? arcTargets([scan.operands.at(-1)]) : [];
  }
  if (command === "decompress" || command === "d" || command === "unpack") {
    if (!scan.operands.length) return [];
    return arcExtracted(arcNamed(scan, "d", "dir").at(-1), []);
  }
  return [];
}

function apackWrites(args: string[]): string[] {
  const scan = arcScan(args, { F: 1, format: 1, e: 1, explain: 0, v: 0, verbose: 0, q: 0, quiet: 0, f: 0, force: 0 });
  if (arcAsking(scan)) return [];
  return scan.operands.length >= 2 ? arcTargets([arcWithExt(scan.operands[0]!, ".tar.gz")]) : [];
}

function aunpackWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    X: 1, "extract-to": 1, F: 1, format: 1, e: 1, explain: 0, v: 0, verbose: 0,
    q: 0, quiet: 0, f: 0, force: 0, D: 0, "subdir": 0, "save-outdir": 1,
  });
  if (arcAsking(scan)) return [];
  if (!scan.operands.length) return [];
  return arcExtracted(arcNamed(scan, "X", "extract-to").at(-1), []);
}

function arepackWrites(args: string[]): string[] {
  const scan = arcScan(args, { F: 1, format: 1, e: 1, explain: 0, v: 0, verbose: 0, q: 0, quiet: 0, f: 0, force: 0 });
  if (arcAsking(scan)) return [];
  return scan.operands.length >= 2 ? arcTargets([scan.operands[1]]) : [];
}

/** `dtrx` extracts each archive into the directory named by its stem beside it; `unp` extracts into the working directory. */
function dtrxWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    n: 0, "non-interactive": 0, o: 0, overwrite: 0, r: 0, recursive: 0,
    "one": 1, "flat": 0, "list": 0, l: 0, v: 0, verbose: 0, q: 0, quiet: 0,
  });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("l") || scan.flags.has("list")) return [];
  return arcTargets(scan.operands.map((archive) => arcStem(archive).replace(/\.(?:tar|zip|7z)$/i, "")));
}

function unpWrites(args: string[]): string[] {
  const scan = arcScan(args, { u: 0, update: 0, s: 0, simulate: 0, v: 0, verbose: 0 });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("s") || scan.flags.has("simulate")) return [];
  return scan.operands.length ? arcExtracted(undefined, []) : [];
}

/**
 * An ISO image writer (`genisoimage`, `mkisofs`, `xorriso -as mkisofs`)
 * writes the `-o` image it names; the volume, publisher and boot-image
 * settings are not outputs, and the source tree is only read. Native
 * `xorriso` writes its `-outdev` image, or extracts `-indev`'s into the
 * destination operand of `-extract`.
 */
function isoWrites(args: string[]): string[] {
  const scan = arcScan(args, {
    o: 1, output: 1, V: 1, volid: 1, A: 1, appid: 1, publisher: 1, p: 1, preparer: 1,
    b: 1, "eltorito-boot": 1, c: 1, "eltorito-catalog": 1, "boot-load-size": 1,
    "boot-info-table": 0, "no-emul-boot": 0, "eltorito-alt-boot": 0, e: 1, "efi-boot": 1,
    g: 1, graft: 1, "path-list": 1, "exclude-list": 1, x: 1, exclude: 1, m: 1,
    "exclude-glob": 1, i: 1, "include-list": 1, "sort": 1, "hide": 1, "hide-joliet": 1,
    "hide-list": 1, "hide-joliet-list": 1, "new-dir-mode": 1, "dir-mode": 1, "file-mode": 1,
    uid: 1, gid: 1, "modification-date": 1, "copyright": 1, abstract: 1, biblio: 1,
    "sysid": 1, "volset": 1, "volset-size": 1, "volset-seqno": 1,
    "eltorito-platform": 1, "efi-boot-part": 1,
    "appended-part": 1, "append-partition": 1, "partition-cyl-align": 0,
    J: 0, joliet: 0, R: 0, "rock": 0, r: 0, "rational-rock": 0, U: 0, "untranslated-filenames": 0,
    D: 0, "disable-deep-relocation": 0, N: 0, "omit-version-number": 0, L: 0,
    "allow-leading-dots": 0, "allow-lowercase": 0, "allow-multidot": 0, "iso-level": 1,
    "max-iso9660-filenames": 0, "no-iso-translate": 0, "relaxed-filenames": 0,
    "follow-links": 0, f: 0, "cache-inodes": 0, "no-cache-inodes": 0, "check-oldnames": 0,
    "check-session": 1, M: 1, "prev-session": 1, C: 1, "cdrecord-params": 1,
    "print-size": 0, "quiet": 0, q: 0, v: 0, verbose: 0, "verbose-level": 1,
    "split-output": 0, "split-size": 1, "stream-media-size": 1, "stream-file-name": 1,
    "hfs": 0, "apple": 0, "netatalk": 0, "double": 0, "probe": 0,
  });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("print-size")) return [];
  return arcTargets(arcNamed(scan, "o", "output"));
}

function xorrisoWrites(args: string[]): string[] {
  if (args[0] === "-as" && (args[1] === "mkisofs" || args[1] === "genisoimage")) return isoWrites(args.slice(2));
  const scan = arcScan(args, {
    outdev: 1, indev: 1, dev: 1, map: 2, map_single: 2, extract: 2, osirrox: 1,
    volid: 1, publisher: 1, preparer: 1, appid: 1, "boot_image": 2, "eltorito": 2,
    "append_partition": 3, "partition_offset": 1, "padding": 1, "blank": 1,
    "format": 1, "speed": 1, "write_type": 1, "close": 1, "eject": 1, "fs": 1,
    "disk_dev_ino": 1, "file_size_limit": 1, "sort": 1, "hardlinks": 1,
    "acl": 1, "xattr": 1, "follow": 1, "links": 1, "iso_level": 1, "joliet": 1,
    "rockridge": 1, "udf": 1, "hfsplus": 1, "report_about": 1, "abort_on": 1,
    "return_with": 2, "error_behavior": 2, "msg_op": 2, "status": 0, "toc": 0,
    "list_formats": 0, "scsi_log": 1, "dialog": 1, "page": 1, "find": -1,
    "add": -1, "pathspecs": 0, "compliance": 1, "changes_pending": 1,
  });
  if (arcAsking(scan)) return [];
  const extracted = arcNamed(scan, "extract");
  if (extracted.length >= 2) return arcTargets([extracted[1]]);
  return arcTargets(arcNamed(scan, "outdev"));
}

/**
 * Python's archive modules: `zipfile -c` writes its archive operand, `-e`
 * extracts into the directory operand and `-l` only lists; `tarfile -c`
 * writes its archive operand, `-e` extracts into the working directory and
 * `-l` only lists. A `-t` test writes nothing.
 */
function zipfileWrites(args: string[]): string[] {
  const scan = arcScan(args, { c: 0, create: 0, e: 0, extract: 0, l: 0, list: 0, t: 0, test: 0 });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("l") || scan.flags.has("list") || scan.flags.has("t") || scan.flags.has("test")) return [];
  if (scan.flags.has("c") || scan.flags.has("create")) return arcTargets([scan.operands[0]]);
  if (scan.flags.has("e") || scan.flags.has("extract")) {
    return arcExtracted(scan.operands[1], []);
  }
  return [];
}

function tarfileWrites(args: string[]): string[] {
  const scan = arcScan(args, { c: 0, create: 0, e: 0, extract: 0, l: 0, list: 0, t: 0, test: 0, v: 0, verbose: 0 });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("l") || scan.flags.has("list") || scan.flags.has("t") || scan.flags.has("test")) return [];
  if (scan.flags.has("c") || scan.flags.has("create")) return arcTargets([scan.operands[0]]);
  if (scan.flags.has("e") || scan.flags.has("extract")) return arcExtracted(undefined, []);
  return [];
}

/**
 * `advzip` recompresses its archive in place under `-z` and only lists
 * under `-l`; `advdef` recompresses each file in place under `-z`.
 * `kzip` writes the archive that is its first operand.
 */
function advzipWrites(args: string[]): string[] {
  const scan = arcScan(args, { z: 0, recompress: 0, l: 0, list: 0, x: 0, extract: 0, q: 0, quiet: 0, "0": 0, "1": 0, "2": 0, "3": 0, "4": 0 });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("l") || scan.flags.has("list")) return [];
  if (scan.flags.has("x") || scan.flags.has("extract")) return arcExtracted(undefined, []);
  return scan.flags.has("z") || scan.flags.has("recompress") ? arcTargets(scan.operands) : [];
}

function advdefWrites(args: string[]): string[] {
  const scan = arcScan(args, { z: 0, recompress: 0, l: 0, list: 0, q: 0, quiet: 0, "0": 0, "1": 0, "2": 0, "3": 0, "4": 0 });
  if (arcAsking(scan)) return [];
  if (scan.flags.has("l") || scan.flags.has("list")) return [];
  return scan.flags.has("z") || scan.flags.has("recompress") ? arcTargets(scan.operands) : [];
}

function kzipWrites(args: string[]): string[] {
  const scan = arcScan(args, { b: 0, q: 0, quiet: 0 });
  if (arcAsking(scan)) return [];
  return scan.operands.length >= 2 ? arcTargets([arcWithExt(scan.operands[0]!, ".zip")]) : [];
}

/** `shar` streams its archive unless `-o` names the file it writes. */
const sharWrites = arcNamedOut({ o: 1, "output-prefix": 1, a: 0, archive: 0, T: 0, text: 0, b: 1, bytes: 1, l: 1, "split-size-limit": 1, n: 1, name: 1, s: 1, submitter: 1, c: 0, "cut-mark": 0, f: 0, "no-i18n": 0, M: 0, mixed: 0, P: 0, plain: 0, Q: 0, quiet: 0, V: 0, vanilla: 0, X: 0, "no-check-existing": 0, D: 0, "no-dereference": 0, uuencode: 0, z: 0, gzip: 0, Z: 0, compress: 0, level: 1 }, "o");

/**
 * Every archive creation, extraction and compression tool the guard knows,
 * in one table: each name's handler reads that tool's own settings, so a
 * source tree, member pattern, password or format a command reads is never
 * mistaken for the file it writes. Print-only readers are named too, so
 * `zipinfo gen/app.zip` is a known silence, not an unknown tool.
 */
const ARCHIVE_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  tar: tarWrites, gtar: tarWrites, bsdtar: (args: string[]) => tarWrites(args, true), star: tarWrites,
  zip: zipWrites, unzip: unzipWrites, zipinfo: ARC_SILENT, zipdetails: ARC_SILENT,
  zipnote: zipnoteWrites, zipcloak: zipcloakWrites, zipsplit: zipsplitWrites,
  funzip: ARC_SILENT, zipgrep: ARC_SILENT,
  "7z": sevenZipWrites, "7za": sevenZipWrites, "7zr": sevenZipWrites,
  "7zz": sevenZipWrites, "7zzs": sevenZipWrites, p7zip: sevenZipWrites,
  rar: arcRar, unrar: arcUnrar, arj: arcArj, unarj: arcUnarj, lha: arcLha,
  lhasa: arcLhasa, zoo: arcZoo, arc: arcArc, unace: arcUnace,
  unar: unarWrites, lsar: ARC_SILENT,
  ar: arWrites, ranlib: ranlibWrites, jar: jarWrites,
  cpio: cpioWrites, pax: paxWrites, dar: darWrites,
  shar: sharWrites,
  unshar: unsharWrites,
  cabextract: cabextractWrites, gcab: gcabWrites, lcab: lcabWrites,
  zpaq: zpaqWrites, zpaqfranz: zpaqWrites,
  ouch: ouchWrites, apack: apackWrites, aunpack: aunpackWrites, arepack: arepackWrites,
  als: ARC_SILENT, acat: ARC_SILENT, adiff: ARC_SILENT,
  dtrx: dtrxWrites, unp: unpWrites,
  genisoimage: isoWrites, mkisofs: isoWrites, xorriso: xorrisoWrites, osirrox: xorrisoWrites,
  isoinfo: ARC_SILENT,
  zipfile: zipfileWrites, tarfile: tarfileWrites,
  advzip: advzipWrites, advdef: advdefWrites, kzip: kzipWrites, zopfli: zopfliWrites,
  gzip: arcGzip, gunzip: arcGunzip, zcat: ARC_SILENT, pigz: arcGzip, unpigz: arcGunzip,
  bgzip: bgzipWrites,
  bzip2: arcBzip2, bunzip2: arcBunzip2, bzcat: ARC_SILENT, pbzip2: arcBzip2, lbzip2: arcBzip2,
  xz: arcXz, unxz: arcUnxz, xzcat: ARC_SILENT, lzma: arcLzma, unlzma: arcUnlzma, lzcat: ARC_SILENT,
  zstd: zstdWrites, zstdmt: zstdWrites, unzstd: arcUnzstd, zstdcat: ARC_SILENT,
  lz4: (args: string[]) => lz4Writes(args), unlz4: (args: string[]) => lz4Writes(args, true),
  lz4cat: ARC_SILENT,
  brotli: arcBrotli,
  lzip: arcLzip, plzip: arcLzip, lunzip: arcLunzip,
  compress: arcCompress, uncompress: arcUncompress,
  lrzip: arcLrzip, lrunzip: arcLrunzip, snzip: arcSnzip,
  freeze: arcFreeze, melt: arcMelt, fcat: ARC_SILENT,
});

/**
 * The files an archive or compression command writes: the table's handler
 * for its tool, read through a delegating runner, plus a runner's own error
 * file. A prototype verb (`constructor …`) is no tool, a package script is
 * no tool, and help or a version asked first writes nothing.
 */
function archiveWrites(words: string[]): string[] {
  const { words: command, extra } = arcCommand(words);
  const tool = command[0] ?? "";
  if (!Object.hasOwn(ARCHIVE_TOOLS, tool)) return arcTargets(extra);
  const args = command.slice(1);
  if (arcAskingFirst(args)) return arcTargets(extra);
  return arcTargets([...extra, ...ARCHIVE_TOOLS[tool]!(args)]);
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
