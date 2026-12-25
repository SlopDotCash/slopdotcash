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
  time: { options: true, values: new Set(["--format", "--output"]), letters: "fo" },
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
      if (name === "builtin" && word.startsWith("-")) return [];
      if (name === "time" && (/^--(?:h|he|hel|help|vers|versi|versio|version)(?:=|$)/.test(word) || /^-[a-zA-Z]*V/.test(word))) return [];
      if ((name === "sudo" || name === "env" || name === "nice" || name === "nohup") && /^--(?:h|he|hel|help|v|ve|ver|vers|versi|versio|version)(?:=|$)/.test(word)) return [];
      if (name === "sudo" && /^--(?:l|li|lis|list)(?:=|$)/.test(word)) return [];
      if (name === "env") {
        let split: string | undefined, splitAt = -1;
        const attached = /^--(?:sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
        if (attached !== undefined) { split = attached; splitAt = at + 1; }
        else if (/^--(?:sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word)) { split = words[at + 1]; splitAt = at + 2; }
        else if (/^--(?:u|un|uns|unse|unset)(?:=(.*))?$/.test(word)) {
          const value = /^--(?:u|un|uns|unse|unset)=(.*)$/.exec(word)?.[1] ?? words[at + 1];
          if (!value) return [];
        }
        else if (/^-[^-]/.test(word)) {
          for (let i = 1; i < word.length; i++) {
            if (word[i] === "C") break;
            if (word[i] === "S") { split = i + 1 < word.length ? word.slice(i + 1) : words[at + 1]; splitAt = i + 1 < word.length ? at + 1 : at + 2; break; }
            if (word[i] === "u") { if (!(i + 1 < word.length ? word.slice(i + 1) : words[at + 1])) return []; break; }
          }
        }
        if (split !== undefined) { const inner = splitStringWords(split); return simple(["env", ...inner, ...words.slice(splitAt)]); }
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
export interface Segment { words: string[]; raw: string[]; dir: string; dirKnown: boolean; writes: string[]; depth: number; noexec: boolean; home: string; homeKnown: boolean; homeSet: boolean; cdpath: string | null; cdpathKnown: boolean; cdpathExported: boolean; oldDir: string; oldKnown: boolean; oldExported: boolean; oldPlaced: boolean; pwd: string | null; pwdKnown: boolean }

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

interface DirEntry { dir: string; known: boolean }

interface HomeState { home: string; homeKnown: boolean; homeSet: boolean }
interface TildeState { oldDir: string; oldKnown: boolean; oldExported: boolean; oldPlaced: boolean; pwd: string | undefined; pwdKnown: boolean; here: string }
type DirState = { dir: string; known: boolean; pushed: DirEntry[]; tilde: TildeState; prefixTilde?: TildeState; home: HomeState; prefixHome?: HomeState; cdpath: CdpathState; prefixCdpath?: CdpathState };
const defaultHome = (): HomeState => ({ home: os.homedir(), homeKnown: true, homeSet: true });
const expandHome = (target: string, home: HomeState): string | undefined => {
  if (!/^~(?=$|\/)/.test(target)) return target;
  if (!home.homeSet) return os.homedir() + target.slice(1);
  return home.homeKnown ? home.home + target.slice(1) : undefined;
};
const OLD_UNSET = "\u0000unset";
const OLD_EMPTY = "\u0000empty";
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
const dirOperand = (operand: string, dir: string, known: boolean, home: HomeState, cdpath: CdpathState, tilde: TildeState = defaultTilde()): { dir: string; known: boolean } | undefined => {
  if (operand === "~-" || operand.startsWith("~-/") || operand === "~+" || operand.startsWith("~+/")) {
    const expanded = expandTilde(operand, home, tilde, dir);
    if (expanded === undefined) return { dir, known: false };
    if (expanded.path === "") return undefined;
    return { dir: path.resolve(dir, expanded.path), known: expanded.shell || known };
  }
  if (/^~(?=$|\/)/.test(operand)) {
    const expanded = expandHome(operand, home);
    if (expanded === undefined) return { dir, known: false };
    if (expanded === "") return undefined;
    return path.isAbsolute(expanded) ? { dir: expanded, known: true } : { dir: known ? path.resolve(dir, expanded) : dir, known };
  }
  if (operand === "" || /[$`*?{}[\]]/.test(operand) || (/^~[^/]/.test(operand) && !/^~[-+](?:$|\/)/.test(operand))) return { dir, known: false };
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

const setOld = (tilde: TildeState, value: string | undefined, home: HomeState): void => {
  tilde.oldPlaced = false;
  if (value === undefined) { tilde.oldDir = OLD_UNSET; tilde.oldKnown = true; return; }
  if (value === "") { tilde.oldDir = OLD_EMPTY; tilde.oldKnown = true; return; }
  const target = expandAssignTilde(value, home, tilde);
  if (target === undefined || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(value) && !/^~[-+](?:$|\/)/.test(value))) { tilde.oldDir = ""; tilde.oldKnown = false; }
  else { tilde.oldDir = target; tilde.oldKnown = true; }
};

const applyOldAssign = (tilde: TildeState, word: string, home: HomeState, exported?: boolean): boolean => {
  const found = /^OLDPWD(\+?)=(.*)$/.exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!tilde.oldKnown) { if (exported !== undefined) tilde.oldExported = exported; return true; }
    const base = tilde.oldDir === OLD_UNSET || tilde.oldDir === OLD_EMPTY ? "" : tilde.oldDir;
    const tail = expandAssignTilde(found[2]!, home, tilde);
    if (tail === undefined || /[$`*?{}[\]]/.test(found[2]!)) { tilde.oldDir = ""; tilde.oldKnown = false; }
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
    else if (readable) setOld(state.tilde, value, state.home); else { state.tilde.oldDir = ""; state.tilde.oldKnown = false; }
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

const moveDir = (state: DirState, verb: string, args: string[]): void => {
  const remember = () => { state.tilde.oldDir = state.dir; state.tilde.oldKnown = state.known; state.tilde.oldPlaced = true; state.tilde.pwd = undefined; state.tilde.pwdKnown = true; };
  const resolveEntry = (entry: DirEntry): DirEntry | undefined => entry.dir !== "-" ? entry
    : !state.tilde.oldKnown ? { dir: state.dir, known: false }
    : state.tilde.oldDir === OLD_UNSET ? undefined
    : state.tilde.oldDir === OLD_EMPTY ? { dir: state.dir, known: state.known }
    : { dir: state.tilde.oldPlaced || path.isAbsolute(state.tilde.oldDir) ? state.tilde.oldDir : path.resolve(state.dir, state.tilde.oldDir), known: state.tilde.oldPlaced || path.isAbsolute(state.tilde.oldDir) || state.known };
  let operand: string | undefined, noMove = false, dashed = false, extra = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operand = args[at + 1]; dashed = true; extra = args.length > at + 2; break; }
    if (verb !== "cd" && word === "-n") { noMove = true; continue; }
    if (verb === "cd" && /^-[LPe@]+$/.test(word)) continue;
    operand = word; extra = args.length > at + 1;
    break;
  }
  if (!dashed && (operand === "--help" || operand === "--version")) return;
  if (verb === "popd" && dashed) { operand = undefined; extra = false; }
  if (extra && (verb !== "pushd" || (!noMove && (dashed || !/^[+-]\d+$/.test(operand ?? ""))))) return;
  if (!dashed && verb !== "cd" && operand !== undefined && operand !== "-" && /^[+-]/.test(operand) && !/^[+-]\d+$/.test(operand)) return;
  if (!dashed && verb === "cd" && operand !== undefined && operand !== "-" && operand.startsWith("-")) return;
  if (verb === "popd" && operand !== undefined && !/^[+-]\d+$/.test(operand)) return;
  const indexed = !dashed && operand !== undefined && /^[+-]\d+$/.test(operand) ? Number(operand) : undefined;
  const drop = (n: number) => { const at = state.pushed.length - n; if (at >= 0 && at < state.pushed.length) state.pushed.splice(at, 1); };
  const dropBottom = (n: number) => { if (n < state.pushed.length) state.pushed.splice(n, 1); };
  if (verb === "popd") {
    if (noMove) {
      if (operand === undefined) state.pushed.pop();
      else if (indexed !== undefined && indexed > 0) drop(indexed);
      else if (operand === "+0") { if (state.pushed.length > 0) state.pushed.pop(); }
      else if (indexed !== undefined && operand!.startsWith("-")) { const n = Math.abs(indexed); if (n === state.pushed.length && n > 0) state.pushed.pop(); else dropBottom(n); }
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
    const by = operand!.startsWith("+") ? indexed : stack.length - ((Math.abs(indexed) + 1) % stack.length);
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
    const target = dirOperand(operand, state.dir, state.known, state.home, state.prefixCdpath ?? state.cdpath, state.tilde);
    state.pushed.push(target ? { dir: target.dir, known: target.known } : { dir: state.dir, known: state.known });
    return;
  }
  if (verb === "pushd" && operand === undefined) {
    const top = state.pushed[state.pushed.length - 1];
    const landed = top ? resolveEntry(top) : undefined;
    if (landed) { remember(); state.pushed[state.pushed.length - 1] = { dir: state.dir, known: state.known }; state.dir = landed.dir; state.known = landed.known; }
    return;
  }
  if (operand === "-") {
    const back = state.prefixTilde ?? state.tilde;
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
  if (operand === undefined) {
    const effective = state.prefixHome ?? state.home;
    if (!effective.homeSet) return;
    if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
    remember();
    if (!effective.homeKnown) { state.known = false; return; }
    if (effective.home === "") return;
    if (path.isAbsolute(effective.home)) { state.dir = effective.home; state.known = true; }
    else if (state.known) state.dir = path.resolve(state.dir, effective.home);
    return;
  }
  const target = dirOperand(operand, state.dir, state.known, state.home, state.prefixCdpath ?? state.cdpath, state.tilde);
  if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
  remember();
  if (target) { state.dir = target.dir; state.known = target.known; }
};


/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, known = true, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, input = false, heredocs: string[] = [];
  const pushed: DirEntry[] = [];
  interface Snap { dir: string; known: boolean; pushed: DirEntry[]; noexec: boolean; tilde: TildeState; home: HomeState; cdpath: CdpathState }
  const subshells: Array<Snap & { listStart: Snap; cmdStart: Snap; pipeStart: Snap | undefined }> = [];
  let noexec = false;
  let tilde: TildeState = defaultTilde();
  let home: HomeState = defaultHome();
  let cdpath: CdpathState = defaultCdpath();
  const snap = (): Snap => ({ dir, known, pushed: pushed.slice(), noexec, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } });
  const restore = (back: Snap) => { dir = back.dir; known = back.known; pushed.length = 0; pushed.push(...back.pushed); noexec = back.noexec; tilde = { ...back.tilde }; home = { ...back.home }; cdpath = { ...back.cdpath }; };
  let listStart = snap(), cmdStart = snap(), pipeStart: Snap | undefined;
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else if (input) input = false; else words.push(word);
    } else if (input) input = false;
    word = ""; quoted = false;
  };
  const endSegment = () => {
    endWord();
    const raw = words;
    words = simple(words);
    tilde.here = dir;
    if (words.length || raw.length || writes.length) out.push({ words, raw, dir, dirKnown: known, writes, depth: subshells.length, noexec, home: home.home, homeKnown: home.homeKnown, homeSet: home.homeSet, cdpath: cdpath.value ?? null, cdpathKnown: cdpath.known, cdpathExported: cdpath.exported, oldDir: tilde.oldDir, oldKnown: tilde.oldKnown, oldExported: tilde.oldExported, oldPlaced: tilde.oldPlaced, pwd: tilde.pwd ?? null, pwdKnown: tilde.pwdKnown });
    const setState = grassSetNoexec(raw, noexec);
    if (setState !== undefined) noexec = setState;
    const dirVerb = plainVerbAt(raw, ["cd", "pushd", "popd"]);
    if (!noexec && dirVerb !== -1 && raw[dirVerb] === words[0]) {
      const state: DirState = { dir, known, pushed, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } };
      prefixVars(raw, dirVerb, state);
      moveDir(state, words[0]!, words.slice(1));
      dir = state.dir; known = state.known; tilde = state.tilde;
    } else if (!noexec) {
      const state: DirState = { dir, known, pushed, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } };
      assignVars(raw, state);
      tilde = state.tilde; home = state.home; cdpath = state.cdpath;
    }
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
      endSegment();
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
    if (c === "(" && word === "" && !quoted) { endSegment(); subshells.push({ ...snap(), listStart, cmdStart, pipeStart }); listStart = snap(); cmdStart = snap(); pipeStart = undefined; continue; }
    if (c === ")" && subshells.length) { endSegment(); const back = subshells.pop()!; restore(back); listStart = back.listStart; cmdStart = back.cmdStart; pipeStart = back.pipeStart; continue; }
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

const GRASS_FILE_OUTPUTS: Record<string, string[]> = Object.assign(Object.create(null), {
  "d.legend.vect": ["output"],
  "d.mon": ["output"],
  "d.out.file": ["output"],
  "d.polar": ["output"],
  "d.vect.thematic": ["legendfile"],
  "db.out.ogr": ["output"],
  "db.select": ["output"],
  "g.cairocomp": ["output"],
  "g.list": ["output"],
  "g.pnmcomp": ["output","output_mask"],
  "g.ppmtopng": ["output"],
  "i.cluster": ["reportfile"],
  "i.oif": ["output"],
  "i.spectral": ["output"],
  "m.cogo": ["output"],
  "m.nviz.image": ["output"],
  "m.nviz.script": ["output"],
  "m.proj": ["output"],
  "ps.map": ["output"],
  "r.colors.out": ["rules"],
  "r.geomorphon": ["profiledata"],
  "r.horizon": ["file"],
  "r.in.gdal": ["map_names_file"],
  "r.in.wms": ["capfile_output"],
  "r.kappa": ["output"],
  "r.object.geometry": ["output"],
  "r.out.ascii": ["output"],
  "r.out.bin": ["output"],
  "r.out.gdal": ["output"],
  "r.out.gridatb": ["output"],
  "r.out.mat": ["output"],
  "r.out.mpeg": ["output"],
  "r.out.png": ["output"],
  "r.out.pov": ["output"],
  "r.out.ppm": ["output"],
  "r.out.ppm3": ["output"],
  "r.out.vrml": ["output"],
  "r.out.vtk": ["output"],
  "r.out.xyz": ["output"],
  "r.pack": ["output"],
  "r.profile": ["output"],
  "r.quantile": ["file"],
  "r.regression.line": ["output"],
  "r.regression.multi": ["output"],
  "r.report": ["output"],
  "r.sim.sediment": ["logfile"],
  "r.sim.water": ["logfile"],
  "r.stats": ["output"],
  "r.stats.quantile": ["file"],
  "r.support": ["savehistory"],
  "r.topmodel": ["output","outtopidxstats"],
  "r.univar": ["output"],
  "r.volume": ["output"],
  "r.what": ["output"],
  "r3.colors.out": ["rules"],
  "r3.mkdspf": ["dspf"],
  "r3.out.ascii": ["output"],
  "r3.out.bin": ["output"],
  "r3.out.netcdf": ["output"],
  "r3.out.v5d": ["output"],
  "r3.out.vtk": ["output"],
  "r3.support": ["savehistory"],
  "r3.univar": ["output"],
  "t.list": ["output"],
  "t.rast.export": ["output"],
  "t.rast.list": ["output"],
  "t.rast.out.vtk": ["directory"],
  "t.rast.univar": ["output"],
  "t.rast.what": ["output"],
  "t.rast3d.list": ["output"],
  "t.rast3d.univar": ["output"],
  "t.vect.export": ["output"],
  "t.vect.list": ["output"],
  "t.vect.univar": ["output"],
  "v.colors.out": ["rules"],
  "v.db.select": ["file"],
  "v.external.out": ["savesettings"],
  "v.net.salesman": ["sequence"],
  "v.out.ascii": ["output"],
  "v.out.dxf": ["output"],
  "v.out.lidar": ["output"],
  "v.out.ogr": ["output"],
  "v.out.pov": ["output"],
  "v.out.svg": ["output"],
  "v.out.vtk": ["output"],
  "v.pack": ["output"],
  "v.ppa": ["output"],
  "v.profile": ["output"],
});

function grassKey(keys: string[], name: string): string | undefined {
  if (keys.includes(name)) return name;
  const parts = name.split("_");
  const matches = keys.filter((key) => key.startsWith(name)
    || (key.split("_").length === parts.length && key.split("_").every((part, i) => parts[i] !== "" && part.startsWith(parts[i]!))));
  return matches.length === 1 ? matches[0] : undefined;
}


const grassLiteral = (target: string | undefined): string | undefined =>
  target && target !== "-" && (!/^~[^/]/.test(target) || /^~[-+](?:$|\/)/.test(target)) && !/^\/dev\/(?:null|stdout|stderr|tty|fd\/\d+)$/.test(target) && !/[$`*?[]/.test(target) ? target : undefined;

const grassModuleTarget = (target: string | undefined, module: string): string | undefined => {
  if (target === undefined) return undefined;
  const file = /^file:\/\/(?:localhost)?(\/.*)$/.exec(target)?.[1];
  if (file !== undefined) {
    try { return grassLiteral(decodeURIComponent(file)); } catch { return undefined; }
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(target) || /^\/vsi[a-z0-9]+\//.test(target)) return undefined;
  if ((module === "v.out.ogr" || module === "db.out.ogr") && /^[A-Za-z][A-Za-z0-9]*:/.test(target)) return undefined;
  return grassLiteral(target);
};

type GrassDir = string | undefined | null;

const grassDir = (value: string | undefined, home: HomeState = defaultHome(), tilde: TildeState = defaultTilde()): GrassDir => {
  if (value === undefined || value === "") return null;
  if (/^~[-+](?:$|\/)/.test(value)) {
    const expanded = expandTilde(value, home, tilde, tilde.here);
    return expanded === undefined ? undefined : expanded.path;
  }
  return /[$`*?{}[\]]/.test(value) || /^~[^/]/.test(value) ? undefined : value;
};

const grassChdir = (dir: GrassDir, value: string | undefined, home: HomeState = defaultHome(), tilde: TildeState = defaultTilde()): GrassDir => {
  const next = grassDir(value, home, tilde);
  if (next === null || next === undefined || dir === null) return next === null ? null : dir === null ? null : undefined;
  if (next.startsWith("/") || next.startsWith("~/") || next === "~" || dir === "") return next;
  return dir === undefined ? undefined : path.join(dir, next);
};

const grassPlaced = (targets: string[], dir: GrassDir, home: HomeState = defaultHome(), tilde: TildeState = defaultTilde()): string[] => {
  if (dir === null) return targets.flatMap((target) => {
    if (/^~[-+](?:$|\/)/.test(target)) {
      const expanded = expandTilde(target, home, tilde, tilde.here);
      return expanded !== undefined && (expanded.shell || expanded.path.startsWith("/")) ? [expanded.path] : [];
    }
    return target.startsWith("/") || /^~(?=$|\/)/.test(target) ? [target] : [];
  });
  return targets.flatMap((target) => {
    if (/^~[-+](?:$|\/)/.test(target)) {
      const expanded = expandTilde(target, home, tilde, tilde.here);
      if (expanded === undefined) return [];
      if (expanded.shell || expanded.path.startsWith("/")) return [expanded.path];
      target = expanded.path;
    }
    if (target.startsWith("/") || /^~(?=$|\/)/.test(target)) return [target];
    if (dir === undefined) return [];
    const base = expandHome(dir, home);
    if (base === undefined) return [];
    return [base === "" ? target : path.join(base, target)];
  });
};

const grassLong = (name: string, longs: string[]): string | undefined => {
  if (!name) return undefined;
  const hits = longs.filter((long) => long.startsWith(name));
  return hits.length === 1 ? hits[0] : undefined;
};

const grassResolveLong = (name: string, known: string[]): string | undefined | null => {
  if (known.includes(name)) return name;
  const hits = known.filter((long) => long.startsWith(name));
  return hits.length === 1 ? hits[0] : hits.length > 1 ? null : undefined;
};

function grassModuleWrites(words: string[]): string[] {
  const module = path.basename(words[0] ?? "");
  const keys = GRASS_FILE_OUTPUTS[module];
  if (!keys || words.slice(1).some((word) => ["--help", "help", "--interface-description", "--html-description", "--tcltk", "--wps-process-description", "--script", "--version", "--ui"].includes(word)
    || (module === "r.out.gdal" && /^-[a-z]*l/.test(word)))) return [];
  const named = new Map<string, string>();
  for (const word of words.slice(1)) {
    const eq = word.indexOf("=");
    if (eq <= 0) continue;
    const key = grassKey(keys, word.slice(0, eq));
    if (key) named.set(key, word.slice(eq + 1));
  }
  if (module === "d.mon" && words.slice(1).some((word) => /^(?:stop|select)=/.test(word)) && !words.slice(1).some((word) => /^start=/.test(word))) return [];
  return [...named.values()].map((target) => grassModuleTarget(target, module)).filter((target): target is string => target !== undefined);
}

function grassCallWords(value: string): Array<{ text: string; operator: boolean }> {
  const words: Array<{ text: string; operator: boolean }> = [];
  const heredocs: string[] = [];
  let current = "", quote = "", started = false;
  const flush = () => { if (started) words.push({ text: current, operator: false }); current = ""; started = false; };
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) { if (c === quote) quote = ""; else current += c; }
    else if (c === "#" && !started) { while (i + 1 < value.length && value[i + 1] !== "\n") i++; }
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
      const pair = value.slice(i, i + 2);
      if (value.slice(i, i + 3) === "&>>" || value.slice(i, i + 3) === "<<<") { words.push({ text: value.slice(i, i + 3), operator: true }); i += 2; }
      else if (pair === "<<" && value[i + 2] !== "<") {
        const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(value.slice(i));
        words.push({ text: "<<", operator: true });
        if (tag) { heredocs.push(tag[2]!); i += tag[0].length - 1; } else i++;
      }
      else if (pair === "&&" || pair === "||" || pair === "|&" || pair === ">>" || pair === ">&" || pair === "<&" || pair === "&>" || pair === "<>") { words.push({ text: pair, operator: true }); i++; }
      else words.push({ text: c, operator: true });
    } else { current += c; started = true; }
  }
  flush();
  return words;
}

function grassSetNoexec(words: string[], current: boolean): boolean | undefined {
  const lead = ["}", "coproc"].includes(words[0] ?? "") ? words.slice(1) : words;
  const setAt = plainVerbAt(lead, ["set"]);
  const bare = setAt === -1 ? [] : lead.slice(setAt);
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

function grassCallWrites(call: string, homeIn: HomeState = defaultHome(), cdpathIn: CdpathState = defaultCdpath(), tildeIn: TildeState = defaultTilde()): string[] {
  const targets: string[] = [];
  let segment: Array<{ text: string; operator: boolean }> = [];
  let dir: string | undefined = "", noexec = false;
  let home: HomeState = { ...homeIn };
  let cdpath: CdpathState = { ...cdpathIn };
  let tilde: TildeState = { ...tildeIn, here: "" };
  const pushed: Array<string | undefined> = [];
  const dirs: Array<{ dir: string | undefined; pushed: Array<string | undefined>; tilde: TildeState; home: HomeState; cdpath: CdpathState }> = [];
  const noexecStack: boolean[] = [];
  interface CallSnap { dir: string | undefined; pushed: Array<string | undefined>; noexec: boolean; tilde: TildeState; home: HomeState; cdpath: CdpathState }
  const snap = (): CallSnap => ({ dir, pushed: pushed.slice(), noexec, tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } });
  const restore = (back: CallSnap) => { dir = back.dir; pushed.length = 0; pushed.push(...back.pushed); noexec = back.noexec; tilde = { ...back.tilde }; home = { ...back.home }; cdpath = { ...back.cdpath }; };
  let listStart = snap(), cmdStart = snap(), pipeStart: CallSnap | undefined;
  const snapStack: Array<{ listStart: CallSnap; cmdStart: CallSnap; pipeStart: CallSnap | undefined }> = [];
  const place = (target: string): string | undefined => {
    const expanded = expandTilde(target, home, tilde, dir ?? "");
    if (expanded === undefined || expanded.path === "") return undefined;
    return expanded.shell || path.isAbsolute(expanded.path) ? expanded.path : dir === undefined ? undefined : dir === "" ? expanded.path : path.join(dir, expanded.path);
  };
  const rememberCall = () => { tilde.oldDir = dir ?? ""; tilde.oldKnown = dir !== undefined; tilde.oldPlaced = true; tilde.pwd = undefined; tilde.pwdKnown = true; };
  const flush = () => {
    const words: string[] = [];
    for (let i = 0; i < segment.length; i++) {
      const word = segment[i]!;
      if (word.operator && (word.text === ">" || word.text === ">>" || word.text === "&>" || word.text === "&>>" || word.text === ">&" || word.text === "<>")) {
        const raw = segment[++i]?.text;
        const target = word.text === ">&" && raw !== undefined && /^(?:\d+-?|-)$/.test(raw) ? undefined : grassLiteral(raw);
        const placed = target === undefined ? undefined : place(target);
        if (placed !== undefined && !noexec) targets.push(placed);
        continue;
      }
      if (word.operator && (word.text === "<" || word.text === "<&" || word.text === "<<" || word.text === "<<<")) { i++; continue; }
      words.push(word.text);
    }
    const setState = grassSetNoexec(words, noexec);
    if (setState !== undefined) noexec = setState;
    else if (!noexec && words.length) for (const target of grassWrites(words, "", home, cdpath, tilde)) { const placed = place(target); if (placed !== undefined) targets.push(placed); }
    const dirAt = plainVerbAt(words, ["cd", "pushd", "popd"]);
    tilde.here = dir ?? "";
    const oldState = (): DirState => ({ dir: dir ?? "", known: dir !== undefined, pushed: [], tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } });
    const resolveCall = (entry: string | undefined): { back: string | undefined } | undefined => entry !== "-" ? { back: entry }
      : !tilde.oldKnown ? { back: undefined }
      : tilde.oldDir === OLD_UNSET ? undefined
      : tilde.oldDir === OLD_EMPTY ? { back: dir }
      : { back: tilde.oldPlaced || path.isAbsolute(tilde.oldDir) || dir === undefined ? tilde.oldDir : dir === "" ? tilde.oldDir : path.join(dir, tilde.oldDir) };
    if (dirAt === -1 && !noexec) {
      const state = oldState();
      assignVars(words, state);
      tilde = state.tilde;
      home = state.home;
      cdpath = state.cdpath;
    }
    if (dirAt !== -1 && !noexec) {
      const state = oldState();
      prefixVars(words, dirAt, state);
      const prefixHome = state.prefixHome;
      const prefixCdpath = state.prefixCdpath;
      const prefixTilde = state.prefixTilde;
      const verb = words[dirAt]!, args = words.slice(dirAt + 1);
      let operand: string | undefined, noMove = false, dashed = false, extra = false, refused = false;
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        if (word === "--") { operand = args[i + 1]; dashed = true; extra = args.length > i + 2; break; }
        if (verb !== "cd" && word === "-n") { noMove = true; continue; }
        if (verb === "cd" && /^-[LPe@]+$/.test(word)) continue;
        operand = word; extra = args.length > i + 1;
        break;
      }
      if (verb === "popd" && dashed) { operand = undefined; extra = false; }
      if (extra && (verb !== "pushd" || (!noMove && (dashed || !/^[+-]\d+$/.test(operand ?? ""))))) refused = true;
      if (!dashed && verb !== "cd" && operand !== undefined && operand !== "-" && /^[+-]/.test(operand) && !/^[+-]\d+$/.test(operand)) refused = true;
      if (!dashed && verb === "cd" && operand !== undefined && operand !== "-" && operand.startsWith("-")) refused = true;
      if (verb === "popd" && operand !== undefined && !/^[+-]\d+$/.test(operand)) refused = true;
      const indexed = !dashed && operand !== undefined && /^[+-]\d+$/.test(operand) ? Number(operand) : undefined;
      const drop = (n: number) => { const at = pushed.length - n; if (at >= 0 && at < pushed.length) pushed.splice(at, 1); };
      const dropBottom = (n: number) => { if (n < pushed.length) pushed.splice(n, 1); };
      const join = (target: string): string | undefined => {
        const expanded = expandTilde(target, home, tilde, dir ?? "");
        if (expanded === undefined) return undefined;
        if (expanded.path === "") return dir;
        return expanded.shell || expanded.path.startsWith("/") ? expanded.path : dir === undefined ? undefined : dir === "" ? expanded.path : path.join(dir, expanded.path);
      };
      const operandDir = (target: string): string | undefined => {
        if (target === "" || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(target) && !/^~[-+](?:$|\/)/.test(target))) return undefined;
        if (/^~(?=$|\/|[-+](?:$|\/))/.test(target) || !cdpathOperand(target)) return join(target);
        const effective = prefixCdpath ?? cdpath;
        if (!effective.known) return undefined;
        if (!effective.value) return join(target);
        const candidates = new Set<string | undefined>();
        for (const entry of effective.value.split(":")) {
          if (entry === "" || entry === ".") { candidates.add(join(target)); continue; }
          const expanded = expandHome(entry, home);
          if (expanded === undefined || /^~[^/]/.test(entry)) return undefined;
          candidates.add(expanded.startsWith("/") ? path.resolve(expanded, target) : dir === undefined ? undefined : dir === "" ? path.join(expanded, target) : path.join(dir, expanded, target));
        }
        return candidates.size === 1 ? [...candidates][0] : undefined;
      };
      if (!refused && (dashed || (operand !== "--help" && operand !== "--version"))) {
        if (verb === "popd") {
          if (noMove) {
            if (operand === undefined) pushed.pop();
            else if (indexed !== undefined && indexed > 0) drop(indexed);
            else if (operand === "+0") { if (pushed.length > 0) pushed.pop(); }
            else if (indexed !== undefined && operand!.startsWith("-")) { const n = Math.abs(indexed); if (n === pushed.length && n > 0) pushed.pop(); else dropBottom(n); }
            else { dir = undefined; pushed.length = 0; }
          } else if (operand === undefined || operand === "+0") {
            const landed = pushed.length ? resolveCall(pushed[pushed.length - 1]) : undefined;
            if (landed) { pushed.pop(); rememberCall(); dir = landed.back; }
          }
          else if (indexed !== undefined && indexed > 0) drop(indexed);
          else if (indexed !== undefined && operand!.startsWith("-")) {
            const n = Math.abs(indexed);
            if (n < pushed.length) dropBottom(n);
            else if (n === pushed.length && pushed.length > 0) {
              const landed = resolveCall(pushed[pushed.length - 1]);
              if (landed) { pushed.pop(); rememberCall(); dir = landed.back; }
            }
          } else { dir = undefined; pushed.length = 0; }
        } else if (verb === "pushd" && indexed !== undefined) {
          const stack: Array<string | undefined> = [dir, ...pushed.slice().reverse()];
          if (noMove) {
            const by = operand!.startsWith("+") ? indexed : stack.length - 1 - Math.abs(indexed);
            if (by >= 0 && by < stack.length) {
              const rotated = [...stack.slice(by), ...stack.slice(0, by)];
              pushed.length = 0; pushed.push(...rotated.slice(1).reverse());
            }
          } else if (operand!.startsWith("+") || Math.abs(indexed) < stack.length) {
            const by = operand!.startsWith("+") ? indexed : stack.length - ((Math.abs(indexed) + 1) % stack.length);
            if (by >= 0 && by < stack.length) {
              const rotated = [...stack.slice(by), ...stack.slice(0, by)];
              const landed = resolveCall(rotated[0]);
              if (landed) {
                rememberCall();
                dir = landed.back;
                pushed.length = 0; pushed.push(...rotated.slice(1).reverse());
              }
            }
          }
        } else if (verb === "pushd" && noMove) {
          if (operand === "-") pushed.push("-");
          else if (operand !== undefined) pushed.push(operandDir(operand));
        } else if (verb === "pushd" && operand === undefined) {
          const landed = pushed.length ? resolveCall(pushed[pushed.length - 1]) : undefined;
          if (landed) { rememberCall(); pushed[pushed.length - 1] = dir; dir = landed.back; }
        } else if (operand === "-") {
          const back = prefixTilde ?? tilde;
          if (!back.oldKnown) { if (verb === "pushd") pushed.push(dir); rememberCall(); dir = undefined; }
          else if (back.oldDir === OLD_EMPTY) { if (verb === "pushd") pushed.push(dir); rememberCall(); }
          else if (back.oldDir !== OLD_UNSET) { if (verb === "pushd") pushed.push(dir); const target = back.oldPlaced || path.isAbsolute(back.oldDir) || dir === undefined ? back.oldDir : dir === "" ? back.oldDir : path.join(dir, back.oldDir); rememberCall(); dir = target; }
        } else if (operand === undefined) {
          const effective = prefixHome ?? home;
          if (effective.homeSet) {
            if (verb === "pushd") pushed.push(dir);
            rememberCall();
            if (!effective.homeKnown) dir = undefined;
            else if (effective.home !== "") dir = path.isAbsolute(effective.home) ? effective.home : dir === undefined ? undefined : dir === "" ? effective.home : path.join(dir, effective.home);
          }
        } else {
          const landed = operandDir(operand);
          if (verb === "pushd") pushed.push(dir);
          rememberCall();
          dir = landed;
        }
      }
    }
    segment = [];
  };
  for (const word of grassCallWords(call)) {
    if (word.operator && [";", "&", "&&", "|", "|&", "||"].includes(word.text)) {
      flush();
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
    else if (word.operator && word.text === "(") { flush(); dirs.push({ dir, pushed: pushed.slice(), tilde: { ...tilde }, home: { ...home }, cdpath: { ...cdpath } }); noexecStack.push(noexec); snapStack.push({ listStart, cmdStart, pipeStart }); listStart = snap(); cmdStart = snap(); pipeStart = undefined; }
    else if (word.operator && word.text === ")") { flush(); if (dirs.length) { const back = dirs.pop()!; dir = back.dir; tilde = back.tilde; home = back.home; cdpath = back.cdpath; pushed.length = 0; pushed.push(...back.pushed); } if (noexecStack.length) noexec = noexecStack.pop()!; const snaps = snapStack.pop(); if (snaps) { listStart = snaps.listStart; cmdStart = snaps.cmdStart; pipeStart = snaps.pipeStart; } }
    else segment.push(word);
  }
  flush();
  return [...new Set(targets)];
}

function grassShellStringWrites(words: string[], home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const shell = path.basename(words[0] ?? "").replace(/^-/, "");
  let noexec = false;
  for (let i = 1; i < words.length; i++) {
    const word = words[i]!;
    if (word === "--") return [];
    if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
    if (shell === "fish" && word === "--no-execute") { noexec = true; continue; }
    if (shell === "fish" && (word === "--command" || word.startsWith("--command="))) {
      const call = word === "--command" ? words[i + 1] ?? "" : word.slice("--command=".length);
      return noexec ? [] : grassCallWrites(call, home, exportedCdpath(cdpath), exportedTilde(tilde));
    }
    if (shell === "zsh" && /^--no-?exec$/.test(word)) { noexec = true; continue; }
    if (/^--(?:rcfile|init-file|emulate)$/.test(word)) { i++; continue; }
    if (word.startsWith("--")) {
      if (shell === "bash" && !/^--(?:debug|debugger|dump-po-strings|dump-strings|login|noediting|noprofile|norc|posix|pretty-print|restricted|verbose)(?:=|$)/.test(word)) return [];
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
        return noexec ? [] : grassCallWrites(words[i + 1] ?? "", home, exportedCdpath(cdpath), exportedTilde(tilde));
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

interface GrassRunnerSpec {
  values: Set<string>;
  letters: string;
  sub?: string[];
  skip?: Set<string>;
  skipLetters?: string;
  globalValues?: Set<string>;
  globalLetters?: string;
  globalSkip?: Set<string>;
  globalSkipLetters?: string;
  abbrev?: boolean;
}

const GRASS_RUNNERS: Record<string, GrassRunnerSpec> = {
  ...Object.fromEntries(["conda", "mamba", "micromamba"].map((name) => [name, { values: new Set(["--name", "--prefix"]), letters: "np", skip: new Set(["--cwd"]), globalValues: new Set(["--root-prefix", "--rc-file"]), globalLetters: "r", abbrev: name === "conda" }])),
  uv: { values: new Set(["--from", "--with", "--with-editable", "--with-requirements", "--python", "--project", "--package", "--extra", "--group", "--index", "--default-index", "--index-url", "--extra-index-url", "--find-links", "--constraints", "--overrides", "--exclude-newer", "--env-file", "--config-file", "--cache-dir", "--color", "--link-mode", "--refresh-package", "--upgrade-package", "--reinstall-package", "--python-platform", "--python-version", "--resolution", "--prerelease", "--keyring-provider", "--index-strategy", "--fork-strategy"]), letters: "p", skip: new Set(["--directory"]), globalValues: new Set(["--project", "--cache-dir", "--color", "--config-file", "--allow-insecure-host"]), globalSkip: new Set(["--directory"]) },
  pixi: { values: new Set(["--environment", "--manifest-path"]), letters: "e", globalValues: new Set(["--manifest-path", "--color"]) },
  poetry: { values: new Set<string>(), letters: "", globalSkip: new Set(["--directory"]), globalSkipLetters: "C" },
  pipenv: { values: new Set<string>(), letters: "" },
  hatch: { values: new Set(["--env"]), letters: "e", globalValues: new Set(["--env"]), globalLetters: "e" },
  pdm: { values: new Set(["--venv", "--group", "--project"]), letters: "Gp", globalValues: new Set(["--project"]), globalLetters: "p" },
  rye: { values: new Set<string>(), letters: "" },
  pipx: { values: new Set(["--spec", "--python"]), letters: "", abbrev: true },
  volta: { values: new Set(["--node", "--npm", "--yarn"]), letters: "" },
  ...Object.fromEntries(["foreman", "honcho"].map((name) => [name, { values: new Set(["--env", "--port", "--formation", "--concurrency", "--timeout"]), letters: "ep", skip: new Set(["--root"]), skipLetters: "d", globalValues: new Set(["--env"]), globalLetters: "e", globalSkip: new Set(["--root"]), globalSkipLetters: "d", abbrev: true }])),
  dotenvx: { values: new Set(["--env-file", "--env-vault-file"]), letters: "f" },
  doppler: { values: new Set(["--project", "--config", "--token", "--api-host", "--command"]), letters: "pc", globalValues: new Set(["--project", "--config", "--token", "--api-host"]), globalLetters: "pc" },
  op: { values: new Set(["--env-file", "--account", "--cache-dir"]), letters: "", globalValues: new Set(["--account", "--cache-dir", "--config"]) },
  mise: { values: new Set(["--jobs", "--command", "--allow-env", "--allow-net", "--allow-read", "--allow-write", "--allow-unix", "--secrets"]), letters: "jc", sub: ["exec", "x"], skip: new Set(["--cd"]), skipLetters: "C", globalValues: new Set(["--jobs", "--env"]), globalLetters: "jE", globalSkip: new Set(["--cd"]), globalSkipLetters: "C" },
  pyenv: { values: new Set<string>(), letters: "", sub: ["exec"] },
  asdf: { values: new Set<string>(), letters: "", sub: ["exec"] },
  direnv: { values: new Set<string>(), letters: "", sub: ["exec"] },
  dotenv: { values: new Set(["--path", "--encoding"]), letters: "ecv", sub: [] },
  infisical: { values: new Set(["--env", "--project-id", "--path", "--token", "--domain", "--command"]), letters: "", globalValues: new Set(["--env", "--project-id", "--path", "--token", "--domain"]) },
};

function grassRunnerWrites(words: string[], home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const runner = GRASS_RUNNERS[head]!;
  const known = [...runner.values, ...(runner.skip ?? []), ...(runner.globalValues ?? []), ...(runner.globalSkip ?? []), "--help", "--version"];
  const resolve = (name: string): string | undefined | null => runner.abbrev ? grassResolveLong(name, known) : name;
  let at = 1, call: string | undefined, dir: GrassDir = "";
  const subs = runner.sub ?? ["run"];
  if (subs.length) {
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (!word.startsWith("-") || word === "-") break;
      if (word === "--") return [];
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const name = resolve(eq === -1 ? word : word.slice(0, eq));
        if (name === null) return [];
        if (name === "--help" || name === "--version") return [];
        if ((head === "doppler" || head === "infisical") && name === "--command") return grassCallWrites(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1), home, exportedCdpath(cdpath), exportedTilde(tilde));
        if (name !== undefined && runner.globalSkip?.has(name)) { dir = grassChdir(dir, eq === -1 ? words[at + 1] : word.slice(eq + 1), home, tilde); if (eq === -1) at++; continue; }
        if (name !== undefined && runner.globalValues?.has(name)) {
          if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
          if (eq === -1) at++;
        }
        continue;
      }
      let consumed = false;
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if (letter === "h") return [];
        if (runner.globalSkipLetters?.includes(letter)) {
          dir = grassChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1], home, tilde);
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
      const name = resolve(eq === -1 ? word : word.slice(0, eq));
      if (name === null) return [];
      if (name === "--help" || name === "--version") return [];
      if (name !== undefined && runner.skip?.has(name)) { dir = grassChdir(dir, eq === -1 ? words[at + 1] : word.slice(eq + 1), home, tilde); if (eq === -1) at++; continue; }
      if ((head === "mise" || head === "doppler" || head === "infisical") && name === "--command") { call = eq === -1 ? words[++at] : word.slice(eq + 1); continue; }
      if (name !== undefined && runner.values.has(name)) {
        if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
        if (eq === -1) at++;
      }
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h") return [];
      if (runner.skipLetters?.includes(letter)) {
        dir = grassChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1], home, tilde);
        consumed = j === word.length - 1;
        break;
      }
      if (head === "mise" && letter === "c") {
        call = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1];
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
  if (call !== undefined) return grassPlaced(grassCallWrites(call, home, exportedCdpath(cdpath), exportedTilde(tilde)), dir, home, tilde);
  return words[at] ? grassPlaced(grassWrites(words.slice(at), "", home, cdpath, tilde), dir, home, tilde) : [];
}

const GRASS_LAUNCHERS: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  taskset: { values: new Set(["--cpu-list"]), letters: "c", query: new Set(["--pid"]), queryLetters: "p" },
  chrt: { values: new Set(["--sched-runtime", "--sched-period", "--sched-deadline"]), letters: "TPD", query: new Set(["--max", "--pid"]), queryLetters: "mp" },
  numactl: { values: new Set(["--interleave", "--preferred", "--cpunodebind", "--physcpubind", "--membind", "--offset", "--shm", "--shmmode", "--file", "--length"]), letters: "ipNCm", query: new Set(["--hardware", "--show", "--statistics"]), queryLetters: "Hs" },
  flock: { values: new Set(["--timeout", "--conflict-exit-code"]), letters: "wE", query: new Set<string>(), queryLetters: "" },
  watch: { values: new Set(["--interval"]), letters: "n", query: new Set<string>(), queryLetters: "" },
  prlimit: { values: new Set<string>(), letters: "", query: new Set(["--pid", "--output", "--json"]), queryLetters: "po" },
};

function grassLauncherWrites(words: string[], home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = GRASS_LAUNCHERS[head]!;
  const args = words.slice(1);
  let at = 0, cpuList = false, flockCall: string | undefined;
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = grassResolveLong(eq === -1 ? word : word.slice(0, eq), [...spec.values, ...spec.query, "--help", "--version", ...(head === "flock" ? ["--command"] : [])]);
      if (name === null) return [];
      if (name === "--help" || name === "--version" || (name !== undefined && spec.query.has(name))) return [];
      if (head === "taskset" && name === "--cpu-list") cpuList = true;
      if (head === "flock" && name === "--command") { flockCall = eq === -1 ? args[++at] : word.slice(eq + 1); continue; }
      if (name !== undefined && spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && name !== undefined && spec.values.has(name)) at++;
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
  if (head === "watch") return rest.length ? grassCallWrites(rest.join(" "), home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
  if (head === "flock") {
    if (rest[0] === "") return [];
    if (flockCall !== undefined) return rest.length ? grassCallWrites(flockCall, home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
    if (rest[1] === "-c" || rest[1] === "--command") return rest[2] !== undefined ? grassCallWrites(rest[2], home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
    return rest.length > 1 ? grassWrites(rest.slice(1), "", home, cdpath, tilde) : [];
  }
  if (head === "taskset") {
    if (cpuList) return rest.length ? grassWrites(rest, "", home, cdpath, tilde) : [];
    return rest.length > 1 && /^(?:0[xX])?[0-9a-fA-F]+$/.test(rest[0]!) ? grassWrites(rest.slice(1), "", home, cdpath, tilde) : [];
  }
  if (head === "chrt") return rest.length > 1 && /^\d+$/.test(rest[0]!) ? grassWrites(rest.slice(1), "", home, cdpath, tilde) : [];
  return rest.length ? grassWrites(rest, "", home, cdpath, tilde) : [];
}

const GRASS_SESSION: Record<string, { values: Set<string>; letters: string; query: Set<string>; skip: Set<string>; skipLetters: string; require?: string }> = {
  doas: { values: new Set<string>(), letters: "aCu", query: new Set<string>(), skip: new Set<string>(), skipLetters: "" },
  pkexec: { values: new Set(["--user"]), letters: "", query: new Set<string>(), skip: new Set<string>(), skipLetters: "", require: "--keep-cwd" },
  setpriv: { values: new Set(["--reuid", "--regid", "--groups", "--securebits", "--inh-caps", "--ambient-caps", "--bounding-set", "--selinux-label", "--apparmor-profile"]), letters: "", query: new Set(["--dump"]), skip: new Set<string>(), skipLetters: "" },
  unshare: { values: new Set(["--propagation", "--setuid", "--setgid", "--map-user", "--map-group", "--map-users", "--map-groups"]), letters: "SG", query: new Set<string>(), skip: new Set(["--root", "--wd"]), skipLetters: "Rw" },
  "systemd-run": { values: new Set(["--property", "--setenv", "--uid", "--gid", "--slice", "--unit", "--description", "--nice", "--working-directory", "--machine", "--host"]), letters: "pE", query: new Set<string>(), skip: new Set(["--working-directory", "--machine", "--host"]), skipLetters: "MH", require: "--scope" },
  "dbus-run-session": { values: new Set(["--config-file", "--dbus-daemon"]), letters: "", query: new Set<string>(), skip: new Set<string>(), skipLetters: "" },
};

function grassSessionWrites(words: string[], home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "su" || head === "sg" || head === "runuser") {
    let login = false, call: string | undefined, user = false, viaUser = false, bare: string | undefined;
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") {
        if (head === "runuser" && !login && at + 1 < args.length) return grassWrites(args.slice(at + 1), "", home, cdpath, tilde);
        break;
      }
      if (word === "-") { login = true; continue; }
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const name = grassResolveLong(eq === -1 ? word : word.slice(0, eq), ["--help", "--version", "--login", "--command", "--session-command", "--shell", "--group", "--supp-group", "--user", "--whitelist-environment"]);
        if (name === null) return [];
        if (name === "--help" || name === "--version") return [];
        if (name === "--login") login = true;
        else if (name === "--command" || name === "--session-command") call = eq === -1 ? args[++at] : word.slice(eq + 1);
        else if (name !== undefined && ["--shell", "--group", "--supp-group", "--user", "--whitelist-environment"].includes(name)) {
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
      if (head === "runuser" && viaUser) return login ? [] : grassWrites(args.slice(at), "", home, cdpath, tilde);
      if (!user) { user = true; continue; }
      if (head === "sg" && bare === undefined) bare = word;
    }
    if (login) return [];
    if (call !== undefined) return grassCallWrites(call, home, exportedCdpath(cdpath), exportedTilde(tilde));
    return bare !== undefined ? grassCallWrites(bare, home, exportedCdpath(cdpath), exportedTilde(tilde)) : [];
  }
  const spec = GRASS_SESSION[head]!;
  let required = spec.require === undefined, dir: GrassDir = "";
  const known = [...spec.values, ...spec.query, ...spec.skip, "--help", "--version", ...(spec.require ? [spec.require] : [])];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return required && args[at] ? grassPlaced(grassWrites(args.slice(at), "", home, cdpath, tilde), dir, home, tilde) : []; }
    if (!word.startsWith("-") || word === "-") return required ? grassPlaced(grassWrites(args.slice(at), "", home, cdpath, tilde), dir, home, tilde) : [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = grassResolveLong(eq === -1 ? word : word.slice(0, eq), known);
      if (name === null) return [];
      if (name === "--help" || name === "--version" || (name !== undefined && spec.query.has(name))) return [];
      const value = eq === -1 ? args[at + 1] : word.slice(eq + 1);
      if (head === "unshare" && name === "--wd") { dir = grassChdir(dir, value, home, tilde); if (eq === -1) at++; continue; }
      if (head === "systemd-run" && name === "--working-directory") {
        dir = grassChdir(dir, value, home, tilde);
        if (eq === -1) at++;
        continue;
      }
      if (name !== undefined && spec.skip.has(name)) return [];
      if (name !== undefined && spec.values.has(name) && name !== "--working-directory" && !(value?.startsWith("WorkingDirectory=")) && !value) return [];
      if (name === spec.require) required = true;
      if (head === "systemd-run" && name === "--property" && value?.startsWith("WorkingDirectory=")) {
        const moved = value.slice("WorkingDirectory=".length);
        dir = grassChdir(dir, moved, home, tilde);
      }
      if (eq === -1 && name !== undefined && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h") return [];
      if (head === "unshare" && letter === "w") {
        dir = grassChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1], home, tilde);
        consumed = j === word.length - 1;
        break;
      }
      if (head === "systemd-run" && letter === "p") {
        const value = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1];
        if (!value) return [];
        if (value?.startsWith("WorkingDirectory=")) {
          const moved = value.slice("WorkingDirectory=".length);
          dir = grassChdir(dir, moved, home, tilde);
        }
        consumed = j === word.length - 1;
        break;
      }
      if (spec.skipLetters.includes(letter)) return [];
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

interface GrassDelegatingSpec {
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

const grassDelegating = (values: string[], letters: string, extra: Partial<GrassDelegatingSpec> = {}): GrassDelegatingSpec => ({
  values: new Set(values), letters, query: new Set<string>(), queryLetters: "hV",
  skip: new Set<string>(), skipLetters: "", dash: new Set<string>(), dashSkip: new Set<string>(), words: 0, ...extra,
});

const GRASS_DELEGATING: Record<string, GrassDelegatingSpec> = {
  strace: grassDelegating(["--output", "--trace", "--env", "--string-limit", "--columns", "--detach-on", "--inject", "--path-filter", "--syscall-times", "--user", "--abbrev", "--raw", "--read", "--write", "--fault", "--status", "--quiet", "--silence", "--decode-fds", "--decode-pids"], "oeEsabIPSuX", { skip: new Set(["--attach"]), skipLetters: "p" }),
  ltrace: grassDelegating(["--output", "--trace", "--library", "--exclude", "--debug", "--indent", "--align", "--string-maxlength"], "oelxsu", { skip: new Set(["--attach"]), skipLetters: "p" }),
  valgrind: grassDelegating(["--tool", "--log-file", "--xml-file", "--suppressions", "--vgdb-prefix", "--leak-check", "--show-leak-kinds", "--errors-for-leak-kinds", "--track-origins", "--main-stacksize", "--max-stackframe", "--num-callers", "--gen-suppressions", "--trace-children", "--child-silent-after-fork", "--fair-sched", "--log-fd", "--xml-fd", "--input-fd", "--smc-check", "--read-var-info", "--sim-hints", "--vgdb", "--vgdb-error", "--fullpath-after", "--extra-debuginfo-path", "--error-exitcode"], "", { queryLetters: "h" }),
  "perf-stat": grassDelegating(["--output", "--event", "--pid", "--tid", "--cpu", "--field-separator", "--interval-print", "--interval-count", "--log-fd", "--pre", "--post", "--repeat", "--timeout", "--cgroup", "--for-each-cgroup", "--scale"], "oeptCxI", { queryLetters: "h" }),
  "perf-record": grassDelegating(["--output", "--event", "--pid", "--tid", "--cpu", "--freq", "--count", "--mmap-pages", "--call-graph", "--data", "--switch-output", "--switch-max-files", "--buffer-size", "--weight", "--transaction", "--clockid"], "oeptCFcm", { queryLetters: "h" }),
  setarch: grassDelegating([], "", { words: 1 }),
  linux32: grassDelegating([], ""),
  linux64: grassDelegating([], ""),
  script: grassDelegating(["--output-file", "--input-file", "--log-io", "--log-timing", "--log-out", "--log-in", "--flush-time"], "OIBT"),
  mpirun: grassDelegating(["--np", "--n", "--host", "--hostfile", "--machinefile", "--map-by", "--rank-by", "--bind-to", "--prefix", "--report-bindings", "--display-map", "--tune", "--hetero-nodes"], "", {
    queryLetters: "", dash: new Set(["-np", "-n", "-host", "-hostfile", "-machinefile", "-x", "-prefix", "-map-by", "-rank-by", "-bind-to"]),
    dashSkip: new Set(["-wdir", "-wd"]), skip: new Set(["--wdir", "--wd"]),
  }),
  watchexec: grassDelegating(["--watch", "--exts", "--filter", "--ignore", "--delay", "--debounce", "--timeout", "--signal", "--project-origin", "--filter-file", "--ignore-file", "--poll", "--shell"], "wefs", { skip: new Set(["--workdir"]) }),
  parallel: grassDelegating(["--jobs", "--joblog", "--tagstring", "--delay", "--timeout", "--max-args", "--max-procs", "--replace", "--halt", "--retries", "--results"], "jnPI", { query: new Set(["--citation"]), skip: new Set(["--workdir", "--wd"]) }),
  fakeroot: grassDelegating(["--libpath", "--faked", "--load", "--save"], "lis"),
  eatmydata: grassDelegating([], ""),
  torsocks: grassDelegating([], "", { query: new Set(["--shell"]) }),
  proxychains: grassDelegating(["--config-file"], "f"),
  proxychains4: grassDelegating(["--config-file"], "f"),
  catchsegv: grassDelegating([], ""),
  srun: grassDelegating(["--ntasks", "--cpus-per-task", "--nodes", "--partition", "--time", "--account", "--job-name", "--output", "--error", "--mem", "--gres", "--qos", "--constraint", "--reservation", "--nodelist", "--exclude", "--cpu-bind", "--mem-bind", "--distribution", "--hint", "--threads-per-core", "--sockets-per-node", "--cores-per-socket", "--ntasks-per-node", "--ntasks-per-socket", "--ntasks-per-core", "--mincpus", "--tmp", "--signal", "--kill-command"], "ncNptAJoewxdm", { skip: new Set(["--chdir"]), skipLetters: "D" }),
};
GRASS_DELEGATING.mpiexec = GRASS_DELEGATING.mpirun!;

function grassDelegatingWrites(words: string[], home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = GRASS_DELEGATING[head]!;
  const args = words.slice(1);
  let at = 0, call: string | undefined, dir: GrassDir = "";
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (head !== "script") break;
      continue;
    }
    if (word === "-h" && spec.queryLetters === "" && spec.dash.size) return [];
    if (word === "-V" && spec.queryLetters === "" && spec.dash.size) return [];
    const dashSkip = [...spec.dashSkip].find((dash) => word === dash || word.startsWith(`${dash}=`));
    if (dashSkip !== undefined) {
      dir = grassChdir(dir, word === dashSkip ? args[at + 1] : word.slice(dashSkip.length + 1), home, tilde);
      if (word === dashSkip) at++;
      continue;
    }
    if (spec.dash.has(word)) { at++; continue; }
    if ([...spec.dash].some((dash) => word.startsWith(dash) && /^(?:=|\d)/.test(word.slice(dash.length)))) continue;
    if (word === "-mca" || word === "--mca") { at += 2; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = grassResolveLong(eq === -1 ? word : word.slice(0, eq), [...spec.values, ...spec.query, ...spec.skip, "--help", "--version", ...(head === "script" ? ["--command"] : [])]);
      if (name === null) return [];
      if (name === "--help" || name === "--version" || (name !== undefined && spec.query.has(name))) return [];
      if (name !== undefined && spec.skip.has(name)) {
        if (!["mpirun", "mpiexec", "srun", "watchexec", "parallel"].includes(head)) return [];
        dir = grassChdir(dir, eq === -1 ? args[at + 1] : word.slice(eq + 1), home, tilde);
        if (eq === -1) at++;
        continue;
      }
      if (head === "script" && name === "--command") { call = eq === -1 ? args[++at] : word.slice(eq + 1); continue; }
      if (name !== undefined && spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && name !== undefined && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (spec.queryLetters.includes(letter)) return [];
      if (spec.skipLetters.includes(letter)) {
        if (head !== "srun") return [];
        dir = grassChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1], home, tilde);
        consumed = j === word.length - 1;
        break;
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
  if (head === "script") return call === undefined ? [] : grassCallWrites(call, home, exportedCdpath(cdpath), exportedTilde(tilde));
  if ((head === "watchexec" || head === "parallel") && args[at] !== undefined && /\s/.test(args[at]!)) return grassPlaced(grassCallWrites(args[at]!, home, exportedCdpath(cdpath), exportedTilde(tilde)), dir, home, tilde);
  if (head === "setarch" && args[at] === "") return [];
  let rest = args.slice(at + spec.words);
  if (head === "setarch") while (rest[0]?.startsWith("-") && rest[0] !== "--") rest = rest.slice(1);
  return rest.length ? grassPlaced(grassWrites(rest, "", home, cdpath, tilde), dir, home, tilde) : [];
}


function grassJsRunnerWrites(words: string[], home: HomeState = defaultHome(), cdpath: CdpathState = defaultCdpath(), tilde: TildeState = defaultTilde()): string[] {
  const head = path.basename(words[0] ?? "");
  let at = 1, dir: GrassDir = "", call: string | undefined;
  const dirLongs = head === "pnpm" || head === "pnpx" ? ["--dir"] : head === "yarn" || head === "bun" ? ["--cwd"] : ["--prefix"];
  const valueLongs = new Set(["--filter", "--filter-prod", "--prefix", "--package", "--registry", "--tag", "--shell", "--userconfig", "--cache", "--loglevel", "--workspace", "--node-options"]);
  const options = (): boolean => {
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") { at++; return true; }
      if (!word.startsWith("-") || word === "-") return true;
      if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-v") return false;
      const eq = word.indexOf("=");
      const name = word.startsWith("--") ? (eq === -1 ? word : word.slice(0, eq)) : word;
      const attached = eq === -1 ? undefined : word.slice(eq + 1);
      if ((head === "npm" || head === "npx" || head === "pnpx") && (name === "--call" || name === "-c")) {
        call = attached ?? words[at + 1];
        if (!call) return false;
        if (attached === undefined) at++;
        continue;
      }
      if (dirLongs.includes(name) || ((head === "pnpm" || head === "pnpx") && name === "-C")) {
        dir = grassChdir(dir, attached ?? words[at + 1], home, tilde);
        if (attached === undefined) at++;
        continue;
      }
      if ((head === "pnpm" || head === "pnpx") && /^-C./.test(word)) { dir = grassChdir(dir, word.slice(2), home, tilde); continue; }
      if (valueLongs.has(name) || ["-p", "-F", "-w"].includes(name)) {
        if (!(attached ?? words[at + 1])) return false;
        if (attached === undefined) at++;
        continue;
      }
      if (/^-[a-zA-Z]*[pFw]./.test(word)) continue;
    }
    return true;
  };
  if (!options()) return [];
  const subs: Record<string, string[]> = { pnpm: ["exec", "dlx"], npm: ["exec", "x"], yarn: ["exec", "dlx"], bun: ["x"], npx: [], pnpx: [], bunx: [] };
  if (subs[head]!.length) {
    if (!subs[head]!.includes(words[at] ?? "")) return [];
    at++;
    if (!options()) return [];
  }
  if (call !== undefined) return grassPlaced(grassCallWrites(call, home, exportedCdpath(cdpath), exportedTilde(tilde)), dir, home, tilde);
  return words[at] ? grassPlaced(grassWrites(words.slice(at), "", home, cdpath, tilde), dir, home, tilde) : [];
}

function grassWrites(words: string[], inherited: GrassDir = "", homeIn: HomeState = defaultHome(), cdpathIn: CdpathState = defaultCdpath(), tildeIn: TildeState = defaultTilde()): string[] {
  let home: HomeState = { ...homeIn };
  let cdpath: CdpathState = { ...cdpathIn };
  let tilde: TildeState = { ...tildeIn };
  if (/^[A-Za-z_]\w*=/.test(words[0] ?? "")) { applyHomeAssign(home, words[0]!, tildeIn); applyCdpathAssign(cdpath, words[0]!, home, true, tildeIn); applyOldAssign(tilde, words[0]!, homeIn, true); return grassWrites(words.slice(1), inherited, home, cdpath, tilde); }
  if (["then", "else", "do", "!", "{", "}", "if", "elif", "while", "until", "coproc"].includes(words[0] ?? "")) return grassWrites(words.slice(1), inherited, home, cdpath, tilde);
  const head = path.basename(words[0] ?? "");
  if (/^grass\d*$/.test(head)) {
    const at = words.indexOf("--exec");
    if (at === -1 || words.slice(1, at).some((word) => ["-h", "-help", "--help", "-v", "--version", "--config"].includes(word) || word.startsWith("--config="))) return [];
    return words[at + 1] ? grassWrites(words.slice(at + 1), "", home, cdpath, tilde) : [];
  }
  if (head === "chroot") {
    let skipChdir = false, at = 1;
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") { at++; break; }
      if (!word.startsWith("-") || word === "-") break;
      if (!word.startsWith("--")) return [];
      const eq = word.indexOf("=");
      const long = grassLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["groups", "userspec", "skip-chdir", "help", "version"]);
      if (long === undefined || long === "help" || long === "version") return [];
      if (long === "skip-chdir") { if (eq !== -1) return []; skipChdir = true; continue; }
      if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1) at++;
    }
    if (words[at] !== "/" || !words[at + 1]) return [];
    return skipChdir ? grassWrites(words.slice(at + 1), inherited, home, cdpath, tilde) : grassPlaced(grassWrites(words.slice(at + 1), "", home, cdpath, tilde), "/", home, tildeIn);
  }
  if (["env", "sudo", "nice", "exec", "command", "builtin", "time", "nohup"].includes(head)) {
    const wrapper = WRAPPERS[head]!;
    const longs: Record<string, string[]> = {
      env: ["ignore-environment", "null", "unset", "chdir", "split-string", "block-signal", "default-signal", "ignore-signal", "list-signal-handling", "debug", "help", "version", "argv0"],
      sudo: ["askpass", "background", "bell", "chdir", "chroot", "close-from", "command-timeout", "edit", "group", "help", "host", "list", "login", "non-interactive", "other-user", "preserve-env", "preserve-groups", "prompt", "remove-timestamp", "reset-timestamp", "role", "set-home", "shell", "stdin", "type", "user", "validate", "version"],
      time: ["append", "format", "output", "portability", "verbose", "help", "version"],
      nice: ["adjustment", "help", "version"],
    };
    let at = 1, dir: GrassDir = inherited, chdirSeen = false, preserveHome = false, homeAssigned = false, preserveCdpath = false, cdpathAssigned = false, preserveOld = false, oldAssigned = false;
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) { if (head === "env" || head === "sudo") { if (applyHomeAssign(home, word, tildeIn)) homeAssigned = true; if (applyCdpathAssign(cdpath, word, home, true, tildeIn)) cdpathAssigned = true; if (applyOldAssign(tilde, word, homeIn, true)) oldAssigned = true; } continue; }
      if (word === "-" && head === "env") { home = { home: "", homeKnown: true, homeSet: false }; cdpath = { value: undefined, known: true, exported: false }; tilde = unsetTilde(tilde); continue; }
      if (!word.startsWith("-") || word === "-") break;
      if (word === "--") { at++; break; }
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const raw = eq === -1 ? word.slice(2) : word.slice(2, eq);
        const attached = eq === -1 ? undefined : word.slice(eq + 1);
        const long = longs[head] ? grassLong(raw, longs[head]!) : grassLong(raw, ["help", "version"]);
        if (longs[head] && long === undefined) return [];
        if (long === "help" || long === "version" || (head === "sudo" && long !== undefined && ["list", "edit", "validate", "login", "shell", "remove-timestamp", "reset-timestamp"].includes(long))) return [];
        if (head === "env" && long === "split-string") {
          const value = attached ?? words[at + 1];
          if (value === undefined) return [];
          return grassWrites(["env", ...splitStringWords(value), ...words.slice(at + (attached === undefined ? 2 : 1))], dir, home, cdpath, tilde);
        }
        if ((head === "env" || head === "sudo") && long === "chdir") {
          if (head === "sudo" && chdirSeen) return [];
          chdirSeen = true;
          dir = grassDir(attached ?? words[at + 1], homeIn, tildeIn);
          if (attached === undefined) at++;
          continue;
        }
        if (head === "sudo" && long === "chroot") return [];
        if (head === "env" && long === "ignore-environment") { home = { home: "", homeKnown: true, homeSet: false }; cdpath = { value: undefined, known: true, exported: false }; tilde = unsetTilde(tilde); continue; }
        if (head === "sudo" && long === "preserve-env") { if (attached === undefined || attached.split(",").includes("HOME")) preserveHome = true; if (attached !== undefined && attached.split(",").includes("CDPATH")) preserveCdpath = true; if (attached === undefined || attached.split(",").includes("OLDPWD")) preserveOld = true; continue; }
        if (head === "env" && long === "unset") {
          if (!(attached ?? words[at + 1])) return [];
          if ((attached ?? words[at + 1]) === "HOME") home = { home: "", homeKnown: true, homeSet: false };
          if ((attached ?? words[at + 1]) === "CDPATH") cdpath = { value: undefined, known: true, exported: false };
          if ((attached ?? words[at + 1]) === "OLDPWD") tilde = unsetTilde(tilde);
          if (attached === undefined) at++;
          continue;
        }
        if (head === "sudo" && (long === "user" || long === "group") && !(attached ?? words[at + 1])) return [];
        if (head === "env" && long === "argv0") { if (attached === undefined) at++; continue; }
        if (head === "sudo" && (long === "close-from" || long === "command-timeout")) {
          if (!(attached ?? words[at + 1])) return [];
          if (attached === undefined) at++;
          continue;
        }
        if (long !== undefined && ["adjustment", "format", "output", "host", "role", "type", "other-user"].includes(long) && !(head === "time" && long === "format") && !(attached ?? words[at + 1])) return [];
        if (long !== undefined && wrapper.values.has(`--${long}`) && attached === undefined) at++;
        continue;
      }
      if (head === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
      if (head === "builtin") return [];
      let consumed = false;
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        const rest = i + 1 < word.length ? word.slice(i + 1) : undefined;
        if (head === "time" && letter === "V") return [];
        if (head === "sudo" && ["h", "V", "l", "e", "K", "v", "i", "s"].includes(letter)) return [];
        if (head === "env" && letter === "S") {
          const value = rest ?? words[at + 1];
          if (value === undefined) return [];
          return grassWrites(["env", ...splitStringWords(value), ...words.slice(at + (rest === undefined ? 2 : 1))], dir, home, cdpath, tilde);
        }
        if ((head === "env" && letter === "C") || (head === "sudo" && letter === "D")) {
          if (head === "sudo" && chdirSeen) return [];
          chdirSeen = true;
          dir = grassDir(rest ?? words[at + 1], homeIn, tildeIn);
          consumed = rest === undefined;
          break;
        }
        if (head === "sudo" && letter === "R") return [];
        if (head === "env" && letter === "i") { home = { home: "", homeKnown: true, homeSet: false }; cdpath = { value: undefined, known: true, exported: false }; tilde = unsetTilde(tilde); continue; }
        if (head === "sudo" && letter === "E") { preserveHome = true; preserveOld = true; continue; }
        if (head === "env" && letter === "u") {
          if (!(rest ?? words[at + 1])) return [];
          if ((rest ?? words[at + 1]) === "HOME") home = { home: "", homeKnown: true, homeSet: false };
          if ((rest ?? words[at + 1]) === "CDPATH") cdpath = { value: undefined, known: true, exported: false };
          if ((rest ?? words[at + 1]) === "OLDPWD") tilde = unsetTilde(tilde);
          consumed = rest === undefined;
          break;
        }
        if (head === "sudo" && (letter === "u" || letter === "g")) {
          if (!(rest ?? words[at + 1])) return [];
          consumed = rest === undefined;
          break;
        }
        if (wrapper.letters.includes(letter)) {
          if (((head === "time" && letter === "o") || head === "nice" || (head === "sudo" && ["T", "r", "t"].includes(letter))) && !(rest ?? words[at + 1])) return [];
          consumed = rest === undefined;
          break;
        }
      }
      if (consumed) at++;
    }
    if (head === "sudo" && !preserveHome && !homeAssigned) home = { home: "", homeKnown: false, homeSet: true };
    if (head === "sudo" && !preserveCdpath && !cdpathAssigned) cdpath = { value: undefined, known: true, exported: false };
    if (head === "sudo" && !preserveOld && !oldAssigned) tilde = unsetTilde(tilde);
    return words[at] ? grassPlaced(grassWrites(words.slice(at), "", home, cdpath, tilde), dir, home, tildeIn) : [];
  }
  if (head === "stdbuf" || head === "ionice" || head === "setsid" || head === "xargs") {
    const spec: Record<string, { values: Set<string>; letters: string; longs: string[] }> = {
      stdbuf: { values: new Set(["--input", "--output", "--error"]), letters: "ioe", longs: ["input", "output", "error", "help", "version"] },
      ionice: { values: new Set(["--class", "--classdata", "--pid", "--uid"]), letters: "cnpu", longs: ["class", "classdata", "pid", "uid", "tolerant", "help", "version"] },
      setsid: { values: new Set<string>(), letters: "", longs: ["wait", "ctty", "help", "version"] },
      xargs: { values: new Set(["--replace", "--max-lines", "--max-args", "--max-procs", "--max-chars", "--delimiter", "--eof", "--arg-file", "--process-slot-var"]), letters: "ILnPsdEa", longs: ["replace", "max-lines", "max-args", "max-procs", "max-chars", "delimiter", "eof", "arg-file", "process-slot-var", "null", "verbose", "interactive", "exit", "no-run-if-empty", "open-tty", "show-limits", "help", "version"] },
    };
    const { values, letters, longs } = spec[head]!;
    const args = words.slice(1);
    let at = 0;
    while (args[at]?.startsWith("-") && args[at] !== "--") {
      const word = args[at]!;
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const long = grassLong(eq === -1 ? word.slice(2) : word.slice(2, eq), longs);
        if (long === "help" || long === "version") return [];
        if (long !== undefined && values.has(`--${long}`)) {
          if (!(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
          at += eq === -1 ? 2 : 1;
        } else at++;
        continue;
      }
      if ((head === "ionice" || head === "setsid") && /^-[a-zA-Z]*[hV]/.test(word)) return [];
      let consumed = false;
      for (let i = 1; i < word.length; i++) {
        if (letters.includes(word[i]!)) {
          if (!(i + 1 < word.length ? word.slice(i + 1) : args[at + 1])) return [];
          consumed = i === word.length - 1;
          break;
        }
      }
      at += consumed ? 2 : 1;
    }
    if (args[at] === "--") at++;
    return args[at] ? grassWrites(args.slice(at), "", home, cdpath, tilde) : [];
  }
  if (head === "timeout") {
    const args = words.slice(1);
    let at = 0;
    while (args[at]?.startsWith("-")) {
      const word = args[at]!;
      if (word === "--") { at++; break; }
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const long = grassLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["signal", "kill-after", "foreground", "preserve-status", "verbose", "help", "version"]);
        if (long === undefined || long === "help" || long === "version") return [];
        if (long === "signal" || long === "kill-after") {
          if (!(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
          at += eq === -1 ? 2 : 1;
        } else at++;
        continue;
      }
      let consumed = false;
      for (let i = 1; i < word.length; i++) {
        if (word[i] === "k" || word[i] === "s") {
          if (!(i + 1 < word.length ? word.slice(i + 1) : args[at + 1])) return [];
          consumed = i === word.length - 1;
          break;
        }
      }
      at += consumed ? 2 : 1;
    }
    return args[at] && args[at + 1] ? grassWrites(args.slice(at + 1), "", home, cdpath, tilde) : [];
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
      targets.push(...(word === "-exec" || word === "-ok" ? grassWrites(inner, "", home, cdpath, tilde) : grassPlaced(grassWrites(inner, "", home, cdpath, tilde), undefined, home, tilde)));
      at = end;
    }
    return [...new Set(targets)];
  }
  if (/^-?(?:sh|bash|dash|ash|ksh|mksh|zsh|fish|csh|tcsh)$/.test(head)) return grassShellStringWrites(words, home, cdpath, tilde);
  if (head === "perf") {
    const sub = words[1];
    return sub === "stat" || sub === "record" ? grassDelegatingWrites([`perf-${sub}`, ...words.slice(2)], home, cdpath, tilde) : [];
  }
  if (Object.hasOwn(GRASS_DELEGATING, head)) return grassDelegatingWrites(words, home, cdpath, tilde);
  if (head === "eval") { const rest = words[1] === "--" ? words.slice(2) : words.slice(1); return rest.length ? grassCallWrites(rest.join(" "), home, cdpath, tilde) : []; }
  if (["pnpm", "npm", "npx", "pnpx", "yarn", "bun", "bunx"].includes(head)) return grassJsRunnerWrites(words, home, cdpath, tilde);
  if (Object.hasOwn(GRASS_RUNNERS, head)) return grassRunnerWrites(words, home, cdpath, tilde);
  if (Object.hasOwn(GRASS_LAUNCHERS, head)) return grassLauncherWrites(words, home, cdpath, tilde);
  if (head === "su" || head === "sg" || head === "runuser" || Object.hasOwn(GRASS_SESSION, head)) return grassSessionWrites(words, home, cdpath, tilde);
  return grassModuleWrites(words);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  let noexec = false;
  const stack: boolean[] = [];
  let depth = 0;
  return segments(line, cwd).flatMap(({ words, raw, dir, dirKnown, writes, depth: segmentDepth, noexec: segmentNoexec, home, homeKnown, homeSet, cdpath, cdpathKnown, cdpathExported, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown }) => {
    const segmentHome: HomeState = { home, homeKnown, homeSet };
    const segmentCdpath: CdpathState = { value: cdpath ?? undefined, known: cdpathKnown, exported: cdpathExported };
    const segmentTilde: TildeState = { oldDir, oldKnown, oldExported, oldPlaced, pwd: pwd ?? undefined, pwdKnown, here: dir };
    while (depth < segmentDepth) { stack.push(noexec); depth++; }
    while (depth > segmentDepth) { noexec = stack.pop()!; depth--; }
    const here = dir;
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const named = [...writes, ...(edits ? rest.filter((word) => word !== "" && !word.startsWith("-")) : [])].filter(Boolean)
      .filter((target) => !/^~[^/]/.test(target) || /^~[-+](?:$|\/)/.test(target)).flatMap((target) => {
        const expanded = expandTilde(target, segmentHome, segmentTilde, here);
        return expanded === undefined || expanded.path === "" ? [] : [path.resolve(here, expanded.path)];
      });
    const setState = grassSetNoexec(raw, segmentNoexec);
    if (setState !== undefined) { noexec = setState; return named; }
    if (segmentNoexec) return [];
    const grass = [...new Set(grassWrites(raw, "", segmentHome, segmentCdpath, segmentTilde).flatMap((target) => {
      const expanded = expandTilde(target, segmentHome, segmentTilde, here);
      return expanded === undefined || expanded.path === "" || !(dirKnown || expanded.shell || path.isAbsolute(expanded.path)) ? [] : [path.resolve(here, expanded.path)];
    }))].filter((target) => !named.includes(target));
    return [...named, ...grass];
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, home, homeKnown, homeSet, oldDir, oldKnown, oldExported, oldPlaced, pwd, pwdKnown }) => {
    const segmentTilde: TildeState = { oldDir, oldKnown, oldExported, oldPlaced, pwd: pwd ?? undefined, pwdKnown, here: dir };
    const segmentHome: HomeState = { home, homeKnown, homeSet };
    let base = dir, args = rest;
    if (verb === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1)) if (args[0] === "-C" && args[1]) { const expanded = expandTilde(args[1], segmentHome, segmentTilde, dir); if (expanded !== undefined && expanded.path !== "") base = path.resolve(base, expanded.path); }
      if (args[0] !== "rm") return [];
      args = args.slice(1);
    } else if (verb !== "rm" && verb !== "unlink") return [];
    return args.filter((word) => !word.startsWith("-")).flatMap((target) => {
      const expanded = expandTilde(target, segmentHome, segmentTilde, dir);
      return expanded === undefined || expanded.path === "" ? [] : [path.resolve(base, expanded.path)];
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
