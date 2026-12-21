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

type ArchiveMode = "tar" | "zip" | "unzip" | "seven" | "rar" | "compress" | "jar" | "ar" | "cpio" | "extractDir" | "dpkg" | "mksquashfs" | "unsquashfs" | "iso" | "ditto" | "zipnote" | "ranlib";

interface ArchiveSpec {
  mode: ArchiveMode;
  ext?: string;
  strip?: [RegExp, string][];
  decompress?: boolean;
}

const archiveTable = (spec: ArchiveSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const ARCHIVE: Record<string, ArchiveSpec> = {
  ...archiveTable({ mode: "tar" }, ["tar", "gtar", "bsdtar"]),
  ...archiveTable({ mode: "zip" }, ["zip"]),
  ...archiveTable({ mode: "unzip" }, ["unzip"]),
  ...archiveTable({ mode: "seven" }, ["7z", "7za", "7zr", "7zz"]),
  ...archiveTable({ mode: "rar" }, ["rar", "unrar"]),
  ...archiveTable({ mode: "compress", ext: ".gz", strip: [[/\.tgz$/i, ".tar"], [/\.(?:gz|z)$/i, ""], [/-gz$/i, ""]] }, ["gzip", "pigz", "zopfli"]),
  ...archiveTable({ mode: "compress", ext: ".gz", decompress: true, strip: [[/\.tgz$/i, ".tar"], [/\.(?:gz|z)$/i, ""], [/-gz$/i, ""]] }, ["gunzip", "ungzip", "unpigz"]),
  ...archiveTable({ mode: "compress", ext: ".bz2", strip: [[/\.tbz2?$/i, ".tar"], [/\.bz2?$/i, ""]] }, ["bzip2", "pbzip2", "lbzip2"]),
  ...archiveTable({ mode: "compress", ext: ".bz2", decompress: true, strip: [[/\.tbz2?$/i, ".tar"], [/\.bz2?$/i, ""]] }, ["bunzip2", "unbzip2"]),
  ...archiveTable({ mode: "compress", ext: ".xz", strip: [[/\.txz$/i, ".tar"], [/\.xz$/i, ""]] }, ["xz", "pixz"]),
  ...archiveTable({ mode: "compress", ext: ".xz", decompress: true, strip: [[/\.txz$/i, ".tar"], [/\.xz$/i, ""]] }, ["unxz"]),
  ...archiveTable({ mode: "compress", ext: ".zst", strip: [[/\.zst$/i, ""]] }, ["zstd"]),
  ...archiveTable({ mode: "compress", ext: ".zst", decompress: true, strip: [[/\.zst$/i, ""]] }, ["unzstd"]),
  ...archiveTable({ mode: "compress", ext: ".lz4", strip: [[/\.lz4$/i, ""]] }, ["lz4"]),
  ...archiveTable({ mode: "compress", ext: ".lz4", decompress: true, strip: [[/\.lz4$/i, ""]] }, ["unlz4"]),
  ...archiveTable({ mode: "compress", ext: ".lzma", strip: [[/\.tlz$/i, ".tar"], [/\.lzma$/i, ""]] }, ["lzma"]),
  ...archiveTable({ mode: "compress", ext: ".lzma", decompress: true, strip: [[/\.tlz$/i, ".tar"], [/\.lzma$/i, ""]] }, ["unlzma"]),
  ...archiveTable({ mode: "compress", ext: ".Z", strip: [[/\.Z$/, ""]] }, ["compress"]),
  ...archiveTable({ mode: "compress", ext: ".Z", decompress: true, strip: [[/\.Z$/, ""]] }, ["uncompress"]),
  ...archiveTable({ mode: "compress", ext: ".br", strip: [[/\.br$/i, ""]] }, ["brotli"]),
  ...archiveTable({ mode: "compress", ext: ".lz", strip: [[/\.lz$/i, ""]] }, ["lzip", "plzip"]),
  ...archiveTable({ mode: "compress", ext: ".lz", decompress: true, strip: [[/\.lz$/i, ""]] }, ["unlzip"]),
  ...archiveTable({ mode: "compress", ext: ".lzo", strip: [[/\.lzo$/i, ""]] }, ["lzop"]),
  ...archiveTable({ mode: "compress", ext: ".rz", strip: [[/\.rz$/i, ""]] }, ["rzip"]),
  ...archiveTable({ mode: "compress", ext: ".lrz", strip: [[/\.lrz$/i, ""]] }, ["lrzip"]),
  ...archiveTable({ mode: "jar" }, ["jar"]),
  ...archiveTable({ mode: "ar" }, ["ar"]),
  ...archiveTable({ mode: "ranlib" }, ["ranlib"]),
  ...archiveTable({ mode: "cpio" }, ["cpio"]),
  ...archiveTable({ mode: "extractDir" }, ["cabextract", "unar"]),
  ...archiveTable({ mode: "dpkg" }, ["dpkg-deb"]),
  ...archiveTable({ mode: "mksquashfs" }, ["mksquashfs"]),
  ...archiveTable({ mode: "unsquashfs" }, ["unsquashfs"]),
  ...archiveTable({ mode: "iso" }, ["mkisofs", "genisoimage", "xorrisofs"]),
  ...archiveTable({ mode: "ditto" }, ["ditto"]),
  ...archiveTable({ mode: "zipnote" }, ["zipnote"]),
};

interface ArchiveScan {
  operands: string[];
  flags: Set<string>;
  long: Set<string>;
  opts: Map<string, string[]>;
  at: Map<string, number>;
}

function archiveScan(args: string[], shortValues: string, longValues: Set<string>, multiValues = ""): ArchiveScan {
  const scan: ArchiveScan = { operands: [], flags: new Set(), long: new Set(), opts: new Map(), at: new Map() };
  const put = (key: string, value: string, index: number) => {
    scan.opts.set(key, [...(scan.opts.get(key) ?? []), value]);
    if (!scan.at.has(key)) scan.at.set(key, index);
  };
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest || word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1), i);
      else if (longValues.has(name) && args[i + 1] !== undefined) put(name, args[++i]!, i - 1);
      else scan.long.add(name);
      continue;
    }
    const cluster = word.slice(1);
    for (let j = 0; j < cluster.length; j++) {
      const letter = cluster[j]!;
      if (multiValues.includes(letter)) {
        const attached = cluster.slice(j + 1);
        if (attached) put(letter, attached, i);
        while (args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(letter, args[++i]!, i);
        break;
      }
      if (shortValues.includes(letter)) {
        const attached = cluster.slice(j + 1).replace(/^=/, "");
        if (attached) put(letter, attached, i);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!, i - 1);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const archiveLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/[$`*?[\]]/.test(target);
const archiveLast = (scan: ArchiveScan, ...keys: string[]) => {
  for (const key of keys) {
    const values = scan.opts.get(key);
    if (values?.length) return values[values.length - 1];
  }
  return undefined;
};
const archiveUnder = (dest: string | undefined, members: string[]) => {
  const literal = members.filter(archiveLiteral);
  if (literal.length && literal.length === members.length) return literal.map((member) => (dest ? path.join(dest, member) : member));
  return [dest ?? "."];
};
const archiveWithExt = (name: string, ext: string) => (path.basename(name).includes(".") ? name : name + ext);

function archiveWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? archiveWrites(args.slice(at + 1)) : [];
  }
  if ((verb === "busybox" || verb === "toybox") && args[0]) return archiveWrites(args);
  const spec = verb ? ARCHIVE[verb] : undefined;
  if (!spec) return [];
  const finish = (targets: (string | undefined)[]) => [...new Set(targets.filter(archiveLiteral))];
  switch (spec.mode) {
    case "tar": {
      let scanArgs = args;
      const old = args[0] && /^[a-zA-Z]+$/.test(args[0]) && /[cxtrudA]/.test(args[0]) ? args[0] : undefined;
      if (old) {
        const valued = [...old].filter((letter) => "fbLVTCI".includes(letter));
        scanArgs = [...[...old].filter((letter) => !"fbLVTCI".includes(letter)).map((letter) => `-${letter}`)];
        let at = 1;
        for (const letter of valued) scanArgs.push(`-${letter}`, args[at++] ?? "");
        scanArgs.push(...args.slice(at));
      }
      const scan = archiveScan(scanArgs, "fbLVTCI", new Set(["file", "directory", "files-from", "exclude", "transform", "use-compress-program", "format", "owner", "group", "mode", "blocking-factor", "tape-length", "label", "strip-components", "checkpoint-action", "warning", "sort", "mtime", "owner-map", "group-map", "pax-option", "acls", "selinux", "xattrs"]));
      if (scan.long.has("help") || scan.long.has("version") || scan.long.has("list") || scan.long.has("diff") || scan.long.has("compare") || scan.flags.has("t") || scan.flags.has("d")) return [];
      const archive = archiveLast(scan, "f", "file");
      const dest = archiveLast(scan, "C", "directory");
      if (scan.flags.has("x") || scan.long.has("extract") || scan.long.has("get")) {
        if (scan.flags.has("O") || scan.long.has("to-stdout")) return [];
        const oneTop = scan.opts.has("one-top-level") ? archiveLast(scan, "one-top-level") : scan.long.has("one-top-level") && archive ? path.basename(archive).replace(/\.tar(?:\..*)?$/i, "").replace(/\.(?:tgz|tbz2?|txz|tlz)$/i, "") : undefined;
        return finish(archiveUnder(oneTop ? (dest ? path.join(dest, oneTop) : oneTop) : dest, scan.operands));
      }
      if (!(scan.flags.has("c") || scan.flags.has("r") || scan.flags.has("u") || scan.flags.has("A") || scan.long.has("create") || scan.long.has("append") || scan.long.has("update") || scan.long.has("concatenate") || scan.long.has("delete"))) return [];
      if (!archive || /^[^\s/:]+:/.test(archive)) return [];
      const chdirFirst = dest && (scan.at.get("C") ?? scan.at.get("directory") ?? Infinity) < (scan.at.get("f") ?? scan.at.get("file") ?? Infinity);
      return finish([chdirFirst && !path.isAbsolute(archive) ? path.join(dest, archive) : archive]);
    }
    case "zip": {
      const scan = archiveScan(args, "bOPns", new Set(["out", "password", "suffixes", "split-size", "temp-path", "logfile-path"]), "xit");
      if (scan.long.has("help") || scan.long.has("version") || scan.flags.has("T")) return [];
      const archive = scan.operands[0];
      if (!archive) return [];
      return finish([archiveWithExt(archive, ".zip"), archiveLast(scan, "O", "out")]);
    }
    case "unzip": {
      const scan = archiveScan(args, "dPOI", new Set(["password"]), "x");
      if (scan.long.has("help") || scan.long.has("version") || [..."lvtpcZ"].some((letter) => scan.flags.has(letter))) return [];
      if (!scan.operands[0]) return [];
      return finish(archiveUnder(archiveLast(scan, "d"), scan.operands.slice(1)));
    }
    case "seven": {
      const command = args.find((word) => !word.startsWith("-"));
      if (!command || !"audxern".includes(command)) return [];
      let dest: string | undefined;
      const operands: string[] = [];
      for (const word of args) {
        if (word === command && !operands.length) continue;
        if (word.startsWith("-")) {
          if (word.startsWith("-o") && word.length > 2) dest = word.slice(2);
          if (word === "-so") return [];
          continue;
        }
        operands.push(word);
      }
      const archive = operands[0];
      if (!archive) return [];
      if (command === "x" || command === "e") return finish(archiveUnder(dest, operands.slice(1)));
      return finish([command === "a" || command === "u" ? archiveWithExt(archive, ".7z") : archive]);
    }
    case "rar": {
      const command = args.find((word) => !word.startsWith("-"));
      if (!command || !["a", "u", "f", "m", "d", "rn", "x", "e"].includes(command)) return [];
      let dest: string | undefined;
      let appendName = false;
      const operands: string[] = [];
      for (const word of args) {
        if (word === command && !operands.length) continue;
        if (word.startsWith("-")) {
          if (word.startsWith("-op") && word.length > 3) dest = word.slice(3);
          if (word === "-ad") appendName = true;
          continue;
        }
        operands.push(word);
      }
      const archive = operands[0];
      if (!archive) return [];
      if (command === "x" || command === "e") {
        const rest = operands.slice(1);
        const trailing = rest.length && rest[rest.length - 1]!.endsWith("/") ? rest.pop() : undefined;
        const base = dest ?? trailing;
        const named = appendName ? path.basename(archive).replace(/\.[^.]*$/, "") : undefined;
        return finish(archiveUnder(base && named ? path.join(base, named) : base ?? named, rest));
      }
      return finish([["a", "u", "f", "m"].includes(command) ? archiveWithExt(archive, ".rar") : archive]);
    }
    case "compress": {
      const scan = archiveScan(args, "SoTpB", new Set(["suffix", "output", "output-dir-flat", "format", "threads", "processes", "block-size", "dictionary"]));
      if (scan.flags.has("c") || scan.flags.has("t") || scan.flags.has("l") || scan.flags.has("h") || scan.flags.has("V") || scan.long.has("stdout") || scan.long.has("test") || scan.long.has("list") || scan.long.has("help") || scan.long.has("version")) return [];
      const output = archiveLast(scan, "o", "output");
      if (output) return finish([output]);
      const decompress = spec.decompress || scan.flags.has("d") || scan.long.has("decompress") || scan.long.has("uncompress");
      const suffix = archiveLast(scan, "S", "suffix");
      const flat = archiveLast(scan, "output-dir-flat");
      const targets = scan.operands.filter((file) => file !== "-").map((file) => {
        let target: string | undefined;
        if (decompress) {
          if (suffix && file.endsWith(suffix)) target = file.slice(0, -suffix.length);
          else for (const [pattern, replacement] of spec.strip ?? []) if (pattern.test(file)) { target = file.replace(pattern, replacement); break; }
        } else target = file + (suffix ?? spec.ext ?? "");
        return target && flat ? path.join(flat, path.basename(target)) : target;
      });
      return finish(targets);
    }
    case "jar": {
      let mode = "";
      let archive: string | undefined;
      const members: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        if (word.startsWith("--")) {
          const [name, value] = word.slice(2).split("=", 2) as [string, string | undefined];
          if (["create", "extract", "update", "list"].includes(name)) mode = name[0]!;
          else if (name === "file") archive = value ?? args[++i];
          else if (["main-class", "manifest", "module-version", "release"].includes(name) && value === undefined) i++;
          continue;
        }
        if (word.startsWith("-") || (i === 0 && /^[a-zA-Z0]+$/.test(word))) {
          const cluster = word.replace(/^-/, "");
          for (let j = 0; j < cluster.length; j++) {
            const letter = cluster[j]!;
            if ("cxut".includes(letter)) mode = letter;
            else if (letter === "f") archive = cluster.slice(j + 1) || args[++i];
            else if ("emC".includes(letter)) { if (!cluster.slice(j + 1)) i++; break; }
          }
          continue;
        }
        members.push(word);
      }
      if (mode === "t" || !mode) return [];
      if (mode === "x") return finish(archiveUnder(undefined, members));
      return finish([archive]);
    }
    case "ar": {
      const bundle = args[0]?.replace(/^-/, "") ?? "";
      if (!/^[a-zA-Z]+$/.test(bundle) || bundle.includes("t") || bundle.includes("p")) return [];
      const rest = args.slice(1).filter((word) => !word.startsWith("-"));
      if (!rest[0]) return [];
      if (bundle.includes("x")) return finish(archiveUnder(undefined, rest.slice(1)));
      return /[rqdm]/.test(bundle) ? finish([rest[0]]) : [];
    }
    case "ranlib": {
      const scan = archiveScan(args, "", new Set());
      if (scan.flags.has("h") || scan.flags.has("V") || scan.long.has("help") || scan.long.has("version")) return [];
      return finish(scan.operands);
    }
    case "cpio": {
      const scan = archiveScan(args, "OIFHD", new Set(["file", "format", "directory", "owner", "rsh-command"]));
      if (scan.long.has("help") || scan.long.has("version") || scan.long.has("to-stdout")) return [];
      if (scan.flags.has("o") || scan.long.has("create")) return finish([archiveLast(scan, "O", "F", "file")]);
      if (scan.flags.has("p") || scan.long.has("pass-through")) return finish([scan.operands[scan.operands.length - 1]]);
      if (scan.flags.has("i") || scan.long.has("extract")) {
        if (scan.flags.has("t") || scan.long.has("list")) return [];
        return finish(archiveUnder(archiveLast(scan, "D", "directory"), scan.operands));
      }
      return [];
    }
    case "extractDir": {
      const scan = archiveScan(args, "dFo", new Set(["output-directory", "filter", "encoding"]));
      if (scan.flags.has("l") || scan.flags.has("t") || scan.long.has("list") || scan.long.has("help") || scan.long.has("version")) return [];
      if (!scan.operands[0]) return [];
      return finish([archiveLast(scan, "d", "o", "output-directory") ?? "."]);
    }
    case "dpkg": {
      const scan = archiveScan(args, "", new Set());
      if (scan.flags.has("x") || scan.flags.has("X") || scan.long.has("extract") || scan.long.has("vextract")) return finish([scan.operands[1]]);
      if (scan.flags.has("b") || scan.long.has("build")) return finish([scan.operands[1] ?? (scan.operands[0] ? `${scan.operands[0]}.deb` : undefined)]);
      return [];
    }
    case "mksquashfs": {
      const valued = new Set(["-comp", "-b", "-processors", "-p", "-ef", "-root-becomes", "-sort", "-exclude-file", "-action"]);
      const operands: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (valued.has(args[i]!)) i++;
        else if (!args[i]!.startsWith("-")) operands.push(args[i]!);
      }
      if (args.includes("-version") || operands.length < 2) return [];
      return finish([operands[operands.length - 1]]);
    }
    case "unsquashfs": {
      const scan = archiveScan(args, "d", new Set(["dest"]));
      if (scan.flags.has("s") || scan.flags.has("l") || scan.long.has("stat") || scan.long.has("help") || scan.long.has("version") || args.includes("-ll") || args.includes("-stat")) return [];
      if (!scan.operands[0]) return [];
      return finish([archiveLast(scan, "d", "dest") ?? "squashfs-root"]);
    }
    case "iso": {
      const scan = archiveScan(args, "o", new Set(["output", "volid", "appid", "publisher", "preparer", "sysid", "abstract", "biblio", "copyright", "exclude-list", "path-list", "graft-points"]));
      if (scan.long.has("help") || scan.long.has("version")) return [];
      return finish([archiveLast(scan, "o", "output")]);
    }
    case "ditto": {
      const scan = archiveScan(args, "", new Set(["arch", "rsrc"]));
      if (!(scan.flags.has("c") || scan.flags.has("x"))) return [];
      return finish([scan.operands[1]]);
    }
    case "zipnote": {
      const scan = archiveScan(args, "", new Set());
      return scan.flags.has("w") ? finish([scan.operands[0]]) : [];
    }
    default:
      return [];
  }
}


/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an archive or compression tool writes, each resolved where it runs. */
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
