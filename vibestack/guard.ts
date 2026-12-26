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

interface RdScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function rdScan(args: string[], takes: Record<string, number> = {}): RdScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  const countOf = (name: string) => (Object.hasOwn(takes, name) ? takes[name] : undefined);
  const valueLike = (word: string | undefined) => word !== undefined && (!word.startsWith("-") || /^-\d/.test(word) || word === "-");
  const consume = (name: string, count: number, at: number): number => {
    if (count === -1) {
      let taken = 0;
      while (valueLike(args[at + 1])) { record(name, args[++at]!); taken++; }
      if (taken === 0) record(name, "");
      return at;
    }
    if (args[at + 1] === undefined) record(name, "");
    for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(name, args[++at]!);
    return at;
  };
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-") && !word.startsWith("+")
      || (/^-\d/.test(word) && countOf(word[1]!) === undefined && countOf(word.slice(1).split("=")[0]!) === undefined)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("+")) {
      const body = word.slice(1), eq = body.indexOf("=");
      const name = eq === -1 ? body.split("+")[0]! : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0 && eq !== -1 && /^(?:false|0|no|off|none)$/i.test(body.slice(eq + 1))) record(name, body.slice(eq + 1));
      else if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (body.includes("+")) record(name, body.slice(body.indexOf("+") + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const candidate = word.slice(word.startsWith("--") ? 2 : 1).split(/[:=]/)[0]!;
    if (word.startsWith("--") || (word.length > 2 && countOf(candidate) !== undefined)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name) ?? countOf(candidate);
      if (count === 0 && eq !== -1 && /^(?:false|0|no|off|none)$/i.test(body.slice(eq + 1))) record(name, body.slice(eq + 1));
      else if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (body.includes(":") && countOf(candidate) !== undefined) record(candidate, body.slice(body.indexOf(":") + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = countOf(letter);
      if (count === undefined || count === 0) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached && !attached.startsWith(":")) record(letter, attached);
      else at = consume(attached ? letter + attached : letter, count, at);
      break;
    }
  }
  return { operands, options, flags };
}

function rdCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
      let next = at + 1;
      const values = new Set(["--filter", "-F", "--filter-prod", "-C", "--dir", "--prefix", "--workspace", "--cwd", "--package", "-p", "--call", "-c", "--registry", "--userconfig", "--node-options"]);
      for (; words[next]?.startsWith("-"); next++) if (values.has(words[next]!.split("=")[0]!)) next++;
      if (/^(?:exec|dlx|x)$/.test(words[next] ?? "")) { at = next + 1; continue; }
      if (/^(?:npx|pnpx|bunx|yarn)$/.test(verb) && words[next] !== undefined && !/^(?:run|run-script)$/.test(words[next]!)) { at = next; continue; }
      break;
    }
    if (verb === "bun" && words[at + 1] === "x") { at += 2; continue; }
    if (verb === "deno" && words[at + 1] === "x") { at += 2; continue; }
    if (/^(?:uv|pipx|poetry|hatch|pdm)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!.split("=")[0]!)) at++;
      continue;
    }
    if ((verb === "uv" && words[at + 1] === "tool" && words[at + 2] === "run")
      || (verb === "pipx" && words[at + 1] === "run")) {
      at += verb === "uv" ? 3 : 2;
      const values = new Set(["--with", "--python", "--package", "--from", "--spec", "--index-url", "--pip-args"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!.split("=")[0]!)) at++;
      continue;
    }
    if (verb === "uvx") {
      at++;
      const values = new Set(["--from", "--with", "--python", "--package", "--index-url"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!.split("=")[0]!)) at++;
      continue;
    }
    if (/^(?:conda|micromamba|mamba)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["-n", "--name", "-p", "--prefix", "--cwd"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!.split("=")[0]!)) at++;
      continue;
    }
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    if (verb === "stdbuf") {
      at++;
      const values = new Set(["-i", "--input", "-o", "--output", "-e", "--error"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (!word.includes("=") && values.has(word)) at++;
      }
      continue;
    }
    if (verb === "timeout") {
      at++;
      const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (!word.includes("=") && values.has(word)) at++;
      }
      if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
      continue;
    }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/") && !rest[0].startsWith("@")) rest[0] = path.basename(rest[0]);
  if (/^(?:busybox|toybox|coreutils)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return [path.basename(rest[1]), ...rest.slice(2)];
  }
  return rest;
}

const rdNamed = ({ options }: RdScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function rdLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const rdTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(rdLocal).filter((target): target is string => target !== undefined))];

const rdAsking = (scan: RdScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const rdAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const rdBase = (file: string) => file.split("/").at(-1) ?? file;

const rdPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const rdDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface RdSpec {
  takes?: Record<string, number>;
  sub?: Record<string, RdSpec>;
  allowNoSub?: boolean;
  silent?: string[];
  silentValues?: Record<string, string[]>;
  require?: string[];
  requireValues?: Record<string, string[]>;
  out?: string[];
  outDefault?: string;
  operandOut?: "first" | "second" | "last" | "all" | "none";
  operandUnlessOut?: boolean;
  operandSuffix?: string;
  operandReplace?: [RegExp, string];
  flagFiles?: Record<string, string | string[]>;
  stopAtDashDash?: boolean;
  afterDashDashSilent?: string[];
  requireOperand?: boolean;
  asking?: boolean;
  silentSubs?: string[];
}

const rdFlag = (scan: RdScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const rdValue = (scan: RdScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const RD_COMMON: Record<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
  profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 };

const rdTool = (spec: RdSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && rdAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = rdScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, { ...RD_COMMON, ...(spec.takes ?? {}) });
  if (asking && rdAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => rdFlag(scan, name))) return [];
  if (rdValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => rdFlag(scan, name) || rdNamed(scan, name).some(Boolean))
    || rdValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = rdNamed(scan, ...(active.out ?? [])).filter(Boolean);
  let operandFiles: string[] = [];
  if (!(active.operandUnlessOut && out.length)) {
    const picked = active.operandOut === "first" ? operands.slice(0, 1)
      : active.operandOut === "second" ? operands.slice(1, 2)
      : active.operandOut === "last" ? operands.slice(-1)
      : active.operandOut === "all" ? operands : [];
    operandFiles = picked.map((file) => {
      let name = file;
      if (active.operandReplace) name = name.replace(active.operandReplace[0], active.operandReplace[1]);
      if (active.operandSuffix && !name.endsWith(active.operandSuffix)) name += active.operandSuffix;
      return name;
    });
  }
  const flagFiles = Object.entries(active.flagFiles ?? {})
    .filter(([name]) => rdFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  const resolved = rdTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return rdTargets([active.outDefault]);
  return resolved;
};

const rdRtl433 = (args: string[]): string[] => {
  if (rdAskingFirst(args)) return [];
  const scan = rdScan(args, { ...RD_COMMON, c: 1, d: 1, g: 1, t: 1, f: 1, H: 1, p: 1, s: 1, D: 1, R: 1, X: 1,
    Y: 1, A: 0, S: 1, r: 1, w: 1, W: 1, F: 1, M: 1, K: 1, C: 1, n: 1, T: 1, E: 1, h: 0, V: 0, v: 0 });
  if (scan.flags.has("h") || scan.flags.has("V")) return [];
  const files = [...rdNamed(scan, "w", "W")];
  for (const value of rdNamed(scan, "F")) {
    const match = /^(?:log|kv|json|csv):(.+)$/.exec(value);
    if (match) files.push(match[1]!);
  }
  if (rdNamed(scan, "S").some((value) => /^(?:all|unknown|known)$/.test(value))) files.push(".");
  return rdTargets(files);
};

const rdBlade = (args: string[]): string[] => {
  if (rdAskingFirst(args)) return [];
  const scan = rdScan(args, { ...RD_COMMON, d: 1, device: 1, s: 1, script: 1, e: 1, execute: 1, l: 1, load: 1,
    f: 1, flash: 1, i: 0, interactive: 0, v: 0, h: 0 });
  if (scan.flags.has("h")) return [];
  const files: string[] = [];
  for (const command of rdNamed(scan, "e", "execute")) {
    for (const match of command.matchAll(/(?:^|[;\s])rx\s+config\s+[^;]*?\bfile=([^\s;]+)/g)) files.push(match[1]!);
  }
  return rdTargets(files);
};

const rdSatdump = (args: string[]): string[] => {
  if (rdAskingFirst(args)) return [];
  const scan = rdScan(args, { ...RD_COMMON, samplerate: 1, baseband_format: 1, source: 1, frequency: 1,
    general_gain: 1, timeout: 1, bias: 0, config: 1, input_file: 1, output_file: 1, output_directory: 1,
    product: 1, satellite: 1, pipeline: 1, level: 1, format: 1, gain: 1, ppm: 1, device: 1, antenna: 1 });
  if (rdAsking(scan)) return [];
  const named = rdNamed(scan, "output_file", "output_directory").filter(Boolean);
  if (named.length) return rdTargets(named);
  const operands = scan.operands;
  if (operands[0] === "pipeline") return rdTargets(operands.slice(4, 5));
  if (operands[0] === "live") return rdTargets(operands.slice(2, 3));
  if (operands[0] === "record") return rdTargets(operands.slice(1, 2));
  if (operands[0] === "legacy" && operands[1] === "live") return rdTargets(operands.slice(3, 4));
  if (operands[0] === "legacy" && operands[1] === "record") return rdTargets(operands.slice(2, 3));
  return [];
};

const rdGrModtool = (args: string[]): string[] => {
  if (rdAskingFirst(args)) return [];
  const scan = rdScan(args, { ...RD_COMMON, t: 1, type: 1, l: 1, lang: 1, copyright: 1, "argument-list": 1,
    "add-python-qa": 0, "skip-qa": 0, yes: 0, force: 0, "module-name": 1, "block-name": 1, "source-dir": 1,
    directory: 1, path: 1, config: 1 });
  if (rdAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "newmod") {
    const name = scan.operands[1];
    return name ? rdTargets([name.startsWith("gr-") ? name : `gr-${name}`]) : [];
  }
  if (sub === "add" || sub === "makeyaml" || sub === "makexml" || sub === "update" || sub === "rename"
    || sub === "rm" || sub === "disable") return rdTargets(["."]);
  return [];
};

const rdDumpOutput = (args: string[]): string[] => {
  if (rdAskingFirst(args)) return [];
  const scan = rdScan(args, { ...RD_COMMON, rtlsdr: 1, soapy: 1, device: 1, gain: 1, ppm: 1, freq: 1,
    frequency: 1, output: 1, "station-id": 1, utc: 0, milliseconds: 0, "raw-frames": 0, "dump-asn1": 0,
    "asn1-buf-size": 1, filter: 1, "log-level": 1, config: 1, "sample-rate": 1, "center-freq": 1,
    "freq-offset": 1, correction: 1, antenna: 1, bias: 0, "dc-block": 0, "iq-swap": 0 });
  if (rdAsking(scan)) return [];
  const files: string[] = [];
  for (const value of rdNamed(scan, "output")) {
    const match = /(?:^|:)file:path=([^:]+)/.exec(value) ?? /^file:(.+)$/.exec(value);
    if (match) files.push(match[1]!);
  }
  return rdTargets(files);
};

const rdUrh = (args: string[]): string[] => {
  if (rdAskingFirst(args)) return [];
  const scan = rdScan(args, { ...RD_COMMON, rx: 0, tx: 0, d: 1, device: 1, f: 1, freq: 1, frequency: 1,
    s: 1, "sample-rate": 1, samplerate: 1, g: 1, gain: 1, b: 1, bandwidth: 1, n: 1, samples: 1, t: 1,
    time: 1, file: 1, h: 0, v: 0 });
  if (scan.flags.has("h")) return [];
  if (!scan.flags.has("rx")) return [];
  return rdTargets(rdNamed(scan, "file"));
};

const rdDump1090 = () => rdTool({ takes: { "device-type": 1, device: 1, gain: 1, ppm: 1, freq: 1, frequency: 1,
    "net-ro-port": 1, "net-ri-port": 1, "net-sbs-port": 1, "net-bi-port": 1, "net-bo-port": 1,
    "net-connector": 1, lat: 1, lon: 1, "max-range": 1, ifile: 1, "db-file": 1, "write-json": 1,
    "write-json-every": 1, "write-globe-history": 1, "write-state": 1, "write-state-every": 1,
    "json-location-accuracy": 1, "receiver-id": 1, "uuid-file": 1, heatmap: 1, net: 0, interactive: 0,
    quiet: 0, aggressive: 0, fix: 0, modeac: 0, "no-crc-check": 0, "enable-biastee": 0 },
  out: ["write-json", "write-globe-history", "write-state", "uuid-file"],
  require: ["write-json", "write-globe-history", "write-state", "uuid-file"] });

const rdModes = () => rdTool({ takes: { inServer: 1, inConnect: 1, outServer: 1, outConnect: 1, outFile: 1,
    logfile: 1, msg: 1, location: 1, timeout: 1, framer: 1, lat: 1, lon: 1, alt: 1, receiver: 1, uuid: 1,
    http: 1, port: 1, host: 1, address: 1, config: 1, avr: 0, beast: 0, sbs: 0, mlat: 0 },
  out: ["outFile", "logfile"], require: ["outFile", "logfile"] });

const rdFldigi = () => rdTool({ takes: { "config-dir": 1, "home-dir": 1, "log-level": 1,
    "xmlrpc-server-address": 1, "xmlrpc-server-port": 1, "wfall-only": 0, config: 1, home: 1 },
  out: ["config-dir", "home-dir"], require: ["config-dir", "home-dir"] });

const rdGateway = () => rdTool({ takes: { config: 1, logfile: 1, log: 1, pidfile: 1, daemon: 0,
    foreground: 0, background: 0 },
  out: ["logfile", "log", "pidfile"], outDefault: "." });

const rdRigDaemon = () => rdTool({ takes: { m: 1, model: 1, r: 1, device: 1, s: 1, baud: 1, t: 1, timeout: 1,
    T: 1, port: 1, l: 1, listen: 1, L: 1, "log-file": 1, logfile: 1, "save-conf": 1, "load-conf": 1,
    "set-conf": 1, "get-conf": 1, civaddr: 1, c: 1, o: 1, ptt: 1, D: 1, dcd: 1 },
  out: ["save-conf", "log-file", "logfile"], require: ["save-conf", "log-file", "logfile"] });

const RD_TOOLS: Record<string, (args: string[]) => string[]> = {
  rtl_sdr: rdTool({ takes: { f: 1, s: 1, d: 1, g: 1, p: 1, b: 1, n: 1, S: 0, F: 1 },
    operandOut: "first", requireOperand: true }),
  rtl_fm: rdTool({ takes: { f: 1, M: 1, s: 1, r: 1, o: 1, g: 1, p: 1, d: 1, l: 1, t: 1, E: 0, F: 1, A: 1, W: 0, c: 1 },
    operandOut: "first", requireOperand: true }),
  rtl_power: rdTool({ takes: { f: 1, g: 1, p: 1, d: 1, i: 1, e: 1, c: 1, F: 1, W: 1, w: 1 },
    operandOut: "first", requireOperand: true }),
  rtl_433: rdRtl433,
  rtl_ais: rdTool({ takes: { d: 1, g: 1, p: 1, r: 1, l: 1, h: 1, P: 1, o: 1, n: 0, v: 0, q: 0 },
    out: ["o"], require: ["o"] }),
  "AIS-catcher": rdTool({ takes: { d: 1, o: 1, N: 1, M: 1, gr: 1, g: 1, p: 1, s: 1, t: 1, f: 1, r: 1,
      v: 0, q: 0, S: 1, T: 1, R: 1 },
    out: ["o"], require: ["o"] }),
  dump1090: rdDump1090(),
  "dump1090-fa": rdDump1090(),
  "dump1090-mutability": rdDump1090(),
  readsb: rdDump1090(),
  dump978: rdDump1090(),
  "dump978-fa": rdDump1090(),
  uat2json: rdTool({ takes: {}, operandOut: "first", requireOperand: true }),
  "beast-splitter": rdTool({ takes: { connect: 1, listen: 1, "status-json": 1, config: 1 },
    out: ["status-json"], require: ["status-json"] }),
  modesdeco2: rdModes(),
  modesmixer2: rdModes(),
  hackrf_transfer: rdTool({ takes: { d: 1, r: 1, t: 1, f: 1, s: 1, n: 1, l: 1, g: 1, x: 1, a: 1, p: 1,
      b: 1, m: 1, o: 1, R: 0, H: 0, C: 0, h: 0 },
    out: ["r"], require: ["r"] }),
  hackrf_sweep: rdTool({ takes: { d: 1, f: 1, w: 1, l: 1, g: 1, p: 1, N: 1, W: 1, P: 1, r: 1,
      B: 0, I: 0, h: 0 },
    out: ["r"], require: ["r"] }),
  hackrf_spiflash: rdTool({ takes: { d: 1, r: 1, w: 1, c: 0, h: 0 }, out: ["r"], require: ["r"] }),
  airspy_rx: rdTool({ takes: { f: 1, r: 1, g: 1, a: 1, l: 1, m: 1, v: 1, b: 1, s: 1, n: 1, t: 1, d: 1, h: 0 },
    out: ["r"], require: ["r"] }),
  airspyhf_rx: rdTool({ takes: { f: 1, r: 1, g: 1, a: 1, l: 1, m: 1, v: 1, b: 1, s: 1, n: 1, t: 1, d: 1, h: 0 },
    out: ["r"], require: ["r"] }),
  "bladeRF-cli": rdBlade,
  "bladerf-cli": rdBlade,
  mirisdr: rdTool({ takes: { f: 1, s: 1, g: 1, p: 1, d: 1, n: 1, b: 1, h: 0 },
    operandOut: "first", requireOperand: true }),
  rtl_eeprom: rdTool({ takes: { d: 1, r: 1, w: 1, g: 1, p: 1, s: 1, m: 1, i: 1, h: 0 },
    out: ["r"], require: ["r"] }),
  "gnuradio-companion": rdTool({ takes: { "log-level": 1, config: 1 }, operandOut: "first", requireOperand: true }),
  grcc: rdTool({ takes: { o: 1, output: 1, d: 1, directory: 1, u: 0, "user-lib-dir": 0, r: 0, run: 0,
      e: 0, execute: 0 },
    out: ["o", "output", "d", "directory"], outDefault: ".", requireOperand: true }),
  gr_modtool: rdGrModtool,
  gr_filter_design: rdTool({ takes: { o: 1, output: 1, i: 1, input: 1, f: 1, freq: 1 },
    out: ["o", "output"], operandOut: "first", operandUnlessOut: true }),
  volk_profile: rdTool({ takes: { json: 1, prefix: 1, suffix: 1, R: 1, regex: 1, t: 1, tol: 1 },
    out: ["json"], require: ["json"] }),
  rx_sdr: rdTool({ takes: { f: 1, s: 1, g: 1, d: 1, n: 1, b: 1, F: 1, a: 1, c: 1, o: 1, p: 1, t: 1, h: 0 },
    operandOut: "first", requireOperand: true }),
  rx_fm: rdTool({ takes: { f: 1, M: 1, s: 1, r: 1, g: 1, d: 1, l: 1, t: 1, E: 0, F: 1, A: 1, W: 0, c: 1,
      o: 1, p: 1, a: 1, b: 1, n: 1, h: 0 },
    operandOut: "first", requireOperand: true }),
  rx_power: rdTool({ takes: { f: 1, g: 1, p: 1, d: 1, i: 1, e: 1, c: 1, F: 1, W: 1, w: 1, s: 1, r: 1,
      a: 1, b: 1, n: 1, h: 0 },
    operandOut: "first", requireOperand: true }),
  rx_tee: rdTool({ takes: { h: 0 }, operandOut: "all", requireOperand: true }),
  urh_cli: rdUrh,
  sdrangel: rdTool({ takes: { config: 1, "config-name": 1, server: 0, headless: 0, "api-port": 1,
      "remote-tcp": 1, "remote-udp": 1, log: 1, logfile: 1, address: 1, port: 1 },
    out: ["config", "log", "logfile"], require: ["config", "log", "logfile"] }),
  gqrx: rdTool({ takes: { c: 1, config: 1, r: 0, restore: 0, l: 0, list: 0, e: 0, edit: 0, h: 0, v: 0 },
    out: ["c", "config"], require: ["c", "config"] }),
  sdrpp: rdTool({ takes: { r: 1, root: 1, s: 0, server: 0, c: 1, connect: 1, a: 1, address: 1, p: 1, port: 1 },
    out: ["r", "root"], require: ["r", "root"] }),
  cubicsdr: rdTool({ takes: { c: 1, config: 1, h: 0, v: 0 }, out: ["c", "config"], require: ["c", "config"] }),
  PothosFlow: rdTool({ takes: { c: 1, config: 1 }, operandOut: "first", requireOperand: true }),
  acarsdec: rdTool({ takes: { o: 1, l: 1, j: 1, n: 1, p: 1, r: 1, g: 1, f: 1, t: 1, v: 0, h: 0 },
    out: ["o", "l"], require: ["o", "l"] }),
  vdlm2dec: rdTool({ takes: { o: 1, l: 1, j: 1, n: 1, p: 1, r: 1, g: 1, f: 1, t: 1, v: 0, h: 0 },
    out: ["o", "l"], require: ["o", "l"] }),
  acarsdeco2: rdTool({ takes: { outFile: 1, logfile: 1, outServer: 1, outConnect: 1, inServer: 1,
      inConnect: 1, msg: 1, location: 1, timeout: 1, config: 1, http: 1, port: 1, host: 1 },
    out: ["outFile", "logfile"], require: ["outFile", "logfile"] }),
  dumpvdl2: rdDumpOutput,
  dumphfdl: rdDumpOutput,
  satdump: rdSatdump,
  goesproc: rdTool({ takes: { c: 1, config: 1, out: 1, output: 1, product: 1, time: 1 },
    out: ["out", "output"], require: ["out", "output"] }),
  meteor_demod: rdTool({ takes: { o: 1, output: 1, s: 1, r: 1, b: 0, h: 0, v: 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  "noaa-apt": rdTool({ takes: { o: 1, output: 1, r: 1, rate: 1, g: 1, gain: 1, h: 0, v: 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  wxtoimg: rdTool({ takes: { o: 1, output: 1, e: 1, enhance: 1, m: 1, map: 1, f: 1, format: 1, q: 1,
      quality: 1, h: 0, v: 0 },
    out: ["o", "output"], operandOut: "second", operandUnlessOut: true, requireOperand: true }),
  aptdec: rdTool({ takes: { o: 1, output: 1, r: 1, rate: 1, g: 1, gain: 1, h: 0, v: 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  gr_satellites: rdTool({ takes: { samp_rate: 1, iq: 0, wavfile: 0, file_output: 1, hexdump: 1,
      kiss_output: 1, telemetry_output: 1, disable_tlm: 0, fcd: 0, rtlsdr: 1, soapy: 1, freq: 1, gain: 1,
      ppm: 1, antenna: 1, bias: 0, dc_block: 0, iq_swap: 0, udp: 1, tcp: 1, kiss_server: 1,
      hexdump_server: 1, telemetry_server: 1, file_input: 1, wav_input: 1, iq_input: 1 },
    out: ["file_output", "hexdump", "kiss_output", "telemetry_output"],
    require: ["file_output", "hexdump", "kiss_output", "telemetry_output"] }),
  fldigi: rdFldigi(),
  flrig: rdFldigi(),
  flmsg: rdFldigi(),
  flamp: rdFldigi(),
  flarq: rdFldigi(),
  flwrap: rdFldigi(),
  flnet: rdFldigi(),
  fllog: rdFldigi(),
  flwkey: rdFldigi(),
  flcluster: rdFldigi(),
  flaa: rdFldigi(),
  jt9: rdTool({ takes: { a: 1, t: 1, w: 1, d: 1, e: 1, f: 1, g: 1, h: 0, v: 0, n: 1, r: 1, s: 1 },
    out: ["a", "t"], require: ["a", "t"] }),
  wsprd: rdTool({ takes: { a: 1, c: 1, g: 1, f: 1, d: 1, o: 1, w: 0, n: 1, s: 0, t: 0, v: 0, h: 0 },
    out: ["a"], require: ["a"] }),
  freedv: rdTool({ takes: { mode: 1, bitrate: 1, h: 0, v: 0 }, operandOut: "last", requireOperand: true }),
  c2enc: rdTool({ takes: { mode: 1, bitrate: 1, h: 0, v: 0 }, operandOut: "last", requireOperand: true }),
  c2dec: rdTool({ takes: { mode: 1, bitrate: 1, h: 0, v: 0 }, operandOut: "last", requireOperand: true }),
  freedv_rx: rdTool({ takes: { mode: 1, bitrate: 1, h: 0, v: 0 }, operandOut: "last", requireOperand: true }),
  freedv_tx: rdTool({ takes: { mode: 1, bitrate: 1, h: 0, v: 0 }, operandOut: "last", requireOperand: true }),
  direwolf: rdTool({ takes: { l: 1, logdir: 1, c: 1, config: 1, t: 1, term: 1, p: 0, d: 1, debug: 1,
      x: 0, a: 1, q: 0, r: 1, n: 1, b: 1, B: 1, g: 1, s: 1, D: 1, S: 1, T: 1, U: 1, m: 1, h: 0 },
    out: ["l", "logdir"], require: ["l", "logdir"] }),
  aprx: rdTool({ takes: { c: 1, config: 1, f: 0, foreground: 0, d: 0, v: 0, l: 1, log: 1, h: 0 },
    out: ["l", "log"], outDefault: "." }),
  xastir: rdTool({ takes: { c: 1, config: 1, h: 0, v: 0 }, out: ["c", "config"], require: ["c", "config"] }),
  "trunk-recorder": rdTool({ takes: { c: 1, config: 1, "log-dir": 1, logdir: 1, log_level: 1,
      "log-level": 1, captureDir: 1, "capture-dir": 1 },
    out: ["log-dir", "logdir", "captureDir", "capture-dir"], outDefault: "recordings" }),
  rtl_airband: rdTool({ takes: { c: 1, config: 1, F: 0, foreground: 0, e: 0, error: 0, Q: 0, quiet: 0,
      v: 0, l: 1, log: 1, h: 0 },
    out: ["l", "log"], outDefault: "." }),
  dsd: rdTool({ takes: { i: 1, o: 1, w: 1, d: 1, f: 1, m: 1, g: 1, n: 1, u: 0, r: 1, s: 1, t: 1, v: 0,
      h: 0, J: 1, L: 1, j: 0, l: 1 },
    out: ["o", "w", "J", "L", "l", "d"], require: ["o", "w", "J", "L", "l", "d"] }),
  "dsd-fme": rdTool({ takes: { i: 1, o: 1, w: 1, d: 1, f: 1, m: 1, g: 1, n: 1, u: 0, r: 1, s: 1, t: 1,
      v: 0, h: 0, J: 1, L: 1, j: 0, l: 1 },
    out: ["o", "w", "J", "L", "l", "d"], require: ["o", "w", "J", "L", "l", "d"] }),
  rigmem: rdTool({ takes: { m: 1, model: 1, r: 1, device: 1, o: 1, output: 1, i: 1, input: 1,
      "set-conf": 1, h: 0, v: 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  rigctl: rdRigDaemon(),
  rotctl: rdRigDaemon(),
  rigctld: rdRigDaemon(),
  rotctld: rdRigDaemon(),
  gpredict: rdTool({ takes: { i: 1, config: 1, q: 0, v: 0, h: 0 }, out: ["i", "config"], require: ["i", "config"] }),
  hamclock: rdTool({ takes: { d: 1, dir: 1, w: 1, width: 1, h: 1, height: 1, t: 1, timezone: 1, o: 1,
      offset: 1, s: 1, scale: 1, f: 1, font: 1, c: 1, color: 1, b: 1, background: 1, g: 1, grid: 1,
      l: 1, lat: 1, L: 1, lon: 1, n: 1, name: 1, q: 0, v: 0 },
    out: ["d", "dir"], require: ["d", "dir"] }),
  srsue: rdTool({ takes: { "log.filename": 1, "log.all_level": 1, "rf.device_name": 1, "rf.device_args": 1,
      "usim.algo": 1, "usim.opc": 1, "usim.k": 1, "usim.imsi": 1, "usim.imei": 1, "nas.apn": 1,
      "pcap.enable": 1, "pcap.filename": 1, "pcap.nas_filename": 1, config: 1 },
    out: ["log.filename", "pcap.filename", "pcap.nas_filename"],
    require: ["log.filename", "pcap.filename", "pcap.nas_filename"] }),
  srsenb: rdTool({ takes: { "log.filename": 1, "log.all_level": 1, "pcap.filename": 1, "enb.mcc": 1,
      "enb.mnc": 1, "enb.name": 1, "enb.enb_id": 1, "rf.device_name": 1, "rf.device_args": 1, config: 1 },
    out: ["log.filename", "pcap.filename"], require: ["log.filename", "pcap.filename"] }),
  srsepc: rdTool({ takes: { "log.filename": 1, "log.all_level": 1, "pcap.filename": 1, "mme.mcc": 1,
      "mme.mnc": 1, "hss.db_file": 1, "spgw.gtpu_bind_addr": 1, config: 1 },
    out: ["log.filename", "pcap.filename", "hss.db_file"],
    require: ["log.filename", "pcap.filename", "hss.db_file"] }),
  "osmo-trx": rdTool({ takes: { c: 1, config: 1, l: 1, log: 1, h: 0, v: 0 },
    out: ["l", "log"], require: ["l", "log"] }),
  "osmo-bts-trx": rdTool({ takes: { c: 1, config: 1, l: 1, log: 1, h: 0, v: 0 },
    out: ["l", "log"], require: ["l", "log"] }),
  modes_rx: rdTool({ takes: { f: 1, g: 1, p: 1, d: 1, s: 1, o: 1, output: 1, h: 0, v: 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  rx_samples_to_file: rdTool({ takes: { file: 1, type: 1, rate: 1, freq: 1, gain: 1, ant: 1, args: 1,
      nsamps: 1, time: 1, bw: 1, ref: 1, pps: 1, channel: 1, subdev: 1, wirefmt: 1, format: 1 },
    out: ["file"], require: ["file"] }),
  txrx_loopback_to_file: rdTool({ takes: { file: 1, type: 1, rate: 1, freq: 1, gain: 1, ant: 1, args: 1,
      nsamps: 1, time: 1, bw: 1, ref: 1, pps: 1, channel: 1, subdev: 1, wirefmt: 1, format: 1 },
    out: ["file"], require: ["file"] }),
  uhd_images_downloader: rdTool({ takes: { "install-location": 1, "install-dir": 1, dir: 1, directory: 1,
      path: 1, output: 1, out: 1, file: 1, types: 1, version: 1, url: 1, proxy: 1 },
    out: ["install-location", "install-dir", "dir", "directory", "path", "output", "out"],
    require: ["install-location", "install-dir", "dir", "directory", "path", "output", "out"] }),
  iio_genxml: rdTool({ takes: { o: 1, output: 1, u: 1, uri: 1, h: 0, v: 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  chirp: rdTool({ takes: { download: 0, upload: 0, radio: 1, serial: 1, config: 1, log: 1, h: 0, v: 0 },
    out: ["log"], operandOut: "first", operandUnlessOut: false }),
  chirpw: rdTool({ takes: { download: 0, upload: 0, radio: 1, serial: 1, config: 1, log: 1, h: 0, v: 0 },
    out: ["log"], operandOut: "first", operandUnlessOut: false }),
  qdmr: rdTool({ takes: { "write-codeplug": 1, "read-codeplug": 1, verify: 0, detect: 0, h: 0, v: 0 },
    out: ["read-codeplug"], require: ["read-codeplug"] }),
  dmrconfig: rdTool({ takes: { r: 1, w: 1, c: 1, config: 1, d: 1, device: 1, h: 0, v: 0 },
    out: ["r"], require: ["r"] }),
  aprsd: rdTool({ takes: { c: 1, config: 1, f: 0, foreground: 0, d: 0, v: 0, l: 1, log: 1, h: 0 },
    out: ["l", "log"], require: ["l", "log"] }),
  ardopcf: rdTool({ takes: { p: 1, port: 1, c: 1, capture: 1, l: 1, log: 1, logdir: 1, h: 0, v: 0 },
    out: ["l", "log", "logdir"], require: ["l", "log", "logdir"] }),
  piardopc: rdTool({ takes: { p: 1, port: 1, c: 1, capture: 1, l: 1, log: 1, logdir: 1, h: 0, v: 0 },
    out: ["l", "log", "logdir"], require: ["l", "log", "logdir"] }),
  mmdvmhost: rdGateway(),
  ircddbgateway: rdGateway(),
  dstarrepeater: rdGateway(),
  ysfgateway: rdGateway(),
  p25gateway: rdGateway(),
  nxdngateway: rdGateway(),
  xlxd: rdGateway(),
  urfd: rdGateway(),
  svxlink: rdTool({ takes: { config: 1, logfile: 1, pidfile: 1, daemon: 0, runasuser: 1, h: 0, v: 0 },
    out: ["logfile", "pidfile"], require: ["logfile", "pidfile"] }),
  remotetrx: rdTool({ takes: { config: 1, logfile: 1, pidfile: 1, daemon: 0, runasuser: 1, h: 0, v: 0 },
    out: ["logfile", "pidfile"], require: ["logfile", "pidfile"] }),
  qtel: rdTool({ takes: { config: 1, logfile: 1, pidfile: 1, daemon: 0, runasuser: 1, h: 0, v: 0 },
    out: ["logfile", "pidfile"], require: ["logfile", "pidfile"] }),
  svxreflector: rdTool({ takes: { config: 1, logfile: 1, pidfile: 1, daemon: 0, runasuser: 1, h: 0, v: 0 },
    out: ["logfile", "pidfile"], require: ["logfile", "pidfile"] }),
  meshtastic: rdTool({ takes: { port: 1, host: 1, ble: 1, info: 0, nodes: 0, sendtext: 1, sendping: 1,
      traceroute: 1, "request-telemetry": 0, "request-position": 0, set: 1, get: 1, "export-config": 1,
      configure: 1, noproto: 0, h: 0, v: 0 },
    out: ["export-config"], require: ["export-config"] }),
  rnsd: rdTool({ takes: { config: 1, service: 0, daemon: 0, h: 0, v: 0 },
    out: ["config"], require: ["config"] }),
  nomadnet: rdTool({ takes: { config: 1, daemon: 0, h: 0, v: 0 }, out: ["config"], require: ["config"] }),
  voacapl: rdTool({ takes: { s: 0, silent: 0, o: 1, output: 1, h: 0, v: 0 },
    out: ["o", "output"], operandOut: "second", operandUnlessOut: true, requireOperand: true }),
};

const RD_MODULES: Record<string, string> = {
  satdump: "satdump", gr_satellites: "gr_satellites", meshtastic: "meshtastic",
};

function rdName(verb: string): string {
  const base = rdBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function radioWrites(words: string[]): string[] {
  const command = rdCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m") {
    const module = command[2] ?? "";
    if (Object.hasOwn(RD_MODULES, module)) {
      return RD_TOOLS[RD_MODULES[module]!]!(command.slice(3));
    }
    return [];
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = rdName(command[at]!);
      const tool = Object.hasOwn(RD_TOOLS, name) ? RD_TOOLS[name]! : undefined;
      if (tool) return rdTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = rdName(command[0] ?? "");
  const tool = Object.hasOwn(RD_TOOLS, name) ? RD_TOOLS[name]! : undefined;
  return rdTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...radioWrites(words)]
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
