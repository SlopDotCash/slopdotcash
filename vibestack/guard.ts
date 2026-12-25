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
      if (takesValue(word, wrapper)) at++;
    }
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
export interface Segment { words: string[]; raw: string[]; dir: string; dirKnown: boolean; writes: string[]; depth: number; noexec: boolean; home?: string | null; homeKnown?: boolean; homeExported?: boolean; cdpath?: string | null; cdpathKnown?: boolean; cdpathExported?: boolean; oldpwd?: string | null; oldpwdKnown?: boolean; oldpwdExported?: boolean; pwd?: string | null; pwdKnown?: boolean; vars?: Record<string, { value: string | null; known: boolean; exported: boolean }> }

const candidateVerbAt = (raw: string[]): number => {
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
  return at;
};
const plainVerbAt = (raw: string[], verbs: string[]): number => {
  const at = candidateVerbAt(raw);
  return verbs.includes(raw[at] ?? "") ? at : -1;
};

type VarState = { value: string | undefined; known: boolean; exported: boolean; placed?: boolean };
interface ShellEnv { home: VarState; cdpath: VarState; oldpwd: VarState; pwd: VarState; here: string; vars: Record<string, VarState>; closedVars?: boolean }
const cloneVars = (vars: Record<string, VarState>): Record<string, VarState> => Object.fromEntries(Object.entries(vars).map(([name, state]) => [name, { ...state }]));
const cloneEnv = (env: ShellEnv): ShellEnv => ({ home: { ...env.home }, cdpath: { ...env.cdpath }, oldpwd: { ...env.oldpwd }, pwd: { ...env.pwd }, here: env.here, vars: cloneVars(env.vars), closedVars: env.closedVars });
const unsetVar = (): VarState => ({ value: undefined, known: true, exported: false });
const exportedEnv = (env: ShellEnv): ShellEnv => ({
  home: env.home.exported ? { ...env.home } : unsetVar(),
  cdpath: env.cdpath.exported ? { ...env.cdpath } : unsetVar(),
  oldpwd: env.oldpwd.exported ? { ...env.oldpwd } : unsetVar(),
  pwd: { value: undefined, known: true, exported: true },
  here: "",
  vars: Object.fromEntries(Object.entries(env.vars).filter(([, state]) => state.exported).map(([name, state]) => [name, { ...state }])),
  closedVars: true,
});
const defaultShellEnv = (): ShellEnv => ({
  home: { value: process.env.HOME, known: !/[$`*?{}[\]]/.test(process.env.HOME ?? ""), exported: process.env.HOME !== undefined },
  cdpath: { value: process.env.CDPATH, known: !/[$`*?{}[\]]/.test(process.env.CDPATH ?? ""), exported: process.env.CDPATH !== undefined },
  oldpwd: { value: undefined, known: false, exported: true },
  pwd: { value: undefined, known: true, exported: true },
  here: "",
  vars: {},
});
const expandHome = (target: string, home: VarState): string | undefined => {
  if (!/^~(?=$|\/)/.test(target)) return target;
  if (!home.known) return undefined;
  return (home.value === undefined ? os.homedir() : home.value) + target.slice(1);
};
const expandTilde = (target: string, env: ShellEnv): { path: string; shell: boolean } | undefined => {
  if (/^~(?=$|\/)/.test(target)) {
    const expanded = expandHome(target, env.home);
    return expanded === undefined ? undefined : { path: expanded, shell: path.isAbsolute(expanded) };
  }
  if (target === "~-" || target.startsWith("~-/")) {
    if (!env.oldpwd.known) return undefined;
    if (env.oldpwd.value === undefined) return { path: "~-" + target.slice(2), shell: false };
    if (env.oldpwd.value === "") return env.oldpwd.placed === true ? { path: "." + target.slice(2), shell: true } : { path: target.slice(2) || "/", shell: true };
    return { path: env.oldpwd.value + target.slice(2), shell: env.oldpwd.placed === true || path.isAbsolute(env.oldpwd.value) };
  }
  if (target === "~+" || target.startsWith("~+/")) {
    if (!env.pwd.known) return undefined;
    if (env.pwd.value === undefined) return { path: (env.here === "" ? "." : env.here) + target.slice(2), shell: true };
    if (env.pwd.value === "") return { path: target.slice(2) || "/", shell: true };
    return { path: env.pwd.value + target.slice(2), shell: env.pwd.placed === true || path.isAbsolute(env.pwd.value) };
  }
  return { path: target, shell: false };
};
const varStateOf = (env: ShellEnv, name: string): VarState | undefined =>
  name === "HOME" ? env.home : name === "CDPATH" ? env.cdpath : name === "OLDPWD" ? env.oldpwd
    : name === "PWD" ? env.pwd.value === undefined && env.pwd.known ? { value: env.here === "" ? "." : env.here, known: true, exported: true } : env.pwd
    : env.vars[name] ?? (env.closedVars ? { value: undefined, known: true, exported: false } : undefined);
const expandVars = (word: string, env: ShellEnv): string | undefined => {
  let out = "";
  for (let i = 0; i < word.length; i++) {
    const c = word[i]!;
    if (c !== "$") { out += c; continue; }
    const next = word[i + 1] ?? "";
    if (next === "{") {
      let depth = 0, end = -1;
      for (let j = i + 1; j < word.length; j++) {
        if (word[j] === "{") depth++;
        else if (word[j] === "}" && --depth === 0) { end = j; break; }
      }
      if (end === -1) return undefined;
      const body = word.slice(i + 2, end);
      const found = /^([A-Za-z_]\w*)(?:(:?[-+=?])(.*))?$/s.exec(body);
      if (!found) return undefined;
      const state = varStateOf(env, found[1]!);
      if (!state || !state.known) return undefined;
      const value = state.value;
      const op = found[2];
      if (op === undefined) out += value ?? "";
      else {
        const empty = value === undefined || (op.startsWith(":") && value === "");
        const useWord = op.endsWith("-") || op.endsWith("=") || op.endsWith("?") ? empty : !empty;
        if (useWord) {
          if (op.endsWith("?")) return undefined;
          const fallback = expandVars(found[3]!, env);
          if (fallback === undefined) return undefined;
          out += fallback;
        } else out += value ?? "";
      }
      i = end;
      continue;
    }
    const plain = /^[A-Za-z_]\w*/.exec(word.slice(i + 1));
    if (!plain) return undefined;
    const state = varStateOf(env, plain[0]);
    if (!state || !state.known) return undefined;
    out += state.value ?? "";
    i += plain[0].length;
  }
  return out;
};
const expandOrKeep = (word: string, env: ShellEnv): string => expandVars(word, env) ?? word;
const assignValue = (value: string, env: ShellEnv): string | undefined => {
  const expanded = expandVars(value, env);
  if (expanded === undefined) return undefined;
  return expanded.split(":").map((part) => {
    if (part === "~-" || part.startsWith("~-/") || part === "~+" || part.startsWith("~+/")) {
      const tilde = expandTilde(part, env);
      return tilde === undefined ? part : tilde.path;
    }
    return part;
  }).join(":");
};
const setVar = (state: VarState, value: string | undefined, home: VarState): void => {
  state.placed = false;
  if (value === undefined) { state.value = undefined; state.known = true; state.exported = false; return; }
  if (/[$`*?{}[\]]/.test(value) || /(?:^|:)~[^/:]/.test(value)) { state.value = undefined; state.known = false; return; }
  const base = home.known ? home.value === undefined ? os.homedir() : home.value : undefined;
  if (base === undefined && /(?:^|:)~(?=$|\/|:)/.test(value)) { state.value = undefined; state.known = false; return; }
  state.value = base === undefined ? value : value.replace(/(^|:)~(?=$|\/|:)/g, `$1${base}`);
  state.known = true;
};
const applyVarAssign = (state: VarState, word: string, name: string, home: VarState, env?: ShellEnv): boolean => {
  const found = new RegExp(`^${name}(\\+?)=(.*)$`, "s").exec(word);
  if (!found) return false;
  const rawValue = env ? assignValue(found[2]!, env) : found[2]!;
  if (rawValue === undefined) { state.value = undefined; state.known = false; state.placed = false; return true; }
  if (found[1] === "+") {
    if (!state.known) return true;
    const tailState: VarState = { value: undefined, known: true, exported: false };
    setVar(tailState, rawValue, home);
    if (!tailState.known) { state.value = undefined; state.known = false; return true; }
    state.value = (state.value ?? "") + (tailState.value ?? "");
    state.known = true;
    return true;
  }
  setVar(state, rawValue, home);
  return true;
};
const assignVar = (raw: string[], state: VarState, name: string, home: VarState, env?: ShellEnv): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (at === raw.length) { for (const word of assigns) applyVarAssign(state, word, name, name === "HOME" ? state : home, env); return; }
  if (assigns.length) return;
  const verbAt = plainVerbAt(raw, ["export", "declare", "typeset", "readonly", "unset", "printf", "local"]);
  if (verbAt === -1) return;
  const verb = raw[verbAt]!;
  const args = raw.slice(verbAt + 1);
  if (verb === "unset") {
    if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
    if (args.filter((word) => word !== "--" && !/^-[a-zA-Z]+$/.test(word)).includes(name)) setVar(state, undefined, home);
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
    let value = "", next = 1, readable = true;
    for (let i = 0; i < rest[0]!.length; i++) {
      if (rest[0]![i] !== "%") { value += rest[0]![i]; continue; }
      const kind = rest[0]![++i];
      if (kind === "%") value += "%";
      else if (kind === "s") { const piece = rest[next++] ?? ""; const expanded = env ? expandVars(piece, env) : piece; if (expanded === undefined) readable = false; else value += expanded; }
      else readable = false;
    }
    if (readable) setVar(state, value, home);
    else { state.value = undefined; state.known = false; }
    return;
  }
  const unexport = verb === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  if (args.some((word) => /^[+-][a-zA-Z]*[rpaA]/.test(word)) && verb !== "readonly") return;
  for (const word of args) applyVarAssign(state, word, name, name === "HOME" ? state : home, env);
  const names = args.filter((word) => word !== "--" && !/^[+-][a-zA-Z]+$/.test(word) && !/^[A-Za-z_]\w*\+?=/.test(word));
  if (verb === "export" && (names.includes(name) || args.some((word) => new RegExp(`^${name}\\+?=`).test(word)))) state.exported = !unexport;
  if ((verb === "declare" || verb === "typeset" || verb === "local") && args.some((word) => /^-[a-zA-Z]*x/.test(word))) state.exported = true;
  if ((verb === "declare" || verb === "typeset" || verb === "local") && args.some((word) => /^\+[a-zA-Z]*x/.test(word))) state.exported = false;
};
const SPECIAL_VARS = ["HOME", "CDPATH", "OLDPWD", "PWD"];
const assignAllVars = (rawIn: string[], env: ShellEnv): void => {
  const at = candidateVerbAt(rawIn);
  const expandedVerb = rawIn[at] === undefined ? undefined : expandVars(rawIn[at]!, env);
  const raw = expandedVerb !== undefined && ["export", "declare", "typeset", "readonly", "unset", "printf", "local"].includes(expandedVerb)
    ? rawIn.map((word, i) => i === at ? expandedVerb : word) : rawIn;
  const names: string[] = [];
  const note = (name: string | undefined) => { if (name && !names.includes(name)) names.push(name); };
  let scan = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[scan] ?? "")) scan++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[scan] ?? "")) assigns.push(raw[scan++]!);
  if (assigns.length && scan === raw.length) {
    for (const word of assigns) note(/^([A-Za-z_]\w*)\+?=/.exec(word)?.[1]);
  } else if (!assigns.length) {
    const verbAt = plainVerbAt(raw, ["export", "declare", "typeset", "readonly", "unset", "printf", "local"]);
    if (verbAt !== -1) {
      const args = raw.slice(verbAt + 1);
      if (raw[verbAt] === "printf") {
        for (let i = 0; i < args.length; i++) {
          if (args[i] === "-v") { note(args[i + 1]); break; }
          if (/^-v./.test(args[i]!)) { note(args[i]!.slice(2)); break; }
          if (args[i] === "--" || !args[i]!.startsWith("-")) break;
        }
      } else {
        for (const word of args) {
          note(/^([A-Za-z_]\w*)\+?=/.exec(word)?.[1]);
          if (/^[A-Za-z_]\w*$/.test(word)) note(word);
        }
      }
    }
  }
  for (const name of SPECIAL_VARS) if (!names.includes(name)) names.push(name);
  for (const name of names) {
    if (name === "HOME") assignVar(raw, env.home, name, env.home, env);
    else if (name === "CDPATH") assignVar(raw, env.cdpath, name, env.home, env);
    else if (name === "OLDPWD") assignVar(raw, env.oldpwd, name, env.home, env);
    else if (name === "PWD") assignVar(raw, env.pwd, name, env.home, env);
    else {
      env.vars[name] ??= { value: undefined, known: false, exported: false };
      assignVar(raw, env.vars[name]!, name, env.home, env);
    }
  }
};
const prefixEnv = (words: string[], env: ShellEnv, child: ShellEnv, evolve = false): ShellEnv => {
  const next = cloneEnv(child);
  const scratch = cloneEnv(env);
  for (const word of words) {
    const name = /^([A-Za-z_]\w*)\+?=/.exec(word)?.[1];
    if (!name) continue;
    const source = evolve ? scratch : env;
    if (name === "HOME") { if (applyVarAssign(next.home, word, name, source.home, source)) next.home.exported = true; }
    else if (name === "CDPATH") { if (applyVarAssign(next.cdpath, word, name, source.home, source)) next.cdpath.exported = true; }
    else if (name === "OLDPWD") { if (applyVarAssign(next.oldpwd, word, name, source.home, source)) next.oldpwd.exported = true; }
    else if (name === "PWD") { if (applyVarAssign(next.pwd, word, name, source.home, source)) next.pwd.exported = true; }
    else {
      next.vars[name] ??= { value: undefined, known: false, exported: false };
      if (applyVarAssign(next.vars[name]!, word, name, source.home, source)) next.vars[name]!.exported = true;
    }
    if (evolve) {
      if (name === "HOME") applyVarAssign(scratch.home, word, name, scratch.home, scratch);
      else if (name === "CDPATH") applyVarAssign(scratch.cdpath, word, name, scratch.home, scratch);
      else if (name === "OLDPWD") applyVarAssign(scratch.oldpwd, word, name, scratch.home, scratch);
      else if (name === "PWD") applyVarAssign(scratch.pwd, word, name, scratch.home, scratch);
      else { scratch.vars[name] ??= { value: undefined, known: false, exported: false }; applyVarAssign(scratch.vars[name]!, word, name, scratch.home, scratch); }
    }
  }
  return next;
};
const cdpathCandidates = (operand: string, cdpath: VarState): string[] | null | undefined => {
  if (!operand || operand === "." || operand === ".." || operand.startsWith("/") || operand.startsWith("./") || operand.startsWith("../") || operand.startsWith("~") || /[$`*?{}[\]]/.test(operand)) return undefined;
  if (!cdpath.known) return null;
  if (!cdpath.value) return undefined;
  return [...new Set(cdpath.value.split(":").map((entry) => entry === "" || entry === "." ? operand : path.join(entry, operand)))];
};
interface WrapperEnvState { child: ShellEnv; preserveHome: boolean; preserveCdpath: boolean; preserveOldpwd: boolean; homeAssigned: boolean; cdpathAssigned: boolean; oldpwdAssigned: boolean; homeReset: boolean; preserveAllVars: boolean; preserveVars: Set<string>; assignedVars: Set<string> }
const wrapperLongEnv = (state: WrapperEnvState, head: string, long: string, value: string | undefined): void => {
  if (head === "env" && long === "ignore-environment") state.child = { home: unsetVar(), cdpath: unsetVar(), oldpwd: unsetVar(), pwd: unsetVar(), here: "", vars: {}, closedVars: true };
  if (head === "env" && long === "unset" && value === "HOME") state.child.home = unsetVar();
  if (head === "env" && long === "unset" && value === "CDPATH") state.child.cdpath = unsetVar();
  if (head === "env" && long === "unset" && value === "OLDPWD") state.child.oldpwd = unsetVar();
  if (head === "env" && long === "unset" && value === "PWD") state.child.pwd = unsetVar();
  if (head === "sudo" && long === "preserve-env" && (value === undefined || value.split(",").includes("HOME"))) state.preserveHome = true;
  if (head === "sudo" && long === "preserve-env" && (value === undefined || value.split(",").includes("CDPATH"))) state.preserveCdpath = true;
  if (head === "sudo" && long === "preserve-env" && (value === undefined || value.split(",").includes("OLDPWD"))) state.preserveOldpwd = true;
  if (head === "env" && long === "unset" && value && !SPECIAL_VARS.includes(value)) delete state.child.vars[value];
  if (head === "sudo" && long === "preserve-env") {
    if (value === undefined) state.preserveAllVars = true;
    else for (const name of value.split(",")) state.preserveVars.add(name);
  }
  if (head === "sudo" && long === "set-home") state.homeReset = true;
};
const wrapperLetterEnv = (state: WrapperEnvState, head: string, letter: string, value: string | undefined): void => {
  if (head === "env" && letter === "i") state.child = { home: unsetVar(), cdpath: unsetVar(), oldpwd: unsetVar(), pwd: unsetVar(), here: "", vars: {}, closedVars: true };
  if (head === "env" && letter === "u" && value === "HOME") state.child.home = unsetVar();
  if (head === "env" && letter === "u" && value === "CDPATH") state.child.cdpath = unsetVar();
  if (head === "env" && letter === "u" && value === "OLDPWD") state.child.oldpwd = unsetVar();
  if (head === "env" && letter === "u" && value === "PWD") state.child.pwd = unsetVar();
  if (head === "sudo" && letter === "E") { state.preserveHome = true; state.preserveCdpath = true; state.preserveOldpwd = true; }
  if (head === "env" && letter === "u" && value && !SPECIAL_VARS.includes(value)) delete state.child.vars[value];
  if (head === "sudo" && letter === "E") state.preserveAllVars = true;
  if (head === "sudo" && letter === "H") state.homeReset = true;
};
const wrapperFinishEnv = (state: WrapperEnvState, head: string): ShellEnv => {
  if (head === "sudo" && (state.homeReset || (!state.preserveHome && !state.homeAssigned))) state.child.home = { value: undefined, known: false, exported: true };
  if (head === "sudo" && !state.preserveCdpath && !state.cdpathAssigned) state.child.cdpath = unsetVar();
  if (head === "sudo" && !state.preserveOldpwd && !state.oldpwdAssigned) state.child.oldpwd = unsetVar();
  if (head === "sudo" && !state.preserveAllVars) {
    for (const name of Object.keys(state.child.vars)) {
      if (!state.preserveVars.has(name) && !state.assignedVars.has(name)) delete state.child.vars[name];
    }
  }
  return state.child;
};

interface DirEntry { dir: string; known: boolean }

const unreadableDir = (operand: string | undefined, target: string): boolean =>
  /[$`*?{}[\]]/.test(target) || target === "" || target === "-" || (/^~[^/]/.test(operand ?? "") && !/^~[-+](?:$|\/)/.test(operand ?? ""));

const moveDir = (state: { dir: string; known: boolean; pushed: DirEntry[]; oldpwd: VarState; pwd: VarState; home: VarState; prefixHome?: VarState; cdpath: VarState; prefixCdpath?: VarState; prefixOldpwd?: VarState }, verb: string, args: string[]): void => {
  const remember = (exported = state.oldpwd.exported) => { state.oldpwd.value = state.dir; state.oldpwd.known = state.known; state.oldpwd.exported = exported; state.oldpwd.placed = true; state.pwd.value = undefined; state.pwd.known = true; state.pwd.placed = false; };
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
  const dropBottom = () => { const n = Math.abs(indexed!); if (n < state.pushed.length) state.pushed.splice(n, 1); };
  if (verb === "popd") {
    if (noMove) {
      if (operand === undefined) state.pushed.pop();
      else if (operand === "+0") drop(1);
      else if (indexed !== undefined && indexed > 0) drop(indexed);
      else if (indexed !== undefined && operand!.startsWith("-")) { if (Math.abs(indexed) === state.pushed.length) drop(1); else dropBottom(); }
      else { state.known = false; state.pushed.length = 0; }
      return;
    }
    if (operand === undefined || operand === "+0") {
      const back = state.pushed.pop();
      if (back) { remember(); ({ dir: state.dir, known: state.known } = back); } else state.known = false;
    } else if (indexed !== undefined && indexed > 0) drop(indexed);
    else if (indexed !== undefined && operand!.startsWith("-")) dropBottom();
    else { state.known = false; state.pushed.length = 0; }
    return;
  }
  if (verb === "pushd" && indexed !== undefined) {
    const stack: DirEntry[] = [{ dir: state.dir, known: state.known }, ...state.pushed.slice().reverse()];
    const by = operand!.startsWith("+") ? indexed : stack.length - 1 - Math.abs(indexed);
    if (by < 0 || by >= stack.length) return;
    const rotated = [...stack.slice(by), ...stack.slice(0, by)];
    if (!noMove) {
      remember();
      state.dir = rotated[0]!.dir; state.known = rotated[0]!.known;
    }
    state.pushed.length = 0; state.pushed.push(...rotated.slice(1).reverse());
    return;
  }
  const dirTarget = (value: string): DirEntry | undefined => {
    if (value === "~-" || value.startsWith("~-/") || value === "~+" || value.startsWith("~+/")) {
      const expanded = expandTilde(value, { home: state.home, cdpath: state.cdpath, oldpwd: state.oldpwd, pwd: state.pwd, here: state.dir, vars: {} });
      if (expanded === undefined) return { dir: state.dir, known: false };
      if (expanded.path === "") return undefined;
      return { dir: path.resolve(state.dir, expanded.path), known: expanded.shell || state.known };
    }
    if (/^~(?=$|\/)/.test(value)) {
      const expanded = expandHome(value, state.home);
      if (expanded === undefined) return { dir: state.dir, known: false };
      if (expanded === "") return undefined;
      return path.isAbsolute(expanded) ? { dir: expanded, known: true } : { dir: state.known ? path.resolve(state.dir, expanded) : state.dir, known: state.known };
    }
    if (unreadableDir(value, value)) return { dir: state.dir, known: false };
    const candidates = cdpathCandidates(value, state.prefixCdpath ?? state.cdpath);
    if (candidates === null) return { dir: state.dir, known: false };
    if (candidates) {
      const resolved = [...new Set(candidates.map((candidate) => path.resolve(state.dir, candidate)))];
      if (resolved.length > 1) return { dir: state.dir, known: false };
      return path.isAbsolute(candidates[0]!) ? { dir: resolved[0]!, known: true } : { dir: state.known ? resolved[0]! : state.dir, known: state.known };
    }
    return path.isAbsolute(value) ? { dir: value, known: true } : { dir: state.known ? path.resolve(state.dir, value) : state.dir, known: state.known };
  };
  if (verb === "pushd" && noMove) {
    if (operand === undefined) return;
    if (operand === "-") {
      const back = state.prefixOldpwd ?? state.oldpwd;
      state.pushed.push(back.known && back.value ? { dir: path.resolve(state.dir, back.value), known: back.placed === true || path.isAbsolute(back.value) || state.known } : back.known ? { dir: path.resolve(state.dir, "-"), known: state.known } : { dir: state.dir, known: false });
      return;
    }
    state.pushed.push(dirTarget(operand) ?? { dir: state.dir, known: state.known });
    return;
  }
  if (verb === "pushd" && operand === undefined) {
    const top = state.pushed[state.pushed.length - 1];
    if (top) { remember(); state.pushed[state.pushed.length - 1] = { dir: state.dir, known: state.known }; state.dir = top.dir; state.known = top.known; }
    return;
  }
  if (operand === "-") {
    const back = state.prefixOldpwd ?? state.oldpwd;
    if (!back.known) { if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known }); remember(back.exported); state.known = false; return; }
    if (back.value === undefined) return;
    if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
    const target = back.value === "" ? state.dir : path.resolve(state.dir, back.value);
    const targetKnown = back.value === "" ? state.known : back.placed === true || path.isAbsolute(back.value) || state.known;
    remember(back.exported);
    state.dir = target; state.known = targetKnown;
    return;
  }
  if (operand === undefined) {
    const effective = state.prefixHome ?? state.home;
    if (!effective.known) { if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known }); remember(); state.known = false; return; }
    if (!effective.value) return;
    if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
    remember();
    if (path.isAbsolute(effective.value)) { state.dir = effective.value; state.known = true; }
    else if (state.known) state.dir = path.resolve(state.dir, effective.value);
    return;
  }
  const target = dirTarget(operand);
  if (target === undefined) return;
  if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
  remember();
  state.dir = target.dir;
  state.known = target.known;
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
  let pushed: DirEntry[] = [];
  interface Snap { dir: string; known: boolean; pushed: DirEntry[]; noexec: boolean; oldpwd: VarState; pwd: VarState; home: VarState; cdpath: VarState; vars: Record<string, VarState> }
  const subshells: Array<Snap & { listStart: Snap; cmdStart: Snap; pipeStart: Snap | undefined }> = [];
  let noexec = false;
  let { home, cdpath, oldpwd, pwd, vars } = defaultShellEnv();
  const snap = (): Snap => ({ dir, known, pushed: pushed.slice(), noexec, oldpwd: { ...oldpwd }, pwd: { ...pwd }, home: { ...home }, cdpath: { ...cdpath }, vars: cloneVars(vars) });
  const restore = (back: Snap) => { dir = back.dir; known = back.known; pushed = back.pushed.slice(); noexec = back.noexec; oldpwd = { ...back.oldpwd }; pwd = { ...back.pwd }; home = { ...back.home }; cdpath = { ...back.cdpath }; vars = cloneVars(back.vars); };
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
    if (words.length || raw.length || writes.length) out.push({ words, raw, dir, dirKnown: known, writes, depth: subshells.length, noexec, home: home.value ?? null, homeKnown: home.known, homeExported: home.exported, cdpath: cdpath.value ?? null, cdpathKnown: cdpath.known, cdpathExported: cdpath.exported, oldpwd: oldpwd.value ?? null, oldpwdKnown: oldpwd.known, oldpwdExported: oldpwd.exported, pwd: pwd.value ?? null, pwdKnown: pwd.known, vars: Object.fromEntries(Object.entries(vars).map(([name, state]) => [name, { value: state.value ?? null, known: state.known, exported: state.exported }])) });
    const setState = gatkSetNoexec(raw, noexec);
    if (setState !== undefined) noexec = setState;
    const shellEnv: ShellEnv = { home, cdpath, oldpwd, pwd, here: dir, vars };
    const candidate = candidateVerbAt(raw);
    const expandedVerb = raw[candidate] === undefined ? undefined : expandVars(raw[candidate]!, shellEnv);
    const dirVerb = expandedVerb !== undefined && ["cd", "pushd", "popd"].includes(expandedVerb) ? candidate : plainVerbAt(raw, ["cd", "pushd", "popd"]);
    if (!noexec && dirVerb !== -1 && (raw[dirVerb] === words[0] || expandedVerb === words[0] || dirVerb === candidate)) {
      const prefixed = prefixEnv(raw.slice(0, dirVerb), shellEnv, shellEnv, true);
      const state = { dir, known, pushed, oldpwd, pwd, home, prefixHome: prefixed.home, cdpath, prefixCdpath: prefixed.cdpath, prefixOldpwd: prefixed.oldpwd };
      const verb = expandedVerb !== undefined && ["cd", "pushd", "popd"].includes(expandedVerb) ? expandedVerb : words[0]!;
      const args = raw.slice(dirVerb + 1).map((word) => expandOrKeep(word, shellEnv));
      moveDir(state, verb, args);
      dir = state.dir; known = state.known;
    } else if (!noexec) {
      assignAllVars(raw, shellEnv);
      home = shellEnv.home; cdpath = shellEnv.cdpath; oldpwd = shellEnv.oldpwd; pwd = shellEnv.pwd; vars = shellEnv.vars;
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
    if (c === "<" && command[i + 1] !== "(") {
      if (/^\d+$/.test(word)) word = "";
      endWord();
      if (command[i + 1] === "<" && command[i + 2] === "<") { i += 2; input = true; continue; }
      if (command[i + 1] === ">") { i++; redirect = true; continue; }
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
      input = true;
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

const gatkTable = (flags: string, names: string[]) => Object.fromEntries(names.map((name) => [name, flags]));

const GATK: Record<string, string> = Object.create(null);
for (const group of [
  gatkTable("O output", [
    "ASEReadCounter", "AddFlowBaseQuality", "AddOriginalAlignmentTags", "AnnotateIntervals", "AnnotateVcfWithBamDepth", "AnnotateVcfWithExpectedAlleleFraction",
    "ApplyBQSR", "ApplyBQSRSpark", "ApplyVQSR", "BQSRPipelineSpark", "BaseRecalibrator", "BaseRecalibratorSpark",
    "BwaAndMarkDuplicatesPipelineSpark", "BwaMemIndexImageCreator", "BwaSpark", "CalcMetadataSpark", "CalculateAverageCombinedAnnotations", "CalculateGenotypePosteriors",
    "CalculateMixingFractions", "CallCopyRatioSegments", "CNNScoreVariants", "CheckPileup", "CheckReferenceCompatibility", "CollectAllelicCounts", "CollectAllelicCountsSpark",
    "CollectF1R2Counts", "CollectFragmentCounts", "CollectQualityYieldMetricsSpark", "CollectReadCounts", "CollectSTRSlippageCounts", "CombineGVCFs", "CombineSegmentBreakpoints",
    "CompareBaseQualities", "ComposeSTRTableFile", "CondenseDepthEvidence", "ConvertCountsToDepthFile", "ConvertHeaderlessHadoopBamShardToBam", "CountBases",
    "CountBasesInReference", "CountBasesSpark", "CountFalsePositives", "CountReads", "CountReadsSpark", "CountVariants",
    "CountVariantsSpark", "CreateHadoopBamSplittingIndex", "CreateReadCountPanelOfNormals", "CreateSomaticPanelOfNormals", "DetermineGermlineContigPloidy", "DownsampleByDuplicateSet",
    "DumpTabixIndex", "ExampleAssemblyRegionWalkerSpark", "ExampleCollectMultiMetricsSpark", "ExampleCollectSingleMetricsSpark", "ExampleFeatureWalker", "ExampleIntervalWalker",
    "ExampleIntervalWalkerSpark", "ExampleLocusWalker", "ExampleLocusWalkerSpark", "ExamplePartialReadWalker", "ExampleReadWalkerWithReference", "ExampleReadWalkerWithReferenceSpark",
    "ExampleReadWalkerWithVariants", "ExampleReadWalkerWithVariantsSpark", "ExampleStreamingPythonExecutor", "ExampleTwoPassVariantWalker", "ExampleVariantWalker", "ExampleVariantWalkerSpark",
    "ExtractOriginalAlignmentRecordsByNameSpark", "FastaAlternateReferenceMaker", "FastaReferenceMaker", "FilterFuncotations", "FilterIntervals", "FilterVariantTranches",
    "FindBadGenomicKmersSpark", "FixMisencodedBaseQualityReads", "FlagStat", "FlagStatSpark", "FlowFeatureMapper", "FuncotateSegments",
    "Funcotator", "FuncotatorDataSourceDownloader", "GatherBQSRReports", "GatherNormalArtifactData", "GatherTranches", "GatherVcfsCloud",
    "GeneExpressionEvaluation", "GenotypeGVCFs", "GermlineCNVCaller", "GetNormalArtifactData", "GetPileupSummaries", "GetSampleName",
    "GroupedSVCluster", "HtsgetReader", "IndexFeatureFile", "JointGermlineCNVSegmentation", "LearnReadOrientationModel", "LeftAlignAndTrimVariants",
    "LeftAlignIndels", "MTLowHeteroplasmyFilterTool", "MergeAnnotatedRegions", "MergeAnnotatedRegionsByAnnotation", "MergeMutect2CallsWithMC3", "MergeMutectStats",
    "MethylationTypeCaller", "ModelSegments", "NVScoreVariants", "NuMTFilterTool", "PathSeqBuildKmers", "PathSeqBuildReferenceTaxonomy",
    "Pileup", "PileupSpark", "PlotDenoisedCopyRatios", "PlotModeledSegments", "PostProcessReadsForRSEM", "PreprocessIntervals",
    "PrintBGZFBlockInformation", "PrintDistantMates", "PrintFileDiagnostics", "PrintReads", "PrintReadsHeader", "PrintReadsSpark",
    "PrintSVEvidence", "PrintVariantsSpark", "ReadAnonymizer", "ReblockGVCF", "RemoveNearbyIndels", "RevertBaseQualityScores",
    "RevertSamSpark", "SVAnnotate", "SVCluster", "SVConcordance", "SVStratify", "SelectVariants",
    "SortSamSpark", "SplitIntervals", "SplitReads", "TagGermlineEvents", "TransferReadTags", "UnmarkDuplicates",
    "UpdateVCFSequenceDictionary", "VariantAnnotator", "VariantEval", "VariantFiltration", "VariantsToTable",
  ]),
  gatkTable("O OUTPUT", [
    "AccumulateQualityYieldMetrics", "AddCommentsToBam", "AddOATag", "AddOrReplaceReadGroups", "BedToIntervalList", "BpmToNormalizationManifestCsv",
    "BuildBamIndex", "CalculateFingerprintMetrics", "CalculateReadGroupChecksum", "CheckDuplicateMarking", "CleanSam", "ClusterCrosscheckMetrics",
    "CollectIlluminaBasecallingMetrics", "CollectJumpingLibraryMetrics", "CollectOxoGMetrics", "CollectQualityYieldMetrics", "CollectQualityYieldMetricsFlow", "CollectQualityYieldMetricsSNVQ",
    "CollectUmiPrevalenceMetrics", "CombineGenotypingArrayVcfs", "CompareSAMs", "ConvertHaplotypeDatabaseToVcf", "CreateSequenceDictionary", "EstimateLibraryComplexity",
    "ExtractFingerprint", "ExtractSequences", "FastqToSam", "FilterSamReads", "FilterVcf", "FixMateInformation",
    "FixVcfHeader", "GatherBamFiles", "GatherVcfs", "GtcToVcf", "IdentifyContaminant", "IntervalListToBed",
    "LiftOverHaplotypeMap", "MakeSitesOnlyVcf", "MakeVcfSampleNameMap", "MergeBamAlignment", "MergePedIntoVcf", "MergeSamFiles",
    "MergeVcfs", "NonNFastaSize", "NormalizeFasta", "PositionBasedDownsampleSam", "RenameSampleInVcf", "ReorderSam",
    "ReplaceSamHeader", "RevertOriginalBaseQualitiesAndAddMateCigar", "RevertSam", "SamFormatConverter", "ScatterIntervalsByNs", "SetNmAndUqTags",
    "SetNmMdAndUqTags", "SortGff", "SortSam", "SortVcf", "SplitSamByLibrary", "SplitSamByNumberOfReads",
    "UpdateVcfSequenceDictionary", "ValidateSamFile", "VcfFormatConverter", "VcfToIntervalList",
  ]),
  gatkTable("M METRICS_FILE O OUTPUT", [
    "DownsampleSam", "IlluminaBasecallsToSam", "MarkDuplicates", "MarkDuplicatesWithMateCigar", "SimpleMarkDuplicatesWithMateCigar",
  ]),
  gatkTable("CHART CHART_OUTPUT O OUTPUT", [
    "CollectBaseDistributionByCycle", "CollectRnaSeqMetrics", "MeanQualityByCycle", "QualityScoreDistribution",
  ]),
  gatkTable("C O chart output", [
    "CollectBaseDistributionByCycleSpark", "MeanQualityByCycleSpark", "QualityScoreDistributionSpark",
  ]),
  gatkTable("MATRIX_OUTPUT MO O OUTPUT", [
    "CollectIndependentReplicateMetrics", "CrosscheckFingerprints", "CrosscheckReadGroupFingerprints",
  ]),
  gatkTable("F F2 FASTQ FU ODIR OUTPUT_DIR SECOND_END_FASTQ UNPAIRED_FASTQ", [
    "SamToFastq", "SamToFastqWithTags",
  ]),
  gatkTable("M METRICS_FILE", [
    "CollectDuplicateMetrics", "IlluminaBasecallsToFastq",
  ]),
  gatkTable("O OUTPUT PER_BASE_COVERAGE PER_TARGET_COVERAGE THEORETICAL_SENSITIVITY_OUTPUT", [
    "CollectHsMetrics", "CollectTargetedPcrMetrics",
  ]),
  gatkTable("O OUTPUT REJECT", [
    "LiftOverIntervalList", "LiftoverVcf",
  ]),
  gatkTable("O OUTPUT THEORETICAL_SENSITIVITY_OUTPUT", [
    "CollectRawWgsMetrics", "CollectWgsMetrics",
  ]),
  gatkTable("O breakpoint-evidence-dir breakpoint-intervals fastq-dir high-coverage-intervals kmer-intervals output read-metadata target-link-file unfiltered-breakpoint-evidence-dir", [
    "ExtractSVEvidenceSpark", "FindBreakpointEvidenceSpark",
  ]),
  gatkTable("ANALYSIS_DIR", [
    "BamToBfq",
  ]),
  gatkTable("CHART CHART_OUTPUT O OUTPUT S SUMMARY_OUTPUT", [
    "CollectGcBiasMetrics",
  ]),
  gatkTable("CHART CHART_OUTPUT O OUTPUT THEORETICAL_SENSITIVITY_OUTPUT", [
    "CollectWgsMetricsWithNonZeroCoverage",
  ]),
  gatkTable("COUNT_OUTPUT O OUTPUT", [
    "IntervalListTools",
  ]),
  gatkTable("D DETAIL_OUTPUT S SUMMARY_OUTPUT", [
    "CheckFingerprint",
  ]),
  gatkTable("DS PE RD SD SR depth-evidence-file depth-summary-file pe-file sd-file sr-file", [
    "CollectSVEvidence",
  ]),
  gatkTable("H HISTOGRAM_FILE O OUTPUT", [
    "CollectAlignmentSummaryMetrics",
  ]),
  gatkTable("H Histogram_FILE O OUTPUT", [
    "CollectInsertSizeMetrics",
  ]),
  gatkTable("H O histogram-plot-file output", [
    "CollectInsertSizeMetricsSpark",
  ]),
  gatkTable("INDEL_OUTPUT SNP_OUTPUT", [
    "SplitVcfs",
  ]),
  gatkTable("M METRICS O OUTPUT", [
    "MarkIlluminaAdapters",
  ]),
  gatkTable("M METRICS_FILE O OUTPUT UMI_METRICS UMI_METRICS_FILE", [
    "UmiAwareMarkDuplicatesWithMateCigar",
  ]),
  gatkTable("M METRICS_FILE OUTPUT_DIR", [
    "ExtractIlluminaBarcodes",
  ]),
  gatkTable("M O metrics-file output", [
    "MarkDuplicatesSpark",
  ]),
  gatkTable("NMF NUM_MARKERS_FILE O OUTPUT SAMPLES_FILE SF", [
    "VcfToAdpc",
  ]),
  gatkTable("O", [
    "GatherPileupSummaries",
  ]),
  gatkTable("O O2 output output2", [
    "CompareDuplicatesSpark",
  ]),
  gatkTable("O OA output output-accuracy output-accuracy-ac output-accuracy-af output-gp-calibration", [
    "EvaluateGenotypingPerformance",
  ]),
  gatkTable("O OUTPUT OUTPUT_TABLE", [
    "CompareMetrics",
  ]),
  gatkTable("O OUTPUT REPORT_FILE RF", [
    "CreateExtendedIlluminaManifest",
  ]),
  gatkTable("O OUTPUT VCF_DIR", [
    "FindMendelianViolations",
  ]),
  gatkTable("O OUTPUT_DIRECTORY", [
    "BaitDesigner",
  ]),
  gatkTable("O P output pythonOutputFile", [
    "ExamplePostTraversalPythonExecutor",
  ]),
  gatkTable("O SM SO SW filter-metrics output score-metrics score-warnings scores-output", [
    "PathSeqPipelineSpark",
  ]),
  gatkTable("O SM SO SW output score-metrics score-warnings scores-output", [
    "PathSeqScoreSpark",
  ]),
  gatkTable("O alm-path assembly-region-out bam-output bamout debug-assembly-region-state debug-genotyper-output graph graph-output haplotype-debug-histogram-output offRampFile output pair-hmm-results-file pdhmm-results-file", [
    "RampedHaplotypeCaller",
  ]),
  gatkTable("O alm-path assembly-region-out bam-output bamout debug-assembly-region-state debug-genotyper-output graph graph-output haplotype-debug-histogram-output output pair-hmm-results-file pdhmm-results-file", [
    "HaplotypeCaller",
  ]),
  gatkTable("O alm-path assembly-region-out bam-output bamout f1r2-tar-gz graph graph-output haplotype-debug-histogram-output normal-pileup-summaries output pair-hmm-results-file pdhmm-results-file tumor-pileup-summaries", [
    "Mutect2",
  ]),
  gatkTable("O alm-path bam-output bamout debug-assembly-region-state debug-genotyper-output graph graph-output haplotype-debug-histogram-output output output-bam pair-hmm-results-file pdhmm-results-file", [
    "ReadsPipelineSpark",
  ]),
  gatkTable("O alm-path bam-output bamout debug-assembly-region-state debug-genotyper-output graph graph-output haplotype-debug-histogram-output output pair-hmm-results-file pdhmm-results-file", [
    "HaplotypeCallerSpark",
  ]),
  gatkTable("O annotated-vcf output summary", [
    "ValidateBasicSomaticShortMutations",
  ]),
  gatkTable("O assembly-region-out output", [
    "ExampleAssemblyRegionWalker",
  ]),
  gatkTable("O baf-evidence-output", [
    "SiteDepthtoBAF",
  ]),
  gatkTable("O bam-output bamout output", [
    "FilterAlignmentArtifacts",
  ]),
  gatkTable("O base-comparison-output output", [
    "CompareReferences",
  ]),
  gatkTable("O breakpoint-evidence-dir breakpoint-intervals contig-sam-file fastq-dir high-coverage-intervals kmer-intervals output read-metadata target-link-file unfiltered-breakpoint-evidence-dir", [
    "StructuralVariationDiscoveryPipelineSpark",
  ]),
  gatkTable("O debug-collect-stats-into output", [
    "AddFlowSNVQuality",
  ]),
  gatkTable("O debug-sites-output output", [
    "CalibrateDragstrModel",
  ]),
  gatkTable("O filtering-stats output", [
    "FilterMutectCalls",
  ]),
  gatkTable("O os output output-statistics", [
    "ClipReads",
  ]),
  gatkTable("O output output-database-name output-db", [
    "GnarlyGenotyper",
  ]),
  gatkTable("O output output-model rscript-file tranches-file", [
    "VariantRecalibrator",
  ]),
  gatkTable("O output output-tsv", [
    "CRAMIssue8768Detector",
  ]),
  gatkTable("O output pair-hmm-results-file", [
    "FlowPairHMMAlignReadsToHaplotypes",
  ]),
  gatkTable("O output segments tumor-segmentation", [
    "CalculateContamination",
  ]),
  gatkTable("O output shift-back-output", [
    "ShiftFasta",
  ]),
  gatkTable("O output summary", [
    "CallableLoci",
  ]),
  gatkTable("O output-file-list", [
    "PrintReadCounts",
  ]),
  gatkTable("O outputVCFName", [
    "StructuralVariantDiscoverer",
  ]),
  gatkTable("OUTPUT", [
    "SplitNCigarReads",
  ]),
  gatkTable("OUTPUT_DIRECTORY", [
    "CollectIlluminaLaneMetrics",
  ]),
  gatkTable("OXOG_OUT", [
    "ConvertSequencingArtifactToOxoG",
  ]),
  gatkTable("S filtered-true-negatives-and-false-negatives ftnfn summary tpfn tpfp true-positives-and-false-negatives true-positives-and-false-positives", [
    "Concordance",
  ]),
  gatkTable("S summary", [
    "EvaluateInfoFieldConcordance",
  ]),
  gatkTable("alm-path bam-output bamout debug-assembly-region-state debug-genotyper-output graph graph-output haplotype-debug-histogram-output matrix-file-csv pair-hmm-results-file pdhmm-results-file", [
    "HaplotypeBasedVariantRecaller",
  ]),
  gatkTable("cch confidence-concordance-histogram ebh eval-block-histogram tbh truth-block-histogram", [
    "ReferenceBlockConcordance",
  ]),
  gatkTable("denoised-copy-ratios standardized-copy-ratios", [
    "DenoiseReadCounts",
  ]),
  gatkTable("filter-metrics paired-output unpaired-output", [
    "PathSeqFilterSpark",
  ]),
  gatkTable("genomicsdb-update-workspace-path genomicsdb-workspace-path output-interval-list-to-file", [
    "GenomicsDBImport",
  ]),
  gatkTable("gfa-file", [
    "LocalAssembler",
  ]),
  gatkTable("output", [
    "GtfToBed",
  ]),
  gatkTable("output-csv pair-hmm-results-file", [
    "GroundTruthReadsBuilder",
  ]),
  gatkTable("output-csv pair-hmm-results-file report-file", [
    "GroundTruthScorer",
  ]),
  gatkTable("output-denoised-copy-ratios output-genotyped-intervals output-genotyped-segments", [
    "PostprocessGermlineCNVCalls",
  ]),
  gatkTable("output-hdfs-directory", [
    "ParallelCopyGCSDirectoryIntoHDFSSpark",
  ]),
  gatkTable("output-warnings", [
    "VCFComparator",
  ]),
  gatkTable("paired-output unpaired-output", [
    "PathSeqBwaSpark",
  ]),
  gatkTable("plots plots-report-file", [
    "AnalyzeCovariates",
  ]),
]) for (const [name, flags] of Object.entries(group)) GATK[name] = [...new Set([...(GATK[name]?.split(" ") ?? []), ...flags.split(" ")])].join(" ");

const gatkTarget = (target: string | undefined): string | undefined => {
  if (!target || /[$`*?{}[\]]/.test(target) || (/^~[^/]/.test(target) && !/^~[-+](?:$|\/)/.test(target)) || target === "-" || target === "null") return undefined;
  if (/^\/(?:dev\/(?:null|stdout|stderr|tty|fd\/\d+)|proc\/self\/fd\/\d+)$/.test(target)) return undefined;
  if (/^file:/i.test(target)) {
    const rest = target.slice(5);
    const authority = /^\/\/([^/]*)(\/.*)?$/.exec(rest);
    const local = authority ? (/^(?:|localhost)$/i.test(authority[1]!) ? authority[2] : undefined) : rest;
    if (!local) return undefined;
    let decoded: string;
    try { decoded = decodeURIComponent(local); } catch { decoded = local; }
    return /^\/(?:dev\/(?:null|stdout|stderr|tty|fd\/\d+)|proc\/self\/fd\/\d+)$/.test(decoded) ? undefined : decoded;
  }
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(target) ? undefined : target;
};

const gatkDir = (value: string | undefined, env: ShellEnv = defaultShellEnv()): string | undefined | null => {
  if (value === undefined || value === "") return null;
  const expanded = expandVars(value, env);
  if (expanded === undefined || expanded === "") return expanded === "" ? null : undefined;
  return /[$`*?{}[\]]/.test(expanded) || (/^~[^/]/.test(expanded) && !/^~[-+](?:$|\/)/.test(expanded)) ? undefined : expanded;
};

const gatkPlaced = (targets: string[], dir: string | undefined | null, env: ShellEnv = defaultShellEnv()): string[] => {
  if (dir === null) return [];
  return targets.flatMap((target) => {
    const expanded = expandTilde(target, env);
    if (expanded === undefined || expanded.path === "") return [];
    if (expanded.shell || expanded.path.startsWith("/")) return [expanded.path];
    if (dir === undefined) return [];
    const expandedDir = expandVars(dir, env);
    if (expandedDir === undefined) return [];
    const base = expandTilde(expandedDir, env);
    if (base === undefined) return [];
    return [base.path === "" ? expanded.path : path.join(base.path, expanded.path)];
  });
};

const gatkChdir = (dir: string | undefined | null, value: string | undefined, env: ShellEnv = defaultShellEnv()): string | undefined | null => {
  const next = gatkDir(value, env);
  if (next === null || dir === null) return null;
  if (next === undefined) return undefined;
  if (next.startsWith("/") || next === "~" || next.startsWith("~/")) return next;
  if (dir === undefined) return undefined;
  return dir === "" ? next : path.join(dir, next);
};

const gatkLong = (name: string, longs: string[]): string | undefined => {
  if (!name) return undefined;
  const hits = longs.filter((long) => long.startsWith(name));
  return hits.length === 1 ? hits[0] : undefined;
};

function gatkCallWords(value: string): Array<{ text: string; operator: boolean }> {
  const words: Array<{ text: string; operator: boolean }> = [];
  let current = "", quote = "", started = false;
  const flush = () => { if (started) words.push({ text: current, operator: false }); current = ""; started = false; };
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) { if (c === quote) quote = ""; else current += c; }
    else if (c === "#" && !started) { while (i + 1 < value.length && value[i + 1] !== "\n") i++; }
    else if (c === "'" || c === '"') { quote = c; started = true; }
    else if (c === "\\" && i + 1 < value.length) { current += value[++i]; started = true; }
    else if (c === "\n" || c === "(" || c === ")") { flush(); words.push({ text: c, operator: true }); }
    else if (/\s/.test(c)) flush();
    else if (";|&<>".includes(c)) {
      flush();
      const pair = value.slice(i, i + 2);
      if (value.slice(i, i + 3) === "&>>" || value.slice(i, i + 3) === "<<<") { words.push({ text: value.slice(i, i + 3), operator: true }); i += 2; }
      else if (pair === "&&" || pair === "||" || pair === "|&" || pair === ">>" || pair === ">&" || pair === "<&" || pair === "&>" || pair === "<>") { words.push({ text: pair, operator: true }); i++; }
      else words.push({ text: c, operator: true });
    } else { current += c; started = true; }
  }
  flush();
  return words;
}

function gatkSetNoexec(words: string[], current: boolean): boolean | undefined {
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

function gatkCallWrites(call: string, envIn: ShellEnv = defaultShellEnv()): string[] {
  call = expandShellFunctions(call);
  let home: VarState = { ...envIn.home }, cdpath: VarState = { ...envIn.cdpath }, oldpwd: VarState = { ...envIn.oldpwd }, pwd: VarState = { value: undefined, known: true, exported: true }, vars: Record<string, VarState> = cloneVars(envIn.vars);
  const targets: string[] = [];
  let segment: Array<{ text: string; operator: boolean }> = [];
  let dir: string | undefined = "", noexec = false;
  let pushed: Array<string | undefined> = [];
  const subshells: Array<{ dir: string | undefined; pushed: Array<string | undefined>; oldpwd: VarState; pwd: VarState; home: VarState; cdpath: VarState; vars: Record<string, VarState> }> = [], noexecStack: boolean[] = [];
  interface CallSnap { dir: string | undefined; pushed: Array<string | undefined>; noexec: boolean; oldpwd: VarState; pwd: VarState; home: VarState; cdpath: VarState; vars: Record<string, VarState> }
  const snap = (): CallSnap => ({ dir, pushed: pushed.slice(), noexec, oldpwd: { ...oldpwd }, pwd: { ...pwd }, home: { ...home }, cdpath: { ...cdpath }, vars: cloneVars(vars) });
  const restore = (back: CallSnap) => { dir = back.dir; pushed = back.pushed.slice(); noexec = back.noexec; oldpwd = { ...back.oldpwd }; pwd = { ...back.pwd }; home = { ...back.home }; cdpath = { ...back.cdpath }; vars = cloneVars(back.vars); };
  let listStart = snap(), cmdStart = snap(), pipeStart: CallSnap | undefined;
  const snapStack: Array<{ listStart: CallSnap; cmdStart: CallSnap; pipeStart: CallSnap | undefined }> = [];
  const callEnv = (): ShellEnv => ({ home, cdpath, oldpwd, pwd: pwd.value === undefined && dir === undefined ? { value: undefined, known: false, exported: true } : pwd, here: dir ?? "", vars, closedVars: envIn.closedVars });
  const remember = (exported = oldpwd.exported) => { oldpwd.value = dir; oldpwd.known = dir !== undefined; oldpwd.exported = exported; oldpwd.placed = true; pwd.value = undefined; pwd.known = true; pwd.placed = false; };
  const placed = (target: string): string | undefined => {
    const expanded = expandTilde(target, callEnv());
    if (expanded === undefined || expanded.path === "") return undefined;
    if (expanded.shell || expanded.path.startsWith("/")) return expanded.path;
    return dir === undefined ? undefined : dir === "" ? expanded.path : path.join(dir, expanded.path);
  };
  const flush = () => {
    const words: string[] = [], redirects: string[] = [];
    for (let i = 0; i < segment.length; i++) {
      const word = segment[i]!;
      if (!word.operator && /^\d+$/.test(word.text) && segment[i + 1]?.operator && ["<", "<&", "<<<", "<>", ">", ">>", ">&"].includes(segment[i + 1]!.text)) continue;
      if (word.operator && (word.text === ">" || word.text === ">>" || word.text === "&>" || word.text === "&>>" || word.text === ">&" || word.text === "<>")) {
        const rawText = segment[++i]?.text;
        const raw = rawText === undefined ? undefined : expandVars(rawText, callEnv());
        const target = word.text === ">&" && raw !== undefined && /^(?:\d+-?|-)$/.test(raw) ? undefined : raw !== undefined && /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/[$`*?{}[\]]/.test(raw) ? raw : gatkTarget(raw);
        const counted = target === undefined ? undefined : placed(target);
        if (counted !== undefined) redirects.push(counted);
        continue;
      }
      if (word.operator && (word.text === "<" || word.text === "<&" || word.text === "<<<")) { i++; continue; }
      words.push(word.text);
    }
    const setState = gatkSetNoexec(words, noexec);
    if (setState !== undefined) { noexec = setState; targets.push(...redirects); segment = []; return; }
    if (noexec) { segment = []; return; }
    targets.push(...redirects);
    const candidate = candidateVerbAt(words);
    const expandedVerb = words[candidate] === undefined ? undefined : expandVars(words[candidate]!, callEnv());
    const dirAt = expandedVerb !== undefined && ["cd", "pushd", "popd"].includes(expandedVerb) ? candidate : plainVerbAt(words, ["cd", "pushd", "popd"]);
    if (dirAt !== -1) {
      const verb = expandedVerb !== undefined && ["cd", "pushd", "popd"].includes(expandedVerb) ? expandedVerb : words[dirAt]!, args = words.slice(dirAt + 1).map((word) => expandOrKeep(word, callEnv()));
      let operand: string | undefined, noMove = false, dashed = false;
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        if (word === "--") { operand = args[i + 1]; dashed = true; break; }
        if (verb !== "cd" && /^-[LPe@n]+$/.test(word)) { if (word.includes("n")) noMove = true; continue; }
        if (verb === "cd" && /^-[LPe@]+$/.test(word)) continue;
        operand = word;
        break;
      }
      const indexed = operand !== undefined && /^[+-]\d+$/.test(operand) ? Number(operand) : undefined;
      const drop = (n: number) => { const at = pushed.length - n; if (at >= 0 && at < pushed.length) pushed.splice(at, 1); };
      const dropBottom = () => { const n = Math.abs(indexed!); if (n < pushed.length) pushed.splice(n, 1); };
      const prefixed = prefixEnv(words.slice(0, dirAt), callEnv(), callEnv(), true);
      const join = (target: string): string | undefined => placed(target);
      const resolveOperand = (value: string): string | undefined | "stay" => {
        if (/^~(?=$|\/)/.test(value) || value === "~-" || value.startsWith("~-/") || value === "~+" || value.startsWith("~+/")) {
          const expanded = expandTilde(value, callEnv());
          if (expanded === undefined) return undefined;
          return expanded.path === "" ? "stay" : expanded.path === "." ? "" : join(value);
        }
        if (unreadableDir(value, value)) return undefined;
        const candidates = cdpathCandidates(value, prefixed.cdpath);
        if (candidates === null) return undefined;
        if (candidates) {
          const resolved = [...new Set(candidates.map((candidate) => candidate.startsWith("/") ? candidate : dir === undefined ? undefined : dir === "" ? candidate : path.join(dir, candidate)))];
          return resolved.length === 1 ? resolved[0] : undefined;
        }
        return join(value);
      };
      if (dashed || (operand !== "--help" && operand !== "--version")) {
        if (verb === "popd") {
          if (noMove) {
            if (operand === undefined) pushed.pop();
            else if (operand === "+0") drop(1);
            else if (indexed !== undefined && indexed > 0) drop(indexed);
            else if (indexed !== undefined && operand!.startsWith("-")) { if (Math.abs(indexed) === pushed.length) drop(1); else dropBottom(); }
            else { dir = undefined; pushed.length = 0; }
          } else if (operand === undefined || operand === "+0") { const had = pushed.length > 0; const back = pushed.pop(); if (had) remember(); dir = back; }
          else if (indexed !== undefined && indexed > 0) drop(indexed);
          else if (indexed !== undefined && operand!.startsWith("-")) dropBottom();
          else { dir = undefined; pushed.length = 0; }
        } else if (verb === "pushd" && indexed !== undefined) {
          const stack: Array<string | undefined> = [dir, ...pushed.slice().reverse()];
          const by = operand!.startsWith("+") ? indexed : stack.length - 1 - Math.abs(indexed);
          if (by >= 0 && by < stack.length) {
            const rotated = [...stack.slice(by), ...stack.slice(0, by)];
            if (!noMove) {
              remember();
              dir = rotated[0];
            }
            pushed.length = 0; pushed.push(...rotated.slice(1).reverse());
          }
        } else if (verb === "pushd" && noMove) {
          if (operand === "-") pushed.push(prefixed.oldpwd.known && (prefixed.oldpwd.value || prefixed.oldpwd.placed === true) ? prefixed.oldpwd.placed === true || (prefixed.oldpwd.value ?? "").startsWith("/") ? prefixed.oldpwd.value : dir === undefined ? undefined : dir === "" ? prefixed.oldpwd.value : path.join(dir, prefixed.oldpwd.value ?? "") : prefixed.oldpwd.known ? dir === undefined ? undefined : dir === "" ? "-" : path.join(dir, "-") : undefined);
          else if (operand !== undefined) { const resolved = resolveOperand(operand); pushed.push(resolved === "stay" ? dir : resolved); }
        } else if (verb === "pushd" && operand === undefined) {
          if (pushed.length) { const top = pushed[pushed.length - 1]; remember(); pushed[pushed.length - 1] = dir; dir = top; }
        } else if (operand === "-") {
          const back = prefixed.oldpwd;
          if (!back.known) { if (verb === "pushd") pushed.push(dir); remember(back.exported); dir = undefined; }
          else if (back.value !== undefined) { if (verb === "pushd") pushed.push(dir); const target = back.value === "" && back.placed !== true ? dir : back.placed === true || back.value.startsWith("/") ? back.value : dir === undefined ? undefined : dir === "" ? back.value : path.join(dir, back.value); remember(back.exported); dir = target; }
        } else if (operand === undefined) {
          if (!prefixed.home.known) { if (verb === "pushd") pushed.push(dir); remember(); dir = undefined; }
          else if (prefixed.home.value) { if (verb === "pushd") pushed.push(dir); remember(); dir = prefixed.home.value.startsWith("/") ? prefixed.home.value : dir === undefined ? undefined : dir === "" ? prefixed.home.value : path.join(dir, prefixed.home.value); }
        } else {
          const resolved = resolveOperand(operand);
          if (resolved !== "stay") {
            if (verb === "pushd") pushed.push(dir);
            remember();
            dir = resolved;
          }
        }
      }
    } else if (words.length) {
      assignAllVars(words, callEnv());
      for (const target of gatkWrites(words, callEnv())) {
        const counted = placed(target);
        if (counted !== undefined) targets.push(counted);
      }
    }
    segment = [];
  };
  for (const word of gatkCallWords(call)) {
    if (word.operator && word.text === "(") { flush(); subshells.push({ dir, pushed: pushed.slice(), oldpwd: { ...oldpwd }, pwd: { ...pwd }, home: { ...home }, cdpath: { ...cdpath }, vars: cloneVars(vars) }); noexecStack.push(noexec); snapStack.push({ listStart, cmdStart, pipeStart }); listStart = snap(); cmdStart = snap(); pipeStart = undefined; }
    else if (word.operator && word.text === ")") { flush(); if (subshells.length) { const back = subshells.pop()!; dir = back.dir; oldpwd = { ...back.oldpwd }; pwd = { ...back.pwd }; home = { ...back.home }; cdpath = { ...back.cdpath }; vars = cloneVars(back.vars); pushed.length = 0; pushed.push(...back.pushed); } if (noexecStack.length) noexec = noexecStack.pop()!; const snaps = snapStack.pop(); if (snaps) { listStart = snaps.listStart; cmdStart = snaps.cmdStart; pipeStart = snaps.pipeStart; } }
    else if (word.operator && (word.text === ";" || word.text === "&" || word.text === "&&" || word.text === "|" || word.text === "|&" || word.text === "||" || word.text === "\n")) {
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
    else segment.push(word);
  }
  flush();
  return [...new Set(targets)];
}

function gatkShellWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const shell = path.basename(words[0] ?? "").replace(/^-/, "");
  let noexec = false;
  for (let i = 1; i < words.length; i++) {
    const word = words[i]!;
    if (word === "--") return [];
    if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
    if (shell === "fish" && word === "--no-execute") { noexec = true; continue; }
    if (shell === "fish" && (word === "--command" || word.startsWith("--command="))) {
      const call = word === "--command" ? words[i + 1] ?? "" : word.slice("--command=".length);
      return noexec ? [] : gatkCallWrites(call, exportedEnv(child));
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
        return noexec ? [] : gatkCallWrites(words[i + 1] ?? "", exportedEnv(child));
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

function gatkJsRunnerWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const head = path.basename(words[0] ?? "");
  let scan = 1, dir: string | undefined | null = "", call: string | undefined;
  const dirLongs = head === "pnpm" ? ["--dir"] : head === "yarn" || head === "bun" ? ["--cwd"] : head === "npm" || head === "npx" || head === "pnpx" ? ["--prefix"] : [];
  const valueLongs = new Set(["--filter", "--filter-prod", "--package", "--registry", "--tag", "--shell", "--userconfig", "--globalconfig", "--cache", "--loglevel", "--workspace", "--node-options"]);
  const chdir = (value: string | undefined) => { dir = value === "" ? undefined : gatkChdir(dir, value, env); };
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
        chdir(attached ?? words[scan + 1]);
        if (attached === undefined) scan++;
        continue;
      }
      if (head === "pnpm" && /^-C./.test(word)) { chdir(word.slice(2)); continue; }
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
  if (call !== undefined) return gatkPlaced(gatkCallWrites(call, exportedEnv(child)), dir, env);
  return words[scan] ? gatkPlaced(gatkWrites(words.slice(scan), env, child), dir, env) : [];
}

interface GatkRunnerSpec {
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

const GATK_RUNNERS: Record<string, GatkRunnerSpec> = {
  ...Object.fromEntries(["conda", "mamba", "micromamba"].map((name) => [name, { sub: "run", values: new Set(["--name", "--prefix"]), letters: "np", chdir: new Set(["--cwd"]), globalValues: new Set(["--root-prefix", "--rc-file"]), globalLetters: "r", abbrev: name === "conda" }])),
  uv: { sub: "run", values: new Set(["--from", "--with", "--with-editable", "--with-requirements", "--python", "--project", "--package", "--extra", "--group", "--index", "--default-index", "--index-url", "--extra-index-url", "--find-links", "--constraints", "--overrides", "--exclude-newer", "--env-file", "--config-file", "--cache-dir", "--color", "--link-mode", "--refresh-package", "--upgrade-package", "--reinstall-package", "--python-platform", "--python-version", "--resolution", "--prerelease", "--keyring-provider", "--index-strategy", "--fork-strategy", "--directory"]), letters: "p", chdir: new Set(["--directory"]), globalValues: new Set(["--project", "--cache-dir", "--color", "--config-file", "--allow-insecure-host"]), globalChdir: new Set(["--directory"]) },
  pixi: { sub: "run", values: new Set(["--environment", "--manifest-path"]), letters: "e", globalValues: new Set(["--manifest-path", "--color"]) },
  poetry: { sub: "run", values: new Set<string>(), letters: "", globalChdir: new Set(["--directory"]), globalChdirLetters: "C" },
  pipenv: { sub: "run", values: new Set<string>(), letters: "" },
  pdm: { sub: "run", values: new Set(["--venv", "--group", "--project"]), letters: "Gp", globalValues: new Set(["--project"]), globalLetters: "p" },
  hatch: { sub: "run", values: new Set(["--env"]), letters: "e", globalValues: new Set(["--env"]), globalLetters: "e" },
  doppler: { sub: "run", values: new Set(["--project", "--config", "--token", "--api-host", "--fallback", "--fallback-only", "--name-transformer", "--mount", "--no-file"]), letters: "pc", call: true, globalValues: new Set(["--project", "--config", "--token", "--api-host"]), globalLetters: "pc" },
  infisical: { sub: "run", values: new Set(["--env", "--projectId", "--project-id", "--token", "--path", "--domain", "--tags", "--secret-overriding"]), letters: "e", call: true, globalValues: new Set(["--env", "--projectId", "--project-id", "--token", "--path", "--domain", "--tags"]), globalLetters: "e" },
  op: { sub: "run", values: new Set(["--env-file", "--account"]), letters: "", globalValues: new Set(["--account", "--cache-dir", "--config"]) },
  ...Object.fromEntries(["foreman", "honcho"].map((name) => [name, { sub: "run", values: new Set(["--env", "--port", "--formation", "--concurrency", "--timeout"]), letters: "ep", chdir: new Set(["--root"]), chdirLetters: "d", globalValues: new Set(["--env"]), globalLetters: "e", globalChdir: new Set(["--root"]), globalChdirLetters: "d", abbrev: true }])),
};

function gatkRunnerWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const head = path.basename(words[0] ?? "");
  const runner = GATK_RUNNERS[head]!;
  const known = [...new Set([...runner.values, ...(runner.chdir ?? []), ...(runner.globalValues ?? []), ...(runner.globalChdir ?? []), "--help", "--version"])].map((name) => name.slice(2));
  const resolve = (name: string): string | undefined => {
    if (!runner.abbrev || known.includes(name)) return name;
    const hits = known.filter((long) => long.startsWith(name));
    return hits.length === 1 ? hits[0] : hits.length > 1 ? undefined : name;
  };
  let at = 1, dir: string | undefined | null = "";
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (!word.startsWith("-") || word === "-") break;
    if (word === "--") return [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = resolve(eq === -1 ? word.slice(2) : word.slice(2, eq));
      if (runner.abbrev && name === undefined) return [];
      if (name === "help" || name === "version") return [];
      if (runner.call && name === "command") return gatkPlaced(gatkCallWrites(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1), exportedEnv(child)), dir, env);
      if (name !== undefined && runner.globalChdir?.has(`--${name}`)) { dir = gatkChdir(dir, eq === -1 ? words[at + 1] : word.slice(eq + 1), env); if (eq === -1) at++; continue; }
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
        dir = gatkChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1], env);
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
      if (name !== undefined && runner.chdir?.has(`--${name}`)) { dir = gatkChdir(dir, eq === -1 ? words[at + 1] : word.slice(eq + 1), env); if (eq === -1) at++; continue; }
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
        dir = gatkChdir(dir, j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1], env);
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
  if (call !== undefined) return gatkPlaced(gatkCallWrites(call, exportedEnv(child)), dir, env);
  return words[at] ? gatkPlaced(gatkWrites(words.slice(at), env, child), dir, env) : [];
}

function gatkMiseWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  let at = 1, dir: string | undefined | null = "";
  for (; words[at]?.startsWith("-") && words[at] !== "--"; at++) {
    const word = words[at]!;
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-V") return [];
    if (word === "-C" || word === "--cd") { dir = gatkChdir(dir, words[at + 1], env); at++; continue; }
    if (word.startsWith("--cd=")) { dir = gatkChdir(dir, word.slice(5), env); continue; }
    if (/^-C./.test(word)) { dir = gatkChdir(dir, word.slice(2), env); continue; }
    if (word === "-j" || word === "--jobs" || word === "-E" || word === "--env") { if (!words[at + 1]) return []; at++; }
  }
  if (words[at] !== "exec" && words[at] !== "x") return [];
  let call: string | undefined;
  for (at++; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") return call !== undefined ? gatkPlaced(gatkCallWrites(call, exportedEnv(child)), dir, env) : words[at + 1] ? gatkPlaced(gatkWrites(words.slice(at + 1), env, child), dir, env) : [];
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-V") return [];
    if (word === "-C" || word === "--cd") { dir = gatkChdir(dir, words[at + 1], env); at++; continue; }
    if (word.startsWith("--cd=")) { dir = gatkChdir(dir, word.slice(5), env); continue; }
    if (/^-C./.test(word)) { dir = gatkChdir(dir, word.slice(2), env); continue; }
    if (word === "-c" || word === "--command") { call = words[++at]; continue; }
    if (/^--command=/.test(word)) { call = word.slice(10); continue; }
    if (word === "-j" || word === "--jobs") at++;
    else if (!word.startsWith("-") && /^[^\s/]+@/.test(word)) continue;
    else if (!word.startsWith("-")) return gatkPlaced(gatkWrites(words.slice(at), env, child), dir, env);
  }
  return call !== undefined ? gatkPlaced(gatkCallWrites(call, exportedEnv(child)), dir, env) : [];
}

function gatkParallelWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const values = new Set(["--jobs", "--delay", "--timeout", "--retries", "--halt", "--env", "--arg-file", "--colsep", "--header", "--delimiter", "--max-args", "--max-procs", "--lines", "--tagstring", "--results", "--joblog", "--resume-failed", "--sshloginfile", "--transferfile", "--return", "--cleanup", "--basefile", "--trc", "--workdir", "--sshlogin"]);
  let at = 1, dir: string | undefined | null = "";
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (/^--(?:help|version|dry-run|citation)(?:=|$)/.test(word) || word === "-h") return [];
    if (/^--sshlogin(?:=|$)/.test(word) || /^-[^-]*S/.test(word)) return [];
    if (word === "--workdir" || word === "--wd") { dir = gatkChdir(dir, words[at + 1], env); at++; continue; }
    if (word.startsWith("--workdir=")) { dir = gatkChdir(dir, word.slice(10), env); continue; }
    if (word.startsWith("--wd=")) { dir = gatkChdir(dir, word.slice(5), env); continue; }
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
  return filtered.length ? gatkPlaced(gatkWrites(filtered, env, child), dir, env) : [];
}

const GATK_LAUNCHERS: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  taskset: { values: new Set(["--cpu-list"]), letters: "c", query: new Set(["--pid"]), queryLetters: "p" },
  chrt: { values: new Set(["--sched-runtime", "--sched-period", "--sched-deadline"]), letters: "TPD", query: new Set(["--max", "--pid"]), queryLetters: "mp" },
  numactl: { values: new Set(["--interleave", "--preferred", "--cpunodebind", "--physcpubind", "--membind", "--offset", "--shm", "--shmmode", "--file", "--length"]), letters: "ipNCm", query: new Set(["--hardware", "--show", "--statistics"]), queryLetters: "Hs" },
  flock: { values: new Set(["--timeout", "--conflict-exit-code"]), letters: "wE", query: new Set<string>(), queryLetters: "" },
  watch: { values: new Set(["--interval"]), letters: "n", query: new Set<string>(), queryLetters: "" },
  prlimit: { values: new Set<string>(), letters: "", query: new Set(["--pid", "--output", "--json"]), queryLetters: "po" },
};

function gatkLauncherWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = GATK_LAUNCHERS[head]!;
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
  if (head === "watch") return rest.length ? gatkCallWrites(rest.join(" "), exportedEnv(child)) : [];
  if (head === "flock") {
    if (rest[0] === "") return [];
    if (flockCall !== undefined) return rest.length ? gatkCallWrites(flockCall, exportedEnv(child)) : [];
    if (rest[1] === "-c" || rest[1] === "--command") return rest[2] !== undefined ? gatkCallWrites(rest[2], exportedEnv(child)) : [];
    return rest.length > 1 ? gatkWrites(rest.slice(1), env, child) : [];
  }
  if (head === "taskset") {
    if (cpuList) return rest.length ? gatkWrites(rest, env, child) : [];
    return rest.length > 1 && /^(?:0[xX])?[0-9a-fA-F]+$/.test(rest[0]!) ? gatkWrites(rest.slice(1), env, child) : [];
  }
  if (head === "chrt") return rest.length > 1 && /^\d+$/.test(rest[0]!) ? gatkWrites(rest.slice(1), env, child) : [];
  return rest.length ? gatkWrites(rest, env, child) : [];
}

const GATK_SESSION: Record<string, { values: Set<string>; letters: string; query: Set<string>; skip: Set<string>; skipLetters: string; require?: string }> = {
  doas: { values: new Set<string>(), letters: "aCu", query: new Set<string>(), skip: new Set<string>(), skipLetters: "" },
  pkexec: { values: new Set(["--user"]), letters: "", query: new Set<string>(), skip: new Set<string>(), skipLetters: "", require: "--keep-cwd" },
  setpriv: { values: new Set(["--reuid", "--regid", "--groups", "--securebits", "--inh-caps", "--ambient-caps", "--bounding-set", "--selinux-label", "--apparmor-profile"]), letters: "", query: new Set(["--dump"]), skip: new Set<string>(), skipLetters: "" },
  unshare: { values: new Set(["--propagation", "--setuid", "--setgid", "--map-user", "--map-group", "--map-users", "--map-groups"]), letters: "SG", query: new Set<string>(), skip: new Set(["--root", "--wd"]), skipLetters: "Rw" },
  "systemd-run": { values: new Set(["--property", "--setenv", "--uid", "--gid", "--slice", "--unit", "--description", "--nice", "--working-directory", "--machine", "--host"]), letters: "pE", query: new Set<string>(), skip: new Set(["--working-directory", "--machine", "--host"]), skipLetters: "MH", require: "--scope" },
  "dbus-run-session": { values: new Set(["--config-file", "--dbus-daemon"]), letters: "", query: new Set<string>(), skip: new Set<string>(), skipLetters: "" },
};

function gatkSessionWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "su" || head === "sg" || head === "runuser") {
    let login = false, call: string | undefined, user = false, viaUser = false, bare: string | undefined;
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") {
        if (head === "runuser" && !login && at + 1 < args.length) return gatkWrites(args.slice(at + 1), env, child);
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
      if (head === "runuser" && viaUser) return login ? [] : gatkWrites(args.slice(at), env, child);
      if (!user) { user = true; continue; }
      if (head === "sg" && bare === undefined) bare = word;
    }
    if (login) return [];
    if (call !== undefined) return gatkCallWrites(call, exportedEnv(child));
    return bare !== undefined ? gatkCallWrites(bare, exportedEnv(child)) : [];
  }
  const spec = GATK_SESSION[head]!;
  let required = spec.require === undefined, dir: string | undefined | null = "";
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return required && args[at] ? gatkPlaced(gatkWrites(args.slice(at), env, child), dir, env) : []; }
    if (!word.startsWith("-") || word === "-") return required ? gatkPlaced(gatkWrites(args.slice(at), env, child), dir, env) : [];
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) {
        if (name === "--wd" || name === "--working-directory") dir = gatkDir(eq === -1 ? args[at + 1] : word.slice(eq + 1), env);
        else return [];
        if (eq === -1) at++;
        continue;
      }
      if (name === spec.require) required = true;
      if ((name === "--property" || name === "-p") && head === "systemd-run") {
        const property = eq === -1 ? args[at + 1] : word.slice(eq + 1);
        if (property?.startsWith("WorkingDirectory=")) dir = gatkDir(property.slice("WorkingDirectory=".length), env);
      }
      if (spec.values.has(name) && !(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
      if (eq === -1 && spec.values.has(name)) at++;
      continue;
    }
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "h") return [];
      if (spec.skipLetters.includes(letter)) {
        if (head === "unshare" && letter === "w") {
          dir = gatkDir(j + 1 < word.length ? word.slice(j + 1) : args[at + 1], env);
          consumed = j === word.length - 1;
          break;
        }
        return [];
      }
      if (head === "systemd-run" && letter === "p") {
        const property = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1];
        if (property?.startsWith("WorkingDirectory=")) dir = gatkDir(property.slice("WorkingDirectory=".length), env);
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

const GATK_TRACE: Record<string, { values: Set<string>; letters: string; query: Set<string>; queryLetters: string }> = {
  strace: { values: new Set(["--output", "--trace", "--string-limit", "--attach", "--user", "--env", "--detach-on", "--sort-by", "--output-separately"]), letters: "eosaupPEbOSX", query: new Set(["--attach"]), queryLetters: "p" },
  ltrace: { values: new Set(["--output", "--trace", "--library", "--attach", "--user", "--string-limit", "--config", "--debug", "--maxelts", "--indent", "--exclude", "--where"]), letters: "eosuplxaADFn", query: new Set(["--attach"]), queryLetters: "p" },
  valgrind: { values: new Set(["--tool", "--log-file", "--xml-file", "--suppressions", "--gen-suppressions", "--error-exitcode", "--track-origins", "--leak-check", "--show-leak-kinds", "--vgdb", "--trace-children", "--child-silent-after-fork", "--sim-hints", "--read-var-info", "--num-callers", "--max-stackframe", "--main-stacksize", "--run-libc-freeres", "--demangle", "--error-limit", "--show-error-list", "--log-fd", "--xml-fd", "--input-fd", "--trace-children-skip", "--trace-children-skip-by-arg", "--vex-iropt-level", "--vex-iropt-precise-memory-exns", "--fair-sched", "--kernel-variant", "--merge-recursive-frames"]), letters: "", query: new Set<string>(), queryLetters: "" },
  perf: { values: new Set(["--event", "--output", "--pid", "--tid", "--cpu", "--interval-print", "--timeout", "--repeat", "--field-separator", "--cgroup", "--call-graph", "--freq", "--count", "--mmap-pages", "--user", "--uid", "--filter", "--exclude-perf", "--log-fd", "--control", "--overwrite", "--switch-output", "--switch-max-files", "--affinity", "--clockid", "--running-time", "--initial-delay", "--big-num", "--metric-no-merge", "--metric-no-group", "--detailed", "--transaction", "--per-core", "--per-socket", "--per-die", "--per-cache", "--per-thread", "--no-inherit", "--inherit", "--proc-map-timeout", "--max-size", "--group", "--sample-cpu", "--sample-identifier", "--sample-period", "--sample-rate", "--cpu-list", "--workload", "--buffer-size", "--block-size", "--record-namespaces", "--tail-synthesize", "--namespaces", "--switch-output-size", "--switch-output-signal", "--compression-level", "--zstd", "--vmlinux", "--kcore", "--buildid-all", "--buildid-mmap", "--buildid-dir", "--aux-sample-size", "--data", "--input", "--symfs", "--field", "--group-by", "--max-stack", "--percent-limit", "--branch-history", "--hierarchy", "--mem-mode", "--objdump", "--source", "--disassembler-style", "--prefix", "--prefix-strip", "--cpu-utilization", "--show-cpu-utilization", "--show-total-period", "--show-nr-samples", "--show-ref-call-graph", "--time", "--time-quantum", "--pid", "--tid"]), letters: "eoptuCIFcmrxG", query: new Set(["--pid", "--tid"]), queryLetters: "pt" },
};

function gatkTraceWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = GATK_TRACE[head]!;
  let args = words.slice(1);
  if (head === "perf") {
    if (args[0] !== "stat" && args[0] !== "record") return [];
    args = args.slice(1);
  }
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; return args[at] ? gatkWrites(args.slice(at), env, child) : []; }
    if (!word.startsWith("-") || word === "-") return gatkWrites(args.slice(at), env, child);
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

interface GatkDelegatingSpec {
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

const gatkDelegating = (values: string[], letters: string, extra: Partial<GatkDelegatingSpec> = {}): GatkDelegatingSpec => ({
  values: new Set(values), letters, query: new Set<string>(), queryLetters: "hV",
  skip: new Set<string>(), skipLetters: "", dash: new Set<string>(), dashSkip: new Set<string>(), words: 0, ...extra,
});

const GATK_DELEGATING: Record<string, GatkDelegatingSpec> = {
  busybox: gatkDelegating([], "", { query: new Set(["--list", "--list-full", "--install"]), queryLetters: "" }),
  watchexec: gatkDelegating(["--exts", "--filter", "--watch", "--ignore", "--debounce", "--delay", "--signal", "--shell", "--env", "--project-origin", "--filter-file", "--ignore-file", "--fs-events", "--poll", "--emit-events-to", "--stop-signal", "--stop-timeout", "--on-busy-update"], "efwidso", { query: new Set(["--only-emit-events"]), skip: new Set(["--workdir"]) }),
  setarch: gatkDelegating([], "", { words: 1 }),
  linux32: gatkDelegating([], ""),
  linux64: gatkDelegating([], ""),
  script: gatkDelegating(["--output-file", "--input-file", "--log-io", "--log-timing", "--log-out", "--log-in", "--flush-time"], "OIBT"),
  mpirun: gatkDelegating(["--np", "--n", "--host", "--hostfile", "--machinefile", "--map-by", "--rank-by", "--bind-to", "--prefix", "--report-bindings", "--display-map", "--tune", "--hetero-nodes"], "", {
    queryLetters: "", dash: new Set(["-np", "-n", "-host", "-hostfile", "-machinefile", "-x", "-prefix", "-map-by", "-rank-by", "-bind-to"]),
    dashSkip: new Set(["-wdir", "-wd"]), skip: new Set(["--wdir", "--wd"]),
  }),
  fakeroot: gatkDelegating(["--lib", "--libpath", "--load", "--save", "--faked"], "lifs", { queryLetters: "hv" }),
  eatmydata: gatkDelegating([], "", { queryLetters: "h" }),
  catchsegv: gatkDelegating([], "", { queryLetters: "h" }),
  proxychains: gatkDelegating(["--config-file"], "f", { queryLetters: "h" }),
  proxychains4: gatkDelegating(["--config-file"], "f", { queryLetters: "h" }),
  torsocks: gatkDelegating(["--user", "--pass", "--config"], "upc", { query: new Set(["--shell"]), queryLetters: "hvs" }),
  srun: gatkDelegating(["--ntasks", "--cpus-per-task", "--nodes", "--partition", "--time", "--account", "--job-name", "--output", "--error", "--mem", "--gres", "--qos", "--constraint", "--reservation", "--nodelist", "--exclude", "--cpu-bind", "--mem-bind", "--distribution", "--hint", "--threads-per-core", "--sockets-per-node", "--cores-per-socket", "--ntasks-per-node", "--ntasks-per-socket", "--ntasks-per-core", "--mincpus", "--tmp", "--signal", "--kill-command"], "ncNptAJoewxdm", { skip: new Set(["--chdir"]), skipLetters: "D" }),
};
GATK_DELEGATING.mpiexec = GATK_DELEGATING.mpirun!;

function gatkDelegatingWrites(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  const head = path.basename(words[0] ?? "");
  const spec = GATK_DELEGATING[head]!;
  const args = words.slice(1);
  let at = 0, call: string | undefined, dir: string | undefined | null = "";
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (head !== "script") break;
      continue;
    }
    if ((word === "-h" || word === "-V") && spec.queryLetters === "" && spec.dash.size) return [];
    if (spec.dashSkip.has(word)) { dir = gatkDir(args[at + 1], env); at++; continue; }
    if ([...spec.dashSkip].some((dash) => word.startsWith(`${dash}=`))) { dir = gatkDir(word.slice(word.indexOf("=") + 1), env); continue; }
    if (spec.dash.has(word)) { if (!args[at + 1]) return []; at++; continue; }
    if ([...spec.dash].some((dash) => word.startsWith(dash) && /^(?:=|\d)/.test(word.slice(dash.length)))) continue;
    if (word === "-mca" || word === "--mca") { at += 2; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version" || spec.query.has(name)) return [];
      if (spec.skip.has(name)) { dir = gatkDir(eq === -1 ? args[at + 1] : word.slice(eq + 1), env); if (eq === -1) at++; continue; }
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
        dir = gatkDir(j + 1 < word.length ? word.slice(j + 1) : args[at + 1], env);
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
  if (head === "script") return call === undefined ? [] : gatkCallWrites(call, exportedEnv(child));
  if (head === "watchexec" && args.length - at === 1 && args[at]!.includes(" ")) return gatkPlaced(gatkCallWrites(args[at]!, exportedEnv(child)), dir, env);
  if (spec.words && args[at] === "") return [];
  const rest = args.slice(at + spec.words);
  return rest.length ? gatkPlaced(gatkWrites(rest, env, child), dir, env) : [];
}

function gatkChroot(words: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  let skipChdir = false, at = 1;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (!word.startsWith("--")) return [];
    const eq = word.indexOf("=");
    const long = gatkLong(eq === -1 ? word.slice(2) : word.slice(2, eq), ["groups", "userspec", "skip-chdir", "help", "version"]);
    if (long === undefined || long === "help" || long === "version") return [];
    if (long === "skip-chdir") { if (eq !== -1) return []; skipChdir = true; continue; }
    if (!(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return [];
    if (eq === -1) at++;
  }
  if (words[at] !== "/" || !words[at + 1]) return [];
  return skipChdir ? gatkWrites(words.slice(at + 1), env, child) : gatkPlaced(gatkWrites(words.slice(at + 1), env, child), "/", env);
}

const gatkVariantIndex = (target: string) => /\.(?:vcf|g\.vcf)\.(?:gz|bgz|bgzip)$/i.test(target) ? `${target}.tbi` : /\.bcf$/i.test(target) ? `${target}.csi` : /\.(?:vcf|bed|g\.vcf)$/i.test(target) ? `${target}.idx` : undefined;
const gatkBamIndex = (target: string) => /\.bam$/i.test(target) ? target.replace(/\.bam$/i, ".bai") : /\.cram$/i.test(target) ? `${target}.crai` : undefined;
function gatkSecondary(targets: string[], seen: Map<string, string | undefined>, tool: string, explicitOutput: boolean): void {
  const truthy = (...names: string[]) => names.some((name) => /^(?:true|yes)$/i.test(seen.get(name) ?? ""));
  if (truthy("CREATE_INDEX", "create-output-variant-index", "OVI")) for (const target of [...targets]) { const index = gatkVariantIndex(target); if (index) targets.push(index); }
  if (truthy("CREATE_INDEX", "create-output-bam-index", "OBI")) for (const target of [...targets]) { const index = gatkBamIndex(target); if (index) targets.push(index); }
  if (truthy("CREATE_MD5_FILE", "create-output-variant-md5", "OVM", "create-output-bam-md5", "OBM")) for (const target of [...targets]) if (/\.(?:bam|sam|cram|vcf|g\.vcf)(?:\.(?:gz|bgz|bgzip))?$/i.test(target)) targets.push(`${target}.md5`);
  if (explicitOutput) return;
  const names: Record<string, string[]> = { IndexFeatureFile: ["I", "input", "F", "feature-file"], BuildBamIndex: ["I", "INPUT", "input"], CreateSequenceDictionary: ["R", "REFERENCE", "reference"] };
  const source = names[tool] ? gatkTarget(names[tool]!.map((name) => seen.get(name)).find((value) => value !== undefined)) : undefined;
  if (source === undefined) return;
  targets.push(tool === "IndexFeatureFile" ? gatkVariantIndex(source) ?? (/\.(?:gz|bgz|bgzip)$/i.test(source) ? `${source}.tbi` : `${source}.idx`)
    : tool === "BuildBamIndex" ? gatkBamIndex(source) ?? `${source}.bai`
    : `${source.replace(/\.(?:gz|bgz|bgzip)$/i, "").replace(/\.[^/.]+$/, "")}.dict`);
}

function gatkWrites(wordsIn: string[], env: ShellEnv = defaultShellEnv(), child: ShellEnv = env): string[] {
  let words = wordsIn;
  if (/^[A-Za-z_]\w*\+?=/.test(words[0] ?? "")) {
    let at = 0;
    while (/^[A-Za-z_]\w*\+?=/.test(words[at] ?? "")) at++;
    if (at === words.length) return [];
    return gatkWrites(words.slice(at), env, prefixEnv(words.slice(0, at), env, child, true));
  }
  if (words[0]?.includes("$")) {
    const expanded = expandVars(words[0], env);
    if (expanded === undefined || expanded === "" || /\s/.test(expanded)) return [];
    words = [expanded, ...words.slice(1)];
  }
  if (["then", "do", "else", "elif", "if", "while", "until", "!", "{", "}"].includes(words[0] ?? "")) return gatkWrites(words.slice(1), env, child);
  if (["fi", "done", "esac"].includes(words[0] ?? "")) return [];
  const head = path.basename(words[0] ?? "");
  if (head === "chroot") return gatkChroot(words, env, child);
  if (["env", "sudo", "nice", "exec", "command", "builtin", "time", "nohup"].includes(head)) {
    const wrapper = WRAPPERS[head]!;
    const longs: Record<string, string[]> = {
      env: ["ignore-environment", "null", "unset", "chdir", "split-string", "argv0", "block-signal", "default-signal", "ignore-signal", "list-signal-handling", "debug", "help", "version"],
      sudo: ["askpass", "background", "bell", "chdir", "chroot", "close-from", "command-timeout", "edit", "group", "help", "host", "list", "login", "non-interactive", "other-user", "preserve-env", "preserve-groups", "prompt", "remove-timestamp", "reset-timestamp", "role", "set-home", "shell", "stdin", "type", "user", "validate", "version"],
      time: ["append", "format", "output", "portability", "verbose", "help", "version"],
      nice: ["adjustment", "help", "version"],
    };
    let at = 1, dir: string | undefined | null = "";
    const wrapperEnv: WrapperEnvState = { child: head === "builtin" ? cloneEnv(child) : exportedEnv(child), preserveHome: false, preserveCdpath: false, preserveOldpwd: false, homeAssigned: false, cdpathAssigned: false, oldpwdAssigned: false, homeReset: false, preserveAllVars: false, preserveVars: new Set(), assignedVars: new Set() };
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*\+?=/.test(word)) { if (head === "env" || head === "sudo") { const assignedName = /^([A-Za-z_]\w*)\+?=/.exec(word)?.[1]; if (assignedName) wrapperEnv.assignedVars.add(assignedName); const before = cloneEnv(wrapperEnv.child); wrapperEnv.child = prefixEnv([word], env, wrapperEnv.child); if (wrapperEnv.child.home.value !== before.home.value || !wrapperEnv.child.home.known) wrapperEnv.homeAssigned = /^HOME\+?=/.test(word); if (/^CDPATH\+?=/.test(word)) wrapperEnv.cdpathAssigned = true; if (/^OLDPWD\+?=/.test(word)) wrapperEnv.oldpwdAssigned = true; } continue; }
        if (!word.startsWith("-") || word === "-") break;
      if (word === "--") { at++; break; }
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const raw = eq === -1 ? word.slice(2) : word.slice(2, eq);
        const attached = eq === -1 ? undefined : word.slice(eq + 1);
        const long = longs[head] ? gatkLong(raw, longs[head]!) : raw;
        if (long === undefined) return [];
        wrapperLongEnv(wrapperEnv, head, long, attached ?? words[at + 1]);
        if (long === "help" || long === "version" || (head === "sudo" && (long === "list" || long === "edit" || long === "login" || long === "validate"))) return [];
        if (head === "env" && long === "split-string") {
          const value = attached ?? words[at + 1];
          if (value === undefined) return [];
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
          return gatkPlaced(gatkWrites(["env", ...inner, ...words.slice(at + (attached === undefined ? 2 : 1))], env, wrapperEnv.child), dir, env);
        }
        if ((head === "env" || head === "sudo") && long === "chdir") { dir = gatkDir(attached ?? words[at + 1], env); if (attached === undefined) at++; continue; }
        if (head === "sudo" && long === "chroot") return [];
        if (head === "env" && long === "unset") {
          const value = attached ?? words[at + 1];
          if (!value) return [];
          if (attached === undefined) at++;
          continue;
        }
        if (wrapper.values.has(`--${long}`)) {
          if (head !== "env" && !(head === "sudo" && long === "prompt") && !(head === "time" && long === "format") && !(attached ?? words[at + 1])) return [];
          if (attached === undefined) at++;
        }
        continue;
      }
      if (head === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
      let consumed = false;
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        const rest = i + 1 < word.length ? word.slice(i + 1) : undefined;
        wrapperLetterEnv(wrapperEnv, head, letter, rest ?? words[at + 1]);
        if (head === "time" && letter === "V") return [];
        if (head === "sudo" && (letter === "V" || letter === "l" || letter === "e" || letter === "i" || letter === "v")) return [];
        if (head === "env" && letter === "S") {
          const value = rest ?? words[at + 1];
          if (value === undefined) return [];
          const inner: string[] = [];
          let current = "", quote = "", started = false;
          for (let j = 0; j < value.length; j++) {
            const c = value[j]!;
            if (quote) { if (c === quote) quote = ""; else current += c; }
            else if (c === "#" && !started) { while (j + 1 < value.length && value[j + 1] !== "\n") j++; }
            else if (c === "'" || c === '"') { quote = c; started = true; }
            else if (c === "\\" && j + 1 < value.length) { current += value[++j]; started = true; }
            else if (/\s/.test(c)) { if (started) inner.push(current); current = ""; started = false; }
            else { current += c; started = true; }
          }
          if (started) inner.push(current);
          return gatkPlaced(gatkWrites(["env", ...inner, ...words.slice(at + (rest === undefined ? 2 : 1))], env, wrapperEnv.child), dir, env);
        }
        if ((head === "env" && letter === "C") || (head === "sudo" && letter === "D")) {
          dir = gatkDir(rest ?? words[at + 1], env);
          consumed = rest === undefined;
          break;
        }
        if (head === "sudo" && letter === "R") return [];
        if (head === "env" && letter === "u") {
          if (!(rest ?? words[at + 1])) return [];
          consumed = rest === undefined;
          break;
        }
        if (wrapper.letters.includes(letter)) {
          if (!(head === "sudo" && letter === "p") && !(head === "time" && letter === "f") && !(head === "exec" && letter === "a") && !(rest === undefined ? words[at + 1] : rest.replace(/^=/, ""))) return [];
          consumed = rest === undefined;
          break;
        }
      }
      if (consumed) at++;
    }
    return words[at] ? gatkPlaced(gatkWrites(words.slice(at), env, wrapperFinishEnv(wrapperEnv, head)), dir, env) : [];
  }
  if (head === "stdbuf" || head === "ionice" || head === "setsid" || head === "xargs") {
    const valueLongs = head === "stdbuf" ? ["input", "output", "error"]
      : head === "ionice" ? ["class", "classdata", "pid", "uid"]
      : head === "xargs" ? ["replace", "max-lines", "max-args", "max-procs", "max-chars", "delimiter", "eof", "arg-file", "process-slot-var"] : [];
    const valueLetters = head === "stdbuf" ? "ioe" : head === "ionice" ? "cnpu" : head === "xargs" ? "ILnPsdEa" : "";
    const args = words.slice(1);
    let at = 0;
    const longs = head === "stdbuf" ? ["input", "output", "error", "help", "version"] : head === "ionice" ? ["class", "classdata", "pid", "uid", "help", "version", "verbose", "tolerant"] : head === "xargs" ? ["replace", "max-lines", "max-args", "max-procs", "max-chars", "delimiter", "eof", "arg-file", "process-slot-var", "null", "verbose", "interactive", "exit", "no-run-if-empty", "open-tty", "show-limits", "help", "version"] : ["help", "version", "wait"];
    while (args[at]?.startsWith("-") && args[at] !== "--") {
      const word = args[at]!;
      const rawLong = word.startsWith("--") ? word.slice(2).split("=")[0]! : "";
      const info = rawLong ? gatkLong(rawLong, longs) : undefined;
      if (info === "help" || info === "version" || (info === undefined && rawLong.length >= 3 && ("help".startsWith(rawLong) || "version".startsWith(rawLong))) || ((head === "ionice" || head === "setsid") && /^-[a-zA-Z]*[hV]/.test(word))) return [];
      if (info !== undefined && valueLongs.includes(info)) {
        const eq = word.indexOf("=");
        if (!(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
        at += eq === -1 ? 2 : 1;
        continue;
      }
      if (!word.startsWith("--")) {
        const letters = [...word.slice(1)];
        const valueAt = letters.findIndex((letter) => valueLetters.includes(letter));
        if (valueAt !== -1) {
          const rest = word.slice(valueAt + 2).replace(/^=/, "");
          if (!(rest || args[at + 1])) return [];
          at += rest ? 1 : 2;
          continue;
        }
      }
      at++;
    }
    if (args[at] === "--") at++;
    return args[at] ? gatkWrites(args.slice(at), env, child) : [];
  }
  if (head === "timeout") {
    const args = words.slice(1);
    let at = 0;
    while (args[at]?.startsWith("-")) {
      const word = args[at]!;
      if (word === "--") { at++; break; }
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const raw = eq === -1 ? word.slice(2) : word.slice(2, eq);
        const name = gatkLong(raw, ["foreground", "kill-after", "signal", "preserve-status", "verbose", "help", "version"]);
        if (name === "help" || name === "version" || (name === undefined && raw.length >= 3 && "version".startsWith(raw))) return [];
        if (name === "kill-after" || name === "signal") {
          if (!(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
          at += eq === -1 ? 2 : 1;
          continue;
        }
        at++;
        continue;
      }
      const letters = [...word.slice(1)];
      const valueAt = letters.findIndex((letter) => letter === "k" || letter === "s");
      if (valueAt !== -1) {
        const rest = word.slice(valueAt + 2).replace(/^=/, "");
        if (!(rest || args[at + 1])) return [];
        at += rest ? 1 : 2;
        continue;
      }
      at++;
    }
    return args[at] && args[at + 1] ? gatkWrites(args.slice(at + 1), env, child) : [];
  }
  if (head === "find") {
    const targets: string[] = [];
    const values = new Set(["-name", "-iname", "-path", "-ipath", "-regex", "-iregex", "-lname", "-ilname", "-printf", "-fprintf", "-fprint", "-fprint0", "-fls", "-newer", "-user", "-group", "-uid", "-gid", "-perm", "-size", "-maxdepth", "-mindepth", "-D", "-files0-from", "-context"]);
    for (let at = 1; at < words.length; at++) {
      const word = words[at]!;
      if (word === "-help" || word === "--help" || word === "-version" || word === "--version") return [];
      if (values.has(word)) { at += word === "-fprintf" ? 2 : 1; continue; }
      if (!/^-(?:exec|execdir|ok|okdir)$/.test(word)) continue;
      const inner: string[] = [];
      let end = at + 1;
      for (; end < words.length; end++) {
        if (words[end] === ";" || words[end] === "\\;" || (words[end] === "+" && inner.at(-1) === "{}")) break;
        inner.push(words[end]!);
      }
      if (end >= words.length) break;
      targets.push(...(word === "-exec" || word === "-ok" ? gatkWrites(inner, env, child) : gatkPlaced(gatkWrites(inner, env, child), undefined, env)));
      at = end;
    }
    return [...new Set(targets)];
  }
  if (/^-?(?:sh|bash|dash|ash|ksh|mksh|zsh|fish|csh|tcsh)$/.test(head)) return gatkShellWrites(words, env, child);
  if (["pnpm", "npm", "npx", "pnpx", "yarn", "bun", "bunx"].includes(head)) return gatkJsRunnerWrites(words, env, child);
  if (head === "eval") { const rest = words[1] === "--" ? words.slice(2) : words.slice(1); return rest.length ? gatkCallWrites(rest.join(" "), child) : []; }
  if (head === "mise") return gatkMiseWrites(words, env, child); if (head === "parallel") return gatkParallelWrites(words, env, child);
  if (Object.hasOwn(GATK_RUNNERS, head)) return gatkRunnerWrites(words, env, child); if (Object.hasOwn(GATK_LAUNCHERS, head)) return gatkLauncherWrites(words, env, child);
  if (head === "su" || head === "sg" || head === "runuser" || Object.hasOwn(GATK_SESSION, head)) return gatkSessionWrites(words, env, child);
  if (Object.hasOwn(GATK_TRACE, head)) return gatkTraceWrites(words, env, child); if (Object.hasOwn(GATK_DELEGATING, head)) return gatkDelegatingWrites(words, env, child);
  if (!/^gatk(\.exe)?$/i.test(head)) return [];
  const args = words.slice(1).map((arg, i) => i < 8 ? expandOrKeep(arg, env) : arg);
  let at = 0;
  while (at < args.length) {
    const arg = args[at]!;
    if (arg === "--dry-run") return [];
    if (arg === "--debug-suspend") { at++; continue; }
    if (/^--(java-options|debug-port|spark-runner|spark-submit-command)(=|$)/.test(arg)) {
      at += arg.includes("=") ? 1 : 2;
      continue;
    }
    break;
  }
  const tool = args[at] === undefined ? undefined : expandVars(args[at]!, env);
  if (!tool || tool.startsWith("-")) return [];
  const spec = GATK[tool];
  if (!spec) return [];
  const out = spec.split(" ");
  const rest = args.slice(at + 1).map((arg) => expandOrKeep(arg, env));
  if (rest.slice(0, rest.indexOf("--") === -1 ? rest.length : rest.indexOf("--")).some((arg) => /^-{1,2}(?:h|help|version|showHidden)(?:=(?!false$).*)?$/.test(arg))) return [];
  const targets: string[] = [];
  const implicit: Record<string, string[]> = { IndexFeatureFile: ["I", "input", "F", "feature-file"], BuildBamIndex: ["I", "INPUT", "input"], CreateSequenceDictionary: ["R", "REFERENCE", "reference"] };
  const watch = [...(implicit[tool] ?? []), "CREATE_INDEX", "create-output-variant-index", "OVI", "create-output-bam-index", "OBI", "create-output-variant-md5", "OVM", "create-output-bam-md5", "OBM", "CREATE_MD5_FILE"];
  const seen = new Map<string, string | undefined>(); let explicitOutput = false;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (arg === "--") break;
    const bare = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(arg);
    if (!bare && (!arg.startsWith("-") || arg === "-")) continue;
    const eq = arg.indexOf("=");
    const name = bare ? bare[1]! : (eq === -1 ? arg : arg.slice(0, eq)).replace(/^--?/, "");
    let target: string | undefined;
    let countedFlag = out.includes(name);
    if (out.includes(name) || watch.includes(name)) {
      const next = rest[i + 1];
      target = bare ? bare[2] : eq === -1 ? (next !== undefined && (!next.startsWith("-") || (/^-[^-]/.test(next) && /[/.]/.test(next)) || (/^-[a-z][\w-]*$/.test(next) && !out.includes(next.slice(1)))) ? next : undefined) : arg.slice(eq + 1);
    } else if (!bare && !arg.startsWith("--") && name.length > 1 && out.includes(name[0]!) && name[0] === name[0]!.toUpperCase() && !/^[A-Z0-9_]+$/.test(name.slice(1))) {
      target = arg.slice(2);
      countedFlag = true;
    } else {
      continue;
    }
    if (["O", "output", "OUTPUT"].includes(name) || (countedFlag && !out.includes(name) && name[0] === "O")) explicitOutput = true;
    if (watch.includes(name)) seen.set(name, target);
    if (!countedFlag) continue;
    const counted = gatkTarget(target);
    if (counted === undefined) continue;
    targets.push(counted);
  }
  gatkSecondary(targets, seen, tool, explicitOutput);
  return [...new Set(targets.flatMap((target) => { const expanded = expandTilde(target, env); return expanded === undefined || expanded.path === "" ? [] : [expanded.shell && !path.isAbsolute(expanded.path) ? target : expanded.path]; }))];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  let noexec = false;
  const stack: boolean[] = [];
  let depth = 0;
  return segments(line, cwd).flatMap(({ words, raw, dir, dirKnown, writes, depth: segmentDepth, noexec: segmentNoexec, home, homeKnown, homeExported, cdpath, cdpathKnown, cdpathExported, oldpwd, oldpwdKnown, oldpwdExported, pwd, pwdKnown, vars }) => {
    const segmentEnv: ShellEnv = { home: { value: home ?? undefined, known: homeKnown ?? true, exported: homeExported ?? false }, cdpath: { value: cdpath ?? undefined, known: cdpathKnown ?? true, exported: cdpathExported ?? false }, oldpwd: { value: oldpwd ?? undefined, known: oldpwdKnown ?? false, exported: oldpwdExported ?? false }, pwd: { value: pwd ?? undefined, known: pwdKnown ?? true, exported: true }, here: dir, vars: Object.fromEntries(Object.entries(vars ?? {}).map(([name, state]) => [name, { value: state.value ?? undefined, known: state.known, exported: state.exported }])) };
    while (depth < segmentDepth) { stack.push(noexec); depth++; }
    while (depth > segmentDepth) { noexec = stack.pop()!; depth--; }
    const here = dir;
    const [rawVerb, ...rawRest] = words;
    const verb = rawVerb === undefined ? undefined : expandVars(rawVerb, segmentEnv);
    const rest = rawRest.map((word) => expandOrKeep(word, segmentEnv));
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const base = [...writes, ...(edits ? rest.filter((word) => word !== "" && !word.startsWith("-")) : [])].filter(Boolean)
      .flatMap((target) => { const value = expandVars(target, segmentEnv); if (value === undefined) return []; const expanded = expandTilde(value, segmentEnv); return expanded === undefined || expanded.path === "" ? [] : [path.resolve(here, expanded.path)]; });
    const setState = gatkSetNoexec(raw, segmentNoexec);
    if (setState !== undefined) { noexec = setState; return base; }
    if (segmentNoexec) return [];
    const counted = [...new Set(gatkWrites(raw, segmentEnv).filter(Boolean).filter((target) => dirKnown || path.isAbsolute(target)).map((target) => path.resolve(here, target)))].filter((target) => !base.includes(target));
    return [...base, ...counted];
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [rawVerb, ...rawRest], dir, home, homeKnown, oldpwd, oldpwdKnown, pwd, pwdKnown, vars }) => {
    const segmentEnv: ShellEnv = { home: { value: home ?? undefined, known: homeKnown ?? true, exported: false }, cdpath: unsetVar(), oldpwd: { value: oldpwd ?? undefined, known: oldpwdKnown ?? false, exported: false }, pwd: { value: pwd ?? undefined, known: pwdKnown ?? true, exported: true }, here: dir, vars: Object.fromEntries(Object.entries(vars ?? {}).map(([name, state]) => [name, { value: state.value ?? undefined, known: state.known, exported: state.exported }])) };
    const verb = rawVerb === undefined ? undefined : expandVars(rawVerb, segmentEnv);
    let base = dir, args = rawRest.map((word) => expandOrKeep(word, segmentEnv));
    if (verb === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1)) if (args[0] === "-C" && args[1]) { const value = expandVars(args[1], segmentEnv); const expanded = value === undefined ? undefined : expandTilde(value, segmentEnv); if (expanded !== undefined && expanded.path !== "") base = path.resolve(base, expanded.path); }
      if (args[0] !== "rm") return [];
      args = args.slice(1);
    } else if (verb !== "rm" && verb !== "unlink") return [];
    return args.filter((word) => !word.startsWith("-")).flatMap((target) => { const value = expandVars(target, segmentEnv); if (value === undefined) return []; const expanded = expandTilde(value, segmentEnv); return expanded === undefined || expanded.path === "" ? [] : [path.resolve(base, expanded.path)]; });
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
