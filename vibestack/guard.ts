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

/** One database command's arguments read as the tool reads them: operands, and each option's values. */
interface DatabaseScan { operands: string[]; options: Map<string, string[]> }

/**
 * Scan a database client's arguments past its settings' values, so `psql -h gen -o gen/f` and
 * `mysql --host=gen --result-file gen/f` write only what they name: `--output=gen/f`, `-o gen/f` and `-ogen/f` all
 * name the same setting, an unambiguous getopt_long abbreviation names it too (`psql --out gen/f`, `--out=gen/f`),
 * while an ambiguous prefix stays a flag whose next word is an operand, as getopt_long refuses it. A command option
 * (`-c`, `-e`, `-q`, `-cmd`) may repeat, and `--` ends the options.
 */
function databaseScan(args: string[], longValues: Set<string>, shortValues: string, optionalShort = "", singleDashLong = false, longFlags = new Set<string>()): DatabaseScan {
  const operands: string[] = [], options = new Map<string, string[]>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  // A long name typed in full, or as the unique prefix of exactly one setting that takes a value (`--out` for
  // `--output`); an ambiguous or unknown prefix resolves to itself, so it records as a flag and consumes nothing.
  const resolveLong = (typed: string) => {
    if (!typed || longValues.has(typed)) return typed;
    const matches = [...longValues].filter((name) => name.startsWith(typed));
    return matches.length === 1 ? matches[0]! : typed;
  };
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    // sqlite3, duckdb, mysql and the Go mongo tools read `-cmd`, `-init`, `-result-file` and `-out` as long options too.
    const singleLong = singleDashLong && /^-[a-zA-Z][\w-]*($|=)/.test(word) && (longValues.has(word.slice(1).split("=")[0]!) || longFlags.has(word.slice(1).split("=")[0]!));
    if (word.startsWith("--") || singleLong) {
      const eq = word.indexOf("=");
      const typed = eq === -1 ? word.replace(/^-+/, "") : word.slice(word.startsWith("--") ? 2 : 1, eq);
      const name = word.startsWith("--") ? resolveLong(typed) : typed;
      if (eq !== -1) record(name, word.slice(eq + 1));
      else if (longValues.has(name) && args[at + 1] !== undefined) record(name, args[++at]!);
      else record(name, "");
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      // mysql's `-p` takes its password attached (`-psecret`) or not at all; the next word is never its value.
      if (optionalShort.includes(letter)) { record(letter, letters.slice(i + 1).replace(/^=/, "")); break; }
      if (!shortValues.includes(letter)) { record(letter, ""); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else if (args[at + 1] !== undefined) record(letter, args[++at]!);
      else record(letter, "");
      break;
    }
  }
  return { operands, options };
}

/** A segment's command with a delegating runner taken off its front: `pnpm exec psql …`, `uv run sqlite3 …`, `busybox sqlite3 …`. */
function databaseCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
      for (at++; words[at]?.startsWith("-"); at++) if (RUNNER_VALUES.has(words[at]!)) at++;
      if (/^(?:exec|dlx|run|run-script|x)$/.test(words[at] ?? "")) at++;
      continue;
    }
    if (/^(?:uv|pipx|poetry|hatch)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    if (/^(?:busybox|toybox)$/.test(verb)) { at++; continue; }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** The ways a database client's command text names a file it writes. */
type SqlWrite = "outfile" | "copyTo" | "exportDatabase" | "vacuumInto" | "attach" | "dot" | "slash" | "tee";

/** The files one command text writes, read as the client reads it; a read (`COPY … FROM`, `.import`, `.read`) names none. */
function sqlWrites(text: string, kinds: SqlWrite[]): string[] {
  const out: string[] = [];
  const add = (file: string | undefined) => {
    const name = (file ?? "").replace(/;$/, "");
    if (name && name !== "-" && name !== "stdout" && !name.startsWith("|")) out.push(name);
  };
  for (const kind of kinds) {
    if (kind === "outfile") for (const m of text.matchAll(/\binto\s+(?:outfile|dumpfile)\s+(?:'([^']+)'|"([^"]+)")/gi)) add(m[1] ?? m[2]);
    if (kind === "copyTo") for (const m of text.matchAll(/(?:^|[;\n])\s*\\?copy\b[^;\n]*?\bto\s+(?:'([^']+)'|"([^"]+)")/gi)) add(m[1] ?? m[2]);
    if (kind === "exportDatabase") for (const m of text.matchAll(/\bexport\s+database\s+(?:'([^']+)'|"([^"]+)")/gi)) add(m[1] ?? m[2]);
    if (kind === "vacuumInto") for (const m of text.matchAll(/\bvacuum\s+into\s+(?:'([^']+)'|"([^"]+)")/gi)) add(m[1] ?? m[2]);
    if (kind === "attach") for (const m of text.matchAll(/\battach\s+(?:database\s+)?(?:'([^']+)'|"([^"]+)")/gi)) {
      const uri = m[1] ?? m[2] ?? "";
      if (uri === ":memory:" || /[?&]mode=ro\b/.test(uri)) continue;
      add(uri.replace(/^file:/, "").split("?")[0]);
    }
    if (kind === "dot") for (const m of text.matchAll(/(?:^|\n)\s*\.(output|once|save|backup|clone)\s+(?:"([^"]*)"|'([^']*)'|(\S+))(?:[ \t]+(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)) {
      // `.backup gen/backup.db` names the file; `.backup main gen/backup.db` names the database first. A quoted
      // path keeps its spaces: `.output "gen/my file"` writes that file, not `gen/my`.
      const first = m[2] ?? m[3] ?? m[4], second = m[5] ?? m[6] ?? m[7];
      add(m[1] === "backup" && second !== undefined ? second : first);
    }
    if (kind === "slash") for (const m of text.matchAll(/\\(?:o|g)\s+(\S+)/g)) add(m[1]);
    if (kind === "tee") for (const m of text.matchAll(/(?:^|[;\n])\s*tee\s+(\S+)/gi)) add(m[1]);
  }
  return out;
}

/**
 * One database client: the options that take a value, the options whose value is a file it writes (a result file, a
 * log, an export), the options whose value is command text to read for written files, whether its operands after the
 * database are command text (`sqlite3 app.db ".output gen/f"`), and the ways that text names a written file.
 */
interface DatabaseTool {
  longValues: Set<string>;
  shortValues: string;
  writtenOptions: string[];
  commandOptions: string[];
  operandSql: boolean;
  sql: SqlWrite[];
  /** Subcommands that are the client (`clickhouse client`, `clickhouse local`); a server subcommand writes no result file. */
  subcommands?: string[];
  /** Short options whose value is attached only, never the next word (mysql `-psecret`). */
  optionalShort?: string;
  /** Whether `-cmd`-style single-dash long options are read as long options, and the flag spellings among them. */
  singleDashLong?: boolean;
  longFlags?: Set<string>;
  /** `bcp` names its direction and data file as operands: `bcp t out gen/f`, `bcp t format nul -f gen/fmt.xml`. */
  bcp?: boolean;
}

const MYSQL: DatabaseTool = {
  longValues: new Set(["host", "port", "user", "password", "database", "execute", "result-file", "tee", "socket", "default-character-set", "connect-timeout", "prompt", "delimiter", "init-command", "ssl-mode", "protocol", "bind-address"]),
  shortValues: "hPuDe",
  writtenOptions: ["result-file", "tee"],
  commandOptions: ["e", "execute"],
  operandSql: false,
  sql: ["outfile", "tee"],
  optionalShort: "p",
  singleDashLong: true,
  longFlags: new Set(["batch", "skip-column-names", "vertical", "table", "html", "xml", "raw", "silent", "verbose", "force", "compress", "local-infile", "skip-auto-rehash", "auto-rehash", "column-names", "comments", "line-numbers", "named-commands", "quick", "safe-updates", "show-warnings", "unbuffered", "wait"]),
};
const LOGGED: DatabaseTool = {
  longValues: new Set(["host", "port", "username", "user", "dbname", "database", "logfile", "execute", "dsn"]),
  shortValues: "hpUdle",
  writtenOptions: ["logfile", "l"],
  commandOptions: ["e", "execute"],
  operandSql: false,
  sql: ["outfile"],
};
const CLICKHOUSE: DatabaseTool = {
  longValues: new Set(["host", "port", "user", "password", "database", "query", "queries-file", "format", "input_format", "structure", "file", "config-file", "connect_timeout", "receive_timeout", "send_timeout"]),
  shortValues: "hduq",
  writtenOptions: [],
  commandOptions: ["q", "query"],
  operandSql: false,
  sql: ["outfile"],
};

const DATABASE_TOOLS: Record<string, DatabaseTool> = {
  sqlite3: {
    longValues: new Set(["init", "cmd", "separator", "nullvalue", "width", "timeout", "newline", "vfs"]),
    shortValues: "",
    writtenOptions: [],
    commandOptions: ["cmd"],
    operandSql: true,
    sql: ["dot", "vacuumInto", "attach"],
    singleDashLong: true,
    longFlags: new Set(["batch", "column", "csv", "header", "noheader", "html", "json", "line", "list", "quote", "readonly", "safe", "tabs", "version", "help", "interactive", "echo", "stats", "bail", "append", "deserialize", "box", "markdown", "insert", "ascii", "explain", "quote"]),
  },
  duckdb: {
    longValues: new Set(["init", "cmd", "separator", "nullvalue", "width", "newline"]),
    shortValues: "c",
    writtenOptions: [],
    commandOptions: ["c", "cmd"],
    operandSql: true,
    sql: ["dot", "copyTo", "exportDatabase", "attach"],
    singleDashLong: true,
    longFlags: new Set(["batch", "csv", "json", "line", "list", "column", "box", "markdown", "readonly", "echo", "bail", "unsigned", "no-stdin", "help", "version", "header", "noheader", "quote", "tabs", "html", "insert", "ascii", "explain", "echo", "stats"]),
  },
  psql: {
    longValues: new Set(["host", "port", "username", "dbname", "file", "command", "output", "log-file", "variable", "set", "pset", "field-separator", "record-separator", "field-separator-zero", "record-separator-zero"]),
    shortValues: "hpudfcoLvFRP",
    writtenOptions: ["output", "o", "log-file", "L"],
    commandOptions: ["c", "command"],
    operandSql: false,
    sql: ["copyTo", "slash"],
  },
  mysql: MYSQL,
  mariadb: MYSQL,
  "clickhouse-client": CLICKHOUSE,
  clickhouse: { ...CLICKHOUSE, subcommands: ["client", "local"] },
  cqlsh: {
    longValues: new Set(["execute", "file", "username", "password", "connect-timeout", "request-timeout", "encoding", "keyspace"]),
    shortValues: "efupk",
    writtenOptions: [],
    commandOptions: ["e", "execute"],
    operandSql: false,
    sql: ["copyTo"],
  },
  sqlcmd: {
    longValues: new Set(),
    shortValues: "SUPdioQqvlthswyY",
    writtenOptions: ["o"],
    commandOptions: [],
    operandSql: false,
    sql: [],
  },
  bcp: {
    longValues: new Set(),
    shortValues: "SUPfeomFLbAhKlr tCGV".replace(/ /g, ""),
    writtenOptions: ["e", "o"],
    commandOptions: [],
    operandSql: false,
    sql: [],
    bcp: true,
  },
  mongoexport: {
    longValues: new Set(["uri", "host", "port", "username", "password", "authenticationDatabase", "authenticationMechanism", "db", "collection", "out", "query", "fields", "fieldFile", "type", "sort", "limit", "skip", "sslCAFile", "sslPEMKeyFile", "sslCRLFile", "readPreference", "jsonFormat"]),
    shortValues: "hupdc oqf".replace(/ /g, ""),
    writtenOptions: ["out", "o"],
    commandOptions: [],
    operandSql: false,
    sql: [],
    singleDashLong: true,
    longFlags: new Set(["help", "version", "verbose", "quiet", "ssl", "sslAllowInvalidCertificates", "sslAllowInvalidHostnames", "sslFIPSMode", "jsonArray", "pretty", "noHeaderLine", "forceTableScan"]),
  },
  pgcli: LOGGED,
  mycli: LOGGED,
  litecli: LOGGED,
};

/**
 * The local files a database client writes: where it puts a result, log, export or backup (`psql -o`, `mysql
 * --result-file`, `mongoexport --out`, `sqlcmd -o`, `bcp … out`), and the files its command text names (sqlite3
 * `.output`/`.backup`/`.clone`, duckdb `COPY … TO`/`EXPORT DATABASE`, psql `\copy … to`/`\o`, mysql and clickhouse `INTO
 * OUTFILE`, cqlsh `COPY … TO`). A query that only reads, a script it only runs, and output to stdout write nothing here.
 */
function databaseWrites(words: string[]): string[] {
  const [verb, ...args] = databaseCommand(words);
  const tool = verb !== undefined && Object.hasOwn(DATABASE_TOOLS, verb) ? DATABASE_TOOLS[verb]! : undefined;
  if (!tool) return [];
  const { operands, options } = databaseScan(args, tool.longValues, tool.shortValues, tool.optionalShort, tool.singleDashLong, tool.longFlags);
  if (tool.subcommands && !tool.subcommands.includes(operands[0] ?? "")) return [];
  const out: string[] = [];
  if (tool.bcp) {
    const direction = (operands[1] ?? "").toLowerCase();
    if ((direction === "out" || direction === "queryout") && operands[2] && operands[2] !== "-") out.push(operands[2]);
    if (direction === "format") for (const file of options.get("f") ?? []) if (file && file !== "-") out.push(file);
  }
  for (const name of tool.writtenOptions) for (const file of options.get(name) ?? []) if (file && file !== "-") out.push(file);
  for (const name of tool.commandOptions) for (const text of options.get(name) ?? []) out.push(...sqlWrites(text, tool.sql));
  if (tool.operandSql) for (const text of operands.slice(1)) out.push(...sqlWrites(text, tool.sql));
  return out;
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and where a database client puts its results, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...databaseWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
