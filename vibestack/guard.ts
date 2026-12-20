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
 * The archivers: tools that pack files into an archive or unpack one. Each entry names the parser its command line
 * needs; the parsers share one shape. Creating, appending to, updating or repairing an archive writes the archive
 * file the command line names (reading the files packed into it writes nothing). Extracting writes the members
 * named, under the destination directory when one is given, and where no member is named the destination directory
 * itself is counted, since the members' names are inside the archive and the destination is the finest place the
 * command line names. Listing, testing, hashing and printing to stdout write nothing, and an option's value (an
 * exclusion pattern, a password, a format) is never mistaken for a file.
 */
const ARCHIVERS: Record<string, string> = {
  ...Object.fromEntries(["tar", "gtar", "bsdtar"].map((name) => [name, "tar"])),
  ...Object.fromEntries(["zip", "zipcloak", "zipnote", "zipsplit"].map((name) => [name, name])),
  ...Object.fromEntries(["unzip", "zipinfo"].map((name) => [name, "unzip"])),
  ...Object.fromEntries(["7z", "7zz", "7za", "7zr"].map((name) => [name, "7z"])),
  ...Object.fromEntries(["rar", "unrar"].map((name) => [name, "rar"])),
  jar: "jar", cpio: "cpio", ar: "ar", cabextract: "cabextract",
  ...Object.fromEntries(["unar", "lsar"].map((name) => [name, name])),
  "dpkg-deb": "dpkg-deb", pax: "pax",
};

/** Where extracted members land: each member under the destination, or the destination itself when none is named. */
const extracted = (dest: string, members: string[], flat = false) =>
  members.length ? members.map((member) => {
    const name = (flat ? path.basename(member) : member).replace(/^\.\//, "");
    return path.isAbsolute(name) || dest === "." ? name : path.join(dest, name);
  }) : [dest];

/** The archive file a create or update writes: itself, unless it is stdout. */
const archiveFile = (file: string | undefined) => file && file !== "-" ? [file] : [];

/** tar: a mode letter (old-style bundle or dashed cluster or long option), the archive `-f` names, `-C`/`--one-top-level` where extraction lands, and side files (`-g` snapshot, `--index-file`). */
function tarWrites(args: string[]): string[] {
  let mode = "", file: string | undefined, dest = ".", top: string | undefined, stdout = false;
  const side: string[] = [], members: string[] = [];
  // Only options whose argument is required belong here: a boolean (`--hard-dereference`) or optional-argument
  // (`--totals[=SIGNAL]`, `--occurrence[=NUMBER]`, `--checkpoint[=NUMBER]`) option never consumes the next word,
  // so listing one would swallow a following mode cluster such as `-cf` and lose the write entirely.
  const longValues = new Set(["--exclude", "--exclude-from", "--files-from", "--format", "--owner", "--group", "--mode", "--mtime", "--sort", "--transform", "--xform", "--blocking-factor", "--record-size", "--tape-length", "--starting-file", "--newer", "--newer-mtime", "--label", "--volno-file", "--info-script", "--new-volume-script", "--use-compress-program", "--checkpoint-action", "--warning", "--quote-style", "--quoting-style", "--pax-option", "--to-command"]);
  const modes: Record<string, string> = { "--create": "c", "--extract": "x", "--get": "x", "--list": "t", "--append": "r", "--update": "u", "--catenate": "A", "--concatenate": "A", "--delete": "D", "--diff": "d", "--compare": "d", "--test-label": "t" };
  const valueLetters = "fCbTXgLFIKNV"; // `-W`/`--verify` is boolean: it must not consume the next word either.
  const take = (letter: string, value: string) => {
    if (letter === "f") file = value;
    else if (letter === "C") dest = value;
    else if (letter === "g" || letter === "index") side.push(value);
  };
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { members.push(...args.slice(at + 1)); break; }
    if (word === "--help" || word === "--version") return [];
    if (at === 0 && /^[a-zA-Z]+$/.test(word) && /[cxtruAd]/.test(word)) {
      // Old style: `tar xzf a.tgz -C gen`; the letters that take a value take the next words, in order.
      for (const letter of word) {
        if ("cxtruAd".includes(letter)) mode = letter;
        else if (letter === "O") stdout = true;
        else if (valueLetters.includes(letter)) take(letter, args[++at] ?? "");
      }
      continue;
    }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const value = () => eq === -1 ? args[++at] ?? "" : word.slice(eq + 1);
      if (modes[name]) mode = modes[name]!;
      else if (name === "--file") file = value();
      else if (name === "--directory") dest = value();
      else if (name === "--one-top-level") top = eq === -1 ? undefined : word.slice(eq + 1);
      else if (name === "--to-stdout") stdout = true;
      else if (name === "--listed-incremental" || name === "--index-file") side.push(value());
      else if (longValues.has(name)) value();
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        if ("cxtruAd".includes(letter)) mode = letter;
        else if (letter === "O") stdout = true;
        else if (valueLetters.includes(letter)) { take(letter, word.slice(i + 1) || (args[++at] ?? "")); break; }
      }
      continue;
    }
    members.push(word);
  }
  if (mode === "x") return [...side, ...(stdout ? [] : extracted(top ?? dest, members))];
  if ("cruAD".includes(mode)) return [...side, ...archiveFile(file)];
  return side;
}

/** unzip: the archive operand, members after it, `-x` exclusions, `-d` where they land; `-l`/`-t`/`-v`/`-Z` list or test, `-p`/`-c` print to stdout, `-j` keeps only member basenames. */
function unzipWrites(verb: string, args: string[]): string[] {
  if (verb === "zipinfo") return [];
  let dest = ".", read = false, flat = false, excluding = false;
  const operands: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operands.push(...args.slice(at + 1)); break; }
    if (word.startsWith("-") && word !== "-") {
      excluding = false;
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        if ("ltvZpc".includes(letter)) read = true;
        else if (letter === "j") flat = true;
        else if (letter === "x") { excluding = true; break; }
        else if (letter === "d" || letter === "P") { const value = word.slice(i + 1) || (args[++at] ?? ""); if (letter === "d") dest = value; break; }
      }
      continue;
    }
    if (!excluding) operands.push(word);
  }
  if (read || !operands.length) return [];
  return extracted(dest, operands.slice(1), flat);
}

/** zip and its companions: the archive operand is written (added to, freshened, entry-deleted, commented, cloaked), `--out`/`-O` names a repair's or copy's result, `-T` tests and `-sf` lists; `-x`/`-i` patterns and `-P` are values, not files. The companions give the same letters different meanings, so which letters take a value is per verb: zipsplit's `-p` prefix and `-b` path name where the split parts land and its `-t` only reports, while zip's `-p` is the boolean `--paths` and its `-t`/`-s` take a date and a split size. */
function zipWrites(verb: string, args: string[]): string[] {
  let read = verb === "zipnote" && !args.some((word) => /^-[a-zA-Z]*w/.test(word));
  let out: string | undefined, prefix: string | undefined, pattern = false;
  const operands: string[] = [];
  const longValues = new Set(["--exclude", "--include", "--password", "--suffixes", "--temp-path", "--split-size", "--from-cd", "--before", "--after"]);
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operands.push(...args.slice(at + 1)); break; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const value = () => eq === -1 ? args[++at] ?? "" : word.slice(eq + 1);
      if (name === "--help" || name === "--version" || name === "--test" || name === "--show-files") read = true;
      else if (name === "--out" || name === "--output-file") out = value();
      else if (longValues.has(name)) { if (name === "--exclude" || name === "--include") pattern = true; value(); }
      pattern = false;
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      pattern = false;
      const valueLetters = verb === "zipsplit" ? "pnbr" : verb === "zip" ? "PnbtsO" : verb === "zipcloak" ? "bO" : "b";
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        if (letter === "T" || letter === "h" || letter === "L" || (verb === "zipsplit" && letter === "t")) read = true;
        else if (verb === "zip" && letter === "s" && word[i + 1] === "f") read = true;
        else if (verb === "zip" && (letter === "x" || letter === "i")) { pattern = true; break; }
        else if (valueLetters.includes(letter)) {
          const value = word.slice(i + 1) || (args[++at] ?? "");
          if (verb === "zipsplit" && (letter === "p" || letter === "b")) prefix = value;
          else if (letter === "O") out = value;
          break;
        }
      }
      continue;
    }
    if (!pattern) operands.push(word);
  }
  if (read) return [];
  if (out) return archiveFile(out);
  if (verb === "zipsplit") return [prefix ?? "."];
  return archiveFile(operands[0]);
}

/** 7z: a command letter (`a`/`u`/`d`/`rn` write the archive, `x`/`e` extract, `t`/`l`/`h` list, test or hash), `-o` where extraction lands, `-so` to stdout, and switches whose attached value is a pattern, password or method. */
function sevenZipWrites(args: string[]): string[] {
  let command = "", dest = ".", stdout = false;
  const operands: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operands.push(...args.slice(at + 1)); break; }
    if (word.startsWith("-") && word !== "-") {
      const letter = word[1]!;
      if (word === "-so") stdout = true;
      else if (letter === "o") dest = word.slice(2) || (args[++at] ?? dest);
      else if ((letter === "p" || letter === "x" || letter === "i") && word.length === 2) at++;
      continue;
    }
    if (!command) command = word;
    else operands.push(word);
  }
  if ("aud".includes(command) || command === "rn") return stdout ? [] : archiveFile(operands[0]);
  if (command === "x" || command === "e") return stdout ? [] : extracted(dest, operands.slice(1), command === "e");
  return [];
}

/** rar/unrar: a command word (`a`/`u`/`d`/`rn` and friends write the archive, `x`/`e` extract to a trailing-slash destination, `t`/`l`/`v`/`p` read), switches carrying their values attached. */
function rarWrites(args: string[]): string[] {
  let command = "";
  const operands: string[] = [];
  for (const word of args) {
    if (word.startsWith("-") && word !== "-") continue;
    if (!command) command = word;
    else operands.push(word);
  }
  if (["a", "u", "f", "m", "d", "rn", "c", "k", "rr", "s", "ch"].includes(command)) return archiveFile(operands[0]);
  if (command === "x" || command === "e") {
    const rest = operands.slice(1);
    const dest = rest.at(-1)?.endsWith("/") || rest.at(-1)?.endsWith("\\") ? rest.pop()! : ".";
    return extracted(dest, rest, command === "e");
  }
  return [];
}

/** jar: a mode letter in a bundle (`cf`, `xf`, `uf`, `tf`, `i` for the index), `-f` the archive, `-m`/`-e` values; extraction lands in the working directory. */
function jarWrites(args: string[]): string[] {
  let mode = "", file: string | undefined;
  const members: string[] = [];
  const longModes: Record<string, string> = { "--create": "c", "--extract": "x", "--update": "u", "--list": "t", "--generate-index": "i", "--describe-module": "t", "--validate": "t" };
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { members.push(...args.slice(at + 1)); break; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const value = () => eq === -1 ? args[++at] ?? "" : word.slice(eq + 1);
      if (longModes[name]) mode = longModes[name]!;
      else if (name === "--file") file = value();
      else if (["--manifest", "--main-class", "--module-version", "--release", "--date"].includes(name)) value();
      continue;
    }
    if (/^-?[a-zA-Z]+$/.test(word) && /[cxuti]/.test(word) && !members.length && mode === "") {
      for (const letter of word.replace(/^-/, "")) {
        if ("cxuti".includes(letter)) mode = letter;
        else if (letter === "f") file = args[++at];
        else if (letter === "m" || letter === "e") at++;
        else if (letter === "C") at++;
      }
      continue;
    }
    members.push(word);
  }
  if (mode === "x") return extracted(".", members);
  if ("cui".includes(mode)) return archiveFile(file);
  return [];
}

/** cpio: `-o` creates (to `-O`/`-F`, else stdout), `-i` extracts (to `-D`, patterns naming members, `-t` only lists), `-p` copies into its last operand. */
function cpioWrites(args: string[]): string[] {
  let mode = "", list = false, file: string | undefined, dest = ".";
  const operands: string[] = [];
  const longValues = new Set(["--format", "--owner", "--message", "--io-size", "--pattern-file", "--warning", "--rsh-command", "--block-size"]);
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operands.push(...args.slice(at + 1)); break; }
    if (word.startsWith("<")) { if (word === "<") at++; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const value = () => eq === -1 ? args[++at] ?? "" : word.slice(eq + 1);
      if (name === "--create") mode = "o";
      else if (name === "--extract" || name === "--copy-in") mode = "i";
      else if (name === "--copy-pass") mode = "p";
      else if (name === "--list") list = true;
      else if (name === "--file" || name === "--output") file = value();
      else if (name === "--input") value();
      else if (name === "--directory") dest = value();
      else if (longValues.has(name)) value();
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        if ("oip".includes(letter)) mode = letter;
        else if (letter === "t") list = true;
        else if ("FIODHRMCEW".includes(letter)) {
          const value = word.slice(i + 1) || (args[++at] ?? "");
          if (letter === "F" || letter === "O") file = value;
          else if (letter === "D") dest = value;
          break;
        }
      }
      continue;
    }
    operands.push(word);
  }
  if (mode === "o") return archiveFile(file);
  if (mode === "i") return list ? [] : extracted(dest, operands);
  if (mode === "p" && operands.length) return [operands.at(-1)!];
  return [];
}

/** ar: an operation bundle (`r`/`q`/`d`/`m`/`s` write the archive, `x` extracts its members here or under `--output`, `t`/`p` read). */
function arWrites(args: string[]): string[] {
  let operation = "", dest = ".";
  const operands: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--help" || word === "--version") return [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--output") dest = eq === -1 ? args[++at] ?? dest : word.slice(eq + 1);
      else if (name === "--plugin" || name === "--target") { if (eq === -1) at++; }
      continue;
    }
    if (!operation && /^-?[a-zA-Z]+$/.test(word)) { operation = word.replace(/^-/, ""); continue; }
    if (word.startsWith("-")) continue;
    operands.push(word);
  }
  const archiveAt = /[abi]/.test(operation) && !/[xtp]/.test(operation) ? 1 : 0;
  if (operation.includes("x")) return extracted(dest, operands.slice(archiveAt + 1));
  if (/[rqdms]/.test(operation)) return archiveFile(operands[archiveAt]);
  return [];
}

/** cabextract and unar: extraction into `-d`/`-o` (unar otherwise into a folder named for the archive); `-l`/`-t`/`-p` and lsar only read. */
function cabWrites(verb: string, args: string[]): string[] {
  if (verb === "lsar") return [];
  let dest: string | undefined, read = false;
  const operands: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    const name = word.replace(/^--?/, "").split("=")[0]!;
    const attached = word.includes("=") ? word.split("=").slice(1).join("=") : undefined;
    if (word.startsWith("-") && word !== "-") {
      if (["l", "list", "t", "test", "p", "pipe", "h", "help", "v", "version"].includes(name) && verb === "cabextract") read = true;
      else if (name === "d" || name === "directory" || name === "o" || name === "output-directory") dest = attached ?? args[++at];
      else if (verb === "cabextract" && /^d.+/.test(name)) dest = name.slice(1);
      else if (verb === "unar" && /^o.+/.test(name)) dest = name.slice(1);
      else if (["F", "filter", "e", "encoding", "p", "password", "indexes", "i"].includes(name)) { if (attached === undefined) at++; }
      else if (verb === "unar" && ["h", "help", "v", "version"].includes(name)) read = true;
      continue;
    }
    operands.push(word);
  }
  if (read || !operands.length) return [];
  if (dest) return [dest];
  if (verb === "unar") return [path.basename(operands[0]!).replace(/\.[^.]+$/, "") || "."];
  return ["."];
}

/** dpkg-deb: `-x`/`-R` extract into the named directory, `-e` extracts control files (into `DEBIAN` by default), `-b` builds the named archive; `-c`/`-I`/`-f` and the tarfile forms read. */
function dpkgWrites(args: string[]): string[] {
  let mode = "";
  const operands: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word.startsWith("--")) {
      const name = word.split("=")[0]!;
      if (["--extract", "--vextract", "--raw-extract"].includes(name)) mode = "x";
      else if (name === "--control") mode = "e";
      else if (name === "--build" || name === "--new") mode = "b";
      else if (["--contents", "--info", "--field", "--ctrl-tarfile", "--fsys-tarfile", "--help", "--version"].includes(name)) mode = "t";
      else if (["--compression", "--strategy"].includes(name) && !word.includes("=")) at++;
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      for (const letter of word.slice(1)) {
        if ("xXeRb".includes(letter)) mode = letter === "b" ? "b" : letter === "e" ? "e" : "x";
        else if ("cIf".includes(letter)) mode = "t";
        else if ("ZSz".includes(letter)) break;
      }
      continue;
    }
    operands.push(word);
  }
  if (mode === "x") return operands[1] ? [operands[1]] : [];
  if (mode === "e") return [operands[1] ?? "DEBIAN"];
  if (mode === "b") return operands[1] ? archiveFile(operands[1]) : operands[0] ? [path.join(path.dirname(operands[0]), `${path.basename(operands[0])}.deb`)] : [];
  return [];
}

/** pax: `-w` writes the archive `-f` names (else stdout), `-r` extracts here, `-rw` copies into the last operand, and neither lists. */
function paxWrites(args: string[]): string[] {
  let read = false, write = false, file: string | undefined;
  const operands: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operands.push(...args.slice(at + 1)); break; }
    if (word.startsWith("-") && word !== "-") {
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        if (letter === "r") read = true;
        else if (letter === "w") write = true;
        else if ("fsoxbp".includes(letter)) {
          const value = word.slice(i + 1) || (args[++at] ?? "");
          if (letter === "f") file = value;
          break;
        }
      }
      continue;
    }
    operands.push(word);
  }
  if (read && write) return operands.length ? [operands.at(-1)!] : [];
  if (write) return archiveFile(file);
  if (read) return extracted(".", operands);
  return [];
}

/** The files an archiver command writes, by the parser its table entry names. */
function archiveWrites(words: string[]): string[] {
  const kind = words[0] && Object.hasOwn(ARCHIVERS, words[0]) ? ARCHIVERS[words[0]] : undefined;
  if (!kind) return [];
  const args = words.slice(1);
  switch (kind) {
    case "tar": return tarWrites(args);
    case "unzip": return unzipWrites(words[0]!, args);
    case "zip": case "zipcloak": case "zipnote": case "zipsplit": return zipWrites(kind, args);
    case "7z": return sevenZipWrites(args);
    case "rar": return rarWrites(args);
    case "jar": return jarWrites(args);
    case "cpio": return cpioWrites(args);
    case "ar": return arWrites(args);
    case "cabextract": case "unar": case "lsar": return cabWrites(kind, args);
    case "dpkg-deb": return dpkgWrites(args);
    case "pax": return paxWrites(args);
    default: return [];
  }
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the archive or extracted files an archiver writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const edited = edits ? rest.filter((word) => !word.startsWith("-")) : [];
    return [...writes, ...edited, ...archiveWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
