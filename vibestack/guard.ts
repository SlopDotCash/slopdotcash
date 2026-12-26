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

interface FinScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function finScan(args: string[], takes: Record<string, number> = {}): FinScan {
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

function finCommand(words: string[]): string[] {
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

const finNamed = ({ options }: FinScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function finLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const finTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(finLocal).filter((target): target is string => target !== undefined))];

const finAsking = (scan: FinScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const finAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const finBase = (file: string) => file.split("/").at(-1) ?? file;

const finPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const finDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface FinSpec {
  takes?: Record<string, number>;
  sub?: Record<string, FinSpec>;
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

const finFlag = (scan: FinScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const finValue = (scan: FinScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const FIN_COMMON: Record<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
  profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 };

const finTool = (spec: FinSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && finAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = finScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, { ...FIN_COMMON, ...(spec.takes ?? {}) });
  if (asking && finAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => finFlag(scan, name))) return [];
  if (finValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => finFlag(scan, name) || finNamed(scan, name).some(Boolean))
    || finValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = finNamed(scan, ...(active.out ?? [])).filter(Boolean);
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
    .filter(([name]) => finFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  const resolved = finTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return finTargets([active.outDefault]);
  return resolved;
};


const finHere = (takes: Record<string, number> = {}, extra: FinSpec = {}) =>
  finTool({ takes, outDefault: ".", ...extra });

const finDataFile = (takes: Record<string, number> = {}, extra: FinSpec = {}) =>
  finTool({ takes, outDefault: ".", operandOut: "first", ...extra });

const finOutOnly = (takes: Record<string, number> = {}, out: string[] = ["o", "output", "output-file"]) =>
  finTool({ takes: { ...Object.fromEntries(out.map((name) => [name, 1])), ...takes }, out });

const finSilent = (takes: Record<string, number> = {}) => finTool({ takes });

const finSubs = (writing: string[], takes: Record<string, number> = {}, out: string[] = []) =>
  (args: string[]): string[] => {
    if (finAskingFirst(args)) return [];
    const scan = finScan(args, { ...FIN_COMMON, ...takes });
    if (finAsking(scan)) return [];
    if (!writing.includes(scan.operands[0] ?? "")) return [];
    const named = finNamed(scan, ...out).filter(Boolean);
    return named.length ? finTargets(named) : finTargets(["."]);
  };

const finLedger = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, f: 1, file: 1, o: 1, output: 1, cache: 1,
    "init-file": 1, "price-db": 1, "account": 1, "begin": 1, "end": 1, "period": 1,
    "sort": 1, "format": 1, "pager": 1, "columns": 1, "date-format": 1, "input-date-format": 1 });
  if (finAsking(scan)) return [];
  return finTargets(finNamed(scan, "o", "output", "cache").filter(Boolean));
};

const finHledger = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, f: 1, file: 1, o: 1, "output-file": 1,
    "output-format": 1, O: 1, "rules-file": 1, b: 1, begin: 1, e: 1, end: 1, p: 1, period: 1,
    "depth": 1, "sort": 1, "format": 1, "alias": 1, "pivot": 1, "layout": 1, "value": 1,
    "today": 1, "forecast": 1, "budget": 1, "cleared": 0, "pending": 0, "real": 0 });
  if (finAsking(scan)) return [];
  const sub = scan.operands[0] ?? "";
  if (sub === "add" || sub === "import" || sub === "iadd") {
    const journal = finNamed(scan, "f", "file").filter((name) => name && name !== "-");
    return journal.length ? finTargets(journal) : finTargets(["."]);
  }
  return finTargets(finNamed(scan, "o", "output-file").filter(Boolean));
};

const finJournalTool = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, f: 1, file: 1, host: 1, port: 1,
    "base-url": 1, "allow": 1, theme: 1, "watch": 0, "serve": 0, "serve-browse": 0 });
  if (finAsking(scan)) return [];
  const journal = finNamed(scan, "f", "file").filter((name) => name && name !== "-");
  return journal.length ? finTargets(journal) : finTargets(["."]);
};

const finGnucashCli = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, Q: 1, quotes: 1, R: 1, report: 1, name: 1,
    "export-type": 1, "output-file": 1, namespace: 1, logto: 1, "log-level": 1 });
  if (finAsking(scan)) return [];
  const quotes = finNamed(scan, "Q", "quotes")[0];
  const report = finNamed(scan, "R", "report")[0];
  if (quotes === "get") {
    return scan.operands[0] ? finTargets([scan.operands[0]]) : finTargets(["."]);
  }
  if (report === "run") {
    return finTargets(finNamed(scan, "output-file").filter(Boolean));
  }
  return [];
};

const finFreqtrade = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, c: 1, config: 1, d: 1, datadir: 1, userdir: 1,
    s: 1, strategy: 1, "strategy-path": 1, "db-url": 1, logfile: 1, "export": 1,
    "export-filename": 1, i: 1, timeframe: 1, t: 1, timeframes: -1, timerange: 1,
    p: -1, pairs: -1, "pairs-file": 1, exchange: 1, days: 1, "max-open-trades": 1,
    "stake-amount": 1, fee: 1, "dry-run-wallet": 1, "starting-balance": 1, cache: 1,
    "data-format-ohlcv": 1, "data-format-trades": 1, "format-from": 1, "format-to": 1,
    "hyperopt-loss": 1, epochs: 1, spaces: -1, "breakdown": -1, "strategy-list": -1,
    "dry-run": 0, "erase": 0, "dl-trades": 0, "eps": 0, "dmmp": 0, "enable-protections": 0 });
  if (finAsking(scan)) return [];
  const sub = scan.operands[0] ?? "";
  const writing = ["trade", "backtesting", "hyperopt", "download-data", "convert-data",
    "convert-trade-data", "create-userdir", "plot-dataframe", "plot-profit", "edge",
    "new-strategy", "new-hyperopt", "install-ui", "backtesting-analysis", "hyperopt-list",
    "recursive-analysis", "lookahead-analysis"];
  if (!writing.includes(sub)) return [];
  const named = finNamed(scan, "export-filename", "logfile", "userdir", "datadir", "d")
    .filter(Boolean);
  if (sub === "backtesting" && finNamed(scan, "export").includes("none") && !named.length) return [];
  return named.length ? finTargets(named) : finTargets(["."]);
};

const finZipline = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, b: 1, bundle: 1, "bundle-root": 1, o: 1,
    output: 1, f: 1, algo: 1, start: 1, end: 1, capital: 1, "capital-base": 1,
    "data-frequency": 1, "trading-calendar": 1, benchmark: 1 });
  if (finAsking(scan)) return [];
  const sub = scan.operands[0] ?? "";
  if (sub === "ingest" || sub === "clean") {
    const named = finNamed(scan, "bundle-root").filter(Boolean);
    return named.length ? finTargets(named) : finTargets(["."]);
  }
  if (sub === "run") return finTargets(finNamed(scan, "o", "output").filter(Boolean));
  return [];
};

const finBeanImport = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, o: 1, output: 1, e: 1, existing: 1,
    f: 1, config: 1, "dry-run": 0, x: 0 });
  if (finAsking(scan)) return [];
  const sub = scan.operands[0] ?? "";
  const named = finNamed(scan, "o", "output").filter(Boolean);
  if (sub === "extract") return finTargets(named);
  if (sub === "archive") return named.length ? finTargets(named) : finTargets(["."]);
  return [];
};

const finCsv2Ofx = (args: string[]): string[] => {
  if (finAskingFirst(args)) return [];
  const scan = finScan(args, { ...FIN_COMMON, o: 1, output: 1, c: 1, config: 1,
    "date-format": 1, account: 1, bank: 1, currency: 1 });
  if (finAsking(scan)) return [];
  const named = finNamed(scan, "o", "output").filter(Boolean);
  if (named.length) return finTargets(named);
  return scan.operands.length >= 2 ? finTargets([scan.operands.at(-1)!]) : [];
};

const FIN_TOOLS: Record<string, (args: string[]) => string[]> = {
  ledger: finLedger,
  hledger: finHledger,
  "hledger-ui": finJournalTool,
  "hledger-web": finJournalTool,
  "hledger-iadd": finJournalTool,
  "hledger-interest": finOutOnly({ f: 1, file: 1, annual: 1, "today": 1 }),
  "hledger-stockquotes": finOutOnly({ f: 1, file: 1, currency: 1, source: 1 }),
  "hledger-diff": finSilent({ f: 1, file: 1, "file1": 1, "file2": 1 }),
  "hledger-lots": finOutOnly({ f: 1, file: 1 }),
  "bean-check": finSilent({ "auto": 0 }),
  "bean-query": finOutOnly({ o: 1, output: 1, format: 1, f: 1 }),
  "bean-report": finSilent({ "help-reports": 0 }),
  "bean-extract": finOutOnly({ o: 1, output: 1, e: 1, existing: 1, f: 1 }),
  "bean-price": finOutOnly({ o: 1, output: 1, d: 1, date: 1, inactive: 0, clear: 0 }),
  "bean-format": finOutOnly({ o: 1, output: 1, w: 1, width: 1, c: 1, currency: 1 }),
  "bean-file": finHere({ o: 1, output: 1, e: 1, existing: 1 }, { out: ["o", "output"] }),
  "bean-identify": finSilent({}),
  "bean-doctor": finSilent({}),
  "bean-bake": finHere({ o: 1, output: 1 }, { out: ["o", "output"] }),
  "bean-example": finSilent({ o: 1, output: 1 }),
  "bean-import": finBeanImport,
  "bean-web": finHere({ port: 1, host: 1, debug: 0 }),
  fava: finHere({ p: 1, port: 1, H: 1, host: 1, prefix: 1, "incognito": 0, debug: 0 }),
  paisa: finHere({ config: 1, port: 1, host: 1, "data-dir": 1 }, { out: ["data-dir"] }),
  reckon: finOutOnly({ f: 1, file: 1, o: 1, output: 1, "output-file": 1, c: 1, config: 1,
    account: 1, currency: 1, "date-format": 1, "money-column": 1, "inverse": 0 }),
  "ledger-autosync": finHere({ a: 1, account: 1, L: 1, ledger: 1, "assertions": 0,
    "max-depth": 1, "unknown-account": 1 }),
  ledger2beancount: finOutOnly({ o: 1, output: 1 }),
  beancount2ledger: finOutOnly({ o: 1, output: 1 }),
  pricehist: finOutOnly({ o: 1, output: 1, s: 1, source: 1, start: 1, end: 1, fmt: 1 }),
  ofxclient: finHere({ config: 1, account: 1 }),
  ofx2csv: finOutOnly({ o: 1, output: 1 }),
  csv2ofx: finCsv2Ofx,
  bank2ynab: finHere({ conf: 1, config: 1, "download-dir": 1 }, { out: ["download-dir"] }),
  gnucash: finDataFile({ "add-price-quotes": 1, logto: 1, "log-level": 1, debug: 0,
    "nofile": 0, "version": 0 }, { out: ["logto"] }),
  "gnucash-cli": finGnucashCli,
  kmymoney: finDataFile({ "timers": 0, "nocfg": 0 }),
  homebank: finDataFile({}),
  grisbi: finDataFile({}),
  skrooge: finDataFile({}),
  eqonomize: finDataFile({}),
  moneydance: finDataFile({}),
  buddi: finDataFile({}),
  jgnash: finDataFile({}),
  mmex: finDataFile({}),
  "money-manager-ex": finDataFile({}),
  banktivity: finDataFile({}),
  moneywell: finDataFile({}),
  quicken: finDataFile({}),
  quickbooks: finDataFile({}),
  sage50: finDataFile({}),
  myob: finDataFile({}),
  tallyprime: finDataFile({}),
  turbotax: finDataFile({}),
  taxact: finDataFile({}),
  drake: finDataFile({}),
  lacerte: finDataFile({}),
  ultratax: finDataFile({}),
  proseries: finDataFile({}),
  atx: finDataFile({}),
  odoo: finHere({ c: 1, config: 1, d: 1, database: 1, "data-dir": 1, "logfile": 1,
    "pidfile": 1, "http-port": 1, "xmlrpc-port": 1, "db-host": 1, "db-port": 1,
    "db-user": 1, "db-password": 1, i: 1, init: 1, u: 1, update: 1, "stop-after-init": 0,
    "save": 0, "test-enable": 0, scaffold: 0 }, { out: ["data-dir", "logfile", "pidfile"] }),
  "odoo-bin": finHere({ c: 1, config: 1, d: 1, database: 1, "data-dir": 1, "logfile": 1,
    "pidfile": 1, "http-port": 1, "db-host": 1, "db-port": 1, "db-user": 1,
    "db-password": 1, i: 1, init: 1, u: 1, update: 1, "stop-after-init": 0 },
    { out: ["data-dir", "logfile", "pidfile"] }),
  trytond: finHere({ c: 1, config: 1, d: 1, database: 1, "logfile": 1, "pidfile": 1,
    "dev": 0 }, { out: ["logfile", "pidfile"] }),
  tryton: finHere({ c: 1, config: 1, s: 1, server: 1, d: 1, database: 1, u: 1, user: 1 }),
  "trytond-admin": finHere({ c: 1, config: 1, d: 1, database: 1, u: 1, update: 1,
    "all": 0, "activate-dependencies": 0 }),
  idempiere: finHere({}),
  adempiere: finHere({}),
  invoice2data: finOutOnly({ "output-file": 1, o: 1, "output-format": 1, "input-reader": 1,
    template: 1, "exclude-built-in-templates": 0, debug: 0 }),
  timetrap: finSubs(["in", "out", "edit", "kill", "archive", "sheet"], { sheet: 1 }),
  watson: finSubs(["start", "stop", "add", "edit", "remove", "rename", "restart", "cancel"],
    { at: 1, from: 1, to: 1, project: 1 }),
  bartib: finSubs(["start", "stop", "continue", "change", "edit", "delete"],
    { f: 1, file: 1, p: 1, project: 1, d: 1, description: 1, t: 1, time: 1 }, ["f", "file"]),
  utt: finSubs(["add", "stretch", "delete", "edit"], { "data-dir": 1, at: 1 },
    ["data-dir"]),
  freqtrade: finFreqtrade,
  hummingbot: finHere({ config: 1, "config-file-name": 1, password: 1, "headless": 0 }),
  octobot: finHere({ config: 1, "data-dir": 1, logfile: 1 }, { out: ["data-dir", "logfile"] }),
  jesse: finSubs(["backtest", "import-candles", "optimize", "run", "make-strategy"],
    { start: 1, end: 1, exchange: 1, symbol: 1, timeframe: 1 }),
  zipline: finZipline,
  gekko: finHere({ config: 1, ui: 0, "backtest": 0, "import": 0 }),
  zenbot: finSubs(["trade", "backfill", "sim", "train", "update-products"],
    { conf: 1, config: 1, period: 1, days: 1, selector: 1 }),
  superalgos: finHere({}),
  cointop: finHere({ config: 1, "cache-dir": 1 }, { out: ["cache-dir"] }),
  ticker: finSilent({ config: 1, interval: 1, lots: 1, currency: 1 }),
  mop: finSilent({ profile: 1 }),
  coinmon: finSilent({ f: 1, find: 1, t: 1, top: 1, c: 1, convert: 1 }),
  openbb: finHere({ "data-dir": 1, logfile: 1 }, { out: ["data-dir", "logfile"] }),
  "ib-gateway": finHere({}),
  tws: finHere({}),
  ninjatrader: finHere({}),
  terminal64: finDataFile({ portable: 0, config: 1 }),
  metatrader: finDataFile({ portable: 0, config: 1 }),
  thinkorswim: finHere({}),
  tradingview: finHere({}),
  ctrader: finHere({}),
  bookmap: finHere({}),
  sierrachart: finHere({}),
  multicharts: finHere({}),
  quantower: finHere({}),
  "portfolio-performance": finDataFile({}),
  PortfolioPerformance: finDataFile({}),
  wealthfolio: finHere({ "data-dir": 1 }, { out: ["data-dir"] }),
  ghostfolio: finHere({ port: 1, host: 1, "data-dir": 1 }, { out: ["data-dir"] }),
  rotki: finHere({ "data-dir": 1, logfile: 1, "log-level": 1, "api-host": 1, "api-port": 1 },
    { out: ["data-dir", "logfile"] }),
  "actual-server": finHere({ port: 1, hostname: 1, "data-dir": 1 }, { out: ["data-dir"] }),
};

function finName(verb: string): string {
  const base = finBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function finWrites(words: string[]): string[] {
  const command = finCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "")) {
    let at = 1;
    for (;;) {
      const word = command[at] ?? "";
      if (/^-[uBsEIOqv]+$/.test(word)) { at++; continue; }
      if (/^-[XW]$/.test(word)) { at += 2; continue; }
      if (/^-[XW]./.test(word)) { at++; continue; }
      break;
    }
    if (command[at] !== "-m" || command[at + 1] === undefined) return [];
    const mod = command[at + 1]!;
    const last = mod.split(".").at(-1)!.replaceAll("_", "-");
    const names = mod === "beanquery" || mod === "beancount.query.shell" ? ["bean-query"]
      : mod.startsWith("beancount.") ? [`bean-${last}`, mod.replaceAll("_", "-")]
      : [mod.replaceAll("_", "-"), mod.split(".")[0]!.replaceAll("_", "-")];
    const name = names.find((candidate) => Object.hasOwn(FIN_TOOLS, candidate));
    const tool = name === undefined ? undefined : FIN_TOOLS[name]!;
    return finTargets(tool ? tool(command.slice(at + 2)) : []);
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = finName(command[at]!);
      const tool = Object.hasOwn(FIN_TOOLS, name) ? FIN_TOOLS[name]! : undefined;
      if (tool) return finTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = finName(command[0] ?? "");
  const tool = Object.hasOwn(FIN_TOOLS, name) ? FIN_TOOLS[name]! : undefined;
  return finTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...finWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
