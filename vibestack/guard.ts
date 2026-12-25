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
  env: { options: true, values: new Set(["--unset", "--chdir", "--split-string", "--argv0"]), letters: "uCS" },
  sudo: { options: true, values: new Set(["--user", "--group", "--prompt", "--host", "--chdir", "--other-user", "--role", "--type", "--close-from", "--command-timeout"]), letters: "ugphCUrtDT" },
  nice: { options: true, values: new Set(["--adjustment"]), letters: "n" },
  exec: { options: true, values: new Set(), letters: "a" },
  time: { options: true, values: new Set(["--format", "--forma", "--form", "--for", "--fo", "--f", "--output", "--outpu", "--outp", "--out", "--ou", "--o"]), letters: "fo" },
  ...Object.fromEntries(["command", "builtin", "nohup"].map((name) => [name, { options: true, values: new Set<string>(), letters: "" }])),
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

const ANVI_WRAPPER_LONGS: Record<string, string[]> = {
  env: ["ignore-environment", "null", "unset", "chdir", "split-string", "block-signal", "default-signal", "ignore-signal", "list-signal-handling", "debug", "help", "version", "argv0"],
  sudo: ["askpass", "background", "bell", "chdir", "chroot", "close-from", "command-timeout", "edit", "group", "help", "host", "list", "login", "non-interactive", "other-user", "preserve-env", "preserve-groups", "prompt", "remove-timestamp", "reset-timestamp", "role", "set-home", "shell", "stdin", "type", "user", "validate", "version"],
  nice: ["adjustment", "help", "version"],
  nohup: ["help", "version"],
};

const anviLong = (name: string, longs: string[]): string | undefined => {
  if (longs.includes(name)) return name;
  const matches = longs.filter((long) => long.startsWith(name));
  return matches.length === 1 ? matches[0] : undefined;
};

const OLD_UNSET = "\u0000unset";
const OLD_EMPTY = "\u0000empty";
interface TildeState { oldDir: string; oldKnown: boolean; oldExported: boolean; oldPlaced: boolean; pwd: string | undefined; pwdKnown: boolean; here: string }
const defaultTilde = (): TildeState => ({ oldDir: "", oldKnown: false, oldExported: true, oldPlaced: false, pwd: undefined, pwdKnown: true, here: "" });
const exportedTilde = (tilde: TildeState): TildeState => tilde.oldExported
  ? { ...tilde, pwd: undefined, pwdKnown: true }
  : { oldDir: OLD_UNSET, oldKnown: true, oldExported: false, oldPlaced: false, pwd: undefined, pwdKnown: true, here: tilde.here };
const unsetTilde = (tilde: TildeState): TildeState => ({ oldDir: OLD_UNSET, oldKnown: true, oldExported: false, oldPlaced: false, pwd: undefined, pwdKnown: true, here: tilde.here });
const expandTilde = (target: string, tilde: TildeState, dir: string): { path: string; shell: boolean } | undefined => {
  if (target === "~-" || target.startsWith("~-/")) {
    if (!tilde.oldKnown) return undefined;
    if (tilde.oldDir === OLD_UNSET) return { path: target, shell: false };
    if (tilde.oldDir === OLD_EMPTY) return { path: target.slice(2) || "/", shell: true };
    return { path: (tilde.oldPlaced && tilde.oldDir === "" ? "." : tilde.oldDir) + target.slice(2), shell: tilde.oldPlaced || path.isAbsolute(tilde.oldDir) };
  }
  if (target === "~+" || target.startsWith("~+/")) {
    if (!tilde.pwdKnown) return undefined;
    if (tilde.pwd === undefined) return { path: (dir === "" ? "." : dir) + target.slice(2), shell: true };
    if (tilde.pwd === "") return { path: target.slice(2) || "/", shell: true };
    return { path: tilde.pwd + target.slice(2), shell: path.isAbsolute(tilde.pwd) };
  }
  return { path: target, shell: false };
};

const anviLiteral = (target: string | undefined): boolean =>
  !!target && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/[$`*?{}[\]]/.test(target) && (!/^~[^/]/.test(target) || /^~[-+](?:$|\/)/.test(target)) && target !== "-" && !/^\/(?:dev\/(?:null|stdout|stderr|tty|fd\/\d+)|proc\/self\/fd\/\d+)$/.test(target);

const anviCounted = (target: string | undefined): string | undefined => {
  if (anviLiteral(target)) return target;
  if (target === undefined || (/^~[^/]/.test(target) && !/^~[-+](?:$|\/)/.test(target)) || /^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^\/(?:dev|proc)(?:\/|$)/.test(target)) return undefined;
  const at = target.search(/[$`*?{}[\]]/);
  if (at === -1) return undefined;
  const slash = target.lastIndexOf("/", at);
  if (slash === -1) return undefined;
  const dir = target.slice(0, slash) || "/";
  return anviLiteral(dir) ? dir : undefined;
};

const anviPlace = (dir: string | undefined, target: string, tilde: TildeState = defaultTilde()): string | undefined => {
  if (/^~[-+](?:$|\/)/.test(target)) {
    const expanded = expandTilde(target, tilde, tilde.here);
    if (expanded === undefined || expanded.path === "") return undefined;
    return expanded.shell || path.isAbsolute(expanded.path) ? expanded.path : dir === undefined ? undefined : path.resolve(dir, expanded.path);
  }
  const cleaned = target.replace(/^~(?=$|\/)/, os.homedir());
  return path.isAbsolute(cleaned) ? cleaned : dir === undefined ? undefined : path.resolve(dir, cleaned);
};

const anviChdir = (dir: string | undefined, value: string | undefined, tilde: TildeState = defaultTilde()): string | undefined => {
  if (value === undefined || value === "" || /[$`*?{}[\]]/.test(value) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) return undefined;
  return anviPlace(dir, value, tilde);
};

const anviWrapperChdir = (head: string, word: string, next: string | undefined, wrapper: { values: Set<string>; letters: string }): { value: string | undefined; consumed: boolean } | undefined => {
  if (head !== "env" && head !== "sudo") return undefined;
  const long = /^--(ch|chd|chdi|chdir)(?:=(.*))?$/.exec(word);
  if (long && (head === "env" || long[1] !== "ch")) return long[2] !== undefined ? { value: long[2], consumed: false } : { value: next, consumed: true };
  if (!/^-[^-]/.test(word)) return undefined;
  const letter = head === "env" ? "C" : "D";
  for (let i = 1; i < word.length; i++) {
    if (word[i] === letter) return i + 1 < word.length ? { value: word.slice(i + 1), consumed: false } : { value: next, consumed: true };
    if (wrapper.letters.includes(word[i]!)) return undefined;
  }
  return undefined;
};

function timeRun(words: string[]): { target?: string; at: number; stopped: boolean } {
  let target: string | undefined;
  let at = 1;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (/^[A-Za-z_]\w*=/.test(word)) continue;
    if (!word.startsWith("-") || word === "-") break;
    if (word === "--") { at++; break; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      const matches = ["append", "format", "output", "portability", "verbose", "help", "version"].filter((option) => option.startsWith(name));
      if (matches.length !== 1) continue;
      const option = matches[0]!;
      if (option === "help" || option === "version") return { at: words.length, stopped: true };
      if (option === "format" || option === "output") {
        const value = eq === -1 ? words[++at] : word.slice(eq + 1);
        if (value === undefined) return { at: words.length, stopped: true };
        if (option === "output") target = value;
      }
      continue;
    }
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter !== "f" && letter !== "o") continue;
      const rest = word.slice(j + 1);
      const value = rest ? rest.replace(/^=/, "") : words[++at];
      if (value === undefined) return { at: words.length, stopped: true };
      if (letter === "o") target = value;
      break;
    }
  }
  const counted = anviCounted(target);
  return { target: counted ? counted.replace(/^~(?=$|\/)/, os.homedir()) : undefined, at, stopped: false };
}

const splitStringWords = (value: string): string[] => {
  const inner: string[] = [];
  let current = "", quote = "", started = false;
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) { if (c === quote) quote = ""; else current += c; }
    else if (c === "#" && !started) { while (i + 1 < value.length && value[i + 1] !== "\n") i++; }
    else if (c === "'" || c === '"') { quote = c; started = true; }
    else if (c === "\\" && i + 1 < value.length) { current += value[++i]; started = true; }
    else if (/\s/.test(c)) { if (started) inner.push(current); current = ""; started = false; }
    else { current += c; started = true; }
  }
  if (started) inner.push(current);
  return inner;
};

function frontTimeWrites(words: string[], dir: string | undefined, tilde: TildeState = defaultTilde()): string[] {
  const targets: string[] = [];
  let at = 0, currentDir = dir;
  for (;;) {
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { at++; continue; }
    const name = path.basename(words[at] ?? "");
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name]! : undefined;
    if (!wrapper || words[at] === "") break;
    if (name === "env") {
      let split: string | undefined, splitAt = -1, movedDir = currentDir;
      for (let i = at + 1; i < words.length; i++) {
        const word = words[i]!;
        if (/^[A-Za-z_]\w*=/.test(word)) continue;
        if (!word.startsWith("-") || word === "-" || word === "--") break;
        const moved = anviWrapperChdir("env", word, words[i + 1], wrapper);
        if (moved) { movedDir = anviChdir(currentDir, moved.value, tilde); if (moved.consumed) i++; continue; }
        const attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
        if (attached !== undefined) { split = attached; splitAt = i + 1; break; }
        if (/^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word)) { split = words[i + 1]; splitAt = i + 2; break; }
        if (/^-[^-]/.test(word)) {
          let done = false;
          for (let j = 1; j < word.length; j++) {
            if (word[j] === "S") { split = j + 1 < word.length ? word.slice(j + 1) : words[i + 1]; splitAt = j + 1 < word.length ? i + 1 : i + 2; done = true; break; }
            if (word[j] === "u" || word[j] === "C") { done = true; break; }
          }
          if (done) break;
        }
        if (takesValue(word, wrapper) || /^--(?:u|un|uns|unse|unset)$/.test(word)) i++;
      }
      if (split !== undefined) {
        const inner = splitStringWords(split);
        if (inner[0] === "") return targets;
        return [...targets, ...frontTimeWrites([...words.slice(0, at), ...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)], movedDir, tilde)];
      }
    }
    if (name === "time") {
      const run = timeRun(words.slice(at));
      if (run.stopped || !words[at + run.at]) break;
      if (run.target) { const placed = anviPlace(currentDir, run.target, tilde); if (placed !== undefined) targets.push(placed); }
      at += run.at;
      continue;
    }
    let lookup = false;
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      if (word.startsWith("--") && ANVI_WRAPPER_LONGS[name]) {
        const eq = word.indexOf("=");
        const long = anviLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ANVI_WRAPPER_LONGS[name]!);
        if (long === undefined || ["help", "version", "list", "edit", "remove-timestamp", "reset-timestamp", "chroot"].includes(long)) { lookup = true; break; }
      }
      if (name === "command" && /^-[a-zA-Z]*[vV]/.test(word)) { lookup = true; break; }
      const moved = anviWrapperChdir(name, word, words[at + 1], wrapper);
      if (moved) { currentDir = anviChdir(currentDir, moved.value, tilde); if (moved.consumed) at++; continue; }
      if (takesValue(word, wrapper)) at++;
    }
    if (lookup) break;
  }
  return targets;
}

/** A simple command as it runs: leading assignments, wrappers such as `sudo`, `/usr/bin/env` and `time -p`, and keywords such as `then` taken off, and a path verb (`/bin/rm`) by its name. */
export function simple(words: string[]): string[] {
  let at = 0;
  for (;;) {
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { at++; continue; }
    const name = path.basename(words[at] ?? "");
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name]! : undefined;
    if (!wrapper) break;
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      if (name === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
      const moved = anviWrapperChdir(name, word, words[at + 1], wrapper);
      if (moved) {
        if (!moved.value) return [];
        if (moved.consumed) at++;
        continue;
      }
      if (name === "time" && /^--(?:h|he|hel|help|vers|versi|versio|version)(?:=|$)/.test(word)) return [];
      if (word.startsWith("--") && ANVI_WRAPPER_LONGS[name]) {
        const eq = word.indexOf("=");
        const long = anviLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ANVI_WRAPPER_LONGS[name]!);
        if (long === undefined || ["help", "version", "list", "edit", "remove-timestamp", "reset-timestamp", "chroot"].includes(long)) return [];
        if (wrapper.values.has(`--${long}`) && eq === -1 && name !== "env") { at++; continue; }
        if (name !== "env") continue;
      }
      if (name === "env") {
        let split: string | undefined, splitAt = -1;
        const attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
        if (attached !== undefined) { split = attached; splitAt = at + 1; }
        else if (/^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word)) { split = words[at + 1]; splitAt = at + 2; }
        else if (/^-[^-]/.test(word)) {
          for (let i = 1; i < word.length; i++) {
            if (word[i] === "C") break;
            if (word[i] === "S") { split = i + 1 < word.length ? word.slice(i + 1) : words[at + 1]; splitAt = i + 1 < word.length ? at + 1 : at + 2; break; }
            if (word[i] === "u") break;
          }
        }
        if (split !== undefined) { const inner = splitStringWords(split); if (inner[0] === "") return []; return simple([...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)]); }
      }
      if (name === "sudo" && /^-[^-]/.test(word)) {
        for (let i = 1; i < word.length; i++) {
          const letter = word[i]!;
          if (letter === "h" || letter === "V" || letter === "l" || letter === "e" || letter === "K") return [];
          if ("ugpCUrtDT".includes(letter)) break;
        }
      }
      if (takesValue(word, wrapper)) at++;
    }
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
const frontRunDir = (words: string[], dir: string, known = true, tilde: TildeState = defaultTilde()): { dir: string; known: boolean } => {
  let at = 0, runDir = dir, runKnown = known;
  for (;;) {
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { at++; continue; }
    const name = path.basename(words[at] ?? "");
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name]! : undefined;
    if (!wrapper) break;
    const entryDir = runDir, entryKnown = runKnown;
    if (name === "env") {
      let split: string | undefined, splitAt = -1, movedDir = entryDir, movedKnown = entryKnown;
      for (let i = at + 1; i < words.length; i++) {
        const word = words[i]!;
        if (/^[A-Za-z_]\w*=/.test(word)) continue;
        if (!word.startsWith("-") || word === "-" || word === "--") break;
        const moved = anviWrapperChdir("env", word, words[i + 1], wrapper);
        if (moved) {
          const next = anviChdir(entryKnown ? entryDir : undefined, moved.value, tilde);
          movedKnown = next !== undefined;
          if (next !== undefined) movedDir = next;
          if (moved.consumed) i++;
          continue;
        }
        const attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
        if (attached !== undefined) { split = attached; splitAt = i + 1; break; }
        if (/^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word)) { split = words[i + 1]; splitAt = i + 2; break; }
        if (/^-[^-]/.test(word)) {
          let done = false;
          for (let j = 1; j < word.length; j++) {
            if (word[j] === "S") { split = j + 1 < word.length ? word.slice(j + 1) : words[i + 1]; splitAt = j + 1 < word.length ? i + 1 : i + 2; done = true; break; }
            if (word[j] === "u" || word[j] === "C") { done = true; break; }
          }
          if (done) break;
        }
        if (takesValue(word, wrapper) || /^--(?:u|un|uns|unse|unset)$/.test(word)) i++;
      }
      if (split !== undefined) {
        const inner = splitStringWords(split);
        if (inner[0] === "") return { dir: movedDir, known: false };
        return frontRunDir([...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)], movedDir, movedKnown, tilde);
      }
    }
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      const moved = anviWrapperChdir(name, word, words[at + 1], wrapper);
      if (moved) {
        const next = anviChdir(entryKnown ? entryDir : undefined, moved.value, tilde);
        runKnown = next !== undefined;
        if (next !== undefined) runDir = next;
        if (moved.consumed) at++;
        continue;
      }
      if (name === "sudo" && (/^--(?:lo|log|logi|login)(?:=|$)/.test(word) || /^-[^-]*i/.test(word) && ![...word.slice(1)].some((letter, i) => letter !== "i" && "ugphCUrtDT".includes(letter) && i < word.indexOf("i")))) runKnown = false;
      if (takesValue(word, wrapper)) at++;
    }
  }
  return { dir: runDir, known: runKnown };
};

export interface Segment { words: string[]; raw: string[]; dir: string; dirKnown: boolean; writes: string[]; runDir: string; runDirKnown: boolean; depth: number; cdpath?: string; cdpathKnown?: boolean; cdpathExported?: boolean; oldDir: string; oldKnown: boolean; oldExported: boolean; oldPlaced: boolean; pwd: string | null; pwdKnown: boolean }

const plainVerbAt = (raw: string[], verbs: string[]): number => {
  let at = 0;
  while (/^[A-Za-z_]\w*=/.test(raw[at] ?? "") || ["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  let timed = true;
  for (;;) {
    const head = path.basename(raw[at] ?? "");
    if (head === "builtin") { at++; while (raw[at] === "--") at++; }
    else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
    else if (head === "time" && timed) { at++; while (raw[at] === "-p") at++; continue; }
    else break;
    timed = false;
  }
  return verbs.includes(raw[at] ?? "") ? at : -1;
};

const dirVerbAt = (raw: string[]): number => plainVerbAt(raw, ["cd", "pushd", "popd", "dirs"]);

interface DirEntry { dir: string; known: boolean }

type DirState = { dir: string; known: boolean; pushed: DirEntry[]; oldDir: string; oldKnown: boolean; oldExported: boolean; oldPlaced: boolean; pwd: string | undefined; pwdKnown: boolean; homeDir: string; homeKnown: boolean; cdpath: string; cdpathKnown: boolean; cdpathExported: boolean };
type CdpathState = { cdpath: string; cdpathKnown: boolean; cdpathExported: boolean };
const defaultCdpath = (): CdpathState => ({ cdpath: process.env.CDPATH ?? "", cdpathKnown: !/[$`*?{}[\]]/.test(process.env.CDPATH ?? ""), cdpathExported: process.env.CDPATH !== undefined });
const exportedCdpath = (env: CdpathState): CdpathState => env.cdpathExported ? { ...env } : { cdpath: "", cdpathKnown: true, cdpathExported: false };

const homeBase = (state: DirState): string | undefined =>
  !state.homeKnown ? undefined : state.homeDir === OLD_UNSET ? os.homedir() : state.homeDir === OLD_EMPTY ? "" : state.homeDir;

const tildeOf = (state: DirState): TildeState => ({ oldDir: state.oldDir, oldKnown: state.oldKnown, oldExported: state.oldExported, oldPlaced: state.oldPlaced, pwd: state.pwd, pwdKnown: state.pwdKnown, here: state.dir });
const expandAssignTilde = (state: DirState, value: string): string | undefined => {
  if (/^~[-+](?:$|\/)/.test(value)) {
    const expanded = expandTilde(value, tildeOf(state), state.dir);
    return expanded === undefined ? undefined : expanded.path;
  }
  const base = homeBase(state);
  if (base === undefined) return /^~(?=$|\/)/.test(value) ? undefined : value;
  return value.replace(/^~(?=$|\/)/, base);
};

const setHome = (state: DirState, value: string | undefined): void => {
  if (value === undefined) { state.homeDir = OLD_UNSET; state.homeKnown = true; return; }
  if (value === "") { state.homeDir = OLD_EMPTY; state.homeKnown = true; return; }
  const target = expandAssignTilde(state, value);
  if (target === undefined || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) { state.homeDir = ""; state.homeKnown = false; }
  else { state.homeDir = target; state.homeKnown = true; }
};

const applyHomeAssign = (state: DirState, word: string): boolean => {
  const found = /^HOME(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!state.homeKnown) return true;
    const base = state.homeDir === OLD_UNSET || state.homeDir === OLD_EMPTY ? "" : state.homeDir;
    const rest = expandAssignTilde(state, found[2]!);
    if (rest === undefined || /[$`*?{}[\]]/.test(found[2]!)) { state.homeDir = ""; state.homeKnown = false; return true; }
    setHome(state, base + rest);
    return true;
  }
  setHome(state, found[2]!);
  return true;
};

const setOld = (state: DirState, value: string | undefined): void => {
  state.oldPlaced = false;
  if (value === undefined) { state.oldDir = OLD_UNSET; state.oldKnown = true; return; }
  if (value === "") { state.oldDir = OLD_EMPTY; state.oldKnown = true; return; }
  const target = expandAssignTilde(state, value);
  if (target === undefined || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) { state.oldDir = ""; state.oldKnown = false; }
  else { state.oldDir = target; state.oldKnown = true; }
};

const applyOldAssign = (state: DirState, word: string, exported?: boolean): boolean => {
  const found = /^OLDPWD(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!state.oldKnown) { if (exported !== undefined) state.oldExported = exported; return true; }
    const base = state.oldDir === OLD_UNSET || state.oldDir === OLD_EMPTY ? "" : state.oldDir;
    const tail = expandAssignTilde(state, found[2]!);
    if (tail === undefined || /[$`*?{}[\]]/.test(found[2]!)) { state.oldDir = ""; state.oldKnown = false; state.oldPlaced = false; }
    else setOld(state, base + tail);
  } else setOld(state, found[2]!);
  if (exported !== undefined) state.oldExported = exported;
  return true;
};

const setPwd = (state: DirState, value: string): void => {
  const target = expandAssignTilde(state, value);
  if (target === undefined || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) { state.pwd = undefined; state.pwdKnown = false; }
  else { state.pwd = target; state.pwdKnown = true; }
};

const applyPwdAssign = (state: DirState, word: string): boolean => {
  const found = /^PWD(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!state.pwdKnown) return true;
    const tail = expandAssignTilde(state, found[2]!);
    if (tail === undefined || /[$`*?{}[\]]/.test(found[2]!)) { state.pwd = undefined; state.pwdKnown = false; }
    else setPwd(state, (state.pwd ?? state.dir) + tail);
    return true;
  }
  setPwd(state, found[2]!);
  return true;
};

const setCdpath = (state: DirState, value: string | undefined): void => {
  if (value === undefined) { state.cdpath = ""; state.cdpathKnown = true; state.cdpathExported = false; return; }
  if (/(?:^|:)~[-+](?:$|\/|:)/.test(value)) {
    const parts: string[] = [];
    for (const entry of value.split(":")) {
      const expanded = expandAssignTilde(state, entry);
      if (expanded === undefined || /[$`*?{}[\]]/.test(entry) || (/^~[^/]/.test(entry) && !/^~[-+](?:$|\/)/.test(entry))) { state.cdpath = ""; state.cdpathKnown = false; return; }
      parts.push(expanded);
    }
    state.cdpath = parts.join(":");
    state.cdpathKnown = true;
    return;
  }
  const base = homeBase(state);
  if (/[$`*?{}[\]]/.test(value) || /(?:^|:)~[^/:]/.test(value) || (base === undefined && /(?:^|:)~(?=$|\/|:)/.test(value))) { state.cdpath = ""; state.cdpathKnown = false; return; }
  state.cdpath = base === undefined ? value : value.replace(/(^|:)~(?=$|\/|:)/g, `$1${base}`);
  state.cdpathKnown = true;
};

const applyCdpathAssign = (state: DirState, word: string): boolean => {
  const found = /^CDPATH(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!state.cdpathKnown) return true;
    const before = state.cdpath;
    setCdpath(state, found[2]!);
    if (state.cdpathKnown) state.cdpath = before + state.cdpath;
    return true;
  }
  setCdpath(state, found[2]!);
  return true;
};

const cdpathTarget = (state: DirState, operand: string, prefix?: CdpathState): DirEntry | undefined | null => {
  if (!operand || operand === "." || operand === ".." || operand.startsWith("/") || operand.startsWith("./") || operand.startsWith("../") || operand.startsWith("~") || /[$`*?{}[\]]/.test(operand)) return null;
  const env = prefix ?? state;
  if (!env.cdpathKnown) return undefined;
  if (!env.cdpath) return null;
  const candidates = [...new Set(env.cdpath.split(":").map((entry) => entry === "" || entry === "." ? operand : path.join(entry, operand)))];
  const resolved = [...new Set(candidates.map((candidate) => path.resolve(state.dir, candidate)))];
  if (resolved.length > 1) return undefined;
  return path.isAbsolute(candidates[0]!) ? { dir: resolved[0]!, known: true } : { dir: state.known ? resolved[0]! : state.dir, known: state.known };
};

const assignOld = (raw: string[], state: DirState): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (at === raw.length) { for (const word of assigns) { applyOldAssign(state, word); applyPwdAssign(state, word); applyHomeAssign(state, word); applyCdpathAssign(state, word); } return; }
  if (assigns.length) return;
  const verbAt = plainVerbAt(raw, ["export", "declare", "typeset", "readonly", "unset", "printf"]);
  if (verbAt === -1) return;
  const verb = raw[verbAt]!;
  const args = raw.slice(verbAt + 1);
  if (verb === "unset") {
    if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
    const names = args.filter((word) => word !== "--" && !/^-[a-zA-Z]+$/.test(word));
    if (names.includes("OLDPWD")) { setOld(state, undefined); state.oldExported = false; }
    if (names.includes("PWD")) { state.pwd = "~+"; state.pwdKnown = true; }
    if (names.includes("HOME")) setHome(state, undefined);
    if (names.includes("CDPATH")) setCdpath(state, undefined);
    return;
  }
  if (verb === "printf") {
    let name: string | undefined, rest: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (word === "-v") { name = args[i + 1]; rest = args.slice(i + 2); break; }
      if (/^-v./.test(word)) { name = word.slice(2); rest = args.slice(i + 1); break; }
      if (word === "--") break;
      if (!word.startsWith("-")) break;
    }
    if ((name !== "OLDPWD" && name !== "PWD" && name !== "HOME" && name !== "CDPATH") || rest.length === 0) return;
    let value = "", next = 1, readable = true;
    for (let i = 0; i < rest[0]!.length; i++) {
      if (rest[0]![i] !== "%") { value += rest[0]![i]; continue; }
      const kind = rest[0]![++i];
      if (kind === "%") value += "%";
      else if (kind === "s") value += rest[next++] ?? "";
      else readable = false;
    }
    if (name === "HOME") { if (readable) setHome(state, value); else { state.homeDir = ""; state.homeKnown = false; } }
    else if (name === "CDPATH") { if (readable) setCdpath(state, value); else { state.cdpath = ""; state.cdpathKnown = false; } }
    else if (name === "PWD") { if (readable) setPwd(state, value); else { state.pwd = undefined; state.pwdKnown = false; } }
    else if (readable) setOld(state, value); else { state.oldDir = ""; state.oldKnown = false; state.oldPlaced = false; }
    return;
  }
  if (args.some((word) => /^[+-][a-zA-Z]*[rpaA]/.test(word))) return;
  if (raw[verbAt] !== "export" && args.some((word) => /^[+-][a-zA-Z]*n/.test(word))) return;
  const unexport = raw[verbAt] === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  const markExport = raw[verbAt] === "export" && !unexport || (raw[verbAt] === "declare" || raw[verbAt] === "typeset") && args.some((word) => /^-[a-zA-Z]*x/.test(word));
  const dropExport = unexport || (raw[verbAt] === "declare" || raw[verbAt] === "typeset") && args.some((word) => /^\+[a-zA-Z]*x/.test(word));
  for (const word of args) { applyOldAssign(state, word, markExport ? true : dropExport ? false : undefined); applyPwdAssign(state, word); applyHomeAssign(state, word); applyCdpathAssign(state, word); }
  const names = args.filter((word) => word !== "--" && !/^[+-][a-zA-Z]+$/.test(word) && !/^[A-Za-z_]\w*\+?=/.test(word));
  if (markExport && (names.includes("CDPATH") || args.some((word) => /^CDPATH\+?=/.test(word)))) state.cdpathExported = true;
  if (dropExport && (names.includes("CDPATH") || args.some((word) => /^CDPATH\+?=/.test(word)))) state.cdpathExported = false;
  if (markExport && names.includes("OLDPWD")) state.oldExported = true;
  if (dropExport && names.includes("OLDPWD")) state.oldExported = false;
};

const prefixOld = (raw: string[], verbAt: number, state: DirState): { home?: { homeDir: string; homeKnown: boolean }; cdpath?: CdpathState; tilde?: TildeState } => {
  const clone = { ...state };
  let home: { homeDir: string; homeKnown: boolean } | undefined, cdpath: CdpathState | undefined, tilde: TildeState | undefined;
  for (const word of raw.slice(0, verbAt)) {
    if (applyOldAssign(clone, word)) tilde = tildeOf(clone);
    if (applyHomeAssign(clone, word)) home = { homeDir: clone.homeDir, homeKnown: clone.homeKnown };
    if (applyCdpathAssign(clone, word)) cdpath = { cdpath: clone.cdpath, cdpathKnown: clone.cdpathKnown, cdpathExported: true };
  }
  return { home, cdpath, tilde };
};

const moveDir = (state: DirState, verb: string, args: string[], strict = false, prefixHome?: { homeDir: string; homeKnown: boolean }, prefixCdpath?: CdpathState, prefixTilde?: TildeState): void => {
  if (verb === "dirs") {
    if (args.includes("-c") && args.every((word) => /^-[clpv]$/.test(word) || /^[+-]\d+$/.test(word))) state.pushed.length = 0;
    return;
  }
  const remember = () => { state.oldDir = state.dir; state.oldKnown = state.known; state.oldPlaced = true; state.pwd = undefined; state.pwdKnown = true; };
  const resolveEntry = (entry: DirEntry): DirEntry | undefined => entry.dir !== "-" ? entry
    : !state.oldKnown ? { dir: state.dir, known: false }
    : state.oldDir === OLD_UNSET ? undefined
    : state.oldDir === OLD_EMPTY ? { dir: state.dir, known: state.known }
    : { dir: state.oldPlaced || path.isAbsolute(state.oldDir) ? state.oldDir : path.resolve(state.dir, state.oldDir), known: state.oldPlaced || path.isAbsolute(state.oldDir) || state.known };
  let operand: string | undefined, noMove = false, dashed = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operand = args[at + 1]; dashed = true; break; }
    if (verb !== "cd" && /^-[LPe@n]+$/.test(word)) { if (word.includes("n")) noMove = true; continue; }
    if (verb === "cd" && /^-[LPe@]+$/.test(word)) continue;
    operand = word;
    break;
  }
  if (!dashed && (operand === "--help" || operand === "--version")) return;
  const indexed = operand !== undefined && /^[+-]\d+$/.test(operand) ? Number(operand) : undefined;
  const drop = (n: number) => { const at = state.pushed.length - n; if (at >= 0 && at < state.pushed.length) state.pushed.splice(at, 1); };
  const dropBottom = (n: number) => { if (n < state.pushed.length) state.pushed.splice(n, 1); };
  if (verb === "popd") {
    if (noMove) {
      if (operand === undefined) state.pushed.pop();
      else if (operand === "+0") drop(1);
      else if (indexed !== undefined && indexed > 0) drop(indexed);
      else if (indexed !== undefined && operand!.startsWith("-")) { const n = Math.abs(indexed); if (n === state.pushed.length) state.pushed.pop(); else dropBottom(n); }
      else { state.known = false; state.pushed.length = 0; }
      return;
    }
    if (operand === undefined || operand === "+0") {
      const top = state.pushed[state.pushed.length - 1];
      const back = top ? resolveEntry(top) : undefined;
      if (back) { state.pushed.pop(); remember(); state.dir = back.dir; state.known = back.known; }
    } else if (indexed !== undefined && indexed > 0) drop(indexed);
    else if (indexed !== undefined && operand!.startsWith("-")) {
      const n = Math.abs(indexed);
      if (n < state.pushed.length) dropBottom(n);
      else if (n === state.pushed.length && state.pushed.length > 0) {
        const back = resolveEntry(state.pushed[state.pushed.length - 1]!);
        if (back) { state.pushed.pop(); remember(); state.dir = back.dir; state.known = back.known; }
      }
    } else { state.known = false; state.pushed.length = 0; }
    return;
  }
  if (verb === "pushd" && indexed !== undefined) {
    const stack: DirEntry[] = [{ dir: state.dir, known: state.known }, ...state.pushed.slice().reverse()];
    if (noMove) {
      const by = operand!.startsWith("+") ? indexed : stack.length - 1 - Math.abs(indexed);
      if (by < 0 || by >= stack.length) return;
      const rotated = [...stack.slice(by), ...stack.slice(0, by)];
      state.pushed.length = 0; state.pushed.push(...rotated.slice(1).reverse());
      return;
    }
    if (!operand!.startsWith("+") && Math.abs(indexed) >= stack.length) return;
    const by = operand!.startsWith("+") ? indexed : stack.length - 1 - Math.abs(indexed);
    if (by < 0 || by >= stack.length) return;
    const rotated = [...stack.slice(by), ...stack.slice(0, by)];
    const landed = resolveEntry(rotated[0]!);
    if (!landed) return;
    remember();
    state.dir = landed.dir; state.known = landed.known;
    state.pushed.length = 0; state.pushed.push(...rotated.slice(1).reverse());
    return;
  }
  if (verb === "pushd" && noMove) {
    if (operand === undefined) return;
    if (operand === "-") { state.pushed.push({ dir: "-", known: true }); return; }
    const viaCdpath = cdpathTarget(state, operand, prefixCdpath);
    if (viaCdpath !== null) { state.pushed.push(viaCdpath ?? { dir: state.dir, known: false }); return; }
    const base = homeBase(state);
    const tildeTarget = /^~[-+](?:$|\/)/.test(operand) ? expandTilde(operand, tildeOf(state), state.dir) : undefined;
    const target = tildeTarget !== undefined ? tildeTarget.path : base === undefined ? operand : operand.replace(/^~(?=$|\/)/, base);
    if (/^~[-+](?:$|\/)/.test(operand) && tildeTarget === undefined) state.pushed.push({ dir: state.dir, known: false });
    else if (/[$`*?{}[\]]/.test(target) || target === "-" || (/^~[^/]/.test(operand) && !/^~[-+](?:$|\/)/.test(operand)) || (base === undefined && /^~(?=$|\/)/.test(operand)) || (strict && operand === "")) state.pushed.push({ dir: state.dir, known: false });
    else if (path.isAbsolute(target)) state.pushed.push({ dir: target, known: true });
    else state.pushed.push({ dir: state.known ? path.resolve(state.dir, target) : state.dir, known: state.known });
    return;
  }
  if (verb === "pushd" && operand === undefined) {
    const top = state.pushed[state.pushed.length - 1];
    const landed = top ? resolveEntry(top) : undefined;
    if (landed) { remember(); state.pushed[state.pushed.length - 1] = { dir: state.dir, known: state.known }; state.dir = landed.dir; state.known = landed.known; }
    return;
  }
  if (operand === "-") {
    const back = prefixTilde ?? tildeOf(state);
    if (!back.oldKnown) { if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known }); remember(); state.known = false; return; }
    if (back.oldDir === OLD_UNSET) return;
    if (back.oldDir === OLD_EMPTY) {
      if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
      remember();
      return;
    }
    if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
    const target = back.oldPlaced || path.isAbsolute(back.oldDir) ? back.oldDir : path.resolve(state.dir, back.oldDir);
    const targetKnown = back.oldPlaced || path.isAbsolute(back.oldDir) || state.known;
    remember();
    state.dir = target; state.known = targetKnown;
    return;
  }
  if (operand !== undefined) {
    const viaCdpath = cdpathTarget(state, operand, prefixCdpath);
    if (viaCdpath !== null) {
      if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
      remember();
      if (viaCdpath) { state.dir = viaCdpath.dir; state.known = viaCdpath.known; } else state.known = false;
      return;
    }
  }
  const homeState = operand === undefined && prefixHome ? { ...state, ...prefixHome } : state;
  if (operand === undefined && homeState.homeKnown && homeState.homeDir === OLD_UNSET) return;
  const base = homeBase(operand === undefined ? homeState : state);
  const tildeTarget = operand !== undefined && /^~[-+](?:$|\/)/.test(operand) ? expandTilde(operand, tildeOf(state), state.dir) : undefined;
  const target = operand === undefined ? base : tildeTarget !== undefined ? tildeTarget.path : base === undefined ? operand : operand.replace(/^~(?=$|\/)/, base);
  if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
  remember();
  if (operand !== undefined && /^~[-+](?:$|\/)/.test(operand) && tildeTarget === undefined) state.known = false;
  else if (target === undefined || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(operand ?? "") && !/^~[-+](?:$|\/)/.test(operand ?? "")) || (base === undefined && /^~(?=$|\/)/.test(operand ?? "")) || (strict && operand === "")) state.known = false;
  else if (target !== "" && path.isAbsolute(target)) { state.dir = target; state.known = true; }
  else if (target !== "" && state.known) state.dir = path.resolve(state.dir, target);
};

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, known = true, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, input = false, heredocs: string[] = [];
  const subshells: Array<{ dir: string; known: boolean; pushed: DirEntry[]; noexec: boolean; oldDir: string; oldKnown: boolean; oldExported: boolean; oldPlaced: boolean; pwd: string | undefined; pwdKnown: boolean; homeDir: string; homeKnown: boolean; cdpath: string; cdpathKnown: boolean; cdpathExported: boolean }> = [];
  let pushed: DirEntry[] = [];
  let noexec = false;
  let oldDir = "", oldKnown = false, oldExported = true, oldPlaced = false;
  let pwd: string | undefined, pwdKnown = true;
  let homeDir = os.homedir(), homeKnown = true;
  let { cdpath, cdpathKnown, cdpathExported } = defaultCdpath();
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else if (input) input = false; else words.push(word);
    }
    word = ""; quoted = false;
  };
  let inertNext = false;
  const endSegment = (inert = false) => {
    const cdpathBefore = { cdpath, cdpathKnown, cdpathExported };
    const tildeBefore = { oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown };
    const segmentTilde: TildeState = { ...tildeBefore, here: dir };
    endWord();
    writes.push(...frontTimeWrites(words, known ? dir : undefined, segmentTilde));
    const raw = words;
    words = simple(words);
    if (words.length || raw.length || writes.length) {
      const run = frontRunDir(raw, dir, known, segmentTilde);
      out.push({ words, raw, dir, dirKnown: known, writes, runDir: run.dir, runDirKnown: run.known, depth: subshells.length, cdpath, cdpathKnown, cdpathExported, oldDir, oldKnown, oldExported, oldPlaced, pwd: pwd ?? null, pwdKnown });
    }
    const setState = anviSetNoexec(raw, noexec);
    if (setState !== undefined) noexec = setState;
    const dirVerb = dirVerbAt(raw);
    if (!noexec && dirVerb !== -1 && raw[dirVerb] === words[0]) {
      const state = { dir, known, pushed, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown, homeDir, homeKnown, cdpath, cdpathKnown, cdpathExported };
      const prefix = prefixOld(raw, dirVerb, state);
      moveDir(state, words[0]!, words.slice(1), false, prefix.home, prefix.cdpath, prefix.tilde);
      dir = state.dir; known = state.known; oldDir = state.oldDir; oldKnown = state.oldKnown; oldExported = state.oldExported; oldPlaced = state.oldPlaced; pwd = state.pwd; pwdKnown = state.pwdKnown;
    } else if (!noexec) {
      const state = { dir, known, pushed, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown, homeDir, homeKnown, cdpath, cdpathKnown, cdpathExported };
      assignOld(raw, state);
      oldDir = state.oldDir; oldKnown = state.oldKnown; oldExported = state.oldExported; oldPlaced = state.oldPlaced; pwd = state.pwd; pwdKnown = state.pwdKnown; homeDir = state.homeDir; homeKnown = state.homeKnown;
      cdpath = state.cdpath; cdpathKnown = state.cdpathKnown; cdpathExported = state.cdpathExported;
    }
    if (inert || inertNext) { ({ cdpath, cdpathKnown, cdpathExported } = cdpathBefore); ({ oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown } = tildeBefore); }
    inertNext = false;
    words = []; writes = []; input = false;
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
      if (/^\d+$/.test(word) || /^\{\w+\}$/.test(word)) word = "";
      endWord();
      const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(command.slice(i));
      if (tag) { heredocs.push(tag[2]!); i += tag[0].length - 1; }
      continue;
    }
    if (c === "<") {
      if (/^\d+$/.test(word) || /^\{\w+\}$/.test(word)) word = "";
      endWord();
      if (command[i + 1] === ">") { i++; redirect = true; continue; }
      if (command[i + 1] === "&") {
        let at = i + 2;
        while (/[\d-]/.test(command[at] ?? "")) at++;
        i = at - 1;
        continue;
      }
      if (command[i + 1] === "<") i += 2;
      input = true;
      continue;
    }
    if (c === ">") {
      if (/^\d+$/.test(word) || word === "&" || /^\{\w+\}$/.test(word)) word = "";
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
      endSegment((c === "|" && command[i + 1] !== "|") || (c === "&" && command[i + 1] !== "&"));
      if (c === "|" && command[i + 1] !== "|") inertNext = true;
      if (c === "&" && command[i + 1] === "&") i++;
      if (c === "|" && (command[i + 1] === "|" || command[i + 1] === "&")) i++;
      if (c === "\n" && heredocs.length) {
        for (const tag of heredocs) i = endOfHeredoc(command, i + 1, tag);
        heredocs = [];
      }
      continue;
    }
    if (c === "(" && word === "" && !quoted) { endSegment(); subshells.push({ dir, known, pushed: pushed.slice(), noexec, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown, homeDir, homeKnown, cdpath, cdpathKnown, cdpathExported }); continue; }
    if (c === ")" && subshells.length) { endSegment(); ({ dir, known, pushed, noexec, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown, homeDir, homeKnown, cdpath, cdpathKnown, cdpathExported } = subshells.pop()!); continue; }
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

interface AnviSpec {
  out: string[];
  short: string;
  values: string[];
  valueShorts: string;
}

const ANVI: Record<string, AnviSpec> = Object.assign(Object.create(null), {
  "anvi-analyze-synteny": {"out":["--output-file"],"short":"o","values":["--annotation-source","--genome-names","--genomes-storage","--ngram-source","--ngram-window-range","--pan-db"],"valueShorts":"Ggnp"},
  "anvi-compute-functional-enrichment-across-genomes": {"out":["--functional-occurrence-table-output","--output-file"],"short":"Fo","values":["--annotation-source","--external-genomes","--genomes-storage","--groups-txt","--internal-genomes","--qlambda"],"valueShorts":"Gegi"},
  "anvi-compute-functional-enrichment-in-pan": {"out":["--functional-occurrence-table-output","--output-file"],"short":"Fo","values":["--annotation-source","--category-variable","--genomes-storage","--pan-db","--qlambda"],"valueShorts":"gp"},
  "anvi-compute-gene-cluster-homogeneity": {"out":["--output-file"],"short":"o","values":["--bin-id","--collection-name","--gene-cluster-id","--gene-cluster-ids-file","--genomes-storage","--num-threads","--pan-db"],"valueShorts":"CTbgp"},
  "anvi-compute-genome-similarity": {"out":["--log-file","--output-dir"],"short":"o","values":["--distance","--external-genomes","--fasta-text-file","--fastani-kmer-size","--fragment-length","--internal-genomes","--kmer-size","--linkage","--min-alignment-fraction","--min-full-percent-identity","--min-num-fragments","--num-threads","--pan-db","--scale","--significant-alignment-length"],"valueShorts":"Tefip"},
  "anvi-compute-metabolic-enrichment": {"out":["--output-file"],"short":"o","values":["--groups-txt","--module-completion-threshold","--modules-txt","--qlambda","--sample-header"],"valueShorts":"GM"},
  "anvi-compute-rarefaction-curves": {"out":["--output-file-prefix"],"short":"O","values":["--iterations","--pan-or-pan-graph-db"],"valueShorts":"p"},
  "anvi-compute-trnaseq-functional-affinity": {"out":["--output-file"],"short":"o","values":["--bin-id","--bin-ids-file","--codon-distance-metric","--codon-linkage-method","--collection-name","--contigs-db","--exclude-amino-acids","--exclude-codons","--external-genomes","--function-accessions","--function-min-total-codons","--gene-caller-ids","--gene-min-total-codons","--get-default-decoding-weights","--internal-genomes","--plot-affinity-file","--plot-sample-tree-file","--profile-db","--sample-distance-metric","--sample-linkage-method","--sample-order","--seeds-specific-txt","--select-samples-txt","--trnaseq-contigs-db"],"valueShorts":"BCbceipstw"},
  "anvi-dereplicate-genomes": {"out":["--log-file","--output-dir"],"short":"o","values":["--ani-dir","--external-genomes","--fasta-text-file","--fastani-kmer-size","--fragment-length","--internal-genomes","--kmer-size","--mash-dir","--min-alignment-fraction","--min-fraction","--min-full-percent-identity","--num-threads","--scale","--significant-alignment-length"],"valueShorts":"Tefi"},
  "anvi-display-contigs-stats": {"out":["--output-file"],"short":"o","values":["--browser-path","--ip-address","--port-number"],"valueShorts":"IP"},
  "anvi-draw-kegg-pathways": {"out":["--output-dir"],"short":"o","values":["--compound-bar-accession-aggregation","--compound-bar-group-summary","--compound-bar-individual-value-limits","--compound-bar-sample-summary","--compound-border-accession-aggregation","--compound-border-colormap","--compound-border-element-normalization","--compound-border-group-summary","--compound-border-individual-colormap","--compound-border-individual-value-center","--compound-border-individual-value-limits","--compound-border-sample-summary","--compound-border-value-center","--compound-border-value-colors","--compound-border-value-limits","--compound-border-value-period","--compound-border-value-type","--compound-element-normalization","--compound-group-summary","--compound-individual-colormap","--compound-individual-value-center","--compound-individual-value-limits","--compound-sample-summary","--compound-value-center","--compound-value-colors","--compound-value-limits","--compound-value-period","--compound-value-type","--contigs-dbs","--genomes-storage","--groups-txt","--kegg-dir","--pan-db","--reaction-bar-gene-aggregation","--reaction-bar-group-summary","--reaction-bar-individual-value-limits","--reaction-border-group-summary","--reaction-border-individual-colormap","--reaction-border-individual-value-center","--reaction-border-individual-value-limits","--reaction-border-sample-summary","--reaction-border-value-center","--reaction-border-value-colors","--reaction-border-value-limits","--reaction-border-value-period","--reaction-border-value-type","--reaction-network-json"],"valueShorts":"Ggp"},
  "anvi-estimate-genome-completeness": {"out":["--output-file"],"short":"o","values":["--collection-name","--contigs-db","--external-genomes","--internal-genomes","--profile-db"],"valueShorts":"Cceip"},
  "anvi-estimate-metabolism": {"out":["--output-file-prefix"],"short":"O","values":["--bin-id","--bin-ids-file","--collection-name","--contigs-db","--custom-output-headers","--enzymes-txt","--estimate-from-json","--external-genomes","--genomes-storage","--get-raw-data-as-json","--internal-genomes","--kegg-data-dir","--module-completion-threshold","--module-specific-matrices","--num-population-estimator-statistic","--output-modes","--pan-db","--profile-db","--user-modules"],"valueShorts":"BCbcegipu"},
  "anvi-estimate-scg-taxonomy": {"out":["--output-file","--output-file-prefix","--per-scg-output-file"],"short":"Oo","values":["--collection-name","--contigs-db","--external-genomes","--metagenomes","--num-threads","--profile-db","--report-scg-frequencies","--report-scg-sequences-file-prefix","--scg-name-for-metagenome-mode","--scgs-taxonomy-data-dir","--taxonomic-level","--tree-output-level"],"valueShorts":"CMSTcep"},
  "anvi-estimate-trna-taxonomy": {"out":["--output-file","--output-file-prefix","--per-anticodon-output-file"],"short":"Oo","values":["--anticodon-for-metagenome-mode","--collection-name","--contigs-db","--dna-sequence","--max-num-target-sequences","--metagenomes","--num-threads","--profile-db","--report-anticodon-frequencies","--taxonomic-level","--tree-output-level","--trna-taxonomy-data-dir"],"valueShorts":"CMSTcp"},
  "anvi-experimental-organization": {"out":["--output-file"],"short":"o","values":["--contigs-db","--distance","--export-merged-matrix","--input-directory","--linkage","--name","--profile-db"],"valueShorts":"Ncip"},
  "anvi-export-collection": {"out":["--output-file-prefix"],"short":"O","values":["--collection-name","--pan-or-profile-db"],"valueShorts":"Cp"},
  "anvi-export-contigs": {"out":["--output-file"],"short":"o","values":["--contigs-db","--contigs-of-interest","--genes-of-interest"],"valueShorts":"c"},
  "anvi-export-functions": {"out":["--output-file"],"short":"o","values":["--annotation-sources","--contigs-db","--genes-of-interest"],"valueShorts":"c"},
  "anvi-export-gene-calls": {"out":["--output-file"],"short":"o","values":["--contigs-db","--gene-caller"],"valueShorts":"c"},
  "anvi-export-gene-clusters": {"out":["--output-file"],"short":"o","values":["--pan-db"],"valueShorts":"p"},
  "anvi-export-gene-coverage-and-detection": {"out":["--output-file-prefix"],"short":"O","values":["--contigs-db","--gene-caller-id","--genes-of-interest","--profile-db"],"valueShorts":"cp"},
  "anvi-export-items-order": {"out":["--output-file"],"short":"o","values":["--db-path","--name"],"valueShorts":"p"},
  "anvi-export-locus": {"out":["--output-dir","--output-file-prefix"],"short":"Oo","values":["--annotation-sources","--contigs-db","--delimiter","--gene-caller-ids","--hmm-sources","--num-genes","--search-term"],"valueShorts":"cns"},
  "anvi-export-misc-data": {"out":["--output-file"],"short":"o","values":["--contigs-db","--pan-or-profile-db","--target-data-group","--target-data-table"],"valueShorts":"Dcpt"},
  "anvi-export-pan-subgraph": {"out":["--output-dir"],"short":"o","values":["--component-id","--external-genomes","--graph-nodes","--pan-graph-db","--region-id"],"valueShorts":"ep"},
  "anvi-export-splits-and-coverages": {"out":["--output-dir","--output-file-prefix"],"short":"Oo","values":["--contigs-db","--profile-db"],"valueShorts":"cp"},
  "anvi-export-splits-taxonomy": {"out":["--output-file"],"short":"o","values":["--contigs-db"],"valueShorts":"c"},
  "anvi-export-state": {"out":["--output-file"],"short":"o","values":["--pan-or-profile-db","--state"],"valueShorts":"ps"},
  "anvi-export-structures": {"out":["--output-dir"],"short":"o","values":["--gene-caller-ids","--genes-of-interest","--structure-db"],"valueShorts":"s"},
  "anvi-export-table": {"out":["--output-file"],"short":"o","values":["--columns","--fields","--index","--table","--values"],"valueShorts":"f"},
  "anvi-gen-contigs-database": {"out":["--output-db-path"],"short":"o","values":["--contigs-fasta","--db-variant","--description","--external-gene-calls","--full-gene-calling-report","--kmer-size","--num-threads","--prodigal-translation-table","--project-name","--split-length"],"valueShorts":"KLTfn"},
  "anvi-gen-fixation-index-matrix": {"out":["--output-file"],"short":"o","values":["--bin-id","--collection-name","--contigs-db","--engine","--gene-caller-ids","--genes-of-interest","--min-coverage-in-each-sample","--profile-db","--samples-of-interest","--splits-of-interest","--structure-db","--variability-profile"],"valueShorts":"CVbcps"},
  "anvi-gen-function-matrix": {"out":["--output-file-prefix"],"short":"O","values":["--annotation-source","--external-genomes","--gene-caller","--genomes-storage","--groups-txt","--internal-genomes","--min-occurrence","--num-population-estimator-statistic"],"valueShorts":"Gegi"},
  "anvi-gen-gene-consensus-sequences": {"out":["--output-file"],"short":"o","values":["--contigs-db","--engine","--gene-caller-ids","--genes-of-interest","--profile-db","--samples-of-interest"],"valueShorts":"cp"},
  "anvi-gen-genomes-storage": {"out":["--output-file"],"short":"o","values":["--external-genomes","--gene-caller","--internal-genomes"],"valueShorts":"ei"},
  "anvi-gen-hmm-hits-matrix": {"out":["--output-file"],"short":"o","values":["--external-genomes","--hmm-source","--internal-genomes"],"valueShorts":"ei"},
  "anvi-gen-pan-representative": {"out":["--output-file"],"short":"o","values":["--description","--external-genomes","--gap-size","--genomes-storage","--max-num-contigs","--pan-db","--project-name","--representative"],"valueShorts":"egnp"},
  "anvi-gen-phylogenomic-tree": {"out":["--output-file"],"short":"o","values":["--fasta-file","--program"],"valueShorts":"f"},
  "anvi-gen-structure-database": {"out":["--output-db-path"],"short":"o","values":["--contigs-db","--deviation","--dump-dir","--external-structures","--gene-caller-ids","--gene-cluster-ids","--gene-clusters-of-interest","--genes-of-interest","--genomes-storage","--modeller-executable","--num-recycle","--num-threads","--pan-db","--percent-cutoff","--write-buffer-size","--write-buffer-size-per-thread"],"valueShorts":"Tcdgp"},
  "anvi-gen-variability-network": {"out":["--output-file"],"short":"o","values":["--edge-variable","--input-file","--max-num-unique-positions"],"valueShorts":"in"},
  "anvi-gen-variability-profile": {"out":["--output-file"],"short":"o","values":["--bin-id","--collection-name","--contigs-db","--engine","--gene-caller-ids","--genes-of-interest","--max-departure-from-consensus","--max-departure-from-reference","--min-coverage-in-each-sample","--min-departure-from-consensus","--min-departure-from-reference","--min-occurrence","--num-positions-from-each-split","--profile-db","--samples-of-interest","--splits-of-interest","--structure-db"],"valueShorts":"Cabcjprsxz"},
  "anvi-get-aa-counts": {"out":["--output-file"],"short":"o","values":["--bin-ids-file","--collection-name","--contigs-db","--contigs-of-interest","--gene-caller-ids","--profile-db"],"valueShorts":"BCcp"},
  "anvi-get-codon-frequencies": {"out":["--function-table-output","--gene-table-output","--output-file"],"short":"o","values":["--bin-id","--collection-name","--contigs-db","--encodings-txt","--exclude-amino-acids","--external-genomes","--function-accessions","--function-min-codons","--function-names","--function-sources","--gene-caller-ids","--gene-min-codons","--include-amino-acids","--internal-genomes","--min-codon-filter","--pansequence-min-amino-acids","--profile-db","--select-functions-txt","--sequence-min-amino-acids"],"valueShorts":"Cbceip"},
  "anvi-get-codon-usage-bias": {"out":["--output-file"],"short":"o","values":["--bin-id","--collection-name","--contigs-db","--external-genomes","--function-accessions","--function-names","--function-sources","--gene-caller-ids","--gene-min-codons","--include-amino-acids","--internal-genomes","--profile-db","--query-min-analyzed-codons","--reference-exclude-amino-acid-count","--reference-gene-caller-ids","--sequence-min-amino-acids"],"valueShorts":"Cbceip"},
  "anvi-get-metabolic-model-file": {"out":["--output-file"],"short":"o","values":["--contigs-db","--genomes-storage","--pan-db"],"valueShorts":"cgp"},
  "anvi-get-pn-ps-ratio": {"out":["--output-dir"],"short":"o","values":["--comparison","--contigs-db","--min-coverage","--min-departure-from-consensus","--min-departure-from-reference","--minimum-num-variants","--variability-profile"],"valueShorts":"Vcijmrx"},
  "anvi-get-sequences-for-function-hits": {"out":["--output-file"],"short":"o","values":["--accession-ids","--annotation-source","--bin-id","--bin-ids-file","--collection-name","--contigs-db","--defline-format","--external-genomes","--internal-genomes","--profile-db"],"valueShorts":"BCbceip"},
  "anvi-get-sequences-for-gene-calls": {"out":["--output-file"],"short":"o","values":["--annotation-source","--contigs-db","--defline-format","--delimiter","--external-gene-calls","--flank-length","--gene-caller-ids","--genome-names","--genomes-storage","--wrap"],"valueShorts":"Gcg"},
  "anvi-get-sequences-for-gene-clusters": {"out":["--output-file","--output-file-prefix"],"short":"Oo","values":["--add-into-items-additional-data-table","--align-with","--bin-id","--collection-name","--gene-cluster-id","--gene-cluster-ids-file","--genomes-storage","--max-combined-homogeneity-index","--max-functional-homogeneity-index","--max-geometric-homogeneity-index","--max-num-gene-clusters-missing-from-genome","--max-num-genes-from-each-genome","--max-num-genomes-gene-cluster-occurs","--min-combined-homogeneity-index","--min-functional-homogeneity-index","--min-geometric-homogeneity-index","--min-num-genes-from-each-genome","--min-num-genomes-gene-cluster-occurs","--pan-db","--partition-file","--separator"],"valueShorts":"Cbgp"},
  "anvi-get-sequences-for-hmm-hits": {"out":["--output-file"],"short":"o","values":["--align-with","--bin-id","--bin-ids-file","--collection-name","--contigs-db","--defline-format","--external-genomes","--gene-names","--hmm-sources","--ignore-genes-longer-than","--internal-genomes","--max-num-genes-missing-from-bin","--min-num-bins-gene-occurs","--partition-file","--profile-db","--separator"],"valueShorts":"BCbceip"},
  "anvi-get-short-reads-from-bam": {"out":["--output-file","--output-file-prefix"],"short":"Oo","values":["--bin-id","--bin-ids-file","--collection-name","--contigs-db","--fetch-filter","--profile-db","--target-contig","--target-region-end","--target-region-start"],"valueShorts":"BCbcp"},
  "anvi-get-short-reads-mapping-to-a-gene": {"out":["--output-file-prefix"],"short":"O","values":["--contigs-db","--gene-caller-id","--genes-of-interest","--input-files","--leeway"],"valueShorts":"ci"},
  "anvi-get-split-coverages": {"out":["--output-file"],"short":"o","values":["--bin-id","--collection-name","--contig-name","--contigs-db","--flank-length","--gene-caller-id","--profile-db","--split-name"],"valueShorts":"Cbcp"},
  "anvi-get-tlen-dist-from-bam": {"out":["--output-file"],"short":"o","values":[],"valueShorts":""},
  "anvi-init-bam": {"out":["--output-file"],"short":"o","values":["--num-threads"],"valueShorts":"T"},
  "anvi-matrix-to-newick": {"out":["--output-file"],"short":"o","values":["--distance","--distance-matrix","--linkage"],"valueShorts":""},
  "anvi-mcg-classifier": {"out":["--output-file-prefix"],"short":"O","values":["--bin-id","--bin-ids-file","--collection-name","--contigs-db","--exclude-samples","--include-samples","--outliers-threshold","--profile-db"],"valueShorts":"BCbcp"},
  "anvi-merge": {"out":["--output-dir"],"short":"o","values":["--contigs-db","--description","--distance","--linkage","--sample-name"],"valueShorts":"Sc"},
  "anvi-merge-trnaseq": {"out":["--nonspecific-output","--output-dir"],"short":"on","values":["--description","--distance","--feature-threshold","--linkage","--max-reported-trna-seeds","--min-indel-fraction","--min-third-fourth-nt","--min-variation","--num-threads","--preferred-treatment","--project-name"],"valueShorts":"T"},
  "anvi-oligotype-linkmers": {"out":["--output-dir"],"short":"o","values":["--input-file"],"valueShorts":"i"},
  "anvi-pan-genome": {"out":["--output-file"],"short":"o","values":["--align-with","--description","--distance","--gene-clusters-txt","--genome-names","--genomes-storage","--intermediate-data-dir","--linkage","--num-threads","--project-name"],"valueShorts":"GTgn"},
  "anvi-pan-genome-graph": {"out":["--output-file"],"short":"o","values":["--component","--description","--diamond-search-results","--external-genomes","--fusion-seed","--fusion-top-bucket-k","--gene-cluster-grouping-threshold","--genome-names","--genomes-storage","--grouping-compression","--import-values","--load-state","--locality-window","--max-edge-length-filter","--min-contig-chain","--min-ranking-score","--orientation-demotion-strategy","--pan-db","--project-name","--ranking-mean","--tables-dir"],"valueShorts":"Gdegnp"},
  "anvi-plot-trnaseq": {"out":["--output-dir"],"short":"o","values":["--contigs-db","--modifications-txt","--seeds-specific-txt"],"valueShorts":"cms"},
  "anvi-predict-metabolic-exchanges": {"out":["--output-file-prefix"],"short":"O","values":["--contigs-db-1","--contigs-db-2","--custom-equivalent-compounds-file","--exclude-pathway-maps","--external-genomes","--genome-pairs-txt","--include-pathway-maps","--kegg-data-dir","--max-reactions-for-pathway-map-walk","--maximum-gaps","--modelseed-data-dir","--num-parallel-processes","--num-threads"],"valueShorts":"PTe"},
  "anvi-profile": {"out":["--output-dir"],"short":"o","values":["--contigs-db","--contigs-of-interest","--description","--distance","--fetch-filter","--input-file","--linkage","--max-contig-length","--min-contig-length","--min-coverage-for-variability","--min-percent-identity","--num-threads","--queue-size","--sample-name","--skip-edges","--write-buffer-size","--write-buffer-size-per-thread"],"valueShorts":"MSTVci"},
  "anvi-profile-blitz": {"out":["--output-file"],"short":"o","values":["--alpha","--collection-txt","--contigs-db","--discov-formula","--discov-min-reads","--discov-threshold","--gene-caller","--gene-caller-ids","--genes-of-interest","--max-window-length","--min-window-length","--window-length","--window-length-as-percentage"],"valueShorts":"Cc"},
  "anvi-reaction-network": {"out":["--output-json","--stats-file"],"short":"","values":["--contigs-db","--enzymes-txt","--genomes-storage","--kegg-dir","--modelseed-dir","--pan-db"],"valueShorts":"cgp"},
  "anvi-reorient-genomes": {"out":["--log-file-path","--output-dir"],"short":"o","values":["--fasta-txt","--plot-height","--plot-width","--threads"],"valueShorts":"f"},
  "anvi-report-circularity": {"out":["--output-file"],"short":"o","values":["--circularity-support-threshold","--expected-fraction-threshold","--insert-tolerance-factor","--max-num-pairs-for-is-est","--min-contig-length","--min-pairs-for-stats","--min-supporting-pairs"],"valueShorts":""},
  "anvi-report-inversions": {"out":["--output-dir"],"short":"o","values":["--bams-and-profiles","--gene-caller","--max-num-mismatches","--min-coverage-to-define-stretches","--min-distance","--min-distance-between-independent-stretches","--min-mismatch-distance-to-first-base","--min-palindrome-length","--min-stretch-length","--num-nts-to-pad-a-stretch","--num-of-motifs","--num-threads","--palindrome-search-algorithm","--pre-computed-inversions","--target-contig","--target-region-end","--target-region-start"],"valueShorts":"PTdlm"},
  "anvi-report-linkmers": {"out":["--output-file"],"short":"o","values":["--contigs-and-positions","--input-files"],"valueShorts":"i"},
  "anvi-run-antismash": {"out":["--output-dir","--regions-output"],"short":"o","values":["--antismash-add-on","--antismash-data-dir","--antismash-dir","--contigs-db","--external-genomes","--min-contig-length","--num-threads","--taxon","--work-dir"],"valueShorts":"MTce"},
  "anvi-run-globdb-functions": {"out":["--output-file"],"short":"o","values":["--contigs-db","--fasta-file","--globdb-data-dir","--num-threads","--temporary-dir-path"],"valueShorts":"Tcf"},
  "anvi-run-hmms": {"out":["--hmmer-output-dir"],"short":"","values":["--contigs-db","--hmm-profile-dir","--hmmer-program","--installed-hmm-profile","--miscellaneous-model","--num-threads"],"valueShorts":"HIMTc"},
  "anvi-run-interacdome": {"out":["--output-file-prefix"],"short":"O","values":["--contigs-db","--information-content-cutoff","--interacdome-data-dir","--interacdome-dataset","--min-binding-frequency","--min-hit-fraction","--num-threads"],"valueShorts":"Tcfmt"},
  "anvi-run-ncbi-cogs": {"out":["--output-file"],"short":"o","values":["--cog-data-dir","--cog-version","--contigs-db","--fasta-file","--num-threads","--temporary-dir-path"],"valueShorts":"Tcf"},
  "anvi-run-scg-taxonomy": {"out":["--all-hits-output-file"],"short":"","values":["--contigs-db","--max-num-target-sequences","--min-percent-identity","--num-parallel-processes","--num-threads","--scgs-taxonomy-data-dir","--write-buffer-size"],"valueShorts":"PTc"},
  "anvi-run-trna-taxonomy": {"out":["--all-hits-output-file"],"short":"","values":["--contigs-db","--max-num-target-sequences","--min-alignment-fraction","--min-percent-identity","--num-parallel-processes","--num-threads","--trna-taxonomy-data-dir","--write-buffer-size"],"valueShorts":"PTc"},
  "anvi-script-augustus-output-to-external-gene-calls": {"out":["--output-file"],"short":"o","values":["--input-file"],"valueShorts":"i"},
  "anvi-script-checkm-tree-to-interactive": {"out":["--output-dir"],"short":"o","values":["--tree"],"valueShorts":"t"},
  "anvi-script-compute-ani-for-fasta": {"out":["--log-file","--output-dir"],"short":"o","values":["--distance","--fasta-file","--linkage","--num-threads","--pan-db"],"valueShorts":"Tfp"},
  "anvi-script-compute-bayesian-pan-core": {"out":["--output-file"],"short":"o","values":["--genomes-storage","--num-bootstraps","--num-threads","--pan-db"],"valueShorts":"BTgp"},
  "anvi-script-filter-fasta-by-blast": {"out":["--output-file"],"short":"o","values":["--blast-output","--fasta-file"],"valueShorts":"bf"},
  "anvi-script-find-misassemblies": {"out":["--output-prefix"],"short":"o","values":["--bam-file","--clipping-ratio","--min-dist-to-end","--num-threads"],"valueShorts":"Tbmr"},
  "anvi-script-fix-homopolymer-indels": {"out":["--output-fasta"],"short":"o","values":["--input-fasta","--num-threads","--reference-fasta"],"valueShorts":"Tir"},
  "anvi-script-gen-CPR-classifier": {"out":["--output"],"short":"o","values":[],"valueShorts":""},
  "anvi-script-gen-antismash-matrix": {"out":["--output-file-prefix"],"short":"O","values":["--external-genomes","--internal-genomes"],"valueShorts":"ei"},
  "anvi-script-gen-fasta-txt": {"out":["--output-file"],"short":"o","values":["--input-dir"],"valueShorts":""},
  "anvi-script-gen-functions-per-group-stats-output": {"out":["--output-file"],"short":"o","values":["--annotation-source","--external-genomes","--genomes-storage","--groups-txt","--internal-genomes","--min-occurrence"],"valueShorts":"Gegi"},
  "anvi-script-gen-genomes-file": {"out":["--output-file"],"short":"o","values":["--collection-name","--contigs-db","--input-dir","--profile-db"],"valueShorts":"Ccp"},
  "anvi-script-gen-help-pages": {"out":["--output-dir"],"short":"o","values":["--from-data"],"valueShorts":""},
  "anvi-script-gen-pan-graph-video": {"out":["--output-file"],"short":"o","values":["--background-color","--component","--dissolve-seconds","--fps","--genome-track-line-background","--genome-track-line-color","--genome-track-line-opacity","--genome-track-line-width","--hold-first-seconds","--hold-last-seconds","--inner-radius-fraction","--inset-aspect","--inset-flanks","--inset-graph-edge-color","--inset-graph-edge-opacity","--inset-graph-edge-width","--inset-graph-node-color","--inset-graph-node-edge-color","--inset-graph-node-edge-width","--inset-graph-node-size","--keep-frames-dir","--main-graph-edge-color","--main-graph-edge-opacity","--main-graph-edge-width","--main-graph-node-edge-color","--main-graph-node-edge-width","--main-graph-node-size","--num-threads","--pan-graph-db","--rarefaction-all-syngcs-color","--rarefaction-core-syngcs-color","--rarefaction-line-width","--resolution","--rotation-offset-deg","--seconds-per-genome","--subtitle","--supersample","--title","--title-kicker"],"valueShorts":"Tp"},
  "anvi-script-gen-programs-network": {"out":["--output-file"],"short":"o","values":["--program-names-to-focus"],"valueShorts":"p"},
  "anvi-script-gen-pseudo-paired-reads-from-fastq": {"out":["--output-file-prefix"],"short":"O","values":["--fastq"],"valueShorts":"f"},
  "anvi-script-gen-reads": {"out":["--output-file-prefix"],"short":"o","values":["--coverage","--error-rate","--fasta-file","--insert-size","--insert-size-std","--length-distribution","--min-read-length","--mutations-file","--num-alleles","--preset","--quality-score","--read-length","--read-length-std","--read-type","--seed","--snv-density"],"valueShorts":"f"},
  "anvi-script-gen-scg-domain-classifier": {"out":["--output"],"short":"o","values":[],"valueShorts":""},
  "anvi-script-gen-short-reads": {"out":["--output-file-path"],"short":"","values":[],"valueShorts":""},
  "anvi-script-get-coverage-from-bam": {"out":["--output"],"short":"o","values":["--bam-file","--collection-txt","--contig-name","--contigs-of-interest","--method"],"valueShorts":"Cbclm"},
  "anvi-script-get-hmm-hits-per-gene-call": {"out":["--output-file"],"short":"o","values":["--contigs-db","--hmm-source"],"valueShorts":"c"},
  "anvi-script-get-sra-metadata": {"out":["--output-file"],"short":"o","values":["--accession-list","--samples-txt"],"valueShorts":""},
  "anvi-script-hmm-to-hmm-directory": {"out":["--output-directory"],"short":"o","values":["--hmm-list","--hmm-source"],"valueShorts":""},
  "anvi-script-kofam-accessions-to-hmms-directory": {"out":["--output-dir"],"short":"o","values":["--kegg-data-dir","--kofam-accessions-file","--kofam-accessions-list"],"valueShorts":""},
  "anvi-script-merge-collections": {"out":["--output-file"],"short":"o","values":["--contigs-db"],"valueShorts":"c"},
  "anvi-script-pfam-accessions-to-hmms-directory": {"out":["--output-dir"],"short":"o","values":["--pfam-accessions-file","--pfam-accessions-list"],"valueShorts":""},
  "anvi-script-predict-CPR-genomes": {"out":["--output-file"],"short":"o","values":["--collection-name","--contigs-db","--max-percent-redundancy","--min-class-probability","--min-genome-size","--min-percent-completion","--profile-db"],"valueShorts":"Ccp"},
  "anvi-script-process-genbank": {"out":["--output-fasta","--output-file-prefix","--output-functions","--output-gene-calls"],"short":"O","values":["--annotation-source","--annotation-version","--input-genbank"],"valueShorts":"i"},
  "anvi-script-process-genbank-metadata": {"out":["--output-dir","--output-fasta-txt"],"short":"o","values":["--metadata"],"valueShorts":"m"},
  "anvi-script-reformat-bam": {"out":["--output-bam","--report-file"],"short":"or","values":[],"valueShorts":""},
  "anvi-script-reformat-fasta": {"out":["--output-file"],"short":"o","values":["--exclude-ids","--export-gap-counts-table","--length-histogram-bins","--length-histogram-height","--max-gaps","--max-len","--max-percentage-gaps","--min-len","--prefix"],"valueShorts":"LMil"},
  "anvi-script-snvs-to-interactive": {"out":["--output-dir"],"short":"o","values":["--max-departure-from-consensus","--max-departure-from-reference","--min-departure-from-consensus","--min-departure-from-reference","--random"],"valueShorts":""},
  "anvi-script-transpose-matrix": {"out":["--output-file"],"short":"o","values":[],"valueShorts":""},
  "anvi-script-variability-to-vcf": {"out":["--output-file"],"short":"o","values":["--input"],"valueShorts":"i"},
  "anvi-search-functions": {"out":["--output-file"],"short":"o","values":["--annotation-sources","--contigs-db","--delimiter","--external-genomes","--full-report","--genomes-storage","--pan-db","--search-terms"],"valueShorts":"cegp"},
  "anvi-search-palindromes": {"out":["--output-file"],"short":"o","values":["--contigs-db","--dna-sequence","--fasta-file","--max-num-mismatches","--min-distance","--min-mismatch-distance-to-first-base","--min-palindrome-length","--num-threads","--palindrome-search-algorithm"],"valueShorts":"Tcdflm"},
  "anvi-search-primers": {"out":["--output-dir"],"short":"o","values":["--primers-txt","--samples-txt","--stop-after"],"valueShorts":""},
  "anvi-search-sequence-motifs": {"out":["--output-file"],"short":"o","values":["--contigs-db","--genes-db","--motifs","--profile-db"],"valueShorts":"cp"},
  "anvi-split": {"out":["--output-dir"],"short":"o","values":["--bin-id","--collection-name","--collection-txt","--contigs-db","--distance","--genomes-storage","--linkage","--only-use-classification-source","--pan-or-profile-db"],"valueShorts":"Cbcgp"},
  "anvi-summarize": {"out":["--output-dir"],"short":"o","values":["--alpha","--cog-data-dir","--collection-name","--contigs-db","--discov-formula","--discov-min-reads","--discov-threshold","--genomes-storage","--max-window-length","--min-window-length","--pan-or-profile-db","--window-length","--window-length-as-percentage"],"valueShorts":"Ccgp"},
  "anvi-summarize-blitz": {"out":["--output-file"],"short":"o","values":["--collection-name","--contigs-db","--stats-to-summarize"],"valueShorts":"CSc"},
  "anvi-tabulate-trnaseq": {"out":["--output-dir"],"short":"o","values":["--contigs-db","--nonspecific-profile-db","--specific-profile-db"],"valueShorts":"cns"},
  "anvi-trnaseq": {"out":["--output-dir"],"short":"o","values":["--agglomeration-max-mismatch-freq","--alignment-target-chunk-size","--default-feature-param-file","--description","--feature-param-file","--left-indel-buffer","--load-checkpoint","--max-indel-freq","--min-length-long-fiveprime","--min-trna-fragment-size","--num-threads","--profiling-chunk-size","--right-indel-buffer","--sample-name","--threeprime-termini","--treatment","--trnaseq-fasta"],"valueShorts":"STf"},
});

const anviFlagLike = (word: string | undefined): boolean => !!word && word.length > 1 && word.startsWith("-") && !/^-[0-9]/.test(word);

const anviValue = (word: string | undefined): boolean =>
  word !== undefined && (!anviFlagLike(word) || (/^-[^-]/.test(word) && /[/.]/.test(word)) || /^-[a-zA-Z][\w-]+$/.test(word));

const anviOutputValue = (word: string | undefined): boolean =>
  word !== undefined && (!word.startsWith("-") || word === "-" || /^-(?:\d+(?:\.\d*)?|\.\d+)$/.test(word));

const anviHelpWord = (word: string | undefined): boolean =>
  word !== undefined && /^(?:-h|--(?:h|he|hel|help|v|ve|ver|vers|versi|versio|version)(?:=.*)?)$/.test(word);

function anviCallWords(value: string): Array<{ text: string; operator: boolean }> {
  const words: Array<{ text: string; operator: boolean }> = [];
  const heredocs: string[] = [];
  let current = "", quote = "", started = false;
  const flush = () => { if (started) words.push({ text: current, operator: false }); current = ""; started = false; };
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) { if (c === quote) quote = ""; else current += c; }
    else if (c === "'" || c === '"') { quote = c; started = true; }
    else if (c === "\\" && i + 1 < value.length) { current += value[++i]; started = true; }
    else if (c === "\n" && heredocs.length) {
      flush();
      words.push({ text: ";", operator: true });
      for (const tag of heredocs.splice(0)) i = endOfHeredoc(value, i + 1, tag);
    }
    else if (c === "\n") { flush(); words.push({ text: ";", operator: true }); }
    else if (/\s/.test(c)) flush();
    else if (";|&<>()".includes(c)) {
      if ((c === "<" || c === ">") && (/^\d+$/.test(current) || /^\{\w+\}$/.test(current))) { current = ""; started = false; } else flush();
      const triple = value.slice(i, i + 3), pair = value.slice(i, i + 2);
      if (triple === "&>>" || triple === "<<<") { words.push({ text: triple, operator: true }); i += 2; }
      else if (pair === "<<" && value[i + 2] !== "<") {
        const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(value.slice(i));
        words.push({ text: "<<", operator: true });
        if (tag) { heredocs.push(tag[2]!); i += tag[0].length - 1; } else i++;
      }
      else if (["&&", "||", ">>", ">&", "<&", "&>", "<>"].includes(pair)) { words.push({ text: pair, operator: true }); i++; }
      else words.push({ text: c, operator: true });
    } else { current += c; started = true; }
  }
  flush();
  return words;
}

function anviSetNoexec(words: string[], current: boolean): boolean | undefined {
  const setAt = plainVerbAt(words, ["set"]);
  const bare = setAt === -1 ? [] : words.slice(setAt);
  if (bare[0] !== "set") return undefined;
  let state = current;
  for (let at = 1; at < bare.length; at++) {
    const word = bare[at]!;
    if (word === "--") break;
    if (!/^[+-]./.test(word)) continue;
    const on = word[0] === "-";
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "n") state = on;
      if (letter === "o") {
        const value = (bare[at + 1] ?? "").toLowerCase().replace(/_/g, "");
        if (value === "noexec") state = on;
        at++;
        break;
      }
    }
  }
  return state;
}

function anviCallWrites(call: string, dir: string | undefined, env: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const targets: string[] = [];
  const dirs: Array<string | undefined> = [];
  let pushed: Array<string | undefined> = [];
  const pushedStack: Array<Array<string | undefined>> = [];
  let segment: Array<{ text: string; operator: boolean }> = [];
  let currentDir = dir, noexec = false;
  let tildeState: TildeState = { ...tilde, here: dir ?? "" };
  let homeDir = os.homedir(), homeKnown = true;
  let { cdpath, cdpathKnown, cdpathExported } = env;
  const noexecStack: boolean[] = [];
  const tildeStack: TildeState[] = [];
  const homeStack: Array<{ homeDir: string; homeKnown: boolean }> = [];
  const cdpathStack: CdpathState[] = [];
  let inertNext = false;
  const flush = (inert = false) => {
    const cdpathBefore = { cdpath, cdpathKnown, cdpathExported };
    const tildeBefore = { ...tildeState };
    tildeState.here = currentDir ?? "";
    const words: string[] = [];
    const redirects: string[] = [];
    for (let i = 0; i < segment.length; i++) {
      const word = segment[i]!;
      if (word.operator && [">", ">>", "&>", "&>>", "<>", ">&"].includes(word.text)) {
        const raw = segment[++i]?.text;
        const target = word.text === ">&" && raw !== undefined && /^(?:\d+-?|-)$/.test(raw) ? undefined : anviCounted(raw);
        if (target !== undefined) { const placed = anviPlace(currentDir, target, tildeState); if (placed !== undefined) redirects.push(placed); }
        continue;
      }
      if (word.operator && ["<", "<<", "<<<", "<&"].includes(word.text)) { i++; continue; }
      words.push(word.text);
    }
    const setState = anviSetNoexec(words, noexec);
    if (setState !== undefined) { noexec = setState; targets.push(...redirects); segment = []; return; }
    if (noexec) { segment = []; return; }
    targets.push(...redirects);
    if (words.length) targets.push(...anviWrites(words, currentDir, { cdpath, cdpathKnown, cdpathExported }, tildeState));
    const dirVerb = dirVerbAt(words);
    if (dirVerb !== -1) {
      const state = { dir: currentDir ?? "", known: currentDir !== undefined, pushed: pushed.map((entry) => ({ dir: entry ?? "", known: entry !== undefined })), oldDir: tildeState.oldDir, oldKnown: tildeState.oldKnown, oldExported: tildeState.oldExported, oldPlaced: tildeState.oldPlaced, pwd: tildeState.pwd, pwdKnown: tildeState.pwdKnown, homeDir, homeKnown, cdpath, cdpathKnown, cdpathExported };
      const prefix = prefixOld(words, dirVerb, state);
      moveDir(state, words[dirVerb]!, words.slice(dirVerb + 1), true, prefix.home, prefix.cdpath, prefix.tilde);
      currentDir = state.known ? state.dir : undefined;
      tildeState = tildeOf(state);
      pushed = state.pushed.map((entry) => entry.known ? entry.dir : undefined);
    } else {
      const state = { dir: currentDir ?? "", known: currentDir !== undefined, pushed: pushed.map((entry) => ({ dir: entry ?? "", known: entry !== undefined })), oldDir: tildeState.oldDir, oldKnown: tildeState.oldKnown, oldExported: tildeState.oldExported, oldPlaced: tildeState.oldPlaced, pwd: tildeState.pwd, pwdKnown: tildeState.pwdKnown, homeDir, homeKnown, cdpath, cdpathKnown, cdpathExported };
      assignOld(words, state);
      tildeState = tildeOf(state);
      homeDir = state.homeDir; homeKnown = state.homeKnown;
      cdpath = state.cdpath; cdpathKnown = state.cdpathKnown; cdpathExported = state.cdpathExported;
    }
    if (inert || inertNext) { ({ cdpath, cdpathKnown, cdpathExported } = cdpathBefore); tildeState = tildeBefore; }
    inertNext = false;
    segment = [];
  };
  for (const word of anviCallWords(call)) {
    if (word.operator && [";", "&", "&&", "|", "||"].includes(word.text)) { flush(word.text === "|" || word.text === "&"); if (word.text === "|") inertNext = true; }
    else if (word.operator && word.text === "(") { flush(); dirs.push(currentDir); pushedStack.push(pushed.slice()); noexecStack.push(noexec); tildeStack.push({ ...tildeState }); homeStack.push({ homeDir, homeKnown }); cdpathStack.push({ cdpath, cdpathKnown, cdpathExported }); }
    else if (word.operator && word.text === ")") { flush(); if (dirs.length) currentDir = dirs.pop(); if (pushedStack.length) pushed = pushedStack.pop()!; if (noexecStack.length) noexec = noexecStack.pop()!; if (tildeStack.length) tildeState = tildeStack.pop()!; if (homeStack.length) ({ homeDir, homeKnown } = homeStack.pop()!); if (cdpathStack.length) ({ cdpath, cdpathKnown, cdpathExported } = cdpathStack.pop()!); }
    else segment.push(word);
  }
  flush();
  return [...new Set(targets)];
}

function anviShellWrites(words: string[], dir: string | undefined, env: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const shell = path.basename(words[0] ?? "").replace(/^-/, "");
  let noexec = false;
  for (let i = 1; i < words.length; i++) {
    const word = words[i]!;
    if (word === "--") return [];
    if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
    if (shell === "fish" && word === "--no-execute") { noexec = true; continue; }
    if (shell === "fish" && (word === "--command" || word.startsWith("--command="))) {
      const call = word === "--command" ? words[i + 1] ?? "" : word.slice("--command=".length);
      return noexec ? [] : anviCallWrites(call, dir, exportedCdpath(env), exportedTilde(tilde));
    }
    if (shell === "fish" && /^-[a-zA-Z]*[hv]/.test(word)) return [];
    if (shell === "zsh" && /^--no-?exec$/.test(word)) { noexec = true; continue; }
    if (/^--(?:rcfile|init-file|emulate)$/.test(word)) { i++; continue; }
    if (word.startsWith("--")) {
      if (shell === "bash" && !/^--(?:debug|debugger|dump-po-strings|dump-strings|emulate|init-file|login|noediting|noprofile|norc|posix|pretty-print|rcfile|restricted|verbose)(?:=|$)/.test(word)) return [];
      continue;
    }
    if (!/^[+-]./.test(word)) return [];
    const on = word[0] === "-";
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "c" && on) {
        for (let k = j + 1; k < word.length; k++) {
          if (word[k] === "n") noexec = true;
          if (word[k] === "o" || word[k] === "O") return [];
        }
        return noexec ? [] : anviCallWrites(words[i + 1] ?? "", dir, exportedCdpath(env), exportedTilde(tilde));
      }
      if (letter === "n" && shell !== "fish") noexec = on;
      if (letter === "n" && shell === "fish" && on) noexec = true;
      if (letter === "o") {
        const value = (words[i + 1] ?? "").toLowerCase().replace(/_/g, "");
        if (value === "noexec") noexec = on;
        i++;
        break;
      }
      if (letter === "O") { i++; break; }
    }
  }
  return [];
}

function anviJsRunnerWrites(words: string[], dir: string | undefined, env: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde(), targetTilde: TildeState = tilde): string[] {
  const head = path.basename(words[0] ?? "");
  let scan = 1, call: string | undefined;
  const dirLongs = head === "pnpm" ? ["--dir"] : head === "yarn" || head === "bun" ? ["--cwd"] : head === "npm" || head === "npx" || head === "pnpx" ? ["--prefix"] : [];
  const valueLongs = new Set(["--filter", "--filter-prod", "--package", "--registry", "--tag", "--shell", "--userconfig", "--globalconfig", "--cache", "--loglevel", "--workspace", "--node-options"]);
  const options = (): boolean => {
    for (; scan < words.length; scan++) {
      const word = words[scan]!;
      if (word === "--") { scan++; return true; }
      if (!word.startsWith("-") || word === "-") return true;
      if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-v") return false;
      const eq = word.indexOf("=");
      const name = word.startsWith("--") ? (eq === -1 ? word : word.slice(0, eq)) : word;
      const attached = eq === -1 ? undefined : word.slice(eq + 1);
      if ((head === "npm" || head === "npx" || head === "pnpx") && (name === "--call" || name === "-c")) {
        call = attached ?? words[scan + 1];
        if (!call) return false;
        if (attached === undefined) scan++;
        continue;
      }
      if (dirLongs.includes(name) || ((head === "pnpm" || head === "pnpx") && name === "-C")) {
        dir = anviChdir(dir, attached ?? words[scan + 1], targetTilde);
        if (attached === undefined) scan++;
        continue;
      }
      if ((head === "pnpm" || head === "pnpx") && /^-C./.test(word)) { dir = anviChdir(dir, word.slice(2), targetTilde); continue; }
      if (valueLongs.has(name) || ["-p", "-F", "-w"].includes(name)) {
        if (!(attached ?? words[scan + 1])) return false;
        if (attached === undefined) scan++;
        continue;
      }
      if (/^-[a-zA-Z]*[pFw]./.test(word)) continue;
    }
    return true;
  };
  if (!options()) return [];
  const subs: Record<string, string[]> = { pnpm: ["exec", "dlx"], npm: ["exec", "x"], yarn: ["exec", "dlx"], bun: ["x"], npx: [], pnpx: [], bunx: [] };
  if (subs[head]!.length) {
    if (!subs[head]!.includes(words[scan] ?? "")) return [];
    scan++;
    if (!options()) return [];
  }
  if (call !== undefined) return anviCallWrites(call, dir, exportedCdpath(env), exportedTilde(tilde));
  if (words[scan] === undefined) return [];
  const named = words[scan]!;
  const stripped = named.startsWith("@") ? named.replace(/^(@[^/]+\/[^@/]+)@.*$/, "$1") : named.replace(/@.*$/, "");
  return anviWrites([stripped, ...words.slice(scan + 1)], dir, exportedCdpath(env), tilde, targetTilde);
}

interface AnviRunnerSpec { values: Set<string>; letters: string; sub?: string[]; skip?: Set<string>; skipLetters?: string }

const ANVI_RUNNERS: Record<string, AnviRunnerSpec> = {
  ...Object.fromEntries(["conda", "mamba", "micromamba"].map((name) => [name, { values: new Set(["--name", "--prefix", "--root-prefix"]), letters: "npr", skip: new Set(["--cwd"]) }])),
  uv: { values: new Set(["--from", "--with", "--with-editable", "--with-requirements", "--python", "--project", "--package", "--extra", "--group", "--index", "--default-index", "--index-url", "--extra-index-url", "--find-links", "--constraints", "--overrides", "--exclude-newer", "--env-file", "--config-file", "--cache-dir", "--color", "--link-mode", "--refresh-package", "--upgrade-package", "--reinstall-package", "--python-platform", "--python-version", "--resolution", "--prerelease", "--keyring-provider", "--index-strategy", "--fork-strategy"]), letters: "p", skip: new Set(["--directory"]) },
  pixi: { values: new Set(["--environment", "--manifest-path"]), letters: "e" },
  poetry: { values: new Set<string>(), letters: "", skip: new Set(["--directory"]), skipLetters: "C" },
  pipenv: { values: new Set<string>(), letters: "" },
  hatch: { values: new Set(["--env"]), letters: "e" },
  pdm: { values: new Set(["--venv", "--group", "--project"]), letters: "Gp" },
  rye: { values: new Set<string>(), letters: "" },
  pipx: { values: new Set(["--spec", "--python"]), letters: "" },
  volta: { values: new Set(["--node", "--npm", "--yarn"]), letters: "" },
  ...Object.fromEntries(["foreman", "honcho"].map((name) => [name, { values: new Set(["--env", "--port", "--formation", "--concurrency", "--timeout"]), letters: "ep", skip: new Set(["--root"]), skipLetters: "d" }])),
  dotenvx: { values: new Set(["--env-file", "--env-vault-file"]), letters: "f" },
  doppler: { values: new Set(["--project", "--config", "--token", "--api-host"]), letters: "pc" },
  infisical: { values: new Set(["--env", "--projectId", "--project-id", "--token", "--path", "--domain", "--tags", "--secret-overriding"]), letters: "e" },
  op: { values: new Set(["--env-file", "--account", "--cache-dir"]), letters: "" },
  mise: { values: new Set(["--jobs", "--command", "--allow-env", "--allow-net", "--allow-read", "--allow-write", "--allow-unix", "--secrets"]), letters: "jc", sub: ["exec", "x"], skip: new Set(["--cd"]), skipLetters: "C" },
  pyenv: { values: new Set<string>(), letters: "", sub: ["exec"] },
  asdf: { values: new Set<string>(), letters: "", sub: ["exec"] },
  direnv: { values: new Set<string>(), letters: "", sub: ["exec"] },
  dotenv: { values: new Set(["--path", "--encoding"]), letters: "ecv", sub: [] },
};

function anviRunnerWrites(words: string[], dir: string | undefined, env: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde(), targetTilde: TildeState = tilde): string[] {
  const head = path.basename(words[0] ?? "");
  const runner = ANVI_RUNNERS[head]!;
  let at = 1, call: string | undefined, currentDir = dir;
  if (head === "mise") {
    while (words[at]?.startsWith("-") && words[at] !== "--") {
      const word = words[at]!;
      if (/^--(?:help|version)(?:=|$)/.test(word) || /^-[a-zA-Z]*[hV]/.test(word)) return [];
      const moved = /^(?:-C|--cd)=(.*)$/.exec(word)?.[1] ?? (/^-C(.+)$/.exec(word)?.[1]);
      if (moved !== undefined) { currentDir = anviChdir(currentDir, moved, targetTilde); at++; continue; }
      if (/^(?:-C|--cd)$/.test(word)) { currentDir = anviChdir(currentDir, words[at + 1], targetTilde); at += 2; continue; }
      at++;
    }
  }
  const abbrev = ["conda", "mamba", "micromamba", "foreman", "honcho"].includes(head);
  const runnerLong = (name: string): string | undefined => {
    const known = [...runner.values, ...(runner.skip ?? []), "help", "version"].map((option) => option.replace(/^--/, ""));
    if (known.includes(name)) return name;
    if (!abbrev || name.length < 2) return undefined;
    const matches = known.filter((option) => option.startsWith(name));
    return matches.length === 1 ? matches[0] : undefined;
  };
  if (["conda", "mamba", "micromamba", "uv", "pixi", "poetry", "pdm", "hatch", "foreman", "honcho", "doppler", "infisical", "op"].includes(head)) {
    while (words[at]?.startsWith("-") && words[at] !== "-" && words[at] !== "--") {
      const word = words[at]!;
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const name = runnerLong(eq === -1 ? word.slice(2) : word.slice(2, eq));
        if (name === "help" || name === "version") return [];
        if ((head === "doppler" || head === "infisical") && (word === "--command" || word.startsWith("--command="))) return anviCallWrites(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1), currentDir, exportedCdpath(env), exportedTilde(tilde));
        const value = eq === -1 ? words[at + 1] : word.slice(eq + 1);
        if (name !== undefined && runner.skip?.has(`--${name}`)) { currentDir = anviChdir(currentDir, value, targetTilde); at += eq === -1 ? 2 : 1; continue; }
        if (name !== undefined && runner.values.has(`--${name}`)) {
          if (value === "" || value === undefined) return [];
          at += eq === -1 ? 2 : 1; continue;
        }
        at++; continue;
      }
      let consumed = false;
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if (letter === "h" || letter === "V") return [];
        if (runner.skipLetters?.includes(letter)) {
          const rest = word.slice(j + 1).replace(/^=/, "");
          currentDir = anviChdir(currentDir, rest || words[at + 1], targetTilde);
          consumed = !rest;
          break;
        }
        if (runner.letters.includes(letter)) {
          const rest = word.slice(j + 1).replace(/^=/, "");
          if (!rest && !words[at + 1]) return [];
          consumed = !rest;
          break;
        }
      }
      at += consumed ? 2 : 1;
    }
  }
  if (head === "uv" && words[at] === "tool") {
    at++;
    while (words[at]?.startsWith("-") && words[at] !== "-" && words[at] !== "--") {
      const word = words[at]!;
      if (/^--(?:help|version)(?:=|$)/.test(word) || /^-[a-zA-Z]*[hV]/.test(word)) return [];
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (runner.skip?.has(name)) { currentDir = anviChdir(currentDir, eq === -1 ? words[++at] : word.slice(eq + 1), targetTilde); at++; continue; }
      if (eq === -1 && runner.values.has(name)) { if (!words[at + 1]) return []; at++; }
      at++;
    }
  }
  const subs = runner.sub ?? ["run"];
  if (subs.length) {
    if (!subs.includes(words[at] ?? "")) return [];
    at++;
  }
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (head === "mise" && /^[^\s/]+@/.test(word)) continue;
      if (head === "direnv") {
        if (word !== "." && word !== "./") return [];
        at++;
      }
      break;
    }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const resolved = runnerLong(eq === -1 ? word.slice(2) : word.slice(2, eq));
      const name = resolved === undefined ? (eq === -1 ? word : word.slice(0, eq)) : `--${resolved}`;
      if (name === "--help" || name === "--version") return [];
      if (runner.skip?.has(name)) { currentDir = anviChdir(currentDir, eq === -1 ? words[++at] : word.slice(eq + 1), targetTilde); continue; }
      if (head === "mise" && name === "--command") { call = eq === -1 ? words[++at] : word.slice(eq + 1); continue; }
      if ((head === "doppler" || head === "infisical") && name === "--command") { call = eq === -1 ? words[++at] ?? "" : word.slice(eq + 1); continue; }
      if (eq === -1 && runner.values.has(name)) { if (!words[at + 1]) return []; at++; }
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h") return [];
      if (runner.skipLetters?.includes(letter)) {
        const rest = word.slice(j + 1).replace(/^=/, "");
        currentDir = anviChdir(currentDir, rest || words[at + 1], targetTilde);
        consumed = !rest;
        break;
      }
      if (head === "mise" && letter === "c") {
        call = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1];
        consumed = j === word.length - 1;
        break;
      }
      if (runner.letters.includes(letter)) { consumed = j === word.length - 1; break; }
    }
    if (consumed) at++;
  }
  if (call !== undefined) return anviCallWrites(call, currentDir, exportedCdpath(env), exportedTilde(tilde));
  return words[at] ? anviWrites(words.slice(at), currentDir, exportedCdpath(env), tilde, targetTilde) : [];
}

const ANVI_LAUNCHERS: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  taskset: { values: new Set(["--cpu-list"]), letters: "c", query: new Set(["--pid"]), queryLetters: "p" },
  chrt: { values: new Set(["--sched-runtime", "--sched-period", "--sched-deadline"]), letters: "TPD", query: new Set(["--max", "--pid"]), queryLetters: "mp" },
  numactl: { values: new Set(["--interleave", "--preferred", "--cpunodebind", "--physcpubind", "--membind", "--offset", "--shm", "--shmmode", "--file", "--length"]), letters: "ipNCm", query: new Set(["--hardware", "--show", "--statistics"]), queryLetters: "Hs" },
  flock: { values: new Set(["--timeout", "--conflict-exit-code"]), letters: "wE", query: new Set<string>(), queryLetters: "" },
  watch: { values: new Set(["--interval"]), letters: "n", query: new Set<string>(), queryLetters: "" },
  prlimit: { values: new Set<string>(), letters: "", query: new Set(["--pid", "--output", "--json"]), queryLetters: "po" },
};

function anviLauncherWrites(words: string[], dir: string | undefined, env: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde(), targetTilde: TildeState = tilde): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = ANVI_LAUNCHERS[head]!;
  const args = words.slice(1);
  let at = 0, cpuList = false, flockCall: string | undefined;
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (head === "taskset" && name === "--cpu-list") cpuList = true;
      if (head === "flock" && name === "--command") { flockCall = eq === -1 ? args[++at] : word.slice(eq + 1); continue; }
      if (spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (head === "prlimit" && eq !== -1 && !word.slice(eq + 1)) return [];
      if (eq === -1 && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h" || ((head === "taskset" || head === "chrt") && letter === "V")) return [];
      if (spec.queryLetters.includes(letter)) return [];
      if (head === "taskset" && letter === "c") cpuList = true;
      if (head === "flock" && letter === "c") {
        flockCall = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1];
        consumed = j === word.length - 1;
        break;
      }
      if (spec.letters.includes(letter)) {
        if (!(j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1])) return [];
        consumed = j === word.length - 1;
        break;
      }
    }
    if (consumed) at++;
  }
  const rest = args.slice(at);
  if (head === "watch") return rest.length ? anviCallWrites(rest.join(" "), dir, exportedCdpath(env), exportedTilde(tilde)) : [];
  if (head === "flock") {
    if (rest[0] === "") return [];
    if (flockCall !== undefined) return rest.length ? anviCallWrites(flockCall, dir, exportedCdpath(env), exportedTilde(tilde)) : [];
    if (rest[1] === "-c" || rest[1] === "--command") return rest[2] !== undefined ? anviCallWrites(rest[2], dir, exportedCdpath(env), exportedTilde(tilde)) : [];
    return rest.length > 1 ? anviWrites(rest.slice(1), dir, exportedCdpath(env), tilde, targetTilde) : [];
  }
  if (head === "taskset") {
    if (cpuList) return rest.length ? anviWrites(rest, dir, exportedCdpath(env), tilde, targetTilde) : [];
    return rest.length > 1 && /^(?:0[xX])?[0-9a-fA-F]+$/.test(rest[0]!) ? anviWrites(rest.slice(1), dir, exportedCdpath(env), tilde, targetTilde) : [];
  }
  if (head === "chrt") return rest.length > 1 && /^\d+$/.test(rest[0]!) ? anviWrites(rest.slice(1), dir, exportedCdpath(env), tilde, targetTilde) : [];
  return rest.length ? anviWrites(rest, dir, exportedCdpath(env), tilde, targetTilde) : [];
}

const ANVI_SESSION: Record<string, { values: Set<string>; letters: string; query: Set<string>; skip: Set<string>; skipLetters: string; require?: string }> = {
  doas: { values: new Set<string>(), letters: "aCu", query: new Set<string>(), skip: new Set<string>(), skipLetters: "" },
  pkexec: { values: new Set(["--user"]), letters: "", query: new Set<string>(), skip: new Set<string>(), skipLetters: "", require: "--keep-cwd" },
  setpriv: { values: new Set(["--reuid", "--regid", "--groups", "--securebits", "--inh-caps", "--ambient-caps", "--bounding-set", "--selinux-label", "--apparmor-profile"]), letters: "", query: new Set(["--dump"]), skip: new Set<string>(), skipLetters: "" },
  unshare: { values: new Set(["--propagation", "--setuid", "--setgid", "--map-user", "--map-group", "--map-users", "--map-groups"]), letters: "SG", query: new Set<string>(), skip: new Set(["--root", "--wd"]), skipLetters: "Rw" },
  "systemd-run": { values: new Set(["--property", "--setenv", "--uid", "--gid", "--slice", "--unit", "--description", "--nice", "--working-directory", "--machine", "--host"]), letters: "pE", query: new Set<string>(), skip: new Set(["--working-directory", "--machine", "--host"]), skipLetters: "MH", require: "--scope" },
  "dbus-run-session": { values: new Set(["--config-file", "--dbus-daemon"]), letters: "", query: new Set<string>(), skip: new Set<string>(), skipLetters: "" },
};

function anviSessionWrites(words: string[], dir: string | undefined, env: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde(), targetTilde: TildeState = tilde): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "su" || head === "sg" || head === "runuser") {
    let login = false, call: string | undefined, user = false, viaUser = false, bare: string | undefined;
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") {
        if (head === "runuser" && !login && at + 1 < args.length) return anviWrites(args.slice(at + 1), dir, exportedCdpath(env), tilde, targetTilde);
        break;
      }
      if (word === "-") { login = true; continue; }
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const name = eq === -1 ? word : word.slice(0, eq);
        if (name === "--help" || name === "--version") return [];
        if (name === "--login") login = true;
        else if (name === "--command" || name === "--session-command") call = eq === -1 ? args[++at] : word.slice(eq + 1);
        else if (["--shell", "--group", "--supp-group", "--user", "--whitelist-environment"].includes(name)) {
          if (!(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
          if (name === "--user") viaUser = true;
          if (eq === -1) at++;
        }
        continue;
      }
      if (/^-[^-]/.test(word)) {
        let consumed = false;
        for (let j = 1; j < word.length; j++) {
          const letter = word[j]!;
          if (letter === "h") return [];
          if (letter === "l" || (head === "runuser" && letter === "f")) login = true;
          else if (letter === "c") {
            call = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1];
            consumed = j === word.length - 1;
            break;
          } else if ("sgGuw".includes(letter)) {
            if (!(j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1])) return [];
            if (letter === "u") viaUser = true;
            consumed = j === word.length - 1;
            break;
          }
        }
        if (consumed) at++;
        continue;
      }
      if (call !== undefined) continue;
      if (head === "runuser" && viaUser) return login ? [] : anviWrites(args.slice(at), dir, exportedCdpath(env), tilde, targetTilde);
      if (!user) { user = true; continue; }
      if (head === "sg" && bare === undefined) bare = word;
    }
    if (login) return [];
    if (call !== undefined) return anviCallWrites(call, dir, exportedCdpath(env), exportedTilde(tilde));
    return bare !== undefined ? anviCallWrites(bare, dir, exportedCdpath(env), exportedTilde(tilde)) : [];
  }
  const spec = ANVI_SESSION[head]!;
  let required = spec.require === undefined, currentDir = dir;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return required && args[at] ? anviWrites(args.slice(at), currentDir, exportedCdpath(env), tilde, targetTilde) : []; }
    if (!word.startsWith("-") || word === "-") return required ? anviWrites(args.slice(at), currentDir, exportedCdpath(env), tilde, targetTilde) : [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) {
        const value = eq === -1 ? args[++at] : word.slice(eq + 1);
        if (head === "unshare" && name === "--wd") { currentDir = anviChdir(currentDir, value, targetTilde); continue; }
        if (head === "systemd-run" && name === "--working-directory") { currentDir = anviChdir(currentDir, value, targetTilde); continue; }
        return [];
      }
      if (head === "systemd-run" && name === "--property") {
        const value = eq === -1 ? args[at + 1] : word.slice(eq + 1);
        if (value?.startsWith("WorkingDirectory=")) {
          const moved = value.slice("WorkingDirectory=".length);
          currentDir = anviChdir(currentDir, moved, targetTilde);
          if (eq === -1) at++;
          continue;
        }
      }
      if (name === spec.require) required = true;
      if (spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && spec.values.has(name)) at++;
      continue;
    }
    if (head === "systemd-run" && (/^-pWorkingDirectory=/.test(word) || (word === "-p" && args[at + 1]?.startsWith("WorkingDirectory=")))) {
      const moved = (/^-pWorkingDirectory=(.*)$/.exec(word)?.[1] ?? args[at + 1]!.slice("WorkingDirectory=".length));
      currentDir = anviChdir(currentDir, moved, targetTilde);
      if (word === "-p") at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h") return [];
      if (spec.skipLetters.includes(letter)) {
        if (head === "unshare" && letter === "w") {
          const rest = word.slice(j + 1).replace(/^=/, "");
          currentDir = anviChdir(currentDir, rest || args[at + 1], targetTilde);
          consumed = !rest;
          break;
        }
        return [];
      }
      if (spec.letters.includes(letter)) {
        if (!(j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1])) return [];
        consumed = j === word.length - 1;
        break;
      }
    }
    if (consumed) at++;
  }
  return [];
}

interface AnviDelegatingSpec {
  values: Set<string>;
  letters: string;
  query: Set<string>;
  queryLetters: string;
  skip: Set<string>;
  skipLetters: string;
  dash: Set<string>;
  dashSkip: Set<string>;
  words: number;
}

const anviDelegating = (values: string[], letters: string, extra: Partial<AnviDelegatingSpec> = {}): AnviDelegatingSpec => ({
  values: new Set(values), letters, query: new Set<string>(), queryLetters: "hV",
  skip: new Set<string>(), skipLetters: "", dash: new Set<string>(), dashSkip: new Set<string>(), words: 0, ...extra,
});

const ANVI_DELEGATING: Record<string, AnviDelegatingSpec> = {
  strace: anviDelegating(["--output", "--trace", "--env", "--string-limit", "--columns", "--detach-on", "--inject", "--path-filter", "--syscall-times", "--user", "--abbrev", "--raw", "--read", "--write", "--fault", "--status", "--quiet", "--silence", "--decode-fds", "--decode-pids"], "oeEsabIPSuX", { skip: new Set(["--attach"]), skipLetters: "p" }),
  ltrace: anviDelegating(["--output", "--trace", "--library", "--exclude", "--debug", "--indent", "--align", "--string-maxlength"], "oelxsu", { skip: new Set(["--attach"]), skipLetters: "p" }),
  valgrind: anviDelegating(["--tool", "--log-file", "--xml-file", "--suppressions", "--vgdb-prefix", "--leak-check", "--show-leak-kinds", "--errors-for-leak-kinds", "--track-origins", "--main-stacksize", "--max-stackframe", "--num-callers", "--gen-suppressions", "--trace-children", "--child-silent-after-fork", "--fair-sched", "--log-fd", "--xml-fd", "--input-fd", "--smc-check", "--read-var-info", "--sim-hints", "--vgdb", "--vgdb-error", "--fullpath-after", "--extra-debuginfo-path", "--error-exitcode"], "", { queryLetters: "h" }),
  "perf-stat": anviDelegating(["--output", "--event", "--pid", "--tid", "--cpu", "--field-separator", "--interval-print", "--interval-count", "--log-fd", "--pre", "--post", "--repeat", "--timeout", "--cgroup", "--for-each-cgroup", "--scale"], "oeptCxI", { queryLetters: "h" }),
  "perf-record": anviDelegating(["--output", "--event", "--pid", "--tid", "--cpu", "--freq", "--count", "--mmap-pages", "--call-graph", "--data", "--switch-output", "--switch-max-files", "--buffer-size", "--weight", "--transaction", "--clockid"], "oeptCFcm", { queryLetters: "h" }),
  busybox: anviDelegating([], "", { query: new Set(["--list", "--list-full", "--install"]), queryLetters: "" }),
  setarch: anviDelegating([], "", { words: 1 }),
  linux32: anviDelegating([], ""),
  linux64: anviDelegating([], ""),
  script: anviDelegating(["--output-file", "--input-file", "--log-io", "--log-timing", "--log-out", "--log-in", "--flush-time"], "OIBT"),
  mpirun: anviDelegating(["--np", "--n", "--host", "--hostfile", "--machinefile", "--map-by", "--rank-by", "--bind-to", "--prefix", "--report-bindings", "--display-map", "--tune", "--hetero-nodes"], "", {
    queryLetters: "", dash: new Set(["-np", "-n", "-host", "-hostfile", "-machinefile", "-x", "-prefix", "-map-by", "-rank-by", "-bind-to"]),
    dashSkip: new Set(["-wdir", "-wd"]), skip: new Set(["--wdir", "--wd"]),
  }),
  watchexec: anviDelegating(["--watch", "--exts", "--filter", "--ignore", "--delay", "--debounce", "--timeout", "--signal", "--project-origin", "--filter-file", "--ignore-file", "--poll", "--shell"], "wefs", { skip: new Set(["--workdir"]) }),
  parallel: anviDelegating(["--jobs", "--joblog", "--tagstring", "--delay", "--timeout", "--max-args", "--max-procs", "--replace", "--halt", "--retries", "--results"], "jnPI", { query: new Set(["--citation"]), skip: new Set(["--workdir", "--wd"]) }),
  fakeroot: anviDelegating(["--lib", "--libpath", "--load", "--save", "--faked"], "lifs", { queryLetters: "hv" }),
  eatmydata: anviDelegating([], "", { queryLetters: "h" }),
  catchsegv: anviDelegating([], "", { queryLetters: "h" }),
  proxychains: anviDelegating(["--config-file"], "f", { queryLetters: "h" }),
  proxychains4: anviDelegating(["--config-file"], "f", { queryLetters: "h" }),
  srun: anviDelegating(["--ntasks", "--cpus-per-task", "--nodes", "--partition", "--time", "--account", "--job-name", "--output", "--error", "--mem", "--gres", "--qos", "--constraint", "--reservation", "--nodelist", "--exclude", "--cpu-bind", "--mem-bind", "--distribution", "--hint", "--threads-per-core", "--sockets-per-node", "--cores-per-socket", "--ntasks-per-node", "--ntasks-per-socket", "--ntasks-per-core", "--mincpus", "--tmp", "--signal", "--kill-command"], "ncNptAJoewxdm", { skip: new Set(["--chdir"]), skipLetters: "D" }),
};
ANVI_DELEGATING.mpiexec = ANVI_DELEGATING.mpirun!;

function anviDelegatingWrites(words: string[], dir: string | undefined, env: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde(), targetTilde: TildeState = tilde): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = ANVI_DELEGATING[head]!;
  const args = words.slice(1);
  let at = 0, call: string | undefined, currentDir = dir;
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (head !== "script") break;
      continue;
    }
    if (word === "-h" && spec.queryLetters === "" && spec.dash.size) return [];
    if (word === "-V" && spec.queryLetters === "" && spec.dash.size) return [];
    if (spec.dashSkip.has(word)) { currentDir = anviChdir(currentDir, args[++at]); continue; }
    const dashMoved = [...spec.dashSkip].find((dash) => word.startsWith(`${dash}=`));
    if (dashMoved) { currentDir = anviChdir(currentDir, word.slice(dashMoved.length + 1)); continue; }
    if (spec.dash.has(word)) { at++; continue; }
    if ([...spec.dash].some((dash) => word.startsWith(dash) && /^(?:=|\d)/.test(word.slice(dash.length)))) continue;
    if (word === "-mca" || word === "--mca") { at += 2; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) {
        if ((head === "watchexec" || head === "parallel") && (name === "--workdir" || name === "--wd")) { currentDir = anviChdir(currentDir, eq === -1 ? args[++at] : word.slice(eq + 1), targetTilde); continue; }
        if (head === "srun" && name === "--chdir") { currentDir = anviChdir(currentDir, eq === -1 ? args[++at] : word.slice(eq + 1), targetTilde); continue; }
        if ((head === "mpirun" || head === "mpiexec") && (name === "--wdir" || name === "--wd")) { currentDir = anviChdir(currentDir, eq === -1 ? args[++at] : word.slice(eq + 1), targetTilde); continue; }
        return [];
      }
      if (head === "script" && name === "--command") { call = eq === -1 ? args[++at] : word.slice(eq + 1); continue; }
      if (spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (spec.queryLetters.includes(letter)) return [];
      if (spec.skipLetters.includes(letter)) {
        if (head === "srun" && letter === "D") {
          const rest = word.slice(j + 1).replace(/^=/, "");
          currentDir = anviChdir(currentDir, rest || args[at + 1], targetTilde);
          consumed = !rest;
          break;
        }
        return [];
      }
      if (head === "script" && letter === "c") {
        call = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1];
        consumed = j === word.length - 1;
        break;
      }
      if (spec.letters.includes(letter)) {
        if (!(j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1])) return [];
        consumed = j === word.length - 1;
        break;
      }
    }
    if (consumed) at++;
  }
  if (head === "script") return call === undefined ? [] : anviCallWrites(call, currentDir, exportedCdpath(env), exportedTilde(tilde));
  if (head === "setarch" && args[at] === "") return [];
  const rest = args.slice(at + spec.words);
  return rest.length ? anviWrites(rest, currentDir, exportedCdpath(env), tilde, targetTilde) : [];
}


const wrapperCdpath = (head: string, word: string, next: string | undefined, env: CdpathState, child: CdpathState): CdpathState => {
  if (/^[A-Za-z_]\w*=/.test(word)) {
    if (head !== "env" && head !== "sudo") return child;
    const state: DirState = { dir: "", known: false, pushed: [], oldDir: "", oldKnown: false, oldExported: true, oldPlaced: false, pwd: undefined, pwdKnown: true, homeDir: os.homedir(), homeKnown: true, ...child };
    return applyCdpathAssign(state, word) ? { cdpath: state.cdpath, cdpathKnown: state.cdpathKnown, cdpathExported: true } : child;
  }
  if (head === "env" && (/^--(?:i|ig|ign|igno|ignor|ignore|ignore-|ignore-e|ignore-en|ignore-env|ignore-envi|ignore-envir|ignore-enviro|ignore-environ|ignore-environm|ignore-environme|ignore-environmen|ignore-environment)$/.test(word) || /^-[^-]*i/.test(word))) return { cdpath: "", cdpathKnown: true, cdpathExported: false };
  if (head === "env" && /^--(?:u|un|uns|unse|unset)(?:=CDPATH)?$/.test(word) && (word.includes("=") || next === "CDPATH")) return { cdpath: "", cdpathKnown: true, cdpathExported: false };
  if (head === "env" && (/^-[^-]*uCDPATH$/.test(word) || (/^-[^-]*u$/.test(word) && next === "CDPATH"))) return { cdpath: "", cdpathKnown: true, cdpathExported: false };
  if (head === "sudo" && /^--preserve-env=/.test(word) && word.slice("--preserve-env=".length).split(",").includes("CDPATH")) return exportedCdpath(env);
  return child;
};

const wrapperTilde = (head: string, word: string, next: string | undefined, tilde: TildeState, child: TildeState): TildeState => {
  if (/^[A-Za-z_]\w*=/.test(word)) {
    if (head !== "env" && head !== "sudo") return child;
    const state: DirState = { dir: tilde.here, known: true, pushed: [], oldDir: child.oldDir, oldKnown: child.oldKnown, oldExported: child.oldExported, oldPlaced: child.oldPlaced, pwd: child.pwd, pwdKnown: child.pwdKnown, homeDir: os.homedir(), homeKnown: true, cdpath: "", cdpathKnown: true, cdpathExported: false };
    return applyOldAssign(state, word, true) ? { ...tildeOf(state), here: tilde.here } : child;
  }
  if (head === "env" && (/^--(?:i|ig|ign|igno|ignor|ignore|ignore-|ignore-e|ignore-en|ignore-env|ignore-envi|ignore-envir|ignore-enviro|ignore-environ|ignore-environm|ignore-environme|ignore-environmen|ignore-environment)$/.test(word) || /^-[^-]*i/.test(word) || word === "-")) return unsetTilde(child);
  if (head === "env" && /^--(?:u|un|uns|unse|unset)(?:=OLDPWD)?$/.test(word) && (word.includes("=") || next === "OLDPWD")) return unsetTilde(child);
  if (head === "env" && (/^-[^-]*uOLDPWD$/.test(word) || (/^-[^-]*u$/.test(word) && next === "OLDPWD"))) return unsetTilde(child);
  if (head === "sudo" && (/^--preserve-env$/.test(word) || (/^--preserve-env=/.test(word) && word.slice("--preserve-env=".length).split(",").includes("OLDPWD")) || /^-[^-]*E/.test(word))) return exportedTilde(tilde);
  return child;
};

const anviFrontWrites = (words: string[], dir: string | undefined, env: CdpathState, tilde: TildeState, targetTilde: TildeState): string[] | undefined => {
  if (/^[A-Za-z_]\w*=/.test(words[0] ?? "")) {
    const state: DirState = { dir: dir ?? "", known: dir !== undefined, pushed: [], oldDir: tilde.oldDir, oldKnown: tilde.oldKnown, oldExported: tilde.oldExported, oldPlaced: tilde.oldPlaced, pwd: tilde.pwd, pwdKnown: tilde.pwdKnown, homeDir: os.homedir(), homeKnown: true, ...env };
    const cdpathAssigned = applyCdpathAssign(state, words[0]!);
    const oldAssigned = applyOldAssign(state, words[0]!, true);
    return anviWrites(words.slice(1), dir, cdpathAssigned ? { cdpath: state.cdpath, cdpathKnown: state.cdpathKnown, cdpathExported: true } : env, oldAssigned ? { ...tildeOf(state), here: tilde.here } : tilde, targetTilde);
  }
  if (["then", "else", "do", "!", "{", "}", "if", "elif", "while", "until", "coproc"].includes(words[0] ?? "")) return anviWrites(words.slice(1), dir, env, tilde, targetTilde);
  if (["fi", "done", "esac"].includes(words[0] ?? "")) return [];
  if (words[0] === "case") {
    const at = words.findIndex((word) => word === ")" || word.endsWith(")"));
    return at === -1 ? [] : anviWrites(words.slice(at + 1), dir, env, tilde, targetTilde);
  }
  return undefined;
};

function anviWrites(words: string[], dir: string | undefined, env: CdpathState = defaultCdpath(), tildeIn: TildeState = defaultTilde(), targetTilde: TildeState = tildeIn): string[] {
  const tilde: TildeState = { ...tildeIn };
  if (words[0] === "") return [];
  const front = anviFrontWrites(words, dir, env, tilde, targetTilde);
  if (front !== undefined) return front;
  const head = path.basename(words[0] ?? "");
  if (head === "env") {
    let splitAt = -1, splitValue: string | undefined, splitEnd = -1, movedDir = dir;
    let splitEnv = exportedCdpath(env);
    let splitTilde = exportedTilde(tilde);
    for (let at = 1; at < words.length; at++) {
      const word = words[at]!;
      splitEnv = wrapperCdpath("env", word, words[at + 1], env, splitEnv);
      splitTilde = wrapperTilde("env", word, words[at + 1], tilde, splitTilde);
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!word.startsWith("-") || word === "-" || word === "--") break;
      const moved = anviWrapperChdir("env", word, words[at + 1], WRAPPERS.env!);
      if (moved) { movedDir = anviChdir(dir, moved.value, targetTilde); if (moved.consumed) at++; continue; }
      let attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
      let separated = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word);
      if (attached === undefined && !separated && /^-[^-]/.test(word)) {
        for (let i = 1; i < word.length; i++) {
          if (word[i] === "S") { if (i + 1 < word.length) attached = word.slice(i + 1); else separated = true; break; }
          if (word[i] === "u" || word[i] === "C") break;
        }
      }
      if (attached !== undefined) { splitAt = at; splitValue = attached; splitEnd = at + 1; break; }
      if (separated) { splitAt = at; splitValue = words[at + 1]; splitEnd = at + 2; break; }
      if (takesValue(word, WRAPPERS.env!) || /^--(?:u|un|uns|unse|unset)$/.test(word)) at++;
    }
    if (splitAt !== -1 && splitValue !== undefined) {
      const inner = splitStringWords(splitValue);
      if (inner[0] === "") return [];
      return anviWrites([...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitEnd)], movedDir, splitEnv, splitTilde, targetTilde);
    }
  }
  if (head === "time") {
    const run = timeRun(words);
    if (run.stopped || !words[run.at]) return [];
    const placed = run.target ? anviPlace(dir, run.target, targetTilde) : undefined;
    return [...(placed ? [placed] : []), ...anviWrites(words.slice(run.at), dir, env, tilde, targetTilde)];
  }
  if (head === "chroot") {
    let skipChdir = false, at = 1;
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") { at++; break; }
      if (!word.startsWith("-") || word === "-") break; if (!word.startsWith("--")) return [];
      const eq = word.indexOf("=");
      const long = anviLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["groups", "userspec", "skip-chdir", "help", "version"]);
      if (long === undefined || long === "help" || long === "version") return [];
      if (long === "skip-chdir") { if (eq !== -1) return []; skipChdir = true; continue; }
      if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return []; if (eq === -1) at++;
    }
    return words[at] === "/" && words[at + 1] ? anviWrites(words.slice(at + 1), skipChdir ? dir : "/", exportedCdpath(env), tilde, targetTilde) : [];
  }
  if (head === "env" || head === "sudo" || head === "nice" || head === "exec" || head === "command" || head === "builtin" || head === "nohup") {
    const wrapper = WRAPPERS[head]!;
    let at = 1, currentDir = dir;
    let childEnv: CdpathState = head === "command" || head === "builtin" || head === "exec" ? env : head === "sudo" ? { cdpath: "", cdpathKnown: true, cdpathExported: false } : exportedCdpath(env);
    let childTilde: TildeState = head === "command" || head === "builtin" || head === "exec" ? tilde : head === "sudo" ? unsetTilde(tilde) : exportedTilde(tilde);
    for (; at < words.length; at++) {
      const word = words[at]!;
      childEnv = wrapperCdpath(head, word, words[at + 1], env, childEnv);
      childTilde = wrapperTilde(head, word, words[at + 1], tilde, childTilde);
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!word.startsWith("-") || word === "-") break;
      if (word === "--") { at++; break; }
      if (word.startsWith("--") && ANVI_WRAPPER_LONGS[head]) {
        const eq = word.indexOf("=");
        const long = anviLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ANVI_WRAPPER_LONGS[head]!);
        if (long === undefined || ["help", "version", "list", "edit", "remove-timestamp", "reset-timestamp", "chroot"].includes(long)) return [];
        if (long === "login") currentDir = undefined;
        if (wrapper.values.has(`--${long}`) && long !== "chdir" && long !== "argv0" && long !== "prompt" && !(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
        if (long !== "chdir" && long !== "split-string" && long !== "unset") {
          if (wrapper.values.has(`--${long}`) && eq === -1) at++;
          continue;
        }
      } else if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
      if (head === "env" && (/^--(?:u|un|uns|unse|unset)=$/.test(word) || (/^--(?:u|un|uns|unse|unset)$/.test(word) && words[at + 1] === ""))) return [];
      if (head === "env" && /^-[^-]*u$/.test(word) && words[at + 1] === "") return [];
      const moved = anviWrapperChdir(head, word, words[at + 1], wrapper);
      if (moved) { currentDir = anviChdir(dir, moved.value, targetTilde); if (moved.consumed) at++; continue; }
      if (head === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
      if (head === "sudo" && /^-[^-]/.test(word)) {
        for (let i = 1; i < word.length; i++) {
          const letter = word[i]!;
          if (letter === "h" || letter === "V" || letter === "l" || letter === "e" || letter === "K") return [];
          if (letter === "i") currentDir = undefined;
          if ("ugphCUrtDT".includes(letter)) {
            if (letter !== "p" && i === word.length - 1 && !words[at + 1]) return [];
            break;
          }
        }
      }
      if (head === "nice" && /^-[^-]*n$/.test(word) && !words[at + 1]) return [];
      if (head === "env" && /^-[^-]/.test(word)) {
        for (let i = 1; i < word.length; i++) {
          if (word[i] === "C") break;
          if (word[i] === "u" || word[i] === "S") break;
        }
      }
      if (takesValue(word, wrapper)) at++;
    }
    return words[at] ? anviWrites(words.slice(at), currentDir, childEnv, childTilde, targetTilde) : [];
  }
  if (head === "stdbuf" || head === "ionice" || head === "setsid" || head === "xargs") {
    const values = head === "stdbuf" ? /^(?:-[ioe]|--(?:input|output|error))$/
      : head === "ionice" ? /^(?:-[cnpu]|--(?:class|classdata|pid|uid))$/
      : head === "xargs" ? /^(?:-[ILnPsdEa]|--(?:replace|max-lines|max-args|max-procs|max-chars|delimiter|eof|arg-file|process-slot-var))$/ : /$^/;
    const longs = head === "stdbuf" ? ["input", "output", "error", "help", "version"]
      : head === "ionice" ? ["class", "classdata", "pid", "uid", "ignore", "help", "version"]
      : head === "xargs" ? ["null", "delimiter", "eof", "replace", "max-lines", "max-args", "max-procs", "max-chars", "verbose", "exit", "no-run-if-empty", "open-tty", "process-slot-var", "arg-file", "show-limits", "help", "version"]
      : ["ctty", "wait", "help", "version"];
    const longValues = new Set(["input", "output", "error", "class", "classdata", "pid", "uid", "delimiter", "eof", "replace", "max-lines", "max-args", "max-procs", "max-chars", "process-slot-var", "arg-file"]);
    const args = words.slice(1);
    let at = 0;
    while (args[at]?.startsWith("-") && args[at] !== "--") {
      const word = args[at]!;
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const long = anviLong(eq === -1 ? word.slice(2) : word.slice(2, eq), longs);
        if (long === undefined || long === "help" || long === "version" || long === "show-limits") return [];
        if (longValues.has(long) && eq !== -1 && (head === "stdbuf" || head === "ionice") && !word.slice(eq + 1)) return [];
        if (longValues.has(long) && eq === -1) { if (!args[at + 1]) return []; at++; }
        at++;
        continue;
      }
      if ((head === "ionice" || head === "setsid") && /^-[a-zA-Z]*[hV]/.test(word)) return [];
      if (values.test(word) && !args[at + 1]) return [];
      at += values.test(word) ? 2 : 1;
    }
    if (args[at] === "--") at++;
    return args[at] ? anviWrites(args.slice(at), dir, exportedCdpath(env), tilde, targetTilde) : [];
  }
  if (head === "timeout") {
    const args = words.slice(1);
    let at = 0;
    while (args[at]?.startsWith("-")) {
      const word = args[at]!;
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const long = anviLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["foreground", "kill-after", "preserve-status", "signal", "verbose", "help", "version"]);
        if (long === undefined || long === "help" || long === "version") return [];
        if ((long === "kill-after" || long === "signal") && eq !== -1 && !word.slice(eq + 1)) return [];
        if ((long === "kill-after" || long === "signal") && eq === -1) { if (!args[at + 1]) return []; at++; }
        at++;
        continue;
      }
      if (/^(?:-k|-s)$/.test(word) && !args[at + 1]) return [];
      at += /^(?:-k|-s)$/.test(word) ? 2 : 1;
    }
    if (args[at] === undefined || args[at] === "") return [];
    return args[at + 1] ? anviWrites(args.slice(at + 1), dir, exportedCdpath(env), tilde, targetTilde) : [];
  }
  if (head === "find") {
    const targets: string[] = [];
    const values = new Set(["-name", "-iname", "-path", "-ipath", "-regex", "-iregex", "-lname", "-ilname", "-printf", "-fprintf", "-fprint", "-fprint0", "-fls", "-newer", "-user", "-group", "-uid", "-gid", "-perm", "-size", "-maxdepth", "-mindepth", "-D", "-files0-from", "-context"]);
    for (let at = 1; at < words.length; at++) {
      const word = words[at]!;
      if (word === "-help" || word === "--help" || word === "--version") return [];
      if (values.has(word)) { at += word === "-fprintf" ? 2 : 1; continue; }
      if (!/^-(?:exec|execdir|ok|okdir)$/.test(word)) continue;
      const inner: string[] = [];
      let end = at + 1;
      for (; end < words.length; end++) {
        if (words[end] === ";" || words[end] === "\\;" || (words[end] === "+" && inner.at(-1) === "{}")) break;
        inner.push(words[end]!);
      }
      if (end >= words.length) break;
      targets.push(...anviWrites(inner, word === "-exec" || word === "-ok" ? dir : undefined, exportedCdpath(env), tilde, targetTilde));
      at = end;
    }
    return [...new Set(targets)];
  }
  if (/^-?(?:sh|bash|dash|ash|ksh|mksh|zsh|fish|csh|tcsh)$/.test(head)) return anviShellWrites(words, dir, env, tilde); if (head === "perf") {
    const sub = words[1];
    return sub === "stat" || sub === "record" ? anviDelegatingWrites([`perf-${sub}`, ...words.slice(2)], dir, env, tilde, targetTilde) : [];
  }
  if (Object.hasOwn(ANVI_DELEGATING, head)) return anviDelegatingWrites(words, dir, env, tilde, targetTilde); if (["pnpm", "npm", "npx", "pnpx", "yarn", "bun", "bunx"].includes(head)) return anviJsRunnerWrites(words, dir, env, tilde, targetTilde);
  if (head === "eval") { const rest = words[1] === "--" ? words.slice(2) : words.slice(1); return rest.length ? anviCallWrites(rest.join(" "), dir, env, tilde) : []; } if (Object.hasOwn(ANVI_RUNNERS, head)) return anviRunnerWrites(words, dir, env, tilde, targetTilde); if (Object.hasOwn(ANVI_LAUNCHERS, head)) return anviLauncherWrites(words, dir, env, tilde, targetTilde);
  if (head === "su" || head === "sg" || head === "runuser" || Object.hasOwn(ANVI_SESSION, head)) return anviSessionWrites(words, dir, env, tilde, targetTilde);
  const spec = ANVI[head];
  if (!spec) return [];
  const args = words.slice(1);
  const known = [...spec.out, ...spec.values, "--help", "--version", "--debug", "--force", "--fix-sad-tables", "--quiet", "--no-progress", "--as-markdown", "--display-db-calls", "--force-use-my-tree", "--force-overwrite", "--tmp-dir", "--I-know-this-is-not-a-good-idea", "--include-stray-KOs", ...(head === "anvi-export-collection" ? ["--list-collections"] : [])];
  const targets = new Map<string, string | undefined>();
  const anviKnownOption = (word: string): boolean => {
    if (word.startsWith("--")) {
      const name = word.split("=")[0]!;
      return known.includes(name) || known.filter((option) => option.startsWith(name)).length === 1;
    }
    return word.length === 2 && (spec.short + spec.valueShorts + "h").includes(word[1]!);
  };
  for (let at = 0; at < args.length; at++) {
    const arg = args[at]!;
    if (arg === "--") break;
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      let name = eq === -1 ? arg : arg.slice(0, eq);
      if (head === "anvi-draw-kegg-pathways" && /^--(?:h|he|hel|v|ve|ver|vers|versi|versio)$/.test(name)) return [];
      if (!known.includes(name) && head !== "anvi-draw-kegg-pathways") {
        const matches = known.filter((option) => option.startsWith(name));
        if (matches.length > 1) continue;
        if (matches.length === 1) name = matches[0]!;
      }
      if (name === "--help" || name === "--version" || name === "--list-collections") return [];
      if (spec.out.includes(name) || name === "--tmp-dir") {
        const next = args[at + 1];
        if (eq !== -1) targets.set(name, arg.slice(eq + 1));
        else if (anviOutputValue(next)) targets.set(name, args[++at]);
        else {
          targets.set(name, undefined);
          if (next !== undefined && next.startsWith("-") && next !== "-" && !anviKnownOption(next)) at++;
        }
      }
      else if (eq === -1 && spec.values.includes(name) && (anviValue(args[at + 1]) || anviHelpWord(args[at + 1]))) at++;
    } else if (arg.startsWith("-") && arg.length > 1 && !/^-[0-9]/.test(arg)) {
      const cluster = arg.slice(1);
      for (let j = 0; j < cluster.length; j++) {
        const letter = cluster[j]!;
        const rest = cluster.slice(j + 1);
        if (letter === "h") return [];
        if (spec.short.includes(letter)) {
          const dest = letter === "O" && spec.out.includes("--output-file-prefix") ? "--output-file-prefix"
            : letter === "F" ? "--functional-occurrence-table-output"
            : letter === "o" && spec.out.includes("--output-file") ? "--output-file"
            : letter === "o" && spec.out.includes("--output-dir") ? "--output-dir"
            : letter === "n" && spec.out.includes("--nonspecific-output") ? "--nonspecific-output"
            : letter === "r" && spec.out.includes("--report-file") ? "--report-file" : spec.out[0]!;
          const attached = rest.replace(/^=/, "");
          const next = args[at + 1];
          if (attached) targets.set(dest, attached);
          else if (anviOutputValue(next)) targets.set(dest, args[++at]);
          else {
            targets.set(dest, undefined);
            if (next !== undefined && next.startsWith("-") && next !== "-" && !anviKnownOption(next)) at++;
          }
          break;
        }
        if (spec.valueShorts.includes(letter)) {
          if (!rest && (anviValue(args[at + 1]) || anviHelpWord(args[at + 1]))) at++;
          break;
        }
      }
    }
  }
  return [...new Set([...targets.values()].map(anviCounted).filter((target): target is string => target !== undefined).map((target) => anviPlace(dir, target, targetTilde)).filter((target): target is string => target !== undefined))];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  let noexec = false;
  const stack: boolean[] = [];
  let depth = 0;
  return segments(line, cwd).flatMap(({ words, raw, dir, dirKnown, writes, runDir, runDirKnown, depth: segmentDepth, cdpath, cdpathKnown, cdpathExported, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown }) => {
    while (depth < segmentDepth) { stack.push(noexec); depth++; }
    while (depth > segmentDepth) { noexec = stack.pop()!; depth--; }
    const here = dir;
    const segmentTilde: TildeState = { oldDir, oldKnown, oldExported, oldPlaced, pwd: pwd ?? undefined, pwdKnown, here: dir };
    const placed = (target: string, baseDir: string, baseKnown: boolean): string[] => {
      if (/^~[-+](?:$|\/)/.test(target)) {
        const expanded = expandTilde(target, segmentTilde, here);
        return expanded === undefined || expanded.path === "" || !(baseKnown || expanded.shell || path.isAbsolute(expanded.path)) ? [] : [path.resolve(baseDir, expanded.path)];
      }
      return baseKnown || path.isAbsolute(target) ? [path.resolve(baseDir, target)] : [];
    };
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const base = [...writes.filter(Boolean).flatMap((target) => placed(target, here, dirKnown)),
      ...(edits ? rest.filter((word) => word !== "" && !word.startsWith("-")).flatMap((target) => placed(target, runDir, runDirKnown)) : [])];
    const setState = anviSetNoexec(raw, noexec);
    if (setState !== undefined) { noexec = setState; return base; }
    if (noexec) return [];
    const counted = [...new Set(anviWrites(raw, dirKnown ? here : undefined, { cdpath: cdpath ?? "", cdpathKnown: cdpathKnown ?? true, cdpathExported: cdpathExported ?? false }, segmentTilde))].filter((target) => !base.includes(target));
    return [...base, ...counted];
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, runDir, runDirKnown, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown }) => {
    const segmentTilde: TildeState = { oldDir, oldKnown, oldExported, oldPlaced, pwd: pwd ?? undefined, pwdKnown, here: dir };
    let base = runDir, baseKnown = runDirKnown, args = rest;
    if (verb === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1)) if (args[0] === "-C" && args[1]) { const placed = anviChdir(baseKnown ? base : undefined, args[1], segmentTilde); baseKnown = placed !== undefined; if (placed !== undefined) base = placed; }
      if (args[0] !== "rm") return [];
      args = args.slice(1);
    } else if (verb !== "rm" && verb !== "unlink") return [];
    return args.filter((word) => !word.startsWith("-")).flatMap((target) => {
      if (/^~[-+](?:$|\/)/.test(target)) {
        const expanded = expandTilde(target, segmentTilde, dir);
        return expanded === undefined || expanded.path === "" || !(baseKnown || expanded.shell || path.isAbsolute(expanded.path)) ? [] : [path.resolve(base, expanded.path)];
      }
      return baseKnown || path.isAbsolute(target) ? [path.resolve(base, target)] : [];
    });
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
function worktreeTarget(words: string[], dir: string, known: boolean, tilde: TildeState = defaultTilde()): { target: string; base: string; known: boolean } | undefined {
  if (words[0] !== "git") return undefined;
  let at = 1, base = dir, baseKnown = known;
  for (; words[at]?.startsWith("-"); at++) {
    if (words[at] === "-C" && words[at + 1]) { const placed = anviChdir(baseKnown ? base : undefined, words[++at]!, tilde); baseKnown = placed !== undefined; if (placed !== undefined) base = placed; }
    else if (words[at] === "-c") at++;
  }
  if (words[at] !== "worktree" || words[at + 1] !== "add") return undefined;
  for (at += 2; at < words.length; at++) {
    if (/^(?:-b|-B|--reason)$/.test(words[at]!)) at++;
    else if (!words[at]!.startsWith("-")) return { target: words[at]!, base, known: baseKnown };
  }
  return undefined;
}

/** The guard's decision on one shell command line. */
function decideCommand(line: string, cwd: string): Verdict {
  for (const { words, dir: segmentDir, runDir: dir, runDirKnown, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown } of segments(line, cwd)) {
    const [tool, ...args] = command(words);
    if ((tool === "vibestack" || tool === "spec") && args[0] === "accept" && args.some((arg) => /^(?:--)?unproved$/.test(arg))) return { kind: "ask", reason: UNPROVED_REASON };
    const remoteArgs = tool === "vibestack-remote" ? args
      : (tool === "vibestack" || tool === "spec") && args[0] === "remote" ? args.slice(1) : undefined;
    if (remoteArgs && (/^(?:destroy|setup|add|enable|disable)$/.test(remoteArgs[0] ?? "")
      || (remoteArgs[0] === "gc" && remoteArgs.includes("--yes")))) return { kind: "ask", reason: REMOTE_REASON };
    const worktree = worktreeTarget(words, dir, runDirKnown, { oldDir, oldKnown, oldExported, oldPlaced, pwd: pwd ?? undefined, pwdKnown, here: segmentDir });
    if (worktree && (worktree.known || path.isAbsolute(worktree.target) || TEMPORARY_WORD.test(worktree.target))) {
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
