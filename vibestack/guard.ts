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

const WRAPPER_LONG: Record<string, { values: string[]; names: string[]; stop: string[] }> = {
  env: { values: ["unset", "chdir", "split-string", "argv0"], names: ["ignore-environment", "ignore-signal", "block-signal", "default-signal", "list-signal-handling", "null", "debug", "help", "version"], stop: ["help", "version"] },
  sudo: { values: ["user", "group", "prompt", "host", "chdir", "other-user", "role", "type", "close-from", "command-timeout", "login-class", "chroot"], names: ["list", "remove-timestamp", "validate", "non-interactive", "login", "shell", "edit", "set-home", "background", "bell", "stdin", "askpass", "preserve-env", "preserve-groups", "help", "version"], stop: ["list", "remove-timestamp", "login", "shell", "edit", "chroot", "help", "version"] },
  time: { values: ["output", "format"], names: ["append", "portability", "verbose", "help", "version"], stop: ["help", "version"] },
  nice: { values: ["adjustment"], names: ["help", "version"], stop: ["help", "version"] },
  command: { values: [], names: ["help", "version"], stop: ["help", "version"] },
  builtin: { values: [], names: ["help", "version"], stop: ["help", "version"] },
  nohup: { values: [], names: ["help", "version"], stop: ["help", "version"] },
  exec: { values: [], names: ["help", "version"], stop: ["help", "version"] },
};

const wrapperLong = (name: string, word: string): { option?: string; ambiguous: boolean; eq: number } | undefined => {
  const spec = WRAPPER_LONG[name];
  if (!spec || !word.startsWith("--")) return undefined;
  const eq = word.indexOf("=");
  const given = eq === -1 ? word.slice(2) : word.slice(2, eq);
  if (!given) return undefined;
  const hits = [...spec.values, ...spec.names].filter((option) => option.startsWith(given));
  return hits.length === 1 ? { option: hits[0], ambiguous: false, eq } : { ambiguous: hits.length > 1, eq };
};

const archiveLong = (name: string, known: string[]): string | undefined => {
  if (known.includes(name)) return name;
  const hits = known.filter((long) => long.startsWith(name));
  return hits.length === 1 ? hits[0] : undefined;
};

type VarState = { value: string | undefined; known: boolean; exported: boolean; readonly?: boolean };
const varInitial = (name: string): VarState => ({ value: process.env[name], known: true, exported: process.env[name] !== undefined });
let homeCurrent: VarState = varInitial("HOME");
let cdpathCurrent: VarState = varInitial("CDPATH");
let oldpwdCurrent: VarState = { value: undefined, known: false, exported: true };
let pwdCurrent: VarState = { value: undefined, known: true, exported: true };
const cloneVar = (state: VarState): VarState => ({ ...state });
const exportedVar = (state: VarState): VarState => state.exported ? { ...state } : { value: undefined, known: true, exported: false };
type VarsState = Record<string, VarState>;
interface VarCtx { vars: VarsState; home: VarState; cdpath: VarState; oldpwd: VarState; pwd: VarState; dir?: string }
const SPECIAL_VARS = ["HOME", "CDPATH", "OLDPWD", "PWD"];
const varsInitial = (): VarsState => Object.fromEntries(Object.entries(process.env).filter(([name, value]) => value !== undefined && !SPECIAL_VARS.includes(name) && !ARCHIVE_ENV_VARS.includes(name)).map(([name, value]) => [name, { value, known: true, exported: true }]));
const cloneVars = (state: VarsState): VarsState => Object.fromEntries(Object.entries(state).map(([name, entry]) => [name, { ...entry }]));
const exportedVars = (state: VarsState): VarsState => Object.fromEntries(Object.entries(state).filter(([, entry]) => entry.exported && entry.value !== undefined).map(([name, entry]) => [name, { ...entry }]));
let varsCurrent: VarsState = {};
let childVarsCurrent: VarsState = {};
const lookupVar = (name: string, ctx: VarCtx): VarState | undefined =>
  name === "HOME" ? ctx.home : name === "CDPATH" ? ctx.cdpath : name === "OLDPWD" ? ctx.oldpwd
  : name === "PWD" ? { value: ctx.pwd.value ?? ctx.dir, known: ctx.pwd.known && (ctx.pwd.value !== undefined || ctx.dir !== undefined), exported: true }
  : ctx.vars[name];
const readableValue = (value: string): boolean => !/[$`*?{}\[\]\n]/.test(value);
const expandTilde = (target: string, home: VarState, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent, dir?: string): string | undefined => {
  if (/^~-(?=$|\/)/.test(target)) {
    if (!oldpwd.known) return undefined;
    return (oldpwd.value ?? "~-") + target.slice(2);
  }
  if (/^~\+(?=$|\/)/.test(target)) {
    if (!pwd.known) return undefined;
    if (pwd.value === undefined && dir === undefined) return undefined;
    return (pwd.value ?? dir!) + target.slice(2);
  }
  if (!/^~(?=$|\/)/.test(target)) return target;
  if (!home.known) return undefined;
  return (home.value === undefined ? os.homedir() : home.value) + target.slice(1);
};

const expandWord = (word: string, ctx: VarCtx): string => {
  let out = "";
  for (let i = 0; i < word.length; i++) {
    if (word[i] !== "$") { out += word[i]; continue; }
    let name = "", op = "", rest = "", raw = "";
    if (word[i + 1] === "{") {
      let depth = 0, end = -1;
      for (let j = i + 1; j < word.length; j++) {
        if (word[j] === "{") depth++;
        else if (word[j] === "}" && --depth === 0) { end = j; break; }
      }
      if (end === -1) { out += word[i]; continue; }
      raw = word.slice(i, end + 1);
      const found = /^\$\{([A-Za-z_]\w*)(:-|-|:\+|\+)?([\s\S]*)$/.exec(word.slice(i, end));
      if (!found || (found[2] === undefined && found[3] !== "")) { out += raw; i = end; continue; }
      name = found[1]!; op = found[2] ?? ""; rest = found[3] ?? "";
      i = end;
    } else {
      const found = /^\$([A-Za-z_]\w*)/.exec(word.slice(i));
      if (!found) { out += word[i]; continue; }
      raw = found[0]; name = found[1]!;
      i += raw.length - 1;
    }
    const state = lookupVar(name, ctx);
    const expandRest = () => {
      const expanded = expandWord(rest, ctx);
      if (/^~[-+]?(?=$|\/)/.test(expanded)) return expandTilde(expanded, ctx.home, ctx.oldpwd, ctx.pwd, ctx.dir) ?? raw;
      return expanded;
    };
    if (op === ":-" || op === "-") {
      if (state?.known && state.value !== undefined && !(op === ":-" && state.value === "")) out += readableValue(state.value) ? state.value : raw;
      else if (!state || state.known) out += expandRest();
      else out += raw;
    } else if (op === ":+" || op === "+") {
      if (state?.known && state.value !== undefined && !(op === ":+" && state.value === "")) out += expandRest();
      else if (state?.known) out += "";
      else out += raw;
    } else if (state?.known) out += state.value === undefined ? "" : readableValue(state.value) ? state.value : raw;
    else out += raw;
  }
  return out;
};
const expandAssignValue = (value: string, ctx: VarCtx): string | undefined => {
  if (/[`]|\$\(|\$['"]/.test(value) || /(?:^|:)~(?![-+/ :]|$)/.test(value)) return undefined;
  let out = value;
  if (/(?:^|:)(~-)(?=$|\/|:)/.test(out)) {
    if (!ctx.oldpwd.known) return undefined;
    out = out.replace(/(^|:)(~-)(?=$|\/|:)/g, `$1${ctx.oldpwd.value ?? "~-"}`);
  }
  if (/(?:^|:)(~\+)(?=$|\/|:)/.test(out)) {
    const base = ctx.pwd.value ?? ctx.dir;
    if (base === undefined || !ctx.pwd.known) return undefined;
    out = out.replace(/(^|:)(~\+)(?=$|\/|:)/g, `$1${base}`);
  }
  if (/(?:^|:)~(?=$|\/|$|:)/.test(out)) {
    if (!ctx.home.known) return undefined;
    const base = ctx.home.value === undefined ? os.homedir() : ctx.home.value;
    out = out.replace(/(^|:)~(?=$|\/|$|:)/g, `$1${base}`);
  }
  out = expandWord(out, ctx);
  if (/\$[A-Za-z_{(*?@#]/.test(out) || /[`*?{}\[\]]/.test(out)) return undefined;
  return out;
};
const expandArgs = (args: string[], ctx: VarCtx): string[] => args.map((word, at) =>
  word.includes(" ") && (at > 0 && ["-c", "--command", "--to-command"].includes(args[at - 1]!) || /^--(?:command|to-command)=/.test(word)) ? word : expandWord(word, ctx));

const archivePlace = (dir: string | undefined, target: string, home: VarState = homeCurrent, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent): string | undefined => {
  const cleaned = expandTilde(target, home, oldpwd, pwd, dir);
  if (cleaned === undefined || (cleaned === "" && target.startsWith("~"))) return undefined;
  return path.isAbsolute(cleaned) ? cleaned : dir === undefined ? undefined : path.resolve(dir, cleaned);
};

const archiveChdir = (dir: string | undefined, value: string | undefined, home: VarState = homeCurrent, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent, ctx?: VarCtx): string | undefined => {
  const expanded = value === undefined ? undefined : expandWord(value, ctx ?? { vars: varsCurrent, home, cdpath: cdpathCurrent, oldpwd, pwd, dir });
  if (expanded === undefined || expanded === "" || /[$`*?{}[\]]/.test(expanded) || (/^~[^/]/.test(expanded) && !/^~[-+](?=$|\/)/.test(expanded))) return undefined;
  return archivePlace(dir, expanded, home, oldpwd, pwd);
};

const archiveWrapperChdir = (head: string, word: string, next: string | undefined, wrapper: { values: Set<string>; letters: string }): { value: string | undefined; consumed: boolean } | undefined => {
  if (head !== "env" && head !== "sudo") return undefined;
  const long = /^--(ch|chd|chdi|chdir)(?:=(.*))?$/.exec(word);
  if (long && (head === "env" || long[1] !== "ch")) return long[2] !== undefined ? { value: long[2], consumed: false } : { value: next, consumed: true };
  if (!/^-[^-]/.test(word)) return undefined;
  const letter = head === "env" ? "C" : "D";
  for (let i = 1; i < word.length; i++) {
    if (word[i] === letter) return i + 1 < word.length ? { value: word.slice(i + 1).replace(/^=/, ""), consumed: false } : { value: next, consumed: true };
    if (wrapper.letters.includes(word[i]!)) return undefined;
  }
  return undefined;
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
      const moved = archiveWrapperChdir(name, word, words[at + 1], wrapper);
      if (moved) {
        if (!moved.value) return [];
        if (moved.consumed) at++;
        continue;
      }
      const long = wrapperLong(name, word);
      if (long?.ambiguous) return [];
      if (long?.option && WRAPPER_LONG[name]!.stop.includes(long.option)) return [];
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
        if (split !== undefined) { const inner = splitStringWords(split); if (inner[0] === "") return []; return simple([...words.slice(0, at - 1), ...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)]); }
      }
      if (name === "sudo" && /^-[^-]/.test(word)) {
        for (let i = 1; i < word.length; i++) {
          const letter = word[i]!;
          if (letter === "h" || letter === "V" || letter === "l" || letter === "K") return [];
          if ("ugpCUrtDT".includes(letter)) break;
        }
      }
      if ((name === "sudo" || name === "time") && /^-[^-]/.test(word)) {
        for (const letter of word.slice(1)) {
          if (letter === "V") return [];
          if (wrapper.letters.includes(letter)) break;
        }
      }
      if (long?.option && long.eq === -1 && WRAPPER_LONG[name]!.values.includes(long.option)) at++;
      else if (takesValue(word, wrapper)) at++;
    }
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
const frontRunDir = (words: string[], dir: string, known = true, home: VarState = homeCurrent, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent, vars: VarsState = varsCurrent, cdpath: VarState = cdpathCurrent): { dir: string; known: boolean } => {
  let at = 0, runDir = dir, runKnown = known;
  const ctx: VarCtx = { vars, home, cdpath, oldpwd, pwd, dir };
  for (;;) {
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { at++; continue; }
    const name = path.basename(expandWord(words[at] ?? "", ctx));
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name]! : undefined;
    if (!wrapper) break;
    const entryDir = runDir, entryKnown = runKnown;
    if (name === "env") {
      let split: string | undefined, splitAt = -1, movedDir = entryDir, movedKnown = entryKnown;
      for (let i = at + 1; i < words.length; i++) {
        const word = words[i]!;
        if (/^[A-Za-z_]\w*=/.test(word)) continue;
        if (!word.startsWith("-") || word === "-" || word === "--") break;
        const moved = archiveWrapperChdir("env", word, words[i + 1], wrapper);
        if (moved) {
          const next = archiveChdir(entryKnown ? entryDir : undefined, moved.value, home, oldpwd, pwd, ctx);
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
        return frontRunDir([...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)], movedDir, movedKnown, home, oldpwd, pwd, vars, cdpath);
      }
    }
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      const moved = archiveWrapperChdir(name, word, words[at + 1], wrapper);
      if (moved) {
        const next = archiveChdir(entryKnown ? entryDir : undefined, moved.value, home, oldpwd, pwd, ctx);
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

export interface Segment { words: string[]; raw: string[]; dir: string; dirKnown: boolean; writes: string[]; depth: number; runDir: string; runDirKnown: boolean; noexec: boolean; archiveEnv?: ArchiveEnvState; home?: string | null; homeKnown?: boolean; homeExported?: boolean; cdpath?: string | null; cdpathKnown?: boolean; cdpathExported?: boolean; oldpwd?: string | null; oldpwdKnown?: boolean; oldpwdExported?: boolean; pwd?: string | null; pwdKnown?: boolean; vars?: VarsState }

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

const expandVarValue = (value: string, home: VarState, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent, ctx?: VarCtx): string | undefined =>
  expandAssignValue(value, ctx ?? { vars: varsCurrent, home, cdpath: cdpathCurrent, oldpwd, pwd });
const setVar = (state: VarState, value: string, home: VarState, expand = true, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent, ctx?: VarCtx): void => {
  const expanded = expand ? expandVarValue(value, home, oldpwd, pwd, ctx) : /[$`*?{}[\]]/.test(value) ? undefined : value;
  if (expanded === undefined) { state.value = undefined; state.known = false; }
  else { state.value = expanded; state.known = true; }
};
const applyVarAssign = (state: VarState, word: string, name: string, home: VarState, exported?: boolean, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent, ctx?: VarCtx): boolean => {
  const found = new RegExp(`^${name}(\\+?)=(.*)$`).exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!state.known) return true;
    const rest = expandVarValue(found[2]!, home, oldpwd, pwd, ctx);
    if (rest === undefined) { state.value = undefined; state.known = false; }
    else state.value = (state.value ?? "") + rest;
  } else setVar(state, found[2]!, home, true, oldpwd, pwd, ctx);
  if (exported !== undefined) state.exported = exported;
  return true;
};
const dirOperand = (operand: string, state: { dir: string; known: boolean; home: VarState; cdpath: VarState; prefixCdpath?: VarState; oldpwd: VarState; pwd: VarState }): { dir: string; known: boolean } | undefined => {
  if (/^~[-+](?=$|\/)/.test(operand)) {
    const expanded = expandTilde(operand, state.home, state.oldpwd, state.pwd, state.dir);
    if (expanded === undefined) return { dir: state.dir, known: false };
    return path.isAbsolute(expanded) ? { dir: expanded, known: true } : { dir: state.known ? path.resolve(state.dir, expanded) : state.dir, known: state.known };
  }
  if (/^~(?=$|\/)/.test(operand)) {
    const expanded = expandTilde(operand, state.home);
    if (expanded === undefined) return { dir: state.dir, known: false };
    if (expanded === "") return undefined;
    return path.isAbsolute(expanded) ? { dir: expanded, known: true } : { dir: state.known ? path.resolve(state.dir, expanded) : state.dir, known: state.known };
  }
  if (/[$`*?{}[\]]/.test(operand) || /^~[^/]/.test(operand)) return { dir: state.dir, known: false };
  if (!path.isAbsolute(operand) && operand !== "." && operand !== ".." && !operand.startsWith("./") && !operand.startsWith("../")) {
    const cdpath = state.prefixCdpath ?? state.cdpath;
    if (!cdpath.known) return { dir: state.dir, known: false };
    if (cdpath.value) {
      const entries = cdpath.value.split(":");
      const candidates = [...new Set(entries.map((entry) => entry === "" || entry === "." ? path.resolve(state.dir, operand) : path.resolve(state.dir, entry, operand)))];
      if (candidates.length > 1) return { dir: state.dir, known: false };
      return { dir: candidates[0]!, known: entries.some((entry) => path.isAbsolute(entry)) || state.known };
    }
  }
  return path.isAbsolute(operand) ? { dir: operand, known: true } : { dir: state.known ? path.resolve(state.dir, operand) : state.dir, known: state.known };
};

interface DirEntry { dir: string; known: boolean }

const moveDir = (state: { dir: string; known: boolean; pushed: DirEntry[]; oldpwd: VarState; pwd: VarState; moved?: boolean; home: VarState; cdpath: VarState; prefixHome?: VarState; prefixCdpath?: VarState; prefixOldpwd?: VarState }, verb: string, args: string[]): void => {
  const remember = () => { state.oldpwd = { value: state.known ? state.dir : undefined, known: state.known, exported: true }; state.moved = true; };
  let operand: string | undefined, noMove = false, dashed = false, extra = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operand = args[at + 1]; dashed = true; extra = args.length > at + 2; break; }
    if (verb !== "cd" && /^-[n]+$/.test(word)) { noMove = true; continue; }
    if (verb === "cd" && /^-[LPe@]+$/.test(word)) continue;
    operand = word; extra = args.length > at + 1;
    break;
  }
  if (!dashed && (operand === "--help" || operand === "--version")) return;
  if (extra && (verb !== "pushd" || (!noMove && !/^[+-]\d+$/.test(operand ?? "")))) return;
  if (!dashed && operand !== undefined && operand !== "-" && /^[+-]/.test(operand) && !/^[+-]\d+$/.test(operand)) return;
  if (!dashed && verb === "cd" && operand !== undefined && operand !== "-" && operand.startsWith("-")) return;
  if (verb === "popd" && operand !== undefined && !/^[+-]\d+$/.test(operand)) return;
  const indexed = operand !== undefined && /^[+-]\d+$/.test(operand) ? Number(operand) : undefined;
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
      const back = state.pushed.pop();
      if (back && back.dir === "-") {
        const old = state.prefixOldpwd ?? state.oldpwd;
        if (!old.known) { remember(); state.known = false; }
        else if (old.value) { remember(); state.dir = path.resolve(state.dir, old.value); state.known = path.isAbsolute(old.value) || state.known; }
      } else if (back) { remember(); ({ dir: state.dir, known: state.known } = back); }
    } else if (indexed !== undefined && indexed > 0) drop(indexed);
    else if (indexed !== undefined && operand!.startsWith("-")) {
      const n = Math.abs(indexed);
      if (n < state.pushed.length) dropBottom(n);
      else if (n === state.pushed.length && state.pushed.length > 0) { const back = state.pushed.pop()!; remember(); if (back.dir === "-") { const old = state.prefixOldpwd ?? state.oldpwd; if (!old.known) state.known = false; else if (old.value) { state.dir = path.resolve(state.dir, old.value); state.known = path.isAbsolute(old.value) || state.known; } } else { state.dir = back.dir; state.known = back.known; } }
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
    remember();
    if (rotated[0]!.dir === "-") { const old = state.prefixOldpwd ?? state.oldpwd; if (!old.known) state.known = false; else if (old.value) { state.dir = path.resolve(state.dir, old.value); state.known = path.isAbsolute(old.value) || state.known; } }
    else { state.dir = rotated[0]!.dir; state.known = rotated[0]!.known; }
    state.pushed.length = 0; state.pushed.push(...rotated.slice(1).reverse());
    return;
  }
  if (verb === "pushd" && noMove) {
    if (operand === undefined) return;
    if (operand === "-") { state.pushed.push({ dir: "-", known: true }); return; }
    const target = dirOperand(operand, state);
    state.pushed.push(target ? { dir: target.dir, known: target.known } : { dir: state.dir, known: state.known });
    return;
  }
  if (verb === "pushd" && operand === undefined) {
    const top = state.pushed[state.pushed.length - 1];
    if (top) { remember(); state.pushed[state.pushed.length - 1] = { dir: state.dir, known: state.known }; state.dir = top.dir; state.known = top.known; }
    return;
  }
  if (operand === "-") {
    const back = state.prefixOldpwd ?? state.oldpwd;
    if (!back.known) { if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known }); remember(); state.known = false; return; }
    if (!back.value) { if (back.value === "") remember(); return; }
    if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
    const target = path.resolve(state.dir, back.value);
    const targetKnown = path.isAbsolute(back.value) || state.known;
    remember();
    state.dir = target; state.known = targetKnown;
    return;
  }
  if (operand === undefined) {
    const effective = state.prefixHome ?? state.home;
    if (effective.value === undefined && effective.known) return;
    remember();
    if (!effective.known) { state.known = false; return; }
    if (effective.value === "") return;
    if (path.isAbsolute(effective.value!)) { state.dir = effective.value!; state.known = true; }
    else if (state.known) state.dir = path.resolve(state.dir, effective.value!);
    return;
  }
  const target = dirOperand(operand, state);
  if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
  remember();
  if (target) { state.dir = target.dir; state.known = target.known; }
};


type ArchiveEnvEntry = { value: string; known: boolean; exported: boolean };
type ArchiveEnvState = Record<string, ArchiveEnvEntry>;
const ARCHIVE_ENV_VARS = ["TAR_OPTIONS", "ZIPOPT", "UNZIP", "XZ_DEFAULTS", "XZ_OPT", "BZIP2", "BZIP"];
const archiveEnvInitial = (): ArchiveEnvState => Object.fromEntries(ARCHIVE_ENV_VARS.filter((name) => process.env[name] !== undefined).map((name) => [name, { value: process.env[name]!, known: true, exported: true }]));
let archiveEnvCurrent: ArchiveEnvState = archiveEnvInitial();
const cloneArchiveEnv = (state: ArchiveEnvState): ArchiveEnvState => Object.fromEntries(Object.entries(state).map(([name, entry]) => [name, { ...entry }]));
const exportedArchiveEnv = (state: ArchiveEnvState): ArchiveEnvState => Object.fromEntries(Object.entries(state).filter(([, entry]) => entry.exported).map(([name, entry]) => [name, { ...entry }]));
const archiveEnvReadable = (value: string): boolean => !/[$`*?{}[\]]/.test(value) && !/(?:^|\s)~[^/\s]/.test(value);

const setArchiveEnv = (state: ArchiveEnvState, name: string, value: string, exported?: boolean): void => {
  state[name] = { value, known: archiveEnvReadable(value), exported: exported ?? state[name]?.exported ?? false };
};

const applyArchiveEnvAssign = (state: ArchiveEnvState, word: string, exported?: boolean, ctx?: VarCtx): boolean => {
  const found = /^([A-Za-z_]\w*)(\+?)=(.*)$/.exec(word);
  if (!found || !ARCHIVE_ENV_VARS.includes(found[1]!)) return false;
  const name = found[1]!;
  const given = ctx ? expandAssignValue(found[3]!, ctx) ?? found[3]! : found[3]!;
  if (found[2] === "+") {
    const old = state[name];
    if (!old) setArchiveEnv(state, name, given, exported);
    else {
      if (old.known && archiveEnvReadable(given)) old.value += given;
      else old.known = false;
      if (exported !== undefined) old.exported = exported;
    }
    return true;
  }
  setArchiveEnv(state, name, given, exported);
  return true;
};

const assignArchiveEnv = (raw: string[], state: ArchiveEnvState, ctx?: VarCtx): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (at === raw.length) { for (const word of assigns) applyArchiveEnvAssign(state, word, undefined, ctx); return; }
  if (assigns.length) return;
  for (;;) {
    const head = path.basename(raw[at] ?? "");
    if (head === "builtin") { at++; while (raw[at] === "--") at++; }
    else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
    else if (head === "time") { at++; while (raw[at] === "-p") at++; continue; }
    else break;
  }
  const verb = ctx ? expandWord(raw[at] ?? "", ctx) : raw[at] ?? "";
  if (!["export", "declare", "typeset", "readonly", "unset", "printf"].includes(verb)) return;
  const args = raw.slice(at + 1);
  if (verb === "unset") {
    if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
    for (const word of args) if (ARCHIVE_ENV_VARS.includes(word)) delete state[word];
    return;
  }
  if (verb === "printf") {
    let name: string | undefined, rest: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (word === "-v") { name = args[i + 1]; rest = args.slice(i + 2); break; }
      if (/^-v./.test(word)) { name = word.slice(2); rest = args.slice(i + 1); break; }
      if (word === "--" || !word.startsWith("-")) break;
    }
    if (name === undefined || !ARCHIVE_ENV_VARS.includes(name) || rest.length === 0) return;
    const given = ctx ? rest.map((word) => expandWord(word, ctx)) : rest;
    let value = "", next = 1, readable = true;
    for (let i = 0; i < given[0]!.length; i++) {
      if (given[0]![i] !== "%") { value += given[0]![i]; continue; }
      const kind = given[0]![++i];
      if (kind === "%") value += "%";
      else if (kind === "s") value += given[next++] ?? "";
      else readable = false;
    }
    if (readable) setArchiveEnv(state, name, value);
    else state[name] = { value: "", known: false, exported: state[name]?.exported ?? false };
    return;
  }
  if (args.some((word) => /^[+-][a-zA-Z]*[paA]/.test(word))) return;
  const unexport = verb === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  const markExport = verb === "export" && !unexport || (verb === "declare" || verb === "typeset") && args.some((word) => /^-[a-zA-Z]*x/.test(word));
  const dropExport = unexport || (verb === "declare" || verb === "typeset") && args.some((word) => /^\+[a-zA-Z]*x/.test(word));
  for (const word of args) applyArchiveEnvAssign(state, word, markExport ? true : dropExport ? false : undefined, ctx);
  for (const word of args) {
    if (!ARCHIVE_ENV_VARS.includes(word)) continue;
    if (markExport) state[word] = state[word] ? { ...state[word], exported: true } : { value: "", known: true, exported: true };
    else if (dropExport && state[word]) state[word] = { ...state[word], exported: false };
  }
};

const assignVar = (raw: string[], state: VarState, name: string, home: VarState, oldpwd: VarState = oldpwdCurrent, pwd: VarState = pwdCurrent, ctx?: VarCtx): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (at === raw.length) { for (const word of assigns) applyVarAssign(state, word, name, home, undefined, oldpwd, pwd, ctx); return; }
  if (assigns.length) return;
  for (;;) {
    const head = path.basename(raw[at] ?? "");
    if (head === "builtin") { at++; while (raw[at] === "--") at++; }
    else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
    else if (head === "time") { at++; while (raw[at] === "-p") at++; continue; }
    else break;
  }
  const verb = ctx ? expandWord(raw[at] ?? "", ctx) : raw[at] ?? "";
  if (!["export", "declare", "typeset", "readonly", "unset", "printf"].includes(verb)) return;
  const args = raw.slice(at + 1);
  if (verb === "unset") {
    if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
    if (args.filter((word) => word !== "--" && !/^-[a-zA-Z]+$/.test(word)).includes(name)) { state.value = undefined; state.known = true; state.exported = false; }
    return;
  }
  if (verb === "printf") {
    let target: string | undefined, rest: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (word === "-v") { target = args[i + 1]; rest = args.slice(i + 2); break; }
      if (/^-v./.test(word)) { target = word.slice(2); rest = args.slice(i + 1); break; }
      if (word === "--" || !word.startsWith("-")) break;
    }
    if (target !== name || rest.length === 0) return;
    const given = ctx ? rest.map((word) => expandWord(word, ctx)) : rest;
    let value = "", next = 1, readable = true;
    for (let i = 0; i < given[0]!.length; i++) {
      if (given[0]![i] !== "%") { value += given[0]![i]; continue; }
      const kind = given[0]![++i];
      if (kind === "%") value += "%";
      else if (kind === "s") value += given[next++] ?? "";
      else readable = false;
    }
    if (readable) setVar(state, value, home, false);
    else { state.value = undefined; state.known = false; }
    return;
  }
  if (args.some((word) => /^[+-][a-zA-Z]*[paA]/.test(word))) return;
  const unexport = verb === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  const markExport = verb === "export" && !unexport || (verb === "declare" || verb === "typeset") && args.some((word) => /^-[a-zA-Z]*x/.test(word));
  const dropExport = unexport || (verb === "declare" || verb === "typeset") && args.some((word) => /^\+[a-zA-Z]*x/.test(word));
  for (const word of args) applyVarAssign(state, word, name, home, markExport ? true : dropExport ? false : undefined, oldpwd, pwd, ctx);
  if (args.includes(name)) {
    if (markExport) state.exported = true;
    else if (dropExport) state.exported = false;
  }
};

const applyVarsAssign = (vars: VarsState, word: string, ctx: VarCtx, exported?: boolean): boolean => {
  const found = /^([A-Za-z_]\w*)(\+?)=(.*)$/.exec(word);
  if (!found || SPECIAL_VARS.includes(found[1]!) || ARCHIVE_ENV_VARS.includes(found[1]!)) return false;
  const name = found[1]!, existing = vars[name];
  if (existing?.readonly) return true;
  const rest = expandAssignValue(found[3]!, ctx);
  if (found[2] === "+") {
    if (rest === undefined || existing?.known === false) vars[name] = { value: undefined, known: false, exported: exported ?? existing?.exported ?? false };
    else vars[name] = { value: (existing?.value ?? "") + rest, known: true, exported: exported ?? existing?.exported ?? false };
  } else vars[name] = { value: rest, known: rest !== undefined, exported: exported ?? existing?.exported ?? false };
  return true;
};

const assignVars = (raw: string[], vars: VarsState, ctx: VarCtx): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (at === raw.length) { for (const word of assigns) applyVarsAssign(vars, word, { ...ctx, vars }); return; }
  if (assigns.length) return;
  for (;;) {
    const head = path.basename(expandWord(raw[at] ?? "", ctx));
    if (head === "builtin") { at++; while (raw[at] === "--") at++; }
    else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
    else if (head === "time") { at++; while (raw[at] === "-p") at++; continue; }
    else break;
  }
  const verb = expandWord(raw[at] ?? "", ctx);
  if (!["export", "declare", "typeset", "readonly", "local", "unset", "printf"].includes(verb)) return;
  const args = raw.slice(at + 1);
  const nameOf = (word: string) => { const expanded = expandWord(word, ctx); return /^[A-Za-z_]\w*$/.test(expanded) && !SPECIAL_VARS.includes(expanded) && !ARCHIVE_ENV_VARS.includes(expanded) ? expanded : undefined; };
  if (verb === "unset") {
    if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
    for (const word of args) { const name = nameOf(word); if (name && !vars[name]?.readonly) vars[name] = { value: undefined, known: true, exported: false }; }
    return;
  }
  if (verb === "printf") {
    let target: string | undefined, rest: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (word === "-v") { target = args[i + 1]; rest = args.slice(i + 2); break; }
      if (/^-v./.test(word)) { target = word.slice(2); rest = args.slice(i + 1); break; }
      if (word === "--" || !word.startsWith("-")) break;
    }
    const name = target === undefined ? undefined : nameOf(target);
    if (!name || rest.length === 0 || vars[name]?.readonly) return;
    const given = rest.map((word) => expandWord(word, ctx));
    let value = "", next = 1, readable = true;
    for (let i = 0; i < given[0]!.length; i++) {
      if (given[0]![i] !== "%") { value += given[0]![i]; continue; }
      const kind = given[0]![++i];
      if (kind === "%") value += "%";
      else if (kind === "s") value += given[next++] ?? "";
      else readable = false;
    }
    vars[name] = readable && readableValue(value) ? { value, known: true, exported: vars[name]?.exported ?? false } : { value: undefined, known: false, exported: vars[name]?.exported ?? false };
    return;
  }
  if (args.some((word) => /^[+-][a-zA-Z]*[paA]/.test(word))) return;
  const unexport = verb === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  const markExport = verb === "export" && !unexport || (verb === "declare" || verb === "typeset" || verb === "local") && args.some((word) => /^-[a-zA-Z]*x/.test(word));
  const dropExport = unexport || (verb === "declare" || verb === "typeset") && args.some((word) => /^\+[a-zA-Z]*x/.test(word));
  const markReadonly = verb === "readonly" || (verb === "declare" || verb === "typeset" || verb === "local") && args.some((word) => /^-[a-zA-Z]*r/.test(word));
  for (const word of args) applyVarsAssign(vars, word, ctx, markExport ? true : dropExport ? false : undefined);
  for (const word of args) {
    const name = nameOf(word);
    if (!name) continue;
    if (markExport) vars[name] = vars[name] ? { ...vars[name], exported: true } : { value: undefined, known: false, exported: true };
    else if (dropExport && vars[name]) vars[name] = { ...vars[name], exported: false };
  }
  if (markReadonly) for (const word of args) {
    const name = nameOf(word) ?? /^([A-Za-z_]\w*)\+?=/.exec(word)?.[1];
    if (name && vars[name] && !SPECIAL_VARS.includes(name) && !ARCHIVE_ENV_VARS.includes(name)) vars[name] = { ...vars[name], readonly: true };
  }
};

interface AssignState { vars: VarsState; home: VarState; cdpath: VarState; oldpwd: VarState; pwd: VarState; archiveEnv: ArchiveEnvState; dir?: string }
const applyAssignments = (raw: string[], state: AssignState): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (assigns.length && at === raw.length) {
    const ctx: VarCtx = { vars: state.vars, home: state.home, cdpath: state.cdpath, oldpwd: state.oldpwd, pwd: state.pwd, dir: state.dir };
    for (const word of assigns) {
      const name = /^([A-Za-z_]\w*)\+?=/.exec(word)![1]!;
      if (ARCHIVE_ENV_VARS.includes(name)) applyArchiveEnvAssign(state.archiveEnv, word, undefined, ctx);
      else if (name === "HOME") applyVarAssign(state.home, word, name, state.home, undefined, state.oldpwd, state.pwd, ctx);
      else if (name === "CDPATH") applyVarAssign(state.cdpath, word, name, state.home, undefined, state.oldpwd, state.pwd, ctx);
      else if (name === "OLDPWD") applyVarAssign(state.oldpwd, word, name, state.home, undefined, state.oldpwd, state.pwd, ctx);
      else if (name === "PWD") applyVarAssign(state.pwd, word, name, state.home, undefined, state.oldpwd, state.pwd, ctx);
      else applyVarsAssign(state.vars, word, ctx);
    }
    return;
  }
  const ctx: VarCtx = { vars: cloneVars(state.vars), home: cloneVar(state.home), cdpath: cloneVar(state.cdpath), oldpwd: cloneVar(state.oldpwd), pwd: cloneVar(state.pwd), dir: state.dir };
  assignArchiveEnv(raw, state.archiveEnv, ctx);
  assignVar(raw, state.home, "HOME", state.home, state.oldpwd, state.pwd, ctx);
  assignVar(raw, state.cdpath, "CDPATH", state.home, state.oldpwd, state.pwd, ctx);
  assignVar(raw, state.oldpwd, "OLDPWD", state.home, state.oldpwd, state.pwd, ctx);
  assignVar(raw, state.pwd, "PWD", state.home, state.oldpwd, state.pwd, ctx);
  assignVars(raw, state.vars, ctx);
};

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, known = true, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, input = false, heredocs: string[] = [];
  interface Snap { dir: string; known: boolean; pushed: DirEntry[]; noexec: boolean; archiveEnv: ArchiveEnvState; home: VarState; cdpath: VarState; oldpwd: VarState; pwd: VarState; vars: VarsState }
  const subshells: Array<Snap & { listStart: Snap; cmdStart: Snap; pipeStart: Snap | undefined }> = [];
  const pushed: DirEntry[] = [];
  let noexec = false;
  let archiveEnv: ArchiveEnvState = archiveEnvInitial();
  let home: VarState = varInitial("HOME");
  let cdpath: VarState = varInitial("CDPATH");
  let oldpwd: VarState = { value: undefined, known: false, exported: true };
  let pwd: VarState = { value: undefined, known: true, exported: true };
  let vars: VarsState = varsInitial();
  const snap = (): Snap => ({ dir, known, pushed: pushed.slice(), noexec, archiveEnv: cloneArchiveEnv(archiveEnv), home: cloneVar(home), cdpath: cloneVar(cdpath), oldpwd: cloneVar(oldpwd), pwd: cloneVar(pwd), vars: cloneVars(vars) });
  const restore = (back: Snap) => { dir = back.dir; known = back.known; pushed.length = 0; pushed.push(...back.pushed); noexec = back.noexec; archiveEnv = cloneArchiveEnv(back.archiveEnv); home = cloneVar(back.home); cdpath = cloneVar(back.cdpath); oldpwd = cloneVar(back.oldpwd); pwd = cloneVar(back.pwd); vars = cloneVars(back.vars); };
  let listStart = snap(), cmdStart = snap(), pipeStart: Snap | undefined;
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else if (input) input = false; else words.push(word);
    }
    word = ""; quoted = false;
  };
  const endSegment = () => {
    endWord();
    const raw = words;
    words = simple(words);
    if (words.length || raw.length || writes.length) {
      const run = frontRunDir(raw, dir, true, home, oldpwd, pwd, vars, cdpath);
      out.push({ words, raw, dir, dirKnown: known, writes, depth: subshells.length, runDir: run.dir, runDirKnown: run.known, noexec, archiveEnv: cloneArchiveEnv(archiveEnv), home: home.value ?? null, homeKnown: home.known, homeExported: home.exported, cdpath: cdpath.value ?? null, cdpathKnown: cdpath.known, cdpathExported: cdpath.exported, oldpwd: oldpwd.value ?? null, oldpwdKnown: oldpwd.known, oldpwdExported: oldpwd.exported, pwd: pwd.value ?? null, pwdKnown: pwd.known, vars: cloneVars(vars) });
    }
    const setState = archiveSetNoexec(raw, noexec);
    if (setState !== undefined) noexec = setState;
    else if (!noexec) applyAssignments(raw, { vars, home, cdpath, oldpwd, pwd, archiveEnv, dir });
    const ctx: VarCtx = { vars, home, cdpath, oldpwd, pwd, dir };
    let dirVerb = plainVerbAt(raw, ["cd", "pushd", "popd"]);
    let verbWord = dirVerb === -1 ? undefined : raw[dirVerb];
    if (dirVerb === -1) {
      let at = 0;
      while (/^[A-Za-z_]\w*=/.test(raw[at] ?? "") || ["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
      let timed = true;
      for (;;) {
        const head = path.basename(expandWord(raw[at] ?? "", ctx));
        if (head === "builtin") { at++; while (raw[at] === "--") at++; }
        else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
        else if (head === "time" && timed) { at++; while (raw[at] === "-p") at++; continue; }
        else break;
        timed = false;
      }
      const expanded = expandWord(raw[at] ?? "", ctx);
      if (["cd", "pushd", "popd"].includes(expanded)) { dirVerb = at; verbWord = expanded; }
    }
    if (!noexec && dirVerb !== -1 && raw[dirVerb] === words[0]) {
      const state = { dir, known, pushed, oldpwd: cloneVar(oldpwd), pwd: cloneVar(pwd), moved: false, home: cloneVar(home), cdpath: cloneVar(cdpath), prefixHome: cloneVar(home), prefixCdpath: cloneVar(cdpath), prefixOldpwd: cloneVar(oldpwd) };
      for (const word of raw.slice(0, dirVerb)) { applyVarAssign(state.prefixHome, word, "HOME", home, undefined, oldpwd, pwd, ctx); applyVarAssign(state.prefixCdpath, word, "CDPATH", home, undefined, oldpwd, pwd, ctx); applyVarAssign(state.prefixOldpwd, word, "OLDPWD", home, undefined, oldpwd, pwd, ctx); }
      moveDir(state, verbWord!, words.slice(1).map((word) => expandWord(word, ctx)));
      dir = state.dir; known = state.known; oldpwd = state.oldpwd; if (state.moved) pwd = { value: undefined, known: true, exported: true };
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

interface ArchiveSpec {
  mode: "tar" | "zip" | "unzip" | "seven" | "rar" | "compress" | "never" | "shar" | "uudecode" | "uuencode" | "inplace" | "extract" | "cpio" | "pax" | "dar" | "zpaq" | "ditto" | "xar" | "deb" | "iso" | "squash" | "unsquash" | "jar";
  ext?: string;
  strip?: [string, string][];
  decompress?: boolean;
  outShort?: string;
  outLong?: string[];
  dirShort?: string;
  dirLong?: string[];
  shortValues?: string;
  longValues?: string[];
  stdoutShort?: string;
  stdoutLong?: string[];
  listShort?: string;
  listLong?: string[];
  twoOperandOut?: boolean;
  writeShort?: string;
  helpShort?: string;
  helpLong?: string[];
  longNames?: string[];
  optionalLong?: string[];
  abbrev?: boolean;
}

const archiveTable = (spec: ArchiveSpec, names: string[]) => Object.fromEntries(names.map((name) => {
  const copy: ArchiveSpec = { ...spec, strip: spec.strip?.map((pair) => [...pair] as [string, string]), outLong: spec.outLong && [...spec.outLong], helpLong: spec.helpLong && [...spec.helpLong], dirLong: spec.dirLong && [...spec.dirLong], longValues: spec.longValues && [...spec.longValues], stdoutLong: spec.stdoutLong && [...spec.stdoutLong], listLong: spec.listLong && [...spec.listLong], longNames: spec.longNames && [...spec.longNames], optionalLong: spec.optionalLong && [...spec.optionalLong] };
  for (const value of Object.values(copy)) if (Array.isArray(value)) { for (const entry of value) if (Array.isArray(entry)) Object.freeze(entry); Object.freeze(value); }
  return [name, Object.freeze(copy)];
}));

const compressor = (ext: string, strip: [string, string][], extra: Partial<ArchiveSpec> = {}): ArchiveSpec => ({
  mode: "compress", ext, strip, shortValues: "S", longValues: ["suffix"], stdoutShort: "c", stdoutLong: ["stdout", "to-stdout"], listShort: "tl", listLong: ["test", "list"], helpShort: "hV", longNames: ["decompress", "uncompress", "recursive", "keep", "force", "verbose", "quiet", "silent", "fast", "best", "name", "no-name", "ascii", "license", "synchronous", "compress"], ...extra,
});
const decompressor = (ext: string, strip: [string, string][], extra: Partial<ArchiveSpec> = {}): ArchiveSpec =>
  compressor(ext, strip, { decompress: true, ...extra });

const ARCHIVE: Record<string, ArchiveSpec> = Object.freeze(Object.assign(Object.create(null), {
  ...archiveTable({ mode: "tar", abbrev: true, shortValues: "fCTXbLVFIgHK", longValues: ["file", "directory", "files-from", "exclude-from", "exclude", "use-compress-program", "blocking-factor", "tape-length", "label", "info-script", "new-volume-script", "index-file", "format", "owner", "group", "mode", "mtime", "sort", "transform", "listed-incremental", "level", "newer", "newer-mtime", "starting-file", "checkpoint-action", "warning", "strip-components", "occurrence", "to-command", "pax-option"], optionalLong: ["occurrence"], longNames: ["create", "extract", "get", "list", "append", "update", "delete", "catenate", "concatenate", "compare", "diff", "to-stdout", "one-top-level", "one-file-system", "verbose", "verify", "totals", "checkpoint", "check-device", "check-links", "clamp-mtime", "compress", "confirmation", "delay-directory-restore", "dereference", "hard-dereference", "keep-old-files", "keep-newer-files", "overwrite", "overwrite-dir", "preserve-permissions", "same-permissions", "same-owner", "same-order", "numeric-owner", "sparse", "unlink-first", "wildcards", "no-wildcards", "zero", "null", "absolute-names", "auto-compress", "bzip2", "gzip", "xz", "lzip", "lzma", "zstd", "seek", "no-seek", "multi-volume", "read-full-records", "ignore-zeros", "ignore-failed-read", "remove-files", "restrict", "show-omitted-dirs", "skip-old-files", "no-recursion", "recursion", "anchored", "wildcards-match-slash", "acls", "selinux", "xattrs", "no-acls", "no-selinux", "no-xattrs"] }, ["tar", "gtar", "bsdtar"]),
  ...archiveTable({ mode: "zip", abbrev: true, helpShort: "h", shortValues: "btnPxiOs", longValues: ["out", "exclude", "include", "password", "temp-path", "logfile-path", "suffixes", "before", "after", "split-size", "temp-dir", "compression-method", "method"], longNames: ["from-crlf", "to-crlf", "log-info", "log-append", "test", "show-files", "show-command", "recurse-paths", "delete", "freshen", "update", "copy", "move", "encrypt", "junk-paths", "quiet", "verbose", "fix", "latest-time", "store", "deflate", "bzip2", "lzma", "xz", "zstd", "no-dir-entries", "dir-entries", "symlink", "unicode", "dos-names", "grow", "only-compress", "filesync", "adjust-sfx", "allow-append", "no-extra", "extra-fields", "keep-control", "clear-archive-bit", "set-archive-bit", "archive-bit"] }, ["zip"]),
  ...archiveTable({ mode: "unzip", dirShort: "d", shortValues: "dPx", longValues: ["password", "exclude"], longNames: ["quiet", "verbose", "list", "test", "overwrite", "never-overwrite", "junk-paths", "lowercase", "uppercase", "force"] }, ["unzip"]),
  ...archiveTable({ mode: "never" }, ["zipinfo", "zipdetails", "lsar", "zcat", "bzcat", "xzcat", "lzcat", "zstdcat", "lz4cat", "isoinfo"]),
  ...archiveTable({ mode: "shar", abbrev: true, outShort: "o", outLong: ["output-prefix"], shortValues: "onls", longValues: ["output-prefix", "archive-name", "split-size", "submitter", "here-delimiter", "level", "bytes-per-code", "whole-size-limit", "split-size-limit"], optionalLong: ["level"], longNames: ["quiet", "verbose", "uuencode", "text-files", "net-headers", "compress", "gzip", "bzip2", "xz", "lzip", "lzma", "zstd", "no-i18n", "vanilla-operation", "no-check-md5", "query-user", "no-query-user"] }, ["shar"]),
  ...archiveTable({ mode: "uuencode", outShort: "o", shortValues: "o" }, ["uuencode"]),
  ...archiveTable({ mode: "uudecode", abbrev: true, outShort: "o", outLong: ["output-file"], shortValues: "o", longValues: ["output-file"] }, ["uudecode"]),
  ...archiveTable({ mode: "inplace", shortValues: "bO", outShort: "O" }, ["zipcloak"]),
  ...archiveTable({ mode: "inplace", listShort: "lt", listLong: ["list", "test"], shortValues: "i" }, ["advzip"]),
  ...archiveTable({ mode: "inplace", writeShort: "w" }, ["zipnote"]),
  ...archiveTable({ mode: "seven", dirShort: "o", shortValues: "opmvwxit" }, ["7z", "7za", "7zr", "7zz"]),
  ...archiveTable({ mode: "rar", shortValues: "pvxnwmz" }, ["rar", "unrar"]),
  ...archiveTable(compressor(".gz", [[".tgz", ".tar"], [".taz", ".tar"], [".gz", ""], ["-gz", ""], [".zz", ""], [".z", ""], ["-z", ""], ["_z", ""]]), ["mgzip"]),
  ...archiveTable(compressor(".gz", [[".tgz", ".tar"], [".taz", ".tar"], [".gz", ""], ["-gz", ""], [".zz", ""], [".z", ""], ["-z", ""], ["_z", ""]], { abbrev: true, helpShort: "hVL", helpLong: ["license"] }), ["gzip"]),
  ...archiveTable(compressor(".gz", [[".tgz", ".tar"], [".taz", ".tar"], [".gz", ""], ["-gz", ""], [".zz", ""], [".z", ""], ["-z", ""], ["_z", ""]], { shortValues: "SbpIAX", longValues: ["suffix", "processes", "blocksize", "iterations", "alias", "index"] }), ["pigz"]),
  ...archiveTable(decompressor(".gz", [[".tgz", ".tar"], [".taz", ".tar"], [".gz", ""], ["-gz", ""], [".zz", ""], [".z", ""], ["-z", ""], ["_z", ""]], { abbrev: true, helpShort: "hVL", helpLong: ["license"] }), ["gunzip"]),
  ...archiveTable(decompressor(".gz", [[".tgz", ".tar"], [".taz", ".tar"], [".gz", ""], ["-gz", ""], [".zz", ""], [".z", ""], ["-z", ""], ["_z", ""]], { shortValues: "Sbp", longValues: ["suffix", "processes", "blocksize"] }), ["unpigz"]),
  ...archiveTable(compressor(".bz2", [[".tbz2", ".tar"], [".tbz", ".tar"], [".bz2", ""], [".bz", ""]], { helpShort: "hVL", helpLong: ["license"] }), ["bzip2"]),
  ...archiveTable(compressor(".bz2", [[".tbz2", ".tar"], [".tbz", ".tar"], [".bz2", ""], [".bz", ""]], { shortValues: "Spbm", longValues: ["suffix", "processors", "blockSize", "maxMemory"] }), ["pbzip2"]),
  ...archiveTable(compressor(".bz2", [[".tbz2", ".tar"], [".tbz", ".tar"], [".bz2", ""], [".bz", ""]], { shortValues: "Sn", longValues: ["suffix", "threads"] }), ["lbzip2"]),
  ...archiveTable(decompressor(".bz2", [[".tbz2", ".tar"], [".tbz", ".tar"], [".bz2", ""], [".bz", ""]], { helpShort: "hVL", helpLong: ["license"] }), ["bunzip2"]),
  ...archiveTable(compressor(".xz", [[".txz", ".tar"], [".xz", ""]], { shortValues: "SFTM", longValues: ["suffix", "format", "block-size", "block-list", "filters", "memlimit", "memlimit-compress", "memlimit-decompress", "memlimit-mt-decompress", "threads"] }), ["pixz"]),
  ...archiveTable(compressor(".xz", [[".txz", ".tar"], [".xz", ""]], { abbrev: true, shortValues: "SFTM", longValues: ["suffix", "format", "block-size", "block-list", "filters", "memlimit", "memlimit-compress", "memlimit-decompress", "memlimit-mt-decompress", "threads"] , helpShort: "hVH", helpLong: ["long-help", "filters-help", "info-memory"] }), ["xz"]),
  ...archiveTable(decompressor(".xz", [[".txz", ".tar"], [".xz", ""]], { shortValues: "SFTM", longValues: ["suffix", "format", "memlimit", "memlimit-compress", "memlimit-decompress", "memlimit-mt-decompress", "threads"] , abbrev: true , helpShort: "hVH", helpLong: ["long-help", "filters-help", "info-memory"] }), ["unxz"]),
  ...archiveTable(compressor(".lzma", [[".tlz", ".tar"], [".lzma", ""]], { shortValues: "STM", longValues: ["suffix", "threads", "memlimit", "memlimit-compress", "memlimit-decompress"] , abbrev: true , helpShort: "hVH", helpLong: ["long-help", "filters-help", "info-memory"] }), ["lzma"]),
  ...archiveTable(decompressor(".lzma", [[".tlz", ".tar"], [".lzma", ""]], { shortValues: "STM", longValues: ["suffix", "threads", "memlimit", "memlimit-decompress"] , abbrev: true , helpShort: "hVH", helpLong: ["long-help", "filters-help", "info-memory"] }), ["unlzma"]),
  ...archiveTable(compressor(".zst", [[".tzst", ".tar"], [".zst", ""]], { outShort: "o", outLong: ["output"], dirLong: ["output-dir-flat", "output-dir-mirror"], shortValues: "oTBD", longValues: ["output", "output-dir-flat", "output-dir-mirror", "format", "threads", "window-log", "chain-log", "hash-log", "search-log", "min-match", "target-length", "strategy", "compress-level", "job-size", "target-compressed-block-size", "trace", "filelist", "patch-from", "stream-size", "size-hint"] }), ["zstd", "pzstd"]),
  ...archiveTable(decompressor(".zst", [[".tzst", ".tar"], [".zst", ""]], { outShort: "o", outLong: ["output"], dirLong: ["output-dir-flat", "output-dir-mirror"], shortValues: "oTBD", longValues: ["output", "output-dir-flat", "output-dir-mirror", "format", "threads", "trace", "filelist", "patch-from"] }), ["unzstd"]),
  ...archiveTable(compressor(".br", [[".br", ""]], { outShort: "o", outLong: ["output"], shortValues: "oqw", longValues: ["output", "quality", "lgwin", "mode", "comment", "dictionary", "size-hint"] }), ["brotli"]),
  ...archiveTable(compressor(".lz4", [[".lz4", ""]], { twoOperandOut: true, shortValues: "BD", longValues: ["block-size", "dictionary"], listShort: "tb", listLong: ["test", "list", "benchmark"], helpShort: "hVH" }), ["lz4"]),
  ...archiveTable(decompressor(".lz4", [[".lz4", ""]], { twoOperandOut: true, shortValues: "BD", longValues: ["block-size", "dictionary"], listShort: "tb", listLong: ["test", "list", "benchmark"], helpShort: "hVH" }), ["unlz4"]),
  ...archiveTable(compressor(".lz", [[".tlz", ".tar"], [".lz", ""]], { outShort: "o", outLong: ["output"], shortValues: "omsbS", longValues: ["output", "match-length", "match-length-limit", "dictionary-size", "member-size", "volume-size"] , abbrev: true }), ["lzip"]),
  ...archiveTable(decompressor(".lz", [[".tlz", ".tar"], [".lz", ""]], { outShort: "o", outLong: ["output"], shortValues: "o", longValues: ["output"] , abbrev: true }), ["lunzip"]),
  ...archiveTable(compressor(".lzo", [[".lzo", ""]], { outShort: "o", shortValues: "op", longValues: ["output", "path"], helpShort: "" }), ["lzop"]),
  ...archiveTable(compressor(".Z", [[".Z", ""]], { shortValues: "Sb", longValues: ["suffix", "bits"], helpShort: "" }), ["compress"]),
  ...archiveTable(decompressor(".Z", [[".Z", ""]], { shortValues: "Sb", longValues: ["suffix", "bits"], helpShort: "" }), ["uncompress"]),
  ...archiveTable({ mode: "compress", ext: ".gz", strip: [[".gz", ""]], stdoutShort: "c" }, ["zopfli"]),
  ...archiveTable({ mode: "extract", abbrev: true, dirShort: "d", shortValues: "dF", longValues: ["directory", "filter", "encoding"], listShort: "lt", listLong: ["list", "test"], longNames: ["verbose", "quiet", "force", "single", "lowercase", "fix", "keep", "no-verify"] }, ["cabextract"]),
  ...archiveTable({ mode: "extract", dirShort: "o", dirLong: ["output-directory"], shortValues: "op", longValues: ["output-directory", "password", "encoding"] }, ["unar"]),
  ...archiveTable({ mode: "cpio", abbrev: true, shortValues: "OIFDHREW", longValues: ["file", "archive", "directory", "format", "owner", "pattern-file", "warning", "block-size", "device", "rsh-command", "io-size", "suffix", "to-stdout-command"], longNames: ["reproducible", "create", "extract", "list", "pass-through", "to-stdout", "verbose", "quiet", "append", "dot", "hard-link", "ignore-devno", "inactive", "link", "make-directories", "nonmatching", "no-absolute-filenames", "no-preserve-owner", "null", "only-verify-crc", "preserve-modification-time", "rename", "reset-access-time", "sparse", "swap", "unconditional", "force-local", "no-verify-crc", "absolute-filenames"] }, ["cpio"]),
  ...archiveTable({ mode: "pax", shortValues: "fsob", longValues: ["file", "substitution", "options", "blocking-factor"] }, ["pax"]),
  ...archiveTable({ mode: "dar", optionalLong: ["create", "extract", "list", "test"], shortValues: "ARsmKXIgPBG", longValues: ["create", "extract", "list", "test", "archive", "root", "slice", "min-digits", "key", "exclude", "include", "go-into", "prune", "batch", "multi-thread"] }, ["dar"]),
  ...archiveTable({ mode: "zpaq" }, ["zpaq"]),
  ...archiveTable({ mode: "ditto", longValues: ["arch"] }, ["ditto"]),
  ...archiveTable({ mode: "xar", shortValues: "fC", longValues: ["file", "directory", "compression", "exclude", "distribution", "sign-with", "sig-size", "cert-loc"], longNames: ["extract", "create", "list"] }, ["xar"]),
  ...archiveTable({ mode: "deb", shortValues: "ZzS", longValues: ["compression", "deb-format", "threads", "threads-max", "showformat"] }, ["dpkg-deb"]),
  ...archiveTable({ mode: "iso", outShort: "o", shortValues: "oVApPbcemx", longValues: ["output", "volid", "appid", "publisher", "preparer", "eltorito-boot", "eltorito-catalog", "efi-boot", "exclude-list", "path-list", "sort", "graft-points", "iso-level", "input-charset", "output-charset"] }, ["genisoimage", "mkisofs", "xorrisofs"]),
  ...archiveTable({ mode: "iso", outShort: "o", shortValues: "o", longValues: ["output", "outdev", "dev", "volid", "appid"] }, ["xorriso"]),
  ...archiveTable({ mode: "squash" }, ["mksquashfs"]),
  ...archiveTable({ mode: "unsquash", dirShort: "d", shortValues: "d", listShort: "ls", listLong: ["list", "stat", "info"] }, ["unsquashfs"]),
  ...archiveTable({ mode: "jar" }, ["jar"]),
}));

interface ArchiveScan {
  operands: string[];
  opts: Map<string, string[]>;
  order: [string, string][];
  flags: Set<string>;
  long: Set<string>;
  ambiguous: boolean;
}

function archiveScan(args: string[], spec: ArchiveSpec): ArchiveScan {
  const scan: ArchiveScan = { operands: [], opts: new Map(), order: [], flags: new Set(), long: new Set(), ambiguous: false };
  const put = (name: string, value: string) => { scan.opts.set(name, [...(scan.opts.get(name) ?? []), value]); scan.order.push([name, value]); };
  const longValues = new Set(spec.longValues ?? []);
  const knownLong = [...new Set([...longValues, ...(spec.outLong ?? []), ...(spec.dirLong ?? []), ...(spec.stdoutLong ?? []), ...(spec.listLong ?? []), ...(spec.longNames ?? []), ...(spec.helpLong ?? []), "help", "version"])];
  const shortValues = spec.shortValues ?? "";
  const takesNext = (next: string | undefined, force = false): boolean => {
    if (next === undefined || next === "--") return false;
    if (force) return true;
    if (!next.startsWith("--")) return true;
    const name = next.slice(2).split("=")[0]!;
    return !!name && !knownLong.includes(name) && !(spec.abbrev && knownLong.some((known) => known.startsWith(name)));
  };
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest || word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word.startsWith("--")) {
      const body = word.slice(2);
      const eq = body.indexOf("=");
      let name = eq === -1 ? body : body.slice(0, eq);
      if (spec.abbrev && name && !knownLong.includes(name)) {
        const hits = knownLong.filter((known) => known.startsWith(name));
        if (hits.length === 1) name = hits[0]!;
        else if (hits.length > 1) scan.ambiguous = true;
      }
      scan.long.add(name);
      if (eq !== -1) { if (longValues.has(name)) put(name, body.slice(eq + 1)); }
      else if (longValues.has(name) && takesNext(args[i + 1]) && (!(spec.optionalLong ?? []).includes(name) || !args[i + 1]!.startsWith("-"))) put(name, args[++i]!);
      continue;
    }
    const body = word.slice(1);
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (shortValues.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^=/, "");
        if (attached) put(letter, attached);
        else if (takesNext(args[i + 1], letter === "S")) put(letter, args[++i]!);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const archiveLiteral = (target: string | undefined): boolean =>
  target !== undefined && target !== "" && target !== "-" && target !== "/dev/null" && target !== "/dev/stdout" && target !== "/dev/stderr" && target !== "/dev/tty" && !/^\/(?:dev|proc\/self)\/fd\/\d+$/.test(target) && !(/^~[^/]/.test(target) && !/^~[-+](?=$|\/)/.test(target)) && !/[$`*?[\]]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

const archiveCounted = (target: string | undefined): string | undefined => {
  if (target !== undefined && archiveLiteral(target)) return target;
  if (target === undefined || (/^~[^/]/.test(target) && !/^~[-+](?=$|\/)/.test(target)) || /^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^\/(?:dev|proc)(?:\/|$)/.test(target)) return undefined;
  const at = target.search(/[$`*?[\]]/);
  if (at === -1) return undefined;
  const slash = target.lastIndexOf("/", at);
  if (slash === -1) return undefined;
  const dir = target.slice(0, slash) || "/";
  return archiveLiteral(dir) ? dir : undefined;
};

function archiveFindWrites(args: string[], dir: string | undefined): string[] {
  const targets: string[] = [];
  const values = new Set(["-name", "-iname", "-path", "-ipath", "-regex", "-iregex", "-lname", "-ilname", "-printf", "-fprintf", "-fprint", "-fprint0", "-fls", "-newer", "-user", "-group", "-uid", "-gid", "-perm", "-size", "-maxdepth", "-mindepth", "-D", "-files0-from", "-context"]);
  for (let scan = 0; scan < args.length; scan++) {
    const word = args[scan]!;
    if (word === "-help" || word === "--help" || word === "--version") return [];
    if (values.has(word)) { scan += word === "-fprintf" ? 2 : 1; continue; }
    if (!/^-(?:exec|execdir|ok|okdir)$/.test(word)) continue;
    const inner: string[] = [];
    let end = scan + 1;
    for (; end < args.length; end++) {
      if (args[end] === ";" || args[end] === "\\;" || (args[end] === "+" && inner.at(-1) === "{}")) break;
      inner.push(args[end]!);
    }
    if (end >= args.length) break;
    targets.push(...archiveWrites(inner.filter((word) => word !== "{}"), word === "-exec" || word === "-ok" ? dir : undefined));
    scan = end;
  }
  return [...new Set(targets)];
}

function archivePythonWrites(args: string[], verb: string, dir: string | undefined): string[] {
  let module = "";
  let rest: string[] = [];
  for (let i = 0; i < args.length && !module; i++) {
    const word = args[i]!;
    if (!word.startsWith("-") || word === "-" || word === "--") return [];
    if (/^py(?:\.exe)?$/.test(verb) && /^-\d+(?:\.\d+)?$/.test(word)) continue;
    if (word.startsWith("--")) {
      if (word !== "--check-hash-based-pycs" || args[i + 1] === undefined) return [];
      i++;
      continue;
    }
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if ("bBdEiIOPqRsSuvx".includes(letter)) continue;
      if (letter === "W" || letter === "X") {
        if (j === word.length - 1) i++;
        break;
      }
      if (letter !== "m") return [];
      module = word.slice(j + 1) || args[i + 1] || "";
      rest = args.slice(word.slice(j + 1) ? i + 1 : i + 2);
      break;
    }
  }
  if (!module) return [];
  const finish = (targets: (string | undefined)[]) => [...new Set(targets.map(archiveCounted).filter((target): target is string => target !== undefined).map((target) => archivePlace(dir, target)).filter((target): target is string => target !== undefined))];
  if (module === "gzip") {
    let decompress = false;
    const files: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "--") { files.push(...rest.slice(i + 1)); break; }
      if (word === "-d" || (word.startsWith("--") && "decompress".startsWith(word.slice(2)) && word.length > 4)) { decompress = true; continue; }
      if (word === "--fast" || word === "--best" || (word.startsWith("--") && ("fast".startsWith(word.slice(2)) || "best".startsWith(word.slice(2))) && word.length > 3)) continue;
      if (word.startsWith("-") && word !== "-") return [];
      files.push(word);
    }
    return finish(files.filter((file) => file !== "-").map((file) => decompress ? (file.endsWith(".gz") ? file.slice(0, -3) : undefined) : `${file}.gz`));
  }
  if (module !== "zipfile" && module !== "tarfile") return [];
  const tar = module === "tarfile";
  const longs: Record<string, string> = tar
    ? { help: "h", verbose: "v", filter: "filter", list: "l", extract: "e", create: "c", test: "t" }
    : { help: "h", list: "l", extract: "e", create: "c", test: "t", "metadata-encoding": "metadata" };
  let mode = "", filtered = false, metadata = false;
  const operands: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i]!;
    if (word === "--") { operands.push(...rest.slice(i + 1)); break; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const given = eq === -1 ? word.slice(2) : word.slice(2, eq);
      const names = Object.keys(longs).filter((name) => name.startsWith(given));
      if (!given || names.length !== 1) return [];
      const kind = longs[names[0]!]!;
      if (kind === "h") return [];
      if (kind === "v") continue;
      if (kind === "filter" || kind === "metadata") {
        if (kind === "filter") filtered = true; else metadata = true;
        if (eq === -1) i++;
        continue;
      }
      if (mode) return [];
      mode = kind;
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      for (const letter of word.slice(1)) {
        if (letter === "h") return [];
        if (tar && letter === "v") continue;
        if (!"lect".includes(letter) || mode) return [];
        mode = letter;
      }
      continue;
    }
    operands.push(word);
  }
  if (!mode || (filtered && mode !== "e") || (metadata && mode === "c")) return [];
  if (mode === "c") return finish([operands[0]]);
  if (mode === "e") {
    if (!operands[0] || (tar && operands.length > 2)) return [];
    return finish([tar ? operands[1] ?? "." : operands[1]]);
  }
  return [];
}

function archiveZipLog(args: string[]): { args: string[]; log: string | undefined } {
  const kept: string[] = [];
  let log: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    const hit = /^-([a-zA-Z]*?)(?:l[ia])*lf(.*)$/.exec(word);
    const flag = /^-([a-zA-Z]*?)(?:l[ia])+$/.exec(word);
    if (hit && ![..."btnPxiOs"].some((letter) => hit[1]!.includes(letter))) {
      if (hit[1]) kept.push(`-${hit[1]}`);
      log = hit[2]!.replace(/^=/, "") || args[++i];
    } else if (flag && ![..."btnPxiOs"].some((letter) => flag[1]!.includes(letter))) {
      if (flag[1]) kept.push(`-${flag[1]}`);
    } else kept.push(word);
  }
  return { args: kept, log };
}

const archiveEnvWords = (verb: string, env: ArchiveEnvState): string[] | undefined => {
  const envNames = verb === "tar" || verb === "gtar" ? ["TAR_OPTIONS"] : verb === "zip" ? ["ZIPOPT"] : verb === "unzip" ? ["UNZIP"]
    : ["xz", "unxz", "lzma", "unlzma"].includes(verb) ? ["XZ_DEFAULTS", "XZ_OPT"] : ["bzip2", "bunzip2"].includes(verb) ? ["BZIP2", "BZIP"] : [];
  const envWords: string[] = [];
  for (const name of envNames) {
    const entry = env[name];
    if (!entry?.exported) continue;
    if (!entry.known) return undefined;
    envWords.push(...splitStringWords(entry.value));
  }
  if ((verb === "tar" || verb === "gtar" || verb === "unzip") && envWords.some((word, at) => !word.startsWith("-") && !(at > 0 && ["-f", "-C", "-T", "-X", "-b", "-L", "-V", "-F", "-I", "-g", "-H", "-K", "-d", "-P", "-x"].includes(envWords[at - 1]!)) && !(at > 0 && /^--(?:file|directory|files-from|exclude-from|exclude|use-compress-program|blocking-factor|tape-length|label|info-script|new-volume-script|index-file|format|owner|group|mode|mtime|sort|transform|listed-incremental|level|newer|newer-mtime|starting-file|checkpoint-action|warning|strip-components|to-command|pax-option|password)$/.test(envWords[at - 1]!)))) return undefined;
  if (["xz", "unxz", "lzma", "unlzma"].includes(verb)) {
    const kept: string[] = [];
    for (let at = 0; at < envWords.length; at++) {
      const word = envWords[at]!;
      if (!word.startsWith("-")) continue;
      kept.push(word);
      const takes = /^--(?:suffix|format|block-size|block-list|filters|memlimit|memlimit-compress|memlimit-decompress|memlimit-mt-decompress|threads)$/.test(word) || /^-[a-zA-Z]*[SFTM]$/.test(word);
      if (takes && envWords[at + 1] !== undefined) kept.push(envWords[++at]!);
    }
    envWords.length = 0; envWords.push(...kept);
  }
  return envWords;};

function archiveTargetWrites(verb: string, args: string[], spec: ArchiveSpec, dir: string | undefined, env: ArchiveEnvState): string[] {
  const finish = (targets: (string | undefined)[]) => [...new Set(targets.map(archiveCounted).filter((target): target is string => target !== undefined).map((target) => archivePlace(dir, target)).filter((target): target is string => target !== undefined))];
  const withVolumes = (target: string | undefined, size: string | undefined) =>
    target !== undefined && size !== undefined && !/^0+(?:\.0+)?[a-z]*$/i.test(size) ? [target, path.dirname(target)] : [target];
  if (spec.mode === "never") return [];
  if (spec.mode === "squash") {
    if (args.some((word) => word === "-help" || word === "-version" || word === "--help" || word === "--version")) return [];
    const valueOptions = new Set(["-comp", "-b", "-block-size", "-processors", "-p", "-pf", "-ef", "-exclude-file", "-exclude-list", "-root-becomes", "-mkfs-time", "-fstime", "-all-time", "-root-time", "-inode-time", "-repro-time", "-root-mode", "-root-uid", "-root-gid", "-force-file-mode", "-force-dir-mode", "-force-uid", "-force-gid", "-mem", "-throttle", "-sort", "-action", "-false-action", "-action-file", "-false-action-file", "-recover", "-xattrs-exclude", "-xattrs-include", "-Xcompression-level", "-Xdict-size", "-Xblock-size", "-Xlc", "-Xlp", "-Xpb", "-Xmf", "-Xstrategy", "-Xwindow-size", "-Xbcj"]);
    const operands: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (word === "-e") break;
      if (valueOptions.has(word)) { if (args[i + 1] !== undefined) i++; continue; }
      if (word.startsWith("-")) continue;
      operands.push(word);
    }
    return finish(operands.length >= 2 ? [operands.at(-1)] : []);
  }
  if (spec.mode === "zpaq") {
    const command = args[0] ?? "";
    if (/^(?:a|add|u|update|d|delete)$/.test(command)) {
      const operands: string[] = [];
      for (let i = 1; i < args.length; i++) {
        if (/^(?:-key|-method|-until|-to)$/.test(args[i]!)) { i++; continue; }
        if (!args[i]!.startsWith("-")) operands.push(args[i]!);
      }
      return finish([operands[0]]);
    }
    if (/^(?:x|extract|e)$/.test(command)) {
      const at = args.lastIndexOf("-to");
      return finish([at === -1 || args[at + 1] === undefined || /^--(?:force|verbose|help|version|key|method|until|to)(?:=|$)/.test(args[at + 1]!) ? "." : args[at + 1]]);
    }
    return [];
  }
  if (spec.mode === "jar") {
    let mode = "", file: string | undefined, dir: string | undefined;
    const rest = [...args];
    if (rest[0] !== undefined && /^[a-zA-Z0-9]+$/.test(rest[0]) && /[cuxt]/.test(rest[0])) {
      const bundle = rest.shift()!;
      const values: string[] = [];
      for (const letter of bundle) {
        if ("cuxt".includes(letter)) mode = letter;
        else if ("femC".includes(letter)) values.push(letter);
        else if (!"v0M".includes(letter)) return [];
      }
      for (const letter of values) {
        const value = rest.shift();
        if (value === undefined) return [];
        if (letter === "f") file = value;
        else if (letter === "C") dir = value;
      }
    }
    for (let i = 0; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "--") break;
      if (/^--(?:help|version|describe-module)(?:=|$)/.test(word)) return [];
      if (word === "--create") mode = "c";
      else if (word === "--update") mode = "u";
      else if (word === "--extract") mode = "x";
      else if (word === "--list") mode = "t";
      else if (word === "--file") file = rest[++i];
      else if (word.startsWith("--file=")) file = word.slice(7);
      else if (word === "--main-class" || word === "--manifest" || word === "--module-version" || word === "--hashes" || word === "--release") i++;
      else if (/^--(?:main-class|manifest|module-version|hashes|release)=/.test(word)) continue;
      else if (word === "-C") dir = rest[++i];
      else if (/^-[a-zA-Z0-9]+$/.test(word)) {
        const values: string[] = [];
        for (const letter of word.slice(1)) {
          if ("cuxt".includes(letter)) mode = letter;
          else if ("femC".includes(letter)) values.push(letter);
          else if (!"v0M".includes(letter)) return [];
        }
        for (const letter of values) {
          const value = rest[++i];
          if (value === undefined) return [];
          if (letter === "f") file = value;
          else if (letter === "C") dir = value;
        }
      }
      else if (word.startsWith("-") && word !== "-") return [];
    }
    if (mode === "c" || mode === "u") return finish([file]);
    if (mode === "x") return finish([dir ?? "."]);
    return [];
  }
  let scanArgs = spec.mode === "dar" ? args.filter((word) => !/^-z/.test(word) && !/^--(?:compression|gzip|bzip2)(?:=.*)?$/.test(word))
    : spec.mode === "seven" ? args.filter((word) => !/^-ao[asut]$/.test(word) && !/^-s[a-z]/.test(word) && !/^-b[bdst]/.test(word)) : args;
  const envWords = archiveEnvWords(verb, env); if (envWords === undefined) return []; scanArgs = [...envWords, ...scanArgs]; let zipLog: string | undefined; if (spec.mode === "zip") ({ args: scanArgs, log: zipLog } = archiveZipLog(scanArgs));
  if (spec.mode === "tar" && args[0] !== undefined && /^[a-zA-Z]+$/.test(args[0])) {
    const letters = args[0];
    scanArgs = [...envWords, `-${letters}`];
    let at = 1;
    for (const letter of letters) {
      if ("fCTXbLVFIgHK".includes(letter) && args[at] !== undefined) scanArgs.push(args[at++]!);
    }
    scanArgs.push(...args.slice(at));
  }
  const scan = archiveScan(scanArgs, spec);
  if (scan.ambiguous) return [];
  if (scan.long.has("help") || scan.long.has("version") || (spec.helpLong ?? []).some((name) => scan.long.has(name))) return [];
  if ([...(spec.helpShort ?? "")].some((letter) => scan.flags.has(letter))) return [];
  const opt = (...names: (string | undefined)[]) => scan.order.filter(([name]) => names.includes(name)).at(-1)?.[1];
  const { operands, flags, long } = scan;
  const archiveName = (target: string | undefined, ext: string) =>
    target !== undefined && archiveLiteral(target) && path.basename(target).lastIndexOf(".") <= 0 ? `${target}${ext}` : target;
  const sevenExt = () => ({ "7z": ".7z", zip: ".zip", tar: ".tar", gzip: ".gz", bzip2: ".bz2", xz: ".xz", wim: ".wim" } as Record<string, string>)[(opt("t") ?? "7z").toLowerCase()] ?? ".7z";
  switch (spec.mode) {
    case "tar": {
      const files = scan.order.filter(([name]) => name === "f" || name === "file").map(([, value]) => value); if (files.length > 1 && !flags.has("M") && !long.has("multi-volume")) return []; const file = files.length > 1 ? files[0] : opt("f", "file"), index = opt("index-file");
      if (flags.has("t") || long.has("list")) return finish([index]);
      if ((flags.has("x") || long.has("extract") || long.has("get")) && (flags.has("O") || long.has("to-stdout"))) return finish([index]);
      if (flags.has("x") || long.has("extract") || long.has("get")) {
        const top = scanArgs.map((word) => /^--one-t(?:o|op|op-|op-l|op-le|op-lev|op-leve|op-level)?=(.+)$/.exec(word)?.[1]).filter(Boolean).at(-1);
        return finish([top ?? opt("C", "directory") ?? ".", index]);
      }
      if (flags.has("c") || flags.has("r") || flags.has("u") || flags.has("A") || long.has("create") || long.has("append") || long.has("update") || long.has("delete") || long.has("catenate") || long.has("concatenate")) return finish([file, opt("g", "listed-incremental"), index]);
      return finish([index]);
    }
    case "zip": {
      const log = opt("logfile-path") ?? zipLog;
      if (long.has("show-command") || scanArgs.some((word) => word === "-so")) return [];
      if (flags.has("T") || long.has("test") || long.has("show-files") || scanArgs.some((word) => /^-s[fuUcd]$/.test(word))) return finish([log]);
      const out = opt("out");
      if (out) return finish([...withVolumes(out, opt("s", "split-size")), log]);
      const archive = operands[0];
      if (!archive || archive === "-") return finish([log]);
      return finish([...withVolumes(/\.zip$/i.test(archive) ? archive : `${archive}.zip`, opt("s", "split-size")), log]);
    }
    case "unzip": {
      if (scan.order.filter(([name]) => name === "d").length > 1) return []; if ([..."lvtzpcZh"].some((letter) => flags.has(letter)) || long.has("list") || long.has("test")) return [];
      return finish([opt("d") ?? "."]);
    }
    case "seven": {
      const command = operands[0] ?? "";
      if (args.includes("-so") && /^(?:a|u|x|e)$/.test(command)) return [];
      if (/^(?:a|u)$/.test(command)) return finish(withVolumes(archiveName(operands[1], sevenExt()), opt("v")));
      if (/^(?:d|rn)$/.test(command)) return finish([archiveName(operands[1], sevenExt())]);
      if (/^(?:x|e)$/.test(command)) return finish([opt("o") ?? "."]);
      return [];
    }
    case "rar": {
      const command = operands[0] ?? "";
      if (verb === "rar" && /^(?:a|u|m)$/.test(command)) return finish(withVolumes(archiveName(operands[1], ".rar"), opt("v")));
      if (verb === "rar" && /^(?:d|rn|f|c|ch|k|rr\d*|cf)$/.test(command)) return finish([archiveName(operands[1], ".rar")]);
      if (verb === "rar" && /^s.*$/.test(command)) return finish([operands[1]]);
      if (/^(?:x|e)$/.test(command)) { const last = operands.at(-1); return finish([operands.length > 2 && last !== undefined && /[/\\]$/.test(last) ? last : "."]); }
      return [];
    }
    case "compress": {
      if ([...(spec.stdoutShort ?? "")].some((letter) => flags.has(letter)) || (spec.stdoutLong ?? []).some((name) => long.has(name))) return [];
      if ([...(spec.listShort ?? "")].some((letter) => flags.has(letter)) || (spec.listLong ?? []).some((name) => long.has(name))) return [];
      const out = opt(spec.outShort, ...(spec.outLong ?? []));
      if (out) return finish(withVolumes(out, opt("volume-size")));
      const outDir = opt(...(spec.dirLong ?? []));
      const decompress = spec.decompress || flags.has("d") || long.has("decompress") || long.has("uncompress");
      const suffix = verb === "lzip" || verb === "lunzip" ? undefined : opt("S", "suffix");
      const files = operands.filter((word) => word !== "-");
      if (spec.twoOperandOut && files.length >= 2) return finish([files[1]]);
      if (!outDir && (flags.has("r") || long.has("recursive"))) return finish(files.map((file) => file.replace(/\/+$/, "") || file));
      const format = ["xz", "unxz", "lzma", "unlzma"].includes(verb) ? opt("format") : undefined; const derived = files.map((file) => {
        let name: string;
        if (decompress) {
          if (suffix && file.endsWith(suffix)) name = file.slice(0, -suffix.length);
          else if (format === "lzma" && file.toLowerCase().endsWith(".lzma")) name = file.slice(0, -5); else if (format === "xz" && file.toLowerCase().endsWith(".xz")) name = file.slice(0, -3);
          else {
            const hit = (spec.strip ?? []).find(([from]) => file.toLowerCase().endsWith(from.toLowerCase()) && file.length > from.length);
            name = hit ? file.slice(0, file.length - hit[0].length) + hit[1] : file;
          }
        } else name = file + (suffix ?? (format === "lzma" ? ".lzma" : format === "xz" ? ".xz" : verb === "pigz" && (flags.has("z") || long.has("zlib")) ? ".zz" : verb === "zopfli" && long.has("zlib") ? ".zz" : verb === "zopfli" && long.has("deflate") ? ".deflate" : spec.ext ?? ""));
        return outDir ? path.join(outDir, path.basename(name)) : name;
      });
      return finish(derived.flatMap((name) => withVolumes(name, opt("volume-size"))));
    }
    case "shar": {
      const prefix = opt(spec.outShort, ...(spec.outLong ?? []));
      if (prefix !== undefined && archiveLiteral(prefix)) return finish([`${prefix}.01`, path.dirname(prefix)]);
      const dir = archiveCounted(prefix);
      return dir ? finish([dir]) : [];
    }
    case "uudecode":
      return finish([opt(spec.outShort, ...(spec.outLong ?? [])) ?? "."]);
    case "uuencode":
      return finish([opt(spec.outShort)]);
    case "inplace": {
      if (spec.outShort && opt(spec.outShort)) return finish([opt(spec.outShort)]);
      if (spec.writeShort && ![...spec.writeShort].some((letter) => flags.has(letter))) return [];
      if ([...(spec.listShort ?? "")].some((letter) => flags.has(letter)) || (spec.listLong ?? []).some((name) => long.has(name))) return [];
      return finish(operands.slice(0, 1));
    }
    case "extract": {
      if ([...(spec.listShort ?? "")].some((letter) => flags.has(letter)) || (spec.listLong ?? []).some((name) => long.has(name))) return [];
      return finish([opt(spec.dirShort, ...(spec.dirLong ?? []), "directory") ?? "."]);
    }
    case "unsquash": {
      if ([...(spec.listShort ?? "")].some((letter) => flags.has(letter)) || (spec.listLong ?? []).some((name) => long.has(name))) return [];
      return finish([opt("d") ?? "squashfs-root"]);
    }
    case "cpio": {
      if (flags.has("t") || long.has("list")) return [];
      if (flags.has("o") || long.has("create")) return finish([opt("O", "F", "file", "archive")]);
      if (flags.has("i") || long.has("extract")) return long.has("to-stdout") ? [] : finish([opt("D", "directory") ?? "."]);
      if (flags.has("p") || long.has("pass-through")) return finish([operands.at(-1)]);
      return [];
    }
    case "pax": {
      if (flags.has("r") && flags.has("w")) return finish([operands.at(-1)]);
      if (flags.has("w")) return finish([opt("f", "file")]);
      if (flags.has("r")) return finish(["."]);
      return [];
    }
    case "dar": {
      if (flags.has("l") || flags.has("t") || flags.has("d") || long.has("list") || long.has("test") || long.has("diff")) return [];
      if (flags.has("c") || long.has("create")) {
        const base = opt("c", "create") ?? operands[0];
        return finish(withVolumes(base ? `${base}.1.dar` : undefined, opt("s", "slice")));
      }
      if (flags.has("x") || long.has("extract")) return finish([opt("R", "root") ?? "."]);
      return [];
    }
    case "ditto":
      return finish(operands.length >= 2 ? [operands.at(-1)] : []);
    case "xar": {
      if (flags.has("t") || long.has("list")) return [];
      if (flags.has("c") || long.has("create")) return finish([opt("f", "file")]);
      if (flags.has("x") || long.has("extract")) return finish([opt("C", "directory") ?? "."]);
      return [];
    }
    case "deb": {
      const command = operands[0] ?? "";
      if (flags.has("b") || long.has("build") || command === "build") return finish([command === "build" ? operands[2] ?? (operands[1] ? `${operands[1]}.deb` : undefined) : operands[1] ?? (operands[0] ? `${operands[0]}.deb` : undefined)]);
      if (flags.has("x") || flags.has("X") || long.has("extract") || long.has("vextract") || command === "extract") return finish([operands[command === "extract" ? 2 : 1] ?? "."]);
      if (flags.has("e") || long.has("control") || command === "control") return finish([operands[command === "control" ? 2 : 1] ?? "DEBIAN"]);
      return [];
    }
    case "iso": {
      if (args.some((word) => /^-{1,2}(?:print-size|help|version)(?:=|$)/.test(word))) return [];
      let target: string | undefined;
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        if (word === "-outdev" || word === "-o" || word === "--output" || word === "--outdev") {
          if (args[i + 1] !== undefined && !/^--(?:output|outdev|dev|volid|appid|publisher|preparer|help|version)(?:=|$)/.test(args[i + 1]!)) target = args[++i];
        } else if (/^--(?:output|outdev)=/.test(word)) target = word.slice(word.indexOf("=") + 1);
        else if (/^-o./.test(word)) target = word.slice(2).replace(/^=/, "");
      }
      return finish([target]);
    }
    default:
      return [];
  }
}

function archiveCallWords(value: string): Array<{ text: string; operator: boolean }> {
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
      else if (["&&", "||", "|&", ">>", ">&", "<&", "&>", "<>"].includes(pair)) { words.push({ text: pair, operator: true }); i++; }
      else words.push({ text: c, operator: true });
    } else { current += c; started = true; }
  }
  flush();
  return words;
}

function archiveSetNoexec(words: string[], current: boolean): boolean | undefined {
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

function archiveCallWrites(call: string, dir: string | undefined, full = false): string[] {
  const targets: string[] = [];
  const dirs: Array<string | undefined> = [];
  const pushed: Array<string | undefined> = [];
  const pushedStack: Array<Array<string | undefined>> = [];
  let segment: Array<{ text: string; operator: boolean }> = [];
  let currentDir = dir, noexec = false;
  let envState: ArchiveEnvState = full ? cloneArchiveEnv(archiveEnvCurrent) : exportedArchiveEnv(archiveEnvCurrent);
  let homeState: VarState = full ? cloneVar(homeCurrent) : exportedVar(homeCurrent);
  let cdpathState: VarState = full ? cloneVar(cdpathCurrent) : exportedVar(cdpathCurrent);
  let oldpwdState: VarState = full ? cloneVar(oldpwdCurrent) : exportedVar(oldpwdCurrent);
  let pwdState: VarState = full ? cloneVar(pwdCurrent) : { value: undefined, known: true, exported: true };
  let varsState: VarsState = full ? cloneVars(childVarsCurrent) : exportedVars(childVarsCurrent);
  const noexecStack: boolean[] = [];
  const envStack: ArchiveEnvState[] = [];
  const homeStack: VarState[] = [];
  const cdpathStack: VarState[] = [];
  const oldpwdStack: VarState[] = [];
  const pwdStack: VarState[] = [];
  const varsStack: VarsState[] = [];
  interface CallSnap { dir: string | undefined; pushed: Array<string | undefined>; noexec: boolean; envState: ArchiveEnvState; homeState: VarState; cdpathState: VarState; oldpwdState: VarState; pwdState: VarState; varsState: VarsState }
  const snap = (): CallSnap => ({ dir: currentDir, pushed: pushed.slice(), noexec, envState: cloneArchiveEnv(envState), homeState: cloneVar(homeState), cdpathState: cloneVar(cdpathState), oldpwdState: cloneVar(oldpwdState), pwdState: cloneVar(pwdState), varsState: cloneVars(varsState) });
  const restore = (back: CallSnap) => { currentDir = back.dir; pushed.length = 0; pushed.push(...back.pushed); noexec = back.noexec; envState = cloneArchiveEnv(back.envState); homeState = cloneVar(back.homeState); cdpathState = cloneVar(back.cdpathState); oldpwdState = cloneVar(back.oldpwdState); pwdState = cloneVar(back.pwdState); varsState = cloneVars(back.varsState); };
  let listStart = snap(), cmdStart = snap(), pipeStart: CallSnap | undefined;
  const snapStack: Array<{ listStart: CallSnap; cmdStart: CallSnap; pipeStart: CallSnap | undefined }> = [];
  const flush = () => {
    const words: string[] = [];
    const redirects: string[] = [];
    const ctx: VarCtx = { vars: varsState, home: homeState, cdpath: cdpathState, oldpwd: oldpwdState, pwd: pwdState, dir: currentDir };
    for (let i = 0; i < segment.length; i++) {
      const word = segment[i]!;
      if (word.operator && [">", ">>", "&>", "&>>", "<>", ">&"].includes(word.text)) {
        const raw = segment[++i]?.text;
        const target = word.text === ">&" && raw !== undefined && /^(?:\d+-?|-)$/.test(raw) ? undefined : archiveCounted(raw === undefined ? undefined : expandWord(raw, ctx));
        if (target !== undefined) { const placed = archivePlace(currentDir, target, homeState, oldpwdState, pwdState); if (placed !== undefined) redirects.push(placed); }
        continue;
      }
      if (word.operator && ["<", "<<", "<<<", "<&"].includes(word.text)) { i++; continue; }
      words.push(word.text);
    }
    const setState = archiveSetNoexec(words, noexec);
    if (setState !== undefined) { noexec = setState; targets.push(...redirects); segment = []; return; }
    if (noexec) { segment = []; return; }
    targets.push(...redirects);
    archiveEnvCurrent = cloneArchiveEnv(envState);
    homeCurrent = cloneVar(homeState);
    cdpathCurrent = cloneVar(cdpathState);
    oldpwdCurrent = cloneVar(oldpwdState);
    pwdCurrent = cloneVar(pwdState);
    varsCurrent = cloneVars(varsState);
    childVarsCurrent = cloneVars(varsState);
    if (words.length) targets.push(...archiveWrites(words, currentDir));
    applyAssignments(words, { vars: varsState, home: homeState, cdpath: cdpathState, oldpwd: oldpwdState, pwd: pwdState, archiveEnv: envState, dir: currentDir });
    let dirAt = plainVerbAt(words, ["cd", "pushd", "popd"]);
    let verbWord = dirAt === -1 ? undefined : words[dirAt];
    if (dirAt === -1) {
      let at = 0;
      while (/^[A-Za-z_]\w*=/.test(words[at] ?? "") || ["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(words[at] ?? "")) at++;
      let timed = true;
      for (;;) {
        const head = path.basename(expandWord(words[at] ?? "", ctx));
        if (head === "builtin") { at++; while (words[at] === "--") at++; }
        else if (head === "command") { at++; if (words[at] === "-p") at++; while (words[at] === "--") at++; }
        else if (head === "time" && timed) { at++; while (words[at] === "-p") at++; continue; }
        else break;
        timed = false;
      }
      const expanded = expandWord(words[at] ?? "", ctx);
      if (["cd", "pushd", "popd"].includes(expanded)) { dirAt = at; verbWord = expanded; }
    }
    if (dirAt !== -1) {
      const state = { dir: currentDir ?? "", known: currentDir !== undefined, pushed: pushed.map((entry) => ({ dir: entry ?? "", known: entry !== undefined })), oldpwd: cloneVar(oldpwdState), pwd: cloneVar(pwdState), moved: false, home: cloneVar(homeState), cdpath: cloneVar(cdpathState), prefixHome: cloneVar(homeState), prefixCdpath: cloneVar(cdpathState), prefixOldpwd: cloneVar(oldpwdState) };
      for (const word of words.slice(0, dirAt)) { applyVarAssign(state.prefixHome, word, "HOME", homeState, undefined, oldpwdState, pwdState, ctx); applyVarAssign(state.prefixCdpath, word, "CDPATH", homeState, undefined, oldpwdState, pwdState, ctx); applyVarAssign(state.prefixOldpwd, word, "OLDPWD", homeState, undefined, oldpwdState, pwdState, ctx); }
      moveDir(state, verbWord!, words.slice(dirAt + 1).map((word) => expandWord(word, ctx)));
      currentDir = state.known ? state.dir : undefined;
      oldpwdState = state.oldpwd; if (state.moved) pwdState = { value: undefined, known: true, exported: true };
      pushed.length = 0; pushed.push(...state.pushed.map((entry) => entry.known ? entry.dir : undefined));
    }
    segment = [];
  };
  for (const word of archiveCallWords(call)) {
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
    else if (word.operator && word.text === "(") { flush(); dirs.push(currentDir); pushedStack.push(pushed.slice()); noexecStack.push(noexec); envStack.push(cloneArchiveEnv(envState)); homeStack.push(cloneVar(homeState)); cdpathStack.push(cloneVar(cdpathState)); oldpwdStack.push(cloneVar(oldpwdState)); pwdStack.push(cloneVar(pwdState)); varsStack.push(cloneVars(varsState)); snapStack.push({ listStart, cmdStart, pipeStart }); listStart = snap(); cmdStart = snap(); pipeStart = undefined; }
    else if (word.operator && word.text === ")") { flush(); if (dirs.length) currentDir = dirs.pop(); if (pushedStack.length) { const back = pushedStack.pop()!; pushed.length = 0; pushed.push(...back); } if (noexecStack.length) noexec = noexecStack.pop()!; if (envStack.length) envState = envStack.pop()!; if (homeStack.length) homeState = homeStack.pop()!; if (cdpathStack.length) cdpathState = cdpathStack.pop()!; if (oldpwdStack.length) oldpwdState = oldpwdStack.pop()!; if (pwdStack.length) pwdState = pwdStack.pop()!; if (varsStack.length) varsState = varsStack.pop()!; const snaps = snapStack.pop(); if (snaps) { listStart = snaps.listStart; cmdStart = snaps.cmdStart; pipeStart = snaps.pipeStart; } }
    else segment.push(word);
  }
  flush();
  return [...new Set(targets)];
}

function archiveShellWrites(words: string[], dir: string | undefined): string[] {
  const shell = path.basename(words[0] ?? "").replace(/^-/, "");
  let noexec = false;
  for (let i = 1; i < words.length; i++) {
    const word = words[i]!;
    if (word === "--") return [];
    if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
    if (shell === "fish" && word === "--no-execute") { noexec = true; continue; }
    if (shell === "fish" && (word === "--command" || word.startsWith("--command="))) {
      const call = word === "--command" ? words[i + 1] ?? "" : word.slice("--command=".length);
      return noexec ? [] : archiveCallWrites(call, dir);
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
        return noexec ? [] : archiveCallWrites(words[i + 1] ?? "", dir);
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

function archiveJsRunnerWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  let scan = 1, currentDir = dir, call: string | undefined;
  const dirLongs = head === "pnpm" || head === "pnpx" ? ["--dir"] : head === "yarn" || head === "bun" ? ["--cwd"] : head === "npm" || head === "npx" ? ["--prefix"] : [];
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
        currentDir = archiveChdir(currentDir, attached ?? words[scan + 1]);
        if (attached === undefined) scan++;
        continue;
      }
      if ((head === "pnpm" || head === "pnpx") && /^-C./.test(word)) { currentDir = archiveChdir(currentDir, word.slice(2)); continue; }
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
  if (call !== undefined) return archiveCallWrites(call, currentDir);
  return words[scan] ? archiveWrites(words.slice(scan), currentDir) : [];
}

interface ArchiveRunnerSpec {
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

const ARCHIVE_RUNNERS: Record<string, ArchiveRunnerSpec> = {
  ...Object.fromEntries(["conda", "mamba", "micromamba"].map((name) => [name, { sub: "run", values: new Set(["--name", "--prefix"]), letters: "np", chdir: new Set(["--cwd"]), globalValues: new Set(["--root-prefix", "--rc-file"]), globalLetters: "r", abbrev: name === "conda" }])),
  ...Object.fromEntries(["foreman", "honcho"].map((name) => [name, { sub: "run", values: new Set(["--env", "--port", "--formation", "--concurrency", "--timeout"]), letters: "ep", chdir: new Set(["--root"]), chdirLetters: "d", globalValues: new Set(["--env"]), globalLetters: "e", globalChdir: new Set(["--root"]), globalChdirLetters: "d", abbrev: true }])),
  uv: { sub: "run", values: new Set(["--from", "--with", "--with-editable", "--with-requirements", "--python", "--project", "--package", "--extra", "--group", "--index", "--default-index", "--index-url", "--extra-index-url", "--find-links", "--constraints", "--overrides", "--exclude-newer", "--env-file", "--config-file", "--cache-dir", "--color", "--link-mode", "--refresh-package", "--upgrade-package", "--reinstall-package", "--python-platform", "--python-version", "--resolution", "--prerelease", "--keyring-provider", "--index-strategy", "--fork-strategy", "--directory"]), letters: "p", chdir: new Set(["--directory"]), globalValues: new Set(["--project", "--cache-dir", "--color", "--config-file", "--allow-insecure-host"]), globalChdir: new Set(["--directory"]) },
  pixi: { sub: "run", values: new Set(["--environment", "--manifest-path"]), letters: "e", globalValues: new Set(["--manifest-path", "--color"]) },
  poetry: { sub: "run", values: new Set<string>(), letters: "", globalChdir: new Set(["--directory"]), globalChdirLetters: "C" },
  pipenv: { sub: "run", values: new Set<string>(), letters: "" },
  pdm: { sub: "run", values: new Set(["--project", "--venv", "--group"]), letters: "pG", globalValues: new Set(["--project"]), globalLetters: "p" },
  hatch: { sub: "run", values: new Set(["--env"]), letters: "e", globalValues: new Set(["--env"]), globalLetters: "e" },
  rye: { sub: "run", values: new Set<string>(), letters: "" },
  volta: { sub: "run", values: new Set(["--node", "--npm", "--yarn", "--pnpm"]), letters: "" },
  dotenvx: { sub: "run", values: new Set(["--env-file", "--env"]), letters: "fe" },
  doppler: { sub: "run", values: new Set(["--project", "--config", "--token", "--api-host", "--fallback", "--fallback-only", "--name-transformer", "--mount", "--no-file"]), letters: "pc", call: true, globalValues: new Set(["--project", "--config", "--token", "--api-host"]), globalLetters: "pc" },
  infisical: { sub: "run", values: new Set(["--env", "--projectId", "--project-id", "--token", "--path", "--domain", "--tags", "--secret-overriding"]), letters: "e", call: true, globalValues: new Set(["--env", "--projectId", "--project-id", "--token", "--path", "--domain", "--tags", "--secret-overriding"]), globalLetters: "e" },
  op: { sub: "run", values: new Set(["--env-file", "--account"]), letters: "", globalValues: new Set(["--account", "--cache-dir", "--config"]) },
  bundle: { sub: "exec", values: new Set<string>(), letters: "" },
  fnm: { sub: "exec", values: new Set(["--using"]), letters: "" },
  asdf: { sub: "exec", values: new Set<string>(), letters: "" },
  ...Object.fromEntries(["pyenv", "rbenv", "nodenv", "jenv", "goenv", "plenv", "phpenv", "sbtenv", "scalaenv", "erlenv", "exenv", "luaenv"].map((name) => [name, { sub: "exec", values: new Set<string>(), letters: "" }])),
};

function archiveRunnerWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  const runner = ARCHIVE_RUNNERS[head]!;
  const known = [...new Set([...runner.values, ...(runner.chdir ?? []), ...(runner.globalValues ?? []), ...(runner.globalChdir ?? []), "--help", "--version"])].map((name) => name.slice(2));
  const resolve = (name: string): string | undefined => {
    if (!runner.abbrev || known.includes(name)) return name;
    const hits = known.filter((long) => long.startsWith(name));
    return hits.length === 1 ? hits[0] : hits.length > 1 ? undefined : name;
  };
  let at = 1, currentDir = dir;
  let preCall: string | undefined;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (!word.startsWith("-") || word === "-") break;
    if (word === "--") return [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = resolve(eq === -1 ? word.slice(2) : word.slice(2, eq));
      if (runner.abbrev && name === undefined) return [];
      if (name === "help" || name === "version") return [];
      if (runner.call && name === "command") { preCall = eq === -1 ? words[++at] ?? "" : word.slice(eq + 1); continue; }
      if (name !== undefined && runner.globalChdir?.has(`--${name}`)) { currentDir = archiveChdir(currentDir, eq === -1 ? words[at + 1] : word.slice(eq + 1)); if (eq === -1) at++; continue; }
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
        currentDir = archiveChdir(currentDir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1]);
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
  if (preCall !== undefined) return archiveCallWrites(preCall, currentDir);
  if (head === "uv" && words[at] === "tool") at++;
  if (words[at] !== runner.sub) return [];
  let call: string | undefined;
  for (at++; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = resolve(eq === -1 ? word.slice(2) : word.slice(2, eq));
      if (runner.abbrev && name === undefined) return [];
      if (name === "help" || name === "version") return [];
      if (name !== undefined && runner.chdir?.has(`--${name}`)) { currentDir = archiveChdir(currentDir, eq === -1 ? words[at + 1] : word.slice(eq + 1)); if (eq === -1) at++; continue; }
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
        currentDir = archiveChdir(currentDir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1]);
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
  if (call !== undefined) return archiveCallWrites(call, currentDir);
  return words[at] ? archiveWrites(words.slice(at), currentDir) : [];
}

const ARCHIVE_LAUNCHERS: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  taskset: { values: new Set(["--cpu-list"]), letters: "c", query: new Set(["--pid"]), queryLetters: "p" },
  chrt: { values: new Set(["--sched-runtime", "--sched-period", "--sched-deadline"]), letters: "TPD", query: new Set(["--max", "--pid"]), queryLetters: "mp" },
  numactl: { values: new Set(["--interleave", "--preferred", "--cpunodebind", "--physcpubind", "--membind", "--offset", "--shm", "--shmmode", "--file", "--length"]), letters: "ipNCm", query: new Set(["--hardware", "--show", "--statistics"]), queryLetters: "HsV" },
  flock: { values: new Set(["--timeout", "--conflict-exit-code"]), letters: "wE", query: new Set<string>(), queryLetters: "V" },
  watch: { values: new Set(["--interval"]), letters: "n", query: new Set<string>(), queryLetters: "v" },
  prlimit: { values: new Set<string>(), letters: "", query: new Set(["--pid", "--output", "--json"]), queryLetters: "poV" },
};

function archiveLauncherWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = ARCHIVE_LAUNCHERS[head]!;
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
      if (head === "taskset" && name === "--cpu-list" && (eq === -1 ? args[at + 1] : word.slice(eq + 1)) === "") return [];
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
      if (head === "taskset" && letter === "c" && j === word.length - 1 && args[at + 1] === "") return [];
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
  if (head === "watch") return rest.length ? archiveCallWrites(rest.join(" "), dir) : [];
  if (head === "flock") {
    if (rest[0] === "") return [];
    if (flockCall !== undefined) return rest.length ? archiveCallWrites(flockCall, dir) : [];
    if (rest[1] === "-c" || rest[1] === "--command") return rest[2] !== undefined ? archiveCallWrites(rest[2], dir) : [];
    return rest.length > 1 ? archiveWrites(rest.slice(1), dir) : [];
  }
  if (head === "taskset") {
    if (cpuList) return rest.length ? archiveWrites(rest, dir) : [];
    return rest.length > 1 && /^(?:0[xX])?[0-9a-fA-F]+$/.test(rest[0]!) ? archiveWrites(rest.slice(1), dir) : [];
  }
  if (head === "chrt") return rest.length > 1 && /^\d+$/.test(rest[0]!) ? archiveWrites(rest.slice(1), dir) : [];
  return rest.length ? archiveWrites(rest, dir) : [];
}

const ARCHIVE_SESSION: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string; skip: Set<string>; skipLetters: string; require?: string }> = {
  doas: { values: new Set<string>(), letters: "aCu", query: new Set<string>(), queryLetters: "L", skip: new Set<string>(), skipLetters: "" },
  pkexec: { values: new Set(["--user"]), letters: "", query: new Set<string>(), queryLetters: "", skip: new Set<string>(), skipLetters: "", require: "--keep-cwd" },
  setpriv: { values: new Set(["--reuid", "--regid", "--groups", "--securebits", "--inh-caps", "--ambient-caps", "--bounding-set", "--selinux-label", "--apparmor-profile"]), letters: "", query: new Set(["--dump"]), queryLetters: "V", skip: new Set<string>(), skipLetters: "" },
  unshare: { values: new Set(["--propagation", "--setuid", "--setgid", "--map-user", "--map-group", "--map-users", "--map-groups"]), letters: "SG", query: new Set<string>(), queryLetters: "V", skip: new Set(["--root", "--wd"]), skipLetters: "Rw" },
  "systemd-run": { values: new Set(["--property", "--setenv", "--uid", "--gid", "--slice", "--unit", "--description", "--nice", "--working-directory", "--machine", "--host"]), letters: "pE", query: new Set<string>(), queryLetters: "", skip: new Set(["--working-directory", "--machine", "--host"]), skipLetters: "MH", require: "--scope" },
  "dbus-run-session": { values: new Set(["--config-file", "--dbus-daemon"]), letters: "", query: new Set<string>(), queryLetters: "", skip: new Set<string>(), skipLetters: "" },
};

function archiveSessionWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "su" || head === "sg" || head === "runuser") {
    let login = false, call: string | undefined, user = false, viaUser = false, bare: string | undefined;
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") {
        if (head === "runuser" && !login && at + 1 < args.length) return archiveWrites(args.slice(at + 1), dir);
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
      if (head === "runuser" && viaUser) return login ? [] : archiveWrites(args.slice(at), dir);
      if (!user) { user = true; continue; }
      if (head === "sg" && bare === undefined) bare = word;
    }
    if (login) return [];
    if (call !== undefined) return archiveCallWrites(call, dir);
    return bare !== undefined ? archiveCallWrites(bare, dir) : [];
  }
  const spec = ARCHIVE_SESSION[head]!;
  let required = spec.require === undefined, currentDir = dir;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return required && args[at] ? archiveWrites(args.slice(at), currentDir) : []; }
    if (!word.startsWith("-") || word === "-") return required ? archiveWrites(args.slice(at), currentDir) : [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) {
        const value = eq === -1 ? args[++at] : word.slice(eq + 1);
        if (head === "unshare" && name === "--wd") { currentDir = archiveChdir(currentDir, value); continue; }
        if (head === "systemd-run" && name === "--working-directory" && value) { currentDir = archiveChdir(currentDir, value); continue; }
        return [];
      }
      if (head === "systemd-run" && name === "--property") {
        const value = eq === -1 ? args[at + 1] : word.slice(eq + 1);
        if (value?.startsWith("WorkingDirectory=")) {
          const moved = value.slice("WorkingDirectory=".length);
          if (!moved) return [];
          currentDir = archiveChdir(currentDir, moved);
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
      if (!moved) return [];
      currentDir = archiveChdir(currentDir, moved);
      if (word === "-p") at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h" || spec.queryLetters.includes(letter)) return [];
      if (spec.skipLetters.includes(letter)) {
        if (head === "unshare" && letter === "w") {
          const rest = word.slice(j + 1).replace(/^=/, "");
          currentDir = archiveChdir(currentDir, rest || args[at + 1]);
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

const ARCHIVE_TRACE: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  strace: { values: new Set(["--output", "--trace", "--string-limit", "--attach", "--user", "--env", "--detach-on", "--sort-by", "--output-separately", "--column", "--interruptible"]), letters: "eosaupPEbOSXI", query: new Set(["--attach"]), queryLetters: "p" },
  ltrace: { values: new Set(["--output", "--trace", "--library", "--attach", "--user", "--string-limit", "--config", "--debug", "--maxelts", "--indent", "--exclude", "--where"]), letters: "eosuplxaADFn", query: new Set(["--attach"]), queryLetters: "p" },
  valgrind: { values: new Set(["--tool", "--log-file", "--xml-file", "--suppressions", "--gen-suppressions", "--error-exitcode", "--track-origins", "--leak-check", "--show-leak-kinds", "--vgdb", "--trace-children", "--child-silent-after-fork", "--sim-hints", "--read-var-info", "--num-callers", "--max-stackframe", "--main-stacksize", "--run-libc-freeres", "--demangle", "--error-limit", "--show-error-list", "--log-fd", "--xml-fd", "--input-fd", "--trace-children-skip", "--trace-children-skip-by-arg", "--vex-iropt-level", "--vex-iropt-precise-memory-exns", "--fair-sched", "--kernel-variant", "--merge-recursive-frames"]), letters: "", query: new Set<string>(), queryLetters: "" },
  perf: { values: new Set(["--event", "--output", "--pid", "--tid", "--cpu", "--interval-print", "--timeout", "--repeat", "--field-separator", "--cgroup", "--call-graph", "--freq", "--count", "--mmap-pages", "--user", "--uid", "--filter", "--exclude-perf", "--log-fd", "--control", "--overwrite", "--switch-output", "--switch-max-files", "--affinity", "--clockid", "--running-time", "--initial-delay", "--big-num", "--metric-no-merge", "--metric-no-group", "--detailed", "--transaction", "--per-core", "--per-socket", "--per-die", "--per-cache", "--per-thread", "--no-inherit", "--inherit", "--proc-map-timeout", "--max-size", "--group", "--sample-cpu", "--sample-identifier", "--sample-period", "--sample-rate", "--cpu-list", "--workload", "--buffer-size", "--block-size", "--record-namespaces", "--tail-synthesize", "--namespaces", "--switch-output-size", "--switch-output-signal", "--compression-level", "--zstd", "--vmlinux", "--kcore", "--buildid-all", "--buildid-mmap", "--buildid-dir", "--aux-sample-size", "--data", "--input", "--symfs", "--field", "--group-by", "--max-stack", "--percent-limit", "--branch-history", "--hierarchy", "--mem-mode", "--objdump", "--source", "--disassembler-style", "--prefix", "--prefix-strip", "--cpu-utilization", "--show-cpu-utilization", "--show-total-period", "--show-nr-samples", "--show-ref-call-graph", "--time", "--time-quantum"]), letters: "eoptuCIFcmrxG", query: new Set(["--pid", "--tid"]), queryLetters: "pt" },
};

function archiveTraceWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = ARCHIVE_TRACE[head]!;
  let args = words.slice(1);
  if (head === "perf") {
    if (args[0] !== "stat" && args[0] !== "record") return [];
    args = args.slice(1);
  }
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return args[at] ? archiveWrites(args.slice(at), dir) : []; }
    if (!word.startsWith("-") || word === "-") return archiveWrites(args.slice(at), dir);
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

interface ArchiveDelegatingSpec {
  values: Set<string>;
  letters: string;
  query: Set<string>;
  queryLetters: string;
  skip: Set<string>;
  skipLetters: string;
  dash: Set<string>;
  dashSkip: Set<string>;
  words: number;
  callLetters: string;
  callLong: Set<string>;
}

const archiveDelegating = (values: string[], letters: string, extra: Partial<ArchiveDelegatingSpec> = {}): ArchiveDelegatingSpec => ({
  values: new Set(values), letters, query: new Set<string>(), queryLetters: "hV",
  skip: new Set<string>(), skipLetters: "", dash: new Set<string>(), dashSkip: new Set<string>(), words: 0, callLetters: "", callLong: new Set<string>(), ...extra,
});

const ARCHIVE_DELEGATING: Record<string, ArchiveDelegatingSpec> = {
  busybox: archiveDelegating([], "", { query: new Set(["--list", "--list-full", "--install"]), queryLetters: "h" }),
  toybox: archiveDelegating([], "", { queryLetters: "h" }),
  fakeroot: archiveDelegating(["--lib", "--libpath", "--load", "--save", "--faked"], "lifs", { queryLetters: "hv" }),
  eatmydata: archiveDelegating([], "", { queryLetters: "h" }),
  catchsegv: archiveDelegating([], "", { queryLetters: "h" }),
  chronic: archiveDelegating([], "", { queryLetters: "h" }),
  ifne: archiveDelegating([], "", { queryLetters: "h" }),
  unbuffer: archiveDelegating([], "", { queryLetters: "h" }),
  proxychains: archiveDelegating(["--config-file"], "f", { queryLetters: "h" }),
  proxychains4: archiveDelegating(["--config-file"], "f", { queryLetters: "h" }),
  torsocks: archiveDelegating(["--user", "--pass", "--config"], "upc", { query: new Set(["--shell"]), queryLetters: "hvs" }),
  tsocks: archiveDelegating([], "", { queryLetters: "h" }),
  entr: archiveDelegating([], "", { queryLetters: "h", callLetters: "s" }),
  watchexec: archiveDelegating(["--exts", "--filter", "--watch", "--ignore", "--debounce", "--delay", "--signal", "--shell", "--env", "--project-origin", "--filter-file", "--ignore-file", "--fs-events", "--poll", "--emit-events-to", "--stop-signal", "--stop-timeout", "--on-busy-update"], "efwidso", { query: new Set(["--only-emit-events"]), queryLetters: "hV", skip: new Set(["--workdir"]) }),
  "aa-exec": archiveDelegating(["--profile"], "p", { queryLetters: "hV" }),
  cgexec: archiveDelegating([], "g", { queryLetters: "h" }),
  runcon: archiveDelegating(["--type", "--user", "--role", "--range"], "turl", { queryLetters: "" }),
  setarch: archiveDelegating([], "", { words: 1 }),
  linux32: archiveDelegating([], ""),
  linux64: archiveDelegating([], ""),
  script: archiveDelegating(["--output-file", "--input-file", "--log-io", "--log-timing", "--log-out", "--log-in", "--flush-time"], "OIBT", { callLetters: "c", callLong: new Set(["--command"]) }),
  mpirun: archiveDelegating(["--np", "--n", "--host", "--hostfile", "--machinefile", "--map-by", "--rank-by", "--bind-to", "--prefix", "--report-bindings", "--display-map", "--tune", "--hetero-nodes"], "", {
    queryLetters: "", dash: new Set(["-np", "-n", "-host", "-hostfile", "-machinefile", "-x", "-prefix", "-map-by", "-rank-by", "-bind-to"]),
    dashSkip: new Set(["-wdir", "-wd"]), skip: new Set(["--wdir", "--wd"]),
  }),
  srun: archiveDelegating(["--ntasks", "--cpus-per-task", "--nodes", "--partition", "--time", "--account", "--job-name", "--output", "--error", "--mem", "--gres", "--qos", "--constraint", "--reservation", "--nodelist", "--exclude", "--cpu-bind", "--mem-bind", "--distribution", "--hint", "--threads-per-core", "--sockets-per-node", "--cores-per-socket", "--ntasks-per-node", "--ntasks-per-socket", "--ntasks-per-core", "--mincpus", "--tmp", "--signal", "--kill-command"], "ncNptAJoewxdm", { skip: new Set(["--chdir"]), skipLetters: "D" }),
};
ARCHIVE_DELEGATING.mpiexec = ARCHIVE_DELEGATING.mpirun!;

function archiveDelegatingWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = ARCHIVE_DELEGATING[head]!;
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
    if (spec.dashSkip.has(word)) { currentDir = archiveChdir(currentDir, args[++at]); continue; }
    const dashMoved = [...spec.dashSkip].find((dash) => word.startsWith(`${dash}=`));
    if (dashMoved) { currentDir = archiveChdir(currentDir, word.slice(dashMoved.length + 1)); continue; }
    if (spec.dash.has(word)) { if (!args[at + 1]) return []; at++; continue; }
    if ([...spec.dash].some((dash) => word.startsWith(dash) && /^(?:=|\d)/.test(word.slice(dash.length)))) continue;
    if (word === "-mca" || word === "--mca") { at += 2; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) {
        if ((head === "srun" && name === "--chdir") || ((head === "mpirun" || head === "mpiexec") && (name === "--wdir" || name === "--wd")) || (head === "watchexec" && name === "--workdir")) { currentDir = archiveChdir(currentDir, eq === -1 ? args[++at] : word.slice(eq + 1)); continue; }
        return [];
      }
      if (spec.callLong.has(name)) { call = eq === -1 ? args[++at] : word.slice(eq + 1); continue; }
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
          currentDir = archiveChdir(currentDir, rest || args[at + 1]);
          consumed = !rest;
          break;
        }
        return [];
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
  if (head === "script") return call === undefined ? [] : archiveCallWrites(call, currentDir);
  if (call !== undefined) return archiveCallWrites(call, currentDir);
  if (head === "setarch" && args[at] === "") return [];
  let rest = args.slice(at + spec.words);
  if (head === "runcon" && rest.length > 1 && rest[0]!.includes(":")) rest = rest.slice(1);
  if (head === "watchexec" && rest.length === 1 && rest[0]!.includes(" ")) return archiveCallWrites(rest[0]!, currentDir);
  return rest.length ? archiveWrites(rest, currentDir) : [];
}

function archiveOperandRunnerWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  const values = head === "aws-vault" ? new Set(["--duration", "--mfa-token", "--region", "--session-ttl", "--assume-role-ttl", "--source-profile", "--backend", "--prompt"]) : new Set<string>();
  if (words[1] !== "exec") return [];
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
    const eq = word.indexOf("=");
    if (eq === -1 && values.has(word)) at++;
  }
  return words[at] ? archiveWrites(words.slice(at), dir) : [];
}

function archiveSopsWrites(words: string[], dir: string | undefined): string[] {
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
  return rest.length === 1 ? archiveCallWrites(rest[0]!, dir) : archiveWrites(rest, dir);
}

function archiveMiseWrites(words: string[], dir: string | undefined): string[] {
  let at = 1, currentDir = dir;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "exec" || word === "x") { at++; break; }
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-V") return [];
    const moved = /^(?:-C|--cd)=(.*)$/.exec(word)?.[1] ?? /^-C(.+)$/.exec(word)?.[1];
    if (moved !== undefined) { currentDir = archiveChdir(currentDir, moved); continue; }
    if (/^(?:-C|--cd)$/.test(word)) { currentDir = archiveChdir(currentDir, words[++at]); continue; }
    if (!word.startsWith("-")) return [];
  }
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") return words[at + 1] ? archiveWrites(words.slice(at + 1), currentDir) : [];
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-V") return [];
    const moved = /^(?:-C|--cd)=(.*)$/.exec(word)?.[1] ?? /^-C(.+)$/.exec(word)?.[1];
    if (moved !== undefined) { currentDir = archiveChdir(currentDir, moved); continue; }
    if (/^(?:-C|--cd)$/.test(word)) { currentDir = archiveChdir(currentDir, words[++at]); continue; }
    if (word === "-j" || word === "--jobs") { at++; continue; }
    if (word === "-c" || word === "--command") return words[at + 1] ? archiveCallWrites(words[at + 1]!, currentDir) : [];
    if (/^--command=/.test(word)) return archiveCallWrites(word.slice(10), currentDir);
  }
  return [];
}

function archiveSessionLauncherWrites(words: string[], dir: string | undefined): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "dtach" || head === "abduco") {
    let mode = "", socket = "";
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (!word.startsWith("-") || word === "-") {
        if (!mode) return [];
        if (!socket) { socket = word; continue; }
        return archiveWrites(args.slice(at), dir);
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
      if (!word.startsWith("-") || word === "-") return archiveWrites(args.slice(at), dir);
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
  return rest.length === 1 && rest[0]!.includes(" ") ? archiveCallWrites(rest[0]!, dir) : archiveWrites(rest, dir);
}

function archiveParallelWrites(words: string[], dir: string | undefined): string[] {
  const values = new Set(["--jobs", "--delay", "--timeout", "--retries", "--halt", "--env", "--arg-file", "--colsep", "--header", "--delimiter", "--max-args", "--max-procs", "--lines", "--tagstring", "--results", "--joblog", "--resume-failed", "--sshloginfile", "--transferfile", "--return", "--cleanup", "--basefile", "--trc", "--workdir", "--sshlogin"]);
  let at = 1, currentDir = dir;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (/^--(?:help|version|dry-run|citation)(?:=|$)/.test(word) || word === "-h") return [];
    if (/^--sshlogin(?:=|$)/.test(word) || /^-[^-]*S/.test(word)) return [];
    if (/^--(?:workdir|wd)$/.test(word)) { currentDir = archiveChdir(currentDir, words[at + 1]); at++; continue; }
    if (/^--(?:workdir|wd)=/.test(word)) { currentDir = archiveChdir(currentDir, word.slice(word.indexOf("=") + 1)); continue; }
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
  return filtered.length ? archiveWrites(filtered, currentDir) : [];
}

function archiveWrites(words: string[], dir: string | undefined): string[] {
  let restWords = words, currentDir = dir;
  const env: ArchiveEnvState = cloneArchiveEnv(archiveEnvCurrent);
  const shellHome: VarState = cloneVar(homeCurrent);
  const shellOldpwd: VarState = cloneVar(oldpwdCurrent);
  const shellPwd: VarState = cloneVar(pwdCurrent);
  let childHome: VarState = cloneVar(homeCurrent);
  let childCdpath: VarState = cloneVar(cdpathCurrent);
  let childOldpwd: VarState = cloneVar(oldpwdCurrent);
  let childPwd: VarState = cloneVar(pwdCurrent);
  const shellVars: VarsState = cloneVars(varsCurrent);
  const shellCdpath: VarState = cloneVar(cdpathCurrent);
  let childVars: VarsState = cloneVars(childVarsCurrent);
  const ctx: VarCtx = { vars: shellVars, home: shellHome, cdpath: shellCdpath, oldpwd: shellOldpwd, pwd: shellPwd, dir };
  for (;;) {
    if (restWords[0] === "") return [];
    if (/^[A-Za-z_]\w*=/.test(restWords[0] ?? "")) { applyArchiveEnvAssign(env, restWords[0]!, true, ctx); applyVarsAssign(childVars, restWords[0]!, ctx, true); applyVarAssign(childHome, restWords[0]!, "HOME", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childCdpath, restWords[0]!, "CDPATH", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childOldpwd, restWords[0]!, "OLDPWD", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childPwd, restWords[0]!, "PWD", shellHome, true, shellOldpwd, shellPwd, ctx); restWords = restWords.slice(1); continue; }
    if (["!", "then", "do", "else", "elif", "if", "while", "until", "{", "}", "coproc"].includes(restWords[0] ?? "")) { restWords = restWords.slice(1); continue; }
    if (["fi", "done", "esac"].includes(restWords[0] ?? "")) return [];
    if (restWords[0] === "case") {
      const at = restWords.findIndex((word) => word === ")" || word.endsWith(")"));
      if (at === -1) return [];
      restWords = restWords.slice(at + 1);
      continue;
    }
    if ((restWords[0] ?? "").includes("$")) restWords = [expandWord(restWords[0]!, ctx), ...restWords.slice(1)];
    const head = path.basename(restWords[0] ?? "");
    if (head === "chroot") {
      let skipChdir = false, at = 1;
      for (; at < restWords.length; at++) {
        const word = restWords[at]!;
        if (word === "--") { at++; break; }
        if (!word.startsWith("-") || word === "-") break; if (!word.startsWith("--")) return [];
        const eq = word.indexOf("=");
        const long = archiveLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["groups", "userspec", "skip-chdir", "help", "version"]);
        if (long === undefined || long === "help" || long === "version") return [];
        if (long === "skip-chdir") { if (eq !== -1) return []; skipChdir = true; continue; }
        if (!(eq === -1 ? restWords[at + 1] : word.slice(eq + 1))) return []; if (eq === -1) at++;
      }
      if (restWords[at] !== "/" || !restWords[at + 1]) return [];
      if (!skipChdir) currentDir = "/";
      restWords = restWords.slice(at + 1);
      continue;
    }
    if (head === "env") {
      for (let at = 1; at < restWords.length; at++) {
        const word = restWords[at]!;
        if (/^[A-Za-z_]\w*=/.test(word)) { applyArchiveEnvAssign(env, word, true, ctx); applyVarsAssign(childVars, word, ctx, true); applyVarAssign(childHome, word, "HOME", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childCdpath, word, "CDPATH", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childOldpwd, word, "OLDPWD", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childPwd, word, "PWD", shellHome, true, shellOldpwd, shellPwd, ctx); continue; }
        if (word === "--") break;
        if (word === "-") { for (const name of ARCHIVE_ENV_VARS) delete env[name]; childVars = {}; childHome = { value: undefined, known: true, exported: false }; childCdpath = { value: undefined, known: true, exported: false }; childOldpwd = { value: undefined, known: true, exported: false }; childPwd = { value: undefined, known: true, exported: false }; break; }
        if (!word.startsWith("-")) break;
        if (/^--(?:i|ig|ign|igno|ignor|ignore|ignore-|ignore-e|ignore-en|ignore-env|ignore-envi|ignore-envir|ignore-enviro|ignore-environ|ignore-environm|ignore-environme|ignore-environmen|ignore-environment)$/.test(word) || /^-[^-]*i/.test(word) && ![...word.slice(1)].some((letter, i) => "uCS".includes(letter) && i < word.indexOf("i"))) { for (const name of ARCHIVE_ENV_VARS) delete env[name]; childVars = {}; childHome = { value: undefined, known: true, exported: false }; childCdpath = { value: undefined, known: true, exported: false }; childOldpwd = { value: undefined, known: true, exported: false }; childPwd = { value: undefined, known: true, exported: false }; continue; }
        const unsetLong = /^--(?:u|un|uns|unse|unset)(?:=(.*))?$/.exec(word);
        if (unsetLong) { const name = unsetLong[1] ?? restWords[++at]; if (name !== undefined) { delete env[name]; delete childVars[name]; } if (name === "HOME") childHome = { value: undefined, known: true, exported: false }; if (name === "CDPATH") childCdpath = { value: undefined, known: true, exported: false }; if (name === "OLDPWD") childOldpwd = { value: undefined, known: true, exported: false }; if (name === "PWD") childPwd = { value: undefined, known: true, exported: false }; continue; }
        const unsetShort = /^-[^-]*u(.*)$/.exec(word);
        if (unsetShort && ![...word.slice(1)].some((letter, i) => "CS".includes(letter) && i < word.indexOf("u"))) { const name = unsetShort[1] || restWords[++at]; if (name !== undefined) { delete env[name]; delete childVars[name]; } if (name === "HOME") childHome = { value: undefined, known: true, exported: false }; if (name === "CDPATH") childCdpath = { value: undefined, known: true, exported: false }; if (name === "OLDPWD") childOldpwd = { value: undefined, known: true, exported: false }; if (name === "PWD") childPwd = { value: undefined, known: true, exported: false }; continue; }
        if (/^--(?:chdir|argv0|split-string)$/.test(word) || /^-[^-]*[CS]$/.test(word)) { at++; continue; }
        if (/^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)(?:=|$)/.test(word) || /^-[^-]*S/.test(word)) break;
      }
      let splitAt = -1, splitValue: string | undefined, splitEnd = -1, movedDir = currentDir;
      for (let at = 1; at < restWords.length; at++) {
        const word = restWords[at]!;
        if (/^[A-Za-z_]\w*=/.test(word)) continue;
        if (!word.startsWith("-") || word === "-" || word === "--") break;
        const moved = archiveWrapperChdir("env", word, restWords[at + 1], WRAPPERS.env!);
        if (moved) { movedDir = archiveChdir(currentDir, moved.value, shellHome, shellOldpwd, shellPwd, ctx); if (moved.consumed) at++; continue; }
        let attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
        let separated = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word);
        if (attached === undefined && !separated && /^-[^-]/.test(word)) {
          for (let i = 1; i < word.length; i++) {
            if (word[i] === "S") { if (i + 1 < word.length) attached = word.slice(i + 1); else separated = true; break; }
            if (word[i] === "u" || word[i] === "C") break;
          }
        }
        if (attached !== undefined) { splitAt = at; splitValue = attached; splitEnd = at + 1; break; }
        if (separated) { splitAt = at; splitValue = restWords[at + 1]; splitEnd = at + 2; break; }
        const long = wrapperLong("env", word);
        if (long?.option && long.eq === -1 && WRAPPER_LONG.env!.values.includes(long.option)) at++;
        else if (takesValue(word, WRAPPERS.env!)) at++;
      }
      if (splitAt !== -1 && splitValue !== undefined) {
        const inner = splitStringWords(splitValue);
        if (inner[0] === "") return [];
        restWords = [...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...restWords.slice(splitEnd)];
        currentDir = movedDir;
        continue;
      }
    }
    if (head === "env" || head === "sudo" || head === "nice" || head === "exec" || head === "command" || head === "builtin" || head === "time" || head === "nohup") {
      const wrapper = WRAPPERS[head]!;
      if (head === "sudo") {
        const preserve = restWords.slice(1).find((word) => word === "-E" || /^-[a-zA-Z]*E$/.test(word) || /^--preserve-env(?:=|$)/.test(word));
        const listed = preserve?.startsWith("--preserve-env=") ? preserve.slice("--preserve-env=".length).split(",") : undefined;
        for (const name of ARCHIVE_ENV_VARS) if (!preserve || listed && !listed.includes(name)) delete env[name];
        childVars = Object.fromEntries(Object.entries(childVars).filter(([name, entry]) => entry.exported && preserve && (!listed || listed.includes(name))));
        if ((!preserve || listed && !listed.includes("HOME")) && !restWords.slice(1).some((word) => /^HOME\+?=/.test(word))) childHome = { value: undefined, known: false, exported: true };
        if ((!preserve || listed && !listed.includes("CDPATH")) && !restWords.slice(1).some((word) => /^CDPATH\+?=/.test(word))) childCdpath = { value: undefined, known: true, exported: false };
        if ((!preserve || listed && !listed.includes("OLDPWD")) && !restWords.slice(1).some((word) => /^OLDPWD\+?=/.test(word))) childOldpwd = { value: undefined, known: true, exported: false };
        if (restWords.slice(1).some((word) => /^--set-home(?:=|$)/.test(word) || /^-[a-zA-Z]*H/.test(word)) && !restWords.slice(1).some((word) => /^HOME\+?=/.test(word))) childHome = { value: undefined, known: false, exported: true };
      }
      let at = 1, movedDir = currentDir;
      for (; at < restWords.length; at++) {
        const word = restWords[at]!;
        if (/^[A-Za-z_]\w*=/.test(word)) { if (head === "sudo") { applyArchiveEnvAssign(env, word, true, ctx); applyVarsAssign(childVars, word, ctx, true); applyVarAssign(childHome, word, "HOME", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childCdpath, word, "CDPATH", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childOldpwd, word, "OLDPWD", shellHome, true, shellOldpwd, shellPwd, ctx); applyVarAssign(childPwd, word, "PWD", shellHome, true, shellOldpwd, shellPwd, ctx); } continue; }
        if (!word.startsWith("-") || word === "-") break;
        if (word === "--") { at++; break; }
        const long = wrapperLong(head, word);
        if (long?.ambiguous) return [];
        if (long?.option && WRAPPER_LONG[head]!.stop.includes(long.option)) return [];
        if (head === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
        if (head === "env" && (/^--(?:u|un|uns|unse|unset)=$/.test(word) || (/^--(?:u|un|uns|unse|unset)$/.test(word) && restWords[at + 1] === ""))) return [];
        if (head === "env" && /^-[^-]*u$/.test(word) && restWords[at + 1] === "") return [];
        const moved = archiveWrapperChdir(head, word, restWords[at + 1], wrapper);
        if (moved) { movedDir = archiveChdir(currentDir, moved.value, shellHome, shellOldpwd, shellPwd, ctx); if (moved.consumed) at++; continue; }
        if (head === "sudo" && /^-[^-]/.test(word)) {
          for (let i = 1; i < word.length; i++) {
            const letter = word[i]!;
            if (letter === "h" || letter === "V" || letter === "l" || letter === "K" || letter === "e" || letter === "i") return [];
            if ("ugpCUrtD".includes(letter)) break;
          }
        }
        if (long?.option && long.option !== "argv0" && !(head === "sudo" && long.option === "prompt") && !(head === "time" && long.option === "format") && WRAPPER_LONG[head]!.values.includes(long.option) && (long.eq === -1 ? restWords[at + 1] : word.slice(long.eq + 1)) === "") return [];
        if (!long?.option && !(head === "sudo" && /p$/.test(word)) && !(head === "exec" && /a$/.test(word)) && !(head === "time" && /f$/.test(word)) && takesValue(word, wrapper) && restWords[at + 1] === "") return [];
        if ((head === "sudo" || head === "time") && /^-[^-]/.test(word)) {
          for (const letter of word.slice(1)) {
            if (letter === "V") return [];
            if (wrapper.letters.includes(letter)) break;
          }
        }
        if (long?.option && long.eq === -1 && WRAPPER_LONG[head]!.values.includes(long.option)) at++;
        else if (takesValue(word, wrapper)) at++;
      }
      if (!restWords[at]) return [];
      restWords = restWords.slice(at);
      currentDir = movedDir;
      continue;
    }
    if (head === "timeout" || head === "stdbuf" || head === "ionice" || head === "setsid" || head === "xargs") {
      const values = head === "timeout" ? /^(?:-k|-s|--kill-after|--signal)$/
        : head === "stdbuf" ? /^(?:-[ioe]|--(?:input|output|error))$/
        : head === "ionice" ? /^(?:-[cnpu]|--(?:class|classdata|pid|uid))$/
        : head === "xargs" ? /^(?:-[ILnPsdEa]|--(?:replace|max-lines|max-args|max-procs|max-chars|delimiter|eof|arg-file|process-slot-var))$/
        : /$^/;
      const longs = head === "stdbuf" ? ["input", "output", "error", "help", "version"] : head === "ionice" ? ["class", "classdata", "pid", "uid", "help", "version", "verbose", "tolerant"] : head === "xargs" ? ["replace", "max-lines", "max-args", "max-procs", "max-chars", "delimiter", "eof", "arg-file", "process-slot-var", "null", "verbose", "interactive", "exit", "no-run-if-empty", "open-tty", "show-limits", "help", "version"] : head === "setsid" ? ["wait", "ctty", "help", "version"] : ["foreground", "kill-after", "signal", "preserve-status", "verbose", "help", "version"];
      const longValues = head === "stdbuf" ? ["input", "output", "error"] : head === "ionice" ? ["class", "classdata", "pid", "uid"] : head === "xargs" ? ["replace", "max-lines", "max-args", "max-procs", "max-chars", "delimiter", "eof", "arg-file", "process-slot-var"] : head === "timeout" ? ["kill-after", "signal"] : [];
      let at = 1;
      for (; restWords[at]?.startsWith("-") && restWords[at] !== "-"; at++) {
        if (restWords[at] === "--") { at++; break; }
        const rawLong = restWords[at]!.startsWith("--") ? restWords[at]!.slice(2).split("=")[0]! : "";
        const resolved = rawLong ? archiveLong(rawLong, longs) : undefined;
        if (resolved === "help" || resolved === "version" || (rawLong.length >= 3 && resolved === undefined && ("help".startsWith(rawLong) || "version".startsWith(rawLong)))) return [];
        if ((head === "ionice" || head === "setsid") && /^-[a-zA-Z]*[hV]/.test(restWords[at]!)) return [];
        if (resolved !== undefined && longValues.includes(resolved)) {
          const eq = restWords[at]!.indexOf("=");
          if ((eq === -1 ? restWords[at + 1] : restWords[at]!.slice(eq + 1)) === "") return [];
          if (eq === -1) at++;
          continue;
        }
        if (!restWords[at]!.includes("=") && values.test(restWords[at]!)) {
          if (restWords[at + 1] === "") return [];
          at++;
        }
      }
      if (head === "timeout" && /^[\d.]+[smhd]?$/.test(restWords[at] ?? "")) at++;
      if (!restWords[at]) return [];
      restWords = restWords.slice(at);
      continue;
    }
    if (/^-?(?:sh|bash|dash|ash|ksh|mksh|zsh|fish|csh|tcsh)$/.test(head)) { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveShellWrites(restWords, currentDir); }
    if (Object.hasOwn(ARCHIVE_DELEGATING, head)) { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveDelegatingWrites(restWords, currentDir); }
    if (head === "direnv" || head === "chamber" || head === "aws-vault") { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveOperandRunnerWrites(restWords, currentDir); }
    if (head === "sops") { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveSopsWrites(restWords, currentDir); }
    if (head === "mise") { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveMiseWrites(restWords, currentDir); }
    if (head === "screen" || head === "tmux" || head === "dtach" || head === "abduco") { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveSessionLauncherWrites(restWords, currentDir); }
    if (head === "parallel") { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveParallelWrites(restWords, currentDir); }
    if (["pnpm", "npm", "npx", "pnpx", "yarn", "bun", "bunx"].includes(head)) { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveJsRunnerWrites(restWords, currentDir); }
    if (head === "eval") { const rest = restWords[1] === "--" ? restWords.slice(2) : restWords.slice(1); archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return rest.length ? archiveCallWrites(rest.join(" "), currentDir, true) : []; }
    if (Object.hasOwn(ARCHIVE_RUNNERS, head)) { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveRunnerWrites(restWords, currentDir); }
    if (Object.hasOwn(ARCHIVE_LAUNCHERS, head)) { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveLauncherWrites(restWords, currentDir); }
    if (head === "su" || head === "sg" || head === "runuser" || Object.hasOwn(ARCHIVE_SESSION, head)) { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveSessionWrites(restWords, currentDir); }
    if (Object.hasOwn(ARCHIVE_TRACE, head)) { archiveEnvCurrent = cloneArchiveEnv(env); homeCurrent = cloneVar(childHome); cdpathCurrent = cloneVar(childCdpath); oldpwdCurrent = cloneVar(childOldpwd); pwdCurrent = cloneVar(childPwd); varsCurrent = cloneVars(shellVars); childVarsCurrent = cloneVars(childVars); return archiveTraceWrites(restWords, currentDir); }
    break;
  }
  const [rawVerb, ...args] = restWords;
  const verb = path.basename(rawVerb ?? "");
  if (!verb) return [];
  archiveEnvCurrent = exportedArchiveEnv(env);
  homeCurrent = cloneVar(shellHome);
  oldpwdCurrent = cloneVar(shellOldpwd);
  pwdCurrent = cloneVar(shellPwd);
  varsCurrent = cloneVars(shellVars);
  childVarsCurrent = cloneVars(shellVars);
  const expandedArgs = expandArgs(args, { ...ctx, dir: currentDir });
  if (verb === "find") return archiveFindWrites(expandedArgs, currentDir);
  if (/^(?:pythonw?|pypy|py)(?:\d+(?:\.\d+)*)?(?:\.exe)?$/.test(verb)) return archivePythonWrites(expandedArgs, verb, currentDir);
  const spec = Object.hasOwn(ARCHIVE, verb) ? ARCHIVE[verb]! : undefined;
  if (!spec) return [];
  return archiveTargetWrites(verb, expandedArgs, spec, currentDir, env);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  let noexec = false;
  const stack: boolean[] = [];
  let depth = 0;
  return segments(line, cwd).flatMap(({ words, raw, dir, dirKnown, writes, depth: segmentDepth, runDir, runDirKnown, noexec: segmentNoexec, archiveEnv: segmentEnv, home, homeKnown, homeExported, cdpath, cdpathKnown, cdpathExported, oldpwd, oldpwdKnown, oldpwdExported, pwd, pwdKnown, vars: segmentVars }) => {
    const segmentHome: VarState = { value: home ?? undefined, known: homeKnown ?? true, exported: homeExported ?? false };
    const segmentOldpwd: VarState = { value: oldpwd ?? undefined, known: oldpwdKnown ?? false, exported: oldpwdExported ?? false };
    const segmentPwd: VarState = { value: pwd ?? undefined, known: pwdKnown ?? true, exported: true };
    const segmentCdpath: VarState = { value: cdpath ?? undefined, known: cdpathKnown ?? true, exported: cdpathExported ?? false };
    const vars: VarsState = segmentVars ?? varsInitial();
    const ctx: VarCtx = { vars, home: segmentHome, cdpath: segmentCdpath, oldpwd: segmentOldpwd, pwd: segmentPwd, dir };
    while (depth < segmentDepth) { stack.push(noexec); depth++; }
    while (depth > segmentDepth) { noexec = stack.pop()!; depth--; }
    const here = dir;
    const [verb, ...rest] = words;
    const verbWord = path.basename(expandWord(verb ?? "", ctx));
    const edits = verbWord === "tee" || ((verbWord === "sed" || verbWord === "perl") && rest.some(inPlace));
    const placed = (target: string, at: string) => {
      const given = expandWord(target, { ...ctx, dir: at });
      const counted = /\$[A-Za-z_{(*?@#]|[`]/.test(given) ? archiveCounted(given) : given;
      if (counted === undefined) return undefined;
      const expanded = expandTilde(counted, segmentHome, segmentOldpwd, segmentPwd, at);
      return expanded === undefined || expanded === "" ? undefined : expanded;
    };
    const base = [...writes.filter(Boolean).flatMap((target) => {
        const expanded = placed(target, here);
        return expanded === undefined ? [] : [path.resolve(here, expanded)];
      }),
      ...(edits ? rest.filter((word) => word !== "" && !word.startsWith("-"))
        .flatMap((target) => {
          const expanded = placed(target, runDir);
          return expanded === undefined || !(runDirKnown || path.isAbsolute(expanded)) ? [] : [path.resolve(runDir, expanded)];
        }) : [])];
    const setState = archiveSetNoexec(raw, segmentNoexec);
    if (setState !== undefined) { noexec = setState; return base; }
    if (segmentNoexec) return [];
    archiveEnvCurrent = cloneArchiveEnv(segmentEnv ?? archiveEnvInitial());
    homeCurrent = cloneVar(segmentHome);
    cdpathCurrent = cloneVar(segmentCdpath);
    oldpwdCurrent = cloneVar(segmentOldpwd);
    pwdCurrent = cloneVar(segmentPwd);
    varsCurrent = cloneVars(vars);
    childVarsCurrent = cloneVars(vars);
    const counted = [...new Set(archiveWrites(raw, dirKnown ? here : undefined))].filter((target) => !base.includes(target));
    return [...base, ...counted];
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, runDir, runDirKnown, home, homeKnown, homeExported, cdpath, cdpathKnown, cdpathExported, oldpwd, oldpwdKnown, oldpwdExported, pwd, pwdKnown, vars: segmentVars }) => {
    const segmentHome: VarState = { value: home ?? undefined, known: homeKnown ?? true, exported: homeExported ?? false };
    const segmentOldpwd: VarState = { value: oldpwd ?? undefined, known: oldpwdKnown ?? false, exported: oldpwdExported ?? false };
    const segmentPwd: VarState = { value: pwd ?? undefined, known: pwdKnown ?? true, exported: true };
    const ctx: VarCtx = { vars: segmentVars ?? varsInitial(), home: segmentHome, cdpath: { value: cdpath ?? undefined, known: cdpathKnown ?? true, exported: cdpathExported ?? false }, oldpwd: segmentOldpwd, pwd: segmentPwd, dir };
    const verbWord = path.basename(expandWord(verb ?? "", ctx));
    let base = runDir, args = rest.map((word) => expandWord(word, ctx));
    if (verbWord === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1)) if (args[0] === "-C" && args[1]) { const expanded = expandTilde(args[1], segmentHome, segmentOldpwd, segmentPwd, base); if (expanded !== undefined && expanded !== "") base = path.resolve(base, expanded); }
      if (args[0] !== "rm") return [];
      args = args.slice(1);
    } else if (verbWord !== "rm" && verbWord !== "unlink") return [];
    return args.filter((word) => !word.startsWith("-")).flatMap((target) => {
      const counted = /\$[A-Za-z_{(*?@#]|[`]/.test(target) ? archiveCounted(target) : target;
      if (counted === undefined) return [];
      const expanded = expandTilde(counted, segmentHome, segmentOldpwd, segmentPwd, base);
      return expanded === undefined || expanded === "" || !(runDirKnown || path.isAbsolute(expanded)) ? [] : [path.resolve(base, expanded)];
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
  for (const { words, runDir: dir } of segments(line, cwd)) {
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
