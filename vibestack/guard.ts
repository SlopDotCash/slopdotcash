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

/** One archive command's arguments read as the tool reads them: operands, and each option's values. */
interface ArchiveScan { operands: string[]; options: Map<string, string[]> }

/**
 * Scan an archive tool's arguments past its settings' values, so `tar -C src -czf gen/a.tgz .`,
 * `zip -P secret gen/a.zip src` and `xz -T 4 gen/f` write only what they name: `--file=gen/a.tar`,
 * `-f gen/a.tar` and `-fgen/a.tar` all name the same setting, and `--` ends the options. A short option
 * whose value is attached only (`7z -psecret`, `rar -o+`) never swallows the next word.
 */
function archiveScan(args: string[], longValues: Set<string>, shortValues: string, optionalShort = ""): ArchiveScan {
  const operands: string[] = [], options = new Map<string, string[]>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) record(name, word.slice(eq + 1));
      else if (longValues.has(name) && args[at + 1] !== undefined) record(name, args[++at]!);
      else record(name, "");
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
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

/** A segment's command with a delegating runner taken off its front: `pnpm exec tar …`, `uv run zip …`, `busybox unzip …`. */
function archiveCommand(words: string[]): string[] {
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

/** The shapes an archive tool's write takes: an archive it fills, a directory it unpacks into, a file it transforms. */
type ArchiveKind = "tar" | "zip" | "zipnote" | "zipcloak" | "unzip" | "seven" | "rar" | "jar" | "ar" | "ranlib" | "cpio" | "pax" | "cabextract" | "compressor" | "stdout";

/**
 * One archive tool: the options that take a value, and for a single-file compressor the suffix it adds, the
 * suffixes it strips back off (`.tgz` unpacks to `.tar`), whether the verb itself decompresses or prints to
 * stdout, the options that name its output file or directory outright, and the letters that only test or list.
 */
interface ArchiveTool {
  kind: ArchiveKind;
  longValues: Set<string>;
  shortValues: string;
  optionalShort?: string;
  suffix?: string;
  strip?: [RegExp, string][];
  decompress?: boolean;
  stdout?: boolean;
  output?: string[];
  outputDir?: string[];
  written?: string[];
  silentLetters?: string;
  recursive?: boolean;
  suffixOption?: boolean;
  pair?: boolean;
  writeSubs?: string[];
}

const GZIP_STRIP: [RegExp, string][] = [[/\.tgz$/i, ".tar"], [/\.taz$/i, ".tar"], [/\.(?:gz|z|zz)$/i, ""], [/-gz$/i, ""]];
const GZIP: ArchiveTool = { kind: "compressor", longValues: new Set(["suffix"]), shortValues: "S", suffix: ".gz", strip: GZIP_STRIP, recursive: true, suffixOption: true };
const BZIP2_STRIP: [RegExp, string][] = [[/\.tbz2?$/i, ".tar"], [/\.bz2?$/i, ""]];
const BZIP2: ArchiveTool = { kind: "compressor", longValues: new Set(), shortValues: "", suffix: ".bz2", strip: BZIP2_STRIP, silentLetters: "t" };
const XZ: ArchiveTool = {
  kind: "compressor",
  longValues: new Set(["format", "suffix", "threads", "block-size", "block-list", "memlimit-compress", "memlimit-decompress", "memlimit", "filters", "delta", "x86", "powerpc", "ia64", "arm", "armthumb", "sparc", "lzma1", "lzma2"]),
  shortValues: "SFT", suffix: ".xz", suffixOption: true, strip: [[/\.txz$/i, ".tar"], [/\.xz$/i, ""]],
};
const ZSTD: ArchiveTool = {
  kind: "compressor",
  longValues: new Set(["output-dir-flat", "output-dir-mirror", "format", "trace", "dict", "threads", "target-compressed-block-size", "job-size", "overlap", "stream-size", "window-log", "chain-log", "hash-log", "search-log", "min-match", "target-length", "strategy"]),
  shortValues: "oTD", suffix: ".zst", strip: [[/\.tzst$/i, ".tar"], [/\.zst$/i, ""]],
  output: ["o"], outputDir: ["output-dir-flat", "output-dir-mirror"], written: ["trace"], recursive: true,
};
const RAR_WRITE = ["a", "u", "f", "m", "d", "rn", "c", "k", "rr", "s", "ch"];

const ARCHIVE_TOOLS: Record<string, ArchiveTool> = {
  tar: {
    kind: "tar",
    longValues: new Set(["file", "directory", "exclude", "exclude-from", "exclude-ignore", "exclude-ignore-recursive", "files-from", "transform", "use-compress-program", "listed-incremental", "level", "blocking-factor", "record-size", "tape-length", "volume-label", "owner", "group", "owner-map", "group-map", "mode", "mtime", "sort", "format", "checkpoint-action", "add-file", "starting-file", "strip-components", "suffix", "warning", "info-script", "new-volume-script", "rmt-command", "rsh-command", "volno-file", "index-file", "newer", "newer-mtime", "pax-option", "quote-chars", "quoting-style", "sparse-version", "to-command"]),
    shortValues: "fCTXISgbLVsKNFHW",
  },
  zip: { kind: "zip", longValues: new Set(["out", "temp-dir", "split-size", "exclude", "include", "password", "suffixes", "before", "after"]), shortValues: "bntPsxi" },
  zipnote: { kind: "zipnote", longValues: new Set(), shortValues: "b" },
  zipcloak: { kind: "zipcloak", longValues: new Set(), shortValues: "bO", output: ["O"] },
  unzip: { kind: "unzip", longValues: new Set(), shortValues: "dPOI" },
  "7z": { kind: "seven", longValues: new Set(), shortValues: "o", optionalShort: "pmtvwxis" },
  "7za": { kind: "seven", longValues: new Set(), shortValues: "o", optionalShort: "pmtvwxis" },
  "7zr": { kind: "seven", longValues: new Set(), shortValues: "o", optionalShort: "pmtvwxis" },
  "7zz": { kind: "seven", longValues: new Set(), shortValues: "o", optionalShort: "pmtvwxis" },
  rar: { kind: "rar", longValues: new Set(), shortValues: "", writeSubs: RAR_WRITE },
  unrar: { kind: "rar", longValues: new Set(), shortValues: "", writeSubs: [] },
  jar: { kind: "jar", longValues: new Set(["file", "manifest", "main-class", "module-version", "release", "date", "path", "exclude"]), shortValues: "C" },
  ar: { kind: "ar", longValues: new Set(["output", "plugin", "target"]), shortValues: "X" },
  ranlib: { kind: "ranlib", longValues: new Set(["plugin"]), shortValues: "" },
  cpio: { kind: "cpio", longValues: new Set(["file", "format", "directory", "owner", "message", "rsh-command", "io-size", "block-size", "pattern-file", "warning"]), shortValues: "FOIHDRMCEW" },
  pax: { kind: "pax", longValues: new Set(), shortValues: "fbops" },
  cabextract: { kind: "cabextract", longValues: new Set(["directory", "filter"]), shortValues: "dF" },
  gzip: GZIP,
  gunzip: { ...GZIP, decompress: true },
  pigz: { kind: "compressor", longValues: new Set(["suffix", "processes", "blocksize"]), shortValues: "pbS", suffix: ".gz", strip: GZIP_STRIP, recursive: true, suffixOption: true },
  unpigz: { kind: "compressor", longValues: new Set(["suffix", "processes", "blocksize"]), shortValues: "pbS", suffix: ".gz", strip: GZIP_STRIP, decompress: true, recursive: true, suffixOption: true },
  bzip2: BZIP2,
  bunzip2: { ...BZIP2, decompress: true },
  pbzip2: { kind: "compressor", longValues: new Set(["processors"]), shortValues: "pb", suffix: ".bz2", strip: BZIP2_STRIP, silentLetters: "tl" },
  xz: XZ,
  unxz: { ...XZ, decompress: true },
  lzma: { ...XZ, suffix: ".lzma", strip: [[/\.lzma$/i, ""]] },
  unlzma: { ...XZ, suffix: ".lzma", strip: [[/\.lzma$/i, ""]], decompress: true },
  pxz: { ...XZ },
  zstd: ZSTD,
  unzstd: { ...ZSTD, decompress: true },
  lz4: { kind: "compressor", longValues: new Set(["block-size", "dict", "threads"]), shortValues: "BD", suffix: ".lz4", strip: [[/\.lz4$/i, ""]], silentLetters: "t", recursive: true, pair: true },
  unlz4: { kind: "compressor", longValues: new Set(["block-size", "dict", "threads"]), shortValues: "BD", suffix: ".lz4", strip: [[/\.lz4$/i, ""]], silentLetters: "t", decompress: true, pair: true },
  brotli: { kind: "compressor", longValues: new Set(["output", "quality", "lgwin", "lgblock", "mode", "suffix"]), shortValues: "oqw", suffix: ".br", strip: [[/\.br$/i, ""]], output: ["o", "output"], suffixOption: true },
  lzip: { kind: "compressor", longValues: new Set(["output", "dictionary-size", "match-length", "member-size", "data-size"]), shortValues: "oSmbs", suffix: ".lz", strip: [[/\.lz$/i, ""]], output: ["o", "output"], recursive: true },
  lunzip: { kind: "compressor", longValues: new Set(["output"]), shortValues: "o", suffix: ".lz", strip: [[/\.lz$/i, ""]], output: ["o", "output"], decompress: true, recursive: true },
  plzip: { kind: "compressor", longValues: new Set(["output", "dictionary-size", "match-length", "threads"]), shortValues: "oSnmbs", suffix: ".lz", strip: [[/\.lz$/i, ""]], output: ["o", "output"], recursive: true },
  lzop: { kind: "compressor", longValues: new Set(), shortValues: "o", suffix: ".lzo", strip: [[/\.tzo$/i, ".tar"], [/\.lzo$/i, ""]], output: ["o"] },
  compress: { kind: "compressor", longValues: new Set(), shortValues: "b", suffix: ".Z", strip: [[/\.Z$/, ""]], silentLetters: "" },
  uncompress: { kind: "compressor", longValues: new Set(), shortValues: "b", suffix: ".Z", strip: [[/\.Z$/, ""]], silentLetters: "", decompress: true },
  zcat: { kind: "stdout", longValues: new Set(), shortValues: "" },
  gzcat: { kind: "stdout", longValues: new Set(), shortValues: "" },
  bzcat: { kind: "stdout", longValues: new Set(), shortValues: "" },
  xzcat: { kind: "stdout", longValues: new Set(), shortValues: "" },
  zstdcat: { kind: "stdout", longValues: new Set(), shortValues: "" },
  lz4cat: { kind: "stdout", longValues: new Set(), shortValues: "" },
  funzip: { kind: "stdout", longValues: new Set(), shortValues: "" },
  zipinfo: { kind: "stdout", longValues: new Set(), shortValues: "" },
};
ARCHIVE_TOOLS.bsdtar = ARCHIVE_TOOLS.tar!;
ARCHIVE_TOOLS.gtar = ARCHIVE_TOOLS.tar!;

/** The last value an option was given, as the tool reads a repeated setting. */
const lastValue = (options: Map<string, string[]>, ...names: string[]) => {
  for (const name of names) { const values = options.get(name); if (values?.length) return values.at(-1); }
  return undefined;
};

/**
 * The local files an archive tool writes: the archive a create/append/update fills (`tar -czf`, `zip -r`,
 * `7z a`, `jar cf`, `ar rcs`, `cpio -o -F`), the directory an extract unpacks into (`tar -x -C`, `unzip -d`,
 * `7z x -o`, or where it runs when it names none), and the file a compressor transforms (`gzip gen/f` writes
 * `gen/f.gz`, `gunzip gen/f.gz` writes `gen/f`). Listing, testing, and output to stdout write nothing here.
 */
function archiveWrites(words: string[]): string[] {
  const [verb, ...rawArgs] = archiveCommand(words);
  const tool = verb !== undefined && Object.hasOwn(ARCHIVE_TOOLS, verb) ? ARCHIVE_TOOLS[verb]! : undefined;
  if (!tool || tool.kind === "stdout") return [];
  // `zip -ds` is the dot-size flag, not `-d` with a split size.
  const args = tool.kind === "zip" ? rawArgs.map((word) => (word === "-ds" ? "-d" : word)) : rawArgs;
  const { operands, options } = archiveScan(args, tool.longValues, tool.shortValues, tool.optionalShort);
  if (options.has("help") || options.has("version")) return [];
  const has = (...names: string[]) => names.some((name) => options.has(name));
  const named = (file: string | undefined) => (file && file !== "-" ? [file] : []);

  if (tool.kind === "tar") {
    // Old-style `tar cf gen/a.tar src`: the first word's letters are the options, and the value letters
    // (`f`, `C`, `T`, …) take the words after it in order.
    let mode = "", archive = lastValue(options, "f", "file"), snapshot = lastValue(options, "g", "listed-incremental");
    const directories = [...(options.get("C") ?? []), ...(options.get("directory") ?? [])];
    const old = /^[cxtruA][a-zA-Z]*$/.test(args[0] ?? "") ? args[0]! : "";
    if (old) {
      mode = old[0]!;
      let at = 1;
      for (const letter of old.slice(1)) {
        if (!tool.shortValues.includes(letter)) continue;
        const value = args[at++];
        if (letter === "f") archive = value;
        else if (letter === "C" && value) directories.push(value);
        else if (letter === "g") snapshot = value;
      }
      if (old.includes("O")) options.set("O", [""]);
    } else if (has("c", "create")) mode = "c";
    else if (has("x", "extract", "get")) mode = "x";
    else if (has("t", "list")) mode = "t";
    else if (has("r", "append")) mode = "r";
    else if (has("u", "update")) mode = "u";
    else if (has("A", "catenate", "concatenate")) mode = "A";
    else if (has("delete")) mode = "delete";
    else if (has("d", "diff", "compare")) mode = "d";
    const sideFiles = [...named(lastValue(options, "volno-file")), ...named(lastValue(options, "index-file"))];
    if (mode === "c" || mode === "r" || mode === "u" || mode === "A" || mode === "delete") {
      return [...named(archive), ...named(snapshot), ...sideFiles];
    }
    if (mode === "x") {
      if (has("O", "to-stdout", "to-command")) return sideFiles;
      const top = lastValue(options, "one-top-level");
      const into = directories.length ? directories : top ? [top] : ["."];
      return [...into, ...sideFiles];
    }
    return mode === "t" || mode === "d" ? sideFiles : [];
  }

  if (tool.kind === "zip") {
    if (has("T")) return [];
    const out = lastValue(options, "out");
    if (out) return named(out);
    if (!operands.length || (has("v") && operands.length === 1) || (has("h", "L") && !operands.length)) return [];
    return named(operands[0]);
  }
  if (tool.kind === "zipnote") return has("w") ? named(operands[0]) : [];
  if (tool.kind === "zipcloak") return named(lastValue(options, "O") ?? operands[0]);

  if (tool.kind === "unzip") {
    if (!operands.length || has("l", "t", "v", "Z", "p", "c", "z")) return [];
    return [lastValue(options, "d") ?? "."];
  }

  if (tool.kind === "seven") {
    const sub = operands[0] ?? "";
    const toStdout = (options.get("s") ?? []).includes("o");
    if (tool.writeSubs?.includes(sub) || ["a", "u", "d", "rn"].includes(sub)) return toStdout ? [] : named(operands[1]);
    if (sub === "x" || sub === "e") return toStdout ? [] : [lastValue(options, "o") ?? "."];
    return [];
  }

  if (tool.kind === "rar") {
    const sub = operands[0] ?? "";
    if (tool.writeSubs?.includes(sub)) return named(operands[1]);
    if (sub === "x" || sub === "e") return operands.length > 1 ? [operands[2] ?? "."] : [];
    return [];
  }

  if (tool.kind === "jar") {
    if (has("create", "extract", "list", "update", "file")) {
      if (has("list")) return [];
      if (has("extract")) return ["."];
      return named(lastValue(options, "file"));
    }
    const letters = (args[0] ?? "").replace(/^-/, "");
    if (!/^[cxtui][a-zA-Z0-9]*$/.test(letters)) return [];
    const pending = [...letters].filter((letter) => "fme".includes(letter));
    let archive: string | undefined;
    const files: string[] = [];
    for (let at = 1; at < args.length; at++) {
      const word = args[at]!;
      if (pending.length) { if (pending.shift() === "f") archive = word; continue; }
      if (word === "-C") { at++; continue; }
      if (word.startsWith("-")) continue;
      files.push(word);
    }
    if (letters.includes("t")) return [];
    if (letters.includes("x")) return ["."];
    if (letters.includes("i") && !letters.includes("c") && !letters.includes("u")) return named(archive ?? files[0]);
    return named(archive);
  }

  if (tool.kind === "ar") {
    const first = operands[0] ?? "";
    let mode = "", archive: string | undefined;
    if (/^[dmpqrstx][abcimNoPsUuvV]*$/.test(first) && operands[1] !== undefined) { mode = first[0]!; archive = operands[1]; }
    else {
      mode = [..."rqdx tpsm".replace(/ /g, "")].find((letter) => options.has(letter)) ?? "";
      archive = operands[0];
    }
    if (mode === "x") return [lastValue(options, "output") ?? "."];
    if ("rq dsm".replace(/ /g, "").includes(mode)) return named(archive);
    return [];
  }
  if (tool.kind === "ranlib") return operands.filter((file) => file !== "-");

  if (tool.kind === "cpio") {
    if (has("o", "create")) return named(lastValue(options, "O", "F", "file"));
    if (has("i", "extract")) {
      if (has("t", "to-stdout")) return [];
      return [lastValue(options, "D", "directory") ?? "."];
    }
    if (has("p", "pass-through")) return operands.length ? [operands.at(-1)!] : [];
    return [];
  }

  if (tool.kind === "pax") {
    if (has("w") && has("r")) return operands.length ? [operands.at(-1)!] : [];
    if (has("w")) return named(lastValue(options, "f"));
    if (has("r")) return ["."];
    return [];
  }

  if (tool.kind === "cabextract") {
    if (!operands.length || has("l", "t", "list", "test")) return [];
    return [lastValue(options, "d", "directory") ?? "."];
  }

  // A single-file compressor transforms each operand, or writes the output it names.
  const silent = [...(tool.silentLetters ?? "tl")].some((letter) => options.has(letter)) || has("test", "list");
  if (silent) return [];
  const written = (tool.written ?? []).flatMap((name) => named(lastValue(options, name)));
  if (tool.stdout || has("c", "stdout", "to-stdout")) return written;
  const output = tool.output ? lastValue(options, ...tool.output) : undefined;
  if (output) return [...named(output), ...written];
  const decompress = tool.decompress || has("d", "decompress", "uncompress") || (verb === "lzop" && has("x", "U"));
  const suffix = (tool.suffixOption ? lastValue(options, "S", "suffix") : undefined) ?? tool.suffix ?? "";
  const into = tool.outputDir ? lastValue(options, ...tool.outputDir) : undefined;
  const files = operands.filter((file) => file !== "-");
  if (tool.pair && files.length === 2 && !has("m")) return [...named(files[1]), ...written];
  const transformed = files.map((file) => {
    if (tool.recursive && has("r", "recursive")) return file;
    if (!decompress) return file + suffix;
    const custom = tool.suffixOption ? lastValue(options, "S", "suffix") : undefined;
    if (custom && file.endsWith(custom)) return file.slice(0, -custom.length) || file;
    for (const [pattern, replacement] of tool.strip ?? []) {
      if (pattern.test(file)) return file.replace(pattern, replacement) || file;
    }
    return file;
  });
  const placed = into ? transformed.map((file) => path.join(into, path.basename(file))) : transformed;
  return [...placed, ...written];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and where an archive tool puts its archive or unpacks it, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...archiveWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
