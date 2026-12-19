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

/**
 * Shell word expansion, read the way the shell reads a line before any command runs: brace and tilde expansion,
 * parameter expansion (defaults, pattern trims, replacements, case, substrings, arrays, indirect names), the
 * assignments, `export`-family declarations, `for` values, `read`/`printf -v`/`set` state a line itself sets,
 * word splitting on IFS, pathname expansion against the directory the command runs in, and the command and
 * arithmetic substitutions whose result the line itself determines (`$(echo …)`, `$(pwd)`, `$((…))`).
 * Quoting is kept per chunk, so `'$HOME'` and `"{a,b}"` stay literal while `"$HOME"` and `{a,b}` expand.
 * A name neither the line nor the environment sets is left as written (`$FOO`), so a `cd $FOO` still reads as a
 * move to somewhere unknown rather than to the home directory; a value the line sets from something unreadable
 * (`t=$(some-tool …)` past the small table below, `read t` from a file) is likewise left as `$t`.
 */
const UNKNOWN = Symbol("unknown");
type Value = string | string[] | typeof UNKNOWN;
/** A run of a word with one quoting: 0 literal (single quotes, escapes), 1 double-quoted, 2 unquoted. */
interface Chunk { t: string; m: 0 | 1 | 2; sub?: string; arith?: boolean; array?: RawWord[] }
type RawWord = Chunk[];
interface State { env: Map<string, Value>; pos: string[] | typeof UNKNOWN | undefined; dir: string; old: string | undefined; stack: string[] }
interface Ctx { dirs: Map<string, string[] | undefined>; depth: number; truncated: { hit: boolean } }
const cloneState = (s: State): State => ({ env: new Map(s.env), pos: Array.isArray(s.pos) ? [...s.pos] : s.pos, dir: s.dir, old: s.old, stack: [...s.stack] });
const rawText = (word: RawWord) => word.map((chunk) => chunk.t).join("");
const CAP = 512;

/** The value a name holds here, or undefined when neither the line nor the environment sets it. */
function lookup(name: string, state: State): Value | undefined {
  if (state.env.has(name)) return state.env.get(name);
  if (name === "HOME") return os.homedir();
  if (name === "PWD") return state.dir;
  if (name === "OLDPWD") return state.old;
  if (name === "IFS") return " \t\n";
  if (name === "HOSTNAME") return os.hostname();
  if (name === "UID" || name === "EUID") return String(process.getuid?.() ?? "");
  if (name === "PPID") return String(process.ppid);
  return process.env[name];
}
const scalar = (value: Value | undefined): string | undefined =>
  typeof value === "string" ? value : Array.isArray(value) ? value[0] ?? "" : undefined;

/** Where the `${…}` opening at `i` (the `$`) closes, past nested expansions and quotes. */
function endOfBraced(s: string, i: number): number {
  let depth = 0;
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j]!;
    if (c === "\\") j++;
    else if (c === "'") j = endOfSingle(s, j);
    else if (c === '"') j = endOfDouble(s, j);
    else if (c === "`") j = endOfBackticks(s, j);
    else if (c === "$" && s[j + 1] === "(") j = endOfSubstitution(s, j + 1);
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return j;
  }
  return s.length - 1;
}

/** The escapes an ANSI-C `$'…'` or `echo -e` string carries, decoded. */
function decodeEscapes(s: string): string {
  return s.replace(/\\(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[0-7]{1,3}|c.|.)/gs, (_all, esc: string) => {
    const simple: Record<string, string> = { a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", "'": "'", '"': '"', "?": "?" };
    if (esc in simple) return simple[esc]!;
    if (esc[0] === "x" || esc[0] === "u" || esc[0] === "U") { const cp = parseInt(esc.slice(1), 16); return cp <= 0x10ffff ? String.fromCodePoint(cp) : "\uFFFD"; }
    if (/^[0-7]/.test(esc)) return String.fromCharCode(parseInt(esc, 8));
    if (esc[0] === "c" && esc[1]) return String.fromCharCode(esc[1].toUpperCase().charCodeAt(0) & 31);
    return esc;
  });
}

/** The chunks of the double-quoted string opening at `i`, and where it closes. */
function doubleChunks(s: string, i: number): { chunks: Chunk[]; close: number } {
  const chunks: Chunk[] = [];
  let text = "";
  const flush = () => { if (text) { chunks.push({ t: text, m: 1 }); text = ""; } };
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j]!;
    if (c === '"') { flush(); return { chunks: chunks.length ? chunks : [{ t: "", m: 1 }], close: j }; }
    if (c === "\\" && '"\\$`\n'.includes(s[j + 1] ?? "")) {
      flush();
      if (s[j + 1] !== "\n") chunks.push({ t: s[j + 1]!, m: 0 });
      j++;
    } else if (c === "`") {
      flush();
      const close = endOfBackticks(s, j);
      chunks.push({ t: s.slice(j, close + 1), m: 1, sub: s.slice(j + 1, close) });
      j = close;
    } else if (c === "$" && s[j + 1] === "(") {
      flush();
      const close = endOfSubstitution(s, j + 1);
      chunks.push({ t: s.slice(j, close + 1), m: 1, sub: s.slice(j + 2, close), arith: s[j + 2] === "(" });
      j = close;
    } else text += c;
  }
  flush();
  return { chunks: chunks.length ? chunks : [{ t: "", m: 1 }], close: s.length - 1 };
}

/** One word scanned from `s` at `i`, stopping at the operators and blanks that end it; where it stopped. */
function scanWord(s: string, i: number, whole = false): { word: RawWord; next: number } {
  const word: Chunk[] = [];
  const add = (chunk: Chunk) => {
    const last = word.at(-1);
    if (last && last.m === chunk.m && chunk.m === 2 && !last.sub && !chunk.sub && !last.array && !chunk.array) last.t += chunk.t;
    else word.push(chunk);
  };
  let j = i;
  for (; j < s.length; j++) {
    const c = s[j]!;
    if (!whole && /[\s;|&<>()]/.test(c)) break;
    if (c === "\\" && j + 1 < s.length) { if (s[j + 1] !== "\n") add({ t: s[j + 1]!, m: 0 }); j++; continue; }
    if (c === "'" || (c === "$" && s[j + 1] === "'")) {
      const open = c === "'" ? j : j + 1;
      const close = endOfSingle(s, open);
      const body = s.slice(open + 1, close);
      add({ t: c === "'" ? body : decodeEscapes(body), m: 0 });
      j = close;
      continue;
    }
    if (c === '"' || (c === "$" && s[j + 1] === '"')) {
      const { chunks, close } = doubleChunks(s, c === '"' ? j : j + 1);
      chunks.forEach(add);
      j = close;
      continue;
    }
    if (c === "`") {
      const close = endOfBackticks(s, j);
      add({ t: s.slice(j, close + 1), m: 2, sub: s.slice(j + 1, close) });
      j = close;
      continue;
    }
    if (c === "$" && s[j + 1] === "(") {
      const close = endOfSubstitution(s, j + 1);
      add({ t: s.slice(j, close + 1), m: 2, sub: s.slice(j + 2, close), arith: s[j + 2] === "(" });
      j = close;
      continue;
    }
    if (c === "$" && s[j + 1] === "{") {
      const close = endOfBraced(s, j);
      add({ t: s.slice(j, close + 1), m: 2 });
      j = close;
      continue;
    }
    if ("?*+@!".includes(c) && s[j + 1] === "(") {
      let depth = 0, close = j + 1;
      for (; close < s.length; close++) {
        if (s[close] === "\\") close++;
        else if (s[close] === "'") close = endOfSingle(s, close);
        else if (s[close] === '"') close = endOfDouble(s, close);
        else if (s[close] === "(") depth++;
        else if (s[close] === ")" && --depth === 0) break;
      }
      add({ t: s.slice(j, close + 1), m: 2 });
      j = close;
      continue;
    }
    add({ t: c, m: 2 });
  }
  return { word, next: j };
}
const scanFragment = (s: string): RawWord => scanWord(s, 0, true).word;

/** Arithmetic as the shell evaluates it: assignments and increments included, an unreadable name unreadable. */
function evalArith(expr: string, state: State): number | undefined {
  if (expr.length > 2000) return undefined;
  type Node = { op: string; args: Node[]; name?: string; value?: number };
  const tokens: string[] = [];
  for (let i = 0; i < expr.length;) {
    const rest = expr.slice(i);
    const match = /^\s*(?:(\d+#[\w@]+|0[xX][0-9a-fA-F]+|\d+)|([A-Za-z_]\w*)|(\*\*=|<<=|>>=|\+\+|--|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|\*\*|<<|>>|<=|>=|==|!=|&&|\|\||.))/.exec(rest);
    if (!match) return undefined;
    tokens.push(match[1] ?? match[2] ?? match[3]!);
    i += match[0].length;
  }
  let at = 0;
  const peek = () => tokens[at];
  const levels: string[][] = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<=", ">=", "<", ">"], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
  function parseAssign(): Node {
    const name = peek();
    if (name && /^[A-Za-z_]\w*$/.test(name) && /^(?:=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|\*\*=|<<=|>>=)$/.test(tokens[at + 1] ?? "")) {
      at += 2;
      return { op: tokens[at - 1]!, name, args: [parseAssign()] };
    }
    const cond = parseLevel(0);
    if (peek() === "?") {
      at++;
      const yes = parseAssign();
      if (tokens[at++] !== ":") throw new Error("?:");
      return { op: "?:", args: [cond, yes, parseAssign()] };
    }
    return cond;
  }
  function parseLevel(level: number): Node {
    if (level === levels.length) return parsePower();
    let left = parseLevel(level + 1);
    while (levels[level]!.includes(peek() ?? "")) left = { op: tokens[at++]!, args: [left, parseLevel(level + 1)] };
    return left;
  }
  function parsePower(): Node {
    const base = parseUnary();
    return peek() === "**" ? (at++, { op: "**", args: [base, parsePower()] }) : base;
  }
  function parseUnary(): Node {
    const token = peek();
    if (token && ["+", "-", "!", "~", "++", "--"].includes(token)) {
      at++;
      const arg = parseUnary();
      if ((token === "++" || token === "--") && !arg.name) throw new Error(token);
      return { op: "pre" + token, args: [arg] };
    }
    let node = parseAtom();
    while (peek() === "++" || peek() === "--") {
      if (!node.name) throw new Error("postfix");
      node = { op: "post" + tokens[at++]!, args: [node] };
    }
    return node;
  }
  function parseAtom(): Node {
    const token = tokens[at++];
    if (token === undefined) throw new Error("eof");
    if (token === "(") {
      const node = parseAssign();
      if (tokens[at++] !== ")") throw new Error(")");
      return node;
    }
    if (/^[A-Za-z_]\w*$/.test(token)) return { op: "name", name: token, args: [] };
    if (/^\d+#/.test(token)) {
      const [base, digits] = token.split("#") as [string, string];
      const value = parseInt(digits, Number(base));
      if (Number.isNaN(value)) throw new Error(token);
      return { op: "num", value, args: [] };
    }
    if (/^(?:0[xX][0-9a-fA-F]+|\d+)$/.test(token)) {
      return { op: "num", value: /^0\d+$/.test(token) ? parseInt(token, 8) : Number(token), args: [] };
    }
    throw new Error(token);
  }
  const read = (name: string, seen = new Set<string>()): number => {
    const value = lookup(name, state);
    if (value === UNKNOWN) throw new Error(name);
    const text = scalar(value)?.trim() ?? "";
    if (text === "") return 0;
    if (/^[A-Za-z_]\w*$/.test(text)) {
      if (seen.has(text)) throw new Error(name);
      return read(text, seen.add(text));
    }
    const inner = evalArith(text, state);
    if (inner === undefined) throw new Error(name);
    return inner;
  };
  function run(node: Node): number {
    const [a, b, c] = node.args;
    switch (node.op) {
      case "num": return node.value!;
      case "name": return read(node.name!);
      case "?:": return run(a!) !== 0 ? run(b!) : run(c!);
      case "&&": return run(a!) !== 0 && run(b!) !== 0 ? 1 : 0;
      case "||": return run(a!) !== 0 || run(b!) !== 0 ? 1 : 0;
      case "pre++": case "pre--": case "post++": case "post--": {
        const name = a!.name!;
        const before = read(name);
        const after = before + (node.op.endsWith("++") ? 1 : -1);
        state.env.set(name, String(after));
        return node.op.startsWith("pre") ? after : before;
      }
      case "=": case "+=": case "-=": case "*=": case "/=": case "%=": case "&=": case "|=": case "^=": case "**=": case "<<=": case ">>=": {
        const rhs = run(a!);
        const value = node.op === "=" ? rhs : apply(node.op.slice(0, -1), read(node.name!), rhs);
        state.env.set(node.name!, String(value));
        return value;
      }
      case "pre+": return run(a!);
      case "pre-": return -run(a!);
      case "pre!": return run(a!) === 0 ? 1 : 0;
      case "pre~": return ~run(a!);
      default: return apply(node.op, run(a!), run(b!));
    }
  }
  function apply(op: string, x: number, y: number): number {
    switch (op) {
      case "+": return x + y; case "-": return x - y; case "*": return x * y;
      case "/": if (y === 0) throw new Error("/0"); return Math.trunc(x / y);
      case "%": if (y === 0) throw new Error("%0"); return x % y;
      case "**": return x ** y; case "<<": return x << y; case ">>": return x >> y;
      case "<": return x < y ? 1 : 0; case "<=": return x <= y ? 1 : 0;
      case ">": return x > y ? 1 : 0; case ">=": return x >= y ? 1 : 0;
      case "==": return x === y ? 1 : 0; case "!=": return x !== y ? 1 : 0;
      case "&": return x & y; case "|": return x | y; case "^": return x ^ y;
      default: throw new Error(op);
    }
  }
  try {
    const node = parseAssign();
    if (at !== tokens.length) return undefined;
    const value = run(node);
    return Number.isFinite(value) ? Math.trunc(value) : undefined;
  } catch { return undefined; }
}

/** A glob pattern as tokens, each character marked whether the shell would read it as pattern or as itself. */
type GlobToken =
  | { kind: "lit"; char: string } | { kind: "star" } | { kind: "quest" }
  | { kind: "class"; negated: boolean; ranges: [string, string][]; chars: Set<string> }
  | { kind: "ext"; op: string; alts: GlobToken[][] };
const POSIX_CLASSES: Record<string, [string, string][]> = {
  alpha: [["a", "z"], ["A", "Z"]], digit: [["0", "9"]], alnum: [["a", "z"], ["A", "Z"], ["0", "9"]],
  upper: [["A", "Z"]], lower: [["a", "z"]], xdigit: [["0", "9"], ["a", "f"], ["A", "F"]],
  space: [["\t", "\r"], [" ", " "]], blank: [[" ", " "], ["\t", "\t"]],
  punct: [["!", "/"], [":", "@"], ["[", "`"], ["{", "~"]], cntrl: [["\0", "\x1f"], ["\x7f", "\x7f"]],
  print: [[" ", "~"]], graph: [["!", "~"]],
};
function globTokens(pattern: string, mask: boolean[]): GlobToken[] {
  const tokens: GlobToken[] = [];
  const eligible = (i: number) => mask[i] ?? true;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (eligible(i) && "?*+@!".includes(c) && pattern[i + 1] === "(" && eligible(i + 1)) {
      let depth = 0, close = -1;
      for (let j = i + 1; j < pattern.length; j++) {
        if (pattern[j] === "(" && eligible(j)) depth++;
        else if (pattern[j] === ")" && eligible(j) && --depth === 0) { close = j; break; }
      }
      if (close !== -1) {
        const alts: GlobToken[][] = [];
        let start = i + 2, inner = 0;
        for (let j = i + 2; j <= close; j++) {
          if (j === close || (pattern[j] === "|" && eligible(j) && inner === 0)) {
            alts.push(globTokens(pattern.slice(start, j), mask.slice(start, j)));
            start = j + 1;
          } else if (pattern[j] === "(" && eligible(j)) inner++;
          else if (pattern[j] === ")" && eligible(j)) inner--;
        }
        tokens.push({ kind: "ext", op: c, alts });
        i = close;
        continue;
      }
    }
    if (eligible(i) && c === "*") { tokens.push({ kind: "star" }); continue; }
    if (eligible(i) && c === "?") { tokens.push({ kind: "quest" }); continue; }
    if (eligible(i) && c === "[") {
      let j = i + 1;
      const negated = pattern[j] === "!" || pattern[j] === "^";
      if (negated) j++;
      const ranges: [string, string][] = [], chars = new Set<string>();
      let first = true, closed = false;
      for (; j < pattern.length; j++) {
        if (pattern[j] === "]" && !first) { closed = true; break; }
        first = false;
        const posix = /^\[:(\w+):\]/.exec(pattern.slice(j));
        if (posix && POSIX_CLASSES[posix[1]!]) { ranges.push(...POSIX_CLASSES[posix[1]!]!); j += posix[0].length - 1; continue; }
        if (pattern[j + 1] === "-" && pattern[j + 2] !== undefined && pattern[j + 2] !== "]") {
          ranges.push([pattern[j]!, pattern[j + 2]!]);
          j += 2;
        } else chars.add(pattern[j]!);
      }
      if (closed) { tokens.push({ kind: "class", negated, ranges, chars }); i = j; continue; }
    }
    tokens.push({ kind: "lit", char: c });
  }
  return tokens;
}
/** Whether a glob token list matches a whole name, `!(…)` and friends included. */
function globMatch(tokens: GlobToken[], text: string): boolean {
  const memo = new Map<string, boolean>();
  const match = (t: number, s: number): boolean => {
    const key = t + ":" + s;
    const seen = memo.get(key);
    if (seen !== undefined) return seen;
    memo.set(key, false);
    let ok = false;
    const token = tokens[t];
    if (!token) ok = s === text.length;
    else if (token.kind === "lit") ok = text[s] === token.char && match(t + 1, s + 1);
    else if (token.kind === "quest") ok = s < text.length && text[s] !== "/" && match(t + 1, s + 1);
    else if (token.kind === "class") {
      const char = text[s];
      const inside = char !== undefined && char !== "/" &&
        (token.chars.has(char) || token.ranges.some(([lo, hi]) => char >= lo && char <= hi));
      ok = char !== undefined && inside !== token.negated && match(t + 1, s + 1);
    } else if (token.kind === "star") {
      for (let end = s; end <= text.length && !ok; end++) {
        if (end > s && text[end - 1] === "/") break;
        ok = match(t + 1, end);
      }
    } else {
      // An extended glob matches a run of the name: one alternative, or repeats of one, or none of them.
      const one = (from: number): number[] => {
        const ends: number[] = [];
        for (let end = from; end <= text.length; end++) {
          if (end > from && text[end - 1] === "/") break;
          if (token.alts.some((alt) => globMatch(alt, text.slice(from, end)))) ends.push(end);
        }
        return ends;
      };
      if (token.op === "@") ok = one(s).some((end) => match(t + 1, end));
      else if (token.op === "?") ok = match(t + 1, s) || one(s).some((end) => match(t + 1, end));
      else if (token.op === "!") {
        for (let end = s; end <= text.length && !ok; end++) {
          if (end > s && text[end - 1] === "/") break;
          if (!token.alts.some((alt) => globMatch(alt, text.slice(s, end)))) ok = match(t + 1, end);
        }
      } else {
        const reach = new Set<number>(token.op === "*" ? [s] : []);
        const queue = [...one(s)];
        while (queue.length) {
          const end = queue.pop()!;
          if (reach.has(end)) continue;
          reach.add(end);
          if (end > s) queue.push(...one(end));
        }
        ok = [...reach].some((end) => match(t + 1, end));
      }
    }
    memo.set(key, ok);
    return ok;
  };
  return match(0, 0);
}
const globRegex = (pattern: string) => {
  const source = globTokens(pattern, [...pattern].map(() => true)).map((token): string => {
    switch (token.kind) {
      case "lit": return token.char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      case "star": return ".*";
      case "quest": return ".";
      case "class": {
        const body = [...token.chars].map((char) => char.replace(/[\\\]\^-]/g, "\\$&")).join("") +
          token.ranges.map(([lo, hi]) => `${lo.replace(/[\\\]\^-]/g, "\\$&")}-${hi.replace(/[\\\]\^-]/g, "\\$&")}`).join("");
        return `[${token.negated ? "^" : ""}${body}]`;
      }
      case "ext": {
        const alts = token.alts.map((alt) => alt.map((inner) =>
          inner.kind === "lit" ? inner.char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") :
          inner.kind === "star" ? ".*" : inner.kind === "quest" ? "." : ".*").join("")).join("|");
        return token.op === "!" ? `(?:(?!(?:${alts})$).*)` :
          `(?:${alts})${token.op === "@" ? "" : token.op}`;
      }
    }
  }).join("");
  return new RegExp(`^${source}$`, "s");
};

/** The directory entries a pathname expansion reads, remembered for the line. */
function entries(dir: string, ctx: Ctx): string[] | undefined {
  if (!ctx.dirs.has(dir)) {
    try { ctx.dirs.set(dir, fs.readdirSync(dir).sort()); } catch { ctx.dirs.set(dir, undefined); }
  }
  return ctx.dirs.get(dir);
}
/** A field after pathname expansion: the names it matches where it runs, or itself when it matches none. */
function pathname(field: { text: string; mask: boolean[] }, state: State, ctx: Ctx): string[] {
  const { text, mask } = field;
  if (![...text].some((char, i) => mask[i] && "*?[".includes(char)) &&
      !/[?*+@!]\(/.test(text)) return [text];
  const absolute = text.startsWith("/");
  const segments: { text: string; mask: boolean[] }[] = [];
  let start = absolute ? 1 : 0;
  for (let i = start; i <= text.length; i++) {
    if (i === text.length || text[i] === "/") {
      segments.push({ text: text.slice(start, i), mask: mask.slice(start, i) });
      start = i + 1;
    }
  }
  const out: string[] = [];
  const walk = (dir: string, at: number, shown: string) => {
    if (out.length >= CAP) { ctx.truncated.hit = true; return; }
    if (at === segments.length) {
      try { fs.lstatSync(dir); out.push(shown === "" ? "." : shown); } catch { /* no match */ }
      return;
    }
    const segment = segments[at]!;
    const joinShown = (name: string) => shown === "" ? (absolute ? "/" + name : name) : shown + "/" + name;
    const meta = [...segment.text].some((char, i) => segment.mask[i] && "*?[".includes(char)) ||
      segment.text.split("").some((char, i) => segment.mask[i] && "?*+@!".includes(char) && segment.text[i + 1] === "(");
    if (!meta) {
      walk(path.join(dir, segment.text), at + 1, segment.text === "" ? shown : joinShown(segment.text));
      return;
    }
    const names = entries(dir, ctx);
    if (!names) return;
    const tokens = globTokens(segment.text, segment.mask);
    for (const name of names) {
      if (name.startsWith(".") && !segment.text.startsWith(".")) continue;
      if (globMatch(tokens, name)) walk(path.join(dir, name), at + 1, joinShown(name));
    }
  };
  walk(absolute ? "/" : state.dir, 0, "");
  return out.length ? out : [text];
}

/** The brace alternatives a word carries, cross-multiplied: `{a,b}{1,2}`, `{01..05..2}`, `{a..z}`, nested. */
function braceVariants(word: RawWord, ctx?: Ctx, depth = 0): RawWord[] {
  if (depth > 16) return [word];
  for (let at = 0; at < word.length; at++) {
    const chunk = word[at]!;
    if (chunk.m !== 2 || chunk.sub || chunk.array) continue;
    const text = chunk.t;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "$" && text[i + 1] === "{") { i = endOfBraced(text, i); continue; }
      if (text[i] === "$" && text[i + 1] === "(") { i = endOfSubstitution(text, i + 1); continue; }
      if (text[i] !== "{") continue;
      let depth = 0, close = -1;
      const commas: number[] = [];
      for (let j = i; j < text.length; j++) {
        if (text[j] === "$" && text[j + 1] === "{") { j = endOfBraced(text, j); continue; }
        if (text[j] === "{") depth++;
        else if (text[j] === "}" && --depth === 0) { close = j; break; }
        else if (text[j] === "," && depth === 1) commas.push(j);
      }
      if (close === -1) continue;
      const inside = text.slice(i + 1, close);
      let alternatives: string[] | undefined;
      const range = /^(-?\d+|[A-Za-z])\.\.(-?\d+|[A-Za-z])(?:\.\.(-?\d+))?$/.exec(inside);
      if (commas.length) {
        alternatives = [];
        let from = i + 1;
        for (const comma of [...commas, close]) { alternatives.push(text.slice(from, comma)); from = comma + 1; }
      } else if (range && (/\d/.test(range[1]!) === /\d/.test(range[2]!))) {
        const numeric = /\d/.test(range[1]!);
        const lo = numeric ? Number(range[1]) : range[1]!.charCodeAt(0);
        const hi = numeric ? Number(range[2]) : range[2]!.charCodeAt(0);
        const step = Math.abs(Number(range[3] ?? 1)) || 1;
        const pad = numeric && (/^-?0\d/.test(range[1]!) || /^-?0\d/.test(range[2]!))
          ? Math.max(range[1]!.replace("-", "").length, range[2]!.replace("-", "").length) : 0;
        alternatives = [];
        for (let value = lo; lo <= hi ? value <= hi : value >= hi; value += lo <= hi ? step : -step) {
          if (alternatives.length >= CAP) { if (ctx) ctx.truncated.hit = true; break; }
          alternatives.push(numeric
            ? (value < 0 ? "-" : "") + String(Math.abs(value)).padStart(pad, "0")
            : String.fromCharCode(value));
        }
      }
      if (!alternatives) continue;
      const out: RawWord[] = [];
      for (const alternative of alternatives) {
        const variant: RawWord = [
          ...word.slice(0, at),
          ...(i > 0 ? [{ t: text.slice(0, i), m: 2 as const }] : []),
          ...(alternative ? [{ t: alternative, m: 2 as const }] : []),
          ...(close + 1 < text.length ? [{ t: text.slice(close + 1), m: 2 as const }] : []),
          ...word.slice(at + 1),
        ];
        for (const expanded of braceVariants(variant, ctx, depth + 1)) {
          out.push(expanded);
          if (out.length >= CAP) { if (ctx) ctx.truncated.hit = true; return out; }
        }
      }
      return out;
    }
  }
  return [word];
}

/** What a `~`, `~+`, `~-` or `~user` at a word's head names, when the line determines it. */
function tildeHome(name: string | undefined, state: State): string | undefined {
  if (name === undefined) return scalar(lookup("HOME", state)) ?? os.homedir();
  if (name === "+") return state.dir;
  if (name === "-") return state.old;
  try { return name === os.userInfo().username ? os.homedir() : undefined; } catch { return undefined; }
}
function tildeExpand(word: RawWord, state: State): RawWord {
  const first = word[0];
  if (!first || first.m !== 2 || first.sub || first.array) return word;
  const match = /^~(\+|-|[A-Za-z_][\w-]*)?(?=$|\/)/.exec(first.t);
  if (!match) return word;
  const home = tildeHome(match[1], state);
  if (home === undefined) return word;
  return [{ t: home, m: 0 }, ...(first.t.length > match[0].length ? [{ t: first.t.slice(match[0].length), m: 2 as const }] : []), ...word.slice(1)];
}

/** A word being built: its text in runs marked whether pathname expansion may read them as pattern. */
interface Field { segs: { t: string; g: boolean }[]; exists: boolean }
const newField = (exists = false): Field => ({ segs: [], exists });
const fieldText = (field: Field) => field.segs.map((seg) => seg.t).join("");
function appendText(fields: Field[], text: string, glob: boolean, exists = true) {
  const field = fields.at(-1)!;
  if (text) field.segs.push({ t: text, g: glob });
  if (exists) field.exists = true;
}
/** An expansion's result laid into the fields, split on IFS when the shell would split it. */
function appendExpansion(fields: Field[], text: string, split: boolean, glob: boolean, state: State) {
  if (!split) { appendText(fields, text, glob); return; }
  const ifs = scalar(lookup("IFS", state)) ?? " \t\n";
  if (ifs === "") { appendText(fields, text, glob, text !== ""); return; }
  let pending = false;
  for (const char of text) {
    if (ifs.includes(char)) {
      if (" \t\n".includes(char)) { if (fields.at(-1)!.exists) pending = true; }
      else { fields.push(newField(true)); pending = false; }
    } else {
      if (pending) { fields.push(newField()); pending = false; }
      appendText(fields, char, glob);
    }
  }
}
type Expanded = { one: string } | { many: string[]; join?: string } | { literal: string };
function appendExpanded(fields: Field[], result: Expanded, mode: 1 | 2, state: State) {
  if ("literal" in result) { appendText(fields, result.literal, false); return; }
  if ("one" in result) { appendExpansion(fields, result.one, mode === 2, mode === 2, state); return; }
  if (mode === 1 && result.join !== undefined) { appendText(fields, result.many.join(result.join), false); return; }
  result.many.forEach((item, index) => {
    if (index > 0) fields.push(newField(mode === 1));
    appendExpansion(fields, item, mode === 2, mode === 2, state);
    if (mode === 1) fields.at(-1)!.exists = true;
  });
  if (result.many.length === 0 && mode === 1) fields.at(-1)!.exists = true;
}

/** A fragment read as one string: quotes off, tilde and parameter expansion done, no splitting or pathname step. */
function expandString(fragment: string, state: State, ctx: Ctx, tilde: "start" | "colon" | "none" = "start"): string {
  if (ctx.depth > 32) return fragment;
  return expandChunks(scanFragment(fragment), state, { ...ctx, depth: ctx.depth + 1 }, tilde);
}
function expandChunks(word: RawWord, state: State, ctx: Ctx, tilde: "start" | "colon" | "none"): string {
  let chunks = word;
  if (tilde === "start") chunks = tildeExpand(chunks, state);
  if (tilde === "colon") {
    chunks = chunks.flatMap((chunk, index): Chunk[] => {
      if (chunk.m !== 2 || chunk.sub || chunk.array) return [chunk];
      // A `~` at the head or after a colon of an assignment value is the home directory, `PATH=~/bin:$PATH` style.
      const pieces: Chunk[] = [];
      let rest = chunk.t;
      let head = index === 0;
      for (;;) {
        const match = (head ? /^~(\+|-|[A-Za-z_][\w-]*)?(?=$|\/|:)/ : /^:~(\+|-|[A-Za-z_][\w-]*)?(?=$|\/|:)/).exec(rest);
        const home = match ? tildeHome(match[1], state) : undefined;
        if (match && home !== undefined) {
          if (!head) pieces.push({ t: ":", m: 2 });
          pieces.push({ t: home, m: 0 });
          rest = rest.slice(match[0].length);
          head = false;
          continue;
        }
        const colon = rest.indexOf(":", head ? 0 : 1);
        if (colon === -1) { if (rest) pieces.push({ t: rest, m: 2 }); break; }
        pieces.push({ t: rest.slice(0, colon), m: 2 });
        rest = rest.slice(colon);
        head = false;
        if (rest === ":") { pieces.push({ t: ":", m: 2 }); break; }
      }
      return pieces;
    });
  }
  const fields = [newField(true)];
  for (const chunk of chunks) applyChunk(fields, chunk, state, ctx, false);
  return fields.map(fieldText).join(" ");
}

/** One chunk laid into the fields: literal text, or its expansions read in place. */
function applyChunk(fields: Field[], chunk: Chunk, state: State, ctx: Ctx, splitting: boolean) {
  if (chunk.array) { appendText(fields, chunk.t, false); return; }
  if (chunk.sub !== undefined) {
    const value = chunk.arith ? arithSubstitution(chunk, state, ctx) : substitution(chunk.sub, state, ctx);
    if (value === UNKNOWN) appendText(fields, chunk.t, false);
    else appendExpansion(fields, value, splitting && chunk.m === 2, chunk.m === 2, state);
    return;
  }
  if (chunk.m === 0) { appendText(fields, chunk.t, false); return; }
  const mode = chunk.m;
  let text = "";
  const flush = () => {
    if (text) appendText(fields, text, mode === 2);
    else if (mode === 1) fields.at(-1)!.exists = true;
    text = "";
  };
  for (let i = 0; i < chunk.t.length; i++) {
    const c = chunk.t[i]!;
    if (c === "`" && mode === 2) {
      flush();
      const close = endOfBackticks(chunk.t, i);
      const value = substitution(chunk.t.slice(i + 1, close), state, ctx);
      if (value === UNKNOWN) appendText(fields, chunk.t.slice(i, close + 1), false);
      else appendExpansion(fields, value, splitting, true, state);
      i = close;
      continue;
    }
    if (c !== "$") { text += c; continue; }
    const parsed = parseDollar(chunk.t, i, state, ctx);
    if (!parsed) { text += c; continue; }
    flush();
    if (splitting) appendExpanded(fields, parsed.result, mode, state);
    else if ("literal" in parsed.result) appendText(fields, parsed.result.literal, false);
    else if ("one" in parsed.result) appendText(fields, parsed.result.one, false);
    else appendText(fields, parsed.result.many.join(parsed.result.join ?? " "), false);
    i = parsed.next - 1;
  }
  flush();
}

/** A whole word expanded as the shell expands an operand: brace, tilde, parameter, splitting, pathname. */
function expandWord(word: RawWord, state: State, ctx: Ctx): string[] {
  const out: string[] = [];
  for (const variant of braceVariants(word, ctx)) {
    const fields = [newField()];
    for (const chunk of tildeExpand(variant, state)) applyChunk(fields, chunk, state, ctx, true);
    for (const field of fields) {
      if (!field.exists) continue;
      const mask: boolean[] = [];
      for (const seg of field.segs) for (const _char of seg.t) mask.push(seg.g);
      out.push(...pathname({ text: fieldText(field), mask }, state, ctx));
      if (out.length >= CAP) { ctx.truncated.hit = true; return out.slice(0, CAP); }
    }
  }
  return out;
}
const expandWords = (words: RawWord[], state: State, ctx: Ctx) => words.flatMap((word) => expandWord(word, state, ctx));

/** The `$…` at `i` in a chunk, expanded; undefined when the `$` is only itself. */
function parseDollar(s: string, i: number, state: State, ctx: Ctx): { next: number; result: Expanded } | undefined {
  const next = s[i + 1] ?? "";
  if (next === "(") {
    const close = endOfSubstitution(s, i + 1);
    const chunk: Chunk = { t: s.slice(i, close + 1), m: 2, sub: s.slice(i + 2, close), arith: s[i + 2] === "(" };
    const value = chunk.arith ? arithSubstitution(chunk, state, ctx) : substitution(chunk.sub!, state, ctx);
    return { next: close + 1, result: value === UNKNOWN ? { literal: chunk.t } : { one: value } };
  }
  if (next === "{") {
    const close = endOfBraced(s, i);
    return { next: close + 1, result: braced(s.slice(i + 2, close), s.slice(i, close + 1), state, ctx) };
  }
  if (/[A-Za-z_]/.test(next)) {
    const name = /^[A-Za-z_]\w*/.exec(s.slice(i + 1))![0];
    return { next: i + 1 + name.length, result: plainValue(name, undefined, "$" + name, state) };
  }
  if (/[0-9@*#?$!_-]/.test(next)) {
    return { next: i + 2, result: plainValue(next, undefined, "$" + next, state) };
  }
  return undefined;
}

/** A name's plain value: the positional and special parameters included, an unset name left as written. */
function plainValue(name: string, subscript: string | undefined, original: string, state: State): Expanded {
  if (name === "@" || name === "*") {
    if (!Array.isArray(state.pos)) return { literal: original };
    const ifs = scalar(lookup("IFS", state)) ?? " \t\n";
    return { many: state.pos, join: name === "*" ? (ifs[0] ?? "") : undefined };
  }
  if (name === "#") return Array.isArray(state.pos) ? { one: String(state.pos.length) } : { literal: original };
  if (name === "$") return { one: String(process.pid) };
  if (/^\d+$/.test(name)) {
    const index = Number(name);
    if (index === 0 || !Array.isArray(state.pos)) return { literal: original };
    return { one: state.pos[index - 1] ?? "" };
  }
  if ("?*!-".includes(name)) return { literal: original };
  const value = lookup(name, state);
  if (value === undefined || value === UNKNOWN) return { literal: original };
  if (subscript === "@" || subscript === "*") {
    const items = Array.isArray(value) ? value : value === "" ? [] : [value];
    const ifs = scalar(lookup("IFS", state)) ?? " \t\n";
    return { many: items, join: subscript === "*" ? (ifs[0] ?? "") : undefined };
  }
  if (subscript !== undefined) {
    const index = evalArith(subscript, cloneState(state));
    if (index === undefined) return { literal: original };
    const items = Array.isArray(value) ? value : [value];
    return { one: items[index < 0 ? items.length + index : index] ?? "" };
  }
  return { one: scalar(value) ?? "" };
}

/** Split a `${…}` operator's tail at a top-level `/`, past nested expansions and quotes. */
function splitTop(s: string, separator: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\") i++;
    else if (c === "'") i = endOfSingle(s, i);
    else if (c === '"') i = endOfDouble(s, i);
    else if (c === "`") i = endOfBackticks(s, i);
    else if (c === "$" && s[i + 1] === "(") i = endOfSubstitution(s, i + 1);
    else if (c === "$" && s[i + 1] === "{") i = endOfBraced(s, i);
    else if (c === separator) { parts.push(s.slice(start, i)); start = i + 1; }
  }
  parts.push(s.slice(start));
  return parts;
}

/** The `${…}` family: defaults, assignment, alternates, trims, replacements, case, substrings, lengths, indirect. */
function braced(inner: string, original: string, state: State, ctx: Ctx): Expanded {
  const length = /^#([A-Za-z_]\w*|\d+|[@*])(?:\[([^\]]*)\])?$/.exec(inner);
  if (length) {
    const value = plainValue(length[1]!, length[2], original, state);
    if ("literal" in value) return value;
    if ("many" in value) return { one: String(value.many.length) };
    return { one: String(value.one.length) };
  }
  const indirect = /^!([A-Za-z_]\w*)(\[@\]|\[\*\])?$/.exec(inner);
  if (indirect) {
    if (indirect[2]) {
      const value = lookup(indirect[1]!, state);
      if (value === undefined || value === UNKNOWN) return { literal: original };
      const items = Array.isArray(value) ? value : value === "" ? [] : [value];
      return { many: items.map((_item, index) => String(index)) };
    }
    const target = scalar(lookup(indirect[1]!, state));
    if (target === undefined) return { literal: original };
    return plainValue(target, undefined, original, state);
  }
  const head = /^([A-Za-z_]\w*|\d+|[@*#?$!_-])(?:\[([^\]]*)\])?/.exec(inner);
  if (!head) return { literal: original };
  const name = head[1]!, subscript = head[2], rest = inner.slice(head[0].length);
  if (rest === "") return plainValue(name, subscript, original, state);
  const raw = /^\d+$/.test(name) || "@*#?$!-".includes(name) ? undefined : lookup(name, state);
  if (raw === UNKNOWN) return { literal: original };
  const base = plainValue(name, subscript, original, state);
  const many = "many" in base ? base.many : undefined;
  const one = "one" in base ? base.one : undefined;
  const isSet = Array.isArray(state.pos) && (/^\d+$/.test(name) || name === "@" || name === "*")
    ? true : raw !== undefined || one !== undefined;
  const isEmpty = many ? many.length === 0 : (one ?? "") === "";
  const wordOf = (fragment: string) => expandString(fragment, state, ctx);
  const each = (fn: (value: string) => string): Expanded =>
    many ? { many: many.map(fn), join: "many" in base ? base.join : undefined } : { one: fn(one ?? "") };

  const fallback = /^(:[-=?+]|[-=?+])([\s\S]*)$/.exec(rest);
  if (fallback) {
    const op = fallback[1]!, colon = op.startsWith(":");
    const missing = !isSet || (colon && isEmpty);
    if (op.endsWith("-")) return missing ? { one: wordOf(fallback[2]!) } : base;
    if (op.endsWith("+")) return missing ? { one: "" } : { one: wordOf(fallback[2]!) };
    if (op.endsWith("?")) return missing ? { one: "" } : base;
    // `:=` and `=` set the name as they expand, so a later word on the line reads the default back.
    if (!missing) return base;
    const value = wordOf(fallback[2]!);
    if (/^[A-Za-z_]\w*$/.test(name) && subscript === undefined) state.env.set(name, value);
    return { one: value };
  }
  if (rest.startsWith(":")) {
    const tail = rest.slice(1);
    const parts = splitTop(tail, ":");
    const offset = evalArith(parts[0]!.trim() === "" ? "0" : parts[0]!, cloneState(state));
    if (offset === undefined) return { literal: original };
    const size = parts.length > 1 ? evalArith(parts.slice(1).join(":"), cloneState(state)) : undefined;
    if (parts.length > 1 && size === undefined) return { literal: original };
    const slice = <T,>(items: T[]): T[] => {
      const from = offset < 0 ? Math.max(items.length + offset, 0) : offset;
      const to = size === undefined ? items.length : size < 0 ? items.length + size : from + size;
      return items.slice(from, Math.max(to, from));
    };
    return many ? { many: slice(many), join: "many" in base ? base.join : undefined }
      : { one: slice([...(one ?? "")]).join("") };
  }
  const trim = /^(##?|%%?)([\s\S]*)$/.exec(rest);
  if (trim) {
    const pattern = globRegex(expandString(trim[2]!, state, ctx, "none"));
    const longest = trim[1]!.length === 2;
    return each((value) => {
      const lengths = [...Array(value.length + 1).keys()];
      if (longest) lengths.reverse();
      for (const at of lengths) {
        if (trim[1]!.startsWith("#") && pattern.test(value.slice(0, at))) return value.slice(at);
        if (trim[1]!.startsWith("%") && pattern.test(value.slice(value.length - at))) return value.slice(0, value.length - at);
      }
      return value;
    });
  }
  const replace = /^(\/\/|\/#|\/%|\/)([\s\S]*)$/.exec(rest);
  if (replace) {
    const parts = splitTop(replace[2]!, "/");
    const pattern = expandString(parts[0]!, state, ctx, "none");
    const replacement = expandString((parts[1] ?? "").replace(/(?<!\\)&/g, "\0").replace(/\\&/g, "&"), state, ctx, "none");
    const regex = globRegex(pattern);
    const anchored = replace[1] === "/#" ? new RegExp(`^${regex.source.slice(1, -1)}`, "s")
      : replace[1] === "/%" ? new RegExp(`${regex.source.slice(1, -1)}$`, "s")
      : new RegExp(regex.source.slice(1, -1), replace[1] === "//" ? "gs" : "s");
    return each((value) => value.replace(anchored, (matched) => replacement.replaceAll("\0", matched)));
  }
  const casing = /^(\^\^?|,,?|~~?)([\s\S]*)$/.exec(rest);
  if (casing) {
    const pattern = casing[2] ? globRegex(expandString(casing[2], state, ctx, "none")) : undefined;
    const flip = (char: string) => {
      if (pattern && !pattern.test(char)) return char;
      if (casing[1]!.startsWith("^")) return char.toUpperCase();
      if (casing[1]!.startsWith(",")) return char.toLowerCase();
      return char === char.toUpperCase() ? char.toLowerCase() : char.toUpperCase();
    };
    return each((value) => casing[1]!.length === 2
      ? [...value].map(flip).join("")
      : value.replace(/./s, flip));
  }
  const transform = /^@([QEUuLl])$/.exec(rest);
  if (transform) {
    return each((value) => {
      switch (transform[1]) {
        case "Q": return "'" + value.replaceAll("'", "'\\''") + "'";
        case "E": return decodeEscapes(value);
        case "U": return value.toUpperCase();
        case "u": return value.replace(/^./s, (char) => char.toUpperCase());
        case "L": return value.toLowerCase();
        default: return value.replace(/^./s, (char) => char.toLowerCase());
      }
    });
  }
  return { literal: original };
}

/** `printf`'s format read with its arguments, for the formats a path is built with. */
function printfFormat(format: string, args: string[]): string | typeof UNKNOWN {
  let out = "", at = 0;
  const specs = /%([-+ #0]*)(\d+|\*)?(?:\.(\d+|\*))?([diouxXeEfFgGcsb%])/g;
  let last = 0;
  for (let match = specs.exec(format); match; match = specs.exec(format)) {
    out += format.slice(last, match.index);
    last = match.index + match[0].length;
    const [, flags, widthText, precisionText, kind] = match as unknown as [string, string, string | undefined, string | undefined, string];
    if (kind === "%") { out += "%"; continue; }
    let width = widthText === "*" ? Number(args[at++]) : Number(widthText ?? 0);
    const precision = precisionText === "*" ? Number(args[at++]) : precisionText === undefined ? undefined : Number(precisionText);
    if (Number.isNaN(width)) width = 0;
    const arg = args[at++] ?? "";
    let piece: string;
    if (kind === "s") piece = precision === undefined ? arg : arg.slice(0, precision);
    else if (kind === "b") piece = decodeEscapes(arg);
    else if (kind === "c") piece = arg[0] ?? "";
    else if ("diouxX".includes(kind)) {
      const value = Math.trunc(Number(arg) || 0);
      piece = kind === "o" ? value.toString(8) : kind === "x" || kind === "X" ? value.toString(16) : String(value);
      if (kind === "X") piece = piece.toUpperCase();
      if (precision !== undefined) piece = piece.padStart(precision, "0");
    } else {
      const value = Number(arg) || 0;
      piece = kind === "e" || kind === "E" ? value.toExponential(precision ?? 6)
        : kind === "g" || kind === "G" ? String(Number(value.toPrecision(precision ?? 6)))
        : value.toFixed(precision ?? 6);
      if (kind === "E" || kind === "G") piece = piece.toUpperCase();
    }
    out += flags.includes("-") ? piece.padEnd(width) : piece.padStart(width, flags.includes("0") && kind !== "s" ? "0" : " ");
  }
  out += format.slice(last);
  if (/%[^%]/.test(format.replace(specs, ""))) return UNKNOWN;
  // A format with more arguments than specs runs again over the rest, as printf does.
  if (at < args.length && /%[-+ #0-9.*]*[diouxXeEfFgGcsb]/.test(format)) {
    const rest = printfFormat(format, args.slice(at));
    return rest === UNKNOWN ? UNKNOWN : out + rest;
  }
  return out;
}

/** `$((…))`, or `$((…); …)` read as the subshell it is when the arithmetic does not parse. */
function arithSubstitution(chunk: Chunk, state: State, ctx: Ctx): string | typeof UNKNOWN {
  const inner = chunk.sub!;
  const expr = inner.startsWith("(") && inner.endsWith(")") ? inner.slice(1, -1) : inner;
  const value = evalArith(expr, state);
  return value === undefined ? substitution(inner, state, ctx) : String(value);
}

/**
 * A command substitution whose result the line determines: `echo`, `printf`, `pwd`, `basename`, `dirname`,
 * `realpath`/`readlink -f`, `whoami`, `hostname`, `git rev-parse --show-toplevel`, after any
 * `cd`s and assignments inside it. Anything else is unreadable here and left as written.
 */
function substitution(inner: string, state: State, ctx: Ctx): string | typeof UNKNOWN {
  if (ctx.depth >= 8 || inner.trim() === "") return inner.trim() === "" ? "" : UNKNOWN;
  const segments = segmentsInternal(inner, state.dir, cloneState(state), { dirs: ctx.dirs, depth: ctx.depth + 1 });
  const last = segments.at(-1);
  if (!last) return "";
  const lead = segments.slice(0, -1);
  if (!lead.every(({ words }) => words.length === 0 || ["cd", "pushd", "popd", "export", "declare", "local", "readonly", "typeset", "true", ":"].includes(words[0]!))) return UNKNOWN;
  const [verb, ...args] = last.words;
  const strip = (text: string) => text.replace(/\n+$/, "");
  switch (verb) {
    case undefined: return "";
    case "pwd": return last.dir;
    case "whoami": try { return os.userInfo().username; } catch { return UNKNOWN; }
    case "hostname": return os.hostname();
    case "echo": {
      let escapes = false, at = 0;
      for (; /^-[neE]+$/.test(args[at] ?? ""); at++) {
        if (args[at]!.includes("e")) escapes = true;
        if (args[at]!.includes("E")) escapes = false;
      }
      if (args[at] === "--") at++;
      const text = args.slice(at).join(" ");
      return strip(escapes ? decodeEscapes(text) : text);
    }
    case "printf": {
      if (args.length === 0) return UNKNOWN;
      const text = printfFormat(args[0]!, args.slice(1));
      return text === UNKNOWN ? UNKNOWN : strip(text);
    }
    case "basename": {
      const operands = args.filter((arg) => !arg.startsWith("-"));
      if (operands.length < 1 || operands.length > 2) return UNKNOWN;
      let name = operands[0]!.replace(/\/+$/, "").split("/").at(-1) || "/";
      if (operands[1] && name.length > operands[1].length && name.endsWith(operands[1])) name = name.slice(0, -operands[1].length);
      return name;
    }
    case "dirname": {
      const operands = args.filter((arg) => !arg.startsWith("-"));
      if (operands.length !== 1) return UNKNOWN;
      const trimmed = operands[0]!.replace(/\/+$/, "");
      const slash = trimmed.lastIndexOf("/");
      return slash === -1 ? "." : slash === 0 ? "/" : trimmed.slice(0, slash);
    }
    case "realpath": case "readlink": {
      const operands = args.filter((arg) => !arg.startsWith("-"));
      if (operands.length !== 1) return UNKNOWN;
      if (verb === "readlink" && !args.some((arg) => /^-[a-z]*[fme]/.test(arg))) {
        try { return fs.readlinkSync(path.resolve(last.dir, operands[0]!)); } catch { return UNKNOWN; }
      }
      const resolved = path.resolve(last.dir, operands[0]!);
      try { return fs.realpathSync(resolved); } catch { return args.includes("-m") || verb === "realpath" ? resolved : UNKNOWN; }
    }
    case "git":
      return args.join(" ") === "rev-parse --show-toplevel"
        ? projectOf(path.join(last.dir, "-")) ?? UNKNOWN : UNKNOWN;
    default: return UNKNOWN;
  }
}

const ASSIGN_BUILTINS = new Set(["export", "declare", "local", "readonly", "typeset"]);
interface Assignment { name: string; append: boolean; subscript?: string; value: RawWord; array?: RawWord[] }
/** A raw word read as an assignment, when it is one: `t=…`, `t+=…`, `a[1]=…`, `a=(…)`. */
function parseAssignment(word: RawWord): Assignment | undefined {
  const first = word[0];
  if (!first || first.m !== 2 || first.sub || first.array) return undefined;
  const match = /^([A-Za-z_]\w*)(?:\[([^\]]+)\])?(\+)?=/.exec(first.t);
  if (!match) return undefined;
  const rest = first.t.slice(match[0].length);
  if (rest === "" && word[1]?.array) {
    return { name: match[1]!, append: match[3] === "+", subscript: match[2], value: [], array: word[1].array };
  }
  return {
    name: match[1]!, append: match[3] === "+", subscript: match[2],
    value: [...(rest ? [{ t: rest, m: 2 as const }] : []), ...word.slice(1)],
  };
}
/** An assignment applied to the state: its value expanded as an assignment value expands, no splitting. */
function applyAssignment(assignment: Assignment, state: State, ctx: Ctx, integer = false): string {
  const { name, append, subscript } = assignment;
  if (assignment.array) {
    const elements = assignment.array.flatMap((element) =>
      /^\[[^\]]+\]=/.test(rawText(element)) ? [] : expandWord(element, state, ctx));
    const associative = assignment.array.some((element) => /^\[[^\]]+\]=/.test(rawText(element)));
    const before = lookup(name, state);
    const value: Value = associative ? UNKNOWN
      : append && Array.isArray(before) ? [...before, ...elements]
      : append && typeof before === "string" && before !== "" ? [before, ...elements]
      : elements;
    state.env.set(name, value);
    return `${name}=(${elements.join(" ")})`;
  }
  let value = expandChunks(assignment.value, state, ctx, "colon");
  if (integer) {
    const numeric = evalArith(value === "" ? "0" : value, state);
    if (numeric === undefined) { state.env.set(name, UNKNOWN); return `${name}=${value}`; }
    value = String(numeric);
  }
  const before = lookup(name, state);
  if (subscript !== undefined) {
    const index = evalArith(subscript, cloneState(state));
    if (index === undefined || before === UNKNOWN) { state.env.set(name, UNKNOWN); return `${name}[${subscript}]=${value}`; }
    const items = Array.isArray(before) ? [...before] : typeof before === "string" && before !== "" ? [before] : [];
    const at = index < 0 ? items.length + index : index;
    items[at] = append ? (items[at] ?? "") + value : value;
    state.env.set(name, items);
    return `${name}[${subscript}]=${value}`;
  }
  if (append && Array.isArray(before)) {
    const items = [...before];
    items[0] = (items[0] ?? "") + value;
    state.env.set(name, items);
  } else {
    state.env.set(name, append && typeof before === "string" ? before + value : append && before === UNKNOWN ? UNKNOWN : value);
  }
  return `${name}=${value}`;
}
const assignmentText = (word: string) => /^([A-Za-z_]\w*)(?:\[([^\]]+)\])?(\+)?=([\s\S]*)$/.exec(word);

/** One simple command of a shell line: its words expanded, where it runs, and the files its redirections write. */
export interface Segment { words: string[]; dir: string; writes: string[] }

/** A segment processed: its words and writes expanded, and the state the line carries past it. */
function processSegment(rawWords: RawWord[], rawWrites: RawWord[], rawHere: RawWord | undefined,
  given: State, ctx: Ctx): { segment: Segment; state: State } {
  const state = cloneState(given);
  const startDir = state.dir;
  // `do t=$f`, `then export t=x`: the keyword is not the command, and what follows it still runs here.
  let keyword = 0;
  while (keyword < rawWords.length &&
      ["then", "do", "else", "elif", "if", "while", "until", "!", "{"].includes(rawText(rawWords[keyword]!))) keyword++;
  const prefix = rawWords.slice(0, keyword).map(rawText);
  rawWords = rawWords.slice(keyword);
  let leading = 0;
  while (leading < rawWords.length && parseAssignment(rawWords[leading]!)) leading++;
  let words: string[];
  let applied = false;
  if (rawWords.length > 0 && leading === rawWords.length) {
    for (const word of rawWords) applyAssignment(parseAssignment(word)!, state, ctx);
    words = [];
  } else if (leading > 0) {
    // A prefix assignment is the command's environment, not the line's: its words expand with the old values.
    const texts = rawWords.slice(0, leading).map((word) => {
      const assignment = parseAssignment(word)!;
      const value = assignment.array
        ? "(" + assignment.array.flatMap((element) => expandWord(element, state, ctx)).join(" ") + ")"
        : expandChunks(assignment.value, state, ctx, "colon");
      return `${assignment.name}=${value}`;
    });
    words = [...texts, ...expandWords(rawWords.slice(leading), state, ctx)];
  } else if (rawWords.length > 0 && ASSIGN_BUILTINS.has(path.basename(rawText(rawWords[0]!)))) {
    // `export t={a,b}` brace-expands into two assignments and the last stands; `export t=$u` does not split.
    applied = true;
    words = [rawText(rawWords[0]!)];
    let options = true, integer = false, array = false, associative = false, nameref = false;
    for (const raw of rawWords.slice(1)) {
      const text = rawText(raw);
      if (options && text === "--") { options = false; words.push(text); continue; }
      if (options && /^[-+][a-zA-Z]+$/.test(text)) {
        integer = text.includes("i"); array = text.includes("a");
        associative = text.includes("A"); nameref = text.includes("n");
        words.push(text);
        continue;
      }
      options = false;
      for (const variant of braceVariants(raw, ctx)) {
        const assignment = parseAssignment(variant);
        if (assignment && !associative && !nameref) words.push(applyAssignment(assignment, state, ctx, integer));
        else if (assignment) { state.env.set(assignment.name, UNKNOWN); words.push(text); }
        else {
          for (const expanded of expandWord(variant, state, ctx)) {
            words.push(expanded);
            if (/^[A-Za-z_]\w*$/.test(expanded) && lookup(expanded, state) === undefined) {
              state.env.set(expanded, associative || nameref ? UNKNOWN : array ? [] : "");
            }
          }
        }
      }
    }
  } else {
    words = expandWords(rawWords, state, ctx);
  }
  words = [...prefix, ...words];
  const writes = rawWrites.flatMap((raw) => {
    const expanded = expandWord(raw, state, ctx);
    // A redirection naming two files, or none, is refused by the shell and writes nothing.
    return expanded.length === 1 && expanded[0] !== "" ? expanded : [];
  });

  let at = 0;
  while (at < words.length && assignmentText(words[at]!)) at++;
  while (at < words.length && ["then", "do", "else", "elif", "if", "while", "until", "!", "{"].includes(words[at]!)) at++;
  const wrapped = at < words.length && Object.hasOwn(WRAPPERS, path.basename(words[at]!)) &&
    !["then", "do", "else", "elif", "if", "while", "until", "!", "{"].includes(words[at]!);
  const [verb, ...args] = wrapped ? [] : words.slice(at);
  const move = (target: string | undefined) => {
    if (target === undefined || /[$`]/.test(target)) return;
    state.old = state.dir;
    state.dir = path.resolve(state.dir, target);
    state.env.set("PWD", state.dir);
    state.env.set("OLDPWD", state.old);
  };
  if (verb !== undefined && ASSIGN_BUILTINS.has(verb) && !applied) {
    for (const arg of args) {
      const match = assignmentText(arg);
      if (match) {
        applyAssignment({ name: match[1]!, subscript: match[2], append: match[3] === "+",
          value: [{ t: match[4]!, m: 0 }] }, state, ctx);
      } else if (/^[A-Za-z_]\w*$/.test(arg) && lookup(arg, state) === undefined) state.env.set(arg, "");
    }
  } else if (verb === "unset") {
    for (const arg of args) {
      if (arg.startsWith("-")) continue;
      const match = /^([A-Za-z_]\w*)(?:\[([^\]]+)\])?$/.exec(arg);
      if (!match) continue;
      const before = lookup(match[1]!, state);
      if (match[2] !== undefined && Array.isArray(before)) {
        const items = [...before];
        const index = evalArith(match[2], cloneState(state));
        if (index !== undefined) items.splice(index < 0 ? items.length + index : index, 1);
        state.env.set(match[1]!, items);
      } else state.env.set(match[1]!, "");
    }
  } else if (verb === "set") {
    if (args[0] === "--") state.pos = args.slice(1);
    else if (args.length && args.every((arg) => /^[-+][a-zA-Z]+$/.test(arg) || arg === "pipefail" || arg === "errexit" || arg === "nounset" || arg === "xtrace")) { /* options only */ }
    else if (args.length) state.pos = args;
  } else if (verb === "shift") {
    if (Array.isArray(state.pos)) state.pos = state.pos.slice(Math.max(Number(args[0] ?? 1) || 0, 0));
  } else if (verb === "printf") {
    const flag = args.findIndex((arg) => arg === "-v" || /^-v./.test(arg));
    if (flag !== -1) {
      const name = args[flag] === "-v" ? args[flag + 1] : args[flag]!.slice(2);
      const rest = args.slice(flag + (args[flag] === "-v" ? 2 : 1));
      if (name && /^[A-Za-z_]\w*$/.test(name)) {
        const value = rest.length ? printfFormat(rest[0]!, rest.slice(1)) : UNKNOWN;
        state.env.set(name, value === UNKNOWN ? UNKNOWN : value);
      }
    }
  } else if (verb === "read") {
    let arrayName: string | undefined;
    const names: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!;
      if (arg === "--") { names.push(...args.slice(i + 1)); break; }
      if (/^-[a-zA-Z]+$/.test(arg)) {
        if (arg.includes("a")) arrayName = arg.endsWith("a") ? args[++i] : arg.slice(arg.indexOf("a") + 1);
        else if (/[pdnNtUu]$/.test(arg)) i++;
        continue;
      }
      names.push(arg);
    }
    const value = rawHere ? expandChunks(rawHere, state, ctx, "start") : undefined;
    if (arrayName) {
      state.env.set(arrayName, value === undefined ? UNKNOWN : value.trim() === "" ? [] : value.trim().split(/\s+/));
    } else if (names.length === 0) {
      state.env.set("REPLY", value ?? UNKNOWN);
    } else if (value === undefined) {
      for (const name of names) state.env.set(name, UNKNOWN);
    } else {
      let rest = value.replace(/^\s+/, "");
      names.forEach((name, index) => {
        if (index === names.length - 1) { state.env.set(name, rest.replace(/\s+$/, "")); return; }
        const match = /^(\S+)\s+/.exec(rest);
        state.env.set(name, match ? match[1]! : rest);
        rest = match ? rest.slice(match[0].length) : "";
      });
    }
  } else if (verb === "let") {
    for (const arg of args) evalArith(arg, state);
  } else if (verb !== undefined && /^\(\([\s\S]*\)\)$/.test(verb)) {
    evalArith(verb.slice(2, -2), state);
  } else if (verb === "cd" || verb === "pushd" || verb === "popd") {
    const operands: string[] = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--") { operands.push(...args.slice(i + 1)); break; }
      if (/^-[LPe@ns]+$/.test(args[i]!)) continue;
      operands.push(args[i]!);
    }
    if (verb === "cd") {
      if (operands.length <= 1) move(operands[0] === undefined ? os.homedir() : operands[0] === "-" ? state.old : operands[0]);
    } else if (verb === "pushd") {
      if (operands.length === 0) {
        const top = state.stack.at(-1);
        if (top !== undefined) { state.stack[state.stack.length - 1] = state.dir; move(top); }
      } else if (operands.length === 1 && !/^[+-]\d+$/.test(operands[0]!) && !/[$`]/.test(operands[0]!)) {
        state.stack.push(state.dir);
        move(operands[0]);
      }
    } else if (operands.length === 0) {
      move(state.stack.pop());
    }
  }
  return { segment: { words: simple(words), dir: startDir, writes }, state };
}

/** The elements of an `a=(…)` array opening at `i`, and where it closes. */
function scanArray(s: string, i: number): { elements: RawWord[]; next: number } {
  const elements: RawWord[] = [];
  let j = i + 1;
  for (;;) {
    while (j < s.length && /[\s]/.test(s[j]!)) j++;
    if (s[j] === "#") { while (j < s.length && s[j] !== "\n") j++; continue; }
    if (j >= s.length) return { elements, next: j };
    if (s[j] === ")") return { elements, next: j + 1 };
    const { word, next } = scanWord(s, j);
    if (next === j) { j++; continue; }
    elements.push(word);
    j = next;
  }
}

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out,
 * every word expanded where it runs, each command's directory after the `cd`s before it, a subshell's state
 * kept inside it, a pipeline's or background command's assignments left behind with it, and a `for` body's
 * commands read once per value the loop takes.
 */
function segmentsInternal(command: string, cwd: string, initial?: State, givenCtx?: Ctx): Segment[] {
  const ctx: Ctx = givenCtx ?? { dirs: new Map(), depth: 0, truncated: { hit: false } };
  let state: State = initial ? cloneState(initial) : { env: new Map(), pos: undefined, dir: cwd, old: undefined, stack: [] };
  const out: Segment[] = [];
  let loops: { name: string; values: string[]; final?: string }[] = [];
  const saved: { state: State; loops: typeof loops }[] = [];
  let rawWords: RawWord[] = [], rawWrites: RawWord[] = [], rawHere: RawWord | undefined;
  let word: RawWord = [], started = false;
  let redirect: "write" | "read" | "here" | undefined;
  let heredocs: string[] = [];
  let volatileNext = false;
  const endWord = () => {
    if (started) {
      if (redirect === "write") rawWrites.push(word);
      else if (redirect === "here") rawHere = word;
      else if (redirect === undefined) rawWords.push(word);
      redirect = undefined;
    }
    word = [];
    started = false;
  };
  const expandWrites = (inState: State) => rawWrites.flatMap((raw) => {
    const expanded = expandWord(raw, inState, ctx);
    return expanded.length === 1 && expanded[0] !== "" ? expanded : [];
  });
  const processCurrent = (volatile: boolean) => {
    endWord();
    if (rawWords.length === 0 && rawWrites.length === 0 && rawHere === undefined) { redirect = undefined; return; }
    let keyword = 0;
    while (keyword < rawWords.length &&
        ["then", "do", "else", "elif", "if", "while", "until", "!", "{"].includes(rawText(rawWords[keyword]!))) keyword++;
    const first = rawWords[keyword] ? rawText(rawWords[keyword]!) : "";
    if ((first === "for" || first === "select") && rawWords[keyword + 1]) {
      const second = rawText(rawWords[keyword + 1]!);
      if (second.startsWith("((") && second.endsWith("))")) {
        const [init = "", condition = "", step = ""] = splitTop(second.slice(2, -2), ";");
        const loopState = cloneState(state);
        evalArith(init, loopState);
        const name = /([A-Za-z_]\w*)/.exec(init)?.[1] ?? /([A-Za-z_]\w*)/.exec(step)?.[1] ?? "i";
        const values: string[] = [];
        for (let guard = 0; guard < 64; guard++) {
          if (condition.trim() !== "" && evalArith(condition, cloneState(loopState)) === 0) break;
          values.push(scalar(lookup(name, loopState)) ?? "");
          if (step.trim() !== "" && evalArith(step, loopState) === undefined) break;
        }
        if (values.length >= 64 && (condition.trim() === "" || evalArith(condition, cloneState(loopState)) !== 0)) ctx.truncated.hit = true;
        loops.push({ name, values: values.length ? values : [""], final: scalar(lookup(name, loopState)) });
        if (!volatile) { state = loopState; state.env.set(name, values[0] ?? ""); }
      } else if (/^[A-Za-z_]\w*$/.test(second)) {
        const allValues = rawWords[keyword + 2] && rawText(rawWords[keyword + 2]!) === "in"
          ? expandWords(rawWords.slice(keyword + 3), state, ctx) : undefined;
        if (allValues && allValues.length > 64) ctx.truncated.hit = true;
        const values = allValues ? allValues.slice(0, 64)
          : Array.isArray(state.pos) ? state.pos : ["$@"];
        loops.push({ name: second, values: values.length ? values : [""] });
        if (!volatile) state.env.set(second, values[0] ?? "");
      }
      out.push({ words: expandWords(rawWords, state, ctx), dir: state.dir, writes: expandWrites(state) });
    } else if (first === "done" && loops.length) {
      const loop = loops.pop()!;
      if (!volatile) state.env.set(loop.name, loop.final ?? loop.values.at(-1) ?? "");
      out.push({ words: expandWords(rawWords, state, ctx), dir: state.dir, writes: expandWrites(state) });
    } else {
      let combos: [string, string][][] = [[]];
      for (const loop of loops) {
        const grown = combos.flatMap((combo) => loop.values.map((value) => [...combo, [loop.name, value] as [string, string]]));
        if (grown.length > 64) ctx.truncated.hit = true;
        combos = grown.slice(0, 64);
      }
      let lastState = state;
      const seen = new Set<string>();
      for (const combo of combos) {
        const variant = cloneState(state);
        for (const [name, value] of combo) variant.env.set(name, value);
        const result = processSegment(rawWords, rawWrites, rawHere, variant, ctx);
        lastState = result.state;
        const key = JSON.stringify(result.segment);
        if (!seen.has(key)) { seen.add(key); out.push(result.segment); }
      }
      if (!volatile) state = lastState;
    }
    rawWords = [];
    rawWrites = [];
    rawHere = undefined;
    redirect = undefined;
  };
  const endSegment = (terminator: string) => {
    processCurrent(volatileNext || terminator === "|" || terminator === "&");
    volatileNext = terminator === "|";
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (c === "\\" && command[i + 1] === "\n") { i++; continue; }
    if (c === "(" && started && /^[A-Za-z_]\w*(?:\[[^\]]+\])?\+?=$/.test(rawText(word))) {
      const { elements, next } = scanArray(command, i);
      word.push({ t: command.slice(i, next), m: 2, array: elements });
      i = next - 1;
      continue;
    }
    if (c === "(" && command[i + 1] === "(" && !started && redirect === undefined) {
      // `((…))` is arithmetic, or a `for` header; `((cd gen; …))` is two subshells and falls through.
      let depth = 0, close = -1;
      for (let j = i; j < command.length; j++) {
        if (command[j] === "(") depth++;
        else if (command[j] === ")" && --depth === 0) { close = j; break; }
      }
      const inside = close === -1 ? "" : command.slice(i + 2, close - 1);
      const afterFor = rawWords.at(-1) !== undefined && rawText(rawWords.at(-1)!) === "for";
      if (close !== -1 && command[close - 1] === ")" &&
          (afterFor || (/^[A-Za-z0-9_ \t+\-*/%<>=!&|^~?:(),.$]+$/.test(inside) &&
            /(?:\+\+|--|[-+*/%&|^<>=]=?|==|!=)/.test(inside)))) {
        word = [{ t: command.slice(i, close + 1), m: 2 }];
        started = true;
        i = close;
        continue;
      }
    }
    if (c === "(" && !started && redirect === undefined) {
      endSegment(";");
      saved.push({ state: cloneState(state), loops: [...loops] });
      state = cloneState(state);
      continue;
    }
    if (c === ")" && saved.length) {
      endSegment(";");
      const restore = saved.pop()!;
      state = restore.state;
      loops = restore.loops;
      continue;
    }
    if (c === "<") {
      if (started && /^(\d+|\{[\w]+\})$/.test(rawText(word))) { word = []; started = false; }
      endWord();
      if (command[i + 1] === "<" && command[i + 2] === "<") { redirect = "here"; i += 2; continue; }
      if (command[i + 1] === "<") {
        const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(command.slice(i));
        if (tag) { heredocs.push(tag[2]!); i += tag[0].length - 1; }
        continue;
      }
      if (command[i + 1] === "&") {
        let end = i + 2;
        while (/[\d-]/.test(command[end] ?? "")) end++;
        if (command[end] === "{") { const brace = command.indexOf("}", end); if (brace !== -1) end = brace + 1; }
        i = end - 1;
        continue;
      }
      if (command[i + 1] === ">") { redirect = "write"; i++; continue; }
      redirect = "read";
      continue;
    }
    if (c === ">") {
      if (started && (/^\d+$/.test(rawText(word)) || rawText(word) === "&" || /^\{[\w]+\}$/.test(rawText(word)))) {
        word = [];
        started = false;
      }
      endWord();
      if (command[i + 1] === ">") i++;
      if (command[i + 1] === "|") i++;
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
      redirect = "write";
      continue;
    }
    if (c === "\n" || c === ";" || c === "|" || (c === "&" && command[i + 1] !== ">")) {
      const terminator = c === "|" && command[i + 1] === "|" ? "||"
        : c === "&" && command[i + 1] === "&" ? "&&" : c;
      endSegment(terminator);
      if (c === "&" && command[i + 1] === "&") i++;
      if (c === "|" && (command[i + 1] === "|" || command[i + 1] === "&")) i++;
      if (c === "\n" && heredocs.length) {
        for (const tag of heredocs) i = endOfHeredoc(command, i + 1, tag);
        heredocs = [];
      }
      continue;
    }
    if (c === " " || c === "\t" || c === "\r") { endWord(); continue; }
    if (c === "#" && !started && redirect === undefined) {
      while (i + 1 < command.length && command[i + 1] !== "\n") i++;
      continue;
    }
    const scanned = scanWord(command, i);
    if (scanned.next === i) {
      // An operator the word scanner stops at but this loop does not claim: keep it as a character.
      word.push({ t: c, m: 2 });
      started = true;
      continue;
    }
    word.push(...scanned.word);
    started = true;
    i = scanned.next - 1;
  }
  endSegment("end");
  return out;
}

/** The simple commands of a shell line, expanded as the shell expands them; see `segmentsInternal`. */
export function segments(command: string, cwd: string): Segment[] {
  return segmentsInternal(command, cwd);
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

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean).map((target) => path.resolve(dir, target));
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
const TRUNCATED_REASON = "This command expands past what the guard can read whole, so a protected path could hide in the part it dropped: split it into smaller commands.";
function decideCommand(line: string, cwd: string): Verdict {
  const ctx: Ctx = { dirs: new Map(), depth: 0, truncated: { hit: false } };
  const segs = segmentsInternal(line, cwd, undefined, ctx);
  if (ctx.truncated.hit) return { kind: "ask", reason: TRUNCATED_REASON };
  for (const { words, dir } of segs) {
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
