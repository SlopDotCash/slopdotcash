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
  time: { options: true, values: new Set(["--output", "--format"]), letters: "of" },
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

const documentLong = (name: string, longs: string[]): string | undefined => {
  if (longs.includes(name)) return name;
  const matches = longs.filter((long) => long.startsWith(name));
  return matches.length === 1 ? matches[0] : undefined;
};

const DOCUMENT_WRAPPER_LONGS: Record<string, string[]> = {
  env: ["ignore-environment", "null", "unset", "chdir", "split-string", "block-signal", "default-signal", "ignore-signal", "list-signal-handling", "debug", "help", "version", "argv0"],
  sudo: ["askpass", "background", "bell", "chdir", "chroot", "close-from", "command-timeout", "edit", "group", "help", "host", "list", "login", "non-interactive", "other-user", "preserve-env", "preserve-groups", "prompt", "remove-timestamp", "reset-timestamp", "role", "set-home", "shell", "stdin", "type", "user", "validate", "version"],
  time: ["append", "format", "output", "portability", "verbose", "help", "version"],
  nice: ["adjustment", "help", "version"],
};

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
      const chdir = documentWrapperChdir(name, word, words[at + 1], wrapper);
      if (chdir && !chdir.value) return [];
      if (word.startsWith("--") && DOCUMENT_WRAPPER_LONGS[name]) {
        const eq = word.indexOf("=");
        const long = documentLong(eq === -1 ? word.slice(2) : word.slice(2, eq), DOCUMENT_WRAPPER_LONGS[name]!);
        if (long === undefined) return [];
        if (long === "help" || long === "version" || (name === "sudo" && ["list", "edit", "validate", "remove-timestamp", "reset-timestamp", "chroot"].includes(long))) return [];
        if (name === "env" && long === "unset" && !(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
        if (name === "sudo" && ["user", "group", "close-from", "command-timeout", "host", "role", "type", "other-user"].includes(long) && !(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
        if (wrapper.values.has(`--${long}`) && eq === -1 && name !== "env") { at++; continue; }
        if (name !== "env") continue;
      } else if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
      if (name === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
      if ((name === "sudo" || name === "time") && /^-[^-]/.test(word)) {
        for (const letter of word.slice(1)) {
          if (letter === "V" || (name === "sudo" && "hlKev".includes(letter))) return [];
          if (name === "sudo" && letter === "R") return [];
          if (name === "sudo" && ["u", "g", "T", "r", "t"].includes(letter) && !(word.slice(word.indexOf(letter) + 1) || words[at + 1])) return [];
          if (wrapper.letters.includes(letter)) break;
        }
      }
      if (name === "env") {
        let split: string | undefined, splitAt = -1;
        const attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
        if (attached !== undefined) { split = attached; splitAt = at + 1; }
        else if (/^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word)) { split = words[at + 1]; splitAt = at + 2; }
        else if (/^-[^-]/.test(word)) {
          for (let i = 1; i < word.length; i++) {
            if (word[i] === "u") { if (!(i + 1 < word.length ? word.slice(i + 1) : words[at + 1])) return []; break; }
            if (word[i] === "C") break;
            if (word[i] === "S") { split = i + 1 < word.length ? word.slice(i + 1) : words[at + 1]; splitAt = i + 1 < word.length ? at + 1 : at + 2; break; }
          }
        }
        if (split !== undefined) { const inner = splitStringWords(split); return simple([...(/^-/.test(inner[0] ?? "") || inner[0] === "" ? ["env"] : []), ...inner, ...words.slice(splitAt)]); }
      }
      if (takesValue(word, wrapper)) at++;
    }
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
const frontRunDir = (words: string[], dir: string, known = true, home: HomeState = defaultHome(), tilde: TildeState = defaultTilde()): { dir: string; known: boolean } => {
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
        const moved = documentWrapperChdir("env", word, words[i + 1], wrapper);
        if (moved) {
          const next = documentChdir(entryKnown ? entryDir : undefined, moved.value, home, tilde);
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
        return frontRunDir([...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)], movedDir, movedKnown, home, tilde);
      }
    }
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      const moved = documentWrapperChdir(name, word, words[at + 1], wrapper);
      if (moved) {
        const next = documentChdir(entryKnown ? entryDir : undefined, moved.value, home, tilde);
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

export interface Segment { words: string[]; raw: string[]; dir: string; dirKnown: boolean; writes: string[]; depth: number; runDir: string; runDirKnown: boolean; noexec: boolean; skipped?: boolean; home: string; homeKnown: boolean; homeSet: boolean; cdpath?: string | null; cdpathKnown?: boolean; cdpathExported?: boolean; oldDir?: string; oldKnown?: boolean; oldExported?: boolean; oldPlaced?: boolean; pwd?: string | null; pwdKnown?: boolean }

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

interface HomeState { home: string; homeKnown: boolean; homeSet: boolean }
interface TildeState { oldDir: string; oldKnown: boolean; oldExported: boolean; oldPlaced: boolean; pwd: string | undefined; pwdKnown: boolean; here: string }
type DirState = { dir: string; known: boolean; pushed: DirEntry[]; failed?: boolean; tilde: TildeState; prefixTilde?: TildeState; home: HomeState; prefixHome?: HomeState; cdpath: CdpathState; prefixCdpath?: CdpathState };
const defaultHome = (): HomeState => ({ home: os.homedir(), homeKnown: true, homeSet: true });
const expandHome = (target: string, home: HomeState): string | undefined => {
  if (!/^~(?=$|\/)/.test(target)) return target;
  if (!home.homeSet) return os.homedir() + target.slice(1);
  return home.homeKnown ? home.home + target.slice(1) : undefined;
};
const OLD_UNSET = "\u0000unset";
const OLD_EMPTY = "\u0000empty";
const OLD_UNKNOWN = "\u0000unknown";
const defaultTilde = (): TildeState => ({ oldDir: "", oldKnown: false, oldExported: true, oldPlaced: false, pwd: undefined, pwdKnown: true, here: "" });
const exportedTilde = (tilde: TildeState): TildeState => tilde.oldExported
  ? { ...tilde, pwd: undefined, pwdKnown: true }
  : { oldDir: OLD_UNSET, oldKnown: true, oldExported: false, oldPlaced: false, pwd: undefined, pwdKnown: true, here: tilde.here };
const unsetTilde = (tilde: TildeState): TildeState => ({ oldDir: OLD_UNSET, oldKnown: true, oldExported: false, oldPlaced: false, pwd: undefined, pwdKnown: true, here: tilde.here });
const expandTilde = (target: string, home: HomeState, tilde: TildeState, dir: string): { path: string; shell: boolean } | undefined => {
  if (/^~(?=$|\/)/.test(target)) {
    const expanded = expandHome(target, home);
    return expanded === undefined ? undefined : { path: expanded, shell: path.isAbsolute(expanded) };
  }
  if (target === "~-" || target.startsWith("~-/")) {
    if (!tilde.oldKnown) return undefined;
    if (tilde.oldDir === OLD_UNSET) return { path: target, shell: false };
    if (tilde.oldDir === OLD_EMPTY) return { path: target.slice(2) || target, shell: target !== "~-" };
    return { path: (tilde.oldPlaced && tilde.oldDir === "" ? "." : tilde.oldDir) + target.slice(2), shell: tilde.oldPlaced || path.isAbsolute(tilde.oldDir) };
  }
  if (target === "~+" || target.startsWith("~+/")) {
    if (!tilde.pwdKnown) return undefined;
    if (tilde.pwd === undefined) return { path: (dir === "" ? "." : dir) + target.slice(2), shell: true };
    if (tilde.pwd === "~+") return { path: target, shell: false };
    if (tilde.pwd === "") return { path: target.slice(2) || target, shell: target !== "~+" };
    return { path: tilde.pwd + target.slice(2), shell: path.isAbsolute(tilde.pwd) };
  }
  return { path: target, shell: false };
};
const expandAssignTilde = (value: string, home: HomeState, tilde: TildeState): string | undefined => {
  if (/^~[-+](?:$|\/)/.test(value)) {
    const expanded = expandTilde(value, home, tilde, tilde.here);
    return expanded === undefined ? undefined : expanded.path;
  }
  return expandHome(value, home);
};
const setHome = (home: HomeState, value: string, tilde: TildeState = defaultTilde()): void => {
  if (/[$`*?{}[\]]/.test(value) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value)) || /:~[^/]/.test(value)) { home.home = ""; home.homeKnown = false; home.homeSet = true; return; }
  const expanded = expandAssignTilde(value, home, tilde);
  if (expanded === undefined) { home.home = ""; home.homeKnown = false; home.homeSet = true; return; }
  const base = home.homeSet ? home.home : os.homedir();
  home.home = expanded.replace(/:~(?=\/|$)/g, ":" + base);
  home.homeKnown = true;
  home.homeSet = true;
};
const applyHomeAssign = (home: HomeState, word: string, tilde: TildeState = defaultTilde()): boolean => {
  const found = /^HOME(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (home.homeSet && !home.homeKnown) return true;
    const tail = expandAssignTilde(found[2]!, home, tilde);
    if (tail === undefined || /[$`*?{}[\]]/.test(found[2]!) || (/^~[^/]/.test(found[2]!) && !/^~[-+](?:$|\/)/.test(found[2]!))) { home.home = ""; home.homeKnown = false; home.homeSet = true; return true; }
    home.home = (home.homeSet ? home.home : "") + tail;
    home.homeKnown = true;
    home.homeSet = true;
    return true;
  }
  setHome(home, found[2]!, tilde);
  return true;
};
const setOld = (tilde: TildeState, value: string | undefined, home: HomeState): void => {
  tilde.oldPlaced = false;
  if (value === undefined) { tilde.oldDir = OLD_UNSET; tilde.oldKnown = true; return; }
  if (value === "") { tilde.oldDir = OLD_EMPTY; tilde.oldKnown = true; return; }
  const target = expandAssignTilde(value, home, tilde);
  if (target === undefined || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) { tilde.oldDir = OLD_UNKNOWN; tilde.oldKnown = false; }
  else { tilde.oldDir = target; tilde.oldKnown = true; }
};
const applyOldAssign = (tilde: TildeState, word: string, home: HomeState, exported?: boolean): boolean => {
  const found = /^OLDPWD(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!tilde.oldKnown) { if (exported !== undefined) tilde.oldExported = exported; return true; }
    const base = tilde.oldDir === OLD_UNSET || tilde.oldDir === OLD_EMPTY ? "" : tilde.oldDir;
    const tail = expandAssignTilde(found[2]!, home, tilde);
    if (tail === undefined || /[$`*?{}[\]]/.test(found[2]!)) { tilde.oldDir = OLD_UNKNOWN; tilde.oldKnown = false; }
    else setOld(tilde, base + tail, home);
  } else setOld(tilde, found[2]!, home);
  if (exported !== undefined) tilde.oldExported = exported;
  return true;
};
const setPwd = (tilde: TildeState, value: string, home: HomeState): void => {
  const target = expandAssignTilde(value, home, tilde);
  if (target === undefined || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) { tilde.pwd = undefined; tilde.pwdKnown = false; }
  else { tilde.pwd = target; tilde.pwdKnown = true; }
};
const applyPwdAssign = (tilde: TildeState, word: string, home: HomeState): boolean => {
  const found = /^PWD(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!tilde.pwdKnown) return true;
    const tail = expandAssignTilde(found[2]!, home, tilde);
    if (tail === undefined || /[$`*?{}[\]]/.test(found[2]!)) { tilde.pwd = undefined; tilde.pwdKnown = false; }
    else setPwd(tilde, (tilde.pwd ?? tilde.here) + tail, home);
    return true;
  }
  setPwd(tilde, found[2]!, home);
  return true;
};
const assignVars = (raw: string[], state: DirState): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (at === raw.length) { for (const word of assigns) { applyOldAssign(state.tilde, word, state.home); applyPwdAssign(state.tilde, word, state.home); applyHomeAssign(state.home, word, state.tilde); applyCdpathAssign(state.cdpath, word, state.home, undefined, state.tilde); } return; }
  if (assigns.length) return;
  const verbAt = plainVerbAt(raw, ["export", "declare", "typeset", "readonly", "unset", "printf"]);
  if (verbAt === -1) return;
  const verb = raw[verbAt]!;
  const args = raw.slice(verbAt + 1);
  if (verb === "unset") {
    if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
    const names = args.filter((word) => word !== "--" && !/^-[a-zA-Z]+$/.test(word));
    if (names.includes("OLDPWD")) { setOld(state.tilde, undefined, state.home); state.tilde.oldExported = false; }
    if (names.includes("PWD")) { state.tilde.pwd = "~+"; state.tilde.pwdKnown = true; }
    if (names.includes("HOME")) { state.home.home = ""; state.home.homeKnown = true; state.home.homeSet = false; }
    if (names.includes("CDPATH")) { state.cdpath.value = undefined; state.cdpath.known = true; state.cdpath.exported = false; }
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
    if (name === "HOME") { if (readable) setHome(state.home, value, state.tilde); else { state.home.home = ""; state.home.homeKnown = false; state.home.homeSet = true; } }
    else if (name === "CDPATH") { if (readable) setCdpath(state.cdpath, value, state.home, false, state.tilde); else { state.cdpath.value = undefined; state.cdpath.known = false; } }
    else if (name === "PWD") { if (readable) setPwd(state.tilde, value, state.home); else { state.tilde.pwd = undefined; state.tilde.pwdKnown = false; } }
    else if (readable) setOld(state.tilde, value, state.home); else { state.tilde.oldDir = OLD_UNKNOWN; state.tilde.oldKnown = false; }
    return;
  }
  if (args.some((word) => /^[+-][a-zA-Z]*[paA]/.test(word))) return;
  if ((verb === "declare" || verb === "typeset") && args.some((word) => /^-[a-zA-Z]*n/.test(word))) return;
  const unexport = verb === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  const markExport = verb === "export" && !unexport || (verb === "declare" || verb === "typeset") && args.some((word) => /^-[a-zA-Z]*x/.test(word));
  const dropExport = unexport || (verb === "declare" || verb === "typeset") && args.some((word) => /^\+[a-zA-Z]*x/.test(word));
  for (const word of args) { applyOldAssign(state.tilde, word, state.home, markExport ? true : dropExport ? false : undefined); applyPwdAssign(state.tilde, word, state.home); applyHomeAssign(state.home, word, state.tilde); applyCdpathAssign(state.cdpath, word, state.home, markExport ? true : dropExport ? false : undefined, state.tilde); }
  if (args.includes("CDPATH")) {
    if (markExport) state.cdpath.exported = true;
    else if (dropExport) state.cdpath.exported = false;
  }
  if (args.includes("OLDPWD")) {
    if (markExport) state.tilde.oldExported = true;
    else if (dropExport) state.tilde.oldExported = false;
  }
};
const prefixVars = (raw: string[], verbAt: number, state: DirState): void => {
  for (const word of raw.slice(0, verbAt)) {
    if (/^OLDPWD\+?=/.test(word)) { state.prefixTilde = state.prefixTilde ?? { ...state.tilde }; applyOldAssign(state.prefixTilde, word, state.home); }
    if (/^HOME\+?=/.test(word)) { state.prefixHome = state.prefixHome ?? { ...state.home }; applyHomeAssign(state.prefixHome, word, state.tilde); }
    if (/^CDPATH\+?=/.test(word)) { state.prefixCdpath = state.prefixCdpath ?? { ...state.cdpath }; applyCdpathAssign(state.prefixCdpath, word, state.prefixHome ?? state.home, undefined, state.tilde); }
  }
};

interface CdpathState { value: string | undefined; known: boolean; exported: boolean }
const defaultCdpath = (): CdpathState => ({ value: process.env.CDPATH, known: true, exported: process.env.CDPATH !== undefined });
const exportedCdpath = (state: CdpathState): CdpathState => state.exported ? { ...state } : { value: undefined, known: true, exported: false };
const expandCdpathValue = (value: string, home: HomeState, tilde: TildeState = defaultTilde()): string | undefined => {
  if (/(?:^|:)~[-+](?:$|\/|:)/.test(value)) {
    const parts: string[] = [];
    for (const entry of value.split(":")) {
      const expanded = expandAssignTilde(entry, home, tilde);
      if (expanded === undefined || /[$`*?{}[\]]/.test(entry) || (/^~[^/]/.test(entry) && !/^~[-+](?:$|\/)/.test(entry))) return undefined;
      parts.push(expanded);
    }
    return parts.join(":");
  }
  if (/[$`*?{}[\]]/.test(value) || /(?:^|:)~[^/:]/.test(value)) return undefined;
  if (!/(?:^|:)~(?=$|\/|$|:)/.test(value)) return value;
  if (home.homeSet && !home.homeKnown) return undefined;
  const base = home.homeSet ? home.home : os.homedir();
  return value.replace(/(^|:)~(?=$|\/|$|:)/g, `$1${base}`);
};
const setCdpath = (state: CdpathState, value: string, home: HomeState, expand = true, tilde: TildeState = defaultTilde()): void => {
  const expanded = expand ? expandCdpathValue(value, home, tilde) : /[$`*?{}[\]]/.test(value) ? undefined : value;
  if (expanded === undefined) { state.value = undefined; state.known = false; }
  else { state.value = expanded; state.known = true; }
};
const applyCdpathAssign = (state: CdpathState, word: string, home: HomeState, exported?: boolean, tilde: TildeState = defaultTilde()): boolean => {
  const found = /^CDPATH(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!state.known) return true;
    const rest = expandCdpathValue(found[2]!, home, tilde);
    if (rest === undefined) { state.value = undefined; state.known = false; }
    else state.value = (state.value ?? "") + rest;
  } else setCdpath(state, found[2]!, home, true, tilde);
  if (exported !== undefined) state.exported = exported;
  return true;
};
const cdpathOperand = (operand: string): boolean =>
  !path.isAbsolute(operand) && operand !== "." && operand !== ".." && !operand.startsWith("./") && !operand.startsWith("../");
const dirOperand = (operand: string, dir: string, known: boolean, home: HomeState, cdpath: CdpathState): { dir: string; known: boolean } | undefined => {
  if (operand === "") return { dir, known };
  if (/^~(?=$|\/)/.test(operand)) {
    const expanded = expandHome(operand, home);
    if (expanded === undefined) return { dir, known: false };
    if (expanded === "") return undefined;
    return path.isAbsolute(expanded) ? { dir: expanded, known: true } : { dir: known ? path.resolve(dir, expanded) : dir, known };
  }
  if (/[$`*?{}[\]]/.test(operand) || /^~[^/]/.test(operand)) return { dir, known: false };
  if (cdpathOperand(operand)) {
    if (!cdpath.known) return { dir, known: false };
    if (cdpath.value) {
      const candidates = new Map<string, boolean>();
      for (const entry of cdpath.value.split(":")) {
        if (entry === "" || entry === ".") { candidates.set(path.resolve(dir, operand), (candidates.get(path.resolve(dir, operand)) ?? false) || known); continue; }
        const expanded = expandHome(entry, home);
        if (expanded === undefined || /^~[^/]/.test(entry)) return { dir, known: false };
        const candidate = path.resolve(dir, expanded, operand);
        candidates.set(candidate, (candidates.get(candidate) ?? false) || path.isAbsolute(expanded) || known);
      }
      if (candidates.size > 1) return { dir, known: false };
      const [candidate, candidateKnown] = [...candidates.entries()][0]!;
      return { dir: candidate, known: candidateKnown };
    }
  }
  return path.isAbsolute(operand) ? { dir: operand, known: true } : { dir: known ? path.resolve(dir, operand) : dir, known };
};

interface DirEntry { dir: string; known: boolean; stuck?: boolean }

const moveDir = (state: DirState, verb: string, args: string[]): void => {
  const remember = () => { state.tilde.oldDir = state.dir; state.tilde.oldKnown = state.known; state.tilde.oldPlaced = true; state.tilde.pwd = undefined; state.tilde.pwdKnown = true; };
  const resolveEntry = (entry: DirEntry): DirEntry | undefined => entry.stuck ? undefined
    : entry.dir !== "-" ? entry
    : state.tilde.oldDir === "" && !state.tilde.oldKnown ? undefined
    : state.tilde.oldDir === OLD_UNSET ? undefined
    : state.tilde.oldDir === OLD_EMPTY ? { dir: state.dir, known: state.known }
    : !state.tilde.oldKnown ? { dir: state.dir, known: false }
    : { dir: state.tilde.oldPlaced || path.isAbsolute(state.tilde.oldDir) ? state.tilde.oldDir : path.resolve(state.dir, state.tilde.oldDir), known: state.tilde.oldPlaced || path.isAbsolute(state.tilde.oldDir) || state.known };
  const tilde = (word: string): DirEntry | undefined => {
    const rest = word.slice(3);
    if (/[$`*?{}[\]]/.test(rest)) return { dir: state.dir, known: false };
    if (word === "~+" || word.startsWith("~+/")) {
      const expanded = expandTilde(word, state.home, state.tilde, state.dir);
      if (expanded === undefined) return { dir: state.dir, known: false };
      if (expanded.path === word) return undefined;
      return { dir: path.resolve(state.dir, expanded.path), known: expanded.shell || state.known };
    }
    if (word === "~-" || word.startsWith("~-/")) {
      if (!state.tilde.oldKnown) return state.tilde.oldDir === "" ? undefined : { dir: state.dir, known: false };
      if (state.tilde.oldDir === OLD_UNSET || word === "~-" && state.tilde.oldDir === OLD_EMPTY) return undefined;
      const expanded = expandTilde(word, state.home, state.tilde, state.dir);
      if (expanded === undefined) return { dir: state.dir, known: false };
      return { dir: path.resolve(state.dir, expanded.path), known: expanded.shell || state.known };
    }
    return undefined;
  };
  let operand: string | undefined, noMove = false, dashed = false, extra = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operand = args[at + 1]; dashed = true; extra = args.length > at + 2; break; }
    if (verb !== "cd" && /^-[LPe@n]+$/.test(word)) { if (word.includes("n")) noMove = true; continue; }
    if (verb === "cd" && /^-[LPe@]+$/.test(word)) continue;
    operand = word; extra = args.length > at + 1;
    break;
  }
  if (!dashed && (operand === "--help" || operand === "--version")) { state.failed = true; return; }
  if (extra && (verb !== "pushd" || (!noMove && !/^[+-]\d+$/.test(operand ?? "")))) { state.failed = true; return; }
  if (!dashed && operand !== undefined && operand !== "-" && operand.startsWith("-") && !/^[+-]\d+$/.test(operand)) { state.failed = true; return; }
  const indexed = operand !== undefined && /^[+-]\d+$/.test(operand) ? Number(operand) : undefined;
  const drop = (n: number) => { const at = state.pushed.length - n; if (at >= 0 && at < state.pushed.length) state.pushed.splice(at, 1); else state.failed = true; };
  const dropBottom = (n: number) => { if (n < state.pushed.length) state.pushed.splice(n, 1); else state.failed = true; };
  if (verb === "popd") {
    if (noMove) {
      if (operand === undefined) { if (state.pushed.length > 0) state.pushed.pop(); else state.failed = true; }
      else if (indexed !== undefined && indexed > 0) drop(indexed);
      else if (operand === "+0") { if (state.pushed.length > 0) state.pushed.pop(); else state.failed = true; }
      else if (indexed !== undefined && operand!.startsWith("-")) { const n = Math.abs(indexed); if (n === state.pushed.length && n > 0) state.pushed.pop(); else dropBottom(n); }
      else { state.known = false; state.pushed.length = 0; state.failed = true; }
      return;
    }
    if (operand === undefined || operand === "+0") {
      const top = state.pushed[state.pushed.length - 1];
      const back = top ? resolveEntry(top) : undefined;
      if (back) { state.pushed.pop(); remember(); state.dir = back.dir; state.known = back.known; } else state.failed = true;
    } else if (indexed !== undefined && indexed > 0) drop(indexed);
    else if (indexed !== undefined && operand!.startsWith("-")) {
      const n = Math.abs(indexed);
      if (n < state.pushed.length) dropBottom(n);
      else if (n === state.pushed.length && n > 0) {
        const top = state.pushed[state.pushed.length - 1];
        const back = top ? resolveEntry(top) : undefined;
        if (!back) { state.failed = true; return; }
        state.pushed.pop(); remember(); state.dir = back.dir; state.known = back.known;
      }
    } else { state.known = false; state.pushed.length = 0; state.failed = true; }
    return;
  }
  if (verb === "pushd" && indexed !== undefined) {
    const stack: DirEntry[] = [{ dir: state.dir, known: state.known }, ...state.pushed.slice().reverse()];
    if (noMove) {
      const by = operand!.startsWith("+") ? indexed : stack.length - 1 - Math.abs(indexed);
      if (by < 0 || by >= stack.length) { state.failed = true; return; }
      const rotated = [...stack.slice(by), ...stack.slice(0, by)];
      state.pushed.length = 0; state.pushed.push(...rotated.slice(1).reverse());
      return;
    }
    if (!operand!.startsWith("+") && Math.abs(indexed) >= stack.length) { state.failed = true; return; }
    const by = operand!.startsWith("+") ? indexed : stack.length - ((Math.abs(indexed) + 1) % stack.length);
    if (by < 0 || by >= stack.length) { state.failed = true; return; }
    const rotated = [...stack.slice(by), ...stack.slice(0, by)];
    const landed = resolveEntry(rotated[0]!);
    if (!landed) { state.failed = true; return; }
    remember();
    state.dir = landed.dir; state.known = landed.known;
    state.pushed.length = 0; state.pushed.push(...rotated.slice(1).reverse());
    return;
  }
  if (verb === "pushd" && noMove) {
    if (operand === undefined) return;
    if (operand === "-") { state.pushed.push({ dir: "-", known: true }); return; }
    const named = tilde(operand);
    if (named) { state.pushed.push(named); return; }
    if (/^~[+-](?:\/|$)/.test(operand)) { state.pushed.push({ dir: state.dir, known: false, stuck: true }); return; }
    const target = dirOperand(operand, state.dir, state.known, state.home, state.prefixCdpath ?? state.cdpath);
    state.pushed.push(target ? { dir: target.dir, known: target.known } : { dir: state.dir, known: state.known });
    return;
  }
  if (verb === "pushd" && operand === undefined) {
    const top = state.pushed[state.pushed.length - 1];
    const landed = top ? resolveEntry(top) : undefined;
    if (!landed) { state.failed = true; return; }
    remember(); state.pushed[state.pushed.length - 1] = { dir: state.dir, known: state.known }; state.dir = landed.dir; state.known = landed.known;
    return;
  }
  if (operand === "-") {
    const back = state.prefixTilde ?? state.tilde;
    if (!back.oldKnown && back.oldDir === "") { state.failed = true; return; }
    if (back.oldDir === OLD_UNSET) { state.failed = true; return; }
    if (!back.oldKnown) { state.known = false; return; }
    if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
    if (back.oldDir === OLD_EMPTY) { remember(); return; }
    const target = back.oldPlaced || path.isAbsolute(back.oldDir) ? back.oldDir : path.resolve(state.dir, back.oldDir);
    const targetKnown = back.oldPlaced || path.isAbsolute(back.oldDir) || state.known;
    remember();
    state.dir = target; state.known = targetKnown;
    return;
  }
  const named = operand === undefined ? undefined : tilde(operand);
  if (operand !== undefined && /^~[+-](?:\/|$)/.test(operand) && !named) { state.failed = true; return; }
  if (operand === undefined) {
    const effective = state.prefixHome ?? state.home;
    if (!effective.homeSet) { state.failed = true; return; }
    if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
    remember();
    if (!effective.homeKnown) { state.known = false; return; }
    if (effective.home === "") return;
    if (path.isAbsolute(effective.home)) { state.dir = effective.home; state.known = true; }
    else if (state.known) state.dir = path.resolve(state.dir, effective.home);
    return;
  }
  if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
  remember();
  if (named) { state.dir = named.dir; state.known = named.known; return; }
  const target = dirOperand(operand, state.dir, state.known, state.home, state.prefixCdpath ?? state.cdpath);
  if (target) { state.dir = target.dir; state.known = target.known; }
};

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
interface ShellFunctionDef { body: string; redirects: string }

function shellHeredocBodies(text: string, at: number, tags: string[]): number {
  let i = at;
  for (const tag of tags) {
    while (i < text.length) {
      const end = text.indexOf("\n", i);
      const line = end === -1 ? text.slice(i) : text.slice(i, end);
      i = end === -1 ? text.length : end + 1;
      if (line.trim() === tag) break;
    }
  }
  return i;
}

function shellBacktickEnd(text: string, at: number): number {
  for (let i = at + 1; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "`") return i + 1;
  }
  return text.length;
}

function shellQuoteEnd(text: string, at: number): number {
  const quote = text[at]!;
  if (quote === "'") {
    const close = text.indexOf("'", at + 1);
    return close === -1 ? text.length : close + 1;
  }
  for (let i = at + 1; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === quote) return i + 1;
    else if (text[i] === "$" && text[i + 1] === "(") i = shellParenEnd(text, i + 1) - 1;
    else if (text[i] === "`") i = shellBacktickEnd(text, i) - 1;
  }
  return text.length;
}

function shellParenEnd(text: string, at: number): number {
  let depth = 0;
  const tags: string[] = [];
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\") { i++; continue; }
    if (c === "'" || c === '"') { i = shellQuoteEnd(text, i) - 1; continue; }
    if (c === "`") { i = shellBacktickEnd(text, i) - 1; continue; }
    if (c === "<" && text[i + 1] === "<" && text[i + 2] !== "<") {
      const tag = /^<<-?[ \t]*(['"]?)([\w.-]+)\1/.exec(text.slice(i));
      if (tag) { tags.push(tag[2]!); i += tag[0].length - 1; continue; }
    }
    if (c === "\n" && tags.length) { i = shellHeredocBodies(text, i + 1, tags.splice(0)) - 1; continue; }
    if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i + 1;
  }
  return text.length;
}

function shellBracedEnd(text: string, at: number): number {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\") { i++; continue; }
    if (c === "'" || c === '"') { i = shellQuoteEnd(text, i) - 1; continue; }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i + 1;
  }
  return text.length;
}

function shellWordEnd(text: string, at: number): number {
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (/[\s;&|<>]/.test(c)) return i;
    if (c === "\\") { i++; continue; }
    if (c === "'" || c === '"') { i = shellQuoteEnd(text, i) - 1; continue; }
    if (c === "`") { i = shellBacktickEnd(text, i) - 1; continue; }
    if (c === "$" && text[i + 1] === "(") { i = shellParenEnd(text, i + 1) - 1; continue; }
    if (c === "$" && text[i + 1] === "{") { i = shellBracedEnd(text, i + 1) - 1; continue; }
    if (c === "(") {
      if (/^[A-Za-z_]\w*\+?=$/.test(text.slice(at, i))) { i = shellParenEnd(text, i) - 1; continue; }
      return i;
    }
    if (c === ")") return i;
  }
  return text.length;
}

function shellSegmentEnd(text: string, at: number): number {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\") { i++; continue; }
    if (c === "'" || c === '"') { i = shellQuoteEnd(text, i) - 1; continue; }
    if (c === "`") { i = shellBacktickEnd(text, i) - 1; continue; }
    if (c === "$" && text[i + 1] === "(") { i = shellParenEnd(text, i + 1) - 1; continue; }
    if (c === "$" && text[i + 1] === "{") { i = shellBracedEnd(text, i + 1) - 1; continue; }
    if (c === "(") { depth++; continue; }
    if (c === ")") { if (depth === 0) return i; depth--; continue; }
    if (depth === 0 && (c === ";" || c === "&" || c === "|" || c === "\n")) return i;
    if (depth === 0 && c === "#" && (i === at || /[\s;&|]/.test(text[i - 1]!))) return i;
  }
  return text.length;
}

function shellCompoundEnd(text: string, at: number): number {
  let braces = 0, parens = 0;
  const tags: string[] = [];
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\") { i++; continue; }
    if (c === "'" || c === '"') { i = shellQuoteEnd(text, i) - 1; continue; }
    if (c === "`") { i = shellBacktickEnd(text, i) - 1; continue; }
    if (c === "$" && text[i + 1] === "(") { i = shellParenEnd(text, i + 1) - 1; continue; }
    if (c === "$" && text[i + 1] === "{") { i = shellBracedEnd(text, i + 1) - 1; continue; }
    if (c === "<" && text[i + 1] === "<" && text[i + 2] !== "<") {
      const tag = /^<<-?[ \t]*(['"]?)([\w.-]+)\1/.exec(text.slice(i));
      if (tag) { tags.push(tag[2]!); i += tag[0].length - 1; continue; }
    }
    if (c === "\n" && tags.length) { i = shellHeredocBodies(text, i + 1, tags.splice(0)) - 1; continue; }
    const standalone = (i === at || /[\s;&|()]/.test(text[i - 1]!)) && (i + 1 >= text.length || /[\s;&|()]/.test(text[i + 1]!));
    if (c === "{" && standalone) braces++;
    else if (c === "}" && standalone) { if (--braces === 0 && parens === 0) return i + 1; }
    else if (c === "(") parens++;
    else if (c === ")") { if (parens > 0) parens--; if (braces === 0 && parens === 0) return i + 1; }
  }
  return text.length;
}

function shellDequote(word: string): string {
  let out = "";
  for (let i = 0; i < word.length; i++) {
    const c = word[i]!;
    if (c === "\\" && i + 1 < word.length) { out += word[++i]; continue; }
    if (c === "'") { const end = shellQuoteEnd(word, i); out += word.slice(i + 1, Math.max(i + 1, end - 1)); i = end - 1; continue; }
    if (c === '"') {
      const end = shellQuoteEnd(word, i);
      out += word.slice(i + 1, Math.max(i + 1, end - 1)).replace(/\\(["\\$`])/g, "$1");
      i = end - 1;
      continue;
    }
    out += c;
  }
  return out;
}

const shellQuoteValue = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;
const shellEscapeDouble = (value: string): string => value.replace(/([\\"$`])/g, "\\$1");

function shellSubstitute(text: string, params: string[]): string {
  let out = "", single = false, double = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\" && !single && i + 1 < text.length) { out += c + text[++i]; continue; }
    if (c === "'" && !double) { single = !single; out += c; continue; }
    if (c === '"' && !single) { double = !double; out += c; continue; }
    if (c === "$" && !single) {
      const found = /^\$(?:\{([0-9]+|[@*#])\}|([0-9@*#]))/.exec(text.slice(i));
      if (found) {
        const key = found[1] ?? found[2]!;
        if (key === "#") out += String(params.length);
        else if (key === "@") out += double ? params.map(shellEscapeDouble).join('" "') : params.length ? params.map(shellQuoteValue).join(" ") : "''";
        else if (key === "*") out += double ? shellEscapeDouble(params.join(" ")) : shellQuoteValue(params.join(" "));
        else out += double ? shellEscapeDouble(params[Number(key) - 1] ?? "") : shellQuoteValue(params[Number(key) - 1] ?? "");
        i += found[0].length - 1;
        continue;
      }
    }
    out += c;
  }
  return out;
}

interface ShellToken { text: string; redirect: boolean; target: boolean }

function shellTokens(segment: string): ShellToken[] {
  const tokens: ShellToken[] = [];
  let target = false;
  for (let i = 0; i < segment.length;) {
    if (/[ \t]/.test(segment[i]!)) { i++; continue; }
    const redirect = /^(?:\d+)?(?:&>>|&>|>>|>\||>&|<>|<<<|<<-?|<&|<|>)/.exec(segment.slice(i));
    if (redirect && !target) {
      tokens.push({ text: redirect[0], redirect: true, target: false });
      target = true;
      i += redirect[0].length;
      continue;
    }
    const end = shellWordEnd(segment, i);
    if (end === i) { i++; continue; }
    tokens.push({ text: segment.slice(i, end), redirect: false, target });
    target = false;
    i = end;
  }
  return tokens;
}

const shellPeekOperator = (text: string, at: number): string => {
  let i = at;
  while (text[i] === " " || text[i] === "\t") i++;
  return /^(?:&&|\|\||\|&|;;&|;;|;&|[;|&\n])/.exec(text.slice(i))?.[0] ?? "";
};

function expandShellFunctions(text: string, functions: Map<string, ShellFunctionDef> = new Map(), params?: string[], expanding: Set<string> = new Set(), budget: { left: number } = { left: 64 }): string {
  let out = "", commandPos = true, braceDepth = 0, inPipe = false, redirectTarget = false, heredocPending = false;
  let listSnap = new Map(functions), cmdSnap = new Map(functions), pipeSnap: Map<string, ShellFunctionDef> | undefined;
  const caseStack: string[] = [];
  const heredocs: string[] = [];
  interface Scope { snap: Map<string, ShellFunctionDef>; listSnap: Map<string, ShellFunctionDef>; cmdSnap: Map<string, ShellFunctionDef>; pipeSnap: Map<string, ShellFunctionDef> | undefined; inPipe: boolean; braceDepth: number; caseDepth: number }
  const scopes: Scope[] = [];
  const restore = (snap: Map<string, ShellFunctionDef>): void => {
    functions.clear();
    for (const [name, def] of snap) functions.set(name, def);
  };
  const emit = (chunk: string): void => { out += params === undefined ? chunk : shellSubstitute(chunk, params); };
  const endList = (): void => {
    if (inPipe && pipeSnap) restore(pipeSnap);
    inPipe = false;
    pipeSnap = undefined;
    if (braceDepth === 0) { listSnap = new Map(functions); cmdSnap = new Map(functions); }
    commandPos = true;
  };
  for (let i = 0; i < text.length;) {
    const c = text[i]!;
    if (c === " " || c === "\t") { out += c; i++; continue; }
    if (c === "#" && !redirectTarget) {
      const end = text.indexOf("\n", i);
      out += end === -1 ? text.slice(i) : text.slice(i, end);
      i = end === -1 ? text.length : end;
      continue;
    }
    if (c === "\n") {
      out += c;
      i++;
      if (heredocs.length) {
        const end = shellHeredocBodies(text, i, heredocs.splice(0));
        out += text.slice(i, end);
        i = end;
      }
      endList();
      continue;
    }
    if (caseStack.at(-1) === "pattern" && c !== ")") {
      const end = shellWordEnd(text, i);
      if (end > i && c !== "|" && c !== ";") { out += text.slice(i, end); i = end; continue; }
      out += c;
      i++;
      continue;
    }
    if (c === ";" || c === "&" || c === "|") {
      const op = /^(?:;;&|;;|;&|&&|\|\||\|&|&>>|&>|[;|&])/.exec(text.slice(i))![0];
      out += op;
      i += op.length;
      if (op === "&>" || op === "&>>") { redirectTarget = true; commandPos = false; continue; }
      if (op === ";;" || op === ";&" || op === ";;&") {
        if (caseStack.length) caseStack[caseStack.length - 1] = "pattern";
        commandPos = false;
        continue;
      }
      if (op === "|" || op === "|&") {
        if (!inPipe) { pipeSnap = cmdSnap; inPipe = true; }
        restore(pipeSnap!);
        commandPos = true;
        continue;
      }
      if (op === "&&" || op === "||") {
        if (inPipe && pipeSnap) restore(pipeSnap);
        inPipe = false;
        pipeSnap = undefined;
        if (braceDepth === 0) cmdSnap = new Map(functions);
        commandPos = true;
        continue;
      }
      if (op === "&") {
        restore(listSnap);
        inPipe = false;
        pipeSnap = undefined;
        if (braceDepth === 0) { listSnap = new Map(functions); cmdSnap = new Map(functions); }
        commandPos = true;
        continue;
      }
      endList();
      continue;
    }
    if (c === "(") {
      if (text[i + 1] === "(" && commandPos) {
        const end = shellParenEnd(text, i + 1);
        emit(text.slice(i, end));
        i = end;
        commandPos = false;
        continue;
      }
      scopes.push({ snap: new Map(functions), listSnap, cmdSnap, pipeSnap, inPipe, braceDepth, caseDepth: caseStack.length });
      out += c;
      i++;
      braceDepth = 0;
      inPipe = false;
      pipeSnap = undefined;
      listSnap = new Map(functions);
      cmdSnap = new Map(functions);
      commandPos = true;
      continue;
    }
    if (c === ")") {
      out += c;
      i++;
      if (caseStack.at(-1) === "pattern") {
        caseStack[caseStack.length - 1] = "body";
        commandPos = true;
        continue;
      }
      const scope = scopes.pop();
      if (scope) {
        restore(scope.snap);
        listSnap = scope.listSnap;
        cmdSnap = scope.cmdSnap;
        pipeSnap = scope.pipeSnap;
        inPipe = scope.inPipe;
        braceDepth = scope.braceDepth;
        caseStack.length = scope.caseDepth;
      }
      commandPos = false;
      continue;
    }
    if (c === "<" || c === ">") {
      const op = /^(?:<<<|<<-|<<|<>|<&|>>|>\||>&|<|>)/.exec(text.slice(i))![0];
      out += op;
      i += op.length;
      heredocPending = op === "<<" || op === "<<-";
      redirectTarget = true;
      commandPos = false;
      continue;
    }
    if (commandPos && !redirectTarget && text.startsWith("[[", i) && /[\s(]/.test(text[i + 2] ?? " ")) {
      const close = text.indexOf("]]", i + 2);
      const end = close === -1 ? text.length : close + 2;
      emit(text.slice(i, end));
      i = end;
      commandPos = false;
      continue;
    }
    if (commandPos && !redirectTarget) {
      const definition = /^(function[ \t]+)?([A-Za-z_][\w-]*)([ \t]*\(\s*\))?[ \t]*\n?[ \t]*/.exec(text.slice(i));
      if (definition && (definition[1] !== undefined || definition[3] !== undefined)) {
        const bodyAt = i + definition[0].length;
        const bodyChar = text[bodyAt];
        if ((bodyChar === "{" && /[\s;&|()]/.test(text[bodyAt + 1] ?? " ")) || bodyChar === "(") {
          const bodyEnd = shellCompoundEnd(text, bodyAt);
          let at = bodyEnd;
          for (;;) {
            let scan = at;
            while (text[scan] === " " || text[scan] === "\t") scan++;
            const redirect = /^(?:\d+)?(?:&>>|&>|>>|>\||>&|<>|<&|<|>)/.exec(text.slice(scan));
            if (!redirect) break;
            scan += redirect[0].length;
            while (text[scan] === " " || text[scan] === "\t") scan++;
            at = shellWordEnd(text, scan);
          }
          const next = shellPeekOperator(text, at);
          if (next !== "|" && next !== "|&" && next !== "&") {
            functions.set(definition[2]!, { body: text.slice(bodyAt, bodyEnd), redirects: text.slice(bodyEnd, at).trim() });
          }
          out += ":";
          i = at;
          commandPos = false;
          continue;
        }
      }
      let scan = i, assigned = false;
      for (;;) {
        const end = shellWordEnd(text, scan);
        if (!/^[A-Za-z_]\w*\+?=/.test(text.slice(scan, end))) break;
        assigned = true;
        scan = end;
        while (text[scan] === " " || text[scan] === "\t") scan++;
      }
      if (assigned && scan > i) {
        const end = shellWordEnd(text, scan);
        if (end > scan && functions.has(shellDequote(text.slice(scan, end)))) i = scan;
      }
    }
    const wordEnd = shellWordEnd(text, i);
    if (wordEnd === i) { out += c; i++; continue; }
    const word = text.slice(i, wordEnd);
    if (redirectTarget) {
      emit(word);
      if (heredocPending) heredocs.push(shellDequote(word));
      heredocPending = false;
      redirectTarget = false;
      i = wordEnd;
      continue;
    }
    if (commandPos && word === "unset") {
      const end = shellSegmentEnd(text, i);
      const tokens = shellTokens(text.slice(i, end)).filter((token) => !token.redirect && !token.target);
      const flags = tokens.slice(1).filter((token) => /^-[a-zA-Z]+$/.test(token.text)).map((token) => token.text);
      if (!flags.some((flag) => flag.includes("v") || flag.includes("n"))) {
        for (const token of tokens.slice(1)) if (!token.text.startsWith("-")) functions.delete(shellDequote(token.text));
      }
      emit(text.slice(i, end));
      i = end;
      commandPos = false;
      continue;
    }
    if (commandPos && functions.has(shellDequote(word))) {
      const name = shellDequote(word);
      const end = shellSegmentEnd(text, i);
      const tokens = shellTokens(text.slice(i, end));
      if (!tokens.some((token) => token.redirect && /^<<-?$/.test(token.text))) {
        const args = tokens.slice(1).filter((token) => !token.redirect && !token.target).map((token) => shellDequote(params === undefined ? token.text : shellSubstitute(token.text, params)));
        const redirects = tokens.slice(1).filter((token) => token.redirect || token.target).map((token) => params === undefined ? token.text : shellSubstitute(token.text, params)).join(" ");
        const next = shellPeekOperator(text, end);
        const wrap = inPipe || next === "|" || next === "|&" || next === "&";
        const def = functions.get(name)!;
        if (expanding.has(name) || budget.left-- <= 0) out += redirects ? `: ${redirects}` : ":";
        else {
          const body = expandShellFunctions(def.body, wrap ? new Map(functions) : functions, args, new Set([...expanding, name]), budget);
          const tail = [def.redirects ? shellSubstitute(def.redirects, args) : "", redirects].filter(Boolean).join(" ");
          out += wrap && def.body.startsWith("{") ? `( ${body}${tail ? ` ${tail}` : ""} )` : tail ? `${body} ${tail}` : body;
        }
        i = end;
        commandPos = false;
        continue;
      }
    }
    emit(word);
    i = wordEnd;
    if (commandPos && ["then", "do", "else", "elif", "if", "while", "until", "!"].includes(word)) commandPos = true;
    else if (commandPos && word === "{") { braceDepth++; commandPos = true; }
    else if (word === "}") { braceDepth = Math.max(0, braceDepth - 1); commandPos = false; }
    else if (commandPos && word === "time") {
      for (;;) {
        let scan = i;
        while (text[scan] === " " || text[scan] === "\t") scan++;
        if (text.slice(scan, scan + 2) !== "-p" || !/[\s;&|]/.test(text[scan + 2] ?? " ")) break;
        out += text.slice(i, scan + 2);
        i = scan + 2;
      }
      commandPos = true;
    } else if (commandPos && word === "case") { caseStack.push("subject"); commandPos = false; }
    else if (word === "esac" && caseStack.length) { caseStack.pop(); commandPos = false; }
    else if (word === "in" && caseStack.at(-1) === "subject") { caseStack[caseStack.length - 1] = "pattern"; commandPos = false; }
    else commandPos = false;
  }
  return out;
}

export function segments(command: string, cwd: string): Segment[] {
  command = expandShellFunctions(command);
  const out: Segment[] = [];
  let dir: string = cwd, known = true, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, input = false, heredocs: string[] = [];
  interface Snap { dir: string; known: boolean; pushed: DirEntry[]; noexec: boolean; tilde: TildeState; home: HomeState; cdpath: CdpathState }
  const subshells: Array<Snap & { failed: boolean; skip: boolean; listStart: Snap; cmdStart: Snap; pipeStart: Snap | undefined }> = [];
  let pushed: DirEntry[] = [];
  let noexec = false, failed = false, skip = false;
  let tilde: TildeState = defaultTilde();
  let home: HomeState = defaultHome();
  let cdpath: CdpathState = defaultCdpath();
  const snap = (): Snap => ({ dir, known, pushed: pushed.slice(), noexec, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } });
  const restore = (back: Snap) => { dir = back.dir; known = back.known; pushed = back.pushed.slice(); noexec = back.noexec; tilde = { ...back.tilde }; home = { ...back.home }; cdpath = { ...back.cdpath }; };
  let listStart = snap(), cmdStart = snap(), pipeStart: Snap | undefined;
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else if (input) input = false; else words.push(word);
    } else if (input) input = false;
    word = ""; quoted = false;
  };
  const endSegment = (operator?: string) => {
    endWord();
    const raw = words;
    words = simple(words);
    const skipped = skip && (words.length > 0 || raw.length > 0 || writes.length > 0);
    tilde.here = dir;
    if (words.length || raw.length || writes.length) {
      const run = frontRunDir(raw, dir, true, home, tilde);
      out.push({ words, raw, dir, dirKnown: known, writes, depth: subshells.length, runDir: run.dir, runDirKnown: run.known, noexec, home: home.home, homeKnown: home.homeKnown, homeSet: home.homeSet, cdpath: cdpath.value ?? null, cdpathKnown: cdpath.known, cdpathExported: cdpath.exported, oldDir: tilde.oldDir, oldKnown: tilde.oldKnown, oldExported: tilde.oldExported, oldPlaced: tilde.oldPlaced, pwd: tilde.pwd ?? null, pwdKnown: tilde.pwdKnown, ...(skipped ? { skipped } : {}) });
    }
    if (!skipped) {
      const setState = documentSetNoexec(raw, noexec);
      if (setState !== undefined) noexec = setState;
      const dirVerb = plainVerbAt(raw, ["cd", "pushd", "popd"]);
      if (!noexec && dirVerb !== -1 && raw[dirVerb] === words[0]) {
        const state: DirState = { dir, known, pushed, failed: false, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } };
        prefixVars(raw, dirVerb, state);
        moveDir(state, words[0]!, words.slice(1));
        dir = state.dir; known = state.known; tilde = state.tilde;
        failed = state.failed === true;
      } else if (raw.length) {
        failed = false;
        if (!noexec) { const state: DirState = { dir, known, pushed, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } }; assignVars(raw, state); tilde = state.tilde; home = state.home; cdpath = state.cdpath; }
      }
    }
    skip = operator === "&&" ? failed : operator === "||" ? skip : false;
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
      endSegment(c === "&" && command[i + 1] === "&" ? "&&" : c === "|" && command[i + 1] === "|" ? "||" : undefined);
      if (c === "|" && command[i + 1] !== "|") {
        if (!pipeStart) pipeStart = cmdStart;
        restore(pipeStart);
        if (command[i + 1] === "&") i++;
      } else if ((c === "&" && command[i + 1] === "&") || (c === "|" && command[i + 1] === "|")) {
        if (pipeStart) { restore(pipeStart); pipeStart = undefined; }
        i++; cmdStart = snap();
      } else if (c === "&") {
        restore(listStart); pipeStart = undefined; listStart = snap(); cmdStart = snap();
      } else {
        if (pipeStart) { restore(pipeStart); pipeStart = undefined; }
        listStart = snap(); cmdStart = snap();
      }
      if (c === "\n" && heredocs.length) {
        for (const tag of heredocs) i = endOfHeredoc(command, i + 1, tag);
        heredocs = [];
      }
      continue;
    }
    if (c === "(" && word === "" && !quoted) { endSegment(); subshells.push({ ...snap(), failed, skip, listStart, cmdStart, pipeStart }); listStart = snap(); cmdStart = snap(); pipeStart = undefined; continue; }
    if (c === ")" && subshells.length) { endSegment(); const back = subshells.pop()!; restore(back); failed = back.failed; skip = back.skip; listStart = back.listStart; cmdStart = back.cmdStart; pipeStart = back.pipeStart; continue; }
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

type DocumentMode = "builder" | "never" | "option" | "pair" | "last" | "derived" | "convert" | "typst" | "sphinx" | "quickstart" | "mkdocs" | "hugo" | "jekyll" | "mdbook" | "mutool" | "inkscape" | "pdftk" | "tesseract" | "graphviz" | "plantuml" | "d2" | "quarto" | "nbconvert" | "unoconv" | "textutil" | "latex" | "latexmk" | "ebookmeta" | "qpdf" | "pdfdetach" | "djvused";

interface DocumentSpec {
  mode: DocumentMode;
  ext?: string;
  suffix?: string;
  pairOptional?: boolean;
  cwdDerived?: boolean;
  formatOption?: string;
  formatExt?: Record<string, string>;
  writes?: string[];
  dirs?: string[];
  values?: string[];
  values2?: string[];
  query?: string[];
  stdout?: string[];
  flagWords?: string[];
  requireFlags?: string[];
  modifyFlags?: string[];
  lastMin?: number;
  buildSubs?: string[];
  defaultDir?: string;
  repeatGroups?: string[][];
  multiUntilDashDash?: string[];
}

const documentTable = (spec: DocumentSpec, names: string[]) => {
  for (const value of Object.values(spec)) if (Array.isArray(value)) Object.freeze(value);
  return Object.fromEntries(names.map((name) => [name, Object.freeze(spec)]));
};

const DOCUMENT: Record<string, DocumentSpec> = Object.assign(Object.create(null), {
  ...documentTable({
    mode: "option",
    writes: ["o", "output", "log"],
    dirs: ["extract-media"],
    values: ["f", "from", "t", "to", "template", "M", "metadata", "metadata-file", "V", "variable", "css", "c", "H", "include-in-header", "B", "include-before-body", "A", "include-after-body", "reference-doc", "bibliography", "csl", "F", "filter", "L", "lua-filter", "data-dir", "resource-path", "extract-media", "log", "dpi", "eol", "wrap", "columns", "tab-stop", "highlight-style", "syntax-definition", "id-prefix", "title-prefix", "shift-heading-level-by", "number-offset", "top-level-division", "pdf-engine", "pdf-engine-opt", "request-header", "abbreviations", "default-image-extension", "chunk-template", "split-level"],
    repeatGroups: [["o", "output"], ["log"], ["extract-media"]],
    query: ["help", "version", "h", "list-input-formats", "list-output-formats", "list-extensions", "list-highlight-languages", "list-highlight-styles", "print-default-template", "print-default-data-file", "print-highlight-style", "bash-completion"],
  }, ["pandoc"]),
  ...documentTable({
    mode: "convert",
    dirs: ["outdir"],
    values: ["convert-to", "infilter", "outdir", "env", "accept", "unaccept"],
    query: ["help", "version", "h"],
  }, ["libreoffice", "soffice", "lowriter", "localc", "loimpress", "lodraw", "lobase"]),
  ...documentTable({
    mode: "typst",
    values: ["root", "font-path", "input", "f", "format", "ppi", "pages", "creation-timestamp", "diagnostic-format", "j", "jobs", "package-path", "package-cache-path", "cert", "field", "one", "target", "features"],
    query: ["help", "version", "h", "V"],
  }, ["typst"]),
  ...documentTable({
    mode: "derived", ext: ".pdf",
    dirs: ["o", "outdir"],
    values: ["outfmt", "format", "web-bundle", "bundle", "chatter", "pass", "color"],
    query: ["help", "version", "h"],
    stdout: ["print"],
  }, ["tectonic"]),
  ...documentTable({
    mode: "latex", ext: ".pdf",
    dirs: ["output-directory"],
    values: ["jobname", "interaction", "fmt", "progname", "output-format", "aux-directory", "include-directory", "cnf-line", "mktex", "src-specials", "translate-file", ],
    query: ["help", "version"],
    flagWords: ["help", "version"],
  }, ["pdflatex", "xelatex", "lualatex", "pdftex", "xetex", "luatex", "luajittex", "uplatex", "pdflualatex"]),
  ...documentTable({
    mode: "latex", ext: ".dvi",
    dirs: ["output-directory"],
    values: ["jobname", "interaction", "fmt", "progname", "output-format", "aux-directory", "include-directory", "cnf-line"],
    query: ["help", "version"],
    flagWords: ["help", "version"],
  }, ["latex", "tex", "platex", "dvilualatex", "etex", "pdfetex"]),
  ...documentTable({
    mode: "latexmk",
    dirs: ["outdir", "output-directory"],
    values: ["jobname", "auxdir", "aux-directory", "e", "r", "rc-report", "latex", "pdflatex", "lualatex", "xelatex", "bibtex", "biber", "makeindex", "dvi_previewer", "pdf_previewer", "ps_previewer", "view", "time", ],
    query: ["help", "version", "commands", "h"],
    flagWords: ["help", "version", "pdf", "pdfxe", "pdflua", "pdfdvi", "pdfps", "dvi", "ps", "pvc", "pv", "c", "C", "CA", "cd", "cd-", "f", "gg", "g", "silent", "verbose", "quiet", "norc", "deps", "M", "MP", "MF"],
  }, ["latexmk"]),
  ...documentTable({ mode: "derived", ext: ".bbl", cwdDerived: true, values: ["min-crossrefs"], query: ["help", "version"], flagWords: ["help", "version"] }, ["bibtex"]),
  ...documentTable({ mode: "derived", ext: ".bbl", cwdDerived: true, writes: ["output-file"], dirs: ["output-directory"], values: ["input-directory", "output-directory", "output-file", "configfile", "output-format", "output-encoding", "input-encoding"], repeatGroups: [["output-file"], ["output-directory"]], query: ["help", "version"], flagWords: ["help", "version"] }, ["biber"]),
  ...documentTable({ mode: "derived", ext: ".ind", cwdDerived: true, writes: ["o"], values: ["s", "t", "p"], query: ["help", "version"], flagWords: ["help", "version"] }, ["makeindex"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["M", "L", "C", "I", "t", "class"], query: ["help", "version"] }, ["xindy"]),
  ...documentTable({ mode: "never" }, ["groff", "troff", "nroff", "tbl", "eqn", "pic", "man", "col", "catdoc", "antiword", "unrtf", "pdfinfo", "pdffonts", "pdfsig", "evince", "okular", "zathura", "xpdf", "atril", "mupdf"]),
  ...documentTable({ mode: "option", writes: ["o", "output", "dribble"], values: ["k", "apropos", "x", "debug", "d", "directory", "f", "file", "index-search", "init-file", "n", "node", "restore", "v", "variable"], repeatGroups: [["o", "output"], ["dribble"]], query: ["help", "h", "version", "where", "location", "w", "apropos", "k"] }, ["info"]),
  ...documentTable({ mode: "option", writes: ["output"], values: ["width", "subst", "encoding"], repeatGroups: [["output"]], query: ["help", "version"] }, ["odt2txt"]),
  ...documentTable({ mode: "djvused", values: ["e", "f"] }, ["djvused"]),
  ...documentTable({
    mode: "derived", ext: ".html",
    writes: ["o", "out-file"],
    dirs: ["D", "destination-dir"],
    values: ["b", "backend", "a", "attribute", "r", "require", "T", "template-dir", "template-require", "E", "template-engine", "d", "doctype", "L", "load-path", "failure-level", "log-level", "timings"],
    formatOption: "backend",
    formatExt: { html5: ".html", html: ".html", docbook5: ".xml", docbook: ".xml", manpage: ".1", pdf: ".pdf" },
    query: ["help", "version", "h", "V"],
  }, ["asciidoctor"]),
  ...documentTable({
    mode: "derived", ext: ".pdf",
    writes: ["o", "out-file"],
    dirs: ["D", "destination-dir"],
    values: ["a", "attribute", "r", "require", "T", "template-dir", "d", "doctype", "L", "load-path"],
    query: ["help", "version", "h", "V"],
  }, ["asciidoctor-pdf"]),
  ...documentTable({
    mode: "derived", ext: ".html",
    writes: ["o", "out-file"],
    values: ["b", "backend", "a", "attribute", "f", "conf-file", "d", "doctype"],
    formatOption: "backend",
    formatExt: { html: ".html", xhtml11: ".html", docbook: ".xml", docbook45: ".xml", manpage: ".1", latex: ".tex", slidy: ".html" },
    query: ["help", "version", "h"],
  }, ["asciidoc"]),
  ...documentTable({
    mode: "pair",
    values: ["stylesheet", "stylesheet-path", "template", "title", "subtitle", "input-encoding", "output-encoding", "language", "tab-width", "strip-elements-with-class", "strip-class", "report", "halt", "warning-stream", "expose-internal-attribute", "initial-header-level", "field-name-limit", "option-limit", "footnote-references", "attribution", "table-style", "math-output", "documentclass", "documentoptions", "table-border", "graphicx-option", "font-encoding", "reference-label", "literal-block-env"],
    query: ["help", "version"],
  }, ["rst2html", "rst2html4", "rst2html5", "rst2latex", "rst2man", "rst2odt", "rst2pseudoxml", "rst2s5", "rst2xetex", "rst2xml"]),
  ...documentTable({
    mode: "sphinx",
    writes: ["w", "warning-file"],
    values: ["b", "c", "d", "D", "t", "j", "M", "conf-dir", "doctree-dir", "builder", "define", "tag"],
    repeatGroups: [["w", "warning-file"]],
    query: ["help", "version", "h"],
  }, ["sphinx-build"]),
  ...documentTable({
    mode: "quickstart",
    values: ["p", "project", "a", "author", "v", "version", "r", "release", "l", "language", "suffix", "master", "templatedir"],
    query: ["help", "version", "h"],
  }, ["sphinx-quickstart"]),
  ...documentTable({
    mode: "mkdocs",
    dirs: ["d", "site-dir"],
    repeatGroups: [["d", "site-dir"]],
    values: ["f", "config-file", "a", "dev-addr", "theme", "theme-dir"],
    query: ["help", "version", "h"],
  }, ["mkdocs"]),
  ...documentTable({
    mode: "hugo",
    dirs: ["d", "destination"],
    repeatGroups: [["d", "destination"]],
    values: ["s", "source", "config", "configDir", "environment", "e", "baseURL", "b", "theme", "t", "themesDir", "layoutDir", "contentDir", "dataDir", "archetypeDir", "assetDir", "cacheDir", "port", "bind", "logLevel", "clock", "poll"],
    query: ["help", "version", "h"],
  }, ["hugo"]),
  ...documentTable({
    mode: "jekyll",
    dirs: ["d", "destination"],
    repeatGroups: [["d", "destination"]],
    values: ["s", "source", "config", "plugins", "layouts", "host", "port", "baseurl", "livereload-port", "ssl-key", "ssl-cert"],
    query: ["help", "version", "h", "v"],
  }, ["jekyll"]),
  ...documentTable({
    mode: "mdbook",
    dirs: ["d", "dest-dir"],
    repeatGroups: [["d", "dest-dir"]],
    values: ["theme", "title", "port", "hostname"],
    query: ["help", "version", "h", "V"],
  }, ["mdbook"]),
  ...documentTable({
    mode: "last",
    values: ["page-size", "page-width", "page-height", "margin-top", "margin-bottom", "margin-left", "margin-right", "encoding", "zoom", "dpi", "image-quality", "image-dpi", "footer-left", "footer-center", "footer-right", "footer-font-name", "footer-font-size", "footer-spacing", "header-left", "header-center", "header-right", "header-font-name", "header-font-size", "header-spacing", "cookie", "custom-header", "username", "password", "proxy", "viewport-size", "window-status", "javascript-delay", "load-error-handling", "load-media-error-handling", "minimum-font-size", "orientation", "title", "user-style-sheet", "run-script", "format", "quality", "width", "height", "crop-w", "crop-h", "crop-x", "crop-y", "cache-dir", "cookie-jar", "allow"],
    values2: ["cookie", "custom-header"],
    query: ["help", "version", "h", "V", "extended-help", "license"],
  }, ["wkhtmltopdf", "wkhtmltoimage"]),
  ...documentTable({
    mode: "last",
    values: ["s", "stylesheet", "m", "media-type", "e", "encoding", "base-url", "timeout", "pdf-variant", "pdf-version", "pdf-identifier", "font-config", "jpeg-quality", "dpi", "allowed-protocols"],
    query: ["help", "version", "h"],
  }, ["weasyprint"]),
  ...documentTable({
    mode: "derived", ext: ".pdf",
    writes: ["o", "output"],
    values: ["s", "style", "script", "media", "page-size", "page-margin", "baseurl", "fileroot", "http-user", "http-password", "http-proxy", "auth-user", "auth-password", "ssl-cacert", "ssl-cert", "ssl-key", "ssl-version", "license-file", "key-bits", "user-password", "owner-password", "pdf-profile", "pdf-output-intent", "pdf-lang", "pdf-title", "pdf-subject", "pdf-author", "pdf-keywords", "pdf-creator"],
    query: ["help", "version", "license"],
  }, ["prince"]),
  ...documentTable({
    mode: "pair",
    values: ["title", "authors", "author-sort", "book-producer", "comments", "cover", "isbn", "language", "publisher", "rating", "series", "series-index", "tags", "timestamp", "base-font-size", "font-size-mapping", "line-height", "margin-bottom", "margin-left", "margin-right", "margin-top", "paper-size", "custom-size", "output-profile", "input-profile", "extra-css", "filter-css", "transform-css-rules", "chapter", "chapter-mark", "page-breaks-before", "max-toc-links", "toc-threshold", "toc-filter", "level1-toc", "level2-toc", "level3-toc", "epub-cover", "epub-version", "mobi-file-type", "pdf-default-font-size", "pdf-mono-font-size", "pdf-page-margin-bottom", "pdf-page-margin-left", "pdf-page-margin-right", "pdf-page-margin-top", "pdf-paper-size", "pdf-serif-family", "pdf-sans-family", "pdf-mono-family", "pdf-standard-font", "pdf-page-template", "pdf-toc-level"],
    query: ["help", "version", "h"],
  }, ["ebook-convert"]),
  ...documentTable({
    mode: "ebookmeta",
    writes: ["get-cover", "to-opf"],
    repeatGroups: [["get-cover"], ["to-opf"]],
    values: ["title", "authors", "author-sort", "book-producer", "comments", "cover", "isbn", "language", "publisher", "rating", "series", "series-index", "tags", "timestamp", "to-opf", "from-opf", "get-cover", "date", "identifier"],
    query: ["help", "version", "h", "l", "list"],
  }, ["ebook-meta"]),
  ...documentTable({
    mode: "qpdf",
    values: ["password", "min-version", "max-version", "stream-data", "decode-level", "object-streams", "password-file", "rotate", "overlay", "underlay", "repeat", "to", "from", "fit", "add-attachment", "replace-attachment", "remove-attachment", "copy-attachments-from", "attachment-key", "filename", "description", "creationdate", "moddate", "mimetype", "json-key", "show-object"],
    multiUntilDashDash: ["pages"],
    query: ["help", "version", "check", "is-encrypted", "requires-password", "show-encryption", "show-npages", "show-pages", "show-xref", "check-linearization", "show-linearization"],
  }, ["qpdf"]),
  ...documentTable({
    mode: "pdftk",
    values: ["input_pw", "owner_pw", "user_pw", "allow"],
    query: ["help", "version"],
  }, ["pdftk"]),
  ...documentTable({
    mode: "option",
    writes: ["o", "sOutputFile"],
    values: ["sDEVICE", "sPAPERSIZE", "r", "g", "sColorConversionStrategy", "sProcessColorModel", "sICCProfilesDir", "sDefaultRGBProfile", "sDefaultCMYKProfile", "sDefaultGrayProfile", "sBandListStorage", "sstdout", "sstderr", "sOCRLanguage", "sTesseract", "sLanguage", "sEncoding"],
    query: ["help", "version", "h", "v"],
  }, ["gs", "ghostscript", "gswin64c", "gswin32c"]),
  ...documentTable({
    mode: "mutool",
    writes: ["o"],
    values: ["F", "r", "w", "h", "A", "c", "C", "B", "S", "p"],
    query: ["help", "version", "h", "v"],
  }, ["mutool"]),
  ...documentTable({ mode: "last", values: ["opw", "upw"], query: ["help", "version", "h", "v"] }, ["pdfunite"]),
  ...documentTable({ mode: "last", values: ["f", "l", "opw", "upw"], query: ["help", "version", "h", "v"] }, ["pdfseparate"]),
  ...documentTable({
    mode: "last",
    values: ["f", "l", "r", "rx", "ry", "x", "y", "W", "H", "sz", "scale-to", "scale-to-x", "scale-to-y", "jpegopt", "tiffcompression", "aa", "aaVector", "opw", "upw", "sep", "thinlinemode", "displayprofile", "defaultgrayprofile", "defaultrgbprofile", "defaultcmykprofile"],
    query: ["help", "version", "h", "v"],
  }, ["pdftoppm", "pdftocairo"]),
  ...documentTable({ mode: "last", values: ["f", "l", "opw", "upw"], query: ["help", "version", "h", "v"] }, ["pdfimages"]),
  ...documentTable({
    mode: "derived", ext: ".txt", pairOptional: true,
    values: ["f", "l", "r", "x", "y", "W", "H", "fixed", "colspacing", "opw", "upw", "eol", "enc"],
    query: ["help", "version", "h", "v", "listenc"],
  }, ["pdftotext"]),
  ...documentTable({
    mode: "derived", ext: ".html", pairOptional: true,
    values: ["f", "l", "enc", "fmt", "zoom", "wbt", "opw", "upw"],
    query: ["help", "version", "h", "v"],
    stdout: ["stdout"],
  }, ["pdftohtml"]),
  ...documentTable({ mode: "pdfdetach", writes: ["o"], values: ["save", "savefile", "enc", "cfg", "opw", "upw"], query: ["help", "version", "h", "v", "list"], flagWords: ["saveall", "list", "help"] }, ["pdfdetach"]),
  ...documentTable({ mode: "last", values: ["opw", "upw"], query: ["help", "version", "h", "v"] }, ["pdfattach"]),
  ...documentTable({
    mode: "derived", ext: ".ps", pairOptional: true,
    values: ["f", "l", "opw", "upw", "paper", "paperw", "paperh"],
    query: ["help", "version", "h", "v"],
  }, ["pdftops"]),
  ...documentTable({
    mode: "pair",
    writes: ["sidecar"],
    values: ["l", "language", "image-dpi", "output-type", "pdf-renderer", "pdfa-image-compression", "jpeg-quality", "png-quality", "optimize", "jobs", "j", "tesseract-config", "tesseract-pagesegmode", "tesseract-oem", "tesseract-timeout", "tesseract-non-ocr-timeout", "user-words", "user-patterns", "rotate-pages-threshold", "oversample", "mode", "plugin", "work-folder", "title", "author", "subject", "keywords", "max-image-mpixels", "color-conversion-strategy", "sidecar", "sidecar-format", "pages"],
    query: ["help", "version", "h"],
  }, ["ocrmypdf"]),
  ...documentTable({
    mode: "tesseract",
    values: ["l", "oem", "psm", "c", "tessdata-dir", "user-words", "user-patterns", "dpi", "configfile", "tessdata-prefix"],
    query: ["help", "version", "h", "list-langs", "print-parameters"],
  }, ["tesseract"]),
  ...documentTable({
    mode: "graphviz",
    writes: ["o"],
    values: ["T", "K", "l", "G", "N", "E"],
    query: ["help", "version", "V"],
  }, ["dot", "neato", "fdp", "sfdp", "twopi", "circo", "osage", "patchwork", "nop", "nop1", "nop2", "acyclic", "bcomps", "cluster", "diffimg", "dijkstra", "edgepaint", "gc", "gml2gv", "graphml2gv", "gvc", "gvcolor", "gvgen", "gvpack", "gvr", "mm2gv", "prune", "sccmap", "tred", "unflatten"]),
  ...documentTable({
    mode: "plantuml",
    dirs: ["o"],
    values: ["t", "charset", "config", "D", "S", "language", "filename", "nbthread", "output", "theme", "timeout"],
    query: ["help", "version", "h"],
    stdout: ["pipe"],
    flagWords: ["pipe"],
  }, ["plantuml"]),
  ...documentTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["i", "input", "t", "theme", "b", "backgroundColor", "w", "width", "H", "height", "s", "scale", "c", "configFile", "C", "cssFile", "p", "puppeteerConfigFile", "e", "outputFormat", "I", "iconPacks", "iconPacksNamesAndUrls"],
    query: ["help", "version", "h", "V"],
  }, ["mmdc"]),
  ...documentTable({
    mode: "d2",
    values: ["layout", "theme", "dark-theme", "pad", "scale", "font-regular", "font-italic", "font-bold", "font-mono", "font-mono-bold", "font-mono-italic", "font-mono-bold-italic", "animate-interval", "target", "host", "port", "browser", "salt"],
    query: ["help", "version", "h", "v"],
  }, ["d2"]),
  ...documentTable({
    mode: "quarto",
    writes: ["output"],
    dirs: ["output-dir"],
    repeatGroups: [["output"], ["output-dir"]],
    values: ["to", "t", "output", "output-dir", "profile", "metadata", "metadata-file", "execute-params", "execute-dir", "log", "log-level", "log-format", "site-url", "template", "extension"],
    query: ["help", "version", "h", "V"],
  }, ["quarto"]),
  ...documentTable({
    mode: "nbconvert",
    writes: ["output"],
    dirs: ["output-dir"],
    repeatGroups: [["output"], ["output-dir"]],
    values: ["to", "output", "output-dir", "template", "template-file", "theme", "config", "log-level"],
    query: ["help", "version", "h", "V", "show-config", "show-config-json"],
    stdout: ["stdout"],
  }, ["jupyter", "jupyter-nbconvert"]),
  ...documentTable({
    mode: "pair",
    values: ["f", "parameters-file", "y", "parameters-yaml", "b", "parameters-base64", "kernel", "k", "engine", "log-level", "stdout-file", "stderr-file", "cwd", "autosave-cell-every", "start-timeout", "execution-timeout"],
    values2: ["p", "parameters"],
    query: ["help", "version", "h"],
  }, ["papermill"]),
  ...documentTable({
    mode: "unoconv",
    writes: ["o", "output"],
    values: ["f", "format", "doctype", "template", "port", "server", "connection", "timeout", "password", "user", "field", "export", "import"],
    query: ["help", "version", "h"],
    stdout: ["stdout"],
  }, ["unoconv"]),
  ...documentTable({
    mode: "textutil",
    writes: ["output"],
    values: ["convert", "format", "output", "encoding", "inputencoding", "outputencoding", "font", "fontsize", "textsize", "title", "author", "subject", "keywords", "comment"],
    query: ["help", "h", "info"],
    stdout: ["stdout"],
  }, ["textutil"]),
  ...documentTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["p", "printer", "P", "paper", "b", "header", "f", "font", "F", "header-font", "l", "lines", "L", "lines-per-page", "m", "columns", "w", "width", "M", "media", "medium", "D", "date-format", "C", "charset", "e", "encoding", "n", "copies", "s", "sides", "S", "style", "t", "title", "T", "tabsize", "u", "underlay", "W", "option", "X", "a", "align", "A", "file-align", "i", "indent", "J", "header", "o", "output", "y", "nup", "columns", "rows", "font-size", "header-font-size", "footer-font-size", "tab-size", "border", "prolog", "setpagedevice"],
    query: ["help", "version", "h", "V", "list-media", "list-options"],
  }, ["enscript", "a2ps"]),
  ...documentTable({
    mode: "derived", ext: ".pdf", pairOptional: true,
    values: ["sPAPERSIZE"],
    query: ["help", "version", "h"],
  }, ["ps2pdf", "ps2pdf12", "ps2pdf13", "ps2pdf14"]),
  ...documentTable({ mode: "derived", ext: ".ps", pairOptional: true, values: ["sPAPERSIZE"], query: ["help", "version", "h"] }, ["pdf2ps"]),
  ...documentTable({ mode: "pair", values: ["sPAPERSIZE"], query: ["help", "version", "h"] }, ["eps2eps", "ps2epsi", "ps2ascii", "djvups"]),
  ...documentTable({
    mode: "pair",
    values: ["export-type", "import-type", "merge-to", "set", "resize", "convert-to"],
    query: ["help", "version", "h", "list-exporters", "list-importers", "list-probe"],
  }, ["ssconvert"]),
  ...documentTable({ mode: "derived", ext: ".txt", pairOptional: true, query: ["help", "version", "h"] }, ["docx2txt"]),
  ...documentTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["t", "type", "e", "extensions"],
    query: ["help", "version", "h", "v"],
  }, ["multimarkdown"]),
  ...documentTable({
    mode: "option",
    writes: ["o"],
    values: ["owner-password", "user-password"],
    query: ["help", "version", "info", "list-fonts", "list-bookmarks", "list-annotations", "list-links", "list-forms", "list-attachments", "page-info"],
    flagWords: ["merge", "merge-simple", "split", "burst", "reverse", "compress", "decompress", "flatten", "upright", "landscape", "portrait", "blacktext", "blacklines", "blackfills", "thinlines", "squeeze", "info", "version", "help"],
  }, ["cpdf"]),
  ...documentTable({
    mode: "derived", ext: ".pdf", suffix: "-pdfjam", cwdDerived: true,
    writes: ["o", "outfile"],
    values: ["nup", "pages", "paper", "papersize", "orient", "scale", "delta", "offset", "trim", "angle", "suffix", "outfile", "preamble", "pagenumbering", "addtotoc", "addtolist"],
    query: ["help", "version", "h"],
  }, ["pdfjam"]),
  ...documentTable({
    mode: "derived", ext: ".pdf", suffix: "-pdfnup", cwdDerived: true,
    writes: ["o", "outfile"],
    values: ["nup", "pages", "paper", "papersize", "orient", "scale", "delta", "offset", "trim", "suffix", "outfile", "preamble"],
    query: ["help", "version", "h"],
  }, ["pdfnup"]),
  ...documentTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["pagesize", "imgsize", "border", "fit", "crop-border", "rotation", "producer", "creator", "title", "author", "subject", "keywords", "creationdate", "moddate", "colorspace", "engine", "output"],
    query: ["help", "version", "h"],
  }, ["img2pdf"]),
  ...documentTable({
    mode: "derived", ext: ".html",
    writes: ["o", "output"],
    values: ["template", "theme", "theme-set", "engine", "input-dir", "output-dir"],
    query: ["help", "version", "h", "v"],
  }, ["marp"]),
  ...documentTable({ mode: "pair", values: ["page", "detail", "format"], query: ["help", "version", "h"] }, ["djvutxt"]),
  ...documentTable({
    mode: "pair",
    values: ["format", "page", "size", "aspect", "quality", "mode"],
    query: ["help", "version", "h"],
  }, ["ddjvu"]),
  ...documentTable({ mode: "option", writes: ["o", "output-dir"], values: ["d", "maxdepth", "H", "header", "A", "author", "V", "version", "R", "release", "t", "templatedir"], query: ["help", "version", "dry-run", "n"] }, ["sphinx-apidoc"]),
  ...documentTable({ mode: "option", writes: ["o", "output-dir"], values: ["t", "template-dir", "s", "suffix"], query: ["help", "version"] }, ["sphinx-autogen"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["i", "input"], query: ["help", "version"] }, ["marked"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["langPrefix", "quotes"], query: ["help", "version"] }, ["markdown-it"]),
  ...documentTable({ mode: "derived", ext: ".pdf", values: ["basedir", "config-file", "stylesheet", "css", "marked-options", "pdf-options", "launch-options", "port"], query: ["help", "version"] }, ["md-to-pdf"]),
  ...documentTable({ mode: "derived", ext: ".pdf", writes: ["o", "output"], values: ["font", "papersize", "class", "use", "evaluate", "preamble", "postamble", "b", "backend", "debug"], query: ["help", "version"] }, ["sile"]),
  ...documentTable({ mode: "derived", ext: ".pdf", writes: ["o", "output"], values: ["config"], query: ["help", "version", "v"] }, ["satysfi"]),
  ...documentTable({ mode: "derived", ext: ".pdf", cwdDerived: true, writes: ["result"], values: ["interface", "mode", "path", "environment", "arguments", "purge", "batchmode"], query: ["help", "version"] }, ["context", "texexec"]),
  ...documentTable({ mode: "derived", ext: ".pdf", cwdDerived: true, writes: ["o", "output"], values: ["I", "include", "language", "t", "build-dir"], query: ["help", "version"] }, ["texi2pdf"]),
  ...documentTable({ mode: "derived", ext: ".dvi", cwdDerived: true, writes: ["o", "output"], values: ["I", "include", "language", "t", "build-dir"], query: ["help", "version"] }, ["texi2dvi"]),
  ...documentTable({ mode: "option", writes: ["o", "output", "E", "macro-expand"], values: ["css-include", "document-language", "error-limit", "fill-column", "internal-links", "paragraph-indent", "split-size", "document-description", "I", "include", "D", "U", "c"], query: ["help", "version"] }, ["makeinfo"]),
  ...documentTable({ mode: "derived", ext: ".pdf", pairOptional: true, writes: ["outfile"], values: ["gsopt", "pdfversion"], query: ["help", "version"] }, ["epstopdf", "repstopdf"]),
  ...documentTable({ mode: "derived", ext: ".pdf", suffix: "-crop", cwdDerived: true, pairOptional: true, values: ["margins", "bbox", "pdftexcmd", "ghostscript", "resolution"], query: ["help", "version"] }, ["pdfcrop"]),
  ...documentTable({ mode: "inkscape", writes: ["o", "export-filename"], values: ["export-type", "export-width", "export-height", "export-dpi", "export-area", "export-background", "export-background-opacity", "i", "export-id", "actions"], query: ["help", "version", "query-all", "query-x", "query-y", "query-width", "query-height"] }, ["inkscape"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["w", "width", "h", "height", "f", "format", "dpi-x", "dpi-y", "x-zoom", "y-zoom", "zoom", "background-color", "stylesheet", "left", "top"], query: ["help", "version"] }, ["rsvg-convert"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["f", "format", "output-width", "output-height", "scale", "background-color", "url", "dpi"], query: ["help", "version"] }, ["cairosvg"]),
  ...documentTable({ mode: "pair", values: ["w", "width", "h", "height", "zoom", "dpi", "background", "stylesheet", "font-family", "font-size", "serif-family", "sans-serif-family", "monospace-family", "cursive-family", "fantasy-family", "resources-dir", "image-rendering", "shape-rendering", "text-rendering"], query: ["help", "version"] }, ["resvg"]),
  ...documentTable({ mode: "derived", ext: ".eps", writes: ["o", "outname"], values: ["f", "outformat", "tex", "render", "density", "antialias", "size"], query: ["help", "version"] }, ["asy"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["encoding", "catalogs", "path", "maxdepth", "schema", "relaxng", "schematron", "dtdvalid"], values2: ["param", "stringparam"], query: ["help", "version", "noout"] }, ["xsltproc"]),
  ...documentTable({ mode: "option", writes: ["pdf", "ps", "txt", "png", "jpeg", "tiff", "pcl", "rtf", "mif", "at", "svg"], values: ["xml", "xsl", "config", "fo"], query: ["help", "version"], flagWords: ["help", "version"] }, ["fop"]),
  ...documentTable({ mode: "option", writes: ["o"], values: ["x", "stylesheet", "m", "merging", "p", "pass", "stringparam", "searchpath"], query: ["help", "version"] }, ["xmlto"]),
  ...documentTable({ mode: "derived", ext: ".html", dirs: ["D", "destination-dir"], values: ["f", "format", "a", "attribute", "b", "backend", "d", "doctype", "r", "resource", "x", "xsltproc-opts", "L", "lint-opts"], formatOption: "f", formatExt: { pdf: ".pdf", html: ".html", xhtml: ".html", manpage: ".1", text: ".txt", epub: ".epub", dvi: ".dvi", ps: ".ps", tex: ".tex", docbook: ".xml" }, query: ["help", "version"] }, ["a2x"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["s", "stylesheet"], query: ["help", "version"] }, ["dbtoepub"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["t", "type", "d", "dsssl-spec", "V", "variable", "i", "include", "b", "backend"], query: ["help", "version"] }, ["jade", "openjade"]),
  ...documentTable({ mode: "option", writes: ["o", "out", "OUT"], values: ["xsl", "XSL", "in", "IN", "indent", "encoding", "media-type"], values2: ["param"], query: ["help", "version"] }, ["xalan"]),
  ...documentTable({ mode: "pair", values: ["I", "include", "encoding", "i", "input-type", "o", "output-type"], query: ["help", "version"] }, ["trang"]),
  ...documentTable({ mode: "pair", values: ["jpg-quality"], query: ["help", "version"] }, ["ebook-polish"]),
  ...documentTable({ mode: "derived", ext: ".mobi", writes: ["o"], values: ["locale"], query: ["help", "version"], flagWords: ["verbose"] }, ["kindlegen"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["name", "section", "include", "locale", "info-page", "source", "manual", "version-string", "help-option", "version-option"], query: ["help", "version"] }, ["help2man"]),
  ...documentTable({ mode: "option", writes: ["outfile"], values: ["infile", "title", "css", "podpath", "htmlroot", "podroot", "libpods", "name", "section", "center", "date", "release", "encoding", "quotes", "language"], query: ["help", "version"] }, ["pod2html", "pod2man", "pod2text"]),
  ...documentTable({ mode: "derived", ext: ".epub", writes: ["o", "out-file"], dirs: ["D", "destination-dir"], values: ["a", "attribute", "r", "require", "T", "template-dir", "d", "doctype", "L", "load-path"], query: ["help", "version", "h", "V"] }, ["asciidoctor-epub3"]),
  ...documentTable({ mode: "derived", ext: ".html", writes: ["o", "out-file"], dirs: ["D", "destination-dir"], values: ["a", "attribute", "r", "require", "T", "template-dir", "d", "doctype", "L", "load-path"], query: ["help", "version", "h", "V"] }, ["asciidoctor-revealjs"]),
  ...documentTable({ mode: "derived", ext: ".html", requireFlags: ["export"], values: ["title", "user", "pass", "api-url"], query: ["help", "version"] }, ["grip"]),
  ...documentTable({ mode: "option", writes: ["o", "output", "f", "error-file"], modifyFlags: ["m", "modify"], values: ["config", "indent-spaces", "wrap", "char-encoding", "input-encoding", "output-encoding", "newline", "doctype", "language", "write-back"], query: ["help", "version"] }, ["tidy"]),
  ...documentTable({ mode: "option", writes: ["output"], values: ["encode", "schema", "relaxng", "schematron", "dtdvalid", "path"], query: ["help", "version", "noout"] }, ["xmllint"]),
  ...documentTable({ mode: "derived", ext: ".1", cwdDerived: true, dirs: ["output-directory"], values: ["jobname", "tex", "ini"], query: ["help", "version"] }, ["mpost", "metapost"]),
  ...documentTable({ mode: "derived", ext: ".gls", cwdDerived: true, writes: ["o", "output"], dirs: ["d"], values: ["s", "style", "t", "log", "p", "page", "L", "language"], query: ["help", "version"] }, ["makeglossaries"]),
  ...documentTable({ mode: "derived", ext: ".ind", cwdDerived: true, writes: ["o"], values: ["s", "t", "p", "I", "c", "d", "l", "r"], query: ["help", "version"] }, ["mendex", "upmendex"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["M", "L", "C", "I", "t", "class"], query: ["help", "version"] }, ["texindy"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["expand-commands"], query: ["help", "version"] }, ["latexpand"]),
  ...documentTable({ mode: "derived", ext: ".pdf", cwdDerived: true, pairOptional: true, query: ["help", "version"] }, ["mptopdf"]),
  ...documentTable({ mode: "derived", ext: ".eps", pairOptional: true, requireFlags: ["f", "force"], values: ["resolution"], query: ["help", "version"] }, ["ps2eps"]),
  ...documentTable({ mode: "pair", values: ["p", "pages"], query: ["help", "version"] }, ["psselect"]),
  ...documentTable({ mode: "pair", values: ["W", "H", "w", "h", "p", "paper", "d", "border", "s", "scale"], query: ["help", "version"] }, ["psnup"]),
  ...documentTable({ mode: "pair", values: ["W", "H", "w", "h", "p", "paper"], query: ["help", "version"] }, ["psresize"]),
  ...documentTable({ mode: "pair", values: ["s", "signature"], query: ["help", "version"] }, ["psbook"]),
  ...documentTable({ mode: "last", lastMin: 3, values: ["W", "H", "w", "h", "p", "paper", "d", "border"], query: ["help", "version"] }, ["pstops"]),
  ...documentTable({ mode: "pair", query: ["help", "version"] }, ["pdf2svg"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["page", "dpi", "format", "bg-subsample", "fg-colors", "text-crop", "anti-alias"], query: ["help", "version"] }, ["pdf2djvu"]),
  ...documentTable({ mode: "pair", values: ["dpi", "options"], query: ["help", "version"] }, ["djvudigital"]),
  ...documentTable({ mode: "pair", values: ["dpi", "slices", "decibel"], query: ["help", "version"] }, ["cjb2", "c44"]),
  ...documentTable({ mode: "option", writes: ["o"], values: ["l", "dbpath", "m", "mode", "f", "format", "C", "charset"], query: ["help", "version"] }, ["gocr"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], values: ["l", "language", "f", "format"], query: ["help", "version"] }, ["cuneiform"]),
  ...documentTable({ mode: "pair", values: ["config"], query: ["help", "version"] }, ["wvText", "wvHtml"]),
  ...documentTable({ mode: "derived", ext: ".pdf", cwdDerived: true, dirs: ["o", "output-dir"], query: ["help", "version"] }, ["docbook2pdf"]),
  ...documentTable({ mode: "derived", ext: ".ps", cwdDerived: true, dirs: ["o", "output-dir"], query: ["help", "version"] }, ["docbook2ps"]),
  ...documentTable({ mode: "derived", ext: ".dvi", cwdDerived: true, dirs: ["o", "output-dir"], query: ["help", "version"] }, ["docbook2dvi"]),
  ...documentTable({ mode: "derived", ext: ".tex", cwdDerived: true, dirs: ["o", "output-dir"], query: ["help", "version"] }, ["docbook2tex"]),
  ...documentTable({ mode: "derived", ext: ".rtf", cwdDerived: true, dirs: ["o", "output-dir"], query: ["help", "version"] }, ["docbook2rtf"]),
  ...documentTable({ mode: "derived", ext: ".txt", cwdDerived: true, dirs: ["o", "output-dir"], query: ["help", "version"] }, ["docbook2txt"]),
  ...documentTable({ mode: "builder", buildSubs: ["build"], defaultDir: "public", dirs: ["o", "output-dir"], values: ["config", "base-url", "theme", "port", "interface"], query: ["help", "version", "h", "V"] }, ["zola"]),
  ...documentTable({ mode: "builder", defaultDir: "_site", dirs: ["output"], values: ["input", "config", "format", "pathprefix", "port"], query: ["help", "version", "dryrun"] }, ["eleventy"]),
  ...documentTable({ mode: "builder", buildSubs: ["build"], defaultDir: "dist", dirs: ["outDir"], values: ["config", "root", "site", "base", "mode"], query: ["help", "version", "h"] }, ["astro"]),
  ...documentTable({ mode: "builder", buildSubs: ["build"], defaultDir: "build", dirs: ["out-dir"], values: ["config", "locale", "bundle"], query: ["help", "version", "h"] }, ["docusaurus"]),
  ...documentTable({ mode: "option", dirs: ["d"], values: ["classpath", "sourcepath", "encoding", "charset", "docencoding", "windowtitle", "doctitle", "header", "footer", "link", "tag", "bottom", "top", "overview", "exclude", "subpackages", "source", "bootclasspath", "extdirs"], values2: ["group", "linkoffline"], query: ["help", "version"] }, ["javadoc"]),
  ...documentTable({ mode: "option", writes: ["out", "json"], values: ["tsconfig", "theme", "name", "readme", "exclude", "plugin", "entryPointStrategy", "sort", "defaultCategory", "categoryOrder"], query: ["help", "version", "h"] }, ["typedoc"]),
  ...documentTable({ mode: "option", dirs: ["d", "destination"], values: ["c", "configure", "t", "template", "u", "tutorials", "P", "package", "R", "readme", "a", "access", "e", "encoding"], query: ["help", "version", "h"] }, ["jsdoc"]),
  ...documentTable({ mode: "option", writes: ["o", "output-dir", "output-directory"], values: ["format", "template-directory", "docformat", "favicon", "logo"], query: ["help", "version", "h"] }, ["pdoc"]),
  ...documentTable({ mode: "option", writes: ["o", "output"], dirs: ["out-dir"], values: ["crate-name", "edition", "extern", "L", "html-in-header", "html-before-content", "html-after-content", "markdown-css", "theme", "default-theme", "crate-version"], query: ["help", "version", "h"] }, ["rustdoc"]),
  ...documentTable({ mode: "option", writes: ["o", "output-dir"], values: ["template", "format", "markup", "title", "readme", "files", "exclude"], query: ["help", "version", "h"] }, ["yard"]),
  ...documentTable({ mode: "option", writes: ["o", "op", "output"], values: ["title", "main", "format", "template", "encoding", "exclude", "charset", "visibility"], query: ["help", "version", "h"] }, ["rdoc"]),
});

interface DocumentScan {
  operands: string[];
  written: string[];
  dirs: string[];
  flags: Set<string>;
  options: Map<string, string[]>;
}

function scanDocument(args: string[], spec: DocumentSpec): DocumentScan {
  const operands: string[] = [], written: string[] = [], dirs: string[] = [];
  const writtenNames: string[] = [], dirNames: string[] = [];
  const flags = new Set<string>(), options = new Map<string, string[]>();
  const record = (name: string, value: string | undefined) => {
    if (value === undefined) return;
    options.set(name, [...(options.get(name) ?? []), value]);
    const group = spec.repeatGroups?.find((names) => names.includes(name));
    if (group) {
      for (let at = written.length - 1; at >= 0; at--) if (group.includes(writtenNames[at]!)) { written.splice(at, 1); writtenNames.splice(at, 1); }
      for (let at = dirs.length - 1; at >= 0; at--) if (group.includes(dirNames[at]!)) { dirs.splice(at, 1); dirNames.splice(at, 1); }
    }
    if (spec.writes?.includes(name)) { written.push(value); writtenNames.push(name); }
    if (spec.dirs?.includes(name)) { dirs.push(value); dirNames.push(name); }
  };
  const valued = (name: string) => spec.writes?.includes(name) || spec.dirs?.includes(name) || spec.values?.includes(name) || spec.values2?.includes(name);
  const knownNames = new Set([...(spec.writes ?? []), ...(spec.dirs ?? []), ...(spec.values ?? []), ...(spec.values2 ?? []), ...(spec.query ?? []), ...(spec.stdout ?? []), ...(spec.flagWords ?? []), ...(spec.requireFlags ?? []), ...(spec.modifyFlags ?? [])]);
  const flagLike = (word: string | undefined) => word !== undefined && /^-[a-zA-Z-]/.test(word) && !(/^-[^-]/.test(word) && /[/.]/.test(word)) && !(/^-[a-zA-Z][\w-]+$/.test(word) && !knownNames.has(word.slice(1)));
  let ended = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (!ended && word === "--") { ended = true; continue; }
    if (ended || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      flags.add(name);
      if (spec.multiUntilDashDash?.includes(name)) {
        while (i + 1 < args.length && args[i + 1] !== "--") i++;
        if (args[i + 1] === "--") { i++; ended = true; }
        continue;
      }
      if (valued(name)) {
        if (eq === -1 && flagLike(args[i + 1])) continue;
        record(name, eq === -1 ? args[++i] : body.slice(eq + 1));
        if (spec.values2?.includes(name) && eq === -1) i++;
      }
      continue;
    }
    const body = word.slice(1);
    if (spec.flagWords?.includes(body)) { flags.add(body); continue; }
    const eq = body.indexOf("=");
    const longName = eq === -1 ? body : body.slice(0, eq);
    if (body.length > 1 && valued(longName)) {
      flags.add(longName);
      if (eq === -1 && flagLike(args[i + 1])) continue;
      record(longName, eq === -1 ? args[++i] : body.slice(eq + 1));
      if (spec.values2?.includes(longName) && eq === -1) i++;
      continue;
    }
    if (body.length > 1 && (spec.stdout?.includes(longName) || spec.query?.includes(longName))) { flags.add(longName); continue; }
    for (let at = 0; at < body.length; at++) {
      const letter = body[at]!;
      flags.add(letter);
      if (valued(letter)) {
        const attached = body.slice(at + 1).replace(/^=/, "");
        if (attached === "" && flagLike(args[i + 1])) break;
        record(letter, attached === "" ? args[++i] : attached);
        if (spec.values2?.includes(letter) && attached === "") i++;
        break;
      }
    }
  }
  return { operands, written, dirs, flags, options };
}

const documentChdir = (dir: string | undefined, value: string | undefined, home: HomeState = defaultHome(), tilde: TildeState = defaultTilde()): string | undefined => {
  if (value === undefined || value === "" || /[$`]/.test(value) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) return undefined;
  const expanded = expandTilde(value, home, tilde, dir ?? "");
  if (expanded === undefined || expanded.path === "" || expanded.path === value && /^~[-+](?:$|\/)/.test(value)) return undefined;
  const target = expanded.path;
  return path.isAbsolute(target) ? target : dir === undefined && !expanded.shell ? undefined : path.resolve(dir ?? "", target);
};

const documentWrapperChdir = (head: string, word: string, next: string | undefined, wrapper: { values: Set<string>; letters: string }): { value: string | undefined; consumed: boolean } | undefined => {
  if (head !== "env" && head !== "sudo") return undefined;
  if (word.startsWith("--")) {
    const eq = word.indexOf("=");
    if (documentLong(eq === -1 ? word.slice(2) : word.slice(2, eq), DOCUMENT_WRAPPER_LONGS[head]!) !== "chdir") return undefined;
    return eq === -1 ? { value: next, consumed: true } : { value: word.slice(eq + 1), consumed: false };
  }
  if (!/^-[^-]/.test(word)) return undefined;
  const letter = head === "env" ? "C" : "D";
  for (let i = 1; i < word.length; i++) {
    if (word[i] === letter) return i + 1 < word.length ? { value: word.slice(i + 1), consumed: false } : { value: next, consumed: true };
    if (wrapper.letters.includes(word[i]!)) return undefined;
  }
  return undefined;
};

function documentEnvSplit(words: string[], at: number, wrapper: { values: Set<string>; letters: string }): { value: string; end: number; chdir?: string } | undefined {
  let chdir: string | undefined;
  for (let scan = at + 1; scan < words.length; scan++) {
    const word = words[scan]!;
    if (/^[A-Za-z_]\w*=/.test(word)) continue;
    if (!word.startsWith("-") || word === "-" || word === "--") break;
    const moved = documentWrapperChdir("env", word, words[scan + 1], wrapper);
    if (moved) chdir = moved.value;
    let attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
    let separated = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word);
    if (attached === undefined && !separated && /^-[^-]/.test(word)) {
      for (let i = 1; i < word.length; i++) {
        if (word[i] === "S") { if (i + 1 < word.length) attached = word.slice(i + 1); else separated = true; break; }
        if (word[i] === "u" || word[i] === "C") break;
      }
    }
    if (attached !== undefined) return { value: attached, end: scan + 1, chdir };
    if (separated) return words[scan + 1] === undefined ? undefined : { value: words[scan + 1]!, end: scan + 2, chdir };
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const long = documentLong(eq === -1 ? word.slice(2) : word.slice(2, eq), DOCUMENT_WRAPPER_LONGS.env!);
      if (long !== undefined && wrapper.values.has(`--${long}`) && eq === -1) scan++;
    } else if (takesValue(word, wrapper)) scan++;
  }
  return undefined;
}

function documentCallWords(value: string, operators: boolean): Array<{ text: string; operator: boolean }> {
  const words: Array<{ text: string; operator: boolean }> = [];
  const heredocs: string[] = [];
  let current = "", quote = "", started = false;
  const flush = () => { if (started) words.push({ text: current, operator: false }); current = ""; started = false; };
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) { if (c === quote) quote = ""; else current += c; }
    else if (c === "#" && !started) { while (i + 1 < value.length && value[i + 1] !== "\n") i++; }
    else if (operators && c === "\n" && !heredocs.length) { flush(); words.push({ text: ";", operator: true }); }
    else if (c === "'" || c === '"') { quote = c; started = true; }
    else if (c === "\\" && i + 1 < value.length) { current += value[++i]; started = true; }
    else if (operators && c === "\n" && heredocs.length) {
      flush();
      words.push({ text: ";", operator: true });
      for (const tag of heredocs.splice(0)) i = endOfHeredoc(value, i + 1, tag);
    }
    else if (/\s/.test(c)) flush();
    else if (operators && ";|&<>()".includes(c)) {
      if ((c === "<" || c === ">") && (/^\d+$/.test(current) || /^\{\w+\}$/.test(current))) { current = ""; started = false; } else flush();
      const triple = value.slice(i, i + 3), pair = value.slice(i, i + 2);
      if (triple === "&>>" || triple === "<<<") { words.push({ text: triple, operator: true }); i += 2; }
      else if (pair === "<<" && value[i + 2] !== "<") {
        const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(value.slice(i));
        words.push({ text: "<<", operator: true });
        if (tag) { heredocs.push(tag[2]!); i += tag[0].length - 1; } else i++;
      }
      else if (["&&", "||", "|&", ">>", ">&", "<&", "&>", "<>"].includes(pair)) { words.push({ text: pair, operator: true }); i++; }
      else words.push({ text: c, operator: true });
    } else { current += c; started = true; }
  }
  flush();
  return words;
}

function documentSetNoexec(words: string[], current: boolean): boolean | undefined {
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

function documentCallWrites(call: string, dir: string | undefined, homeIn: HomeState = defaultHome(), cdpathIn: CdpathState = defaultCdpath(), tildeIn: TildeState = defaultTilde()): string[] {
  call = expandShellFunctions(call);
  let home: HomeState = { ...homeIn };
  let cdpath: CdpathState = { ...cdpathIn };
  let tilde: TildeState = { ...tildeIn, here: dir ?? "" };
  const targets: string[] = [];
  const dirs: Array<string | undefined> = [];
  let pushed: DirEntry[] = [];
  const pushedStack: Array<DirEntry[]> = [];
  let segment: Array<{ text: string; operator: boolean }> = [];
  let currentDir = dir, noexec = false, failed = false, skip = false;
  const noexecStack: boolean[] = [];
  const tildeStack: TildeState[] = [];
  const homeStack: HomeState[] = [];
  const cdpathStack: CdpathState[] = [];
  interface CallSnap { dir: string | undefined; pushed: DirEntry[]; noexec: boolean; tilde: TildeState; home: HomeState; cdpath: CdpathState }
  const snap = (): CallSnap => ({ dir: currentDir, pushed: pushed.slice(), noexec, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } });
  const restore = (back: CallSnap) => { currentDir = back.dir; pushed = back.pushed.slice(); noexec = back.noexec; tilde = { ...back.tilde }; home = { ...back.home }; cdpath = { ...back.cdpath }; };
  let listStart = snap(), cmdStart = snap(), pipeStart: CallSnap | undefined;
  const snapStack: Array<{ listStart: CallSnap; cmdStart: CallSnap; pipeStart: CallSnap | undefined }> = [];
  const place = (target: string): string | undefined => {
    const expanded = expandTilde(target, home, tilde, currentDir ?? "");
    if (expanded === undefined || expanded.path === "") return undefined;
    return path.isAbsolute(expanded.path) ? expanded.path : currentDir === undefined && !expanded.shell ? undefined : path.resolve(currentDir ?? "", expanded.path);
  };
  const flush = (operator?: string) => {
    const words: string[] = [];
    const redirects: string[] = [];
    for (let i = 0; i < segment.length; i++) {
      const word = segment[i]!;
      if (word.operator && [">", ">>", "&>", "&>>", "<>", ">&"].includes(word.text)) {
        const target = segment[++i]?.text;
        if (target !== undefined && !(word.text === ">&" && /^(?:\d+-?|-)$/.test(target)) && target !== "-" && (!/^~[^/]/.test(target) || /^~[-+](?:$|\/)/.test(target)) && target !== "/dev/null" && target !== "/dev/stdout" && target !== "/dev/stderr" && target !== "/dev/tty" && !/^\/(?:dev|proc\/self)\/fd\/\d+$/.test(target) && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
          const placed = place(target);
          if (placed !== undefined) redirects.push(placed);
        }
        continue;
      }
      if (word.operator && ["<", "<<", "<<<", "<&"].includes(word.text)) { i++; continue; }
      words.push(word.text);
    }
    const skipped = skip && (words.length > 0 || redirects.length > 0);
    if (!skipped) {
      const setState = documentSetNoexec(words, noexec);
      if (setState !== undefined) { noexec = setState; targets.push(...redirects); segment = []; skip = operator === "&&" ? failed : operator === "||" ? skip : false; return; }
      if (noexec) { segment = []; skip = false; return; }
      targets.push(...redirects);
      tilde.here = currentDir ?? "";
      if (words.length) targets.push(...documentWrites(words, currentDir, home, cdpath, tilde));
      const dirAt = plainVerbAt(words, ["cd", "pushd", "popd"]);
      if (dirAt !== -1) {
        const state: DirState = { dir: currentDir ?? "", known: currentDir !== undefined, pushed: pushed.slice(), failed: false, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } };
        prefixVars(words, dirAt, state);
        moveDir(state, words[dirAt]!, words.slice(dirAt + 1));
        currentDir = state.known ? state.dir : undefined;
        tilde = state.tilde;
        pushed = state.pushed;
        failed = state.failed === true;
      } else if (words.length) {
        failed = false;
        const state: DirState = { dir: currentDir ?? "", known: currentDir !== undefined, pushed, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } };
        assignVars(words, state);
        tilde = state.tilde; home = state.home; cdpath = state.cdpath;
      }
    }
    skip = operator === "&&" ? failed : operator === "||" ? skip : false;
    segment = [];
  };
  for (const word of documentCallWords(call, true)) {
    if (word.operator && [";", "&", "&&", "|", "|&", "||"].includes(word.text)) {
      flush(word.text);
      if (word.text === "|" || word.text === "|&") {
        if (!pipeStart) pipeStart = cmdStart;
        restore(pipeStart);
      } else if (word.text === "&&" || word.text === "||") {
        if (pipeStart) { restore(pipeStart); pipeStart = undefined; }
        cmdStart = snap();
      } else if (word.text === "&") {
        restore(listStart); pipeStart = undefined; listStart = snap(); cmdStart = snap();
      } else {
        if (pipeStart) { restore(pipeStart); pipeStart = undefined; }
        listStart = snap(); cmdStart = snap();
      }
    }
    else if (word.operator && word.text === "(") { flush(); dirs.push(currentDir); pushedStack.push(pushed.slice()); noexecStack.push(noexec); tildeStack.push({ ...tilde }); homeStack.push({ ...home }); cdpathStack.push({ ...cdpath }); snapStack.push({ listStart, cmdStart, pipeStart }); listStart = snap(); cmdStart = snap(); pipeStart = undefined; }
    else if (word.operator && word.text === ")") { flush(); if (dirs.length) currentDir = dirs.pop(); if (pushedStack.length) pushed = pushedStack.pop()!; if (noexecStack.length) noexec = noexecStack.pop()!; if (tildeStack.length) tilde = tildeStack.pop()!; if (homeStack.length) home = homeStack.pop()!; if (cdpathStack.length) cdpath = cdpathStack.pop()!; const snaps = snapStack.pop(); if (snaps) { listStart = snaps.listStart; cmdStart = snaps.cmdStart; pipeStart = snaps.pipeStart; } }
    else segment.push(word);
  }
  flush();
  return [...new Set(targets)];
}

function documentShellWrites(words: string[], at: number, dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const shell = path.basename(words[at] ?? "").replace(/^-/, "");
  let noexec = false;
  for (let i = at + 1; i < words.length; i++) {
    const word = words[i]!;
    if (word === "--") return [];
    if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
    if (shell === "fish" && word === "--no-execute") { noexec = true; continue; }
    if (shell === "fish" && (word === "--command" || word.startsWith("--command="))) {
      const call = word === "--command" ? words[i + 1] ?? "" : word.slice("--command=".length);
      return noexec ? [] : documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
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
        return noexec ? [] : documentCallWrites(words[i + 1] ?? "", dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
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

function documentJsRunnerWrites(words: string[], at: number, dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[at] ?? "");
  let scan = at + 1, call: string | undefined;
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
      if (dirLongs.includes(name) || (head === "pnpm" && name === "-C")) {
        dir = documentChdir(dir, attached ?? words[scan + 1], home, tilde);
        if (attached === undefined) scan++;
        continue;
      }
      if (head === "pnpm" && /^-C./.test(word)) { dir = documentChdir(dir, word.slice(2), home, tilde); continue; }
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
  if (call !== undefined) return documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
  if (words[scan] === undefined) return [];
  const named = words[scan]!;
  const stripped = named.startsWith("@") ? named.replace(/^(@[^/]+\/[^@/]+)@.*$/, "$1") : named.replace(/@.*$/, "");
  return documentWrites([stripped, ...words.slice(scan + 1)], dir, home, cdpath, tilde);
}

function documentFindWrites(words: string[], at: number, dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const targets: string[] = [];
  const values = new Set(["-name", "-iname", "-path", "-ipath", "-regex", "-iregex", "-lname", "-ilname", "-printf", "-fprintf", "-fprint", "-fprint0", "-fls", "-newer", "-user", "-group", "-uid", "-gid", "-perm", "-size", "-maxdepth", "-mindepth", "-D", "-files0-from", "-context"]);
  for (let scan = at + 1; scan < words.length; scan++) {
    const word = words[scan]!;
    if (word === "-help" || word === "--help" || word === "--version") return [];
    if (values.has(word)) { scan += word === "-fprintf" ? 2 : 1; continue; }
    if (!/^-(?:exec|execdir|ok|okdir)$/.test(word)) continue;
    const inner: string[] = [];
    let end = scan + 1;
    for (; end < words.length; end++) {
      if (words[end] === ";" || words[end] === "\\;" || (words[end] === "+" && inner.at(-1) === "{}")) break;
      inner.push(words[end]!);
    }
    if (end >= words.length) break;
    targets.push(...documentWrites(inner, word === "-execdir" || word === "-okdir" ? undefined : dir, home, cdpath, tilde));
    scan = end;
  }
  return [...new Set(targets)];
}

function documentDjvusedWrites(operands: string[], flags: Set<string>, options: Map<string, string[]>, finish: (targets: (string | undefined)[]) => string[]): string[] {
  if (flags.has("n")) return [];
  const targets: (string | undefined)[] = [];
  for (const script of options.get("e") ?? []) {
    for (const part of script.split(/[;\n]/)) {
      const commandText = part.split("#")[0]!.trim();
      const save = /^(save-bundled|save-indirect|save-page-with|save-page|save)(?:\s+(.+))?$/.exec(commandText);
      if (!save) continue;
      if (save[1] === "save") targets.push(operands[0]);
      else {
        const named = save[2]?.trim();
        const quoted = named ? /^(["'])(.+)\1$/.exec(named) : null;
        targets.push(quoted ? quoted[2] : named?.split(/\s+/)[0]);
      }
    }
  }
  if (flags.has("s") || options.has("f")) targets.push(operands[0]);
  return finish(targets);
}

function documentLatexmkWrites(operands: string[], flags: Set<string>, dirs: string[], option: (...names: string[]) => string | undefined, queried: boolean, usable: (target: string | undefined) => target is string, finish: (targets: (string | undefined)[]) => string[]): string[] {
  if (queried) return [];
  const job = option("jobname");
  const nameOf = (file: string) => job ?? path.basename(file).replace(/\.[^/.]+$/, "");
  const cd = flags.has("cd") && !flags.has("cd-");
  const rooted = (file: string, dir: string | undefined) => {
    const beside = path.dirname(file);
    return cd && dir !== undefined && !path.isAbsolute(dir) && !dir.startsWith("~") && beside !== "." ? path.join(beside, dir) : dir;
  };
  const defaults = (file: string) => {
    const beside = path.dirname(file);
    return cd ? [beside] : beside === "." ? ["."] : [".", beside];
  };
  const at = (places: string[], name: string, ext: string) =>
    job?.includes("/") ? [`${name}.${ext}`] : places.map((place) => place === "." ? `${name}.${ext}` : path.join(place, `${name}.${ext}`));
  if (flags.has("c") || flags.has("C") || flags.has("CA")) {
    const full = flags.has("C") || flags.has("CA");
    const auxExts = ["aux", "bcf", "fls", "idx", "ind", "lof", "lot", "out", "toc", "blg", "ilg", "log", "xdv", "fdb_latexmk"];
    const targets: string[] = [];
    for (const file of operands.filter((operand) => usable(operand) && !/[*?[\]{}]/.test(operand))) {
      const name = nameOf(file);
      const out = rooted(file, dirs.at(-1));
      const aux = rooted(file, option("auxdir", "aux-directory")) ?? out;
      targets.push(...(aux !== undefined ? [aux] : defaults(file)).flatMap((place) => auxExts.flatMap((ext) => at([place], name, ext))));
      if (full) targets.push(...(out !== undefined ? [out] : defaults(file)).flatMap((place) => ["dvi", "ps", "pdf"].flatMap((ext) => at([place], name, ext))));
    }
    return finish(targets);
  }
  const file = operands[0];
  if (!usable(file)) return [];
  const name = nameOf(file);
  const ext = ["pdf", "pdfxe", "pdflua", "pdfdvi", "pdfps"].some((flag) => flags.has(flag)) ? ".pdf" : flags.has("ps") ? ".ps" : ".dvi";
  const out = rooted(file, dirs.at(-1)) ?? (cd ? path.dirname(file) : undefined);
  return finish([job?.includes("/") || out === undefined || out === "." ? `${name}${ext}` : path.join(out, `${name}${ext}`)]);
}

function documentTargetWrites(verb: string, args: string[], dir: string | undefined, home: HomeState = defaultHome(), tilde: TildeState = defaultTilde()): string[] {
  const spec = DOCUMENT[verb];
  if (!spec || spec.mode === "never") return [];
  const usable = (target: string | undefined): target is string =>
    target !== undefined && target !== "" && target !== "-" && (!/^~[^/]/.test(target) || /^~[-+](?:$|\/)/.test(target)) && target !== "/dev/null" && target !== "/dev/stdout" && target !== "/dev/stderr" && target !== "/dev/tty" && !/^\/(?:dev|proc\/self)\/fd\/\d+$/.test(target) && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);
  const finish = (targets: (string | undefined)[]) =>
    [...new Set(targets.filter(usable).flatMap((target) => {
      const expanded = expandTilde(target, home, tilde, dir ?? "");
      if (expanded === undefined || expanded.path === "") return [];
      return path.isAbsolute(expanded.path) ? [expanded.path] : dir === undefined && !expanded.shell ? [] : [path.resolve(dir ?? "", expanded.path)];
    }))];
  const scan = scanDocument(args, spec);
  const { operands, written, dirs, flags, options } = scan;
  const option = (...names: string[]) => names.flatMap((name) => options.get(name) ?? []).at(-1);
  const poppler = ["pdfunite", "pdfseparate", "pdftoppm", "pdftocairo", "pdfimages", "pdftotext", "pdftohtml", "pdfdetach", "pdfattach", "pdftops"];
  const queried = (spec.query ?? []).some((name) => flags.has(name)
    && !(verb === "jekyll" && name === "v" && ["build", "serve", "new"].includes(operands[0] ?? ""))
    && !(options.has(name) && verb !== "info")
    && !(name === "v" && poppler.includes(verb) && !args.includes("-v")));
  const toStdout = (spec.stdout ?? []).some((name) => flags.has(name));
  if (queried && spec.mode !== "latexmk") return [];
  const derivedName = (file: string, ext: string) => {
    const base = path.basename(file);
    const stem = base.replace(/\.[^/.]+$/, "");
    return `${stem}${spec.suffix ?? ""}${ext}`;
  };
  const derived = (file: string, ext: string) => {
    const name = derivedName(file, ext);
    if (dirs.length) return path.join(dirs.at(-1)!, name);
    if (spec.cwdDerived) return name;
    const parent = path.dirname(file);
    return parent === "." ? name : path.join(parent, name);
  };
  const inOutputDir = (targets: string[]) =>
    dirs.length ? targets.map((target) => usable(target) && !path.isAbsolute(target) && !target.startsWith("~") ? path.join(dirs.at(-1)!, target) : target) : targets;
  const formatExt = () => {
    const format = spec.formatOption ? option(spec.formatOption, spec.formatOption === "backend" ? "b" : spec.formatOption === "f" ? "format" : spec.formatOption) : undefined;
    return (format && spec.formatExt?.[format]) || spec.ext || "";
  };
  switch (spec.mode) {
    case "option":
      return finish([...written, ...dirs, ...((spec.modifyFlags ?? []).some((name) => flags.has(name)) ? operands : [])]);
    case "pair":
      return finish([operands[1], ...written]);
    case "last":
      return operands.length >= (spec.lastMin ?? 2) ? finish([operands.at(-1)]) : [];
    case "derived": {
      if (toStdout) return [];
      if (written.length) {
        if (verb === "asy") {
          const format = option("f", "outformat");
          const ext = format ? `.${format}` : ["pdflatex", "xelatex", "lualatex"].includes(option("tex") ?? "") ? ".pdf" : ".eps";
          return finish(written.map((target) => usable(target) && !target.toLowerCase().endsWith(ext) && !/\.[^/.]+$/.test(path.basename(target)) ? `${target}${ext}` : target));
        }
        return finish(verb === "biber" ? inOutputDir(written) : written);
      }
      const files = operands.filter(usable);
      if (!files.length) return [];
      if (spec.pairOptional && operands[1] !== undefined && !usable(operands[1])) return [];
      if (spec.pairOptional && files.length >= 2) return finish([files[1]]);
      if (spec.requireFlags && !spec.requireFlags.some((name) => flags.has(name))) return [];
      if (verb === "sile" || verb === "satysfi") {
        const backend = verb === "sile" ? option("b", "backend") : undefined;
        if (backend === "debug" || backend === "dummy") return [];
        return finish([derived(files[0]!, backend === "text" ? ".txt" : ".pdf")]);
      }
      if (verb === "asy") {
        const format = option("f", "outformat");
        const ext = format && /^[a-z0-9]+$/i.test(format) ? `.${format.toLowerCase()}` : ["pdflatex", "xelatex", "lualatex"].includes(option("tex") ?? "") ? ".pdf" : ".eps";
        return finish(files.map((file) => derived(file, ext)));
      }
      const ext = verb === "marp" && flags.has("pdf") ? ".pdf" : verb === "marp" && flags.has("pptx") ? ".pptx" : formatExt();
      return finish(files.map((file) => derived(file, ext)));
    }
    case "inkscape": {
      if (written.length) return finish(written);
      const types = (option("export-type") ?? "").split(",").map((type) => type.trim().toLowerCase()).filter((type) => /^[a-z0-9]+$/.test(type));
      if (!types.length) return [];
      const ids = (option("i", "export-id") ?? "").split(";").map((id) => id.trim()).filter(Boolean);
      const targets: string[] = [];
      for (const file of operands.filter(usable)) {
        const parent = path.dirname(file);
        const base = path.basename(file);
        const stem = base.replace(/\.[^/.]+$/, "");
        const inputExt = (/\.([^/.]+)$/.exec(base)?.[1] ?? "").toLowerCase();
        for (const type of types) {
          if (ids.length) for (const id of ids) targets.push(parent === "." ? `${stem}_${id}.${type}` : path.join(parent, `${stem}_${id}.${type}`));
          else {
            const name = type === inputExt && !flags.has("export-overwrite") ? `${stem}_out.${type}` : `${stem}.${type}`;
            targets.push(parent === "." ? name : path.join(parent, name));
          }
        }
      }
      return finish(targets);
    }
    case "convert": {
      const format = option("convert-to");
      if (!format || !operands.length) return [];
      const ext = `.${format.split(":")[0]!}`;
      return finish(operands.filter(usable).map((file) => derived(file, ext)));
    }
    case "typst": {
      const sub = operands[0];
      if (sub !== "compile" && sub !== "watch") return [];
      if (operands[2] !== undefined) return finish([operands[2]]);
      if (!usable(operands[1])) return [];
      const format = option("f", "format");
      return finish([derived(operands[1]!, format ? `.${format}` : ".pdf")]);
    }
    case "sphinx":
      if (option("M") === "help") return [];
      return finish([operands[1], ...written]);
    case "quickstart":
      return finish([operands[0] ?? "."]);
    case "mkdocs": {
      const sub = operands[0];
      if (sub === "build") return finish([dirs.at(-1) ?? "site"]);
      if (sub === "new") return finish([operands[1]]);
      return [];
    }
    case "hugo": {
      const sub = operands[0];
      if (sub === "new") return finish([operands[1] === "site" || operands[1] === "theme" || operands[1] === "content" ? operands[2] : operands[1]]);
      if (sub !== undefined && sub !== "build") return [];
      return finish([dirs.at(-1) ?? "public"]);
    }
    case "jekyll": {
      const sub = operands[0];
      if (sub === "build" || sub === "serve") return finish([dirs.at(-1) ?? "_site"]);
      if (sub === "new") return finish([operands[1]]);
      return [];
    }
    case "mdbook": {
      const sub = operands[0];
      if (sub === "build" || sub === "watch" || sub === "serve") {
        if (dirs.length) return finish(dirs);
        return finish([operands[1] ? path.join(operands[1], "book") : "book"]);
      }
      if (sub === "init") return finish([operands[1] ?? "."]);
      return [];
    }
    case "mutool": {
      const sub = operands[0];
      if (["draw", "convert", "merge", "create"].includes(sub ?? "")) return finish(written);
      if (["clean", "poster", "bake"].includes(sub ?? "")) return finish([operands[2]]);
      if (sub === "barcode") return written.length ? finish(written) : option("c") !== undefined ? finish(["out.png"]) : [];
      return [];
    }
    case "pdftk": {
      const atOutput = operands.indexOf("output");
      return atOutput === -1 ? [] : finish([operands[atOutput + 1]]);
    }
    case "tesseract": {
      const base = operands[1];
      if (!usable(base) || base === "stdout") return [];
      const config = operands[2];
      const ext = config && ["pdf", "hocr", "tsv", "alto", "txt", "makebox"].includes(config) ? `.${config}` : ".txt";
      return finish([`${base}${ext}`]);
    }
    case "graphviz": {
      if (written.length) return finish(written);
      if (flags.has("O") && usable(operands[0])) {
        const format = option("T") ?? "dot";
        return finish([`${operands[0]}.${format}`]);
      }
      return [];
    }
    case "plantuml": {
      if (toStdout || !operands.length) return [];
      const format = option("t") ?? "png";
      const ext = format === "jpg" ? ".jpg" : `.${format}`;
      return finish(operands.filter(usable).map((file) => derived(file, ext)));
    }
    case "d2": {
      if (operands.length >= 2) return finish([operands[1]]);
      if (!usable(operands[0])) return [];
      return finish([derived(operands[0]!, ".svg")]);
    }
    case "quarto": {
      if (operands[0] !== "render") return [];
      if (written.length) return finish(inOutputDir(written));
      const file = operands[1];
      if (!usable(file)) return [];
      const format = option("to", "t");
      const ext = format ? `.${format.split(":")[0]!}` : ".html";
      return finish([derived(file, ext)]);
    }
    case "nbconvert": {
      const rest = verb === "jupyter" ? (operands[0] === "nbconvert" ? operands.slice(1) : undefined) : operands;
      if (!rest || toStdout || flags.has("inplace")) return finish(rest && flags.has("inplace") ? rest : []);
      if (written.length) return finish(inOutputDir(written));
      const files = rest.filter(usable);
      if (!files.length) return [];
      const format = option("to") ?? "html";
      const ext = format === "pdf" ? ".pdf" : format === "latex" ? ".tex" : format === "markdown" ? ".md" : format === "script" ? ".py" : format === "slides" ? ".slides.html" : format === "rst" ? ".rst" : format === "asciidoc" ? ".asciidoc" : ".html";
      return finish(files.map((file) => derived(file, ext)));
    }
    case "unoconv": {
      if (toStdout) return [];
      if (written.length) return finish(written);
      const format = option("f", "format");
      if (!format || !operands.length) return [];
      return finish(operands.filter(usable).map((file) => derived(file, `.${format}`)));
    }
    case "textutil": {
      if (toStdout) return [];
      if (written.length) return finish(written);
      const format = option("convert");
      if (!format || !operands.length) return [];
      return finish(operands.filter(usable).map((file) => derived(file, `.${format}`)));
    }
    case "latex": {
      const file = operands[0];
      if (!file) return [];
      const job = option("jobname");
      const name = job ?? (file.startsWith("\\") ? "texput" : path.basename(file).replace(/\.[^/.]+$/, ""));
      const ext = option("output-format") === "dvi" ? ".dvi" : spec.ext ?? ".pdf";
      return finish([dirs.length ? path.join(dirs.at(-1)!, `${name}${ext}`) : `${name}${ext}`]);
    }
    case "latexmk":
      return documentLatexmkWrites(operands, flags, dirs, option, queried, usable, finish);
    case "ebookmeta": {
      const edits = [...flags].some((name) => !["get-cover", "to-opf", "help", "version", "h", "l", "list"].includes(name));
      return finish([...written, ...(edits ? [operands[0]] : [])]);
    }
    case "qpdf": {
      if (flags.has("replace-input") || flags.has("empty")) return finish([operands[0]]);
      return finish([operands[1]]);
    }
    case "pdfdetach":
      if (!flags.has("save") && !flags.has("savefile") && !flags.has("saveall")) return [];
      return written.length ? finish(written) : finish(["."]);
    case "djvused":
      return documentDjvusedWrites(operands, flags, options, finish);
    case "builder": {
      if (spec.buildSubs && (operands[0] === "init" || operands[0] === "new")) return finish([operands[1]]);
      if (spec.buildSubs && !spec.buildSubs.includes(operands[0] ?? "")) return [];
      return finish([dirs.at(-1) ?? spec.defaultDir]);
    }
    default:
      return [];
  }
}

const DOCUMENT_SESSION: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string; skip: Set<string>; skipLetters: string; require?: string }> = {
  doas: { values: new Set<string>(), letters: "aCu", query: new Set<string>(), queryLetters: "L", skip: new Set<string>(), skipLetters: "" },
  pkexec: { values: new Set(["--user"]), letters: "", query: new Set<string>(), queryLetters: "", skip: new Set<string>(), skipLetters: "", require: "--keep-cwd" },
  setpriv: { values: new Set(["--reuid", "--regid", "--groups", "--securebits", "--inh-caps", "--ambient-caps", "--bounding-set", "--selinux-label", "--apparmor-profile"]), letters: "", query: new Set(["--dump"]), queryLetters: "V", skip: new Set<string>(), skipLetters: "" },
  unshare: { values: new Set(["--propagation", "--setuid", "--setgid", "--map-user", "--map-group", "--map-users", "--map-groups"]), letters: "SG", query: new Set<string>(), queryLetters: "V", skip: new Set(["--root"]), skipLetters: "R" },
  "systemd-run": { values: new Set(["--property", "--setenv", "--uid", "--gid", "--slice", "--unit", "--description", "--nice", "--working-directory", "--machine", "--host"]), letters: "pE", query: new Set<string>(), queryLetters: "", skip: new Set(["--machine", "--host"]), skipLetters: "MH", require: "--scope" },
  "dbus-run-session": { values: new Set(["--config-file", "--dbus-daemon"]), letters: "", query: new Set<string>(), queryLetters: "", skip: new Set<string>(), skipLetters: "" },
};

function documentSessionWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "su" || head === "sg" || head === "runuser") {
    let login = false, call: string | undefined, user = false, viaUser = false, bare: string | undefined;
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") {
        if (head === "runuser" && !login && at + 1 < args.length) return documentWrites(args.slice(at + 1), dir, home, cdpath, tilde);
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
          if (letter === "h" || (letter === "V" && head !== "sg")) return [];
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
      if (head === "runuser" && viaUser) return login ? [] : documentWrites(args.slice(at), dir, home, cdpath, tilde);
      if (!user) { user = true; continue; }
      if (head === "sg" && bare === undefined) bare = word;
    }
    if (login) return [];
    if (call !== undefined) return documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
    return bare !== undefined ? documentCallWrites(bare, dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
  }
  const spec = DOCUMENT_SESSION[head]!;
  let required = spec.require === undefined;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return required && args[at] ? documentWrites(args.slice(at), dir, home, cdpath, tilde) : []; }
    if (!word.startsWith("-") || word === "-") return required ? documentWrites(args.slice(at), dir, home, cdpath, tilde) : [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) return [];
      if (name === spec.require) required = true;
      if (head === "unshare" && name === "--wd") { dir = documentChdir(dir, eq === -1 ? args[at + 1] : word.slice(eq + 1), home, tilde); if (eq === -1) at++; continue; }
      if (head === "systemd-run" && name === "--working-directory") {
        const value = eq === -1 ? args[at + 1] : word.slice(eq + 1);
        if (!value) return [];
        dir = documentChdir(dir, value, home, tilde);
        if (eq === -1) at++;
        continue;
      }
      if (head === "systemd-run" && name === "--property") {
        const value = eq === -1 ? args[at + 1] : word.slice(eq + 1);
        const working = /^WorkingDirectory=(.*)$/.exec(value ?? "")?.[1];
        if (working !== undefined) {
          if (!working) return [];
          dir = documentChdir(dir, working, home, tilde);
        }
        if (eq === -1) at++;
        continue;
      }
      if (spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h" || spec.queryLetters.includes(letter)) return [];
      if (spec.skipLetters.includes(letter)) return [];
      if (head === "unshare" && letter === "w") {
        dir = documentChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1], home, tilde);
        consumed = j === word.length - 1;
        break;
      }
      if (head === "systemd-run" && letter === "p") {
        const value = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1];
        const working = /^WorkingDirectory=(.*)$/.exec(value ?? "")?.[1];
        if (working !== undefined) {
          if (!working) return [];
          dir = documentChdir(dir, working, home, tilde);
        }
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
  return [];
}

interface DocumentDelegatingSpec {
  values: Set<string>;
  letters: string;
  query: Set<string>;
  queryLetters: string;
  skip: Set<string>;
  skipLetters: string;
  chdir: Set<string>;
  chdirLetters: string;
  dash: Set<string>;
  dashSkip: Set<string>;
  dashChdir: Set<string>;
  words: number;
  callLetters: string;
  callLong: Set<string>;
}

const documentDelegating = (values: string[], letters: string, extra: Partial<DocumentDelegatingSpec> = {}): DocumentDelegatingSpec => ({
  values: new Set(values), letters, query: new Set<string>(), queryLetters: "hV",
  skip: new Set<string>(), skipLetters: "", chdir: new Set<string>(), chdirLetters: "", dash: new Set<string>(), dashSkip: new Set<string>(), dashChdir: new Set<string>(), words: 0, callLetters: "", callLong: new Set<string>(), ...extra,
});

const DOCUMENT_DELEGATING: Record<string, DocumentDelegatingSpec> = {
  busybox: documentDelegating([], "", { query: new Set(["--list", "--list-full", "--install"]), queryLetters: "h" }),
  toybox: documentDelegating([], "", { queryLetters: "h" }),
  fakeroot: documentDelegating(["--lib", "--libpath", "--load", "--save", "--faked"], "lifs", { queryLetters: "hv" }),
  eatmydata: documentDelegating([], "", { queryLetters: "h" }),
  catchsegv: documentDelegating([], "", { queryLetters: "h" }),
  chronic: documentDelegating([], "", { queryLetters: "h" }),
  ifne: documentDelegating([], "", { queryLetters: "h" }),
  unbuffer: documentDelegating([], "", { queryLetters: "h" }),
  proxychains: documentDelegating(["--config-file"], "f", { queryLetters: "h" }),
  proxychains4: documentDelegating(["--config-file"], "f", { queryLetters: "h" }),
  torsocks: documentDelegating(["--user", "--pass", "--config"], "upc", { query: new Set(["--shell"]), queryLetters: "hvs" }),
  tsocks: documentDelegating([], "", { queryLetters: "h" }),
  entr: documentDelegating([], "", { queryLetters: "h", callLetters: "s" }),
  watchexec: documentDelegating(["--exts", "--filter", "--watch", "--ignore", "--debounce", "--delay", "--signal", "--shell", "--env", "--project-origin", "--filter-file", "--ignore-file", "--fs-events", "--poll", "--emit-events-to", "--stop-signal", "--stop-timeout", "--on-busy-update"], "efwidso", { query: new Set(["--only-emit-events"]), queryLetters: "hV", chdir: new Set(["--workdir"]) }),
  "aa-exec": documentDelegating(["--profile"], "p", { queryLetters: "hV" }),
  cgexec: documentDelegating([], "g", { queryLetters: "h" }),
  runcon: documentDelegating(["--type", "--user", "--role", "--range"], "turl", { queryLetters: "" }),
  setarch: documentDelegating([], "", { words: 1 }),
  linux32: documentDelegating([], ""),
  linux64: documentDelegating([], ""),
  script: documentDelegating(["--output-file", "--input-file", "--log-io", "--log-timing", "--log-out", "--log-in", "--flush-time"], "OIBT", { callLetters: "c", callLong: new Set(["--command"]) }),
  mpirun: documentDelegating(["--np", "--n", "--host", "--hostfile", "--machinefile", "--map-by", "--rank-by", "--bind-to", "--prefix", "--report-bindings", "--display-map", "--tune", "--hetero-nodes"], "", {
    queryLetters: "", dash: new Set(["-np", "-n", "-host", "-hostfile", "-machinefile", "-x", "-prefix", "-map-by", "-rank-by", "-bind-to"]),
    dashChdir: new Set(["-wdir", "-wd"]), chdir: new Set(["--wdir", "--wd"]),
  }),
  srun: documentDelegating(["--ntasks", "--cpus-per-task", "--nodes", "--partition", "--time", "--account", "--job-name", "--output", "--error", "--mem", "--gres", "--qos", "--constraint", "--reservation", "--nodelist", "--exclude", "--cpu-bind", "--mem-bind", "--distribution", "--hint", "--threads-per-core", "--sockets-per-node", "--cores-per-socket", "--ntasks-per-node", "--ntasks-per-socket", "--ntasks-per-core", "--mincpus", "--tmp", "--signal", "--kill-command"], "ncNptAJoewxdm", { chdir: new Set(["--chdir"]), chdirLetters: "D" }),
};
DOCUMENT_DELEGATING.mpiexec = DOCUMENT_DELEGATING.mpirun!;

function documentDelegatingWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = DOCUMENT_DELEGATING[head]!;
  const args = words.slice(1);
  let at = 0, call: string | undefined;
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (head !== "script") break;
      continue;
    }
    if (word === "-h" && spec.queryLetters === "" && spec.dash.size) return [];
    if (word === "-V" && spec.queryLetters === "" && spec.dash.size) return [];
    if (spec.dashSkip.has(word) || [...spec.dashSkip].some((dash) => word.startsWith(`${dash}=`))) return [];
    const dashChdir = [...spec.dashChdir].find((dash) => word === dash || word.startsWith(`${dash}=`));
    if (dashChdir) { dir = documentChdir(dir, word === dashChdir ? args[at + 1] : word.slice(dashChdir.length + 1), home, tilde); if (word === dashChdir) at++; continue; }
    if (spec.dash.has(word)) { at++; continue; }
    if ([...spec.dash].some((dash) => word.startsWith(dash) && /^(?:=|\d)/.test(word.slice(dash.length)))) continue;
    if (word === "-mca" || word === "--mca") { at += 2; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) return [];
      if (spec.chdir.has(name)) { dir = documentChdir(dir, eq === -1 ? args[at + 1] : word.slice(eq + 1), home, tilde); if (eq === -1) at++; continue; }
      if (spec.callLong.has(name)) { call = eq === -1 ? args[++at] : word.slice(eq + 1); continue; }
      if (spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (spec.queryLetters.includes(letter)) return [];
      if (spec.skipLetters.includes(letter)) return [];
      if (spec.chdirLetters.includes(letter)) {
        dir = documentChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1], home, tilde);
        consumed = j === word.length - 1;
        break;
      }
      if (spec.callLetters.includes(letter)) {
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
  if (head === "script") return call === undefined ? [] : documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
  if (call !== undefined) return documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
  if (spec.words && !args[at]) return [];
  let rest = args.slice(at + spec.words);
  if (head === "runcon" && rest.length > 1 && rest[0]!.includes(":")) rest = rest.slice(1);
  if (head === "watchexec" && rest.length === 1 && rest[0]!.includes(" ")) return documentCallWrites(rest[0]!, dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
  return rest.length ? documentWrites(rest, dir, home, cdpath, tilde) : [];
}

interface DocumentRunnerSpec {
  sub: string;
  values: Set<string>;
  letters: string;
  call?: boolean;
  chdir?: Set<string>;
  chdirLetters?: string;
  globalValues?: Set<string>;
  globalLetters?: string;
  globalChdir?: Set<string>;
  globalChdirLetters?: string;
  abbrev?: boolean;
}

const DOCUMENT_RUNNERS: Record<string, DocumentRunnerSpec> = {
  ...Object.fromEntries(["conda", "mamba", "micromamba"].map((name) => [name, { sub: "run", values: new Set(["--name", "--prefix"]), letters: "np", chdir: new Set(["--cwd"]), globalValues: new Set(["--root-prefix", "--rc-file"]), globalLetters: "r", abbrev: name === "conda" }])),
  uv: { sub: "run", values: new Set(["--from", "--with", "--with-editable", "--with-requirements", "--python", "--project", "--package", "--extra", "--group", "--index", "--default-index", "--index-url", "--extra-index-url", "--find-links", "--constraints", "--overrides", "--exclude-newer", "--env-file", "--config-file", "--cache-dir", "--color", "--link-mode", "--refresh-package", "--upgrade-package", "--reinstall-package", "--python-platform", "--python-version", "--resolution", "--prerelease", "--keyring-provider", "--index-strategy", "--fork-strategy", "--directory"]), letters: "p", chdir: new Set(["--directory"]), globalValues: new Set(["--project", "--cache-dir", "--color", "--config-file", "--allow-insecure-host"]), globalChdir: new Set(["--directory"]) },
  pixi: { sub: "run", values: new Set(["--environment", "--manifest-path"]), letters: "e", globalValues: new Set(["--manifest-path", "--color"]) },
  poetry: { sub: "run", values: new Set<string>(), letters: "", globalChdir: new Set(["--directory"]), globalChdirLetters: "C" },
  pipenv: { sub: "run", values: new Set<string>(), letters: "" },
  pdm: { sub: "run", values: new Set(["--venv", "--group", "--project"]), letters: "Gp", globalValues: new Set(["--project"]), globalLetters: "p" },
  hatch: { sub: "run", values: new Set(["--env"]), letters: "e", globalValues: new Set(["--env"]), globalLetters: "e" },
  rye: { sub: "run", values: new Set<string>(), letters: "" },
  volta: { sub: "run", values: new Set(["--node", "--npm", "--yarn", "--pnpm"]), letters: "" },
  dotenvx: { sub: "run", values: new Set(["--env-file", "--env"]), letters: "fe" },
  doppler: { sub: "run", values: new Set(["--project", "--config", "--token", "--api-host", "--fallback", "--fallback-only", "--name-transformer", "--mount", "--no-file"]), letters: "pc", call: true, globalValues: new Set(["--project", "--config", "--token", "--api-host"]), globalLetters: "pc" },
  infisical: { sub: "run", values: new Set(["--env", "--projectId", "--project-id", "--token", "--path", "--domain", "--tags", "--secret-overriding"]), letters: "e", call: true, globalValues: new Set(["--env", "--projectId", "--project-id", "--token", "--path", "--domain", "--tags"]), globalLetters: "e" },
  op: { sub: "run", values: new Set(["--env-file", "--account"]), letters: "", globalValues: new Set(["--account", "--cache-dir", "--config"]) },
  bundle: { sub: "exec", values: new Set<string>(), letters: "" },
  pnpm: { sub: "exec", values: new Set<string>(), letters: "" },
  yarn: { sub: "exec", values: new Set<string>(), letters: "" },
  fnm: { sub: "exec", values: new Set(["--using"]), letters: "" },
  asdf: { sub: "exec", values: new Set<string>(), letters: "" },
  ...Object.fromEntries(["pyenv", "rbenv", "nodenv", "jenv", "goenv", "plenv", "phpenv", "sbtenv", "scalaenv", "erlenv", "exenv", "luaenv"].map((name) => [name, { sub: "exec", values: new Set<string>(), letters: "" }])),
  ...Object.fromEntries(["foreman", "honcho"].map((name) => [name, { sub: "run", values: new Set(["--env", "--port", "--formation", "--concurrency", "--timeout"]), letters: "ep", chdir: new Set(["--root"]), chdirLetters: "d", globalValues: new Set(["--env"]), globalLetters: "e", globalChdir: new Set(["--root"]), globalChdirLetters: "d", abbrev: true }])),
  pipx: { sub: "run", values: new Set(["--spec", "--python"]), letters: "", abbrev: true },
  dotenv: { sub: "", values: new Set(["--path", "--encoding"]), letters: "ecv" },
};

function documentRunnerWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const runner = DOCUMENT_RUNNERS[head]!;
  const known = [...new Set([...runner.values, ...(runner.chdir ?? []), ...(runner.globalValues ?? []), ...(runner.globalChdir ?? []), "--help", "--version"])].map((name) => name.slice(2));
  const resolve = (name: string): string | undefined => {
    if (!runner.abbrev || known.includes(name)) return name;
    const hits = known.filter((long) => long.startsWith(name));
    return hits.length === 1 ? hits[0] : hits.length > 1 ? undefined : name;
  };
  let at = 1;
  if (runner.sub) {
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (!word.startsWith("-") || word === "-") break;
      if (word === "--") return [];
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const name = resolve(eq === -1 ? word.slice(2) : word.slice(2, eq));
        if (runner.abbrev && name === undefined) return [];
        if (name === "help" || name === "version") return [];
        if (runner.call && name === "command") return documentCallWrites(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1), dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
        if (name !== undefined && runner.globalChdir?.has(`--${name}`)) { dir = documentChdir(dir, eq === -1 ? words[at + 1] : word.slice(eq + 1), home, tilde); if (eq === -1) at++; continue; }
        if (name !== undefined && runner.globalValues?.has(`--${name}`)) {
          if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
          if (eq === -1) at++;
        }
        continue;
      }
      let consumed = false;
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if (letter === "h") return [];
        if (runner.globalChdirLetters?.includes(letter)) {
          dir = documentChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1], home, tilde);
          consumed = j === word.length - 1;
          break;
        }
        if (runner.globalLetters?.includes(letter)) {
          if (!(j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1])) return [];
          consumed = j === word.length - 1;
          break;
        }
      }
      if (consumed) at++;
    }
    if (head === "uv" && words[at] === "tool") at++;
    if (words[at] !== runner.sub) return [];
    at++;
  }
  let call: string | undefined;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = resolve(eq === -1 ? word.slice(2) : word.slice(2, eq));
      if (runner.abbrev && name === undefined) return [];
      if (name === "help" || name === "version") return [];
      if (name !== undefined && runner.chdir?.has(`--${name}`)) { dir = documentChdir(dir, eq === -1 ? words[at + 1] : word.slice(eq + 1), home, tilde); if (eq === -1) at++; continue; }
      if (runner.call && name === "command") { call = eq === -1 ? words[++at] : word.slice(eq + 1); continue; }
      if (name !== undefined && runner.values.has(`--${name}`)) {
        if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
        if (eq === -1) at++;
      }
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h") return [];
      if (runner.chdirLetters?.includes(letter)) {
        dir = documentChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1], home, tilde);
        consumed = j === word.length - 1;
        break;
      }
      if (runner.letters.includes(letter)) {
        if (!(j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1])) return [];
        consumed = j === word.length - 1;
        break;
      }
    }
    if (consumed) at++;
  }
  if (call !== undefined) return documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde));
  return words[at] ? documentWrites(words.slice(at), dir, home, cdpath, tilde) : [];
}

const DOCUMENT_LAUNCHERS: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  taskset: { values: new Set(["--cpu-list"]), letters: "c", query: new Set(["--pid"]), queryLetters: "p" },
  chrt: { values: new Set(["--sched-runtime", "--sched-period", "--sched-deadline"]), letters: "TPD", query: new Set(["--max", "--pid"]), queryLetters: "mp" },
  numactl: { values: new Set(["--interleave", "--preferred", "--cpunodebind", "--physcpubind", "--membind", "--offset", "--shm", "--shmmode", "--file", "--length"]), letters: "ipNCm", query: new Set(["--hardware", "--show", "--statistics"]), queryLetters: "HsV" },
  flock: { values: new Set(["--timeout", "--conflict-exit-code"]), letters: "wE", query: new Set<string>(), queryLetters: "V" },
  watch: { values: new Set(["--interval"]), letters: "n", query: new Set<string>(), queryLetters: "v" },
  prlimit: { values: new Set<string>(), letters: "", query: new Set(["--pid", "--output", "--json"]), queryLetters: "poV" },
};

function documentLauncherWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = DOCUMENT_LAUNCHERS[head]!;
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
  if (head === "watch") return rest.length ? documentCallWrites(rest.join(" "), dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
  if (head === "flock") {
    if (flockCall !== undefined) return rest.length ? documentCallWrites(flockCall, dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
    if (rest[1] === "-c" || rest[1] === "--command") return rest[2] !== undefined ? documentCallWrites(rest[2], dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
    return rest.length > 1 && rest[0] ? documentWrites(rest.slice(1), dir, home, cdpath, tilde) : [];
  }
  if (head === "taskset") {
    if (cpuList) return rest.length ? documentWrites(rest, dir, home, cdpath, tilde) : [];
    return rest.length > 1 && /^(?:0[xX])?[0-9a-fA-F]+$/.test(rest[0]!) ? documentWrites(rest.slice(1), dir, home, cdpath, tilde) : [];
  }
  if (head === "chrt") return rest.length > 1 && /^\d+$/.test(rest[0]!) ? documentWrites(rest.slice(1), dir, home, cdpath, tilde) : [];
  return rest.length ? documentWrites(rest, dir, home, cdpath, tilde) : [];
}

const DOCUMENT_TRACE: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  strace: { values: new Set(["--output", "--trace", "--string-limit", "--attach", "--user", "--env", "--detach-on", "--sort-by", "--output-separately", "--column", "--interruptible"]), letters: "eosaupPEbOSXI", query: new Set(["--attach"]), queryLetters: "p" },
  ltrace: { values: new Set(["--output", "--trace", "--library", "--attach", "--user", "--string-limit", "--config", "--debug", "--maxelts", "--indent", "--exclude", "--where"]), letters: "eosuplxaADFn", query: new Set(["--attach"]), queryLetters: "p" },
  valgrind: { values: new Set(["--tool", "--log-file", "--xml-file", "--suppressions", "--gen-suppressions", "--error-exitcode", "--track-origins", "--leak-check", "--show-leak-kinds", "--vgdb", "--trace-children", "--child-silent-after-fork", "--sim-hints", "--read-var-info", "--num-callers", "--max-stackframe", "--main-stacksize", "--run-libc-freeres", "--demangle", "--error-limit", "--show-error-list", "--log-fd", "--xml-fd", "--input-fd", "--trace-children-skip", "--trace-children-skip-by-arg", "--vex-iropt-level", "--vex-iropt-precise-memory-exns", "--fair-sched", "--kernel-variant", "--merge-recursive-frames"]), letters: "", query: new Set<string>(), queryLetters: "" },
  perf: { values: new Set(["--event", "--output", "--pid", "--tid", "--cpu", "--interval-print", "--timeout", "--repeat", "--field-separator", "--cgroup", "--call-graph", "--freq", "--count", "--mmap-pages", "--user", "--uid", "--filter", "--exclude-perf", "--log-fd", "--control", "--overwrite", "--switch-output", "--switch-max-files", "--affinity", "--clockid", "--running-time", "--initial-delay", "--big-num", "--metric-no-merge", "--metric-no-group", "--detailed", "--transaction", "--per-core", "--per-socket", "--per-die", "--per-cache", "--per-thread", "--no-inherit", "--inherit", "--proc-map-timeout", "--max-size", "--group", "--sample-cpu", "--sample-identifier", "--sample-period", "--sample-rate", "--cpu-list", "--workload", "--buffer-size", "--block-size", "--record-namespaces", "--tail-synthesize", "--namespaces", "--switch-output-size", "--switch-output-signal", "--compression-level", "--zstd", "--vmlinux", "--kcore", "--buildid-all", "--buildid-mmap", "--buildid-dir", "--aux-sample-size", "--data", "--input", "--symfs", "--field", "--group-by", "--max-stack", "--percent-limit", "--branch-history", "--hierarchy", "--mem-mode", "--objdump", "--source", "--disassembler-style", "--prefix", "--prefix-strip", "--cpu-utilization", "--show-cpu-utilization", "--show-total-period", "--show-nr-samples", "--show-ref-call-graph", "--time", "--time-quantum"]), letters: "eoptuCIFcmrxG", query: new Set(["--pid", "--tid"]), queryLetters: "pt" },
};

function documentTraceWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = DOCUMENT_TRACE[head]!;
  let args = words.slice(1);
  if (head === "perf") {
    if (args[0] !== "stat" && args[0] !== "record") return [];
    args = args.slice(1);
  }
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return args[at] ? documentWrites(args.slice(at), dir, home, cdpath, tilde) : []; }
    if (!word.startsWith("-") || word === "-") return documentWrites(args.slice(at), dir, home, cdpath, tilde);
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || name.startsWith("--help-") || spec.query.has(name)) return [];
      if (spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h" || ((head === "strace" || head === "ltrace") && letter === "V")) return [];
      if (spec.queryLetters.includes(letter)) return [];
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

function documentOperandRunnerWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const values = head === "aws-vault" ? new Set(["--duration", "--mfa-token", "--region", "--session-ttl", "--assume-role-ttl", "--source-profile", "--backend", "--prompt"]) : new Set<string>();
  if (words[1] !== "exec") return [];
  let at = 2, operand = false;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (operand) break;
      if (head === "direnv" && word !== "." && word !== "./") return [];
      operand = true;
      continue;
    }
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h") return [];
    const eq = word.indexOf("=");
    if (eq === -1 && values.has(word)) at++;
  }
  return words[at] ? documentWrites(words.slice(at), dir, home, cdpath, tilde) : [];
}

function documentSopsWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  if (words[1] !== "exec-env" && words[1] !== "exec-file") return [];
  let at = 2, operand = false;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (operand) break;
      operand = true;
      continue;
    }
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h") return [];
  }
  const rest = words.slice(at);
  if (!rest.length) return [];
  return rest.length === 1 ? documentCallWrites(rest[0]!, dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : documentWrites(rest, dir, home, cdpath, tilde);
}

function documentMiseWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  let at = 1;
  for (; words[at]?.startsWith("-") && words[at] !== "--"; at++) {
    const word = words[at]!;
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-V") return [];
    if (word === "-C" || word === "--cd") { dir = documentChdir(dir, words[at + 1], home, tilde); at++; continue; }
    if (word.startsWith("--cd=")) { dir = documentChdir(dir, word.slice(5), home, tilde); continue; }
    if (/^-C./.test(word)) { dir = documentChdir(dir, word.slice(2), home, tilde); continue; }
    if (word === "-j" || word === "--jobs" || word === "-E" || word === "--env") { if (!words[at + 1]) return []; at++; }
  }
  if (words[at] !== "exec" && words[at] !== "x") return [];
  let call: string | undefined;
  for (at++; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") return call !== undefined ? documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : words[at + 1] ? documentWrites(words.slice(at + 1), dir, home, cdpath, tilde) : [];
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-V") return [];
    if (word === "-C" || word === "--cd") { dir = documentChdir(dir, words[at + 1], home, tilde); at++; continue; }
    if (word.startsWith("--cd=")) { dir = documentChdir(dir, word.slice(5), home, tilde); continue; }
    if (/^-C./.test(word)) { dir = documentChdir(dir, word.slice(2), home, tilde); continue; }
    if (word === "-c" || word === "--command") { call = words[++at]; continue; }
    if (/^--command=/.test(word)) { call = word.slice(10); continue; }
    if (word === "-j" || word === "--jobs") at++;
    else if (!word.startsWith("-") && /^[^\s/]+@/.test(word)) continue;
    else if (!word.startsWith("-")) return documentWrites(words.slice(at), dir, home, cdpath, tilde);
  }
  return call !== undefined ? documentCallWrites(call, dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
}

function documentSessionLauncherWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "dtach" || head === "abduco") {
    let mode = "", socket = "";
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (!word.startsWith("-") || word === "-") {
        if (!mode) return [];
        if (!socket) { socket = word; continue; }
        return documentWrites(args.slice(at), dir, home, cdpath, tilde);
      }
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if (letter === "h" || letter === "a" || letter === "p" || (head === "abduco" && letter === "l")) return [];
        if (letter === "n" || letter === "c") mode = letter;
        if (letter === "e") { if (j === word.length - 1) at++; break; }
      }
    }
    return [];
  }
  if (head === "screen") {
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (!word.startsWith("-") || word === "-") return documentWrites(args.slice(at), dir, home, cdpath, tilde);
      if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
      let consumed = false;
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if ("vlwrRxX".includes(letter)) return [];
        if ("Scehpst".includes(letter)) { consumed = j === word.length - 1; break; }
      }
      if (consumed) at++;
    }
    return [];
  }
  let at = 0;
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") break;
    if (word === "-V" || word === "-h") return [];
    if (/^-[LSfTc]$/.test(word)) at++;
  }
  if (args[at] !== "new" && args[at] !== "new-session") return [];
  for (at++; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "c") return [];
      if ("snetxyFt".includes(letter)) { consumed = j === word.length - 1; break; }
    }
    if (consumed) at++;
  }
  const rest = args.slice(at);
  if (!rest.length) return [];
  return rest.length === 1 && rest[0]!.includes(" ") ? documentCallWrites(rest[0]!, dir, home, exportedCdpath(cdpath), exportedTilde(tilde)) : documentWrites(rest, dir, home, cdpath, tilde);
}

function documentParallelWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const values = new Set(["--jobs", "--delay", "--timeout", "--retries", "--halt", "--env", "--arg-file", "--colsep", "--header", "--delimiter", "--max-args", "--max-procs", "--lines", "--tagstring", "--results", "--joblog", "--resume-failed", "--sshloginfile", "--transferfile", "--return", "--cleanup", "--basefile", "--trc", "--workdir", "--sshlogin"]);
  let at = 1;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (/^--(?:help|version|dry-run|citation)(?:=|$)/.test(word) || word === "-h") return [];
    if (/^--sshlogin(?:=|$)/.test(word) || /^-[^-]*S/.test(word)) return [];
    if (word === "--workdir" || word === "--wd") { dir = documentChdir(dir, words[at + 1], home, tilde); at++; continue; }
    if (word.startsWith("--workdir=")) { dir = documentChdir(dir, word.slice(10), home, tilde); continue; }
    if (word.startsWith("--wd=")) { dir = documentChdir(dir, word.slice(5), home, tilde); continue; }
    const eq = word.indexOf("=");
    const name = eq === -1 ? word : word.slice(0, eq);
    if (eq === -1 && values.has(name)) { at++; continue; }
    if (/^-[^-]*[jaPndL]$/.test(word)) at++;
  }
  const command: string[] = [];
  for (; at < words.length; at++) {
    if (words[at] === ":::" || words[at] === "::::" || words[at] === "::+") break;
    command.push(words[at]!);
  }
  if (command.some((word) => /\{[^}]*\}/.test(word) && !/^\{[^}]*\}$/.test(word))) return [];
  const filtered = command.filter((word) => !/^\{[^}]*\}$/.test(word));
  return filtered.length ? documentWrites(filtered, dir, home, cdpath, tilde) : [];
}

function documentWrites(words: string[], dir: string | undefined, home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tildeIn: TildeState = defaultTilde()): string[] {
  let childHome: HomeState = { ...home };
  let childCdpath: CdpathState = { ...cdpath };
  let childTilde: TildeState = { ...tildeIn };
  let at = 0;
  for (;;) {
    const head = path.basename(words[at] ?? "");
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { applyHomeAssign(childHome, words[at]!, tildeIn); applyCdpathAssign(childCdpath, words[at]!, childHome, true, tildeIn); applyOldAssign(childTilde, words[at]!, home, true); applyPwdAssign(childTilde, words[at]!, home); at++; continue; }
    if (["then", "else", "do", "!", "{", "}", "if", "elif", "while", "until", "coproc"].includes(words[at] ?? "")) { at++; continue; }
    if (head === "chroot") {
      let skipChdir = false;
      for (at++; at < words.length; at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (!word.startsWith("-") || word === "-") break;
        if (!word.startsWith("--")) return [];
        const eq = word.indexOf("=");
        const long = documentLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["groups", "userspec", "skip-chdir", "help", "version"]);
        if (long === undefined || long === "help" || long === "version") return [];
        if (long === "skip-chdir") { if (eq !== -1) return []; skipChdir = true; continue; }
        if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
        if (eq === -1) at++;
      }
      if (words[at] !== "/" || !words[at + 1]) return [];
      return documentWrites(words.slice(at + 1), skipChdir ? dir : "/", home, cdpath, tildeIn);
    }
    if (head === "env" || head === "sudo" || head === "nice" || head === "exec" || head === "command" || head === "builtin" || head === "time" || head === "nohup") {
      const wrapper = WRAPPERS[head]!;
      if (head === "env") {
        const split = documentEnvSplit(words, at, wrapper);
        if (split) {
          const inner = documentCallWords(split.value, false).map((word) => word.text);
          const moved = split.chdir === undefined ? dir : documentChdir(dir, split.chdir, home, tildeIn);
          return documentWrites([...(/^-/.test(inner[0] ?? "") || inner[0] === "" ? ["env"] : []), ...inner, ...words.slice(split.end)], moved, childHome, childCdpath, childTilde);
        }
      }
      let chdir: string | undefined, moved = false, preserveHome = false, homeAssigned = false, homeReset = false, preserveCdpath = false, cdpathAssigned = false, preserveOld = false, oldAssigned = false;
      for (at++; at < words.length; at++) {
        const word = words[at]!;
        if (/^[A-Za-z_]\w*=/.test(word)) { if (head === "env" || head === "sudo") { if (applyHomeAssign(childHome, word, tildeIn)) homeAssigned = true; if (applyCdpathAssign(childCdpath, word, childHome, true, tildeIn)) cdpathAssigned = true; if (applyOldAssign(childTilde, word, home, true)) oldAssigned = true; applyPwdAssign(childTilde, word, home); } continue; }
        if (!word.startsWith("-") || word === "-") break;
        if (word === "--") { at++; break; }
        if (word.startsWith("--") && DOCUMENT_WRAPPER_LONGS[head]) {
          const eq = word.indexOf("=");
          const long = documentLong(eq === -1 ? word.slice(2) : word.slice(2, eq), DOCUMENT_WRAPPER_LONGS[head]!);
          if (long === undefined) return [];
          if (long === "help" || long === "version" || (head === "sudo" && ["list", "edit", "validate", "login", "shell", "remove-timestamp", "reset-timestamp", "chroot"].includes(long))) return [];
          if (head === "env" && long === "unset" && !(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
          if (head === "env" && long === "ignore-environment") { childHome = { home: "", homeKnown: true, homeSet: false }; childCdpath = { value: undefined, known: true, exported: false }; childTilde = unsetTilde(childTilde); }
          if (head === "env" && long === "unset" && (eq === -1 ? words[at + 1] : word.slice(eq + 1)) === "HOME") childHome = { home: "", homeKnown: true, homeSet: false };
          if (head === "env" && long === "unset" && (eq === -1 ? words[at + 1] : word.slice(eq + 1)) === "CDPATH") childCdpath = { value: undefined, known: true, exported: false };
          if (head === "env" && long === "unset" && (eq === -1 ? words[at + 1] : word.slice(eq + 1)) === "OLDPWD") childTilde = unsetTilde(childTilde);
          if (head === "sudo" && long === "preserve-env" && (eq === -1 || word.slice(eq + 1).split(",").includes("HOME"))) preserveHome = true;
          if (head === "sudo" && long === "preserve-env" && eq !== -1 && word.slice(eq + 1).split(",").includes("CDPATH")) preserveCdpath = true;
          if (head === "sudo" && long === "preserve-env" && (eq === -1 || word.slice(eq + 1).split(",").includes("OLDPWD"))) preserveOld = true;
          if (head === "sudo" && long === "set-home") homeReset = true;
          if (head === "sudo" && ["user", "group", "close-from", "command-timeout", "host", "role", "type", "other-user"].includes(long) && !(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
          if ((head === "time" || head === "nice") && long !== "format" && wrapper.values.has(`--${long}`) && !(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
          const change = documentWrapperChdir(head, word, words[at + 1], wrapper);
          if (change) { if (head === "sudo" && moved) return []; chdir = change.value; moved = true; }
          if (wrapper.values.has(`--${long}`) && eq === -1) at++;
          continue;
        }
        if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
        if (head === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
        if (/^-[^-]/.test(word)) {
          for (let i = 1; i < word.length; i++) {
            const letter = word[i]!;
            const rest = i + 1 < word.length ? word.slice(i + 1) : undefined;
            if ((head === "sudo" || head === "time") && letter === "V") return [];
            if (head === "sudo" && "hlKevis".includes(letter)) return [];
            if (head === "sudo" && letter === "R") return [];
            if (head === "env" && letter === "u" && !(rest ?? words[at + 1])) return [];
            if (head === "env" && letter === "i") { childHome = { home: "", homeKnown: true, homeSet: false }; childCdpath = { value: undefined, known: true, exported: false }; childTilde = unsetTilde(childTilde); }
            if (head === "env" && letter === "u" && (rest ?? words[at + 1]) === "HOME") childHome = { home: "", homeKnown: true, homeSet: false };
            if (head === "env" && letter === "u" && (rest ?? words[at + 1]) === "CDPATH") childCdpath = { value: undefined, known: true, exported: false };
            if (head === "env" && letter === "u" && (rest ?? words[at + 1]) === "OLDPWD") childTilde = unsetTilde(childTilde);
            if (head === "sudo" && letter === "E") { preserveHome = true; preserveOld = true; }
            if (head === "sudo" && letter === "H") homeReset = true;
            if (head === "sudo" && ["u", "g", "T", "r", "t"].includes(letter) && !(rest ?? words[at + 1])) return [];
            if ((head === "time" || head === "nice") && !(head === "time" && letter === "f") && wrapper.letters.includes(letter) && !(rest ?? words[at + 1])) return [];
            if (wrapper.letters.includes(letter)) break;
          }
        }
        const change = documentWrapperChdir(head, word, words[at + 1], wrapper);
        if (change) { if (head === "sudo" && moved) return []; chdir = change.value; moved = true; }
        if (takesValue(word, wrapper)) at++;
      }
      if (moved) dir = documentChdir(dir, chdir, home, tildeIn);
      if (head === "sudo" && (homeReset || (!preserveHome && !homeAssigned))) childHome = { home: "", homeKnown: false, homeSet: true };
      if (head === "sudo" && !preserveCdpath && !cdpathAssigned) childCdpath = { value: undefined, known: true, exported: false };
      if (head === "sudo" && !preserveOld && !oldAssigned) childTilde = unsetTilde(childTilde);
      continue;
    }
    if (head === "stdbuf" || head === "ionice" || head === "setsid" || head === "xargs") {
      const spec: Record<string, { values: Set<string>; letters: string; longs: string[] }> = {
        stdbuf: { values: new Set(["--input", "--output", "--error"]), letters: "ioe", longs: ["input", "output", "error", "help", "version"] },
        ionice: { values: new Set(["--class", "--classdata", "--pid", "--uid"]), letters: "cnpu", longs: ["class", "classdata", "pid", "uid", "tolerant", "help", "version"] },
        setsid: { values: new Set<string>(), letters: "", longs: ["wait", "ctty", "help", "version"] },
        xargs: { values: new Set(["--replace", "--max-lines", "--max-args", "--max-procs", "--max-chars", "--delimiter", "--eof", "--arg-file", "--process-slot-var"]), letters: "ILnPsdEa", longs: ["replace", "max-lines", "max-args", "max-procs", "max-chars", "delimiter", "eof", "arg-file", "process-slot-var", "null", "verbose", "interactive", "exit", "no-run-if-empty", "open-tty", "show-limits", "help", "version"] },
      };
      const { values, letters, longs } = spec[head]!;
      at++;
      for (; words[at]?.startsWith("-") && words[at] !== "--"; at++) {
        const word = words[at]!;
        if (word.startsWith("--")) {
          const eq = word.indexOf("=");
          const long = documentLong(eq === -1 ? word.slice(2) : word.slice(2, eq), longs);
          if (long === "help" || long === "version") return [];
          if (long !== undefined && values.has(`--${long}`)) {
            if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
            if (eq === -1) at++;
          }
          continue;
        }
        if ((head === "ionice" || head === "setsid") && /^-[a-zA-Z]*[hV]/.test(word)) return [];
        let consumed = false;
        for (let i = 1; i < word.length; i++) {
          if (letters.includes(word[i]!)) {
            if (!(i + 1 < word.length ? word.slice(i + 1) : words[at + 1])) return [];
            consumed = i === word.length - 1;
            break;
          }
        }
        if (consumed) at++;
      }
      if (words[at] === "--") at++;
      continue;
    }
    if (head === "timeout") {
      at++;
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (word.startsWith("--")) {
          const eq = word.indexOf("=");
          const long = documentLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["signal", "kill-after", "foreground", "preserve-status", "verbose", "help", "version"]);
          if (long === undefined || long === "help" || long === "version") return [];
          if (long === "signal" || long === "kill-after") {
            if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
            if (eq === -1) at++;
          }
          continue;
        }
        let consumed = false;
        for (let i = 1; i < word.length; i++) {
          if (word[i] === "k" || word[i] === "s") {
            if (!(i + 1 < word.length ? word.slice(i + 1) : words[at + 1])) return [];
            consumed = i === word.length - 1;
            break;
          }
        }
        if (consumed) at++;
      }
      if (!/^[\d.]+[smhd]?$/.test(words[at] ?? "")) return [];
      at++;
      continue;
    }
    if (["pnpm", "npm", "npx", "pnpx", "yarn", "bun", "bunx"].includes(head)) return documentJsRunnerWrites(words, at, dir, home, childCdpath, childTilde);
    if (head === "eval") { const rest = words[at + 1] === "--" ? words.slice(at + 2) : words.slice(at + 1); return rest.length ? documentCallWrites(rest.join(" "), dir, childHome, childCdpath, childTilde) : []; }
    if (Object.hasOwn(DOCUMENT_RUNNERS, head)) return documentRunnerWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (Object.hasOwn(DOCUMENT_LAUNCHERS, head)) return documentLauncherWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (Object.hasOwn(DOCUMENT_TRACE, head)) return documentTraceWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (head === "direnv" || head === "chamber" || head === "aws-vault") return documentOperandRunnerWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (head === "sops") return documentSopsWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (head === "mise") return documentMiseWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (head === "screen" || head === "tmux" || head === "dtach" || head === "abduco") return documentSessionLauncherWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (head === "parallel") return documentParallelWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (head === "su" || head === "sg" || head === "runuser" || Object.hasOwn(DOCUMENT_SESSION, head)) return documentSessionWrites(words.slice(at), dir, home, childCdpath, childTilde);
    if (/^-?(?:sh|bash|dash|ash|ksh|mksh|zsh|fish|csh|tcsh)$/.test(head)) return documentShellWrites(words, at, dir, childHome, childCdpath, childTilde);
    if (Object.hasOwn(DOCUMENT_DELEGATING, head)) return documentDelegatingWrites(words.slice(at), dir, home, childCdpath, childTilde);
    break;
  }
  const verb = path.basename(words[at] ?? "");
  if (verb === "find") return documentFindWrites(words, at, dir, home, childCdpath, childTilde);
  return documentTargetWrites(verb, words.slice(at + 1), dir, home, tildeIn);
}


/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  let noexec = false;
  const stack: boolean[] = [];
  let depth = 0;
  return segments(line, cwd).flatMap(({ words, raw, dir, dirKnown, writes, depth: segmentDepth, runDir, runDirKnown, noexec: segmentNoexec, skipped, home, homeKnown, homeSet, cdpath, cdpathKnown, cdpathExported, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown }) => {
    const segmentHome: HomeState = { home, homeKnown, homeSet };
    const segmentCdpath: CdpathState = { value: cdpath ?? undefined, known: cdpathKnown ?? true, exported: cdpathExported ?? false };
    const segmentTilde: TildeState = { oldDir: oldDir ?? "", oldKnown: oldKnown ?? false, oldExported: oldExported ?? true, oldPlaced: oldPlaced ?? false, pwd: pwd ?? undefined, pwdKnown: pwdKnown ?? true, here: dir };
    while (depth < segmentDepth) { stack.push(noexec); depth++; }
    while (depth > segmentDepth) { noexec = stack.pop()!; depth--; }
    if (skipped) return [];
    const here = dir;
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const base = [...writes.filter(Boolean).flatMap((target) => {
        const expanded = expandTilde(target, segmentHome, segmentTilde, here);
        return expanded === undefined || expanded.path === "" ? [] : [path.resolve(here, expanded.path)];
      }),
      ...(edits ? rest.filter((word) => word !== "" && !word.startsWith("-"))
        .flatMap((target) => {
          const expanded = expandTilde(target, segmentHome, segmentTilde, runDir);
          return expanded === undefined || expanded.path === "" || !(runDirKnown || expanded.shell || path.isAbsolute(expanded.path)) ? [] : [path.resolve(runDir, expanded.path)];
        }) : [])];
    const setState = documentSetNoexec(raw, segmentNoexec);
    if (setState !== undefined) { noexec = setState; return base; }
    if (segmentNoexec) return [];
    const counted = [...new Set(documentWrites(raw, dirKnown ? here : undefined, segmentHome, segmentCdpath, segmentTilde))].filter((target) => !base.includes(target));
    return [...base, ...counted];
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, runDir, runDirKnown, skipped, home, homeKnown, homeSet, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown }) => {
    if (skipped) return [];
    const segmentHome: HomeState = { home, homeKnown, homeSet };
    const segmentTilde: TildeState = { oldDir: oldDir ?? "", oldKnown: oldKnown ?? false, oldExported: oldExported ?? true, oldPlaced: oldPlaced ?? false, pwd: pwd ?? undefined, pwdKnown: pwdKnown ?? true, here: dir };
    let base = runDir, args = rest;
    if (verb === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1)) if (args[0] === "-C" && args[1]) { const expanded = expandTilde(args[1], segmentHome, segmentTilde, base); if (expanded !== undefined && expanded.path !== "") base = path.resolve(base, expanded.path); }
      if (args[0] !== "rm") return [];
      args = args.slice(1);
    } else if (verb !== "rm" && verb !== "unlink") return [];
    return args.filter((word) => !word.startsWith("-")).flatMap((target) => {
      const expanded = expandTilde(target, segmentHome, segmentTilde, base);
      return expanded === undefined || expanded.path === "" || !(runDirKnown || expanded.shell || path.isAbsolute(expanded.path)) ? [] : [path.resolve(base, expanded.path)];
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
  for (const { words, runDir: dir, skipped } of segments(line, cwd)) {
    if (skipped) continue;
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
