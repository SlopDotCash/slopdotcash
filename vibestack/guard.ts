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

/** One database tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface DbScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a database tool's arguments past its settings' values, so
 * `pg_dump -f gen/app.sql appdb`, `mongodump --out gen/dump` and
 * `redis-cli --rdb gen/dump.rdb` write only what they name:
 * `--file=gen/app.sql`, `--file gen/app.sql`, `-fgen/app.sql` and a
 * single-dash long option (`mysqld -datadir=gen/data`) all name the
 * same setting, an option that takes several values takes them all
 * (a count of -1 takes every word up to the next option), an option
 * whose value is optional and attached-only records an empty value
 * and never swallows the operand (`mongodump --archive` streams to
 * stdout where `--archive=gen/dump.archive` names the file), and
 * `--` ends the options. A letter's meaning is the tool's: psql's
 * `-f` names a script it reads where pg_dump's `-f` names the dump
 * it writes, mysql's `--tee` names its output file where its `-e`
 * names a query, and sqlite3's database operand is a file it opens
 * or creates where psql's operand is only a database name on a
 * server. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting, and a known
 * setting's value is consumed even when it spells `--help` or
 * `--dry-run`, so neither suppresses the write it merely names.
 */
function dbScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): DbScan {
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
 * tool fetched or run by name read as the tool itself: `npx supabase db
 * dump -f gen/schema.sql`, `uv run dbt docs generate`,
 * `python3 -m sqlite3 gen/app.db ".backup gen/backup.db"`,
 * `java -jar liquibase.jar generate-changelog
 * --changelog-file=gen/changelog.xml`,
 * `xvfb-run -a -e gen/xvfb.err pg_dump -f gen/app.sql appdb` (whose own
 * `-e` error file is a write too) and `timeout 60 mongodump --out
 * gen/dump`. A package script (`pnpm run dump`) is not a database tool.
 */
function dbCommand(words: string[]): { words: string[]; extra: string[] } {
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
  if (rest[0] === "cargo" && rest[1] === "sqlx") return { words: ["sqlx", ...rest.slice(2)], extra };
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (/^python[0-9.]*$/.test(rest[0] ?? "") && rest[1] === "-m" && rest[2] !== undefined) {
    if (/^(?:sqlite3|dbt)$/.test(rest[2])) return { words: [rest[2], ...rest.slice(3)], extra };
    return { words: rest, extra };
  }
  if (rest[0] === "java") {
    let jar = "", at2 = 1;
    for (; at2 < rest.length; at2++) {
      const word = rest[at2]!;
      if (word === "-jar") { jar = rest[at2 + 1] ?? ""; at2 += 2; break; }
      if (!word.startsWith("-")) break;
    }
    const name = path.basename(jar).toLowerCase();
    const tool = /liquibase/.test(name) ? "liquibase" : /h2/.test(name) ? "h2" : "";
    return { words: tool ? [tool, ...rest.slice(at2)] : rest, extra };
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
  if (/^(?:python[0-9.]*|perl|ruby|node)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const dbNamed = ({ options }: DbScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a database tool can be said to write: not stdout, a device such as /dev/null, a URL, or
 * a name only the shell can resolve.
 */
function dbLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const dbTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(dbLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function dbSubcommand(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
    const letters = body;
    const first = [...letters].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === letters.length - 1) at += takes[letters[first]!]!;
  }
  return ["", []];
}

/**
 * Whether a scan only asks for help or a version, or is a dry run, so it
 * writes nothing. Read from the scan, not the raw words: `--help` or
 * `--dry-run` consumed as a known setting's value (`pg_dump --exclude-table --help -f gen/app.sql appdb`,
 * `supabase db dump --schema --dry-run -f gen/schema.sql`) is a value,
 * never a request, and does not suppress the write.
 */
const dbAsking = (scan: DbScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version (`pg_dump --help`, `supabase help`). */
const dbAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/app.sql` is `gen/app`, and a name with no extension is itself. */
const dbStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name: `gen/app.sql` is `app.sql`. */
const dbBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const dbPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A database tool that names no file this guard can count: it only prints, talks to a server, or writes under the home directory. */
const DB_SILENT = (): string[] => [];

/**
 * The file a database tool writes when an option names it, past its
 * other settings' values: `pg_dump -f gen/app.sql appdb`,
 * `mongodump --out gen/dump` and `redis-cli --rdb gen/dump.rdb`. A
 * fixed default name counts when no option does (`mongodump` writes
 * `dump/`), and a default derived from the operands counts too
 * (`neo4j-admin database dump neo4j --to-path=gen/dumps` writes
 * `gen/dumps/neo4j.dump`).
 */
const dbOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[];
  defaultFile?: string | ((operands: string[]) => string | undefined);
  needsOperand?: boolean; extraNames?: string[];
} = {}) => (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, takes, new Set(options.optional ?? []));
  if (dbAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = dbNamed(scan, ...(options.extraNames ?? []));
  const rawNamed = dbNamed(scan, ...outNames);
  if (rawNamed.length) return dbTargets([...rawNamed, ...extra]);
  if (options.needsOperand && !scan.operands.length) return dbTargets(extra);
  const fallback = typeof options.defaultFile === "function"
    ? options.defaultFile(scan.operands) : options.defaultFile;
  return dbTargets([fallback, ...extra]);
};

/** The destination operand a tool writes after its inputs: `etcdctl snapshot save gen/snap.db`, `consul snapshot save gen/snap`. */
const dbOperand = (index: number, takes: Record<string, number> = {}, options: { silentFlags?: string[] } = {}) =>
  (args: string[]): string[] => {
    if (dbAskingFirst(args)) return [];
    const scan = dbScan(args, takes);
    if (dbAsking(scan)) return [];
    if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
    return dbTargets([scan.operands[index]]);
  };

/** A tool whose output lands in a fixed directory: `supabase db dump` writes `supabase/schema.sql`. */
const dbFixed = (file: string, takes: Record<string, number> = {}, silentFlags: string[] = []) =>
  dbOption(takes, [], { defaultFile: file, silentFlags });

/**
 * A subcommand tool: the first operand names the subcommand (a two-word
 * name such as `db dump` or `snapshot save` wins over its first word),
 * and only the subcommands in the table write a file this guard can
 * name. Global options before the subcommand are scanned past, so
 * `supabase --workdir gen/app db dump -f gen/schema.sql` and
 * `etcdctl --endpoints=localhost:2379 snapshot save gen/snap.db` read
 * as they run.
 */
const dbSub = (subs: Record<string, (args: string[]) => string[]>, globalTakes: Record<string, number> = {}) =>
  (args: string[]): string[] => {
    if (dbAskingFirst(args)) return [];
    const [sub, rest] = dbSubcommand(args, globalTakes);
    const [next, afterNext] = dbSubcommand(rest);
    const two = `${sub} ${next}`;
    if (Object.hasOwn(subs, two)) return subs[two]!(afterNext);
    return Object.hasOwn(subs, sub) ? subs[sub]!(rest) : [];
  };

/** Connection settings shared by the PostgreSQL tools: host, port, user and database name a server, never a file. */
const PG_CONN = { h: 1, host: 1, p: 1, port: 1, U: 1, username: 1, d: 1, dbname: 1, W: 0, "no-password": 0, w: 0 };

/** pg_dump and kin: `-f` names the dump, and no `-f` prints it. */
const dbPgDump = dbOption(
  { ...PG_CONN, f: 1, file: 1, F: 1, format: 1, j: 1, jobs: 1, E: 1, encoding: 1, t: 1, table: 1, n: 1, schema: 1,
    T: 1, "exclude-table": 1, N: 1, "exclude-schema": 1, "exclude-table-data": 1, "exclude-extension": 1,
    "snapshot": 1, "role": 1, "compression": 1, "compress": 1, "lock-wait-timeout": 1, "extra-float-digits": 1,
    "section": 1, "filter": 1, "include-foreign-data": 1, "no-sync": 0, "data-only": 0, "schema-only": 0,
    "clean": 0, "create": 0, "if-exists": 0, "inserts": 0, "column-inserts": 0, "oids": 0, "no-owner": 0,
    "no-privileges": 0, "no-tablespaces": 0, "globals-only": 0, "roles-only": 0, "tablespaces-only": 0,
    "binary-upgrade": 0, "quote-all-identifiers": 0, "disable-dollar-quoting": 0, "enable-row-security": 0,
    "strict-names": 0, "verbose": 0, v: 0, a: 0, s: 0, c: 0, C: 0, b: 0, B: 0, O: 0, x: 0, X: 0, S: 0, k: 0, "use-set-session-authorization": 0 },
  ["f", "file"],
);

/** pg_restore: `-f` names the SQL it writes, `-d` names a server database it restores into, and the operand is the archive it reads. */
const dbPgRestore = dbOption(
  { ...PG_CONN, f: 1, file: 1, j: 1, jobs: 1, n: 1, schema: 1, t: 1, table: 1, I: 1, index: 1, T: 1, trigger: 1,
    P: 1, function: 1, L: 1, "use-list": 1, "role": 1, "snapshot": 1, "filter": 1, list: 0, l: 0,
    "data-only": 0, "schema-only": 0, "clean": 0, "create": 0, "if-exists": 0, "single-transaction": 0,
    "exit-on-error": 0, "no-owner": 0, "no-privileges": 0, "disable-triggers": 0, "verbose": 0, v: 0,
    a: 0, s: 0, c: 0, C: 0, e: 0, "no-data-for-failed-tables": 0, "strict-names": 0 },
  ["f", "file"],
);

/** The file a psql command string writes: `\copy … to`, `\o`, `\g` and a server-side `COPY … TO`. */
function dbPsqlCommand(command: string): string[] {
  const out: string[] = [];
  for (const match of command.matchAll(/\\copy\b[^;]*?\bto\s+(?:'([^']+)'|"([^"]+)"|(\S+))/gi)) out.push(match[1] ?? match[2] ?? match[3]!);
  for (const match of command.matchAll(/(?:^|;)\s*\\o\s+(\S+)/g)) out.push(match[1]!);
  for (const match of command.matchAll(/\\g\s+(\S+)/g)) out.push(match[1]!);
  for (const match of command.matchAll(/\bcopy\b[^;]*?\bto\s+'([^']+)'/gi)) out.push(match[1]!);
  return out;
}

/** psql: `-o` and `-L` name its output and log, `-f` names a script it reads, and its operand is only a database name. */
const dbPsql = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { ...PG_CONN, o: 1, output: 1, L: 1, "log-file": 1, f: 1, file: 1, c: 1, command: 1,
    v: 1, variable: 1, set: 1, P: 1, pset: 1, F: 1, "field-separator": 1, R: 1, "record-separator": 1,
    T: 1, "table-attr": 1, "csv": 0, X: 0, "no-psqlrc": 0, A: 0, "no-align": 0, t: 0, "tuples-only": 0,
    q: 0, quiet: 0, "single-transaction": 0, 1: 0, s: 0, "single-step": 0, S: 0, "single-line": 0,
    e: 0, "echo-queries": 0, E: 0, "echo-hidden": 0, a: 0, "echo-all": 0, b: 0, "echo-errors": 0,
    "no-readline": 0, "json": 0 });
  if (dbAsking(scan)) return [];
  return dbTargets([...dbNamed(scan, "o", "output", "L", "log-file"),
    ...dbNamed(scan, "c", "command").flatMap(dbPsqlCommand)]);
};

/** pg_ctl: init, start and restart write the data directory and the log `-l` names; stop and status write neither. */
const dbPgCtl = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { D: 1, pgdata: 1, l: 1, log: 1, o: 1, options: 1, m: 1, mode: 1, t: 1, timeout: 1,
    "socket-directory": 1, w: 0, W: 0, s: 0, silent: 0, "no-wait": 0, wait: 0 });
  const sub = scan.operands.find((word) => /^(?:init|initdb|start|restart|promote|stop|status|reload)$/.test(word)) ?? "";
  if (!/^(?:init|initdb|start|restart|promote)$/.test(sub)) return [];
  if (dbAsking(scan)) return [];
  return dbTargets([...dbNamed(scan, "D", "pgdata"), ...(sub === "promote" ? [] : dbNamed(scan, "l", "log"))]);
};

/** A PostgreSQL server or offline tool writing the data directory `-D` names (initdb and pg_resetwal also take it as an operand). */
const dbPgData = (operandToo = false, extraTakes: Record<string, number> = {}, silentFlags: string[] = []) =>
  (args: string[]): string[] => {
    if (dbAskingFirst(args)) return [];
    const scan = dbScan(args, { D: 1, pgdata: 1, ...extraTakes });
    if (dbAsking(scan) || silentFlags.some((name) => scan.flags.has(name))) return [];
    const named = dbNamed(scan, "D", "pgdata", "new-datadir", "target-pgdata", "directory");
    return dbTargets(named.length ? named : operandToo ? [scan.operands[0]] : []);
  };

/** pgbench: only its log writes a file, named by `--log-prefix` or the `pgbench_log` prefix `-l` uses. */
const dbPgbench = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { ...PG_CONN, d: 0, debug: 0, c: 1, client: 1, j: 1, jobs: 1, T: 1, time: 1, t: 1, transactions: 1,
    f: 1, file: 1, s: 1, scale: 1, "log-prefix": 1, "aggregate-interval": 1, "sampling-rate": 1,
    "protocol": 1, "builtin": 1, b: 1, "define": 1, D: 1, "foreign-keys": 0, i: 0, initialize: 0,
    l: 0, log: 0, r: 0, "report-per-command": 0, "progress": 1, "failures-detailed": 0, "max-tries": 1,
    "latency-limit": 1, "random-seed": 1, n: 0, "no-vacuum": 0, v: 0, "vacuum-all": 0, C: 0, connect: 0,
    M: 1, S: 0, "select-only": 0, N: 0, "skip-some-updates": 0, P: 1, "rate": 1, R: 1 });
  if (dbAsking(scan)) return [];
  const prefix = dbNamed(scan, "log-prefix");
  if (prefix.length) return dbTargets(prefix);
  return scan.flags.has("l") || scan.flags.has("log") ? ["pgbench_log"] : [];
};

/** Connection settings shared by the MySQL and MariaDB tools. */
const MY_CONN = { h: 1, host: 1, P: 1, port: 1, u: 1, user: 1, S: 1, socket: 1, "default-character-set": 1,
  "defaults-file": 1, "defaults-extra-file": 1, "login-path": 1, protocol: 1, "ssl-ca": 1, "ssl-cert": 1, "ssl-key": 1 };

/** mysqldump and kin: `--result-file` names the dump and `--tab` the directory of table files; no result file prints. */
const dbMysqlDump = dbOption(
  { ...MY_CONN, "result-file": 1, r: 1, tab: 1, T: 1, where: 1, w: 1, "ignore-table": 1, databases: 0, B: 0,
    tables: 0, "all-databases": 0, A: 0, "single-transaction": 0, routines: 0, R: 0, events: 0, E: 0,
    triggers: 0, "no-data": 0, d: 0, compact: 0, "complete-insert": 0, c: 0, "extended-insert": 0, e: 0,
    "hex-blob": 0, "quote-names": 0, Q: 0, "skip-opt": 0, opt: 0, "lock-tables": 0, l: 0,
    "add-drop-table": 0, compress: 0, C: 0, verbose: 0, v: 0, force: 0, f: 0, xml: 0, X: 0,
    "set-charset": 0, "tz-utc": 0, "flush-logs": 0, F: 0, "master-data": 1, "source-data": 1,
    "fields-terminated-by": 1, "fields-enclosed-by": 1, "fields-escaped-by": 1, "lines-terminated-by": 1,
    "parallel-schemas": 1, "exclude-databases": 1, "compress-output": 1, "include-databases": 1,
    "exclude-tables": 1, "include-tables": 1, "dump-privileges": 0, "users": 0, p: 1, password: 1 },
  ["result-file", "r", "tab", "T"],
  { optional: ["password", "p"] },
);

/** The file a MySQL query string writes: `INTO OUTFILE` and `INTO DUMPFILE`. */
const dbMysqlQuery = (query: string) =>
  [...query.matchAll(/\binto\s+(?:outfile|dumpfile)\s+'([^']+)'/gi)].map((match) => match[1]!);

/** The mysql client: `--tee` names its output file, `-e` a query, and its operand only a database name. */
const dbMysqlClient = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { ...MY_CONN, tee: 1, e: 1, execute: 1, D: 1, database: 1, "init-command": 1,
    prompt: 1, pager: 1, "column-type-info": 0, "skip-column-names": 0, N: 0, batch: 0, B: 0, table: 0, t: 0,
    xml: 0, X: 0, html: 0, H: 0, vertical: 0, E: 0, silent: 0, s: 0, verbose: 0, v: 0, force: 0, f: 0,
    "unbuffered": 0, n: 0, "skip-auto-rehash": 0, A: 0, "auto-rehash": 0, "line-numbers": 0, L: 0,
    "skip-line-numbers": 0, "binary-mode": 0, "disable-pager": 0, "safe-updates": 0, U: 0, "i-am-a-dummy": 0,
    p: 1, password: 1 },
    new Set(["password", "p", "local-infile"]));
  if (dbAsking(scan)) return [];
  return dbTargets([...dbNamed(scan, "tee"), ...dbNamed(scan, "e", "execute").flatMap(dbMysqlQuery)]);
};

/** A MySQL or MariaDB server: the data directory, error log, pid file, socket and temp directory it is told to use. */
const dbMysqlServer = dbOption(
  { datadir: 1, "log-error": 1, "pid-file": 1, socket: 1, tmpdir: 1, port: 1, "bind-address": 1, user: 1,
    basedir: 1, "defaults-file": 1, "defaults-extra-file": 1, "server-id": 1, "gtid-mode": 1,
    "enforce-gtid-consistency": 1, "log-bin": 1, "relay-log": 1, "slow-query-log-file": 1,
    "general-log-file": 1, initialize: 0, "initialize-insecure": 0, daemonize: 0, "skip-grant-tables": 0 },
  ["datadir", "log-error", "pid-file", "socket", "tmpdir", "log-bin", "relay-log", "slow-query-log-file", "general-log-file"],
);

/** myisamchk and aria_chk: checking prints, repairing or backing up rewrites the table operands. */
const dbTableRepair = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "tmpdir": 1, "key-buffer-size": 1, "sort-buffer-size": 1, "read-buffer-size": 1,
    "write-buffer-size": 1, "set-variable": 1, O: 1, recover: 0, r: 0, "safe-recover": 0, o: 0,
    "old-recover": 0, backup: 0, B: 0, force: 0, f: 0, quick: 0, q: 0, "extend-check": 0, e: 0,
    check: 0, c: 0, analyze: 0, a: 0, describe: 0, d: 0, silent: 0, s: 0, verbose: 0, v: 0,
    "sort-index": 0, "sort-records": 1, "unpack": 0, u: 0, "check-only-changed": 0, C: 0,
    "medium-check": 0, m: 0, "update-state": 0, U: 0, "information": 0, i: 0, "no-symlinks": 0 });
  if (dbAsking(scan)) return [];
  const writing = ["recover", "r", "safe-recover", "o", "old-recover", "backup", "B", "sort-index", "unpack", "u"]
    .some((name) => scan.flags.has(name)) || dbNamed(scan, "sort-records").length > 0;
  return writing ? dbTargets(scan.operands) : [];
};

/** myisampack and aria_pack: packing rewrites the table operands; `-t` only tests them. */
const dbPack = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { tmpdir: 1, b: 0, backup: 0, f: 0, force: 0, t: 0, test: 0, v: 0,
    verbose: 0, w: 0, wait: 0, join: 1, j: 1 });
  if (dbAsking(scan) || scan.flags.has("t") || scan.flags.has("test")) return [];
  return dbTargets(scan.operands);
};

/** xtrabackup and mariabackup: `--target-dir` names the backup, and copy-back writes into the server's data directory instead. */
const dbXtrabackup = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "target-dir": 1, "extra-lsndir": 1, datadir: 1, user: 1, password: 1, host: 1,
    port: 1, socket: 1, "defaults-file": 1, "incremental-basedir": 1, "incremental-dir": 1, stream: 1,
    parallel: 1, compress: 1, "compress-threads": 1, "throttle": 1, "log-bin": 1, backup: 0,
    prepare: 0, "copy-back": 0, "move-back": 0, "apply-log-only": 0, "redo-only": 0, "slave-info": 0,
    "safe-slave-backup": 0, "no-lock": 0, "lock-ddl": 0, "ftwrl": 0, "kill-long-queries": 0 });
  if (dbAsking(scan) || scan.flags.has("copy-back") || scan.flags.has("move-back")) return [];
  if (dbNamed(scan, "stream").length && !dbNamed(scan, "target-dir").length) return [];
  return dbTargets(dbNamed(scan, "target-dir", "extra-lsndir"));
};

/** innobackupex: the operand names the backup directory, and copy-back or a stream writes no such directory. */
const dbInnbackupex = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { user: 1, password: 1, host: 1, port: 1, socket: 1, "defaults-file": 1,
    "incremental-basedir": 1, "incremental-dir": 1, stream: 1, parallel: 1, compress: 1, throttle: 1,
    "apply-log": 0, "copy-back": 0, "move-back": 0, "redo-only": 0, "slave-info": 0, "no-lock": 0,
    "safe-slave-backup": 0, "use-memory": 1, "rsync": 0, "no-timestamp": 0 });
  if (dbAsking(scan) || scan.flags.has("copy-back") || scan.flags.has("move-back")) return [];
  if (dbNamed(scan, "stream").length) return [];
  return dbTargets([scan.operands[0]]);
};

/** Connection settings shared by the MongoDB tools. */
const MONGO_CONN = { uri: 1, host: 1, port: 1, username: 1, u: 1, password: 1, p: 1, authenticationDatabase: 1,
  authenticationMechanism: 1, sslCAFile: 1, sslPEMKeyFile: 1, tlsCAFile: 1, tlsCertificateKeyFile: 1,
  config: 1, verbose: 0, v: 0, quiet: 0, ssl: 0, tls: 0, tlsInsecure: 0, ipv6: 0 };

/** mongodump: `--out` names the dump directory (`dump/` by default), `--archive=file` the archive, and a bare `--archive` streams. */
const dbMongodump = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { ...MONGO_CONN, out: 1, o: 1, archive: 1, db: 1, d: 1, collection: 1, c: 1,
    query: 1, q: 1, queryFile: 1, excludeCollection: 1, excludeCollectionsWithPrefix: 1,
    readPreference: 1, numParallelCollections: 1, j: 1, gzip: 0, oplog: 0, dumpDbUsersAndRoles: 0,
    viewsAsCollections: 0, forceTableScan: 0 }, new Set(["archive"]));
  if (dbAsking(scan)) return [];
  const archive = dbNamed(scan, "archive");
  if (archive.length) return dbTargets(archive);
  const out = dbNamed(scan, "out", "o");
  return dbTargets(out.length ? out : ["dump"]);
};

/** mongofiles: `get` writes the file `--local` names, or the stored name itself; `put` reads a local file into the server. */
const dbMongofiles = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const [sub, rest] = dbSubcommand(args, { ...MONGO_CONN, db: 1, d: 1, local: 1, prefix: 1, replace: 0 });
  if (sub !== "get") return [];
  const scan = dbScan(rest, { local: 1, prefix: 1 });
  if (dbAsking(scan)) return [];
  const local = dbNamed(scan, "local");
  return dbTargets(local.length ? local : [scan.operands[0]]);
};

/** A Redis-family server: `--dir` plus `--dbfilename` names the snapshot, and the log and pid files name themselves. */
const dbRedisServer = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { dir: 1, dbfilename: 1, logfile: 1, pidfile: 1, appendfilename: 1,
    appenddirname: 1, appendonly: 1, port: 1, bind: 1, requirepass: 1, maxmemory: 1, save: 1,
    protected_mode: 1, daemonize: 1, supervised: 1, databases: 1, timeout: 1, tcp_backlog: 1,
    loglevel: 1, "cluster-enabled": 1, "cluster-config-file": 1, "aclfile": 1, "tls-port": 1,
    "tls-cert-file": 1, "tls-key-file": 1, "tls-ca-cert-file": 1, log_dir: 1, snapshot_cron: 1 });
  if (dbAsking(scan)) return [];
  const dir = dbNamed(scan, "dir").at(-1);
  const dbfilename = dbNamed(scan, "dbfilename").at(-1);
  const snapshot = dir !== undefined || dbfilename !== undefined
    ? dbPlace(dir, dbfilename ?? "dump.rdb") : undefined;
  const append = dbNamed(scan, "appendfilename").at(-1);
  return dbTargets([snapshot, ...(append ? [dbPlace(dir, append)] : []),
    ...dbNamed(scan, "logfile", "pidfile", "cluster-config-file", "log_dir")]);
};

/** The file a SQLite or DuckDB SQL string writes: ATTACH and VACUUM INTO, plus DuckDB's COPY TO and EXPORT DATABASE. */
function dbSqlFile(command: string): string[] {
  const out: string[] = [];
  for (const match of command.matchAll(/\battach\s+(?:database\s+)?'([^']+)'([^;]*)/gi)) {
    if (!/\bmode=ro\b/i.test(match[1]!) && !/\bread_only\b/i.test(match[2] ?? "")) out.push(match[1]!.replace(/^file:/, "").split("?")[0]!);
  }
  for (const match of command.matchAll(/\bvacuum\s+into\s+'([^']+)'/gi)) out.push(match[1]!);
  for (const match of command.matchAll(/\bcopy\b[^;]*?\bto\s+'([^']+)'/gi)) out.push(match[1]!);
  for (const match of command.matchAll(/\bexport\s+database\s+(?:\w+\s+to\s+)?'([^']+)'/gi)) out.push(match[1]!);
  return out;
}

/** Whether a first operand is SQL or a dot-command rather than a database file. */
const dbIsSql = (word: string | undefined) =>
  word === undefined || word.startsWith(".") || /\s/.test(word)
  || /^(?:select|insert|update|delete|create|attach|vacuum|pragma|with|copy|export|import|install|load|call|set|begin|commit|rollback|alter|drop|replace|explain|analyze|reindex|checkpoint|detach|values|table|show|describe|use)$/i.test(word);

/** The file a sqlite3 dot-command writes: .backup, .save, .clone, .output and .once name it; .dump prints. */
function dbSqliteDot(command: string): string[] {
  const out: string[] = [];
  for (const part of command.split(/[;\n]/)) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const verb = (words[0] ?? "").toLowerCase();
    if (/^\.(?:backup|save|clone|output|once)$/.test(verb)) {
      const file = words.filter((word) => !word.startsWith("-")).at(-1);
      if (file && file !== verb && !file.startsWith("|")) out.push(file.replace(/^['"]|['"]$/g, ""));
    }
  }
  return out;
}

/**
 * sqlite3: the database operand is a file it opens or creates (not
 * `:memory:`, a `mode=ro` URI or `-readonly`), and a SQL or
 * dot-command operand can name a backup, output or attached file.
 */
const dbSqlite = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { init: 1, cmd: 1, separator: 1, nullvalue: 1, mode: 1, width: 1,
    readonly: 0, batch: 0, csv: 0, json: 0, list: 0, line: 0, column: 0, header: 0, noheader: 0,
    echo: 0, bail: 0, safe: 0, interactive: 0, append: 0, zip: 0, deserialize: 0, memtrace: 1,
    "stats": 0, "version": 0, "help": 0 });
  if (dbAsking(scan)) return [];
  const [first, ...rest] = scan.operands;
  const hasDb = !dbIsSql(first);
  const sql = [...(hasDb ? rest : scan.operands), ...dbNamed(scan, "cmd")];
  const readonly = scan.flags.has("readonly") || /\bmode=ro\b/i.test(first ?? "");
  const db = hasDb && !readonly && first !== ":memory:" && first !== ""
    ? first!.replace(/^file:/, "").split("?")[0] : undefined;
  return dbTargets([db, ...sql.flatMap((command) => [...dbSqliteDot(command), ...dbSqlFile(command)])]);
};

/**
 * duckdb: the database operand is a file it opens or creates (not
 * `:memory:` or `-readonly`), and a `-c` COPY, EXPORT DATABASE or
 * ATTACH names the file it writes.
 */
const dbDuckdb = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { c: 1, init: 1, separator: 1, nullvalue: 1, mode: 1, width: 1, cmd: 1,
    readonly: 0, batch: 0, csv: 0, json: 0, list: 0, line: 0, box: 0, markdown: 0, header: 0,
    noheader: 0, echo: 0, bail: 0, "no-stdin": 0, ui: 0, "version": 0, "help": 0 });
  if (dbAsking(scan)) return [];
  const [first, ...rest] = scan.operands;
  const hasDb = !dbIsSql(first);
  const sql = [...(hasDb ? rest : scan.operands), ...dbNamed(scan, "c", "cmd")];
  const db = hasDb && !scan.flags.has("readonly") && first !== ":memory:" && first !== ""
    ? first : undefined;
  return dbTargets([db, ...sql.flatMap((command) => [...dbSqliteDot(command), ...dbSqlFile(command)])]);
};

/** litecli: like sqlite3, its database operand is a file, and `--logfile` names its log. */
const dbLitecli = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { logfile: 1, e: 1, execute: 1, init: 1, separator: 1, table: 0, csv: 0,
    warn: 0, auto_vertical_output: 0 });
  if (dbAsking(scan)) return [];
  const db = scan.operands[0] !== undefined && scan.operands[0] !== ":memory:" && !dbIsSql(scan.operands[0])
    ? scan.operands[0] : undefined;
  return dbTargets([db, ...dbNamed(scan, "logfile")]);
};

/** sqlite-utils: the writing subcommands rewrite the database operand; query, dump and schema only print. */
const dbSqliteUtils = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const [sub, rest] = dbSubcommand(args);
  const writing = new Set(["create-database", "insert", "upsert", "update", "delete", "create-table",
    "create-index", "create-view", "drop-table", "drop-view", "transform", "vacuum", "analyze-tables",
    "analyze", "optimize", "enable-fts", "disable-fts", "populate-fts", "rebuild-fts", "extract",
    "convert", "add-column", "add-foreign-key", "add-foreign-keys", "rename-table", "duplicate",
    "create-triggers", "drop-triggers", "enable-wal", "disable-wal"]);
  if (!writing.has(sub)) return [];
  const scan = dbScan(rest, { pk: 1, type: 1, sql: 1, attach: 1, csv: 0, tsv: 0, json: 0, nl: 0,
    replace: 0, ignore: 0, alter: 0, not_null: 0, default: 1, drop: 0, rename: 1, output: 1 });
  if (dbAsking(scan)) return [];
  const db = scan.operands[0] !== ":memory:" ? scan.operands[0] : undefined;
  return dbTargets([db, ...dbNamed(scan, "attach").flatMap((value) => dbSqlFile(`attach '${value}'`))]);
};

/** litestream: `restore -o` names the database it writes, and a file replica destination is written by `replicate`. */
const dbLitestream = dbSub({
  restore: dbOption({ o: 1, output: 1, config: 1, replica: 1, timestamp: 1, generation: 1, index: 1,
    "if-replica-exists": 0, "if-db-not-exists": 0, force: 0 }, ["o", "output"]),
  replicate: (args) => {
    const scan = dbScan(args, { config: 1, exec: 1, "once": 0, "force-snapshot": 0 });
    if (dbAsking(scan)) return [];
    const dest = scan.operands[1];
    return dest !== undefined && !/^[a-z][a-z0-9+.-]*:\/\//i.test(dest) ? dbTargets([dest]) : [];
  },
}, { config: 1 });

/** The file a ClickHouse query writes: `INTO OUTFILE`. */
const dbClickhouse = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { query: 1, q: 1, host: 1, port: 1, user: 1, password: 1, database: 1,
    d: 1, format: 1, "input-format": 1, file: 1, config: 1, secure: 0, multiquery: 0, m: 0,
    "progress": 0, "time": 0, "verbose": 0, "stacktrace": 0, "ignore-error": 0, "max_execution_time": 1 });
  if (dbAsking(scan)) return [];
  return dbTargets(dbNamed(scan, "query", "q").flatMap((query) =>
    [...query.matchAll(/\binto\s+outfile\s+'([^']+)'/gi)].map((match) => match[1]!)));
};

/** supabase: `db dump` writes `supabase/schema.sql` unless `-f` names it; migration and pull write the migrations directory. */
const dbSupabase = dbSub({
  "db dump": dbOption({ f: 1, file: 1, schema: 1, s: 1, exclude: 1, x: 1, password: 1, p: 1,
    "db-url": 1, "project-ref": 1, remote: 1, workdir: 1, profile: 1, output: 1, o: 1,
    "data-only": 0, "role-only": 0, "use-copy": 0, "keep-comments": 0, linked: 0, local: 0 },
    ["f", "file"], { defaultFile: "supabase/schema.sql", optional: ["remote"] }),
  "db pull": dbFixed("supabase/migrations", { schema: 1, s: 1, password: 1, p: 1, "db-url": 1, local: 0, linked: 0 }),
  "migration new": dbFixed("supabase/migrations", {}),
  init: dbFixed("supabase/config.toml", { force: 0, "with-vscode-workspace": 0 }),
  link: dbFixed("supabase/.temp", { "project-ref": 1, password: 1, p: 1 }),
}, { workdir: 1, profile: 1, output: 1, o: 1, debug: 0, "dns-resolver": 1 });

/** wrangler: `d1 export --output` names the dump, `types` writes the worker types, and `dev` writes its state directory. */
const dbWrangler = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { config: 1, c: 1, env: 1, e: 1, output: 1, o: 1, table: 1, file: 1, "persist-to": 1,
    port: 1, ip: 1, "compatibility-date": 1, "compatibility-flags": 1, name: 1, n: 1, "remote": 0,
    "local": 0, "experimental-json-config": 0, "no-bundle": 0, "minify": 0, "dry-run": 0 });
  if (dbAsking(scan)) return [];
  const [first, second, third] = scan.operands;
  if (first === "d1" && second === "export") return dbTargets(dbNamed(scan, "output", "o"));
  if (first === "d1" && second === "migrations" && third === "create") return ["migrations"];
  if (first === "types") return dbTargets([scan.operands[1] ?? "worker-configuration.d.ts"]);
  if (first === "dev") return dbTargets([dbNamed(scan, "persist-to").at(-1) ?? ".wrangler/state"]);
  return [];
};

/** convex: `export --path` names the archive, and `dev` or `codegen` writes the generated directory. */
const dbConvex = dbSub({
  export: dbOption({ path: 1, p: 1, "include-file-storage": 0 }, ["path", "p"]),
  dev: dbFixed("convex/_generated", { "once": 0, "until-success": 0, "typecheck": 1, "tail-logs": 1 }),
  codegen: dbFixed("convex/_generated", { "typecheck": 1, "init": 0, "dry-run": 0 }),
});

/** dbt: compile, run, build, test, seed, snapshot and docs generate write the target directory; `deps` writes dbt_packages. */
const dbDbt = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "target-path": 1, "project-dir": 1, "profiles-dir": 1, profile: 1,
    target: 1, t: 1, select: 1, s: 1, exclude: 1, vars: 1, threads: 1, "log-path": 1, "log-level": 1,
    "state": 1, defer: 0, "full-refresh": 0, "fail-fast": 0, "no-version-check": 0, quiet: 0, q: 0,
    "partial-parse": 0, "no-partial-parse": 0, "static-parser": 0, "warn-error": 0, "version": 0 });
  if (dbAsking(scan)) return [];
  const [sub, next] = scan.operands;
  if (sub === "init") return dbTargets([next ?? "dbt_project.yml"]);
  if (sub === "deps") return ["dbt_packages"];
  if (sub === "clean") return [];
  const writing = new Set(["compile", "run", "build", "test", "seed", "snapshot", "parse", "docs", "source", "retry"]);
  if (!writing.has(sub ?? "")) return [];
  if (sub === "docs" && next !== "generate") return [];
  if (sub === "source" && next !== "freshness") return [];
  return dbTargets([dbNamed(scan, "target-path").at(-1) ?? "target", ...dbNamed(scan, "log-path")]);
};

/** liquibase: only an output or changelog file it is told to write counts; `--changeLogFile` is the changelog it reads. */
const dbLiquibase = dbOption(
  { "output-file": 1, "changelog-file": 1, url: 1, username: 1, password: 1, changeLogFile: 1,
    driver: 1, classpath: 1, "default-schema-name": 1, "liquibase-schema-name": 1,
    contexts: 1, labels: 1, "log-level": 1, "log-file": 1, "search-path": 1, "property-provider-class": 1,
    "format": 1, "snapshot-format": 1, "include-schema": 0, "include-tablespace": 0, "diff-types": 1 },
  ["output-file", "changelog-file", "log-file"],
);

/** dbmate: `dump` writes the schema file, `new` the migrations directory, and up or down only talk to the server. */
const dbDbmate = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { d: 1, "migrations-dir": 1, s: 1, "schema-file": 1, e: 1, "env-file": 1,
    u: 1, url: 1, "no-dump-schema": 0, verbose: 0, v: 0, wait: 0, "wait-timeout": 1 });
  if (dbAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "dump") return dbTargets([dbNamed(scan, "s", "schema-file").at(-1) ?? "db/schema.sql"]);
  if (sub === "new") return dbTargets([dbNamed(scan, "d", "migrations-dir").at(-1) ?? "db/migrations"]);
  return [];
};

/** alembic: `revision` writes the versions directory and `init` the directory it is given; upgrade only talks to the server. */
const dbAlembic = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { c: 1, config: 1, n: 1, name: 1, m: 1, message: 1, "version-path": 1,
    "version-label": 1, "head": 1, "branch-label": 1, "splice": 0, "autogenerate": 0, "sql": 0,
    "tag": 1, x: 1, "template": 1, "package": 0, "verbose": 0, v: 0, "raiseerr": 0 });
  if (dbAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "revision") return dbTargets([dbNamed(scan, "version-path").at(-1) ?? "alembic/versions"]);
  if (sub === "init") return dbTargets([scan.operands[1] ?? "alembic"]);
  return [];
};

/** goose: `create` and `fix` write the migrations directory `-dir` names; up and down only talk to the server. */
const dbGoose = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { dir: 1, table: 1, "allow-missing": 0, "no-versioning": 0, verbose: 0, v: 0,
    "sequential": 0, s: 0, "certfile": 1, "sslmode": 1 });
  if (dbAsking(scan)) return [];
  const sub = scan.operands.find((word) => /^(?:create|fix|up|down|status|version|validate|redo|reset)$/.test(word));
  if (sub !== "create" && sub !== "fix") return [];
  return dbTargets([dbNamed(scan, "dir").at(-1) ?? "migrations"]);
};

/** sqlx: `migrate add` writes the migrations directory and `prepare` the .sqlx directory; the rest talk to the server. */
const dbSqlx = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { source: 1, database_url: 1, "database-url": 1, merged: 0, check: 0,
    "workspace": 0, "all": 0, "features": 1, "target": 1, r: 0, reversible: 0, "sequential": 0, s: 0 });
  if (dbAsking(scan)) return [];
  const [first, second] = scan.operands;
  if (first === "migrate" && second === "add") return dbTargets([dbNamed(scan, "source").at(-1) ?? "migrations"]);
  if (first === "prepare") return scan.flags.has("check") ? [] : [".sqlx"];
  return [];
};

/** diesel: `migration generate` writes the migrations directory and `setup` diesel.toml; run only talks to the server. */
const dbDiesel = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "migration-dir": 1, "database-url": 1, "config-file": 1, "locked-schema": 0,
    "format": 1, "version": 0 });
  if (dbAsking(scan)) return [];
  const [first, second] = scan.operands;
  if (first === "migration" && second === "generate") return dbTargets([dbNamed(scan, "migration-dir").at(-1) ?? "migrations"]);
  if (first === "setup") return ["diesel.toml", "migrations"];
  return [];
};

/** sqitch: `add` writes the deploy, revert and verify scripts and the plan; `init` writes the config and plan. */
const dbSqitch = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "top-dir": 1, "plan-file": 1, "target": 1, t: 1, "requires": 1, r: 1,
    "conflicts": 1, x: 1, note: 1, n: 1, "dest-dir": 1, "from-plan": 1, "from-change": 1,
    "to-change": 1, "mode": 1, "verify": 0, "no-verify": 0, "log-only": 0, "quiet": 0, q: 0,
    "verbose": 0, v: 0, "engine": 1, "db-name": 1, "db-user": 1, "db-host": 1, "db-port": 1, "registry": 1 });
  if (dbAsking(scan)) return [];
  const [sub, name] = scan.operands;
  const top = dbNamed(scan, "top-dir").at(-1);
  const place = (file: string) => dbPlace(top, file);
  if (sub === "add" && name) return dbTargets([place(`deploy/${name}.sql`), place(`revert/${name}.sql`),
    place(`verify/${name}.sql`), place("sqitch.plan")]);
  if (sub === "init") return dbTargets([place("sqitch.conf"), place("sqitch.plan")]);
  if (sub === "bundle") return dbTargets([dbNamed(scan, "dest-dir").at(-1) ?? "bundle"]);
  return [];
};

/** H2 tools run from the jar: Script and ConvertTraceFile name their output script, Backup its archive. */
const dbH2 = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const [sub, rest] = dbSubcommand(args);
  const scan = dbScan(rest, { url: 1, user: 1, password: 1, script: 1, file: 1, dir: 1, db: 1,
    traceFile: 1, scriptFile: 1, compression: 1, sql: 1, "continueOnError": 0, quiet: 0 });
  if (dbAsking(scan)) return [];
  if (/Script$/.test(sub) && !/RunScript$/.test(sub)) return dbTargets(dbNamed(scan, "script"));
  if (/Backup$/.test(sub)) return dbTargets(dbNamed(scan, "file"));
  if (/ConvertTraceFile$/.test(sub)) return dbTargets(dbNamed(scan, "scriptFile"));
  if (/Recover$/.test(sub)) {
    const dir = dbNamed(scan, "dir").at(-1), db = dbNamed(scan, "db").at(-1);
    return dir !== undefined && db !== undefined ? dbTargets([dbPlace(dir, `${db}.h2.sql`)]) : [];
  }
  return [];
};

/** bcp: `out`, `queryout` and `format` write the data file operand; `in` reads it. `-o` names the log either way. */
const dbBcp = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { S: 1, d: 1, U: 1, P: 1, o: 1, e: 1, f: 1, F: 1, L: 1, b: 1, c: 0, n: 0,
    w: 0, N: 0, E: 0, T: 0, k: 0, "q": 0, R: 0, h: 1, t: 1, r: 1, a: 1, m: 1, G: 0, K: 1 });
  if (dbAsking(scan)) return [];
  const mode = (scan.operands[1] ?? "").toLowerCase();
  const data = /^(?:out|queryout)$/.test(mode) ? scan.operands[2]
    : mode === "format" ? dbNamed(scan, "f").at(-1) : undefined;
  return dbTargets([data, ...dbNamed(scan, "o", "e")]);
};

/** sqlpackage: Export and Extract write the target file, Script and DeployReport the output path; Publish reads its source. */
const dbSqlpackage = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const settings = new Map<string, string>();
  for (const word of args) {
    const match = /^\/(?:\w+:)?(\w+):(.+)$/.exec(word) ?? /^--(\w+)=(.+)$/.exec(word);
    if (match) settings.set(match[1]!.toLowerCase(), match[2]!);
  }
  const action = (settings.get("action") ?? "").toLowerCase();
  if (/^(?:export|extract)$/.test(action)) return dbTargets([settings.get("targetfile")]);
  if (/^(?:script|deployreport|driftreport)$/.test(action)) return dbTargets([settings.get("outputpath")]);
  return [];
};

/** Oracle exp: `file=` names the dump and `log=` its log; the userid operand names only the server account. */
const dbOracleExp = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const out: string[] = [];
  for (const word of args) {
    const match = /^(?:file|log)=(.+)$/i.exec(word);
    if (match) out.push(match[1]!);
  }
  return dbTargets(out);
};

/** DB2's own command line: EXPORT TO and BACKUP DATABASE … TO name their file; `-f` names a script it reads. */
const dbDb2 = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { f: 1, t: 0, v: 0, s: 0, c: 0, o: 0, w: 0, a: 0, r: 1, z: 1 });
  if (dbAsking(scan)) return [];
  const line = scan.operands.join(" ");
  const out: string[] = [...dbNamed(scan, "r", "z")];
  const exported = /\bexport\s+to\s+(\S+)/i.exec(line);
  if (exported) out.push(exported[1]!);
  const backup = /\bbackup\s+(?:database|db)\s+\S+(?:\s+online)?(?:\s+incremental)?(?:\s+delta)?\s+to\s+(\S+)/i.exec(line);
  if (backup) out.push(backup[1]!);
  return dbTargets(out);
};

/** gbak: backup and restore both write their last operand, unless it is stdout. */
const dbGbak = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { user: 1, password: 1, service: 1, se: 1, factor: 1, buffers: 1,
    page_size: 1, b: 0, backup_database: 0, r: 0, restore_database: 0, c: 0, create_database: 0,
    rep: 0, replace_database: 0, g: 0, garbage_collect: 0, m: 0, metadata: 0, meta_data: 0,
    nt: 0, transportable: 0, t: 0, v: 0, verbose: 0, y: 1, ye: 1, z: 0, statistics: 1, st: 1,
    keyname: 1, keyholder: 1, crypt: 1, ignore: 0, limbo: 0, one_at_a_time: 0, o: 0, "one_at_a_time": 0 });
  if (dbAsking(scan)) return [];
  const writing = ["b", "backup_database", "r", "restore_database", "c", "create_database", "rep", "replace_database"]
    .some((name) => scan.flags.has(name));
  if (!writing) return [];
  const last = scan.operands.at(-1);
  return last !== undefined && last.toLowerCase() !== "stdout" ? dbTargets([last, ...dbNamed(scan, "y", "ye")]) : dbTargets(dbNamed(scan, "y", "ye"));
};

/** nbackup: `-B` writes the backup file operand, `-R` rewrites the database operand. */
const dbNbackup = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { u: 1, user: 1, p: 1, password: 1, B: 0, R: 0, F: 0, L: 0, N: 0, D: 1, d: 1 });
  if (dbAsking(scan)) return [];
  if (scan.flags.has("B")) return dbTargets([scan.operands.at(-1)]);
  if (scan.flags.has("R") || scan.flags.has("F")) return dbTargets([scan.operands[0]]);
  return [];
};

/** snowsql: `-o output_file=` names its output; `-f` names a script it reads and `-q` a query it prints. */
const dbSnowsql = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { o: 1, option: 1, f: 1, filename: 1, q: 1, query: 1, a: 1, accountname: 1,
    u: 1, username: 1, d: 1, dbname: 1, s: 1, schemaname: 1, w: 1, warehouse: 1, r: 1, rolename: 1,
    c: 1, connection: 1, config: 1, "private-key-path": 1, "exit-on-error": 0, "single-transaction": 0 });
  if (dbAsking(scan)) return [];
  return dbTargets(dbNamed(scan, "o", "option")
    .flatMap((value) => /^output_file=(.+)$/.exec(value)?.[1] ?? []));
};

/** etcd: `--data-dir` names its store, and a bare server writes `<name>.etcd`. */
const dbEtcd = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "data-dir": 1, "wal-dir": 1, "log-outputs": 1, name: 1,
    "listen-client-urls": 1, "advertise-client-urls": 1, "listen-peer-urls": 1,
    "initial-advertise-peer-urls": 1, "initial-cluster": 1, "initial-cluster-state": 1,
    "initial-cluster-token": 1, "snapshot-count": 1, "quota-backend-bytes": 1, "config-file": 1,
    "cert-file": 1, "key-file": 1, "trusted-ca-file": 1, "peer-cert-file": 1, "peer-key-file": 1,
    "peer-trusted-ca-file": 1, "log-level": 1, "enable-v2": 0, "force-new-cluster": 0 });
  if (dbAsking(scan)) return [];
  const named = dbNamed(scan, "data-dir", "wal-dir", "log-outputs");
  if (named.length) return dbTargets(named);
  return dbTargets([`${dbNamed(scan, "name").at(-1) ?? "default"}.etcd`]);
};

/** A local file or directory named by a `file://` or `local://` storage URL, undefined for a remote one. */
const dbStoragePath = (value: string | undefined) => {
  const match = /^(?:file|local):\/\/(\/.*)$/.exec(value ?? "");
  return match ? match[1] : undefined;
};

/** cockroach: start writes its store, `debug zip` its archive, and `gen` its key or haproxy file. */
const dbCockroach = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { store: 1, "log-dir": 1, "certs-dir": 1, "listen-addr": 1, "http-addr": 1,
    "advertise-addr": 1, join: 1, url: 1, execute: 1, e: 1, file: 1, f: 1, format: 1, out: 1, o: 1,
    database: 1, d: 1, user: 1, u: 1, host: 1, port: 1, p: 1, cache: 1, "max-sql-memory": 1,
    background: 0, insecure: 0, "accept-sql-without-tls": 0, "sql-audit-dir": 1, "external-io-dir": 1 });
  if (dbAsking(scan)) return [];
  const [first, second] = scan.operands;
  if (first === "start" || first === "start-single-node") {
    const stores = dbNamed(scan, "store").map((value) => /(?:^|,)path=([^,]+)/.exec(value)?.[1] ?? value);
    return dbTargets([...stores, ...dbNamed(scan, "log-dir", "sql-audit-dir", "external-io-dir")]);
  }
  if (first === "debug" && second === "zip") return dbTargets([scan.operands[2]]);
  if (first === "gen" && second === "encryption-key") return dbTargets([scan.operands[2]]);
  if (first === "gen" && second === "haproxy") return dbTargets([dbNamed(scan, "out", "o").at(-1) ?? "haproxy.cfg"]);
  return [];
};

/** surreal: `start` writes the file store it is given, `export` its operand, and `import` reads one. */
const dbSurreal = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const [sub, rest] = dbSubcommand(args, { log: 1, "log-level": 1 });
  const scan = dbScan(rest, { bind: 1, b: 1, user: 1, u: 1, pass: 1, p: 1, ns: 1, db: 1, conn: 1,
    endpoint: 1, auth: 0, "strict": 0, "allow-all": 0, "allow-funcs": 1, "deny-funcs": 1, "tick-interval": 1 });
  if (dbAsking(scan)) return [];
  if (sub === "export") return dbTargets([scan.operands[0]]);
  if (sub !== "start") return [];
  const store = scan.operands[0] ?? "";
  const match = /^(?:file|rocksdb|surrealkv|tikv):(.+)$/.exec(store);
  return match && !/^(?:memory|mem)$/.test(match[1]!) ? dbTargets([match[1]]) : [];
};

/** neo4j-admin: dump and backup write `<database>.dump` under `--to-path`; load reads from `--from-path`. */
const dbNeo4jAdmin = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "to-path": 1, to: 1, "from-path": 1, from: 1, database: 1, "backup-dir": 1,
    "type": 1, "compress": 1, "pagecache": 1, "verbose": 0, "overwrite-destination": 1, "force": 0,
    "additional-config": 1, "expand-commands": 0, "include-metadata": 1, "keep-failed": 0 });
  if (dbAsking(scan)) return [];
  const [first, second, third] = scan.operands;
  const toPath = dbNamed(scan, "to-path", "backup-dir").at(-1);
  if (first === "database" && second === "dump") {
    if (toPath === undefined) return [];
    return dbTargets([third !== undefined ? dbPlace(toPath, `${third}.dump`) : toPath]);
  }
  if (first === "database" && second === "backup") return dbTargets(toPath !== undefined ? [toPath] : []);
  if (first === "dump") return dbTargets(dbNamed(scan, "to"));
  if (first === "backup") return dbTargets(toPath !== undefined ? [toPath] : []);
  return [];
};

/** arangodump and arangoexport: `--output-directory` or a positional names it, with `dump` or `export` by default. */
const dbArangoDump = (fallback: string) => (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { "output-directory": 1, "server.endpoint": 1, "server.username": 1,
    "server.password": 1, "server.database": 1, "server.authentication": 1, collection: 1,
    "dump-data": 1, "include-system-collections": 1, "all-databases": 1, overwrite: 1,
    "compress-output": 1, "maskings": 1, "batch-size": 1, "type": 1, "query-file": 1, query: 1,
    "encryption.keyfile": 1, "ssl.protocol": 1, "configuration": 1, c: 1 });
  if (dbAsking(scan)) return [];
  const named = dbNamed(scan, "output-directory");
  const positional = scan.operands.find((word) => word !== "true" && word !== "false");
  return dbTargets(named.length ? named : [positional ?? fallback]);
};

/** rethinkdb: dump and export name their file or directory, create and serve their data directory. */
const dbRethink = dbSub({
  dump: dbOption({ f: 1, file: 1, c: 1, connect: 1, e: 1, export: 1, "password-file": 1, tls: 0 }, ["f", "file"]),
  export: dbOption({ d: 1, directory: 1, c: 1, connect: 1, e: 1, "password-file": 1 }, ["d", "directory"]),
  create: dbOption({ d: 1, directory: 1 }, ["d", "directory"], { defaultFile: "rethinkdb_data" }),
  serve: dbOption({ d: 1, directory: 1, bind: 1, "driver-port": 1, "cluster-port": 1, "http-port": 1,
    "server-name": 1, "cache-size": 1, "join": 1, "config-file": 1, "log-file": 1, daemon: 0 },
    ["d", "directory"], { defaultFile: "rethinkdb_data", extraNames: ["log-file"] }),
});

/** dgraph: alpha writes its postings, wal and export directories, bulk its output, and zero its wal. */
const dbDgraph = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const [sub, rest] = dbSubcommand(args);
  const scan = dbScan(rest, { p: 1, postings: 1, w: 1, wal: 1, export: 1, tmp: 1, o: 1, out: 1,
    f: 1, files: 1, s: 1, schema: 1, zero: 1, alpha: 1, my: 1, idx: 1, replicas: 1, port_offset: 1,
    security: 1, raft: 1, cache: 1, limit: 1, "store_xids": 0, "enterprise-features": 0 });
  if (dbAsking(scan)) return [];
  if (sub === "alpha") return dbTargets(dbNamed(scan, "p", "postings", "w", "wal", "export", "tmp"));
  if (sub === "bulk") return dbTargets(dbNamed(scan, "o", "out", "tmp"));
  if (sub === "zero") return dbTargets(dbNamed(scan, "w", "wal", "o", "out"));
  return [];
};

/** Elasticsearch and OpenSearch: `-Epath.data=` and `-Epath.logs=` name their directories, `-p` the pid file. */
const dbElasticsearch = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { E: 1, p: 1, pidfile: 1, d: 0, daemonize: 0, quiet: 0, s: 0, silent: 0,
    "path.conf": 1, "path.data": 1, "path.logs": 1 });
  if (dbAsking(scan)) return [];
  const settings = dbNamed(scan, "E").flatMap((value) => {
    const match = /^path\.(?:data|logs)=(.+)$/.exec(value);
    return match ? [match[1]!] : [];
  });
  return dbTargets([...settings, ...dbNamed(scan, "path.data", "path.logs", "p", "pidfile")]);
};

/** solr: `create` writes the core directory, and `start -s` the Solr home it is given. */
const dbSolr = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const [sub, rest] = dbSubcommand(args);
  const scan = dbScan(rest, { c: 1, core: 1, collection: 1, d: 1, "instance-dir": 1, n: 1, config: 1,
    p: 1, port: 1, s: 1, "server-dir": 1, h: 1, host: 1, f: 0, force: 0, cloud: 0, "jvm-opts": 1,
    "solr-url": 1, name: 1, "output-dir": 1, output: 1 });
  if (dbAsking(scan)) return [];
  if (sub === "create" || sub === "create_core" || sub === "create_collection") {
    const dir = dbNamed(scan, "d", "instance-dir").at(-1);
    const name = dbNamed(scan, "c", "core", "collection").at(-1) ?? scan.operands[0];
    return dbTargets([dir ?? (name !== undefined ? `server/solr/${name}` : undefined)]);
  }
  if (sub === "start" || sub === "restart") return dbTargets(dbNamed(scan, "s", "server-dir"));
  if (sub === "export") return dbTargets(dbNamed(scan, "output-dir", "output"));
  return [];
};

/** meilisearch: `--db-path` names its store (`data.ms` by default), and dump or snapshot directories name themselves. */
const dbMeilisearch = dbOption(
  { "db-path": 1, "dump-dir": 1, "snapshot-dir": 1, "import-dump": 1, "import-snapshot": 1,
    env: 1, "http-addr": 1, "master-key": 1, "log-level": 1, "max-index-size": 1, "max-indexing-memory": 1,
    "max-indexing-threads": 1, "schedule-snapshot": 1, "ignore-missing-snapshot": 0, "ignore-missing-dump": 0,
    "no-analytics": 0, "ssl-cert-path": 1, "ssl-key-path": 1, "ssl-auth-path": 1, "ssl-require-auth": 0,
    "experimental-dumpless-upgrade": 0 },
  ["db-path", "dump-dir", "snapshot-dir"],
  { defaultFile: "data.ms" },
);

/** pocketbase: serve, migrate and superuser write the data directory `--dir` names, `pb_data` by default. */
const dbPocketbase = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { dir: 1, http: 1, https: 1, "encryption-env": 1, "query-timeout": 1,
    "dev": 0, "automigrate": 0, "public-dir": 1, "index-fallback": 0 });
  if (dbAsking(scan)) return [];
  const sub = scan.operands.find((word) => /^(?:serve|migrate|superuser|update|version)$/.test(word)) ?? "";
  if (!/^(?:serve|migrate|superuser)$/.test(sub)) return [];
  return dbTargets([dbNamed(scan, "dir").at(-1) ?? "pb_data"]);
};

/** tigerbeetle: format and start write the data file operand; benchmark only prints. */
const dbTigerbeetle = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const [sub, rest] = dbSubcommand(args);
  if (sub !== "format" && sub !== "start") return [];
  const scan = dbScan(rest, { cluster: 1, replica: 1, "replica-count": 1, addresses: 1,
    "cache-grid": 1, "development": 0, "experimental": 0, "statsd": 0, "idle-cpu": 0 });
  if (dbAsking(scan)) return [];
  return dbTargets([scan.operands.at(-1)]);
};

/** questdb: start and install write the root directory `-d` names; a bare start writes under the home directory. */
const dbQuestdb = dbSub({
  start: dbOption({ d: 1, root: 1, t: 1, tag: 1, "server-main": 1 }, ["d", "root"]),
  install: dbOption({ d: 1, root: 1, t: 1, tag: 1 }, ["d", "root"]),
});

/** br: a backup to a `local://` storage URL writes that directory; a restore reads it. */
const dbBr = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { storage: 1, s: 1, pd: 1, "send-credentials-to-tikv": 0, "log-file": 1,
    "ratelimit": 1, concurrency: 1, "compression-level": 1, crypter: 1, "checksum-concurrency": 1,
    "filter": 1, f: 1, "table": 1, t: 1, "db": 1, "startts": 1, "endts": 1, "lastbackupts": 1,
    "ca": 1, cert: 1, key: 1, "status": 0, "checksum": 0, "wait-tso": 0 });
  if (dbAsking(scan)) return [];
  if (scan.operands[0] !== "backup") return dbTargets(dbNamed(scan, "log-file"));
  return dbTargets([dbStoragePath(dbNamed(scan, "storage", "s").at(-1)), ...dbNamed(scan, "log-file")]);
};

/** fdbbackup: `start -d file://…` writes the backup directory; restore reads it into the cluster. */
const dbFdbbackup = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { d: 1, dest: 1, C: 1, cluster_file: 1, t: 1, tag: 1, w: 0, wait: 0,
    "logdir": 1, "trace-dir": 1, "knob": 1, "blob-credentials": 1, "proxy": 1 });
  if (dbAsking(scan)) return [];
  if (scan.operands[0] !== "start") return [];
  return dbTargets([dbStoragePath(dbNamed(scan, "d", "dest").at(-1))]);
};

/** wal-g: backup-fetch writes its operand directory and wal-fetch its file operand; pushes write to configured storage. */
const dbWalG = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { config: 1, "target-user-data": 1, "target-time": 1, "target-timeline": 1,
    "restore-only": 1, "skip-redundant-tars": 0, "permanent": 0, "full": 0, "verify": 0 });
  if (dbAsking(scan)) return [];
  const [sub, first, second] = scan.operands;
  if (sub === "backup-fetch") return dbTargets([first]);
  if (sub === "wal-fetch") return dbTargets([second]);
  return [];
};

/** barman: `recover` writes the target directory operand; backup writes to barman's configured home. */
const dbBarman = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { config: 1, c: 1, "remote-ssh-command": 1, "target-time": 1,
    "target-xid": 1, "target-name": 1, "target-timeline": 1, "target-action": 1, "tablespace": 1,
    "get-wal": 0, "partial-wal": 0, "exclusive": 0, "no-get-wal": 0, "jobs": 1, j: 1 });
  if (dbAsking(scan)) return [];
  return scan.operands[0] === "recover" ? dbTargets([scan.operands[3]]) : [];
};

/** pgbackrest: `restore --pg1-path` names the data directory it writes; backup writes to the configured repository. */
const dbPgbackrest = (args: string[]): string[] => {
  if (dbAskingFirst(args)) return [];
  const scan = dbScan(args, { stanza: 1, config: 1, "pg1-path": 1, "pg1-host": 1, "repo1-path": 1,
    "log-level-console": 1, "log-level-file": 1, "log-path": 1, type: 1, set: 1, target: 1,
    "target-action": 1, "target-timeline": 1, delta: 0, force: 0, "archive-copy": 0, "online": 0 });
  if (dbAsking(scan)) return [];
  return scan.operands.includes("restore") ? dbTargets(dbNamed(scan, "pg1-path")) : [];
};

/**
 * The database tools, one table: each name's settings that take a value
 * and where its output goes, so a database name, connection string,
 * script or archive a tool reads is never mistaken for the file it
 * writes. Print, server-talk and home-directory tools are silent.
 */
const DATABASE_TOOLS: Record<string, (args: string[]) => string[]> = {
  // Embedded file databases and their shells.
  sqlite3: dbSqlite,
  duckdb: dbDuckdb,
  litecli: dbLitecli,
  "sqlite-utils": dbSqliteUtils,
  datasette: dbSub({
    inspect: dbOption({ "inspect-file": 1, "load-extension": 1 }, ["inspect-file"]),
  }),
  litestream: dbLitestream,
  "sqlite3_rsync": dbOperand(1, { z: 0, compress: 0, "compress-level": 1, v: 0, verbose: 0, "dry-run": 0, n: 0 }),
  // PostgreSQL and its backup tools.
  pg_dump: dbPgDump,
  pg_dumpall: dbPgDump,
  ysql_dump: dbPgDump,
  pg_restore: dbPgRestore,
  psql: dbPsql,
  pgcli: dbOption({ logfile: 1, h: 1, host: 1, p: 1, port: 1, U: 1, username: 1, d: 1, dbname: 1,
    c: 1, command: 1, dsn: 1, "pgclirc": 1, "less-chatty": 0, "auto-vertical-output": 0, warn: 0 }, ["logfile"]),
  pg_basebackup: dbOption(
    { ...PG_CONN, D: 1, pgdata: 1, waldir: 1, X: 1, "wal-method": 1, F: 1, format: 1, c: 1, checkpoint: 1,
      l: 1, label: 1, T: 1, tablespace: 1, "max-rate": 1, "compress": 1, z: 0, gzip: 0, R: 0,
      "write-recovery-conf": 0, P: 0, progress: 0, "no-sync": 0, "verify-checksums": 0, "create-slot": 0,
      C: 0, S: 1, slot: 1 },
    ["D", "pgdata", "waldir"],
  ),
  pg_ctl: dbPgCtl,
  postgres: dbPgData(false, { c: 1, p: 1, k: 1, B: 1, N: 1, d: 1, o: 1, F: 0, e: 0, "single": 0, "boot": 0, "describe-config": 0, C: 1 }),
  initdb: dbPgData(true, { U: 1, username: 1, W: 0, auth: 1, "auth-host": 1, "auth-local": 1, E: 1,
    encoding: 1, locale: 1, "lc-collate": 1, "lc-ctype": 1, k: 0, "data-checksums": 0, "no-sync": 0,
    "allow-group-access": 0, g: 0, "pwfile": 1, "text-search-config": 1, T: 1 }),
  pg_upgrade: dbPgData(false, { d: 1, "old-datadir": 1, B: 1, "new-bindir": 1, b: 1, "old-bindir": 1,
    o: 1, "old-options": 1, O: 1, "new-options": 1, j: 1, jobs: 1, U: 1, username: 1, p: 1, port: 1,
    P: 1, "new-port": 1, check: 0, c: 0, link: 0, k: 0, clone: 0, copy: 0, sync: 0, retain: 0,
    "no-sync": 0, "socketdir": 1, s: 1 }, ["check", "c"]),
  pg_rewind: dbPgData(false, { "source-server": 1, "source-pgdata": 1, c: 0, "write-recovery-conf": 0,
    R: 0, "no-sync": 0, "restore-target-wal": 0, "config-file": 1, "debug": 0, n: 0, "dry-run": 0 }, ["dry-run", "n"]),
  pg_combinebackup: dbOption({ o: 1, output: 1, "no-sync": 0, d: 0, debug: 0 }, ["o", "output"]),
  pg_receivewal: dbPgData(false, { ...PG_CONN, S: 1, slot: 1, "create-slot": 0, C: 0, synchronous: 0,
    "no-loop": 0, n: 0, "status-interval": 1, s: 1, z: 1, compress: 1, "no-sync": 0 }),
  pg_recvlogical: dbOption({ ...PG_CONN, f: 1, file: 1, S: 1, slot: 1, "create-slot": 0, start: 0,
    "drop-slot": 0, "if-not-exists": 0, o: 1, option: 1, "plugin": 1, P: 1, "startpos": 1, I: 1, "endpos": 1,
    "status-interval": 1, s: 1, "fsync-interval": 1, F: 1, "no-loop": 0, n: 0, verbose: 0, v: 0 }, ["f", "file"]),
  pg_checksums: (args) => {
    if (dbAskingFirst(args)) return [];
    const scan = dbScan(args, { D: 1, pgdata: 1, enable: 0, disable: 0, check: 0, c: 0, verbose: 0, v: 0,
      progress: 0, P: 0, "sync-method": 1, "no-sync": 0 });
    if (dbAsking(scan)) return [];
    return scan.flags.has("enable") || scan.flags.has("disable")
      ? dbTargets(dbNamed(scan, "D", "pgdata")) : [];
  },
  pg_resetwal: dbPgData(true, { f: 0, force: 0, n: 0, dry_run: 0, "dry-run": 0, x: 1, "next-xid": 1,
    o: 1, "next-oid": 1, m: 1, "next-multixact-id": 1, O: 1, "next-multixact-offset": 1,
    l: 1, "next-wal-file": 1, e: 1, epoch: 1, c: 1, "commit-timestamp-epoch": 1, u: 1, "oldest-commit-ts-xid": 1 },
    ["dry-run", "n"]),
  pgbench: dbPgbench,
  "wal-g": dbWalG,
  barman: dbBarman,
  pgbackrest: dbPgbackrest,
  gpbackup: dbOption({ "backup-dir": 1, dbname: 1, "leaf-partition-data": 0, "single-data-file": 0,
    "compression-type": 1, "compression-level": 1, jobs: 1, "include-table": 1, "exclude-table": 1,
    "include-schema": 1, "exclude-schema": 1, "metadata-only": 0, "data-only": 0, "with-stats": 0,
    "with-globals": 0, "plugin-config": 1, "copy-queue-size": 1, verbose: 0, debug: 0 }, ["backup-dir"]),
  gprestore: DB_SILENT,
  createdb: DB_SILENT,
  dropdb: DB_SILENT,
  createuser: DB_SILENT,
  dropuser: DB_SILENT,
  pg_isready: DB_SILENT,
  pg_controldata: DB_SILENT,
  pg_waldump: DB_SILENT,
  pg_verifybackup: DB_SILENT,
  pg_amcheck: DB_SILENT,
  vacuumdb: DB_SILENT,
  reindexdb: DB_SILENT,
  clusterdb: DB_SILENT,
  // MySQL and MariaDB.
  mysqldump: dbMysqlDump,
  "mariadb-dump": dbMysqlDump,
  mysqlpump: dbMysqlDump,
  mysqlbinlog: dbOption(
    { ...MY_CONN, "result-file": 1, r: 1, "read-from-remote-server": 0, R: 0, "read-from-remote-host": 1,
      "start-datetime": 1, "stop-datetime": 1, "start-position": 1, "stop-position": 1, database: 1, d: 1,
      "base64-output": 1, verbose: 0, v: 0, force: 0, f: 0, "hexdump": 0, H: 0, "short-form": 0, s: 0,
      "rewrite-db": 1, "exclude-gtids": 1, "include-gtids": 1, "connection-server-id": 1, "raw": 0 },
    ["result-file", "r"],
    { optional: ["password"] },
  ),
  mysql: dbMysqlClient,
  mariadb: dbMysqlClient,
  mycli: dbOption({ logfile: 1, h: 1, host: 1, P: 1, port: 1, u: 1, user: 1, D: 1, database: 1,
    e: 1, execute: 1, dsn: 1, "myclirc": 1, "less-chatty": 0, warn: 0, table: 0, csv: 0 }, ["logfile"]),
  mysqld: dbMysqlServer,
  mariadbd: dbMysqlServer,
  mysql_install_db: dbOption({ datadir: 1, basedir: 1, user: 1, "defaults-file": 1, "defaults-extra-file": 1,
    "auth-root-authentication-method": 1, "skip-test-db": 0, rpm: 0, "cross-bootstrap": 0, verbose: 0 },
    ["datadir"]),
  "mariadb-install-db": dbOption({ datadir: 1, basedir: 1, user: 1, "defaults-file": 1, "defaults-extra-file": 1,
    "auth-root-authentication-method": 1, "skip-test-db": 0, rpm: 0, "cross-bootstrap": 0, verbose: 0 },
    ["datadir"]),
  myisamchk: dbTableRepair,
  aria_chk: dbTableRepair,
  myisampack: dbPack,
  aria_pack: dbPack,
  xtrabackup: dbXtrabackup,
  mariabackup: dbXtrabackup,
  innobackupex: dbInnbackupex,
  mydumper: dbOption({ o: 1, outputdir: 1, h: 1, host: 1, P: 1, port: 1, u: 1, user: 1, p: 1, password: 1,
    B: 1, database: 1, T: 1, tables_list: 1, t: 1, threads: 1, F: 1, chunk_filesize: 1, c: 0, compress: 0,
    G: 0, triggers: 0, E: 0, events: 0, R: 0, routines: 0, regex: 1, where: 1, S: 1, socket: 1,
    "defaults-file": 1, "logfile": 1, L: 1, "no-locks": 0, k: 0, "kill-long-queries": 0, "sync-thread-lock-mode": 1 },
    ["o", "outputdir", "logfile", "L"]),
  mysqladmin: DB_SILENT,
  mysqlcheck: DB_SILENT,
  mysqlimport: DB_SILENT,
  mysqlslap: DB_SILENT,
  mysqldumpslow: DB_SILENT,
  mysql_config_editor: DB_SILENT,
  mysql_secure_installation: DB_SILENT,
  myloader: DB_SILENT,
  // MongoDB.
  mongodump: dbMongodump,
  mongoexport: dbOption(
    { ...MONGO_CONN, out: 1, o: 1, db: 1, d: 1, collection: 1, c: 1, query: 1, q: 1, queryFile: 1,
      fields: 1, f: 1, fieldFile: 1, type: 1, jsonFormat: 1, sort: 1, limit: 1, skip: 1, readPreference: 1,
      "noHeaderLine": 0, pretty: 0, jsonArray: 0, forceTableScan: 0 },
    ["out", "o"],
  ),
  mongofiles: dbMongofiles,
  bsondump: dbOption({ outFile: 1, pretty: 0, debug: 0 }, ["outFile"]),
  mongod: dbOption({ dbpath: 1, logpath: 1, pidfilepath: 1, config: 1, f: 1, port: 1, bind_ip: 1,
    replSet: 1, fork: 0, auth: 0, noauth: 0, journal: 0, nojournal: 0, wiredTigerCacheSizeGB: 1,
    storageEngine: 1, directoryperdb: 0, repair: 0, upgrade: 0, "tlsMode": 1, "tlsCertificateKeyFile": 1,
    "tlsCAFile": 1, "keyFile": 1, "clusterAuthMode": 1, "setParameter": 1 },
    ["dbpath", "logpath", "pidfilepath"]),
  mongos: dbOption({ logpath: 1, pidfilepath: 1, configdb: 1, config: 1, f: 1, port: 1, bind_ip: 1,
    fork: 0, "tlsMode": 1, "tlsCertificateKeyFile": 1, "tlsCAFile": 1, "keyFile": 1, "setParameter": 1 },
    ["logpath", "pidfilepath"]),
  mongoreplay: dbSub({
    record: dbOption({ playbackFile: 1, p: 1, report: 1, "packetBufferSize": 1 }, ["playbackFile", "p", "report"]),
  }),
  mongorestore: DB_SILENT,
  mongoimport: DB_SILENT,
  mongosh: DB_SILENT,
  mongo: DB_SILENT,
  mongostat: DB_SILENT,
  mongotop: DB_SILENT,
  // Redis, Valkey and kin.
  "redis-cli": dbOption({ rdb: 1, h: 1, host: 1, p: 1, port: 1, a: 1, auth: 1, user: 1, pass: 1, n: 1,
    tls: 0, cacert: 1, cert: 1, key: 1, cacertdir: 1, sni: 1, u: 1, uri: 1, raw: 0, "no-raw": 0,
    csv: 0, json: 0, quoted_json: 0, scan: 0, pattern: 1, type: 1, bigkeys: 0, memkeys: 0, hotkeys: 0,
    latency: 0, "latency-history": 0, "latency-dist": 0, stat: 0, replica: 0, pipe: 0, "pipe-timeout": 1,
    eval: 1, cluster: 0, c: 0, "cluster-yes": 0, "help": 0, "version": 0 }, ["rdb"]),
  "valkey-cli": dbOption({ rdb: 1, h: 1, host: 1, p: 1, port: 1, a: 1, auth: 1, user: 1, pass: 1, n: 1,
    tls: 0, cacert: 1, cert: 1, key: 1, u: 1, uri: 1, raw: 0, csv: 0, json: 0, scan: 0, pattern: 1,
    bigkeys: 0, latency: 0, stat: 0, replica: 0, pipe: 0, eval: 1, cluster: 0, c: 0 }, ["rdb"]),
  "redis-server": dbRedisServer,
  "valkey-server": dbRedisServer,
  "keydb-server": dbRedisServer,
  dragonfly: dbRedisServer,
  "redis-sentinel": dbOperand(0, { sentinel: 0 }),
  "redis-benchmark": DB_SILENT,
  "valkey-benchmark": DB_SILENT,
  "redis-check-rdb": DB_SILENT,
  "redis-check-aof": DB_SILENT,
  iredis: DB_SILENT,
  // Cassandra, Scylla, search and document stores.
  cassandra: DB_SILENT,
  cqlsh: DB_SILENT,
  nodetool: DB_SILENT,
  sstableloader: DB_SILENT,
  scylla: dbOption({ workdir: 1, "data-file-directories": 1, "commitlog-directory": 1, "hints-directory": 1,
    "view-hints-directory": 1, "log-file": 1, "options-file": 1, "cluster-name": 1, "listen-address": 1,
    "rpc-address": 1, "seeds": 1, "developer-mode": 1, "smp": 1, "memory": 1, "overprovisioned": 0 },
    ["workdir", "data-file-directories", "commitlog-directory", "hints-directory", "view-hints-directory", "log-file"]),
  elasticsearch: dbElasticsearch,
  opensearch: dbElasticsearch,
  elasticdump: dbOption({ input: 1, output: 1, type: 1, limit: 1, offset: 1, "searchBody": 1,
    "sourceOnly": 0, "overwrite": 0, "delete": 0, "bulk-use-output-index-name": 0, "noRefresh": 0,
    "support-big-int": 0, "params": 1, "headers": 1, "ignore-errors": 0, "maxSockets": 1 }, ["output"]),
  solr: dbSolr,
  meilisearch: dbMeilisearch,
  "typesense-server": dbOption({ "data-dir": 1, "api-key": 1, "log-dir": 1, "listen-address": 1,
    "listen-port": 1, "enable-cors": 0, "ssl-certificate": 1, "ssl-certificate-key": 1,
    "nodes": 1, "peering-address": 1, "peering-port": 1, "thread-pool-size": 1 }, ["data-dir", "log-dir"]),
  chroma: dbSub({
    run: dbOption({ path: 1, host: 1, port: 1, "log-path": 1 }, ["path", "log-path"]),
  }),
  "neo4j-admin": dbNeo4jAdmin,
  "cypher-shell": DB_SILENT,
  arangodump: dbArangoDump("dump"),
  arangoexport: dbArangoDump("export"),
  arangod: dbOption({ "database.directory": 1, "log.file": 1, "server.endpoint": 1, "server.authentication": 1,
    "javascript.startup-directory": 1, "javascript.app-path": 1, "temp.path": 1, "configuration": 1, c: 1,
    "daemon": 0, "pid-file": 1, "wal.directory": 1, "rocksdb.wal-directory": 1 },
    ["database.directory", "log.file", "temp.path", "pid-file", "wal.directory", "rocksdb.wal-directory"]),
  arangorestore: DB_SILENT,
  arangoimport: DB_SILENT,
  arangosh: DB_SILENT,
  arangobench: DB_SILENT,
  rethinkdb: dbRethink,
  dgraph: dbDgraph,
  // Distributed stores, snapshots and embedded key-value tools.
  etcd: dbEtcd,
  etcdctl: dbSub({
    "snapshot save": dbOperand(0, {}),
  }, { endpoints: 1, cacert: 1, cert: 1, key: 1, user: 1, password: 1, "write-out": 1, w: 1,
    "dial-timeout": 1, "command-timeout": 1, "insecure-transport": 0, "insecure-skip-tls-verify": 0 }),
  etcdutl: dbSub({
    "snapshot restore": dbOption({ "data-dir": 1, "wal-dir": 1, name: 1, "initial-cluster": 1,
      "initial-cluster-token": 1, "initial-advertise-peer-urls": 1, "skip-hash-check": 0, "bump-revision": 1,
      "mark-compacted": 0 }, ["data-dir", "wal-dir"]),
    defrag: dbOption({ "data-dir": 1 }, ["data-dir"]),
  }),
  consul: dbSub({
    "snapshot save": dbOperand(0, { "http-addr": 1, token: 1, "ca-file": 1, "cert-file": 1, "key-file": 1 }),
    agent: dbOption({ "data-dir": 1, data_dir: 1, "config-dir": 1, "config-file": 1, bind: 1, node: 1,
      datacenter: 1, dc: 1, server: 0, dev: 0, bootstrap: 0, "bootstrap-expect": 1, join: 1, retry_join: 1,
      "log-file": 1, "pid-file": 1, ui: 0, "client": 1, "advertise": 1, "encrypt": 1, "domain": 1 },
      ["data-dir", "data_dir", "log-file", "pid-file"]),
  }),
  fdbserver: dbOption({ d: 1, datadir: 1, C: 1, cluster_file: 1, l: 1, listen_address: 1, p: 1,
    public_address: 1, "logdir": 1, "trace-dir": 1, knob: 1, "memory": 1, "storage-memory": 1,
    "class": 1, "locality-zoneid": 1, "locality-machineid": 1, "locality-dcid": 1, daemon: 0 },
    ["d", "datadir", "logdir", "trace-dir"]),
  fdbbackup: dbFdbbackup,
  fdbcli: DB_SILENT,
  cockroach: dbCockroach,
  surreal: dbSurreal,
  pocketbase: dbPocketbase,
  tigerbeetle: dbTigerbeetle,
  questdb: dbQuestdb,
  rqlited: dbOperand(0, { "http-addr": 1, "raft-addr": 1, join: 1, "bootstrap-expect": 1, "node-id": 1,
    "raft-timeout": 1, "election-timeout": 1, "apply-timeout": 1, "snapshot-threshold": 1,
    "snapshot-interval": 1, "auto-backup": 1, "auto-restore": 0, "extensions-path": 1, "fk": 0 }),
  rqlite: DB_SILENT,
  mdb_dump: dbOption({ f: 1, s: 1, a: 0, l: 0, n: 0, p: 0, v: 0 }, ["f"]),
  mdb_load: DB_SILENT,
  mdb_copy: dbOperand(1, { c: 0, compact: 0 }),
  mdb_stat: DB_SILENT,
  mdb_drop: dbOperand(0, { s: 1 }),
  db_dump: dbOption({ f: 1, h: 1, P: 1, p: 0, r: 0, R: 0, s: 1, "secondary": 1 }, ["f"]),
  db_load: DB_SILENT,
  db_hotbackup: dbOption({ b: 1, h: 1, c: 0, D: 0, u: 0, v: 0, "secondary": 1, P: 1 }, ["b"]),
  db_recover: dbOption({ h: 1, c: 0, e: 0, f: 0, P: 1, t: 1, v: 0 }, ["h"]),
  db_checkpoint: dbOption({ h: 1, k: 1, P: 1, v: 0 }, ["h"]),
  db_verify: DB_SILENT,
  db_archive: DB_SILENT,
  ldb: (args) => {
    if (dbAskingFirst(args)) return [];
    const scan = dbScan(args, { db: 1, "try_load_options": 0, "readahead": 0 });
    if (dbAsking(scan)) return [];
    return /^(?:repair|compact)$/.test(scan.operands[0] ?? "") ? dbTargets(dbNamed(scan, "db")) : [];
  },
  sst_dump: DB_SILENT,
  kchashmgr: (args) => {
    if (dbAskingFirst(args)) return [];
    const [sub, rest] = dbSubcommand(args);
    if (!/^(?:create|set|remove|clear|copy)$/.test(sub)) return [];
    const scan = dbScan(rest, { bnum: 1, msiz: 1, dfunit: 1, apow: 1, fpow: 1, opts: 1, zcomp: 1, cipher: 1, cipherkey: 1 });
    if (dbAsking(scan)) return [];
    return dbTargets([sub === "copy" ? scan.operands[1] : scan.operands[0]]);
  },
  // Analytics, warehouse and other SQL engines.
  "clickhouse-client": dbClickhouse,
  clickhouse: dbSub({
    client: dbClickhouse,
    local: dbClickhouse,
    format: DB_SILENT,
  }),
  "clickhouse-format": DB_SILENT,
  influx: dbSub({
    backup: dbOperand(0, { bucket: 1, org: 1, o: 1, host: 1, token: 1, t: 1, config: 1, "skip-verify": 0 }),
  }, { host: 1, token: 1, org: 1, o: 1, config: 1, "skip-verify": 0 }),
  influxd: dbSub({
    backup: dbOperand(0, { host: 1, portable: 0, bucket: 1, org: 1, token: 1, "skip-verify": 0 }),
    run: dbOption({ "bolt-path": 1, "engine-path": 1, "sqlite-path": 1, "http-bind-address": 1,
      "reporting-disabled": 0, "log-level": 1, "metrics-disabled": 0 }, ["bolt-path", "engine-path", "sqlite-path"]),
  }),
  "tidb-server": dbOption({ path: 1, "log-file": 1, config: 1, store: 1, host: 1, P: 1, port: 1,
    "status-host": 1, "status-port": 1, "advertise-address": 1, "socket": 1,
    "token-limit": 1, "run-ddl": 0, "enable-binlog": 0 }, ["path", "log-file", "socket"]),
  "pd-server": dbOption({ "data-dir": 1, "log-file": 1, config: 1, name: 1, "client-urls": 1,
    "peer-urls": 1, "advertise-client-urls": 1, "advertise-peer-urls": 1, "initial-cluster": 1,
    "join": 1, "log-level": 1, "metrics-addr": 1, "cacert": 1, cert: 1, key: 1 },
    ["data-dir", "log-file"]),
  "tikv-server": dbOption({ "data-dir": 1, s: 1, "log-file": 1, config: 1, pd: 1, addr: 1,
    "advertise-addr": 1, "status-addr": 1, "capacity": 1, labels: 1, "log-level": 1 },
    ["data-dir", "s", "log-file"]),
  dumpling: dbOption({ o: 1, output: 1, h: 1, host: 1, P: 1, port: 1, u: 1, user: 1, p: 1, password: 1,
    B: 1, database: 1, T: 1, table: 1, t: 1, threads: 1, F: 1, filesize: 1, filetype: 1,
    "where": 1, "sql": 1, "no-header": 0, "no-schemas": 0, "no-data": 0, "complete-insert": 0,
    "compress": 1, "params": 1, "statement-size": 1, "rows": 1, "filter": 1, "logfile": 1, L: 1 },
    ["o", "output", "logfile", "L"]),
  br: dbBr,
  yugabyted: dbSub({
    start: dbOption({ base_dir: 1, "base-dir": 1, advertise_address: 1, "advertise-address": 1,
      ui: 0, "tserver_flags": 1, "master_flags": 1, config: 1, "fault_tolerance": 1 }, ["base_dir", "base-dir"]),
  }),
  ycqlsh: DB_SILENT,
  trino: DB_SILENT,
  presto: DB_SILENT,
  beeline: DB_SILENT,
  "spark-sql": DB_SILENT,
  hive: DB_SILENT,
  ksql: DB_SILENT,
  "impala-shell": dbOption({ o: 1, output_file: 1, f: 1, query_file: 1, q: 1, query: 1, i: 1, impalad: 1,
    d: 1, database: 1, u: 1, user: 1, B: 0, batch: 0, "output_delimiter": 1, "print_header": 0,
    "var": 1, "ssl": 0, "kerberos": 0 }, ["o", "output_file"]),
  vsql: dbOption({ o: 1, output: 1, f: 1, file: 1, c: 1, command: 1, h: 1, host: 1, p: 1, port: 1,
    U: 1, username: 1, d: 1, dbname: 1, w: 1, password: 1, "field-separator": 1, F: 1,
    "record-separator": 1, R: 1, "tuples-only": 0, t: 0, "no-align": 0, A: 0, "echo-all": 0, a: 0,
    "single-transaction": 0, 1: 0 }, ["o", "output"]),
  hdbsql: dbOption({ o: 1, I: 1, n: 1, u: 1, p: 1, d: 1, c: 1, "quiet": 0, "csv": 0, "header": 0,
    "field-separator": 1, "null": 1, "escape": 0, "readonly": 0 }, ["o"]),
  snowsql: dbSnowsql,
  bq: DB_SILENT,
  // Commercial and legacy engines.
  sqlcmd: dbOption({ o: 1, i: 1, Q: 1, q: 1, S: 1, d: 1, U: 1, P: 1, h: 1, s: 1, W: 0, w: 1, y: 1,
    Y: 1, k: 1, K: 1, l: 1, t: 1, z: 1, Z: 1, b: 0, c: 1, e: 0, E: 0, G: 0, j: 0, m: 1, r: 1,
    u: 0, v: 1, x: 0, X: 1, C: 0, N: 0 }, ["o"]),
  bcp: dbBcp,
  sqlpackage: dbSqlpackage,
  exp: dbOracleExp,
  imp: DB_SILENT,
  expdp: DB_SILENT,
  impdp: DB_SILENT,
  sqlplus: DB_SILENT,
  db2look: dbOption({ o: 1, d: 1, u: 1, w: 1, e: 0, l: 0, x: 0, xd: 0, f: 0, td: 1, z: 1, t: 1,
    v: 0, "norunstats": 0, "createdb": 0, "printdbcfg": 0, "h": 0 }, ["o"]),
  db2move: (args) => {
    if (dbAskingFirst(args)) return [];
    const scan = dbScan(args, { l: 1, u: 1, p: 1, tn: 1, ts: 1, sn: 1, co: 1, mo: 1, tc: 1 });
    if (dbAsking(scan)) return [];
    return scan.operands[1] === "export" ? dbTargets(dbNamed(scan, "l")) : [];
  },
  db2: dbDb2,
  db2batch: dbOption({ r: 1, d: 1, f: 1, i: 1, o: 1, a: 1, c: 1, g: 1, l: 1, m: 1, q: 1, s: 1, t: 1,
    v: 0, "iso": 1, "cl": 1, "h": 0 }, ["r"]),
  dbexport: dbOption({ o: 1, ss: 0, ss_: 0, c: 0, q: 0 }, ["o"]),
  dbimport: DB_SILENT,
  gbak: dbGbak,
  isql: dbOption({ o: 1, output: 1, i: 1, input: 1, u: 1, user: 1, p: 1, password: 1, x: 0, extract: 0,
    a: 0, b: 0, bail: 0, d: 1, database: 1, e: 0, echo: 0, m: 0, merge: 0, n: 0, nodb: 0, q: 0,
    quiet: 0, role: 1, s: 1, sql_dialect: 1, t: 0, terminator: 1, z: 0 }, ["o", "output"]),
  nbackup: dbNbackup,
  h2: dbH2,
  // Hosted-database CLIs and schema tools.
  supabase: dbSupabase,
  wrangler: dbWrangler,
  convex: dbConvex,
  dbt: dbDbt,
  liquibase: dbLiquibase,
  dbmate: dbDbmate,
  alembic: dbAlembic,
  goose: dbGoose,
  sqlx: dbSqlx,
  diesel: dbDiesel,
  sqitch: dbSqitch,
};

/** The files a database tool in this segment writes, runner and all. */
function databaseWrites(words: string[]): string[] {
  const { words: command, extra } = dbCommand(words);
  const tool = Object.hasOwn(DATABASE_TOOLS, command[0] ?? "") ? DATABASE_TOOLS[command[0]!]! : undefined;
  return dbTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a database tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...databaseWrites(words)]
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
