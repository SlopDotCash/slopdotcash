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

/**
 * An archive tool's options: the `--long` and short names whose value is a file or directory it writes (an archive
 * created, a destination extracted into, an index or volume file), the options whose value is a setting to skip
 * over, so `tar --exclude gen -cf gen/a.tar src` and `zip -x '*.md' -r gen/a.zip src` write only what they name,
 * and values worth capturing because the mode or the destination is derived from them (the archive a `-f` names,
 * the directory a `-C`/`-d`/`-o` extracts into). `attached` tools (7z, rar) take a short option's value only
 * attached to it (`-ogen`, `-psecret`), never as the next word.
 */
interface ArchiveSpec {
  out?: string[]; shortOut?: string; capture?: string[]; captureShort?: string;
  skip?: string[]; skipShort?: string; attached?: boolean;
}
interface ArchiveScan { values: string[]; operands: string[]; flags: Set<string>; captured: Record<string, string[]> }

/** One archive command read as its tool reads it: `--file=x`, `--file x`, `-f x`, `-fx`, `-czf x`, past the settings' values. */
function archiveScan(rest: string[], spec: ArchiveSpec): ArchiveScan {
  const { out = [], shortOut = "", capture = [], captureShort = "", skip = [], skipShort = "", attached = false } = spec;
  const values: string[] = [], operands: string[] = [], flags = new Set<string>(), captured: Record<string, string[]> = {};
  const keep = (name: string, value: string | undefined) => { if (value) (captured[name] ??= []).push(value); };
  const take = (at: number, inline: string | undefined) => inline !== undefined ? { value: inline, next: at } : { value: rest[at + 1], next: at + 1 };
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { operands.push(...rest.slice(at + 1)); break; }
    if (word.startsWith("--") && word.length > 2) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const inline = eq === -1 ? undefined : word.slice(eq + 1);
      flags.add(name);
      if (out.includes(name)) { const { value, next } = take(at, inline); if (value) values.push(value); at = next; }
      else if (capture.includes(name)) { const { value, next } = take(at, inline); keep(name, value); at = next; }
      else if (skip.includes(name) && inline === undefined) at++;
      continue;
    }
    if (word.startsWith("-") && word.length > 1 && word !== "-") {
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        flags.add(`-${letter}`);
        if (shortOut.includes(letter) || captureShort.includes(letter) || skipShort.includes(letter)) {
          const restOf = word.slice(i + 1).replace(/^[=:]/, "");
          if (attached && restOf === "") break;
          const { value, next } = take(at, restOf === "" ? undefined : restOf);
          if (shortOut.includes(letter) && value) values.push(value);
          if (captureShort.includes(letter)) keep(`-${letter}`, value);
          at = next; break;
        }
      }
      continue;
    }
    operands.push(word);
  }
  return { values, operands, flags, captured };
}

const archiveFirst = (captured: Record<string, string[]>, ...names: string[]) => names.map((name) => captured[name]?.[0]).find(Boolean);
/** A named archive output that is a file, not stdout, a null sink or a remote host's tape. */
const archiveFile = (value: string | undefined): value is string =>
  !!value && value !== "-" && value !== "/dev/null" && value !== "/dev/stdout" && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value);
/** Where an extracted member lands: under the destination directory, or where it is named. */
const extracted = (dest: string | undefined, members: string[], flat = false) =>
  members.length ? members.map((member) => flat ? path.posix.join(dest ?? ".", path.posix.basename(member))
    : member.startsWith("/") ? member : path.posix.join(dest ?? ".", member))
    : [dest ?? "."];

/** The archive a tar creates or appends to, or the members it extracts; a list, a diff and `-O` to stdout write none. */
function tarWrites(rest: string[]): string[] {
  let old: string | undefined, oldArchive: string | undefined;
  if (/^[a-zA-Z]+$/.test(rest[0] ?? "") && /[cxtrudA]/.test(rest[0]!)) {
    old = rest[0]; rest = rest.slice(1);
    if (old.includes("f")) { oldArchive = rest[0]; rest = rest.slice(1); }
  }
  const { values, operands, flags, captured } = archiveScan(rest, {
    out: ["--index-file", "--volno-file", "--listed-incremental"], capture: ["--file", "--directory"], captureShort: "fC",
    skip: ["--exclude", "--exclude-from", "--files-from", "--transform", "--xform", "--owner", "--group", "--mode", "--format",
      "--sort", "--blocking-factor", "--record-size", "--tape-length", "--newer", "--newer-mtime", "--mtime", "--checkpoint-action",
      "--warning", "--use-compress-program", "--quoting-style", "--label", "--starting-file", "--info-script", "--multi-volume-script",
      "--suffix", "--hole-detection"],
    skipShort: "bLNTXIFHVKW",
  });
  const has = (...names: string[]) => names.some((name) => flags.has(name) || (old?.includes(name.slice(1)) && name.length === 2));
  if (has("--help", "--version")) return values.filter(archiveFile);
  const archive = oldArchive ?? archiveFirst(captured, "--file", "-f");
  const dest = archiveFirst(captured, "--directory", "-C");
  const out = [...values];
  if (has("-t", "--list", "-d", "--diff", "--compare")) return out.filter(archiveFile);
  if (has("-c", "--create", "-r", "--append", "-u", "--update", "-A", "--catenate", "--concatenate")) {
    if (archiveFile(archive)) out.push(archive);
  } else if (has("-x", "--extract", "--get")) {
    if (!has("-O", "--to-stdout")) out.push(...extracted(dest, operands));
  }
  return [...new Set(out.filter(archiveFile))];
}

/**
 * The archive a zip creates, updates or deletes entries from. `-sf`/`--show-files` only lists what would be
 * processed and writes none, even with inputs. `-T`/`--test` is write-free only on its own (`zip -T gen/a.zip`
 * tests the existing archive); combined with inputs, `-d` or `--out` zip first creates, updates, deletes from
 * or copies the archive and only then tests it, so `zip -r -T gen/a.zip src` still writes `gen/a.zip`.
 */
function zipWrites(rest: string[]): string[] {
  if (rest.some((word) => word === "-sf" || word === "--show-files" || word === "--help" || word === "-h")) return [];
  const { operands, captured, flags } = archiveScan(rest, {
    capture: ["--out"], skip: ["--password", "--temp-path", "--split-size", "--suffixes", "--before", "--after"],
    skipShort: "xiPbsn",
  });
  const archive = operands[0];
  const out = archiveFirst(captured, "--out");
  if ((flags.has("-T") || flags.has("--test")) && operands.length <= 1 && !out) return [];
  return [...new Set([archive, out].filter(archiveFile))];
}

/** The members an unzip extracts, under its `-d` directory and flattened by `-j`; `-p`, `-l`, `-v`, `-t` write none. */
function unzipWrites(rest: string[]): string[] {
  const kept: string[] = [];
  for (let at = 0; at < rest.length; at++) {
    if (rest[at] === "-x" || rest[at] === "--exclude") { while (rest[at + 1] && !rest[at + 1]!.startsWith("-")) at++; continue; }
    kept.push(rest[at]!);
  }
  const { operands, flags, captured } = archiveScan(kept, { captureShort: "d", skipShort: "P" });
  if (["-p", "-l", "-v", "-t", "-z"].some((flag) => flags.has(flag)) || flags.has("--help")) return [];
  if (!operands.length) return [];
  return extracted(archiveFirst(captured, "-d"), operands.slice(1), flags.has("-j")).filter(archiveFile);
}

/** The archive a 7z or rar creates or updates, or the members it extracts; list and test write none. */
function sevenZipWrites(rest: string[]): string[] {
  const { operands, captured } = archiveScan(rest, { captureShort: "o", skipShort: "pmtvxiw", attached: true });
  const [mode, archive, ...members] = operands;
  if (!mode || !archive) return [];
  if (/^(?:a|u|d|rn)$/.test(mode)) return rest.includes("-so") ? [] : [archive].filter(archiveFile);
  if (mode === "x" || mode === "e") return extracted(archiveFirst(captured, "-o"), members, mode === "e").filter(archiveFile);
  return [];
}
function rarWrites(verb: string, rest: string[]): string[] {
  const operands: string[] = [];
  for (let at = 0; at < rest.length; at++) {
    if (rest[at] === "--") { operands.push(...rest.slice(at + 1)); break; }
    if (!rest[at]!.startsWith("-")) operands.push(rest[at]!);
  }
  const [mode, archive, ...tail] = verb === "unrar" ? operands : operands;
  if (!mode || !archive) return [];
  if (/^(?:a|u|f|d|rn)$/.test(mode)) return verb === "rar" ? [archive].filter(archiveFile) : [];
  if (mode === "x" || mode === "e") {
    const dest = tail.length && tail.at(-1)!.endsWith("/") ? tail.at(-1)!.replace(/\/$/, "") : undefined;
    return extracted(dest, dest ? tail.slice(0, -1) : tail, mode === "e").filter(archiveFile);
  }
  return [];
}

/** The archive a jar creates or updates, or the members it extracts; a table of contents writes none. */
function jarWrites(rest: string[]): string[] {
  let old: string | undefined, oldArchive: string | undefined;
  if (/^[cxtu][a-zA-Z]*$/.test(rest[0] ?? "")) {
    old = rest[0]; rest = rest.slice(1);
    if (old.includes("f")) { oldArchive = rest[0]; rest = rest.slice(1); }
    for (const letter of old) if (letter === "e" || letter === "m") rest = rest.slice(1);
  }
  const { operands, flags, captured } = archiveScan(rest, {
    capture: ["--file"], captureShort: "fC",
    skip: ["--main-class", "--manifest", "--module-version", "--release", "--date", "--jarfile"],
    skipShort: "em",
  });
  const has = (...names: string[]) => names.some((name) => flags.has(name) || (old?.includes(name.slice(1)) && name.length === 2));
  const archive = oldArchive ?? archiveFirst(captured, "--file", "-f");
  if (has("-t", "--list", "--help", "--version")) return [];
  if (has("-c", "--create", "-u", "--update")) return archiveFile(archive) ? [archive] : [];
  if (has("-x", "--extract")) return extracted(archiveFirst(captured, "-C"), operands).filter(archiveFile);
  return [];
}

/** The library an ar creates or updates, or the members it extracts; a table and a print write none. */
function arWrites(rest: string[]): string[] {
  const operands = rest.filter((word, at) => at === 0 ? /^[a-z]+$/.test(word.replace(/^-/, "")) : !word.startsWith("-"))
    .map((word, at) => at === 0 ? word.replace(/^-/, "") : word);
  const [mode, archive, ...members] = operands;
  if (!mode || !archive) return [];
  if (/[rqdm]/.test(mode) && !/[xtp]/.test(mode)) return [archive].filter(archiveFile);
  if (mode.includes("x")) return extracted(undefined, members).filter(archiveFile);
  return [];
}

/** The archive a cpio creates, the members it extracts, or the directory it passes through to; a list writes none. */
function cpioWrites(rest: string[]): string[] {
  const { values, operands, flags, captured } = archiveScan(rest, {
    shortOut: "O", capture: ["--file", "--directory"], captureShort: "FD",
    skip: ["--format", "--owner", "--rsh-command", "--io-size", "--warning", "--reproducible"],
    skipShort: "H",
  });
  const archive = values[0] ?? archiveFirst(captured, "--file", "-F");
  if (flags.has("--help") || flags.has("--version")) return [];
  if (flags.has("-o") || flags.has("--create")) return archiveFile(archive) ? [archive] : [];
  if (flags.has("-p") || flags.has("--pass-through")) return operands.length ? [operands.at(-1)!].filter(archiveFile) : [];
  if (flags.has("-i") || flags.has("--extract")) {
    if (flags.has("-t") || flags.has("--list")) return [];
    return extracted(archiveFirst(captured, "--directory", "-D"), operands).filter(archiveFile);
  }
  return [];
}

/** Where a ditto copies or archives to: its last operand, whatever the shape. */
function dittoWrites(rest: string[]): string[] {
  const { operands } = archiveScan(rest, { skip: ["--arch", "--bom"] });
  return operands.length >= 2 ? [operands.at(-1)!].filter(archiveFile) : [];
}

/** The archive a `python -m zipfile`/`tarfile` creates, or the directory it extracts into; a list writes none. */
function pythonArchiveWrites(_module: string, rest: string[]): string[] {
  const { operands, flags } = archiveScan(rest, {});
  if (flags.has("-l") || flags.has("--list") || flags.has("-t") || flags.has("--help")) return [];
  if (flags.has("-c") || flags.has("--create")) return operands.length ? [operands[0]!].filter(archiveFile) : [];
  if (flags.has("-e") || flags.has("--extract")) return [operands[1] ?? "."].filter(archiveFile);
  return [];
}

/**
 * An in-place compressor: the extension it adds, whether this spelling decompresses, and its setting options.
 * Compressing `gen/file` writes `gen/file.gz` (or the `-S` suffix); decompressing strips the extension it knows.
 */
const COMPRESSORS: Record<string, { ext: string; decompress?: boolean; shortOut?: string; skip?: string[]; skipShort?: string }> = {
  gzip: { ext: ".gz" }, pigz: { ext: ".gz", skipShort: "pb" },
  gunzip: { ext: ".gz", decompress: true }, ungzip: { ext: ".gz", decompress: true },
  bzip2: { ext: ".bz2" }, pbzip2: { ext: ".bz2", skipShort: "p" },
  bunzip2: { ext: ".bz2", decompress: true },
  xz: { ext: ".xz", skip: ["--format", "--check", "--filters", "--block-size", "--block-list", "--threads", "--memlimit-compress", "--memlimit-decompress"], skipShort: "TFC" },
  pxz: { ext: ".xz", skipShort: "T" }, unxz: { ext: ".xz", decompress: true },
  zstd: { ext: ".zst", shortOut: "o", skip: ["--format", "--threads", "--window-log", "--chain-log", "--hash-log", "--search-log", "--target-cjob", "--job-size", "--rsyncable"], skipShort: "T" },
  unzstd: { ext: ".zst", decompress: true, shortOut: "o" },
  lz4: { ext: ".lz4", skip: ["--block-size", "--block-dependence", "--favor-decSpeed"], skipShort: "B" },
  unlz4: { ext: ".lz4", decompress: true },
  brotli: { ext: ".br", shortOut: "o", skip: ["--quality", "--lgwin", "--mode", "--size-hint"], skipShort: "q" },
  lzip: { ext: ".lz", shortOut: "o", skipShort: "" }, unlzip: { ext: ".lz", decompress: true, shortOut: "o" },
  lzop: { ext: ".lzo", shortOut: "o" },
  compress: { ext: ".Z", skipShort: "b" }, uncompress: { ext: ".Z", decompress: true },
};
const COMPRESSED_EXT = /\.(?:gz|tgz|taz|bz2|tbz2?|xz|txz|zst|tzst|lz4|br|lz|lzo|Z)$|[-_]gz$|-z$/;
function compressorWrites(verb: string, rest: string[]): string[] {
  const spec = COMPRESSORS[verb]!;
  const { values, operands, flags, captured } = archiveScan(rest, {
    out: ["--output"], shortOut: spec.shortOut ?? "", capture: ["--suffix"], captureShort: "S",
    skip: spec.skip ?? [], skipShort: spec.skipShort ?? "",
  });
  const listFlag = !/^(?:lz4|unlz4|brotli|compress|uncompress)$/.test(verb);
  if (["-c", "-t", ...(listFlag ? ["-l"] : [])].some((flag) => flags.has(flag))
    || ["--stdout", "--to-stdout", "--test", "--list", "--help", "--version"].some((flag) => flags.has(flag))) return [];
  if (values.length) return values.filter(archiveFile);
  const files = operands.filter((operand) => operand !== "-");
  if (!files.length) return [];
  // lz4 names its output as the second operand: `lz4 gen/file gen/file.lz4`, `lz4 -d gen/file.lz4 gen/file`.
  if ((verb === "lz4" || verb === "unlz4") && files.length >= 2) return [files[1]!].filter(archiveFile);
  const decompress = spec.decompress || flags.has("-d") || flags.has("--decompress") || flags.has("--uncompress");
  const suffix = archiveFirst(captured, "--suffix", "-S");
  return files.map((file) => {
    if (!decompress) return file + (suffix ?? spec.ext);
    if (suffix && file.endsWith(suffix)) return file.slice(0, -suffix.length);
    if (/\.tgz$/.test(file)) return file.replace(/\.tgz$/, ".tar");
    if (/\.taz$/.test(file)) return file.replace(/\.taz$/, ".tar");
    return file.replace(COMPRESSED_EXT, "");
  }).filter(archiveFile);
}

/**
 * The archive and compressed files a shell command writes: the archive a tar, zip, 7z, rar, jar, ar, cpio, ditto
 * or `python -m zipfile` creates or updates, the members or destination directory an extraction writes into, and
 * the derived file an in-place compressor or decompressor leaves beside its operand. A list, a test, a table of
 * contents and every stdout form name none.
 */
function archiveWrites(words: string[]): string[] {
  let [verb, ...rest] = command(words);
  rest = rest.filter((word, at) => word !== "<" && rest[at - 1] !== "<");
  if (!verb) return [];
  if ((verb === "uv" || verb === "poetry" || verb === "pipenv" || verb === "pdm" || verb === "hatch") && rest.includes("run")) {
    const at = rest.indexOf("run");
    if (rest[at + 1]) { verb = path.basename(rest[at + 1]!); rest = rest.slice(at + 2); }
  }
  if (/^python[0-9.]*$/.test(verb) && rest[0] === "-m" && (rest[1] === "zipfile" || rest[1] === "tarfile"))
    return pythonArchiveWrites(rest[1], rest.slice(2));
  if (verb === "tar" || verb === "gtar" || verb === "bsdtar") return tarWrites(rest);
  if (verb === "zip") return zipWrites(rest);
  if (verb === "unzip") return unzipWrites(rest);
  if (verb === "7z" || verb === "7za" || verb === "7zr" || verb === "7zz") return sevenZipWrites(rest);
  if (verb === "rar" || verb === "unrar") return rarWrites(verb, rest);
  if (verb === "jar") return jarWrites(rest);
  if (verb === "ar" || verb === "llvm-ar") return arWrites(rest);
  if (verb === "cpio") return cpioWrites(rest);
  if (verb === "ditto") return dittoWrites(rest);
  if (COMPRESSORS[verb]) return compressorWrites(verb, rest);
  return [];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the archive, extracted members and derived compressed file an archive tool writes, each resolved where it runs. */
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
