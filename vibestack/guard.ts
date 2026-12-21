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

type DatabaseMode = "file" | "etcd" | "snapshotSave" | "restic" | "borg" | "duplicity" | "dar" | "kopia" | "bup" | "xfsdump" | "xfsrestore" | "sqlite" | "duckdb" | "liquibase" | "neo4j" | "cockroach" | "influx";

interface DatabaseSpec {
  mode: DatabaseMode;
  fileShort?: string;
  fileLong?: string[];
  dirShort?: string;
  dirLong?: string[];
  shortValues?: string;
  longValues?: string[];
  defaultDir?: string;
  suppressDefaultLong?: string[];
  requireLong?: string[];
  suppressLong?: string[];
  helpShort?: boolean;
  passwordShort?: boolean;
  valueWords?: string[];
}

const databaseTable = (spec: DatabaseSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const DATABASE: Record<string, DatabaseSpec> = Object.assign(Object.create(null), {
  ...databaseTable({ mode: "file", fileShort: "f", fileLong: ["file"], shortValues: "hpUdtTnNEFjSZ", longValues: ["host", "port", "username", "dbname", "table", "exclude-table", "schema", "exclude-schema", "encoding", "format", "jobs", "superuser", "compress", "section", "exclude-table-data", "role", "lock-wait-timeout", "snapshot", "filter", "restrict-key"] }, ["pg_dump"]),
  ...databaseTable({ mode: "file", fileShort: "f", fileLong: ["file"], shortValues: "hpUl", longValues: ["host", "port", "username", "database", "encoding", "role", "lock-wait-timeout", "restrict-key", "exclude-database"] }, ["pg_dumpall"]),
  ...databaseTable({ mode: "file", fileShort: "f", fileLong: ["file"], shortValues: "hpUdjtnNPITLF", longValues: ["host", "port", "username", "dbname", "jobs", "table", "schema", "exclude-schema", "function", "index", "trigger", "use-list", "format", "role", "section", "filter"] }, ["pg_restore"]),
  ...databaseTable({ mode: "file", dirShort: "D", dirLong: ["pgdata", "waldir"], shortValues: "hpUdcFSTtXZ", longValues: ["host", "port", "username", "dbname", "checkpoint", "format", "slot", "tablespace-mapping", "target", "wal-method", "compress", "max-rate", "manifest-checksums"] }, ["pg_basebackup"]),
  ...databaseTable({ mode: "file", passwordShort: true, fileShort: "r", fileLong: ["result-file"], dirLong: ["tab"], shortValues: "hPuS", longValues: ["host", "port", "user", "socket", "where", "ignore-table", "default-character-set", "max-allowed-packet", "protocol", "connect-timeout"] }, ["mysqldump", "mariadb-dump"]),
  ...databaseTable({ mode: "file", passwordShort: true, fileLong: ["result-file"], shortValues: "hPuS", longValues: ["host", "port", "user", "socket", "exclude-databases", "include-databases", "exclude-tables", "include-tables", "default-parallelism", "default-character-set"] }, ["mysqlpump"]),
  ...databaseTable({ mode: "file", dirShort: "o", dirLong: ["out"], fileLong: ["archive"], defaultDir: "dump", suppressDefaultLong: ["archive"], shortValues: "hupdc", longValues: ["host", "port", "username", "password", "authenticationDatabase", "db", "collection", "query", "uri", "config", "readPreference", "excludeCollection", "excludeCollectionsWithPrefix"] }, ["mongodump"]),
  ...databaseTable({ mode: "file", fileLong: ["outFile"], longValues: ["type", "dbPath"], helpShort: true }, ["bsondump"]),
  ...databaseTable({ mode: "file", dirLong: ["output-directory"], defaultDir: "dump", longValues: ["server.endpoint", "server.username", "server.password", "server.database", "collection", "exclude-collection", "threads", "config", "log.level"] }, ["arangodump"]),
  ...databaseTable({ mode: "file", fileShort: "f", fileLong: ["file"], dirShort: "d", dirLong: ["directory"], shortValues: "c", longValues: ["connect", "auth", "password", "tls-cert", "tls-key", "tls-ca"], requireLong: ["dump", "export"] }, ["rethinkdb"]),
  ...databaseTable({ mode: "file", fileLong: ["rdb", "functions-rdb"], shortValues: "hpanri", longValues: ["host", "port", "user", "pass", "cluster", "interval", "repeat", "tls-cacert", "tls-cert", "tls-key", "sni"] }, ["redis-cli"]),
  ...databaseTable({ mode: "etcd", dirLong: ["data-dir"], longValues: ["endpoints", "user", "password", "cacert", "cert", "key", "dial-timeout", "command-timeout", "name", "initial-cluster", "initial-cluster-token", "initial-advertise-peer-urls", "skip-hash-check", "bump-revision", "mark-compacted", "data-dir"] }, ["etcdctl", "etcdutl"]),
  ...databaseTable({ mode: "snapshotSave", valueWords: ["-http-addr", "-token", "-ca-file", "-ca-path", "-client-cert", "-client-key", "-tls-server-name", "--http-addr", "--token"] }, ["consul"]),
  ...databaseTable({ mode: "snapshotSave", valueWords: ["-address", "-token", "-ca-cert", "-ca-path", "-client-cert", "-client-key", "-tls-skip-verify", "-namespace", "-format", "-mount", "-output-curl-string", "-output-policy", "-field", "-policy"] }, ["vault"]),
  ...databaseTable({ mode: "snapshotSave", valueWords: ["-address", "-token", "-region", "-namespace", "-ca-cert", "-ca-path", "-client-cert", "-client-key", "-tls-server-name", "-stale", "-wait", "-verbose"] }, ["nomad"]),
  ...databaseTable({ mode: "cockroach", longValues: ["concurrency", "certs-dir", "host", "port", "user", "database", "execute", "url", "out", "format", "redact", "include-range-info", "validate"] }, ["cockroach"]),
  ...databaseTable({ mode: "neo4j", longValues: ["to-path", "to", "database", "from-path", "additional-config", "expand-commands", "verbose"] }, ["neo4j-admin"]),
  ...databaseTable({ mode: "influx", valueWords: ["-host", "-database", "-retention", "-start", "-end", "-since", "-cert", "-key", "-cacert", "-rpc", "--host", "--bucket", "--org", "--token", "--org-id", "--bucket-id", "--retention-policy", "--configs-path", "--active-config"] }, ["influx", "influxd"]),
  ...databaseTable({ mode: "file", dirLong: ["target-dir"], longValues: ["stream", "user", "password", "host", "port", "socket", "datadir", "defaults-file", "incremental-basedir", "incremental-dir", "extra-lsndir", "parallel", "compress", "compress-threads", "encrypt", "encrypt-key", "history", "use-memory", "throttle", "rsync", "slave-info", "galera-info"], requireLong: ["backup", "prepare", "copy-back", "move-back", "incremental", "decrypt", "decompress"], suppressLong: ["stream"] }, ["xtrabackup", "mariabackup", "mariadb-backup"]),
  ...databaseTable({ mode: "file", dirShort: "o", dirLong: ["outputdir"], shortValues: "hPupBT", longValues: ["host", "port", "user", "password", "database", "tables-list", "socket", "threads", "chunk-filesize", "where", "defaults-file", "compress", "logfile"] }, ["mydumper"]),
  ...databaseTable({ mode: "restic", shortValues: "ro", longValues: ["repo", "repository-file", "password-file", "password-command", "cache-dir", "limit-upload", "limit-download", "compression", "option", "target", "exclude", "iexclude", "exclude-file", "files-from", "files-from-raw", "files-from-verbatim", "tag", "host", "path", "keep-last", "keep-daily", "keep-weekly", "keep-monthly", "keep-yearly", "keep-within", "group-by", "snapshot", "verify", "read-data-subset", "pack-size", "parent", "time", "with-atime"] }, ["restic"]),
  ...databaseTable({ mode: "borg", shortValues: "Ce", longValues: ["repo", "repository", "encryption", "compression", "exclude", "pattern", "files-cache", "checkpoint-interval", "chunker-params", "comment", "timestamp", "strip-components", "remote-path", "umask", "lock-wait", "keep-last", "keep-daily", "keep-weekly", "keep-monthly", "keep-yearly", "keep-within", "prefix", "glob-archives", "sort-by", "format", "progress", "stats", "list", "filter", "exclude-from", "patterns-from", "paths-from-command", "paths-from-stdin", "stdin-name", "stdin-user", "stdin-group", "stdin-mode", "atime", "ctime", "mtime", "birthtime", "numeric-owner", "same-owner", "noacls", "noxattrs", "noflags", "one-file-system", "read-special", "files-cache", "upload-buffer", "upload-ratelimit", "remote-ratelimit"] }, ["borg", "attic"]),
  ...databaseTable({ mode: "duplicity", longValues: ["encrypt-key", "sign-key", "archive-dir", "log-file", "tempdir", "exclude", "include", "exclude-filelist", "include-filelist", "file-to-restore", "time", "volsize", "num-retries", "gpg-options", "ssh-options", "s3-endpoint-url", "s3-region-name", "azure-container-name", "b2-account-id", "b2-application-key", "cf-backend", "ftp-password", "imap-full-address", "rsync-options", "scp-command", "sftp-command", "ssl-cacert-file", "ssl-no-check-certificate", "timeout", "name", "verbosity", "concurrency", "max-blocksize", "min-blocksize", "file-prefix", "file-prefix-archive", "file-prefix-manifest", "file-prefix-signature"] }, ["duplicity"]),
  ...databaseTable({ mode: "dar", shortValues: "cxltdCARsmKJBXIPg" }, ["dar"]),
  ...databaseTable({ mode: "kopia", longValues: ["config-file", "log-dir", "path", "bucket", "endpoint", "region", "prefix", "storage-class", "override-username", "override-hostname", "description", "password", "connect", "policy", "parallel", "shallow", "snapshot-time", "mode"] }, ["kopia"]),
  ...databaseTable({ mode: "bup", shortValues: "dnC", longValues: ["dir", "name", "file", "strip", "exclude", "exclude-rx", "bwlimit", "commit-hash", "max-pack-objects", "max-pack-size"] }, ["bup"]),
  ...databaseTable({ mode: "xfsdump", fileShort: "f", shortValues: "LMls", longValues: ["file", "label", "media-label", "level", "subdir", "inventory", "minrmt", "maxrmt"] }, ["xfsdump"]),
  ...databaseTable({ mode: "xfsrestore", shortValues: "fLMs", longValues: ["file", "label", "media-label", "subdir"] }, ["xfsrestore"]),
  ...databaseTable({ mode: "sqlite", shortValues: "", longValues: ["cmd", "init", "separator", "nullvalue", "vfs"] }, ["sqlite3"]),
  ...databaseTable({ mode: "file", fileShort: "oL", fileLong: ["output", "log-file"], shortValues: "hpUdcfFPTRv", longValues: ["host", "port", "username", "dbname", "command", "file", "variable", "field-separator", "record-separator", "pset", "table-attr", "set", "single-transaction", "echo", "quiet", "tuples-only", "no-align", "html", "expanded", "list", "csv", "json"] }, ["psql"]),
  ...databaseTable({ mode: "file", passwordShort: true, fileLong: ["tee"], shortValues: "hPuSDe", longValues: ["host", "port", "user", "socket", "database", "execute", "default-character-set", "protocol", "connect-timeout", "init-command", "prompt", "delimiter", "character-sets-dir", "default-auth", "plugin-dir", "ssl-ca", "ssl-cert", "ssl-key", "ssl-mode", "tls-version"] }, ["mysql", "mariadb"]),
  ...databaseTable({ mode: "duckdb", longValues: ["cmd", "init", "separator", "nullvalue", "format", "batch", "list", "csv", "json", "box", "column", "line", "markdown", "table", "tabs", "ascii", "duckbox", "readonly", "no-stdin", "unsigned", "ui"] }, ["duckdb"]),
  ...databaseTable({ mode: "liquibase", longValues: ["changelog-file", "output-file", "url", "username", "password", "driver", "classpath", "contexts", "labels", "default-schema-name", "liquibase-schema-name", "change-exec-listener-class", "change-exec-listener-properties-file", "database-class", "property-provider-class", "search-path", "snapshot-format", "diff-types", "exclude-objects", "include-objects", "schemas", "reference-url", "reference-username", "reference-password", "reference-driver", "reference-default-schema-name", "reference-schemas"] }, ["liquibase"]),
});

interface DatabaseScan {
  operands: string[];
  flags: Set<string>;
  long: Set<string>;
  opts: Map<string, string[]>;
}

function databaseScan(args: string[], shortValues: string, longValues: Set<string>, passwordShort = false): DatabaseScan {
  const scan: DatabaseScan = { operands: [], flags: new Set(), long: new Set(), opts: new Map() };
  const put = (key: string, value: string) => scan.opts.set(key, [...(scan.opts.get(key) ?? []), value]);
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest || word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (longValues.has(name) && args[i + 1] !== undefined) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const cluster = word.slice(1);
    if (passwordShort && cluster.length > 1 && cluster[0] === "p") { scan.flags.add("p"); continue; }
    for (let j = 0; j < cluster.length; j++) {
      const letter = cluster[j]!;
      if (shortValues.includes(letter)) {
        const attached = cluster.slice(j + 1).replace(/^=/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const databaseLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/[$`*?[\]]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);
const databaseLast = (scan: DatabaseScan, ...keys: string[]) => {
  for (const key of keys) {
    const values = scan.opts.get(key);
    if (values?.length) return values[values.length - 1];
  }
  return undefined;
};
const databaseLocal = (target: string | undefined) => {
  if (!target) return undefined;
  if (/^file:\/\//i.test(target)) return target.replace(/^file:\/\//i, "") || undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) || /^[^/\s]+@[^:\s]+:/.test(target)) return undefined;
  return target;
};

function databaseWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? databaseWrites(args.slice(at + 1)) : [];
  }
  if ((verb === "busybox" || verb === "toybox") && args[0]) return databaseWrites(args);
  const spec = verb && Object.hasOwn(DATABASE, verb) ? DATABASE[verb]! : undefined;
  if (!spec) return [];
  const finish = (targets: (string | undefined)[]) => [...new Set(targets.filter(databaseLiteral))];
  const shortValues = (spec.shortValues ?? "") + (spec.fileShort ?? "") + (spec.dirShort ?? "");
  const longValues = new Set([...(spec.longValues ?? []), ...(spec.fileLong ?? []), ...(spec.dirLong ?? [])]);
  const scan = databaseScan(args, shortValues, longValues, spec.passwordShort);
  if (scan.long.has("help") || scan.long.has("version") || (spec.helpShort && scan.flags.has("h")) || scan.operands[0] === "help" || scan.operands[0] === "version") return [];
  switch (spec.mode) {
    case "file": {
      if (spec.requireLong && !spec.requireLong.some((name) => scan.long.has(name) || scan.opts.has(name) || scan.operands.includes(name))) return [];
      if (spec.suppressLong?.some((name) => scan.long.has(name) || scan.opts.has(name))) return [];
      if (verb === "xfsdump" && scan.flags.has("I")) return [];
      const targets = [
        ...(spec.fileShort ? [...spec.fileShort].map((letter) => databaseLast(scan, letter)) : []),
        ...(spec.fileLong ?? []).map((name) => databaseLast(scan, name)),
        ...(spec.dirShort ? [...spec.dirShort].map((letter) => databaseLast(scan, letter)) : []),
        ...(spec.dirLong ?? []).map((name) => databaseLast(scan, name)),
      ];
      const found = finish(targets);
      if (found.length || targets.some((target) => target !== undefined)) return found;
      if (spec.defaultDir && !spec.suppressDefaultLong?.some((name) => scan.long.has(name))) return [spec.defaultDir];
      return [];
    }
    case "etcd": {
      if (scan.operands[0] === "snapshot" && scan.operands[1] === "save") return finish([scan.operands[2]]);
      if (scan.operands[0] === "snapshot" && scan.operands[1] === "restore") return finish([databaseLast(scan, "data-dir")]);
      if (scan.operands[0] === "defrag") return finish([databaseLast(scan, "data-dir")]);
      return [];
    }
    case "snapshotSave": {
      const operands: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        const name = word.split("=")[0]!;
        if (word.startsWith("-")) {
          if (!word.includes("=") && spec.valueWords?.includes(name)) i++;
          continue;
        }
        operands.push(word);
      }
      const at = operands.indexOf("snapshot");
      if (at !== -1 && operands[at + 1] === "save") return finish([operands[at + 2]]);
      return [];
    }
    case "restic": {
      const sub = scan.operands[0];
      if (!sub) return [];
      const repo = databaseLocal(databaseLast(scan, "r", "repo"));
      if (sub === "restore") return finish([databaseLast(scan, "target")]);
      if (["backup", "init", "prune", "forget", "migrate", "rebuild-index"].includes(sub)) return finish([repo]);
      return [];
    }
    case "borg": {
      const sub = scan.operands[0];
      if (!sub) return [];
      const repoOf = (value: string | undefined) => databaseLocal(value?.split("::")[0]);
      const repo = repoOf(databaseLast(scan, "repo", "repository")) ?? repoOf(scan.operands[1]);
      if (sub === "extract") {
        const members = scan.operands.slice(2);
        return finish(members.length && members.every(databaseLiteral) ? members : ["."]);
      }
      if (sub === "export-tar") return finish([scan.operands[2]]);
      if (["create", "init", "prune", "compact", "delete", "rename"].includes(sub)) return finish([repo]);
      return [];
    }
    case "duplicity": {
      const known = ["backup", "restore", "verify", "collection-status", "cleanup", "remove-older-than", "remove-all-but-n-full", "remove-all-inc-of-but-n-full", "full", "incr", "list-current-files"];
      const sub = known.includes(scan.operands[0] ?? "") ? scan.operands[0] : undefined;
      const rest = sub ? scan.operands.slice(1) : scan.operands;
      if (sub === "verify" || sub === "collection-status" || sub === "list-current-files") return [];
      if (rest.length < 2 && !sub?.startsWith("remove") && sub !== "cleanup") return [];
      const target = rest[rest.length - 1];
      return finish([sub === "restore" ? target : databaseLocal(target)]);
    }
    case "dar": {
      if (scan.opts.has("l") || scan.opts.has("t") || scan.opts.has("d")) return [];
      const created = databaseLast(scan, "c", "C");
      if (created) return finish([created === "-" ? undefined : `${created}.1.dar`]);
      if (scan.opts.has("x")) {
        const dest = databaseLast(scan, "R") ?? ".";
        const members = scan.opts.get("g") ?? [];
        return finish(members.length ? members.map((member) => path.join(dest, member)) : [dest]);
      }
      return [];
    }
    case "kopia": {
      if (scan.operands[0] === "snapshot" && scan.operands[1] === "restore") return finish([scan.operands[3]]);
      if (scan.operands[0] === "repository" && scan.operands[1] === "create" && scan.operands[2] === "filesystem") return finish([databaseLast(scan, "path")]);
      return [];
    }
    case "bup": {
      const sub = scan.operands[0];
      if (sub === "init" || sub === "save") return finish([databaseLast(scan, "d", "dir")]);
      if (sub === "restore") return finish([databaseLast(scan, "C") ?? "."]);
      return [];
    }
    case "xfsdump": {
      if (scan.flags.has("I")) return [];
      return finish([databaseLast(scan, "f", "file")]);
    }
    case "xfsrestore": {
      if (scan.flags.has("t")) return [];
      return finish([scan.operands[scan.operands.length - 1]]);
    }
    case "sqlite":
    case "duckdb": {
      const targets: (string | undefined)[] = [];
      let database: string | undefined;
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        if ((spec.mode === "duckdb" && word === "-c") || /^-(?:cmd|init|separator|nullvalue|vfs)$/.test(word) || /^--(?:cmd|init|separator|nullvalue|format)$/.test(word)) {
          const value = args[++i] ?? "";
          if (word === "-c" || /(?:cmd)$/.test(word)) targets.push(...databaseDotWrites(value, spec.mode, database));
          continue;
        }
        if (word.startsWith("-")) continue;
        if (word.trimStart().startsWith(".")) { targets.push(...databaseDotWrites(word, spec.mode, database)); continue; }
        if (database === undefined) database = word;
      }
      return finish(targets);
    }
    case "liquibase": {
      const sub = scan.operands.find((word) => ["generate-changelog", "generateChangeLog", "snapshot", "diff-changelog", "diffChangeLog"].includes(word));
      if (!sub) return [];
      return finish([databaseLast(scan, "changelog-file", "output-file")]);
    }
    case "neo4j": {
      if (!scan.operands.includes("dump")) return [];
      return finish([databaseLast(scan, "to-path", "to")]);
    }
    case "cockroach": {
      if (scan.operands[0] === "debug" && scan.operands[1] === "zip") return finish([scan.operands[2]]);
      if (scan.operands[0] === "gen" && scan.operands[1] === "haproxy") return finish([databaseLast(scan, "out")]);
      return [];
    }
    case "influx": {
      const operands: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        const name = word.split("=")[0]!;
        if (word.startsWith("-")) {
          if (!word.includes("=") && spec.valueWords?.includes(name)) i++;
          continue;
        }
        operands.push(word);
      }
      if (operands[0] === "backup") return finish([operands[operands.length - 1] === "backup" ? undefined : operands[operands.length - 1]]);
      return [];
    }
    default:
      return [];
  }
}

function databaseDotWrites(word: string, mode: DatabaseMode, database: string | undefined): (string | undefined)[] {
  const parts = word.trim().split(/\s+/).map((part) => part.replace(/^['"]|['"];?$/g, ""));
  const command = parts[0]?.toLowerCase();
  if (command === ".output" || command === ".once") return parts[1] ? [parts[1]] : [];
  if (mode !== "sqlite") return [];
  if (command === ".backup") return [parts[parts.length - 1] === ".backup" ? undefined : parts[parts.length - 1]];
  if (command === ".save" || command === ".clone") return [parts[1]];
  if (command === ".import" || command === ".restore") return [database === ":memory:" ? undefined : database];
  return [];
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
