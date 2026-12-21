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

interface DatabaseSub {
  files?: string[];
  outLong?: string[];
  outShort?: string;
  multiOut?: string[];
  overrideWith?: string[];
  operandDir?: number;
  colonShort?: string;
  unlessLong?: string[];
  operandParent?: number;
  operandFallback?: number[];
  stripFileUrl?: boolean;
}

interface DatabaseSpec {
  subs: Record<string, DatabaseSub>;
  valueShorts?: string;
  multiValues?: string[];
  knownFlags?: string[];
}

const databaseTable = (spec: DatabaseSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const DATABASE: Record<string, DatabaseSpec> = Object.assign(Object.create(null), {
  "prisma": {"subs":{"init":{"files":["prisma/schema.prisma"]},"format":{"files":["prisma/schema.prisma"],"outLong":["schema"],"overrideWith":["schema"]}}},
  "prisma db": {"subs":{"pull":{"files":["prisma/schema.prisma"],"outLong":["schema"],"overrideWith":["schema"]}}},
  "prisma migrate": {"subs":{"dev":{"files":["prisma/migrations"],"unlessLong":["schema"]},"reset":{"files":["prisma/migrations"],"unlessLong":["schema"]}}},
  "drizzle-kit": {"subs":{"generate":{"outLong":["out"]},"pull":{"outLong":["out"]},"introspect":{"outLong":["out"]}}},
  ...databaseTable({"subs":{"migration:create":{"operandParent":0},"migration:generate":{"operandParent":0},"entity:create":{"operandParent":0},"subscriber:create":{"operandParent":0},"init":{"outLong":["name"]}},"valueShorts":"d"}, ["typeorm", "typeorm-ts-node-commonjs", "typeorm-ts-node-esm"]),
  ...databaseTable({"subs":{"init":{"files":["config/config.json","models/index.js","migrations","seeders"]},"init:config":{"files":["config/config.json"]},"init:models":{"files":["models/index.js"]},"init:migrations":{"files":["migrations"]},"init:seeders":{"files":["seeders"]},"migration:generate":{"files":["migrations"],"outLong":["migrations-path"],"overrideWith":["migrations-path"]},"migration:create":{"files":["migrations"],"outLong":["migrations-path"],"overrideWith":["migrations-path"]},"seed:generate":{"files":["seeders"],"outLong":["seeders-path"],"overrideWith":["seeders-path"]},"seed:create":{"files":["seeders"],"outLong":["seeders-path"],"overrideWith":["seeders-path"]},"model:generate":{"files":["models","migrations"]},"model:create":{"files":["models","migrations"]}}}, ["sequelize", "sequelize-cli"]),
  "alembic": {"subs":{"init":{"operandDir":0}}},
  ...databaseTable({"subs":{"startapp":{"operandFallback":[1,0]},"startproject":{"operandFallback":[1,0]},"dumpdata":{"outLong":["output"],"outShort":"o"},"inspectdb":{"outLong":["output"],"outShort":"o"}}}, ["manage.py", "django-admin"]),
  "rails generate migration": {"subs":{"":{"files":["db/migrate"]}}},
  "rails generate model": {"subs":{"":{"files":["app/models","db/migrate"]}}},
  "rails generate controller": {"subs":{"":{"files":["app/controllers"]}}},
  "rails generate mailer": {"subs":{"":{"files":["app/mailers"]}}},
  "rails generate job": {"subs":{"":{"files":["app/jobs"]}}},
  "rails generate channel": {"subs":{"":{"files":["app/channels"]}}},
  "rails generate helper": {"subs":{"":{"files":["app/helpers"]}}},
  "rails generate resource": {"subs":{"":{"files":["app/models","db/migrate","app/controllers"]}}},
  "rails g migration": {"subs":{"":{"files":["db/migrate"]}}},
  "rails g model": {"subs":{"":{"files":["app/models","db/migrate"]}}},
  "rails g controller": {"subs":{"":{"files":["app/controllers"]}}},
  "rails g mailer": {"subs":{"":{"files":["app/mailers"]}}},
  "rails g job": {"subs":{"":{"files":["app/jobs"]}}},
  "rails g channel": {"subs":{"":{"files":["app/channels"]}}},
  "rails g helper": {"subs":{"":{"files":["app/helpers"]}}},
  "rails g resource": {"subs":{"":{"files":["app/models","db/migrate","app/controllers"]}}},
  "rails": {"subs":{"new":{"operandDir":0},"db:schema:dump":{"files":["db/schema.rb"]},"db:structure:dump":{"files":["db/structure.sql"]},"db:schema:cache:dump":{"files":["db/schema_cache.yml"]}}},
  "rake": {"subs":{"db:schema:dump":{"files":["db/schema.rb"]},"db:structure:dump":{"files":["db/structure.sql"]},"db:schema:cache:dump":{"files":["db/schema_cache.yml"]}}},
  "artisan": {"subs":{"make:migration":{"files":["database/migrations"]},"make:model":{"files":["app/Models"]},"make:seeder":{"files":["database/seeders"]},"make:factory":{"files":["database/factories"]},"schema:dump":{"files":["database/schema"],"outLong":["path"],"overrideWith":["path"]}}},
  "console": {"subs":{"make:migration":{"files":["migrations"]},"make:entity":{"files":["src/Entity"]},"doctrine:migrations:generate":{"files":["migrations"]}}},
  "phinx": {"subs":{"init":{"files":["phinx.php"]}}},
  "diesel": {"subs":{"setup":{"files":["diesel.toml","migrations"]}}},
  "diesel migration generate": {"subs":{"":{"files":["migrations"],"unlessLong":["migration-dir"]}}},
  "sqlx": {"subs":{"prepare":{"files":[".sqlx"]}}},
  "sqlx migrate": {"subs":{"build-script":{"files":["build.rs"]}}},
  "sqlx migrate add": {"subs":{"":{"files":["migrations"],"outLong":["source"],"overrideWith":["source"]}}},
  "sea-orm-cli migrate": {"subs":{"init":{"files":["migration"]}}},
  "sea-orm-cli generate entity": {"subs":{"":{"outLong":["output-dir"],"outShort":"o"}},"valueShorts":"us"},
  "goose": {"subs":{"create":{"outLong":["dir"],"multiOut":["dir"]},"fix":{"outLong":["dir"],"multiOut":["dir"]}},"multiValues":["table","env"]},
  "migrate": {"subs":{"create":{"outLong":["dir"],"multiOut":["dir"]}},"multiValues":["ext","format"],"knownFlags":["-seq"]},
  "dbmate": {"subs":{"new":{"files":["db/migrations"],"outLong":["migrations-dir"],"outShort":"d","overrideWith":["migrations-dir","d"]},"dump":{"files":["db/schema.sql"],"outLong":["schema-file"],"overrideWith":["schema-file"]}}},
  "tern": {"subs":{"init":{"operandDir":0}}},
  "sqitch": {"subs":{"init":{"files":["sqitch.plan","deploy","revert","verify"],"outLong":["top-dir"],"overrideWith":["top-dir"]},"add":{"files":["sqitch.plan","deploy","revert","verify"],"outLong":["top-dir"],"overrideWith":["top-dir"]}}},
  "atlas migrate": {"subs":{"diff":{"outLong":["dir"],"stripFileUrl":true},"new":{"outLong":["dir"],"stripFileUrl":true},"hash":{"outLong":["dir"],"stripFileUrl":true},"checkpoint":{"outLong":["dir"],"stripFileUrl":true}}},
  "liquibase": {"subs":{"generate-changelog":{"outLong":["changelog-file","changeLogFile","output-file","outputFile"]},"diff-changelog":{"outLong":["changelog-file","changeLogFile","output-file","outputFile"]},"snapshot":{"outLong":["changelog-file","changeLogFile","output-file","outputFile"]},"update-sql":{"outLong":["changelog-file","changeLogFile","output-file","outputFile"]},"rollback-sql":{"outLong":["changelog-file","changeLogFile","output-file","outputFile"]},"future-rollback-sql":{"outLong":["changelog-file","changeLogFile","output-file","outputFile"]}}},
  "hasura": {"subs":{"init":{"files":["config.yaml"],"operandDir":0}}},
  "hasura migrate": {"subs":{"create":{"files":["migrations"],"outLong":["migrations-dir"],"overrideWith":["migrations-dir"]}}},
  "hasura metadata": {"subs":{"export":{"files":["metadata"],"outLong":["metadata-dir"],"overrideWith":["metadata-dir"]}}},
  "hasura seed": {"subs":{"create":{"files":["seeds"]}}},
  "supabase": {"subs":{"init":{"files":["supabase/config.toml"]}}},
  "supabase migration": {"subs":{"new":{"files":["supabase/migrations"]}}},
  "supabase db": {"subs":{"dump":{"outLong":["file"],"outShort":"f"},"pull":{"files":["supabase/migrations"]}}},
  "supabase functions": {"subs":{"new":{"files":["supabase/functions"]}}},
  "graphile-migrate": {"subs":{"init":{"files":[".gmrc","migrations"]},"commit":{"files":["migrations/committed"]}}},
  ...databaseTable({"subs":{"":{"outLong":["file"],"outShort":"f"}},"valueShorts":"dhpUtFnNTjZE"}, ["pg_dump", "ysql_dump"]),
  "pg_dumpall": {"subs":{"":{"outLong":["file"],"outShort":"f"}},"valueShorts":"hpUl"},
  "pg_basebackup": {"subs":{"":{"outLong":["pgdata"],"outShort":"D"}},"valueShorts":"hpUFXcTl"},
  "pg_restore": {"subs":{"":{"outLong":["file"],"outShort":"f"}},"valueShorts":"dhpUjnNTL"},
  "psql": {"subs":{"":{"outLong":["output","log-file"],"outShort":"oL"}},"valueShorts":"dhpUvfc"},
  "usql": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"fc"},
  "mysql": {"subs":{"":{"outLong":["tee"]}},"valueShorts":"hPuDe"},
  ...databaseTable({"subs":{"":{"outLong":["result-file"],"outShort":"r"}},"valueShorts":"hPu"}, ["mysqldump", "mariadb-dump"]),
  "mysqlpump": {"subs":{"":{"outLong":["result-file"]}},"valueShorts":"hPu"},
  "mongodump": {"subs":{"":{"files":["dump"],"outLong":["out","archive"],"overrideWith":["out","archive"]}}},
  "mongoexport": {"subs":{"":{"outLong":["out"],"outShort":"o"}},"valueShorts":"dchupqf"},
  "redis-cli": {"subs":{"":{"outLong":["rdb"]}},"valueShorts":"hpanri"},
  "etcdctl": {"subs":{"backup":{"outLong":["backup-dir"]}}},
  "etcdctl snapshot": {"subs":{"save":{"operandDir":0}}},
  "etcdutl snapshot": {"subs":{"save":{"operandDir":0}}},
  "consul snapshot": {"subs":{"save":{"operandDir":0}}},
  "neo4j-admin": {"subs":{"dump":{"outLong":["to"]}}},
  "neo4j-admin database": {"subs":{"dump":{"outLong":["to-path"]}}},
  "influx": {"subs":{"backup":{"operandDir":0}}},
  "influxd": {"subs":{"backup":{"operandDir":0}},"multiValues":["host","port"]},
  "arangodump": {"subs":{"":{"outLong":["output-directory"]}}},
  "schemaspy": {"subs":{"":{"outShort":"o"}},"multiValues":["t","db","host","port","u","p","s","dp","cat","sch"]},
  "eralchemy": {"subs":{"":{"outShort":"o"}},"valueShorts":"i"},
  "sqlacodegen": {"subs":{"":{"outLong":["outfile"]}}},
  "skeema": {"subs":{"init":{"operandDir":0},"pull":{"files":["."],"operandDir":0},"format":{"files":["."],"operandDir":0}},"valueShorts":"hPupd"},
  "ora2pg": {"subs":{"":{"outShort":"o"}},"valueShorts":"tcb"},
  "meltano": {"subs":{"init":{"operandDir":0}}},
  "dbt": {"subs":{"init":{"operandDir":0},"compile":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]},"run":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]},"build":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]},"test":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]},"seed":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]},"snapshot":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]},"parse":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]}},"valueShorts":"ms"},
  "dbt docs": {"subs":{"generate":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]}}},
  "dbt source": {"subs":{"freshness":{"files":["target"],"outLong":["target-path"],"overrideWith":["target-path"]}}},
  "superset": {"subs":{"export-dashboards":{"outShort":"f"},"export-datasources":{"outShort":"f"},"export-charts":{"outShort":"f"}}},
  "airflow connections": {"subs":{"export":{"operandDir":0}}},
  "airflow variables": {"subs":{"export":{"operandDir":0}}},
  "airflow pools": {"subs":{"export":{"operandDir":0}}},
  "prefect": {"subs":{"init":{"files":["prefect.yaml"]},"deploy":{"files":["prefect.yaml"]}}},
  ...databaseTable({"subs":{"":{"outLong":["logfile"]}},"valueShorts":"hPud"}, ["pgcli", "mycli", "litecli"]),
  "impala-shell": {"subs":{"":{"outShort":"o"}},"valueShorts":"qidhpu"},
});

const DATABASE_VALUE_LONGS = new Set(["account", "add-drop-database", "add-drop-table", "add-drop-trigger", "analyze", "application-name", "archive", "attributes", "backup-dir", "binary-upgrade", "bucket", "cascade", "catalog", "changeLogFile", "changelog-file", "classpath", "clean", "client", "collection", "collection-name", "column-inserts", "complete-insert", "compress", "compute", "concurrently", "config", "connection", "connection-string", "create", "cwd", "d", "data-only", "database", "database-name", "datasource-provider", "db", "defaults-file", "dev-url", "dialect", "dir", "do-nothing", "dotenv", "driver", "enable-row-security", "encoding", "endpoint", "endpoints", "env", "env-file", "events", "exclude", "exclude-schema", "exclude-table-data", "exclude-tables", "extended-insert", "extension", "fetch-first", "fields", "file", "flush-logs", "for-update", "force", "force-quote", "format", "format-version", "from", "function-name", "generator", "grant-option", "grantee", "group-by", "having", "hex-blob", "host", "idle-in-transaction-session-timeout", "if-exists", "if-not-exists", "ignore-errors", "ignore-table", "include-schema", "include-tables", "index-name", "inserts", "jobs", "join", "kind", "language", "limit", "limit-offset", "lock-tables", "lock-timeout", "log-file", "logfile", "master-data", "metadata-dir", "migration-dir", "migrations-dir", "migrations-path", "migrations-table-name", "mode", "models-path", "module", "name", "namespace", "no-create-db", "no-create-info", "no-data", "no-owner", "no-privileges", "nowait", "on", "on-conflict", "only-tables", "order-by", "org", "out", "outfile", "output", "output-dir", "output-directory", "output-file", "outputFile", "owner", "package", "password", "path", "pgdata", "plan-file", "pool", "port", "privilege", "profile", "profiles-dir", "project", "project-dir", "provider", "query", "quick", "quiet", "quote-all-identifiers", "rdb", "reference-url", "region", "replace", "restrict", "result-file", "role", "routines", "rows-per-insert", "schema", "schema-file", "schema-name", "schema-only", "schemas", "search-path", "section", "seeders-path", "seeders-table-name", "select", "sequence-name", "server.database", "server.endpoint", "server.password", "server.username", "share", "single-transaction", "skip", "skip-add-drop-table", "skip-add-locks", "skip-comments", "skip-disable-keys", "skip-dump-date", "skip-extended-insert", "skip-lock-tables", "skip-locked", "skip-opt", "skip-set-charset", "skip-triggers", "snapshot-format", "sort", "source", "source-data", "sslmode", "state", "statement-timeout", "stub", "table", "table-name", "tablespace", "target", "target-path", "tee", "template", "to", "to-path", "token", "top-dir", "trigger-name", "triggers", "type", "tz-utc", "uri", "url", "user", "username", "using", "vars", "verbose", "version", "view-name", "warehouse", "where", "workdir"]);
const DATABASE_SUPPRESS = new Set(["help", "version", "dry-run", "dryrun", "print", "check", "list", "show", "validate-only", "readonly", "read-only", "no-write", "stdout"]);

interface DatabaseScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function databaseScan(args: string[], valueShorts: string, multiOut: string[] = [], multiValues: string[] = [], knownFlags: string[] = []): DatabaseScan {
  const scan: DatabaseScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
  const put = (name: string, value: string) => {
    const list = scan.opts.get(name) ?? [];
    list.push(value);
    scan.opts.set(name, list);
  };
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (DATABASE_VALUE_LONGS.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    if (knownFlags.includes(word)) continue;
    const body = word.slice(1);
    const multi = [...multiOut, ...multiValues].find((name) => body === name || body.startsWith(name + "=") || body.startsWith(name + ":"));
    if (multi) {
      const attached = body.slice(multi.length).replace(/^[:=]/, "");
      if (attached) put(multi, attached);
      else if (args[i + 1] !== undefined) put(multi, args[++i]!);
      continue;
    }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (valueShorts.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^[:=]/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        else scan.flags.add(letter);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const databaseLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/^(?:NONE|none|null|stdout|stderr|:memory:|\/dev\/null|\/dev\/stdout|\/dev\/stderr)$/.test(target) && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function databaseFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(databaseLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}




function databaseWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? databaseWrites(args.slice(at + 1)) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(DATABASE, args[at]!) ? databaseWrites(args.slice(at)) : [];
  }
  if (/^(?:uv|poetry|pipenv|hatch|pipx)$/.test(verb) && args[0] === "run") {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(DATABASE, word) || (args[i + 1] !== undefined && Object.hasOwn(DATABASE, word + " " + args[i + 1]))));
    return at === -1 ? [] : databaseWrites(args.slice(at));
  }
  if (verb === "bundle" && args[0] === "exec") {
    return args[1] && Object.hasOwn(DATABASE, args[1]) ? databaseWrites(args.slice(1)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { django: "django-admin", alembic: "alembic" };
    const module = modules[args[1]!];
    return module ? databaseWrites([module, ...args.slice(2)]) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(DATABASE, word) || (args[i + 1] !== undefined && Object.hasOwn(DATABASE, word + " " + args[i + 1]))));
    return at === -1 ? [] : databaseWrites(args.slice(at));
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] && /(?:^|\/)manage\.py$/.test(args[0])) {
    return databaseWrites(["manage.py", ...args.slice(1)]);
  }
  if (verb === "php" && args[0] && /(?:^|\/)(?:artisan|console|phinx)$/.test(args[0])) {
    return databaseWrites([args[0].split("/").at(-1)!, ...args.slice(1)]);
  }
  const verbSpec = Object.hasOwn(DATABASE, verb) ? DATABASE[verb]! : undefined;
  const shortsOf = (spec: DatabaseSpec | undefined) => (spec?.valueShorts ?? "") +
    Object.values(spec?.subs ?? {}).map((sub) => (sub.outShort ?? "") + (sub.colonShort ?? "")).join("");
  const multiOf = (spec: DatabaseSpec | undefined) => Object.values(spec?.subs ?? {}).flatMap((sub) => sub.multiOut ?? []);
  const first = databaseScan(args, shortsOf(verbSpec), multiOf(verbSpec), verbSpec?.multiValues ?? [], verbSpec?.knownFlags ?? []);
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  const threeWord = first.operands[1] ? verb + " " + first.operands[0] + " " + first.operands[1] : "";
  if (threeWord && Object.hasOwn(DATABASE, threeWord)) { key = threeWord; subAt = 2; }
  else if (twoWord && Object.hasOwn(DATABASE, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(DATABASE, key) ? DATABASE[key]! : undefined;
  if (!spec) return [];
  const named = first.operands[subAt];
  const subName = named !== undefined && Object.hasOwn(spec.subs, named) ? named : Object.hasOwn(spec.subs, "") ? "" : undefined;
  if (subName === undefined) return [];
  const sub = spec.subs[subName]!;
  const scan = databaseScan(args, shortsOf(spec), multiOf(spec), spec.multiValues ?? [], spec.knownFlags ?? []);
  const operands = scan.operands.slice(subAt + (subName === "" ? 0 : 1));
  if ([...scan.long].some((name) => DATABASE_SUPPRESS.has(name))) return [];
  const values = (name: string) => scan.opts.get(name) ?? [];
  if ((sub.unlessLong ?? []).some((name) => scan.long.has(name) || values(name).length)) return [];
  const explicit: string[] = [];
  const explicitNames = new Set<string>();
  const addExplicit = (name: string, targets: (string | undefined)[]) => {
    explicitNames.add(name);
    explicit.push(...targets.filter((target): target is string => target !== undefined));
  };
  for (const name of sub.outLong ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.outShort ?? "") if (values(letter).length) addExplicit(letter, values(letter));
  for (const name of sub.multiOut ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.colonShort ?? "") {
    for (const value of values(letter)) {
      const colon = value.indexOf(":");
      if (colon !== -1) addExplicit(letter, [value.slice(colon + 1)]);
    }
  }
  const overridden = (sub.overrideWith ?? []).some((name) => explicitNames.has(name));
  const joined = words.join(" ");
  explicit.sort((a, b) => (joined.indexOf(a) === -1 ? joined.length : joined.indexOf(a)) - (joined.indexOf(b) === -1 ? joined.length : joined.indexOf(b)));
  const targets: string[] = explicit.map((target) => sub.stripFileUrl ? target.replace(/^file:\/\//, "") : target);
  if (sub.files && !overridden) targets.push(...sub.files);
  if (sub.operandFallback) {
    const operand = sub.operandFallback.map((at) => operands[at]).find((value) => value !== undefined);
    if (!databaseLiteral(operand)) return [];
    targets.push(operand);
  }
  if (sub.operandParent !== undefined) {
    const operand = operands[sub.operandParent];
    if (!databaseLiteral(operand)) return [];
    const slash = operand.replace(/\/+$/, "").lastIndexOf("/");
    targets.push(slash === -1 ? "." : operand.slice(0, slash) || "/");
  }
  if (sub.operandDir !== undefined) {
    const operand = operands[sub.operandDir];
    if (operand === undefined && sub.files) {
      return databaseFinish(targets);
    }
    if (!databaseLiteral(operand)) return [];
    const at = targets.indexOf(sub.files?.[0] ?? "");
    if (at !== -1 && sub.files?.length === 1) targets.splice(at, 1);
    targets.push(operand);
  }
  return databaseFinish(targets);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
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
