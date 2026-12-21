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

type ArchiveMode = "tar" | "zip" | "unzip" | "seven" | "rar" | "compress" | "never" | "cpio" | "ar" | "jar" | "extract" | "first" | "second" | "option" | "subcommand" | "ouch" | "dar" | "pax" | "gui" | "inplace";

interface ArchiveSpec {
  mode: ArchiveMode;
  ext?: string;
  pair?: boolean;
  decode?: boolean;
  defaultDir?: string;
  dirs?: string[];
  writes?: string[];
  values?: string[];
  query?: string[];
  stdout?: string[];
  stdoutWords?: string[];
  queryWords?: string[];
  flagWords?: string[];
  create?: string[];
  extractSubs?: string[];
  querySubs?: string[];
}

const archiveTable = (spec: ArchiveSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const ARCHIVE: Record<string, ArchiveSpec> = {
  ...archiveTable({
    mode: "tar",
    dirs: ["C", "directory"],
    values: ["f", "file", "T", "files-from", "X", "exclude-from", "exclude", "transform", "s", "owner", "group", "mode", "format", "b", "blocking-factor", "record-size", "F", "info-script", "new-volume-script", "L", "tape-length", "K", "starting-file", "N", "newer", "newer-mtime", "after-date", "I", "use-compress-program", "g", "listed-incremental", "volno-file", "suffix", "checkpoint-action", "occurrence", "strip-components", "warning", "mtime", "sort", "pax-option", "xattrs-include", "xattrs-exclude", "sparse-version", "hole-detection"],
    query: ["help", "version", "usage"],
  }, ["tar", "bsdtar", "gtar", "star"]),
  ...archiveTable({
    mode: "zip",
    writes: ["out"],
    values: ["b", "temp-path", "x", "i", "n", "suffixes", "t", "tt", "P", "password", "s", "split-size", "splits"],
    query: ["T", "h", "help", "version", "test", "show-files"],
    queryWords: ["sf", "la", "lf", "li", "lu", "ll"],
  }, ["zip"]),
  ...archiveTable({
    mode: "unzip",
    dirs: ["d"],
    values: ["x", "P", "password"],
    query: ["l", "t", "v", "z", "h", "help", "version", "list", "test"],
    stdout: ["p", "c"],
  }, ["unzip"]),
  ...archiveTable({ mode: "never" }, ["zipinfo", "funzip", "zipdetails", "zipgrep", "zcat", "gzcat", "bzcat", "xzcat", "zstdcat", "lz4cat", "lzcat", "lsar", "als", "acat", "unzipinfo"]),
  ...archiveTable({
    mode: "seven",
    dirs: ["o"],
    values: ["t", "m", "v", "x", "i", "w"],
    stdoutWords: ["so"],
    create: ["a", "u", "d", "rn"],
    extractSubs: ["x", "e"],
    querySubs: ["l", "t", "h", "i", "b"],
  }, ["7z", "7za", "7zr", "7zz", "7z.exe"]),
  ...archiveTable({
    mode: "rar",
    values: ["x"],
    create: ["a", "u", "f", "d", "m", "rn", "c", "s", "k", "rr", "rv"],
    extractSubs: ["x", "e"],
    querySubs: ["l", "t", "v", "p", "vt", "lb"],
  }, ["rar", "unrar"]),
  ...archiveTable({ mode: "compress", ext: ".gz", values: ["S", "suffix"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["gzip"]),
  ...archiveTable({ mode: "compress", ext: ".gz", decode: true, values: ["S", "suffix"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["gunzip", "ungzip"]),
  ...archiveTable({ mode: "compress", ext: ".gz", values: ["p", "processes", "b", "blocksize", "S", "suffix"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["pigz"]),
  ...archiveTable({ mode: "compress", ext: ".gz", decode: true, values: ["p", "processes", "b", "blocksize", "S", "suffix"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["unpigz"]),
  ...archiveTable({ mode: "compress", ext: ".gz", values: ["i", "iterations"], query: ["h", "help", "version"], stdout: ["c", "stdout"] }, ["zopfli"]),
  ...archiveTable({ mode: "compress", ext: ".bz2", query: ["t", "test", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["bzip2", "pbzip2", "lbzip2"]),
  ...archiveTable({ mode: "compress", ext: ".bz2", decode: true, query: ["t", "test", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["bunzip2", "unbzip2"]),
  ...archiveTable({ mode: "compress", ext: ".xz", values: ["T", "threads", "F", "format", "S", "suffix", "check", "block-size", "block-list", "delta", "lzma1", "lzma2", "x86", "powerpc", "ia64", "arm", "armthumb", "arm64", "sparc", "riscv", "memlimit", "memlimit-compress", "memlimit-decompress", "filters", "filters1", "filters2", "filters3", "filters4", "filters5", "filters6", "filters7", "filters8", "filters9"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["xz"]),
  ...archiveTable({ mode: "compress", ext: ".lzma", values: ["T", "threads", "F", "format", "S", "suffix", "check"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["lzma"]),
  ...archiveTable({ mode: "compress", ext: ".xz", decode: true, values: ["T", "threads", "F", "format", "S", "suffix", "check", "block-size", "block-list", "delta", "lzma1", "lzma2", "x86", "powerpc", "ia64", "arm", "armthumb", "arm64", "sparc", "riscv", "memlimit", "memlimit-compress", "memlimit-decompress"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["unxz"]),
  ...archiveTable({ mode: "compress", ext: ".lzma", decode: true, values: ["T", "threads", "F", "format", "S", "suffix"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["unlzma"]),
  ...archiveTable({ mode: "compress", ext: ".xz", pair: true, values: ["p", "threads", "t", "T"], query: ["h", "help", "version"], stdout: ["c", "stdout"] }, ["pixz"]),
  ...archiveTable({
    mode: "compress", ext: ".zst",
    writes: ["o", "output"],
    dirs: ["output-dir-flat", "output-dir-mirror"],
    values: ["T", "threads", "format", "dict", "B", "block-size", "memlimit", "window-log", "chain-log", "hash-log", "search-log", "min-match", "target-length", "strategy", "job-size", "overlap-log", "adapt-min", "adapt-max", "stream-size", "filelist", "output-dir-flat", "output-dir-mirror"],
    query: ["t", "test", "l", "list", "h", "help", "version"],
    stdout: ["c", "stdout", "to-stdout"],
  }, ["zstd"]),
  ...archiveTable({
    mode: "compress", ext: ".zst", decode: true,
    writes: ["o", "output"],
    dirs: ["output-dir-flat", "output-dir-mirror"],
    values: ["T", "threads", "format", "dict", "B", "block-size", "memlimit", "filelist", "output-dir-flat", "output-dir-mirror"],
    query: ["t", "test", "l", "list", "h", "help", "version"],
    stdout: ["c", "stdout", "to-stdout"],
  }, ["unzstd"]),
  ...archiveTable({ mode: "compress", ext: ".lz4", pair: true, values: ["B", "block-size", "dict"], query: ["t", "test", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["lz4"]),
  ...archiveTable({ mode: "compress", ext: ".lz4", pair: true, decode: true, values: ["B", "block-size", "dict"], query: ["t", "test", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["unlz4"]),
  ...archiveTable({ mode: "compress", ext: ".br", writes: ["o", "output"], values: ["q", "quality", "lgwin", "mode", "lgblock", "size-hint"], query: ["t", "test", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["brotli"]),
  ...archiveTable({ mode: "compress", ext: ".lz", values: ["m", "dict-size", "S", "suffix", "n", "threads", "B", "data-size"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["lzip", "plzip"]),
  ...archiveTable({ mode: "compress", ext: ".lz", decode: true, values: ["m", "dict-size", "S", "suffix", "n", "threads"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["unlzip"]),
  ...archiveTable({ mode: "compress", ext: ".lzo", writes: ["o", "output"], values: ["U", "unlink", "p", "path"], query: ["t", "test", "l", "list", "h", "help", "version"], stdout: ["c", "stdout", "to-stdout"] }, ["lzop"]),
  ...archiveTable({ mode: "compress", ext: ".Z", values: ["b", "bits"], query: ["h", "help", "version"], stdout: ["c", "stdout"] }, ["compress"]),
  ...archiveTable({ mode: "compress", ext: ".Z", decode: true, values: ["b", "bits"], query: ["h", "help", "version"], stdout: ["c", "stdout"] }, ["uncompress"]),
  ...archiveTable({ mode: "compress", ext: ".bz3", pair: true, values: ["b", "block-size", "j", "jobs"], query: ["h", "help", "version"], stdout: ["c", "stdout"] }, ["bzip3"]),
  ...archiveTable({
    mode: "cpio",
    dirs: ["D", "directory"],
    values: ["F", "file", "O", "I", "H", "format", "M", "message", "C", "io-size", "R", "owner", "E", "pattern-file", "rsh-command", "device", "warning", "block-size", ],
    query: [],
  }, ["cpio"]),
  ...archiveTable({ mode: "ar", dirs: ["output"], values: ["plugin", "target", "X"], query: [] }, ["ar", "gcc-ar", "llvm-ar"]),
  ...archiveTable({ mode: "jar", values: ["f", "file", "e", "main-class", "m", "manifest", "C", "release", "date", "module-version", "hash-modules"], query: [] }, ["jar"]),
  ...archiveTable({ mode: "extract", dirs: ["d"], values: ["F", "filter"], query: ["l", "h", "help", "version", "list"] }, ["cabextract"]),
  ...archiveTable({ mode: "extract", dirs: ["o", "output-directory"], values: ["p", "password", "e", "encoding", "i", "indexes"], query: ["h", "help", "version"] }, ["unar"]),
  ...archiveTable({ mode: "extract", query: ["h", "help", "version"] }, ["dtrx", "unshar"]),
  ...archiveTable({ mode: "extract", dirs: ["X", "extract-to"], values: ["F", "format"], query: ["h", "help", "version"] }, ["aunpack"]),
  ...archiveTable({ mode: "extract", dirs: ["C"], values: ["d", "directory"], query: ["h", "help", "version", "l", "list"] }, ["msiextract"]),
  ...archiveTable({ mode: "extract", dirs: ["d", "output-dir"], values: ["c", "codepage", "L", "language", "I", "include", "p", "password-file"], query: ["list", "list-sizes", "list-languages", "h", "help", "version"] }, ["innoextract"]),
  ...archiveTable({ mode: "extract", dirs: ["d", "dest"], defaultDir: "squashfs-root", values: ["e", "extract-file", "offset", "processors", "da", "data-queue", "fr", "fragment-queue", "compression-options"], query: ["l", "ll", "s", "stat", "h", "help", "version", "list", "lln", "llc", "lls"] }, ["unsquashfs"]),
  ...archiveTable({ mode: "first", values: ["F", "format", "e", "p", "password"], query: ["h", "help", "version"] }, ["apack"]),
  ...archiveTable({ mode: "second", values: ["comp", "b", "block-size", "processors", "mem", "root-becomes", "p", "pseudo", "pf", "pseudo-file", "ef", "exclude-file", "filter", "max-depth", "log-file", "sort"], query: ["h", "help", "version"] }, ["mksquashfs"]),
  ...archiveTable({
    mode: "option",
    writes: ["o", "output", "outdev", "dev", "c", "eltorito-catalog"],
    values: ["V", "volid", "A", "appid", "p", "preparer", "P", "publisher", "b", "eltorito-boot", "e", "efi-boot", "as", "indev", "map", "volid", "sysid", "abstract", "biblio", "copyright", "preparer", "publisher", "appid", "volset", "path-list", "graft-points", "hide", "hide-list", "exclude", "exclude-list", "sort", "new-dir-mode", "dir-mode", "file-mode", "uid", "gid", "input-charset", "output-charset", "iso-level", "eltorito-platform", "boot-load-size", "boot-info-table", "dev", "outdev", "indev", "as", "format", "speed"],
    query: ["help", "version", "h"],
    flagWords: ["joliet", "rock", "rational-rock", "udf", "iso9660", "no-iso-translate", "allow-leading-dots", "allow-multidot", "allow-lowercase", "relaxed-filenames", "no-pad", "pad", "check-oldnames", "check-session", "boot-info-table", "no-emul-boot", "hard-disk-boot", "floppy-boot", "apple", "hfs", "netatalk", "prep-boot", "chrp-boot", "mac-boot", "sunx86-boot", "sparc-boot", "alpha-boot", "hppa-boot", "mips-boot", "eltorito-alt-boot", "graft-points", "eject", "close", "toc", "list_formats", "list_extras", "list_speeds", "list_profiles", "list_toc", "list_all"],
  }, ["genisoimage", "mkisofs", "xorrisofs", "xorriso"]),
  ...archiveTable({
    mode: "subcommand",
    dirs: ["w"],
    values: ["p", "password", "x", "exclude", "i", "include"],
    create: ["c", "a", "u", "d", "m"],
    extractSubs: ["x", "e"],
    querySubs: ["l", "v", "t"],
  }, ["lha", "lzh"]),
  ...archiveTable({
    mode: "subcommand",
    values: ["g", "password", "v", "volume"],
    create: ["a", "u", "f", "d", "m"],
    extractSubs: ["x", "e"],
    querySubs: ["l", "v", "t", "w"],
  }, ["arj"]),
  ...archiveTable({
    mode: "subcommand",
    create: ["a", "u", "m", "d", "c", "f", "g"],
    extractSubs: ["x", "e", "p"],
    querySubs: ["l", "v", "t"],
  }, ["arc"]),
  ...archiveTable({
    mode: "subcommand",
    create: ["a", "u", "D", "c", "f"],
    extractSubs: ["x", "e"],
    querySubs: ["l", "v", "L"],
  }, ["zoo"]),
  ...archiveTable({
    mode: "subcommand",
    extractSubs: ["x", "e"],
    querySubs: ["l", "v", "t"],
  }, ["unace"]),
  ...archiveTable({
    mode: "subcommand",
    dirs: ["d"],
    values: ["g", "group"],
    extractSubs: ["x"],
    querySubs: ["l", "v", "t"],
  }, ["unshield"]),
  ...archiveTable({
    mode: "subcommand",
    dirs: ["to"],
    values: ["p", "password", "method", "until", "since"],
    create: ["a"],
    extractSubs: ["x"],
    querySubs: ["l", "t", "v", "i", "c"],
  }, ["zpaq"]),
  ...archiveTable({
    mode: "ouch",
    dirs: ["d", "dir"],
    values: ["f", "format", "p", "password", "level"],
    query: ["help", "version", "h"],
  }, ["ouch"]),
  ...archiveTable({
    mode: "dar",
    dirs: ["R", "fs-root"],
    values: ["c", "create", "x", "extract", "l", "list", "t", "test", "d", "diff", "g", "X", "I", "P", "Z", "Y", "s", "S", "m", "K", "J", "B", "A", "E", "F", "u", "merge", "repair", "isolate", "min-digits"],
    query: ["help", "version", "h", "V"],
  }, ["dar"]),
  ...archiveTable({
    mode: "pax",
    values: ["f", "s", "o", "x", "format", "b", "blocksize"],
    query: [],
  }, ["pax"]),
  ...archiveTable({
    mode: "gui",
    dirs: ["extract-to", "destination", "o"],
    values: ["caption", "icon", "miniicon", "geometry", "style", "stylesheet", "platform", "platformpluginpath", "plugin", "session", "config", "display", "screen"],
    query: ["help", "version", "h"],
  }, ["file-roller", "ark", "xarchiver", "engrampa", "peazip", "squeeze"]),
  ...archiveTable({ mode: "inplace", query: ["h", "help", "version", "l", "list"] }, ["zipnote", "zipcloak", "ranlib", "advzip", "advdef", "zipsplit"]),
};

interface ArchiveScan {
  operands: string[];
  written: string[];
  dirs: string[];
  flags: Set<string>;
  options: Map<string, string[]>;
}

function scanArchive(args: string[], spec: ArchiveSpec): ArchiveScan {
  const operands: string[] = [], written: string[] = [], dirs: string[] = [];
  const flags = new Set<string>(), options = new Map<string, string[]>();
  const record = (name: string, value: string | undefined) => {
    if (value === undefined) return;
    options.set(name, [...(options.get(name) ?? []), value]);
    if (spec.writes?.includes(name)) written.push(value);
    if (spec.dirs?.includes(name)) dirs.push(value);
  };
  const valued = (name: string) => spec.writes?.includes(name) || spec.dirs?.includes(name) || spec.values?.includes(name);
  let ended = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (!ended && word === "--") { ended = true; continue; }
    if (ended || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      flags.add(name);
      if (valued(name)) record(name, eq === -1 ? args[++i] : body.slice(eq + 1));
      continue;
    }
    const body = word.slice(1);
    if (spec.stdoutWords?.includes(body)) { flags.add("stdout-word"); continue; }
    if (spec.queryWords?.includes(body)) { flags.add("query-word"); continue; }
    if (spec.flagWords?.includes(body)) { flags.add(body); continue; }
    if (valued(body)) { flags.add(body); record(body, args[++i]); continue; }
    for (let at = 0; at < body.length; at++) {
      const letter = body[at]!;
      flags.add(letter);
      if (valued(letter)) {
        const attached = body.slice(at + 1).replace(/^=/, "");
        record(letter, attached === "" ? args[++i] : attached);
        break;
      }
    }
  }
  return { operands, written, dirs, flags, options };
}

function archiveWrites(words: string[], dir: string): string[] {
  let at = 0;
  if (/^(?:busybox|toybox|coreutils)$/.test(words[at] ?? "") && words[at + 1] !== undefined && !words[at + 1]!.startsWith("-")) at++;
  else if (words[at] === "timeout") {
    at++;
    const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
    for (; words[at]?.startsWith("-"); at++) {
      if (words[at] === "--") { at++; break; }
      if (!words[at]!.includes("=") && values.has(words[at]!)) at++;
    }
    if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
  }
  const verb = path.basename(words[at] ?? "");
  const spec = ARCHIVE[verb];
  if (!spec || spec.mode === "never") return [];
  let args = words.slice(at + 1);
  const clean = (target: string) => target.replace(/^~(?=$|\/)/, os.homedir());
  const usable = (target: string | undefined): target is string =>
    target !== undefined && target !== "" && target !== "-" && target !== "/dev/null" && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);
  const finish = (targets: (string | undefined)[]) =>
    [...new Set(targets.filter(usable).map((target) => path.resolve(dir, clean(target))))];
  let oldStyle = "";
  if ((spec.mode === "tar" || spec.mode === "ar" || spec.mode === "jar") && /^[a-zA-Z]+$/.test(args[0] ?? "")) {
    oldStyle = args[0]!;
    args = args.slice(1);
  }
  const scan = scanArchive(args, spec);
  const { operands, written, dirs, flags, options } = scan;
  for (const letter of oldStyle) flags.add(letter);
  const option = (...names: string[]) => names.flatMap((name) => options.get(name) ?? []).at(-1);
  const queried = flags.has("query-word") || (spec.query ?? []).some((name) => flags.has(name));
  const toStdout = flags.has("stdout-word") || (spec.stdout ?? []).some((name) => flags.has(name));
  if (queried && spec.mode !== "tar" && spec.mode !== "dar") return [];
  switch (spec.mode) {
    case "tar": {
      if (flags.has("help") || flags.has() || flags.has("usage")) return [];
      let archive = option("f", "file");
      const rest = [...operands];
      if (archive === undefined && oldStyle.includes("f")) archive = rest.shift();
      const creating = ["c", "r", "u", "A", "create", "update", "concatenate", "delete"].some((name) => flags.has(name));
      const extracting = ["x", "extract", "get"].some((name) => flags.has(name));
      const listing = ["t", "d", "list", "diff", "compare"].some((name) => flags.has(name));
      if (listing && !creating && !extracting) return [];
      if (creating) {
        const snapshot = option("g", "listed-incremental");
        return finish([archive, ...(snapshot === undefined ? [] : [snapshot])]);
      }
      if (extracting) {
        if (flags.has("O") || flags.has("to-stdout")) return [];
        return finish([dirs.at(-1) ?? "."]);
      }
      return [];
    }
    case "zip": {
      if (flags.has("T") || (flags.has("s") && flags.has("f"))) return [];
      if (written.length) return finish(written);
      return finish([operands[0]]);
    }
    case "unzip": {
      if (toStdout || !operands.length) return [];
      return finish([dirs.at(-1) ?? "."]);
    }
    case "seven":
    case "rar":
    case "subcommand": {
      const sub = operands[0];
      if (sub === undefined || spec.querySubs?.includes(sub)) return [];
      if (spec.create?.includes(sub)) return finish([operands[1]]);
      if (spec.extractSubs?.includes(sub)) {
        if (toStdout) return [];
        if (spec.mode === "rar") {
          const dest = operands.slice(2).find((word) => /[/\\]$/.test(word));
          return finish([dest ?? "."]);
        }
        return finish([dirs.at(-1) ?? spec.defaultDir ?? "."]);
      }
      return [];
    }
    case "compress": {
      if (toStdout) return [];
      if (dirs.length) return finish(dirs);
      if (written.length) return finish(written);
      const files = operands.filter(usable);
      if (!files.length) return [];
      if (spec.pair && files.length >= 2) return finish([files[1]]);
      const decode = spec.decode || flags.has("d") || flags.has("decompress") || flags.has("uncompress");
      const suffix = option("S", "suffix");
      const derived = (file: string) => {
        if (!decode) return file + (suffix ?? spec.ext ?? "");
        const ext = spec.ext ?? "";
        if (ext && file.endsWith(ext)) return file.slice(0, -ext.length);
        const tarred = /\.(?:tgz|taz|tbz|tbz2|txz|tzst|tlz4|tlz|tzo)$/.exec(file);
        if (tarred) return file.slice(0, -tarred[0].length) + ".tar";
        if (/\.(?:gz|z|zz|bz2|bz|xz|lzma|zst|lz4|br|lz|lzo|Z|bz3)$/.test(file)) return file.replace(/\.[^/.]+$/, "");
        return file;
      };
      return finish(files.map(derived));
    }
    case "cpio": {
      if (flags.has("t") || flags.has("list")) return [];
      if (flags.has("p") || flags.has("pass-through")) return finish([operands.at(-1)]);
      if (flags.has("o") || flags.has("create")) return finish([option("O", "F", "file")]);
      if (flags.has("i") || flags.has("extract")) return finish([dirs.at(-1) ?? "."]);
      return [];
    }
    case "ar": {
      let ops = oldStyle || [...flags].filter((flag) => flag.length === 1).join("");
      let rest = operands;
      if (!ops && /^[a-z]+$/.test(rest[0] ?? "")) { ops = rest[0]!; rest = rest.slice(1); }
      if (/[tp]/.test(ops) && !/[rqdm]/.test(ops)) return [];
      if (ops.includes("x")) return finish([dirs.at(-1) ?? "."]);
      if (/[rqdm sabi]/.test(ops)) return finish([rest[0]]);
      return [];
    }
    case "jar": {
      if (flags.has("t") || flags.has("list")) return [];
      if (flags.has("x") || flags.has("extract")) return finish(["."]);
      if (flags.has("c") || flags.has("u") || flags.has("create") || flags.has("update")) return finish([option("f", "file") ?? operands[0]]);
      return [];
    }
    case "extract": {
      if (!operands.length) return [];
      return finish([dirs.at(-1) ?? spec.defaultDir ?? "."]);
    }
    case "first":
      return finish([operands[0]]);
    case "second":
      return finish([operands[1]]);
    case "option":
      return finish(written);
    case "ouch": {
      const sub = operands[0];
      if (sub === "compress" || sub === "c") return finish([operands.at(-1)]);
      if (sub === "decompress" || sub === "d") return finish([dirs.at(-1) ?? "."]);
      return [];
    }
    case "dar": {
      if (flags.has("help") || flags.has()) return [];
      const created = option("c", "create");
      if (created !== undefined) return finish([/\.\d+\.dar$/.test(created) ? created : `${created}.1.dar`]);
      if (option("x", "extract") !== undefined) return finish([dirs.at(-1) ?? "."]);
      return [];
    }
    case "pax": {
      const archive = option("f");
      if (flags.has("w") && flags.has("r")) return finish([operands.at(-1)]);
      if (flags.has("w")) return finish([archive]);
      if (flags.has("r")) return finish(["."]);
      return [];
    }
    case "gui": {
      if (dirs.length && operands.length) return finish(dirs);
      return finish(operands);
    }
    case "inplace":
      return finish([operands[0]]);
    default:
      return [];
  }
}


/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...archiveWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
