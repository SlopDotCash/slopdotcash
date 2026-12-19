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
interface Wrapper { options: boolean; values: Set<string>; letters: string; operands?: number; operandUnless?: string }

const WRAPPERS: Record<string, Wrapper> = {
  env: { options: true, values: new Set(["--unset", "--chdir", "--split-string"]), letters: "uCS" },
  sudo: { options: true, values: new Set(["--user", "--group", "--prompt", "--host", "--chdir", "--other-user", "--role", "--type"]), letters: "ugphCUrtD" },
  nice: { options: true, values: new Set(["--adjustment"]), letters: "n" },
  exec: { options: true, values: new Set(), letters: "a" },
  timeout: { options: true, values: new Set(["--signal", "--kill-after"]), letters: "ks", operands: 1 },
  stdbuf: { options: true, values: new Set(["--input", "--output", "--error"]), letters: "ioe" },
  doas: { options: true, values: new Set(["--user"]), letters: "uC" },
  taskset: { options: true, values: new Set(), letters: "cp", operands: 1, operandUnless: "c" },
  flock: { options: true, values: new Set(["--command", "--wait", "--verbose"]), letters: "cwe", operands: 1, operandUnless: "c" },
  ionice: { options: true, values: new Set(["--class", "--classdata", "--pid"]), letters: "cnp" },
  chrt: { options: true, values: new Set(), letters: "p", operands: 1, operandUnless: "p" },
  watch: { options: true, values: new Set(["--interval"]), letters: "n" },
  xargs: { options: true, values: new Set(["--replace", "--max-args", "--max-procs", "--delimiter", "--eof", "--arg-file", "--max-lines", "--max-chars"]), letters: "InPdEaLs" },
  pkexec: { options: true, values: new Set(["--user"]), letters: "u" },
  runuser: { options: true, values: new Set(["--user", "--command"]), letters: "uc" },
  ...Object.fromEntries(["command", "time", "nohup", "setsid", "busybox"].map((name) => [name, { options: true, values: new Set<string>(), letters: "" }])),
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
    const seenLetters = new Set<string>();
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-") || word === "-") break;
      if (word === "--") { at++; break; }
      if (!word.startsWith("--")) for (const letter of word.slice(1)) seenLetters.add(letter);
      if (takesValue(word, wrapper)) at++;
    }
    if (wrapper.operands && !(wrapper.operandUnless && seenLetters.has(wrapper.operandUnless))) at += wrapper.operands;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
export interface Segment { words: string[]; dir: string; writes: string[] }

/** A piece of a word: quoted pieces stay literal, unquoted and double-quoted pieces expand. */
interface WordPart { text: string; expand: boolean }

/** The command strings a piece of shell runs inside itself: `$(…)` and backticks, past escapes. */
function substitutions(text: string, dir: string, into: { command: string; dir: string }[]): void {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "$" && text[i + 1] === "(") {
      const close = endOfSubstitution(text, i + 1);
      into.push({ command: text.slice(i + 2, close), dir });
      i = close;
    } else if (text[i] === "`") {
      const close = endOfBackticks(text, i);
      into.push({ command: text.slice(i + 1, close).replace(/\\([`$\\])/g, "$1"), dir });
      i = close;
    }
  }
}

/** A word's brace expansions, `{a,b}` and `{1..3}`, at most a bounded fan-out. */
function braceExpand(text: string): string[] {
  const open = text.indexOf("{");
  if (open === -1) return [text];
  let depth = 0, close = -1;
  const commas: number[] = [];
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) { close = i; break; }
    else if (text[i] === "," && depth === 1) commas.push(i);
  }
  if (close === -1) return [text];
  const body = text.slice(open + 1, close);
  const range = /^(-?\d+|[a-zA-Z])\.\.(-?\d+|[a-zA-Z])(?:\.\.(-?\d+))?$/.exec(body);
  let choices: string[] | undefined;
  if (commas.length) {
    choices = [];
    let from = open + 1;
    for (const comma of [...commas, close]) { choices.push(text.slice(from, comma)); from = comma + 1; }
  } else if (range && typeof range[1] === typeof range[2]) {
    const numeric = /^-?\d+$/.test(range[1]!);
    if (numeric === /^-?\d+$/.test(range[2]!)) {
      const start = numeric ? Number(range[1]) : range[1]!.codePointAt(0)!;
      const end = numeric ? Number(range[2]) : range[2]!.codePointAt(0)!;
      const step = Math.abs(Number(range[3] ?? 1)) || 1;
      choices = [];
      for (let n = start; choices.length < 32 && (start <= end ? n <= end : n >= end); n += start <= end ? step : -step) {
        choices.push(numeric ? String(n) : String.fromCodePoint(n));
      }
    }
  }
  if (!choices) return [text];
  return choices.flatMap((choice) => braceExpand(text.slice(0, open) + choice + text.slice(close + 1))).slice(0, 32);
}

/** A word with `~`, `$HOME`, `$PWD` and the line's own assignments expanded; an unknown variable stays literal. */
function expandWord(text: string, dir: string, vars: ReadonlyMap<string, string>): string {
  const value = (name: string) => vars.get(name) ?? (name === "HOME" ? os.homedir() : name === "PWD" ? dir : undefined);
  return text
    .replace(/^~(?=$|\/)/, os.homedir())
    .replace(/\$\{([A-Za-z_]\w*)(?::-?([^}]*))?\}|\$([A-Za-z_]\w*)/g, (whole, braced?: string, fallback?: string, bare?: string) => {
      const found = value((braced ?? bare)!);
      return found !== undefined && found !== "" ? found : fallback !== undefined ? fallback : whole;
    });
}

/** The words one written word runs as: brace expansion over its unquoted pieces, variables over the rest. */
function expandParts(parts: WordPart[], dir: string, vars: ReadonlyMap<string, string>, braces: boolean): string[] {
  if (!braces || parts.some((part) => !part.expand)) {
    return [parts.map((part) => (part.expand ? expandWord(part.text, dir, vars) : part.text)).join("")];
  }
  return braceExpand(parts.map((part) => part.text).join("")).map((word) => expandWord(word, dir, vars));
}

/** The body of an ANSI-C `$'…'` string, its escapes read. */
function ansiC(body: string): string {
  return body.replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|.)/g, (whole, escape: string) => {
    if (escape.startsWith("x")) return String.fromCodePoint(parseInt(escape.slice(1), 16));
    if (/^[0-7]+$/.test(escape)) return String.fromCodePoint(parseInt(escape, 8));
    return { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", f: "\f", v: "\v", e: "\x1b" }[escape] ?? escape;
  });
}

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, each
 * command's directory after the `cd`s before it (a subshell's `cd` kept inside it), its words expanded as the shell
 * expands them, and the commands it runs inside itself — `sh -c`, `eval`, `env -S`, `$(…)`, backticks, process
 * substitution, an unquoted heredoc's substitutions — read as commands of their own.
 */
export function segments(command: string, cwd: string, depth = 0): Segment[] {
  const out: Segment[] = [];
  const vars = new Map<string, string>();
  const nested: { command: string; dir: string }[] = [];
  let dir: string = cwd, words: string[] = [], writes: string[] = [], parts: WordPart[] = [], quoted = false, redirect = false, input = false;
  let heredocs: { tag: string; quoted: boolean }[] = [];
  const subshells: string[] = [];
  const append = (text: string, expand: boolean) => {
    const last = parts.at(-1);
    if (last && last.expand === expand) last.text += text;
    else if (text) parts.push({ text, expand });
  };
  const wordText = () => parts.map((part) => part.text).join("");
  const endWord = () => {
    if (parts.length || quoted) {
      const assignment = /^[A-Za-z_]\w*=/.test(wordText())
        && words.every((word) => /^[A-Za-z_]\w*=/.test(word) || /^(?:export|local|declare|readonly|typeset|env|sudo)$/.test(path.basename(word)));
      const expanded = expandParts(parts, dir, vars, !assignment);
      if (redirect) { writes.push(...expanded); redirect = false; }
      else if (input) input = false;
      else words.push(...expanded);
    }
    parts = []; quoted = false;
  };
  const endSegment = () => {
    endWord();
    const raw = words;
    // A command string a wrapper carries: `env -S '…'`, `flock lock -c '…'`, `su -c '…'`.
    const verb = path.basename(raw[0] ?? "");
    for (let at = 1; at < raw.length; at++) {
      const word = raw[at]!;
      if (verb === "env" && (word === "-S" || word === "--split-string") && raw[at + 1]) nested.push({ command: raw[at + 1]!, dir });
      else if (verb === "env" && word.startsWith("--split-string=")) nested.push({ command: word.slice(15), dir });
      else if (verb === "env" && /^-S./.test(word)) nested.push({ command: word.slice(2), dir });
      else if ((verb === "flock" || verb === "runuser" || verb === "su") && (word === "-c" || word === "--command") && raw[at + 1]) nested.push({ command: raw[at + 1]!, dir });
      else if ((verb === "flock" || verb === "runuser" || verb === "su") && word.startsWith("--command=")) nested.push({ command: word.slice(10), dir });
    }
    words = simple(words);
    const run = path.basename(words[0] ?? "");
    if (/^(?:sh|bash|zsh|dash|ksh|ash)$/.test(run)) {
      for (let at = 1; at < words.length; at++) {
        const word = words[at]!;
        if (/^-[a-zA-Z]*c$/.test(word) && words[at + 1]) { nested.push({ command: words[at + 1]!, dir }); break; }
        if (/^-c./.test(word)) { nested.push({ command: word.slice(2), dir }); break; }
        if (!word.startsWith("-")) break;
      }
    } else if (run === "eval" && words.length > 1) {
      nested.push({ command: words.slice(1).join(" "), dir });
    } else if (run === "watch" && words.length === 2 && words[1]!.includes(" ")) {
      nested.push({ command: words[1]!, dir });
    }
    // An assignment-only command (or `export x=…`) is what later words expand against.
    const assigned = raw[0] && /^(?:export|local|declare|readonly|typeset)$/.test(path.basename(raw[0])) ? raw.slice(1) : raw;
    if (assigned.length && assigned.every((word) => /^[A-Za-z_]\w*=/.test(word))) {
      for (const word of assigned) vars.set(word.slice(0, word.indexOf("=")), word.slice(word.indexOf("=") + 1));
    }
    if (words.length || writes.length) out.push({ words, dir, writes });
    if (words[0] === "cd") {
      let operand: string | undefined;
      for (let at = 1; at < words.length; at++) {
        if (words[at] === "--") { operand = words[at + 1]; break; }
        if (/^-[LPe@]+$/.test(words[at]!)) continue;
        operand = words[at];
        break;
      }
      const target = operand === undefined ? os.homedir() : operand;
      if (!/[$`]/.test(target) && target !== "-") dir = path.resolve(dir, target);
    }
    words = []; writes = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (c === "\\" && i + 1 < command.length) { append(command[++i]!, false); continue; }
    if (c === "$" && command[i + 1] === "'") {
      const close = endOfSingle(command, i + 1);
      append(ansiC(command.slice(i + 2, close)), false);
      quoted = true;
      i = close;
      continue;
    }
    if (c === "'" || c === '"' || (c === "$" && command[i + 1] === '"')) {
      const quote = c === "'" ? "'" : '"';
      const start = c === "$" ? i + 1 : i;
      const close = quote === "'" ? endOfSingle(command, start) : endOfDouble(command, start);
      const body = command.slice(start + 1, close);
      if (quote === "'") append(body, false);
      else {
        substitutions(body, dir, nested);
        for (let at = 0; at < body.length; at++) {
          if (body[at] === "\\" && /["\\$`]/.test(body[at + 1] ?? "")) append(body[++at]!, false);
          else append(body[at]!, true);
        }
      }
      quoted = true;
      i = close;
      continue;
    }
    if (c === "`" || (c === "$" && command[i + 1] === "(")) {
      const close = c === "`" ? endOfBackticks(command, i) : endOfSubstitution(command, i + 1);
      substitutions(command.slice(i, close + 1), dir, nested);
      append(command.slice(i, close + 1), false);
      i = close;
      continue;
    }
    if ((c === ">" || c === "<") && command[i + 1] === "(") {
      const close = endOfSubstitution(command, i + 1);
      nested.push({ command: command.slice(i + 2, close), dir });
      append(command.slice(i, close + 1), false);
      quoted = true;
      i = close;
      continue;
    }
    if (c === "<" && command[i + 1] === "<" && command[i + 2] === "<") {
      if (/^\d+$/.test(wordText())) parts = [];
      endWord();
      i += 2;
      input = true;
      continue;
    }
    if (c === "<" && command[i + 1] !== "<") {
      if (/^\d+$/.test(wordText())) parts = [];
      endWord();
      if (command[i + 1] === ">") { i++; redirect = true; }
      else input = true;
      continue;
    }
    if (c === "<" && command[i + 1] === "<" && command[i + 2] !== "<") {
      endWord();
      const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(command.slice(i));
      if (tag) { heredocs.push({ tag: tag[2]!, quoted: tag[1] !== "" }); i += tag[0].length - 1; }
      continue;
    }
    if (c === ">") {
      if (/^\d+$/.test(wordText()) || wordText() === "&") parts = [];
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
        for (const heredoc of heredocs) {
          const end = endOfHeredoc(command, i + 1, heredoc.tag);
          if (!heredoc.quoted) substitutions(command.slice(i + 1, end), dir, nested);
          i = end;
        }
        heredocs = [];
      }
      continue;
    }
    if (c === "(" && !parts.length && !quoted) { endSegment(); subshells.push(dir); continue; }
    if (c === ")" && subshells.length) { endSegment(); dir = subshells.pop()!; continue; }
    if (c === " " || c === "\t") { endWord(); continue; }
    if (c === "#" && !parts.length && !quoted && !redirect) {
      while (i + 1 < command.length && command[i + 1] !== "\n") i++;
      continue;
    }
    append(c, true);
  }
  endSegment();
  if (depth < 4) for (const inner of nested) out.push(...segments(inner.command, inner.dir, depth + 1));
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

/** A verb's arguments read as getopt reads them: the operands, and each option's values (true for a flag). */
function parseArgs(args: string[], valueLetters: string, valueLongs: readonly string[] = []) {
  const operands: string[] = [];
  const options = new Map<string, (string | true)[]>();
  const record = (name: string, value: string | true) => options.set(name, [...(options.get(name) ?? []), value]);
  let plain = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (plain || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { plain = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) record(name, word.slice(eq + 1));
      else if (valueLongs.includes(name) && args[at + 1] !== undefined) record(name, args[++at]!);
      else record(name, true);
      continue;
    }
    for (let i = 1; i < word.length; i++) {
      const letter = word[i]!;
      if (valueLetters.includes(letter)) {
        record(letter, i + 1 < word.length ? word.slice(i + 1) : (args[++at] ?? ""));
        break;
      }
      record(letter, true);
    }
  }
  const values = (name: string) => (options.get(name) ?? []).filter((value): value is string => typeof value === "string");
  return { operands, options, values, has: (name: string) => options.has(name) };
}

/** What one verb does to files: the paths it writes and the paths it deletes, as written. */
interface Effect { writes?: string[]; deletes?: string[] }

/** A destination that is another machine's, not a local file. */
const remote = (word: string) => /^[^\s/:@]+@[^\s/:]+:/.test(word) || /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(word);

/**
 * The copy-shaped verbs: sources first, the destination last (or a `-t` directory each source lands in). `mv` also
 * deletes its sources; `ln` with one operand links it under its own name here.
 */
const copyShaped = (valueLetters: string, valueLongs: readonly string[], opts: { moves?: boolean; links?: boolean; remoteOk?: boolean } = {}) =>
  (args: string[]): Effect => {
    const { operands, values } = parseArgs(args, valueLetters, valueLongs);
    const into = values("t")[0] ?? values("target-directory")[0];
    if (into !== undefined) {
      const writes = operands.map((source) => path.join(into, path.basename(source)));
      return { writes, deletes: opts.moves ? operands : [] };
    }
    if (operands.length < 2) return { writes: opts.links && operands.length === 1 ? [path.basename(operands[0]!)] : [] };
    const destination = operands.at(-1)!;
    const sources = operands.slice(0, -1);
    return {
      writes: opts.remoteOk && remote(destination) ? [] : [destination],
      deletes: opts.moves ? sources : [],
    };
  };

/** A verb that writes (or deletes) each of its operands. */
const eachOperand = (valueLetters: string, valueLongs: readonly string[] = [], kind: "writes" | "deletes" | "both" = "writes") =>
  (args: string[]): Effect => {
    const { operands } = parseArgs(args, valueLetters, valueLongs);
    return {
      writes: kind === "deletes" ? [] : operands,
      deletes: kind === "writes" ? [] : operands,
    };
  };

/** The file name a download lands under when no output name is given. */
const downloadName = (args: string[], valueLetters: string, valueLongs: readonly string[]) => {
  const { operands } = parseArgs(args, valueLetters, valueLongs);
  const url = operands.find((word) => /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(word));
  let name = "";
  try { name = url ? path.posix.basename(new URL(url).pathname) : ""; } catch { /* not a URL a download names a file from */ }
  return name && name !== "/" ? name : undefined;
};

/**
 * Every verb whose file effects the guard counts, by the shape of its arguments: the whole family in one table, so a
 * write or a delete is counted however it is spelled. A verb not here writes only through its redirections.
 */
const EFFECTS: Record<string, (args: string[]) => Effect> = {
  tee: eachOperand(""),
  cp: copyShaped("tS", ["target-directory", "suffix"]),
  mv: copyShaped("tS", ["target-directory", "suffix"], { moves: true }),
  ln: copyShaped("tS", ["target-directory", "suffix"], { links: true }),
  install: (args) => {
    const { has } = parseArgs(args, "mogSt", ["mode", "owner", "group", "suffix", "target-directory"]);
    return has("d") || has("directory")
      ? eachOperand("mogSt", ["mode", "owner", "group", "suffix", "target-directory"])(args)
      : copyShaped("mogSt", ["mode", "owner", "group", "suffix", "target-directory"])(args);
  },
  rsync: copyShaped("e", ["exclude", "include", "files-from", "rsync-path", "timeout", "port", "out-format"], { remoteOk: true }),
  scp: copyShaped("PFlco", [], { remoteOk: true }),
  touch: eachOperand("drt", ["date", "reference", "time"]),
  sponge: eachOperand(""),
  mkdir: eachOperand("m", ["mode"]),
  truncate: eachOperand("sr", ["size", "reference"], "both"),
  rm: eachOperand("", [], "deletes"),
  unlink: eachOperand("", [], "deletes"),
  rmdir: eachOperand("", [], "deletes"),
  shred: eachOperand("ns", ["iterations", "size"], "deletes"),
  srm: eachOperand("", [], "deletes"),
  dd: (args) => ({ writes: args.filter((word) => word.startsWith("of=")).map((word) => word.slice(3)) }),
  patch: (args) => {
    const { operands, values } = parseArgs(args, "odpirBVzFD", ["output", "directory", "strip", "input", "reject-file", "prefix", "version-control", "suffix", "fuzz", "define"]);
    const target = values("o")[0] ?? values("output")[0] ?? operands[0];
    const into = values("d")[0] ?? values("directory")[0];
    return { writes: target ? [into ? path.join(into, target) : target] : [] };
  },
  curl: (args) => {
    const { values, has } = parseArgs(args, "oHduAeXFTEK", ["output", "header", "data", "data-raw", "data-binary", "user", "user-agent", "referer", "request", "form", "upload-file", "cert", "config", "output-dir"]);
    const into = values("output-dir")[0];
    const named = [...values("o"), ...values("output")].filter((name) => name !== "-");
    if ((has("O") || has("remote-name")) && !named.length) {
      const name = downloadName(args, "oHduAeXFTEK", ["output", "header", "data", "user", "user-agent", "referer", "request", "form", "upload-file", "cert", "config", "output-dir"]);
      if (name) named.push(name);
    }
    return { writes: named.map((name) => (into ? path.join(into, name) : name)) };
  },
  wget: (args) => {
    const longs = ["output-document", "directory-prefix", "append-output", "output-file", "execute"];
    const { values, has } = parseArgs(args, "OPaoe", longs);
    const logs = [...values("a"), ...values("append-output"), ...values("o"), ...values("output-file")];
    const named = [...values("O"), ...values("output-document")].filter((name) => name !== "-");
    if (!named.length && !has("spider") && !values("O").length && !values("output-document").length) {
      const name = downloadName(args, "OPaoe", longs);
      if (name) named.push(name);
    }
    const into = values("P")[0] ?? values("directory-prefix")[0];
    return { writes: [...named.map((name) => (into ? path.join(into, name) : name)), ...logs] };
  },
  tar: (args) => {
    const { operands, values, has } = parseArgs(args, "fCbT", ["file", "directory", "blocking-factor", "files-from"]);
    const extracting = has("x") || has("extract") || has("get")
      || (/^[a-zA-Z]+$/.test(args[0] ?? "") && args[0]!.includes("x"));
    if (!extracting) return {};
    const into = values("C")[0] ?? values("directory")[0] ?? ".";
    return { writes: operands.length ? operands.map((member) => path.join(into, member)) : [into] };
  },
  unzip: (args) => {
    const { operands, values } = parseArgs(args, "dP", []);
    const into = values("d")[0] ?? ".";
    const members = operands.slice(1);
    return { writes: members.length ? members.map((member) => path.join(into, member)) : [into] };
  },
  "7z": (args) => {
    if (args[0] !== "x" && args[0] !== "e") return {};
    const into = args.find((word) => /^-o./.test(word))?.slice(2) ?? ".";
    const members = args.slice(1).filter((word) => !word.startsWith("-")).slice(1);
    return { writes: members.length ? members.map((member) => path.join(into, member)) : [into] };
  },
  sed: (args) => inPlaceEdit(args, "ef", ["expression", "file"]),
  perl: (args) => inPlaceEdit(args, "e", []),
  find: (args) => {
    const roots: string[] = [];
    for (const word of args) {
      if (word.startsWith("-") || word === "(" || word === "!" || word === ",") break;
      roots.push(word);
    }
    const deleting = args.some((word, at) =>
      word === "-delete"
      || ((word === "-exec" || word === "-execdir") && /^(?:rm|rmdir|unlink|shred|srm)$/.test(path.basename(args[at + 1] ?? ""))));
    return deleting ? { deletes: roots.length ? roots : ["."] } : {};
  },
  git: (args) => {
    let at = 0, base = ".";
    for (; args[at]?.startsWith("-"); at++) {
      if (args[at] === "-C" && args[at + 1]) base = path.join(base, args[++at]!);
      else if (args[at] === "-c") at++;
    }
    const join = (targets: string[]) => targets.map((target) => path.join(base, target));
    if (args[at] === "rm") return { deletes: join(parseArgs(args.slice(at + 1), "").operands) };
    if (args[at] === "clean") {
      const { operands, has } = parseArgs(args.slice(at + 1), "e", ["exclude"]);
      if (has("n") || has("dry-run")) return {};
      return { deletes: join(operands.length ? operands : ["."]) };
    }
    return {};
  },
};
EFFECTS["7za"] = EFFECTS["7z"]!;

/** `sed -i` / `perl -i`: the operands are the files, past the script operand when no `-e`/`-f` carries it. */
function inPlaceEdit(args: string[], valueLetters: string, valueLongs: readonly string[]): Effect {
  if (!args.some(inPlace)) return {};
  const { operands, has } = parseArgs(args, valueLetters, valueLongs);
  const scripted = has("e") || has("f") || has("expression") || has("file");
  const files = operands.filter(Boolean);
  return { writes: scripted ? files : files.slice(1) };
}

/** The files a shell command line writes: redirect targets and every write verb's targets, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) =>
    [...writes, ...(verb ? EFFECTS[verb]?.(rest).writes ?? [] : [])]
      .filter((target) => target && !/^[<>]\(/.test(target))
      .map((target) => path.resolve(dir, target)));
}

/** The files a shell command line deletes: every delete verb's operands, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir }) =>
    (verb ? EFFECTS[verb]?.(rest).deletes ?? [] : []).filter(Boolean).map((target) => path.resolve(dir, target)));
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
