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

/** One transfer command's arguments read as the tool reads them: operands, and each option's value (or true for a flag). */
interface TransferScan { operands: string[]; options: Map<string, string | true> }

/**
 * Scan a transfer tool's arguments past its settings' values, so `aws s3 cp --exclude gen s3://bucket/foo.txt gen/foo.txt`
 * writes only what it names: `--exclude=gen`, `--exclude gen`, `-Lgen` and `-rLgen` all name the same setting, and `--`
 * ends the options.
 */
function transferScan(args: string[], longValues: Set<string>, shortValues: string): TransferScan {
  const operands: string[] = [], options = new Map<string, string | true>();
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) options.set(name, word.slice(eq + 1));
      else if (longValues.has(name) && args[at + 1] !== undefined) options.set(name, args[++at]!);
      else options.set(name, true);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if (!shortValues.includes(letter)) { options.set(letter, true); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) options.set(letter, attached);
      else if (args[at + 1] !== undefined) options.set(letter, args[++at]!);
      else options.set(letter, true);
      break;
    }
  }
  return { operands, options };
}

/** A segment's command with a delegating runner taken off its front: `pnpm exec rclone …`, `uv run aws …`, `busybox rclone …`. */
function transferCommand(words: string[]): string[] {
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
  return words.slice(at);
}

/** Where a transfer's destination lands: the destination itself, or each source by its basename when it names a directory. */
function transferDests(sources: string[], dest: string): string[] {
  if (!dest.endsWith("/") && sources.length < 2) return [dest];
  const names = sources.map((source) => (source.replace(/\/+$/, "").split("/").at(-1) ?? "").split(":").at(-1) ?? "").filter((name) => name && name !== "." && name !== "..");
  return names.length ? names.map((name) => `${dest.replace(/\/+$/, "")}/${name}`) : [dest];
}

/**
 * One object-storage transfer tool: the subcommand words that move files, the options that take a value, the dry-run
 * spellings, how a remote destination reads, and the option files it also writes (`--log-file`, `--backup-dir`, `-L`).
 */
interface TransferTool {
  moves: string[][];
  longValues: Set<string>;
  shortValues: string;
  dry: (options: Map<string, string | true>) => boolean;
  remote: (dest: string) => boolean;
  writtenOptions: string[];
  /** Operands a move needs before its destination; `s3cmd get` alone names its file by the source's basename. */
  minOperands: number;
  /** Sources before the destination, when the destination is not simply the last of them (`b2 download-file-by-name`). */
  sources?: (operands: string[], move: string[]) => string[];
}

const dryFlag = (options: Map<string, string | true>) => {
  const value = options.get("dry-run") ?? options.get("dryrun");
  return value === true || value === "true";
};
const schemeRemote = (dest: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(dest);

const TRANSFER_TOOLS: Record<string, TransferTool> = {
  rclone: {
    moves: [["copy"], ["sync"], ["move"], ["copyto"], ["moveto"], ["copyurl"]],
    longValues: new Set(["config", "transfers", "checkers", "exclude", "include", "filter", "filter-from", "exclude-from", "include-from", "files-from", "max-age", "min-age", "max-size", "min-size", "bwlimit", "tpslimit", "retries", "low-level-retries", "timeout", "contimeout", "log-file", "log-level", "backup-dir", "suffix", "max-depth", "max-transfer", "multi-thread-streams", "buffer-size", "order-by", "header", "header-download", "metadata-set", "dump", "rc-addr", "cache-dir", "temp-dir", "stats", "progress-terminal-width"]),
    shortValues: "",
    dry: (options) => dryFlag(options) || options.has("n"),
    remote: (dest) => /^:/.test(dest) || /^[A-Za-z][\w.-]*:/.test(dest),
    writtenOptions: ["log-file", "backup-dir"],
    minOperands: 2,
  },
  aws: {
    moves: [["s3", "cp"], ["s3", "sync"], ["s3", "mv"], ["s3api", "get-object"]],
    longValues: new Set(["profile", "region", "endpoint-url", "output", "ca-bundle", "cli-read-timeout", "cli-connect-timeout", "exclude", "include", "storage-class", "acl", "sse", "sse-kms-key-id", "sse-c", "sse-c-key", "metadata", "content-type", "content-encoding", "content-language", "cache-control", "expires", "website-redirect", "grant-read", "grant-write", "grant-read-acp", "grant-write-acp", "grant-full-control", "source-region", "page-size", "expected-size", "request-payer", "tagging", "checksum-algorithm", "copy-props", "bucket", "key", "version-id", "range", "if-match", "if-none-match", "if-modified-since", "if-unmodified-since", "part-number"]),
    shortValues: "",
    dry: dryFlag,
    remote: schemeRemote,
    writtenOptions: [],
    minOperands: 2,
    sources: (operands, move) => move[0] === "s3api" ? [] : operands.slice(0, -1),
  },
  gsutil: {
    moves: [["cp"], ["rsync"], ["mv"]],
    longValues: new Set(),
    shortValues: "ahiosLxz",
    dry: (options) => options.has("n"),
    remote: schemeRemote,
    writtenOptions: ["L"],
    minOperands: 2,
  },
  gcloud: {
    moves: [["storage", "cp"], ["storage", "rsync"], ["storage", "mv"]],
    longValues: new Set(["project", "account", "configuration", "format", "verbosity", "exclude-paths", "include-paths", "exclude-patterns", "include-patterns", "storage-class", "predefined-acl", "custom-metadata", "content-type", "cache-control", "encryption-key", "decryption-keys", "manifest-path"]),
    shortValues: "",
    dry: dryFlag,
    remote: schemeRemote,
    writtenOptions: ["manifest-path"],
    minOperands: 2,
  },
  azcopy: {
    moves: [["copy"], ["sync"]],
    longValues: new Set(["exclude-pattern", "include-pattern", "exclude-path", "include-path", "exclude-regex", "include-regex", "log-level", "output-type", "output-level", "overwrite", "from-to", "block-size-mb", "check-md5", "preserve-owner", "preserve-posix-properties", "s2s-preserve-access-tier", "trailing-dot", "cap-mbps", "decompress", "metadata", "content-type", "cache-control", "blob-type", "block-blob-tier", "page-blob-tier", "put-blob-size-mb", "list-of-files", "list-of-versions", "tenant-id"]),
    shortValues: "",
    dry: dryFlag,
    remote: (dest) => /^https?:\/\//i.test(dest),
    writtenOptions: [],
    minOperands: 2,
  },
  mc: {
    moves: [["cp"], ["mirror"], ["mv"]],
    longValues: new Set(["config-dir", "exclude", "storage-class", "attr", "checksum", "encrypt-key", "decrypt-key", "limit-upload", "limit-download", "api", "versions", "region", "tags", "retention", "legal-hold", "metadata", "content-type"]),
    shortValues: "",
    dry: dryFlag,
    // An alias path (`alias/bucket/foo.txt`) reads like a local one, so only a plainly local destination counts.
    remote: (dest) => !/^(\/|\.\.?\/|~\/|\.$|\.\.$)/.test(dest),
    writtenOptions: [],
    minOperands: 2,
  },
  s3cmd: {
    moves: [["get"], ["sync"]],
    longValues: new Set(["config", "exclude", "include", "rexclude", "rinclude", "exclude-from", "include-from", "limit", "mime-type", "encoding", "add-header", "host", "host-bucket", "access-key", "secret-key", "region", "storage-class", "server-side-encryption-kms-id", "progress-meter", "multipart-chunk-size-mb", "upload-id", "bucket-location", "acl-grant", "acl-revoke"]),
    shortValues: "cm",
    dry: dryFlag,
    remote: schemeRemote,
    writtenOptions: [],
    minOperands: 1,
  },
  b2: {
    moves: [["file", "download"], ["sync"], ["download-file-by-name"], ["download-file-by-id"]],
    longValues: new Set(["threads", "max-download-bandwidth", "max-upload-bandwidth", "destination-prefix", "source-prefix", "exclude-regex", "include-regex", "compare-versions", "profile", "account", "key"]),
    shortValues: "",
    dry: dryFlag,
    remote: schemeRemote,
    writtenOptions: [],
    minOperands: 2,
    sources: (operands, move) => move[0] === "sync" ? operands.slice(0, -1) : [operands.at(-2)!],
  },
};

/**
 * The local files an object-storage transfer writes: the destination of a move (`rclone copy`, `aws s3 cp`,
 * `gsutil rsync`, `gcloud storage cp`, `azcopy copy`, `mc mirror`, `s3cmd get`, `b2 sync`) when that destination is
 * on this machine, plus the option files it writes locally (`--log-file`, `-L`, `--manifest-path`) even when the
 * destination itself is remote or `-` — a listing and a dry run write nothing here.
 */
function transferWrites(words: string[]): string[] {
  const [verb, ...args] = transferCommand(words);
  const tool = verb !== undefined && Object.hasOwn(TRANSFER_TOOLS, verb) ? TRANSFER_TOOLS[verb]! : undefined;
  if (!tool) return [];
  const { operands, options } = transferScan(args, tool.longValues, tool.shortValues);
  const move = tool.moves.find((sub) => sub.every((word, i) => operands[i] === word));
  if (!move || tool.dry(options)) return [];
  const rest = operands.slice(move.length);
  if (rest.length < (move[0] === "s3api" ? 1 : tool.minOperands)) return [];
  const written = tool.writtenOptions.flatMap((name) => {
    const value = options.get(name);
    return typeof value === "string" && value !== "-" ? [value] : [];
  });
  // `s3cmd get s3://bucket/foo.txt` alone lands as ./foo.txt; every other move names its destination last.
  if (rest.length === 1 && verb === "s3cmd") {
    const name = rest[0]!.replace(/\/+$/, "").split("/").at(-1) ?? "";
    return name && !tool.remote(name) ? [name, ...written] : written;
  }
  const dest = rest.at(-1)!;
  if (dest === "-" || tool.remote(dest)) return written;
  const sources = tool.sources ? tool.sources(rest, move) : rest.slice(0, -1);
  return [...transferDests(sources, dest), ...written];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and where an object-storage transfer puts its files, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...transferWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
