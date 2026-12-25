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
export interface Segment { words: string[]; raw: string[]; dir: string; dirKnown: boolean; writes: string[]; cdpath?: string; cdpathKnown?: boolean; home?: string | null; homeKnown?: boolean; homeExported?: boolean; oldpwd?: string | null; oldpwdKnown?: boolean; oldpwdExported?: boolean; pwd?: string | null; pwdKnown?: boolean; vars?: Record<string, { value: string | null; known: boolean; exported: boolean }> }


type VarState = { value: string | undefined; known: boolean; exported: boolean };

const expandVar = (value: string, atStart: boolean, colon: boolean, homeBase?: string | null): string | undefined => {
  if (/[$`*?{}[\]]/.test(value) || (colon ? /(?:^|:)~[^/:]/ : /^~[^/]/).test(value)) return undefined;
  const base = homeBase === undefined ? os.homedir() : homeBase;
  if (base === null && (colon ? /(?:^|:)~(?=$|\/|:)/ : /^~(?=$|\/)/).test(value)) return undefined;
  if (!colon) return atStart ? value.replace(/^~(?=$|\/)/, base ?? "") : value;
  return value.replace(atStart ? /(^|:)~(?=$|\/|$|:)/g : /(:)~(?=$|\/|$|:)/g, `$1${base ?? ""}`);
};

const homeBaseOf = (home?: VarState): string | null | undefined =>
  home === undefined ? undefined : !home.known ? null : home.value ?? os.homedir();

const setVar = (state: VarState, value: string | undefined, name: string, home?: VarState): void => {
  if (value === undefined) { state.value = undefined; state.known = true; state.exported = false; return; }
  const expanded = expandVar(value, true, name === "CDPATH", homeBaseOf(home));
  if (expanded === undefined) { state.value = undefined; state.known = false; }
  else { state.value = expanded; state.known = true; }
};

const applyVarAssign = (state: VarState, word: string, name: string, home?: VarState): boolean => {
  const found = new RegExp(`^${name}(\\+?)=(.*)$`).exec(word);
  if (!found) return false;
  if (found[1] === "+") {
    if (!state.known) return true;
    const rest = expandVar(found[2]!, false, name === "CDPATH", homeBaseOf(home));
    if (rest === undefined) { state.value = undefined; state.known = false; }
    else state.value = (state.value ?? "") + rest;
    return true;
  }
  setVar(state, found[2]!, name, home);
  return true;
};

const assignVar = (raw: string[], state: VarState, name: string, home?: VarState): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  if (at === raw.length) { for (const word of assigns) applyVarAssign(state, word, name, home); return; }
  if (assigns.length) return;
  for (;;) {
    const head = path.basename(raw[at] ?? "");
    if (head === "builtin") { at++; while (raw[at] === "--") at++; }
    else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
    else if (head === "time") { at++; while (raw[at] === "-p") at++; continue; }
    else break;
  }
  const verb = raw[at] ?? "";
  if (!["export", "declare", "typeset", "readonly", "unset", "printf"].includes(verb)) return;
  const args = raw.slice(at + 1);
  if (verb === "unset") {
    if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
    if (args.filter((word) => word !== "--" && !/^-[a-zA-Z]+$/.test(word)).includes(name)) setVar(state, undefined, name);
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
      else if (kind === "s") value += rest[next++] ?? "";
      else readable = false;
    }
    if (readable) setVar(state, value, name, home);
    else { state.value = undefined; state.known = false; }
    return;
  }
  const unexport = verb === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  if (args.some((word) => /^[+-][a-zA-Z]*[rpaA]/.test(word)) && verb !== "readonly") return;
  for (const word of args) applyVarAssign(state, word, name, home);
  const names = args.filter((word) => word !== "--" && !/^[+-][a-zA-Z]+$/.test(word) && !/^[A-Za-z_]\w*\+?=/.test(word));
  if (verb === "export" && (names.includes(name) || args.some((word) => new RegExp(`^${name}\\+?=`).test(word)))) state.exported = !unexport;
  if ((verb === "declare" || verb === "typeset") && args.some((word) => /^-[a-zA-Z]*x/.test(word))) state.exported = true;
  if ((verb === "declare" || verb === "typeset") && args.some((word) => /^\+[a-zA-Z]*x/.test(word))) state.exported = false;
};

type VarMap = Map<string, VarState>;
const SPECIAL_VARS = ["HOME", "CDPATH", "OLDPWD", "PWD"];
const cloneVars = (vars: VarMap): VarMap => new Map([...vars].map(([name, state]) => [name, { ...state }]));
const varsRecord = (vars: VarMap) => Object.fromEntries([...vars].map(([name, state]) => [name, { value: state.value ?? null, known: state.known, exported: state.exported }]));
const varsFromRecord = (record?: Record<string, { value: string | null; known: boolean; exported: boolean }>): VarMap =>
  new Map(Object.entries(record ?? {}).map(([name, state]) => [name, { value: state.value ?? undefined, known: state.known, exported: state.exported }]));
const exportedVars = (vars: VarMap): VarMap => new Map([...vars].map(([name, state]) => [name, state.exported ? { ...state } : { value: undefined, known: true, exported: false }]));

const expandVars = (value: string, vars: VarMap, special: Record<string, VarState | undefined> = {}): string | undefined => {
  if (/`|\$\(/.test(value)) return undefined;
  const pattern = /\$\{([A-Za-z_]\w*)(:-|-|:\+|\+)?([^}]*)\}|\$([A-Za-z_]\w*)/g;
  if (value.replace(pattern, "").includes("$")) return undefined;
  let ok = true;
  const out = value.replace(pattern, (_whole, braced: string, op: string | undefined, word: string, plain: string) => {
    const name = braced ?? plain;
    const state = vars.get(name) ?? special[name];
    if (!state || !state.known) { ok = false; return ""; }
    if (op === undefined) return state.value ?? "";
    const empty = state.value === undefined || state.value === "";
    const useWord = op === ":-" ? empty : op === "-" ? state.value === undefined : op === ":+" ? !empty : state.value !== undefined;
    if (!useWord) return op === ":+" || op === "+" ? "" : state.value ?? "";
    const expanded = expandVars(word, vars, special);
    if (expanded === undefined) { ok = false; return ""; }
    return expanded;
  });
  return ok ? out : undefined;
};

const expandAssignValue = (raw: string, vars: VarMap, special: Record<string, VarState | undefined>): string | undefined => {
  if (/[\s{}]/.test(raw.replace(/\$\{[^}]*\}/g, ""))) return undefined;
  if (/(?:^|:)~(?:[^/:+-]|[+-][^/:])/.test(raw)) return undefined;
  let ok = true;
  const tilded = raw.replace(/(^|:)(~[+-]?)(?=$|\/|$|:)/g, (_whole, lead: string, tilde: string) => {
    const state = tilde === "~" ? special.HOME : tilde === "~-" ? special.OLDPWD : special.PWD;
    if (state && !state.known) { ok = false; return lead; }
    const base = tilde === "~" ? state?.value ?? os.homedir() : tilde === "~-" ? state?.value ?? "~-" : state?.value ?? "";
    return lead + base;
  });
  if (!ok) return undefined;
  const expanded = expandVars(tilded, vars, special);
  return expanded === undefined || /\s/.test(expanded) ? undefined : expanded;
};

const applyGeneralAssign = (target: VarMap, word: string, lookup: VarMap, special: Record<string, VarState | undefined>): boolean => {
  const found = /^([A-Za-z_]\w*)(\+?)=(.*)$/.exec(word);
  if (!found || SPECIAL_VARS.includes(found[1]!)) return false;
  const name = found[1]!;
  const prior = target.get(name);
  const expanded = expandAssignValue(found[3]!, lookup, special);
  if (found[2] === "+") {
    if (prior && !prior.known) return true;
    const base = prior?.value ?? lookup.get(name)?.value ?? "";
    target.set(name, expanded === undefined ? { value: undefined, known: false, exported: prior?.exported ?? false }
      : { value: base + expanded, known: true, exported: prior?.exported ?? false });
    return true;
  }
  target.set(name, expanded === undefined ? { value: undefined, known: false, exported: prior?.exported ?? false }
    : { value: expanded, known: true, exported: prior?.exported ?? false });
  return true;
};

const expandAssignWord = (word: string, vars: VarMap, special: Record<string, VarState | undefined>): string => {
  const found = /^(HOME|CDPATH|OLDPWD|PWD)(\+?)=(.*)$/.exec(word);
  if (!found) return word;
  const expanded = expandAssignValue(found[3]!, vars, special);
  return expanded === undefined ? word : `${found[1]}${found[2]}=${expanded}`;
};

const assignSegmentVars = (raw: string[], vars: VarMap, states: Record<string, VarState>, special: () => Record<string, VarState | undefined>): void => {
  let at = 0;
  while (["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const assigns: string[] = [];
  while (/^[A-Za-z_]\w*\+?=/.test(raw[at] ?? "")) assigns.push(raw[at++]!);
  const applyOne = (word: string) => {
    const name = /^([A-Za-z_]\w*)\+?=/.exec(word)?.[1] ?? "";
    if (SPECIAL_VARS.includes(name)) applyVarAssign(states[name]!, expandAssignWord(word, vars, special()), name, states.HOME);
    else applyGeneralAssign(vars, word, vars, special());
  };
  if (at === raw.length) { for (const word of assigns) applyOne(word); return; }
  if (assigns.length) return;
  for (;;) {
    const head = path.basename(raw[at] ?? "");
    if (head === "builtin") { at++; while (raw[at] === "--") at++; }
    else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
    else if (head === "time") { at++; while (raw[at] === "-p") at++; continue; }
    else break;
  }
  const verb = raw[at] ?? "";
  if (!["export", "declare", "typeset", "readonly", "local", "unset", "printf"].includes(verb)) return;
  const args = raw.slice(at + 1);
  if (verb === "unset" || verb === "printf") {
    for (const name of SPECIAL_VARS) assignVar(raw, states[name]!, name, states.HOME);
    if (verb === "unset") {
      if (args.some((word) => /^-[a-zA-Z]*[fn]/.test(word))) return;
      for (const name of args.filter((word) => word !== "--" && !/^-[a-zA-Z]+$/.test(word)))
        if (!SPECIAL_VARS.includes(name)) vars.set(name, { value: undefined, known: true, exported: false });
      return;
    }
    let target: string | undefined, rest: string[] = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-v") { target = args[i + 1]; rest = args.slice(i + 2); break; }
      if (/^-v./.test(args[i]!)) { target = args[i]!.slice(2); rest = args.slice(i + 1); break; }
      if (args[i] === "--" || !args[i]!.startsWith("-")) break;
    }
    if (!target || SPECIAL_VARS.includes(target) || rest.length === 0) return;
    const expanded = rest.map((word) => expandVars(word, vars, special()));
    let value = "", next = 1, readable = expanded.every((word) => word !== undefined);
    for (let i = 0; readable && i < (expanded[0] ?? "").length; i++) {
      if (expanded[0]![i] !== "%") { value += expanded[0]![i]; continue; }
      const kind = expanded[0]![++i];
      if (kind === "%") value += "%";
      else if (kind === "s") value += expanded[next++] ?? "";
      else readable = false;
    }
    const prior = vars.get(target);
    vars.set(target, readable && !/\s/.test(value) ? { value, known: true, exported: prior?.exported ?? false }
      : { value: undefined, known: false, exported: prior?.exported ?? false });
    return;
  }
  const unexport = verb === "export" && args.some((word) => /^-[a-zA-Z]*n/.test(word));
  const declareExport = (verb === "declare" || verb === "typeset") && args.some((word) => /^-[a-zA-Z]*x/.test(word));
  const declareUnexport = (verb === "declare" || verb === "typeset") && args.some((word) => /^\+[a-zA-Z]*x/.test(word));
  const array = args.some((word) => /^[+-][a-zA-Z]*[aA]/.test(word));
  for (const word of args) {
    if (/^[A-Za-z_]\w*\+?=/.test(word)) {
      const name = /^([A-Za-z_]\w*)/.exec(word)![1]!;
      if (array && !SPECIAL_VARS.includes(name)) vars.set(name, { value: undefined, known: false, exported: vars.get(name)?.exported ?? false });
      else applyOne(word);
      const state = SPECIAL_VARS.includes(name) ? states[name] : vars.get(name);
      if (state && verb === "export") state.exported = !unexport;
      if (state && declareExport) state.exported = true;
      if (state && declareUnexport) state.exported = false;
    } else if (/^[A-Za-z_]\w*$/.test(word)) {
      if (SPECIAL_VARS.includes(word)) {
        if (verb === "export") states[word]!.exported = !unexport;
        if (declareExport) states[word]!.exported = true;
        if (declareUnexport) states[word]!.exported = false;
      } else if (verb === "export" || declareExport || declareUnexport) {
        const prior = vars.get(word);
        vars.set(word, { value: prior?.value, known: prior?.known ?? false, exported: verb === "export" ? !unexport : declareExport });
      } else if (verb === "local" && !vars.has(word)) vars.set(word, { value: undefined, known: true, exported: false });
    }
  }
};

const cdpathTarget = (operand: string, dir: string, state: VarState): { dir: string; known: boolean } | undefined => {
  if (!operand || operand === "." || operand === ".." || operand.startsWith("/") || operand.startsWith("./") || operand.startsWith("../") || operand.startsWith("~") || /[$`*?{}[\]]/.test(operand)) return undefined;
  if (!state.known) return { dir, known: false };
  if (!state.value) return undefined;
  const candidates = [...new Set(state.value.split(":").map((entry) => entry === "" || entry === "." ? path.resolve(dir, operand) : path.resolve(dir, entry, operand)))];
  return candidates.length === 1 ? { dir: candidates[0]!, known: true } : { dir, known: false };
};

const expandHome = (operand: string, state: VarState): string | undefined => {
  if (!state.known) return undefined;
  const home = state.value === undefined ? os.homedir() : state.value;
  return operand === "~" ? home : home + operand.slice(1);
};

const tildeDir = (operand: string, dir: string, dirKnown: boolean, oldpwd: VarState, pwd: VarState): { dir: string; known: boolean } | undefined | null => {
  if (operand !== "~-" && !operand.startsWith("~-/") && operand !== "~+" && !operand.startsWith("~+/")) return null;
  if (operand.startsWith("~-")) {
    if (!oldpwd.known) return { dir, known: false };
    const expanded = (oldpwd.value ?? "~-") + operand.slice(2);
    if (expanded === "") return undefined;
    return { dir: path.resolve(dir, expanded), known: path.isAbsolute(expanded) || dirKnown };
  }
  if (!pwd.known) return { dir, known: false };
  const expanded = (pwd.value ?? dir) + operand.slice(2);
  if (expanded === "") return undefined;
  return { dir: path.resolve(dir, expanded), known: pwd.value === undefined ? dirKnown : path.isAbsolute(expanded) || dirKnown };
};

const dirOperand = (operand: string, dir: string, dirKnown: boolean, cdpath: VarState, home: VarState, oldpwd: VarState, pwd: VarState): { dir: string; known: boolean } | undefined => {
  const viaTilde = tildeDir(operand, dir, dirKnown, oldpwd, pwd);
  if (viaTilde !== null) return viaTilde;
  const viaCdpath = cdpathTarget(operand, dir, cdpath);
  if (viaCdpath) return { dir: viaCdpath.dir, known: viaCdpath.known && dirKnown };
  if (operand === "~" || operand.startsWith("~/")) {
    const expanded = expandHome(operand, home);
    if (expanded === undefined) return { dir, known: false };
    if (expanded === "") return undefined;
    return { dir: path.resolve(dir, expanded), known: path.isAbsolute(expanded) || dirKnown };
  }
  if (/[$`*?{}[\]]/.test(operand) || /^~[^/]/.test(operand)) return { dir, known: false };
  return { dir: path.resolve(dir, operand), known: true };
};

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string, inherited?: { value: string; known: boolean; home?: string | null; homeKnown?: boolean; oldpwd?: string | null; oldpwdKnown?: boolean; vars?: Record<string, { value: string | null; known: boolean; exported: boolean }> }): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, heredocs: string[] = [];
  let dirKnown = true;
  const oldpwd: VarState = inherited ? { value: inherited.oldpwd ?? undefined, known: inherited.oldpwdKnown ?? true, exported: true }
    : { value: undefined, known: false, exported: true };
  const pwd: VarState = { value: undefined, known: true, exported: true };
  let inPipeline = false;
  const cdpath: VarState = inherited ? { value: inherited.value, known: inherited.known, exported: true }
    : { value: process.env.CDPATH, known: expandVar(process.env.CDPATH ?? "", true, true) !== undefined, exported: process.env.CDPATH !== undefined };
  const home: VarState = inherited ? { value: inherited.home ?? undefined, known: inherited.homeKnown ?? true, exported: true }
    : { value: process.env.HOME, known: expandVar(process.env.HOME ?? "", true, false) !== undefined, exported: process.env.HOME !== undefined };
  let vars: VarMap = varsFromRecord(inherited?.vars);
  const specialVars = (): Record<string, VarState> => ({ HOME: { value: home.value ?? "", known: home.known, exported: home.exported },
    OLDPWD: { value: oldpwd.value ?? "", known: oldpwd.known, exported: oldpwd.exported },
    PWD: { value: pwd.value ?? dir, known: pwd.known, exported: true }, CDPATH: { value: cdpath.value ?? "", known: cdpath.known, exported: cdpath.exported } });
  const subshells: Array<{ dir: string; dirKnown: boolean; pushed: Array<{ dir: string; dirKnown: boolean }>; oldpwd: VarState; pwd: VarState; cdpath: VarState; home: VarState; vars: VarMap }> = [];
  const pushed: Array<{ dir: string; dirKnown: boolean }> = [];
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else words.push(word);
    }
    word = ""; quoted = false;
  };
  const endSegment = (terminator?: string) => {
    endWord();
    const snapshot = { dir, dirKnown, pushed: pushed.slice(), oldpwd: { ...oldpwd }, pwd: { ...pwd }, cdpath: { ...cdpath }, home: { ...home }, vars: cloneVars(vars) };
    const raw = words;
    words = simple(words);
    if (raw.length || writes.length) out.push({ words, raw, dir, dirKnown, writes, ...(cdpath.exported ? { cdpath: cdpath.value ?? "", cdpathKnown: cdpath.known } : {}), home: home.value ?? null, homeKnown: home.known, homeExported: home.exported, oldpwd: oldpwd.value ?? null, oldpwdKnown: oldpwd.known, oldpwdExported: oldpwd.exported, pwd: pwd.value ?? null, pwdKnown: pwd.known, vars: varsRecord(vars) });
    let plainAt = 0;
    while (/^[A-Za-z_]\w*=/.test(raw[plainAt] ?? "") || ["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[plainAt] ?? "")) plainAt++;
    for (;;) {
      const head = path.basename(raw[plainAt] ?? "");
      if (head === "builtin") { plainAt++; while (raw[plainAt] === "--") plainAt++; }
      else if (head === "command") { plainAt++; if (raw[plainAt] === "-p") plainAt++; while (raw[plainAt] === "--") plainAt++; }
      else if (head === "time") { plainAt++; while (raw[plainAt] === "-p") plainAt++; continue; }
      else break;
    }
    const prefixCdpath: VarState = { ...cdpath };
    const prefixHome: VarState = { ...home };
    const prefixOldpwd: VarState = { ...oldpwd };
    const prefixPwd: VarState = { ...pwd };
    for (const word of raw.slice(0, plainAt)) { const expanded = expandAssignWord(word, vars, specialVars()); applyVarAssign(prefixCdpath, expanded, "CDPATH", home); applyVarAssign(prefixHome, expanded, "HOME", home); applyVarAssign(prefixOldpwd, expanded, "OLDPWD", home); applyVarAssign(prefixPwd, expanded, "PWD", home); }
    const plainVerb = expandVars(raw[plainAt] ?? "", vars, specialVars()) ?? raw[plainAt] ?? "";
    const plain = ["cd", "pushd", "popd"].includes(plainVerb);
    if (!plain) assignSegmentVars(raw, vars, { CDPATH: cdpath, HOME: home, OLDPWD: oldpwd, PWD: pwd }, specialVars);
    const remember = (exported = oldpwd.exported) => { oldpwd.value = dir; oldpwd.known = dirKnown; oldpwd.exported = exported; };
    const moved = () => { pwd.value = undefined; pwd.known = true; };
    const dirVerb = plain ? plainVerb : "";
    const dirArgs = plain ? raw.slice(plainAt + 1) : [];
    if (plain && dirVerb === "cd") {
      let operand: string | undefined;
      for (let at = 0; at < dirArgs.length; at++) {
        if (dirArgs[at] === "--") { operand = dirArgs[at + 1]; break; }
        if (/^-[LPe@]+$/.test(dirArgs[at]!)) continue;
        operand = dirArgs[at];
        break;
      }
      if (operand !== undefined) operand = expandVars(operand, vars, specialVars()) ?? operand;
      if (operand === "-") {
        if (prefixOldpwd.known && prefixOldpwd.value) {
          const back = path.resolve(dir, prefixOldpwd.value), backKnown = path.isAbsolute(prefixOldpwd.value) || dirKnown;
          remember(prefixOldpwd.exported); dir = back; dirKnown = backKnown; moved();
        } else if (prefixOldpwd.known && prefixOldpwd.value === "") remember(prefixOldpwd.exported);
        else if (!prefixOldpwd.known) { remember(prefixOldpwd.exported); dirKnown = false; moved(); }
      } else if (operand !== "--help" && operand !== "--version") {
        const target = operand === undefined
          ? !prefixHome.known ? { dir, known: false } : prefixHome.value ? { dir: path.resolve(dir, prefixHome.value), known: path.isAbsolute(prefixHome.value) || dirKnown } : undefined
          : dirOperand(operand, dir, dirKnown, prefixCdpath, prefixHome, prefixOldpwd, prefixPwd);
        if (target) { remember(); dir = target.dir; dirKnown = target.known; moved(); }
      }
    } else if (plain && dirVerb === "pushd") {
      const rest = dirArgs.filter((word) => word !== "--");
      const noMove = rest.includes("-n");
      const foundOperand = rest.find((word) => word !== "-n");
      const operand = foundOperand === undefined ? undefined : expandVars(foundOperand, vars, specialVars()) ?? foundOperand;
      if (operand !== "--help" && operand !== "--version" && operand === undefined) {
        if (!noMove) {
          const top = pushed[pushed.length - 1];
          if (top) { remember(); pushed[pushed.length - 1] = { dir, dirKnown }; dir = top.dir; dirKnown = top.dirKnown; moved(); }
        }
      } else if (operand !== "--help" && operand !== "--version" && /^[+-]\d+$/.test(operand)) {
        const stack = [{ dir, dirKnown }, ...pushed.slice().reverse()];
        const index = operand[0] === "+" ? Number(operand.slice(1)) : stack.length - 1 - Number(operand.slice(1));
        if (index >= 0 && index < stack.length) {
          const rotated = [...stack.slice(index), ...stack.slice(0, index)];
          if (!noMove) {
            remember();
            dir = rotated[0]!.dir; dirKnown = rotated[0]!.dirKnown; moved();
          }
          pushed.length = 0;
          pushed.push(...rotated.slice(1).reverse());
        }
      } else if (operand !== "--help" && operand !== "--version" && noMove) {
        if (operand === "-") pushed.push(prefixOldpwd.known && prefixOldpwd.value
          ? { dir: path.resolve(dir, prefixOldpwd.value), dirKnown: path.isAbsolute(prefixOldpwd.value) || dirKnown }
          : prefixOldpwd.known ? { dir: path.resolve(dir, "-"), dirKnown } : { dir, dirKnown: false });
        else {
          const target = dirOperand(operand, dir, dirKnown, prefixCdpath, prefixHome, prefixOldpwd, prefixPwd);
          pushed.push(target ? { dir: target.dir, dirKnown: target.known } : { dir, dirKnown: false });
        }
      } else if (operand === "-") {
        if (prefixOldpwd.known && prefixOldpwd.value) {
          pushed.push({ dir, dirKnown });
          const back = path.resolve(dir, prefixOldpwd.value), backKnown = path.isAbsolute(prefixOldpwd.value) || dirKnown;
          remember(prefixOldpwd.exported); dir = back; dirKnown = backKnown; moved();
        } else if (prefixOldpwd.known && prefixOldpwd.value === "") { pushed.push({ dir, dirKnown }); remember(prefixOldpwd.exported); }
        else if (!prefixOldpwd.known) { pushed.push({ dir, dirKnown }); remember(prefixOldpwd.exported); dirKnown = false; moved(); }
      } else if (operand !== "--help" && operand !== "--version") {
        pushed.push({ dir, dirKnown });
        remember();
        const target = dirOperand(operand, dir, dirKnown, prefixCdpath, prefixHome, prefixOldpwd, prefixPwd);
        if (target) { dir = target.dir; dirKnown = target.known; moved(); } else dirKnown = false;
      }
    } else if (plain && dirVerb === "popd") {
      const rest = dirArgs.filter((word) => word !== "--");
      const noMove = rest.includes("-n");
      const foundOperand = rest.find((word) => word !== "-n");
      const operand = foundOperand === undefined ? undefined : expandVars(foundOperand, vars, specialVars()) ?? foundOperand;
      if (operand !== "--help" && operand !== "--version" && operand !== undefined && /^[+-]\d+$/.test(operand)) {
        const stack = [{ dir, dirKnown }, ...pushed.slice().reverse()];
        const index = operand[0] === "+" ? Number(operand.slice(1)) : stack.length - 1 - Number(operand.slice(1));
        if (index >= 0 && index < stack.length && stack.length > 1) {
          stack.splice(index, 1);
          if (!noMove && index === 0) remember();
          if (!noMove) { dir = stack[0]!.dir; dirKnown = stack[0]!.dirKnown; moved(); }
          pushed.length = 0;
          pushed.push(...(noMove ? stack : stack.slice(1)).reverse());
          if (noMove) pushed.pop();
        }
      } else if (operand !== "--help" && operand !== "--version" && pushed.length) {
        const top = pushed.pop()!;
        if (!noMove) { remember(); dir = top.dir; dirKnown = top.dirKnown; moved(); }
      }
    }
    if (inPipeline || terminator === "|" || terminator === "&") {
      dir = snapshot.dir; dirKnown = snapshot.dirKnown;
      pushed.length = 0; pushed.push(...snapshot.pushed);
      Object.assign(oldpwd, snapshot.oldpwd); Object.assign(pwd, snapshot.pwd);
      Object.assign(cdpath, snapshot.cdpath); Object.assign(home, snapshot.home); vars = snapshot.vars;
    }
    inPipeline = terminator === "|";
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
      const pipe = c === "|" && command[i + 1] !== "|";
      const background = c === "&" && command[i + 1] !== "&";
      endSegment(pipe ? "|" : background ? "&" : undefined);
      if (c === "&" && command[i + 1] === "&") i++;
      if (c === "|" && (command[i + 1] === "|" || command[i + 1] === "&")) i++;
      if (c === "\n" && heredocs.length) {
        for (const tag of heredocs) i = endOfHeredoc(command, i + 1, tag);
        heredocs = [];
      }
      continue;
    }
    if (c === "(" && word === "" && !quoted) { endSegment(); subshells.push({ dir, dirKnown, pushed: pushed.slice(), oldpwd: { ...oldpwd }, pwd: { ...pwd }, cdpath: { ...cdpath }, home: { ...home }, vars: cloneVars(vars) }); continue; }
    if (c === ")" && subshells.length) {
      endSegment();
      const back = subshells.pop()!;
      dir = back.dir; dirKnown = back.dirKnown;
      Object.assign(oldpwd, back.oldpwd); Object.assign(pwd, back.pwd);
      cdpath.value = back.cdpath.value; cdpath.known = back.cdpath.known; cdpath.exported = back.cdpath.exported;
      home.value = back.home.value; home.known = back.home.known; home.exported = back.home.exported; vars = back.vars;
      pushed.length = 0; pushed.push(...back.pushed);
      continue;
    }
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

const DOWNLOAD: Record<string, { long: Record<string, string | null>; short: Record<string, string | null> }> = {
  curl: {
    long: {
      output: "output", "remote-name": "remote", "remote-name-all": "remoteAll", "remote-header-name": "remoteHeader",
      "output-dir": "outputDir", "cookie-jar": "side", "dump-header": "side", trace: "side", "trace-ascii": "side",
      "etag-save": "side", libcurl: "side", stderr: "side", url: "url", help: "query", version: "query", manual: "query",
      head: "head", "create-dirs": null, fail: null, "fail-early": null, location: null, silent: null, "show-error": null,
      insecure: null, globoff: null, get: null, include: null, "junk-session-cookies": null, list: null, "list-only": null,
      netrc: null, "no-buffer": null, proxytunnel: null, "remote-time": null, "use-ascii": null, append: null, ipv4: null,
      ipv6: null, "http1.0": null, "http1.1": null, http2: null, "http2-prior-knowledge": null, http3: null,
      "tlsv1.2": null, "tlsv1.3": null, ssl: null, "ssl-reqd": null, compressed: null, "compressed-ssh": null, next: "next",
      config: "config", data: "value", "data-ascii": "value", "data-binary": "value", "data-raw": "value", "data-urlencode": "value",
      header: "value", user: "value", proxy: "value", "proxy-user": "value", request: "value", form: "value", "form-string": "value",
      "upload-file": "value", referer: "value", "user-agent": "value", cookie: "value", cert: "value", key: "value", cacert: "value",
      capath: "value", "max-time": "value", "connect-timeout": "value", retry: "value", "retry-delay": "value", range: "value",
      "write-out": "value", "continue-at": "value", "speed-time": "value", "speed-limit": "value", "time-cond": "value",
      "ftp-port": "value", quote: "value", "telnet-option": "value", interface: "value", "local-port": "value", resolve: "value",
      "connect-to": "value", "dns-servers": "value", "limit-rate": "value", "max-filesize": "value", "max-redirs": "value",
      "oauth2-bearer": "value", "aws-sigv4": "value", "proxy-header": "value", "cert-type": "value", "key-type": "value",
      "pass": "value", engine: "value", ciphers: "value", "tls-max": "value", "alt-svc": "side", hsts: "side",
      parallel: null, "parallel-immediate": null, "fail-with-body": null, "path-as-is": null, raw: null, anyauth: null,
      basic: null, digest: null, negotiate: null, ntlm: null, "http0.9": null, "tcp-nodelay": null, "no-progress-meter": null,
      "progress-bar": null, "retry-all-errors": null, "retry-connrefused": null, "ssl-no-revoke": null, crlf: null,
      "disable-epsv": null, "ftp-create-dirs": null, "ignore-content-length": null, "netrc-optional": null, "no-alpn": null,
      "no-keepalive": null, "proxy-insecure": null, "socks5-hostname": null, "ssl-allow-beast": null, "trace-time": null,
      xattr: null, "unix-socket": "value", "abstract-unix-socket": "value", "parallel-max": "value", "netrc-file": "value",
      pinnedpubkey: "value", proto: "value", "proto-default": "value", "proto-redir": "value", pubkey: "value",
      "tls13-ciphers": "value", "trace-config": "value", variable: "value", "keepalive-time": "value", "mail-from": "value",
      "mail-rcpt": "value", preproxy: "value", "service-name": "value",
    },
    short: {
      o: "output", O: "remote", J: "remoteHeader", c: "side", D: "side", h: "query", V: "query", I: "head",
      a: null, B: null, f: null, g: null, G: null, i: null, j: null, k: null, l: null, L: null, n: null, N: null,
      p: null, q: null, R: null, s: null, S: null, v: null, "#": null, "0": null, "1": null, "2": null, "3": null,
      "4": null, "6": null, A: "value", b: "value", C: "value", d: "value", e: "value", E: "value", F: "value",
      H: "value", K: "config", m: "value", P: "value", Q: "value", r: "value", t: "value", T: "value", u: "value",
      U: "value", w: "value", x: "value", X: "value", y: "value", Y: "value", z: "value", ":": "next",
    },
  },
  wget: {
    long: {
      "output-document": "output", "output-file": "side", "append-output": "side", "directory-prefix": "prefix",
      "input-file": "input", spider: "spider", help: "query", version: "query", recursive: "recursive", mirror: "recursive",
      "page-requisites": "recursive", "no-directories": "noDirectories", "force-directories": null, "no-host-directories": null,
      quiet: null, verbose: null, "no-verbose": null, "no-clobber": null, continue: null, timestamping: null, "server-response": null,
      debug: null, background: null, "force-html": null, "adjust-extension": null, "span-hosts": null, relative: null,
      "convert-links": null, "backup-converted": null, "content-disposition": "contentDisposition", "trust-server-names": null,
      "no-check-certificate": null, "inet4-only": null, "inet6-only": null, "prefer-family": "value", tries: "value",
      timeout: "value", "dns-timeout": "value", "connect-timeout": "value", "read-timeout": "value", wait: "value",
      "waitretry": "value", quota: "value", level: "value", accept: "value", reject: "value", domains: "value",
      "exclude-domains": "value", "include-directories": "value", "exclude-directories": "value", "user-agent": "value",
      header: "value", "post-data": "value", "post-file": "value", method: "value", "body-data": "value", "body-file": "value",
      user: "value", password: "value", "http-user": "value", "http-password": "value", "ftp-user": "value", "ftp-password": "value",
      "load-cookies": "value", "save-cookies": "side", "keep-session-cookies": null, config: "config", execute: "execute",
      "limit-rate": "value", "bind-address": "value", "restrict-file-names": "value", "default-page": "value",
      "warc-file": "side", "warc-header": "value", "random-wait": null, "no-parent": null, "follow-ftp": null,
      "follow-tags": "value", "ignore-tags": "value", "ignore-length": null, "auth-no-challenge": null, "no-http-keep-alive": null,
      "no-cache": null, "no-cookies": null, "no-proxy": null, "proxy-user": "value", "proxy-password": "value",
      "use-proxy": "value", "base": "value", "cut-dirs": "value", "delete-after": "deleteAfter", "save-headers": null,
    },
    short: {
      O: "output", o: "side", a: "side", P: "prefix", i: "input", h: "query", V: "query", r: "recursive", m: "recursive",
      p: "recursive", nd: null, q: null, v: null, c: null, N: null, S: null, d: null, b: null, F: null, E: null,
      H: null, L: null, k: null, K: null, n: null, x: null, A: "value", R: "value", D: "value", I: "value", X: "value",
      U: "value", B: "value", e: "execute", t: "value", T: "value", w: "value", Q: "value", l: "value",
    },
  },
  aria2c: {
    long: {
      out: "output", dir: "prefix", "input-file": "input", log: "side", "save-session": "side", "save-cookies": "side",
      help: "query", version: "query", "dry-run": "dryRun", quiet: null, continue: null, "check-integrity": null,
      "allow-overwrite": "value", "auto-file-renaming": "value", "max-connection-per-server": "value", split: "value",
      "min-split-size": "value", "max-concurrent-downloads": "value", "max-download-limit": "value", "max-overall-download-limit": "value",
      header: "value", "user-agent": "value", referer: "value", "load-cookies": "value", "conf-path": "config",
      "check-certificate": "value", "ca-certificate": "value", certificate: "value", "private-key": "value",
      "http-user": "value", "http-passwd": "value", "ftp-user": "value", "ftp-passwd": "value", "all-proxy": "value",
      "seed-time": "value", "seed-ratio": "value", "bt-max-peers": "value", "enable-dht": "value", "listen-port": "value",
      "dht-listen-port": "value", "index-out": "value", "select-file": "value", "bt-save-metadata": "value",
      "force-save": null, "remove-control-file": null, "always-resume": "value", "max-tries": "value", timeout: "value",
      "connect-timeout": "value", "retry-wait": "value", "uri-selector": "value", "stream-piece-selector": "value",
      "piece-length": "value", "file-allocation": "value", "disk-cache": "value", "log-level": "value", console: "value",
      "summary-interval": "value", "download-result": "value", "human-readable": "value", "truncate-console-readout": "value",
    },
    short: {
      o: "output", d: "prefix", i: "input", h: "query", v: "query", q: null, c: null, V: null, Z: null, S: null,
      j: "value", s: "value", x: "value", k: "value", l: "side", u: "value", t: "value", m: "value", p: "value",
      T: "value", D: null, g: "value",
    },
  },
  axel: {
    long: {
      output: "output", "num-connections": "value", "max-speed": "value", header: "value", "user-agent": "value",
      "no-proxy": null, quiet: null, verbose: null, alternate: null, insecure: null, help: "query", version: "query",
      "ipv4": null, "ipv6": null,
    },
    short: {
      o: "output", n: "value", s: "value", H: "value", U: "value", N: null, q: null, v: null, a: null, k: null,
      h: "query", V: "query", "4": null, "6": null,
    },
  },
  "yt-dlp": {
    long: {
      output: "output", paths: "prefix", "batch-file": "input", simulate: "simulate", "get-url": "simulate", "dump-json": "simulate",
      "dump-single-json": "simulate", "list-formats": "simulate", "list-subs": "simulate", "list-thumbnails": "simulate", help: "query",
      version: "query", format: "value", "format-sort": "value", "merge-output-format": "value", "audio-format": "value",
      "audio-quality": "value", "write-thumbnail": "derived", "write-all-thumbnails": "derived", "write-info-json": "derived",
      "write-description": "derived", "write-subs": "derived", "write-auto-subs": "derived", "write-link": "derived",
      "write-url-link": "derived", "write-webloc-link": "derived", "write-desktop-link": "derived", "write-comments": "derived",
      "no-write-thumbnail": null, "no-write-info-json": null, "no-write-description": null, "no-write-subs": null,
      "no-write-auto-subs": null, "skip-download": "skipDownload", "sub-langs": "value", "sub-format": "value",
      "convert-subs": "value", "extract-audio": null, "keep-video": null, "no-playlist": null, "yes-playlist": null,
      "playlist-items": "value", "max-downloads": "value", "min-filesize": "value", "max-filesize": "value", date: "value",
      "datebefore": "value", "dateafter": "value", "match-filter": "value", "download-archive": "side", "load-info-json": "value",
      cookies: "value", "cookies-from-browser": "value", username: "value", password: "value", proxy: "value",
      "source-address": "value", "geo-bypass-country": "value", "add-header": "value", referer: "value", "user-agent": "value",
      "limit-rate": "value", retries: "value", "fragment-retries": "value", "sleep-interval": "value", "max-sleep-interval": "value",
      "external-downloader": "value", "external-downloader-args": "value", "ffmpeg-location": "value", "postprocessor-args": "value",
      "sponsorblock-mark": "value", "sponsorblock-remove": "value", quiet: null, verbose: null, "no-warnings": null,
      progress: null, "no-progress": null, "ignore-errors": null, "abort-on-error": null, "restrict-filenames": null,
      "windows-filenames": null, "no-overwrites": null, "force-overwrites": null, continue: null, "no-continue": null,
      "part": null, "no-part": null, mtime: null, "no-mtime": null, "print": "simulate", "print-to-file": "side2",
      "get-title": "simulate", "get-description": "simulate", "get-duration": "simulate", "get-thumbnail": "simulate",
      "get-filename": "simulate", "get-format": "simulate", "config-locations": "config", config: "config", "no-config": null,
    },
    short: {
      o: "output", P: "prefix", a: "input", s: "simulate", g: "simulate", j: "simulate", F: "simulate", h: "query",
      f: "value", S: "value", x: null, k: null, q: null, v: null, i: null, "4": null, "6": null, r: "value",
      R: "value", u: "value", p: "value", t: "value", w: null, c: null, n: null, N: null, e: "simulate",
    },
  },
};
DOWNLOAD["youtube-dl"] = DOWNLOAD["yt-dlp"]!;

interface DownloadParsed {
  events: Array<{ kind: string; value: string; group: number }>;
  flags: Set<string>;
  flagGroups: Map<string, number[]>;
  opts: Map<string, string[]>;
  optGroups: Map<string, number[]>;
  urls: string[];
  urlGroups: number[];
}

function parseDownload(verb: string, args: string[]): DownloadParsed {
  const spec = DOWNLOAD[verb]!;
  const parsed: DownloadParsed = { events: [], flags: new Set(), flagGroups: new Map(), opts: new Map(), optGroups: new Map(), urls: [], urlGroups: [] };
  let group = 0;
  const record = (kind: string | null, value: string | undefined) => {
    if (kind === null) return;
    if (kind === "execute" && value !== undefined) {
      const setting = /^\s*([A-Za-z_]+)\s*=\s*(.*?)\s*$/.exec(value);
      if (!setting) return;
      const key = setting[1]!.toLowerCase(), settingValue = setting[2]!.replace(/^["']|["']$/g, "");
      const mapped: Record<string, string> = { dir_prefix: "prefix", output_document: "output", logfile: "side", append_output: "side", save_cookies: "side", warc_file: "side" };
      if (mapped[key]) { record(mapped[key]!, settingValue); return; }
      const flag: Record<string, string> = { spider: "spider", delete_after: "deleteAfter", content_disposition: "contentDisposition" };
      if (flag[key]) {
        if (/^(?:on|yes|1)$/i.test(settingValue)) record(flag[key]!, undefined);
        else if (/^(?:off|no|0)$/i.test(settingValue)) parsed.flags.delete(flag[key]!);
      }
      return;
    }
    if (value === undefined) {
      parsed.flags.add(kind);
      parsed.flagGroups.set(kind, [...(parsed.flagGroups.get(kind) ?? []), group]);
      if (kind === "remote") parsed.events.push({ kind, value: "", group });
      if (kind === "next") group++;
    } else {
      parsed.opts.set(kind, [...(parsed.opts.get(kind) ?? []), value]);
      parsed.optGroups.set(kind, [...(parsed.optGroups.get(kind) ?? []), group]);
      if (kind === "output" || kind === "side" || kind === "printSide") parsed.events.push({ kind, value, group });
      if (kind === "url") { parsed.urls.push(value); parsed.urlGroups.push(group); parsed.events.push({ kind: "url", value, group }); }
    }
  };
  let positional = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!positional && word === "--") { positional = true; continue; }
    if (!positional && word.startsWith("--") && word.length > 2) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      let kind = Object.hasOwn(spec.long, name) ? spec.long[name]! : undefined;
      if (kind === undefined && verb === "wget") {
        const matches = Object.keys(spec.long).filter((key) => key.startsWith(name));
        if (matches.length === 1) kind = spec.long[matches[0]!]!;
      }
      if (kind === undefined) {
        const next = args[at + 1];
        if (eq === -1 && next !== undefined && !next.startsWith("-") && !/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(next) && !next.startsWith("magnet:")
          && !/^[\w-]+(?:\.[\w-]+)+\/\S*$/.test(next) && !/^[\w-]+(?:\.[\w-]+)*:\d+\/\S*$/.test(next)) at++;
        continue;
      }
      if (kind === null || kind === "remote" || kind === "remoteAll" || kind === "remoteHeader" || kind === "query"
        || kind === "head" || kind === "spider" || kind === "recursive" || kind === "dryRun" || kind === "simulate"
        || kind === "noDirectories" || kind === "contentDisposition" || kind === "deleteAfter" || kind === "next"
        || kind === "derived" || kind === "skipDownload") record(kind, undefined);
      else if (kind === "side2") {
        if (eq === -1) at++;
        const file = args[++at];
        if (file !== undefined) record("printSide", file);
      } else record(kind, eq === -1 ? args[++at] : word.slice(eq + 1));
      continue;
    }
    if (!positional && verb === "wget" && word === "-nd") { record("noDirectories", undefined); continue; }
    if (!positional && word.startsWith("-") && word !== "-") {
      for (let i = 1; i < word.length; i++) {
        const kind = Object.hasOwn(spec.short, word[i]!) ? spec.short[word[i]!]! : undefined;
        if (kind === undefined || kind === null) { if (kind !== undefined) record(kind, undefined); continue; }
        if (kind === "remote" || kind === "remoteHeader" || kind === "next" || kind === "query" || kind === "head" || kind === "spider" || kind === "recursive"
          || kind === "dryRun" || kind === "simulate") { record(kind, undefined); continue; }
        const rest = word.slice(i + 1).replace(/^=/, "");
        record(kind, rest === "" ? args[++at] : rest);
        break;
      }
      continue;
    }
    parsed.urls.push(word);
    parsed.urlGroups.push(group);
    parsed.events.push({ kind: "url", value: word, group });
  }
  return parsed;
}

type HomeState = { value: string | null; known: boolean; exported: boolean };
type TildeState = { oldpwd: HomeState; pwd: { value: string | null; known: boolean } };

const expandDownloadTilde = (value: string, dir: string, home?: HomeState, tilde?: TildeState): string | undefined => {
  if (value === "~" || value.startsWith("~/"))
    return expandHome(value, { value: home?.value ?? undefined, known: home?.known ?? true, exported: true });
  if (value === "~-" || value.startsWith("~-/")) {
    if (!tilde || !tilde.oldpwd.known) return undefined;
    return (tilde.oldpwd.value ?? "~-") + value.slice(2);
  }
  if (value === "~+" || value.startsWith("~+/")) {
    if (!tilde || !tilde.pwd.known) return undefined;
    return (tilde.pwd.value ?? dir) + value.slice(2);
  }
  return value;
};

function downloadTarget(target: string, dir: string, known: boolean, home?: HomeState, tilde?: TildeState): string[] {
  if (!target || target === "-" || /^\/dev\/(?:null|stdout|stderr|fd\/\d+)$/.test(target)) return [];
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(target) || /^~(?![/+-]|$)/.test(target) || /^~[+-][^/]/.test(target)) return [];
  const expanded = expandDownloadTilde(target, dir, home, tilde);
  if (expanded === undefined || expanded === "") return [];
  const parts = expanded.split("/");
  const meta = parts.findIndex((part) => /[$`*?{}[\]]/.test(part));
  if (meta !== -1) {
    const prefix = parts.slice(0, meta).join("/");
    if (prefix === "" || prefix === "/") return [];
    if (!path.isAbsolute(prefix) && !known) return [];
    return [path.resolve(dir, prefix)];
  }
  if (!path.isAbsolute(expanded) && !known) return [];
  return [path.resolve(dir, expanded)];
}

function downloadDirOption(value: string | undefined, dir: string, known: boolean, home?: HomeState, tilde?: TildeState): { dir: string; known: boolean } {
  if (value === undefined) return { dir, known };
  if (!value || /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value) || /^~(?![/+-]|$)/.test(value) || /^~[+-][^/]/.test(value) || /[$`*?{}[\]]/.test(value)) return { dir, known: false };
  const expanded = expandDownloadTilde(value, dir, home, tilde);
  if (expanded === undefined || expanded === "") return { dir, known: false };
  if (!path.isAbsolute(expanded) && !known) return { dir, known: false };
  return { dir: path.resolve(dir, expanded), known: true };
}

function downloadRemoteNames(url: string, keepQuery: boolean): string[] | null {
  const noFragment = url.split("#")[0]!;
  const cleaned = keepQuery ? noFragment : noFragment.split("?")[0]!;
  const hasScheme = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(cleaned) || cleaned.startsWith("//");
  const afterScheme = cleaned.replace(/^[A-Za-z][A-Za-z0-9+.-]*:\/\//, "").replace(/^\/\//, "");
  const slash = afterScheme.indexOf("/");
  const urlPath = hasScheme ? (slash === -1 ? "" : afterScheme.slice(slash + 1)) : afterScheme;
  const name = urlPath.split("/").at(-1) ?? "";
  if (!name || name === "." || name === ".." || /[$`]/.test(name)) return [];
  const expand = (text: string): string[] => {
    const brace = /\{([^{}]*)\}/.exec(text);
    if (brace) {
      const out: string[] = [];
      for (const alt of brace[1]!.split(",")) {
        out.push(...expand(text.slice(0, brace.index) + alt + text.slice(brace.index + brace[0].length)));
        if (out.length > 32) break;
      }
      return out.slice(0, 33);
    }
    const range = /\[(\d+)-(\d+)\]|\[([a-z])-([a-z])\]/i.exec(text);
    if (range) {
      const out: string[] = [];
      if (range[1] !== undefined) {
        const width = range[1].length;
        for (let n = Number(range[1]); n <= Number(range[2]) && out.length <= 32; n++) out.push(...expand(text.slice(0, range.index) + String(n).padStart(width, "0") + text.slice(range.index + range[0].length)));
      } else {
        for (let n = range[3]!.charCodeAt(0); n <= range[4]!.charCodeAt(0) && out.length <= 32; n++) out.push(...expand(text.slice(0, range.index) + String.fromCharCode(n) + text.slice(range.index + range[0].length)));
      }
      return out.slice(0, 33);
    }
    return [text];
  };
  const names = expand(name).filter((expanded) => expanded && !/[$`/]/.test(expanded));
  return names.length > 32 ? null : names;
}

function downloadRemoteWrites(url: string, dir: string, known: boolean, keepQuery: boolean): string[] {
  if (!known) return [];
  const names = downloadRemoteNames(url, keepQuery);
  return names === null ? [dir] : names.map((name) => path.resolve(dir, name));
}

function downloadToolWrites(verb: string, args: string[], dir: string, known: boolean, homeState?: HomeState, tilde?: TildeState): string[] {
  const target = (value: string, at: string, atKnown: boolean) => downloadTarget(value, at, atKnown, homeState, tilde);
  const dirOption = (value: string | undefined, at: string, atKnown: boolean) => downloadDirOption(value, at, atKnown, homeState, tilde);
  const parsed = parseDownload(verb, args);
  if (parsed.flags.has("query")) return [];
  const last = (kind: string) => parsed.opts.get(kind)?.at(-1);
  const sides = () => parsed.events.filter((event) => event.kind === "side" || event.kind === "printSide").flatMap((event) => target(event.value, dir, known));
  const printSides = () => parsed.events.filter((event) => event.kind === "printSide").flatMap((event) => target(event.value, dir, known));
  const configDir = (baseDir: string, baseKnown: boolean) => (parsed.opts.get("config") ?? []).some((value) => value !== undefined && value !== "/dev/null") && baseKnown ? [baseDir] : [];
  if (verb === "curl") {
    if (!parsed.urls.length) return [...configDir(dir, known), ...(configDir(dir, known).length ? sides() : [])];
    const specs = parsed.events.filter((event) => event.kind === "output" || event.kind === "remote");
    const out: string[] = [];
    const specAt = new Map<number, number>();
    parsed.urls.forEach((url, at) => {
      const urlGroup = parsed.urlGroups[at] ?? 0;
      const groupSpecs = specs.filter((event) => event.group === urlGroup);
      const spec = groupSpecs[specAt.get(urlGroup) ?? 0];
      specAt.set(urlGroup, (specAt.get(urlGroup) ?? 0) + 1);
      const outputDirs = (parsed.opts.get("outputDir") ?? []).filter((_, index) => (parsed.optGroups.get("outputDir") ?? [])[index] === urlGroup);
      const base = dirOption(outputDirs.at(-1), dir, known);
      const remoteAll = (parsed.flagGroups.get("remoteAll") ?? []).includes(urlGroup);
      const remoteHeader = (parsed.flagGroups.get("remoteHeader") ?? []).includes(urlGroup);
      if (spec?.kind === "output") out.push(...target(spec.value, base.dir, base.known));
      else if (spec?.kind === "remote" || remoteAll) {
        if (remoteHeader) { if (base.known) out.push(base.dir); }
        else out.push(...downloadRemoteWrites(url, base.dir, base.known, false));
      }
    });
    return [...out, ...configDir(dir, known), ...sides()];
  }
  if (verb === "wget") {
    const base = dirOption(last("prefix"), dir, known);
    const output = last("output");
    if (parsed.flags.has("spider") || parsed.flags.has("deleteAfter")) {
      return [...(output === undefined ? [] : target(output, dir, known)), ...configDir(base.dir, base.known), ...sides()];
    }
    if (output !== undefined) return [...target(output, dir, known), ...configDir(base.dir, base.known), ...sides()];
    if (!parsed.urls.length) return [...(last("input") !== undefined && base.known ? [base.dir] : configDir(base.dir, base.known)), ...sides()];
    if (parsed.flags.has("contentDisposition")) return [...(base.known ? [base.dir] : []), ...configDir(base.dir, base.known), ...sides()];
    const out: string[] = [];
    for (const url of parsed.urls) {
      if (parsed.flags.has("recursive") && !parsed.flags.has("noDirectories")) {
        const host = url.replace(/^[A-Za-z][A-Za-z0-9+.-]*:\/\//, "").split("/")[0]!.split("@").at(-1)!.split(":")[0]!;
        if (host && !/[$`]/.test(host) && base.known) out.push(path.resolve(base.dir, host));
      } else {
        const names = downloadRemoteNames(url, true);
        if (base.known) out.push(names === null ? base.dir : path.resolve(base.dir, names[0] ?? "index.html"));
      }
    }
    return [...out, ...(last("input") !== undefined && base.known ? [base.dir] : []), ...configDir(base.dir, base.known), ...sides()];
  }
  if (verb === "aria2c") {
    const base = dirOption(last("prefix"), dir, known);
    const output = last("output");
    if (parsed.flags.has("dryRun")) return [...configDir(base.dir, base.known), ...sides()];
    if (output !== undefined) return [...target(output, base.dir, base.known), ...configDir(base.dir, base.known), ...sides()];
    if (!parsed.urls.length) return [...(last("input") !== undefined && base.known ? [base.dir] : configDir(base.dir, base.known)), ...sides()];
    return [...parsed.urls.flatMap((url) => downloadRemoteWrites(url, base.dir, base.known, false)), ...(last("input") !== undefined && base.known ? [base.dir] : []), ...configDir(base.dir, base.known), ...sides()];
  }
  if (verb === "axel") {
    if (!parsed.urls.length) return [];
    const output = last("output");
    if (output === undefined) return parsed.urls.flatMap((url) => downloadRemoteWrites(url, dir, known, false));
    if (output.endsWith("/")) {
      const base = dirOption(output, dir, known);
      return parsed.urls.flatMap((url) => downloadRemoteWrites(url, base.dir, base.known, false));
    }
    return target(output, dir, known);
  }
  const output = last("output");
  const prefixes = parsed.opts.get("prefix") ?? [];
  const typed = (value: string) => /^([A-Za-z_]+):(.*)$/.exec(value);
  const home = prefixes.filter((value) => { const match = typed(value); return !match || match[1] === "home"; }).at(-1);
  const prefix = home === undefined ? undefined : typed(home)?.[1] === "home" ? typed(home)![2] : home;
  const base = dirOption(prefix, dir, known);
  if (parsed.flags.has("simulate")) return [...configDir(base.dir, base.known), ...printSides()];
  const derived: string[] = [];
  if (parsed.flags.has("derived") && (parsed.urls.length || last("input") !== undefined || output !== undefined)) {
    if (output !== undefined && output.includes("%")) {
      const literal = output.split("/").filter((part, index, parts) => parts.slice(0, index + 1).every((piece) => !piece.includes("%"))).join("/");
      derived.push(...(literal ? target(literal, base.dir, base.known) : base.known ? [base.dir] : []));
    } else if (output !== undefined && target(output, base.dir, base.known).length) {
      derived.push(path.dirname(target(output, base.dir, base.known)[0]!));
    } else if (base.known) derived.push(base.dir);
    if (prefix !== undefined && base.known) derived.push(base.dir);
    for (const value of prefixes) {
      const match = typed(value);
      if (match && ["thumbnail", "subtitle", "description", "infojson", "pl_thumbnail", "pl_description", "pl_infojson", "link"].includes(match[1]!)) {
        const typedDir = dirOption(match[2], dir, known);
        if (typedDir.known) derived.push(typedDir.dir);
      }
    }
  }
  if (parsed.flags.has("skipDownload")) return [...derived, ...configDir(base.dir, base.known), ...sides()];
  if (output === undefined) return [...((parsed.urls.length || last("input") !== undefined) && base.known ? [base.dir] : []), ...derived, ...configDir(base.dir, base.known), ...sides()];
  if (output.includes("%")) {
    const literal = output.split("/").filter((part, index, parts) => parts.slice(0, index + 1).every((piece) => !piece.includes("%"))).join("/");
    return [...(literal ? target(literal, base.dir, base.known) : base.known ? [base.dir] : []), ...derived, ...configDir(base.dir, base.known), ...sides()];
  }
  return [...target(output, base.dir, base.known), ...derived, ...configDir(base.dir, base.known), ...sides()];
}

function downloadLineWrites(line: string, dir: string, known: boolean, cdpath?: { value: string; known: boolean }, home?: HomeState, oldpwd?: HomeState, vars?: VarMap): string[] {
  return segments(line, dir, { ...(cdpath ?? { value: "", known: true }), home: home?.value ?? null, homeKnown: home?.known ?? true,
      oldpwd: oldpwd?.exported ? oldpwd.value : null, oldpwdKnown: oldpwd?.exported ? oldpwd.known : true, vars: varsRecord(vars ?? new Map()) })
    .flatMap((segment) => downloadWrites(segment.raw, segment.dirKnown ? segment.dir : dir, segment.dirKnown && known,
      segment.cdpath === undefined ? undefined : { value: segment.cdpath, known: segment.cdpathKnown ?? true },
      { value: segment.home ?? null, known: segment.homeKnown ?? true, exported: segment.homeExported ?? false },
      { oldpwd: { value: segment.oldpwd ?? null, known: segment.oldpwdKnown ?? false, exported: segment.oldpwdExported ?? false },
        pwd: { value: segment.pwd ?? null, known: segment.pwdKnown ?? true } }, varsFromRecord(segment.vars)));
}

function downloadWrites(words: string[], dir: string, known: boolean, cdpath?: { value: string; known: boolean }, home?: HomeState, tilde?: TildeState, vars: VarMap = new Map(), childVars?: VarMap): string[] {
  let at = 0;
  let here = dir;
  let hereKnown = known;
  let hereCdpath = cdpath;
  let hereHome = home;
  let hereOldpwd: HomeState = tilde?.oldpwd ?? { value: null, known: false, exported: true };
  const entrySpecial: Record<string, VarState> = { HOME: { value: home?.value ?? "", known: home?.known ?? true, exported: true },
    OLDPWD: { value: tilde?.oldpwd.value ?? "", known: tilde?.oldpwd.known ?? false, exported: true },
    PWD: { value: tilde?.pwd.value ?? dir, known: tilde?.pwd.known ?? true, exported: true },
    CDPATH: { value: cdpath?.value ?? "", known: cdpath?.known ?? true, exported: true } };
  const hereChild: VarMap = childVars ?? exportedVars(vars);
  const assignVars: VarMap = cloneVars(vars);
  const assignSpecial = (): Record<string, VarState> => ({ HOME: { value: hereHome?.value ?? "", known: hereHome?.known ?? true, exported: true },
    OLDPWD: { value: hereOldpwd.value ?? "", known: hereOldpwd.known, exported: true }, PWD: entrySpecial.PWD!,
    CDPATH: { value: hereCdpath?.value ?? "", known: hereCdpath?.known ?? true, exported: true } });
  const expandWord = (word: string) => expandVars(word, vars, entrySpecial) ?? word;
  const noteVar = (word: string, prefix = false): boolean => {
    const lookup = prefix ? assignVars : vars;
    const special = prefix ? assignSpecial() : entrySpecial;
    if (!applyGeneralAssign(hereChild, word, lookup, special)) return false;
    const name = /^([A-Za-z_]\w*)/.exec(word)![1]!;
    hereChild.get(name)!.exported = true;
    if (prefix) applyGeneralAssign(assignVars, word, assignVars, special);
    return true;
  };
  const noteCdpath = (word: string, prefix = false) => {
    const state: VarState = { value: hereCdpath?.value ?? "", known: hereCdpath?.known ?? true, exported: true };
    const expanded = expandAssignWord(word, prefix ? assignVars : vars, prefix ? assignSpecial() : entrySpecial);
    if (applyVarAssign(state, expanded, "CDPATH")) hereCdpath = { value: state.value ?? "", known: state.known };
  };
  const noteHome = (word: string, exported?: boolean, prefix = false) => {
    const state: VarState = { value: hereHome?.value ?? undefined, known: hereHome?.known ?? true, exported: hereHome?.exported ?? false };
    const expanded = expandAssignWord(word, prefix ? assignVars : vars, prefix ? assignSpecial() : entrySpecial);
    if (applyVarAssign(state, expanded, "HOME")) hereHome = { value: state.value ?? null, known: state.known, exported: exported ?? state.exported };
  };
  const childHome = () => hereHome?.exported ? hereHome : { value: null, known: true, exported: true };
  const noteOldpwd = (word: string): boolean => {
    const state: VarState = { value: hereOldpwd.value ?? undefined, known: hereOldpwd.known, exported: hereOldpwd.exported };
    const homeState: VarState = { value: home?.value ?? undefined, known: home?.known ?? true, exported: true };
    if (!applyVarAssign(state, expandAssignWord(word, vars, entrySpecial), "OLDPWD", homeState)) return false;
    hereOldpwd = { value: state.value ?? null, known: state.known, exported: true };
    return true;
  };
  for (;;) {
    const word = words[at] ?? "";
    const verb = path.basename(word);
    if (/^[A-Za-z_]\w*=/.test(word) || ["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(word)) { noteVar(word, true); noteCdpath(word, true); noteHome(word, undefined, true); noteOldpwd(word); at++; continue; }
    if (verb === "command" || verb === "builtin") {
      at++;
      if (words[at] === "-v" || words[at] === "-V" || words[at] === "--help") return [];
      if (words[at] === "-p") at++;
      while (words[at] === "--") at++;
      continue;
    }
    if (verb === "time") {
      at++;
      while (words[at] === "-p" || words[at] === "--portability") at++;
      if (words[at]?.startsWith("--format")) at += words[at]!.includes("=") ? 1 : 2;
      if (words[at] === "-o" || words[at] === "--output") at += 2;
      else if (words[at]?.startsWith("--output=")) at++;
      while (words[at] === "-a" || words[at] === "-v" || words[at] === "--append" || words[at] === "--verbose") at++;
      continue;
    }
    if (verb === "chroot") {
      at++;
      let skipChdir = false;
      for (; at < words.length; at++) {
        const arg = words[at]!;
        if (arg === "--") { at++; break; }
        if (!arg.startsWith("-") || arg === "-") break;
        if (!arg.startsWith("--")) return [];
        const eq = arg.indexOf("=");
        const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
        const matches = ["groups", "userspec", "skip-chdir", "help", "version"].filter((key) => key.startsWith(name));
        if (matches.length !== 1) return [];
        const long = matches[0]!;
        if (long === "help" || long === "version") return [];
        if (long === "skip-chdir") { if (eq !== -1) return []; skipChdir = true; continue; }
        if (!(eq === -1 ? words[at + 1] : arg.slice(eq + 1))) return [];
        if (eq === -1) at++;
      }
      if (words[at] !== "/" || !words[at + 1]) return [];
      if (!skipChdir) { here = "/"; hereKnown = true; }
      at++;
      continue;
    }
    if (verb === "env") {
      at++;
      for (; at < words.length; at++) {
        const arg = words[at]!;
        if (/^[A-Za-z_]\w*=/.test(arg)) { noteVar(arg); noteCdpath(arg); noteHome(arg, true); noteOldpwd(arg); continue; }
        if (arg === "-i" || arg === "--ignore-environment" || arg === "-") { hereCdpath = undefined; hereHome = { value: os.homedir(), known: true, exported: true }; hereOldpwd = { value: null, known: true, exported: false }; for (const name of hereChild.keys()) hereChild.set(name, { value: undefined, known: true, exported: false }); continue; }
        if (arg === "-0" || arg === "--null") continue;
        if (arg === "--") { at++; break; }
        if (arg === "-C" || arg === "--chdir") { const value = words[++at]; if (!value) return []; ({ dir: here, known: hereKnown } = downloadDirOption(expandWord(value), here, hereKnown, home, tilde)); continue; }
        if (arg.startsWith("--chdir=")) { const value = arg.slice(8); if (!value) return []; ({ dir: here, known: hereKnown } = downloadDirOption(expandWord(value), here, hereKnown, home, tilde)); continue; }
        if (arg === "-u" || arg === "--unset") { if (words[at + 1] === "CDPATH") hereCdpath = undefined; if (words[at + 1] === "HOME") hereHome = { value: null, known: true, exported: true }; if (words[at + 1] === "OLDPWD") hereOldpwd = { value: null, known: true, exported: false }; hereChild.set(words[at + 1] ?? "", { value: undefined, known: true, exported: false }); at++; continue; }
        if (arg.startsWith("--unset=")) { if (arg.slice(8) === "CDPATH") hereCdpath = undefined; if (arg.slice(8) === "HOME") hereHome = { value: null, known: true, exported: true }; if (arg.slice(8) === "OLDPWD") hereOldpwd = { value: null, known: true, exported: false }; hereChild.set(arg.slice(8), { value: undefined, known: true, exported: false }); continue; }
        if (arg === "-S" || arg === "--split-string") return words[at + 1] ? downloadLineWrites(words[at + 1]!, here, hereKnown, hereCdpath, childHome(), hereOldpwd, hereChild) : [];
        if (arg.startsWith("--split-string=")) return downloadLineWrites(arg.slice(15), here, hereKnown, hereCdpath, childHome(), hereOldpwd, hereChild);
        if (/^-[iu0]*C/.test(arg)) { const value = arg.slice(arg.indexOf("C") + 1) || words[++at]; if (!value) return []; ({ dir: here, known: hereKnown } = downloadDirOption(expandWord(value), here, hereKnown, home, tilde)); continue; }
        if (/^-[i0]*u/.test(arg)) { const name = arg.slice(arg.indexOf("u") + 1) || words[at + 1]; if (name === "CDPATH") hereCdpath = undefined; if (name === "HOME") hereHome = { value: null, known: true, exported: true }; if (name === "OLDPWD") hereOldpwd = { value: null, known: true, exported: false }; hereChild.set(name ?? "", { value: undefined, known: true, exported: false }); if (arg.endsWith("u")) at++; continue; }
        if (arg === "--help" || arg === "--version") return [];
        if (arg.startsWith("-")) continue;
        break;
      }
      continue;
    }
    if (verb === "sudo") {
      at++;
      let preserveOldpwd = false, assignedOldpwd = false, preserveAll = false;
      const preserveNames = new Set<string>(), assignedNames = new Set<string>();
      for (; at < words.length; at++) {
        const arg = words[at]!;
        if (/^[A-Za-z_]\w*=/.test(arg)) { if (noteVar(arg)) assignedNames.add(/^([A-Za-z_]\w*)/.exec(arg)![1]!); noteCdpath(arg); noteHome(arg, true); if (noteOldpwd(arg)) assignedOldpwd = true; continue; }
        if (arg === "-E" || arg === "--preserve-env") { preserveOldpwd = true; preserveAll = true; }
        if (arg.startsWith("--preserve-env=")) for (const name of arg.slice(15).split(",")) { preserveNames.add(name); if (name === "OLDPWD") preserveOldpwd = true; }
        if (arg === "--") { at++; break; }
        if (arg === "--help" || arg === "--version" || arg === "-V") return [];
        if (arg === "-D" || arg === "--chdir") { const value = words[++at]; if (!value) return []; ({ dir: here, known: hereKnown } = downloadDirOption(expandWord(value), here, hereKnown, home, tilde)); continue; }
        if (arg.startsWith("--chdir=")) { const value = arg.slice(8); if (!value) return []; ({ dir: here, known: hereKnown } = downloadDirOption(expandWord(value), here, hereKnown, home, tilde)); continue; }
        if (["-u", "-g", "-p", "-h", "-C", "-r", "-t", "-U", "--user", "--group", "--prompt", "--host", "--close-from", "--role", "--type", "--other-user"].includes(arg)) { at++; continue; }
        if (/^--(?:user|group|prompt|host|close-from|role|type|other-user)=/.test(arg)) continue;
        if (arg === "-i" || arg === "-s" || arg === "--login" || arg === "--shell") { hereKnown = false; continue; }
        if (arg.startsWith("--")) continue;
        if (arg.startsWith("-") && arg !== "-") {
          const cluster = arg.slice(1);
          const valueAt = [...cluster].findIndex((letter) => "ugphCrtUD".includes(letter));
          if (valueAt !== -1 && valueAt === cluster.length - 1) at++;
          if (cluster.includes("i") || cluster.includes("s")) hereKnown = false;
          if (cluster.includes("E")) { preserveOldpwd = true; preserveAll = true; }
          continue;
        }
        break;
      }
      if (!preserveOldpwd && !assignedOldpwd) hereOldpwd = { value: null, known: true, exported: false };
      if (!preserveAll) for (const name of [...hereChild.keys()]) if (!preserveNames.has(name) && !assignedNames.has(name)) hereChild.set(name, { value: undefined, known: true, exported: false });
      continue;
    }
    if (verb === "nice") {
      at++;
      if (words[at] === "-n" || words[at] === "--adjustment") at += 2;
      else if (words[at]?.startsWith("--adjustment=") || /^-\d+$/.test(words[at] ?? "")) at++;
      continue;
    }
    if (verb === "nohup" || verb === "setsid") {
      at++;
      if (words[at] === "--help" || words[at] === "--version") return [];
      while (words[at]?.startsWith("-")) at++;
      continue;
    }
    if (verb === "exec") {
      at++;
      for (; at < words.length; at++) {
        if (words[at] === "-a") { at++; continue; }
        if (words[at] === "--") { at++; break; }
        if (words[at]?.startsWith("-")) continue;
        break;
      }
      continue;
    }
    break;
  }
  const verb = path.basename(expandWord(words[at] ?? ""));
  const args = words.slice(at + 1);
  if (Object.hasOwn(DOWNLOAD, verb)) return downloadToolWrites(verb, args.map(expandWord).filter((arg, index) => arg !== "" || !/^\$\{?[A-Za-z_]\w*\}?$/.test(args[index] ?? "")), here, hereKnown, home, tilde);
  if (["bash", "sh", "zsh", "dash", "ksh"].includes(verb)) {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-c" || /^-[a-z]*c$/.test(args[i]!)) return args[i + 1] ? downloadLineWrites(args[i + 1]!, here, hereKnown, hereCdpath, childHome(), hereOldpwd, hereChild) : [];
      if (!args[i]!.startsWith("-")) break;
    }
    return [];
  }
  if (verb === "find") {
    const out: string[] = [];
    for (let i = 0; i < args.length; i++) {
      if (!["-exec", "-execdir", "-ok", "-okdir"].includes(args[i]!)) continue;
      const execDir = args[i]!.endsWith("dir");
      const inner: string[] = [];
      for (i++; i < args.length && args[i] !== ";" && args[i] !== "+"; i++) if (args[i] !== "{}") inner.push(args[i]!);
      out.push(...downloadWrites(inner, here, hereKnown && !execDir, hereCdpath, hereHome, tilde, vars, hereChild));
    }
    return out;
  }
  if (["pnpm", "npm", "yarn", "bun", "bunx", "npx", "pnpx"].includes(verb)) {
    let i = 0;
    for (; i < args.length && args[i]!.startsWith("-"); i++) {
      const arg = args[i]!;
      if (["-C", "--dir", "--prefix", "--cwd"].includes(arg)) { const value = args[++i]; if (!value) return []; ({ dir: here, known: hereKnown } = downloadDirOption(expandWord(value), here, hereKnown, home, tilde)); }
      else if (/^--(?:dir|prefix|cwd)=/.test(arg)) ({ dir: here, known: hereKnown } = downloadDirOption(expandWord(arg.slice(arg.indexOf("=") + 1)), here, hereKnown, home));
      else if (["--filter", "-F", "--filter-prod", "--workspace", "--package", "-p"].includes(arg)) i++;
    }
    const runnerExec = ["exec", "dlx", "x"].includes(args[i] ?? "");
    if (runnerExec) i++;
    if (args[i] === "--") i++;
    else if (!runnerExec && verb !== "npx" && verb !== "bunx" && verb !== "pnpx") return [];
    return args[i] ? downloadWrites(args.slice(i), here, hereKnown, hereCdpath, hereHome, tilde, vars, hereChild) : [];
  }
  if (verb === "timeout") {
    let i = 0;
    for (; i < args.length && args[i]!.startsWith("-"); i++) if (["-k", "-s", "--kill-after", "--signal"].includes(args[i]!)) i++;
    return args[i + 1] ? downloadWrites(args.slice(i + 1), here, hereKnown, hereCdpath, hereHome, tilde, vars, hereChild) : [];
  }
  if (verb === "stdbuf") {
    let i = 0;
    for (; i < args.length && args[i]!.startsWith("-"); i++) if (/^-[ioe]$/.test(args[i]!)) i++;
    return args[i] ? downloadWrites(args.slice(i), here, hereKnown, hereCdpath, hereHome, tilde, vars, hereChild) : [];
  }
  if (verb === "ionice" || verb === "taskset" || verb === "chrt") {
    let i = 0;
    for (; i < args.length && args[i]!.startsWith("-"); i++) if (/^-[cnpt]$/.test(args[i]!) || ["--class", "--data", "--pid", "--cpu-list"].includes(args[i]!)) i++;
    if (verb !== "ionice" && /^(?:0[xX][0-9a-fA-F]+|[\d,.-]+)$/.test(args[i] ?? "")) i++;
    return args[i] ? downloadWrites(args.slice(i), here, hereKnown, hereCdpath, hereHome, tilde, vars, hereChild) : [];
  }
  if (verb === "xargs") {
    let i = 0;
    for (; i < args.length && args[i]!.startsWith("-"); i++) if (/^-[InPsdaEL]$/.test(args[i]!)) i++;
    return args[i] ? downloadWrites(args.slice(i), here, hereKnown, hereCdpath, hereHome, tilde, vars, hereChild) : [];
  }
  if (verb === "flock") {
    for (let i = 0; i < args.length; i++) {
      if (["-w", "--timeout", "-E", "--conflict-exit-code"].includes(args[i]!)) { i++; continue; }
      if (args[i] === "-c" || args[i] === "--command") return args[i + 1] ? downloadLineWrites(args[i + 1]!, here, hereKnown, hereCdpath, childHome(), hereOldpwd, hereChild) : [];
      if (!args[i]!.startsWith("-")) return args[i + 1] ? downloadWrites(args.slice(i + 1), here, hereKnown, hereCdpath, hereHome, tilde, vars, hereChild) : [];
    }
    return [];
  }
  return [];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [rawVerb, ...rest], raw, dir, dirKnown, writes, cdpath, cdpathKnown, home, homeKnown, homeExported, oldpwd, oldpwdKnown, oldpwdExported, pwd, pwdKnown, vars: segmentVars }) => {
    const vars = varsFromRecord(segmentVars);
    const special: Record<string, VarState> = { HOME: { value: home ?? "", known: homeKnown ?? true, exported: true },
      OLDPWD: { value: oldpwd ?? "", known: oldpwdKnown ?? false, exported: true },
      PWD: { value: pwd ?? dir, known: pwdKnown ?? true, exported: true }, CDPATH: { value: cdpath ?? "", known: cdpathKnown ?? true, exported: true } };
    const verb = expandVars(rawVerb ?? "", vars, special) ?? rawVerb;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const tilde: TildeState = { oldpwd: { value: oldpwd ?? null, known: oldpwdKnown ?? false, exported: oldpwdExported ?? false },
      pwd: { value: pwd ?? null, known: pwdKnown ?? true } };
    const homeState: HomeState = { value: home ?? null, known: homeKnown ?? true, exported: homeExported ?? false };
    const base = [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean)
      .flatMap((target) => {
        const unexpanded = expandVars(target, vars, special);
        if (unexpanded === undefined) return [];
        if (/^~(?![/+-]|$)/.test(unexpanded) || /^~[+-][^/]/.test(unexpanded)) return [];
        const expanded = expandDownloadTilde(unexpanded, dir, homeState, tilde);
        return expanded ? [path.resolve(dir, expanded)] : [];
      });
    const counted = [...new Set(downloadWrites(raw, dir, dirKnown, cdpath === undefined ? undefined : { value: cdpath, known: cdpathKnown ?? true },
      homeState, tilde, vars))].filter((target) => !base.includes(target));
    return [...base, ...counted];
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [rawVerb, ...rest], dir, home, homeKnown, oldpwd, oldpwdKnown, pwd, pwdKnown, vars: segmentVars }) => {
    const vars = varsFromRecord(segmentVars);
    const special: Record<string, VarState> = { HOME: { value: home ?? "", known: homeKnown ?? true, exported: true },
      OLDPWD: { value: oldpwd ?? "", known: oldpwdKnown ?? false, exported: true }, PWD: { value: pwd ?? dir, known: pwdKnown ?? true, exported: true } };
    const expand = (word: string) => expandVars(word, vars, special);
    const verb = expand(rawVerb ?? "") ?? rawVerb;
    let base = dir, args = rest;
    if (verb === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1))
        if (args[0] === "-C" && args[1]) { const expanded = expand(args[1]); if (expanded === undefined) return []; base = path.resolve(base, expanded); }
      if (args[0] !== "rm") return [];
      args = args.slice(1);
    } else if (verb !== "rm" && verb !== "unlink") return [];
    return args.filter((word) => !word.startsWith("-")).flatMap((target) => {
      const expanded = expand(target);
      return expanded === undefined || expanded === "" ? [] : [path.resolve(base, expanded)];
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
