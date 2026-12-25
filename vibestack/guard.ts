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

interface SecScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function secScan(args: string[], takes: Record<string, number> = {}): SecScan {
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

function secCommand(words: string[]): string[] {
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

const secNamed = ({ options }: SecScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function secLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const secTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(secLocal).filter((target): target is string => target !== undefined))];

const secAsking = (scan: SecScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const secAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const secBase = (file: string) => file.split("/").at(-1) ?? file;

const secPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const secDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface SecSpec {
  takes?: Record<string, number>;
  sub?: Record<string, SecSpec>;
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

const secFlag = (scan: SecScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const secValue = (scan: SecScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const SEC_COMMON: Record<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
  profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 };

const secTool = (spec: SecSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && secAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = secScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, { ...SEC_COMMON, ...(spec.takes ?? {}) });
  if (asking && secAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => secFlag(scan, name))) return [];
  if (secValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => secFlag(scan, name) || secNamed(scan, name).some(Boolean))
    || secValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = secNamed(scan, ...(active.out ?? [])).filter(Boolean);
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
    .filter(([name]) => secFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  const resolved = secTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return secTargets([active.outDefault]);
  return resolved;
};


const secHere = (takes: Record<string, number> = {}, extra: SecSpec = {}) =>
  secTool({ takes, outDefault: ".", ...extra });

const secSubs = (writing: string[], takes: Record<string, number> = {}, out: string[] = []) =>
  (args: string[]): string[] => {
    if (secAskingFirst(args)) return [];
    const scan = secScan(args, { ...SEC_COMMON, ...takes });
    if (secAsking(scan)) return [];
    if (!writing.includes(scan.operands[0] ?? "")) return [];
    const named = secNamed(scan, ...out).filter(Boolean);
    return named.length ? secTargets(named) : secTargets(["."]);
  };

const secPass = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, c: 0, clip: 0, q: 0, qrcode: 0, f: 0, force: 0,
    i: 0, in: 0, m: 0, multiline: 0, e: 0, echo: 0, n: 0, no: 0, "no-symbols": 0, l: 1, length: 1 });
  if (secAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "git") return /^(?:init|config)$/.test(scan.operands[1] ?? "") ? secTargets(["."]) : [];
  if (sub === undefined) return [];
  return /^(?:init|insert|add|generate|edit|rm|remove|delete|mv|rename|cp|copy|import)$/.test(sub)
    ? secTargets(["."]) : [];
};

const secKeepass = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, k: 1, "key-file": 1, "set-key-file": 1, y: 1,
    "yubikey-slot": 1, f: 1, format: 1, stdout: 0, g: 0, generate: 0, p: 0, prompt: 0,
    u: 1, username: 1, url: 1, notes: 1, "no-password": 0, "set-password": 0, R: 0, recursive: 0,
    flatten: 0, "show-attachments": 0, "show-protected": 0, t: 0, totp: 0, a: 1, attributes: 1,
    "dry-run": 0, "decryption-time": 1 });
  if (secAsking(scan)) return [];
  const [sub, first, , , fourth] = scan.operands;
  if (sub === "attachment-export") return secFlag(scan, "stdout") ? [] : secTargets([fourth]);
  if (sub === "import") return secTargets([scan.operands[2]]);
  if (/^(?:db-create|db-edit|add|edit|rm|mv|mkdir|rmdir|attachment-import|attachment-rm|merge)$/.test(sub ?? ""))
    return secTargets([first, ...secNamed(scan, "set-key-file")]);
  return [];
};

const secBw = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, output: 1, format: 1, password: 1, organizationid: 1,
    session: 1, raw: 0, pretty: 0, search: 1, url: 1, folderid: 1, collectionid: 1, itemid: 1,
    trash: 0, archived: 0, deleted: 0, "nointeraction": 0, appdata: 1, "response": 0, cleanexit: 0,
    port: 1, hostname: 1, method: 1, code: 1, "client-id": 1, "client-secret": 1, apikey: 0, sso: 0 });
  if (secAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "export") {
    const named = secNamed(scan, "output").filter(Boolean);
    return named.length ? secTargets(named) : secTargets(["."]);
  }
  if (sub === "config" && scan.operands[1] === undefined) return [];
  return /^(?:login|logout|sync|import|config)$/.test(sub ?? "") ? secTargets(["."]) : [];
};

const secOp = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, "out-file": 1, "in-file": 1, file: 1, format: 1,
    vault: 1, account: 1, config: 1, cache: 0, "no-masking": 0, template: 1, title: 1,
    category: 1, tags: 1, generate: 0, "session": 1, "iso-timestamps": 0, fields: 1, "otp": 0,
    "file-name": 1, "document": 1, "item": 1, "watch": 0, "force": 0, f: 0, "sign-in-address": 1,
    email: 1, "secret-key": 1, "shorthand": 1, "raw": 0, "insecure": 0 });
  if (secAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  const named = secNamed(scan, "out-file").filter(Boolean);
  if (noun === "inject" || (noun === "document" && verb === "get")) return secTargets(named);
  if (noun === "account" && /^(?:add|forget)$/.test(verb ?? "")) return secTargets(["."]);
  if (noun === "signin" || noun === "signout") return secTargets(["."]);
  return [];
};

const secVault = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, address: 1, "ca-cert": 1, "ca-path": 1, "client-cert": 1,
    "client-key": 1, "tls-skip-verify": 0, "tls-server-name": 1, namespace: 1, format: 1, field: 1,
    mount: 1, path: 1, policy: 1, role: 1, ttl: 1, "explicit-max-ttl": 1, period: 1, config: 1,
    "log-level": 1, "log-file": 1, "log-format": 1, "dev-root-token-id": 1, dev: 0, "dev-listen-address": 1,
    method: 1, username: 1, password: 1, token: 1, "token-only": 0, "no-store": 0, "output-curl": 0,
    "output-policy": 0, "dry-run": 0, force: 0, "key-shares": 1, "key-threshold": 1, "pgp-keys": 1,
    "root-token-pgp-key": 1, "recovery-shares": 1, "recovery-threshold": 1, "recovery-pgp-keys": 1,
    "stored-shares": 1, "secret-shares": 1, "secret-threshold": 1, otp: 1, "backup": 0, "restore": 0,
    "exit-after-auth": 0, "auto-auth": 1, "file": 1, "log-rotate-duration": 1, "log-rotate-bytes": 1,
    "log-rotate-max-files": 1, "non-interactive": 0, "show-secrets": 0, detailed: 0, "standby-ok": 0 });
  if (secAsking(scan)) return [];
  const [noun, verb, third] = scan.operands;
  if (noun === "login") return secFlag(scan, "no-store") || secFlag(scan, "token-only") ? [] : secTargets(["."]);
  if (noun === "server" || noun === "agent") return secTargets(["."]);
  if (noun === "operator" && verb === "raft" && third === "snapshot")
    return scan.operands[3] === "save" ? secTargets([scan.operands[4]]) : [];
  if (noun === "operator" && verb === "init") return secTargets(["."]);
  if (noun === "token" && verb === "create") return [];
  if (noun === "pki" || noun === "kv" || noun === "read" || noun === "write" || noun === "delete"
    || noun === "list" || noun === "policy" || noun === "auth" || noun === "secrets"
    || noun === "lease" || noun === "status" || noun === "unwrap" || noun === "print") return [];
  return [];
};

const secSecurity = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, a: 1, s: 1, w: 1, l: 1, j: 1, c: 1, d: 1, D: 1, r: 1,
    u: 0, U: 0, T: 1, A: 0, X: 1, g: 0, G: 0, k: 1, o: 1, f: 1, t: 1, m: 1, p: 1, P: 1, "i": 1,
    "in": 1, out: 1, "keychain": 1, "password": 1, "label": 1, "account": 1, "service": 1,
    "creator": 1, "type": 1, "kind": 1, "comment": 1, "value": 1, "data": 1, "format": 1,
    "encoding": 1, "wrap-algorithm": 1, "unwrap-algorithm": 1, "encrypt": 0, "decrypt": 0,
    "sign": 0, "verify": 0, "detach": 0, "recreate": 0, "always-allow": 0 });
  if (secAsking(scan)) return [];
  const sub = scan.operands[0] ?? "";
  if (/^(?:create-keychain|delete-keychain|set-keychain-settings|set-keychain-password|default-keychain|login-keychain)$/.test(sub))
    return scan.operands[1] !== undefined ? secTargets([scan.operands.at(-1)]) : secTargets(["."]);
  if (/^(?:export|import|cms)$/.test(sub)) return secTargets(secNamed(scan, "o", "out").filter(Boolean));
  if (/^(?:add-generic-password|add-internet-password|delete-generic-password|delete-internet-password|set-generic-password-partition-list|set-internet-password-partition-list|create-identity|set-identity-preference)$/.test(sub))
    return secTargets(["."]);
  return [];
};

const secConsulTemplate = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, config: 1, template: 1, "vault-addr": 1, "consul-addr": 1,
    "vault-token": 1, "consul-token": 1, "vault-renew-token": 0, "vault-unwrap-token": 0,
    "vault-retry": 0, "consul-retry": 0, wait: 1, "max-stale": 1, once: 0, dry: 0, "dry-run": 0,
    exec: 1, "exec-timeout": 1, "exec-kill-signal": 1, "exec-reload-signal": 1, "log-level": 1,
    "syslog": 0, "syslog-facility": 1, "ssl": 0, "ssl-verify": 0, "ssl-cert": 1, "ssl-key": 1,
    "ssl-ca-cert": 1, "ssl-server-name": 1, "auth": 1, "token": 1, "namespace": 1, "pid-file": 1 });
  if (secAsking(scan) || secFlag(scan, "dry") || secFlag(scan, "dry-run")) return [];
  const named = [...secNamed(scan, "template"), ...scan.operands]
    .filter((word) => word.includes(":"))
    .map((word) => word.split(":").slice(1).join(":").split(":")[0]!);
  return secTargets([...named, ...secNamed(scan, "pid-file")]);
};

const secInPlace = (takes: Record<string, number>, silent: string[], suffix = "") =>
  (args: string[]): string[] => {
    if (secAskingFirst(args)) return [];
    const scan = secScan(args, { ...SEC_COMMON, ...takes });
    if (secAsking(scan) || silent.some((name) => secFlag(scan, name))) return [];
    return secTargets(scan.operands.map((file) =>
      suffix && !file.endsWith(suffix) ? file + suffix : file));
  };

const secAescrypt = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, e: 0, encrypt: 0, d: 0, decrypt: 0, o: 1, output: 1,
    p: 1, password: 1, k: 1, keyfile: 1, q: 0, quiet: 0, f: 0, force: 0 });
  if (secAsking(scan)) return [];
  const named = secNamed(scan, "o", "output").filter(Boolean);
  if (named.length) return secTargets(named);
  const decrypting = secFlag(scan, "d") || secFlag(scan, "decrypt");
  return secTargets(scan.operands.map((file) => decrypting
    ? file.replace(/\.aes$/i, "") : file.endsWith(".aes") ? file : `${file}.aes`));
};

const secRnp = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, output: 1, o: 1, recipient: 1, r: 1, userid: 1, u: 1,
    homedir: 1, keyfile: 1, "secret-keyfile": 1, password: 1, "pass-fd": 1, armor: 0, a: 0,
    "detach": 0, "clearsign": 0, "sign": 0, "encrypt": 0, "symmetric": 0, "decrypt": 0,
    "verify": 0, "list-keys": 0, "list-packets": 0, "generate-key": 0, "gen-key": 0,
    "import-keys": 0, "export-key": 0, "export-secret-key": 0, "revoke-key": 0, "remove-key": 0,
    "edit-key": 0, hash: 1, cipher: 1, "s2k-iterations": 1, "s2k-msec": 1, "set-filename": 1,
    "source": 1, "results": 1, "overwrite": 0, "force": 0, "allow-weak-hash": 0, "weak-hash": 1,
    "creation": 1, "expiration": 1, "bits": 1, "curve": 1, "expert": 0 });
  if (secAsking(scan)) return [];
  if (secFlag(scan, "list-keys") || secFlag(scan, "list-packets") || secFlag(scan, "verify")) return [];
  const named = secNamed(scan, "output", "o").filter(Boolean);
  if (named.length) return secTargets(named);
  if (secFlag(scan, "generate-key") || secFlag(scan, "gen-key") || secFlag(scan, "import-keys")
    || secFlag(scan, "revoke-key") || secFlag(scan, "remove-key") || secFlag(scan, "edit-key"))
    return secTargets(["."]);
  if (secFlag(scan, "encrypt") || secFlag(scan, "symmetric") || secFlag(scan, "sign")
    || secFlag(scan, "detach") || secFlag(scan, "clearsign"))
    return secTargets(scan.operands.map((file) => `${file}.pgp`));
  return [];
};

const secEyaml = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, pkcs7: 0, gpg: 0, "gpg-always-trust": 0,
    "gpg-recipients-file": 1, "gpg-recipient": 1, "public-key": 1, "private-key": 1,
    "keys-dir": 1, f: 1, file: 1, s: 1, string: 1, o: 1, output: 1, "encrypt-method": 1,
    "output-format": 1, "decrypt-format": 1, "debug": 0, "trace": 0 });
  if (secAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "createkeys") {
    const named = secNamed(scan, "keys-dir").filter(Boolean);
    return named.length ? secTargets(named) : secTargets(["keys"]);
  }
  if (sub === "edit" || sub === "recrypt") return secTargets(scan.operands.slice(1));
  if (sub === "encrypt" || sub === "decrypt")
    return secTargets(secNamed(scan, "o", "output").filter(Boolean));
  return [];
};

const secTomb = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, s: 1, size: 1, k: 1, key: 1, f: 0, force: 0,
    g: 0, "ignore-swap": 0, o: 1, options: 1, "unsafe": 0, "tomb-pwd": 1, "tomb-key": 1,
    "kdf": 1, "kdfiter": 1, "kdf-time": 1, "use-urandom": 0, "cipher": 1, "hash": 1,
    "bind-mount": 1, "mountpoint": 1, "no-color": 0, "debug": 0, "quiet": 0, "dry-run": 0 });
  if (secAsking(scan)) return [];
  const [sub, first] = scan.operands;
  if (/^(?:dig|forge|lock|passwd|setkey|resize)$/.test(sub ?? ""))
    return secTargets([first, ...secNamed(scan, "k", "key")]);
  if (sub === "open") return secTargets(["."]);
  return [];
};

const secSystemdCreds = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, name: 1, "with-key": 1, "key-dir": 1, "tpm2-device": 1,
    "tpm2-pcrs": 1, "tpm2-public-key": 1, "tpm2-public-key-pcrs": 1, "tpm2-signature": 1,
    "tpm2-pcrlock": 1, "timestamp": 1, "not-after": 1, "pretty": 0, "transcode": 1, "newline": 0,
    "null": 0, "no-pager": 0, "no-legend": 0, "host": 1, "machine": 1, "image": 1, "root": 1 });
  if (secAsking(scan)) return [];
  const [sub, , second] = scan.operands;
  if (sub === "encrypt" || sub === "decrypt" || sub === "cat") return secTargets([second]);
  if (sub === "setup") return secTargets(["."]);
  return [];
};

const secClevis = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, d: 1, device: 1, t: 1, slot: 1, f: 0, force: 0,
    "yes": 0, y: 0, "ask": 0, "hash": 1, "cipher": 1, "key-size": 1, "pbkdf": 1, "iter-time": 1,
    "use-urandom": 0, "type": 1, "key-file": 1, "test-passphrase": 0, "debug": 0 });
  if (secAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  if (noun === "luks" && /^(?:bind|unbind|regen|regenerate|edit|change-pass)$/.test(verb ?? ""))
    return secTargets(["."]);
  return [];
};

const secNotation = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, "signature-format": 1, "signature-manifest": 1,
    "key": 1, "id": 1, "plugin": 1, "plugin-config": 1, "user-metadata": 1, "expiry": 1,
    "timestamp-url": 1, "timestamp-root-cert": 1, "max-signatures": 1, "trust-store": 1,
    "trust-policy": 1, "allow-referrers-api": 0, "oci-layout": 1, "default": 0, "force": 0,
    "debug": 0, "output": 1, "format": 1, "name": 1, "type": 1, "store": 1, "ca": 1 });
  if (secAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  if ((noun === "cert" || noun === "key" || noun === "plugin" || noun === "policy")
    && /^(?:add|delete|remove|install|uninstall|update|import|generate|set|unset)$/.test(verb ?? ""))
    return secTargets(["."]);
  if (noun === "sign") return secTargets(secNamed(scan, "output").filter(Boolean));
  return [];
};

const secConsulLike = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, config: 1, "config-dir": 1, "config-file": 1,
    "data-dir": 1, "bind": 1, "advertise": 1, "bootstrap-expect": 1, server: 0, client: 0,
    ui: 0, "node": 1, "datacenter": 1, "domain": 1, "encrypt": 1, "keyring-file": 1,
    "pid-file": 1, "log-file": 1, "log-level": 1, "syslog": 0, "dev": 0, "hcl": 1,
    "ca": 1, "cert": 1, "key": 1, "days": 1, "additional-ipaddress": 1, "additional-dnsname": 1,
    "name-constraint": 1, "domain-name": 1, "output": 1, "format": 1, "token": 1, "stale": 0,
    "detailed": 0, "http-addr": 1, "https-addr": 1, "grpc-addr": 1, "dns-port": 1 });
  if (secAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  if (noun === "agent" || noun === "server" || noun === "run") return secTargets(["."]);
  if (noun === "tls" && /^(?:ca|cert)$/.test(verb ?? ""))
    return scan.operands[2] === "create" ? secTargets(["."]) : [];
  if (noun === "keygen") return [];
  return [];
};

const secCmdkey = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const writing = args.some((word) => /^\/(?:add|generic|delete)(?::|$)/i.test(word));
  return writing ? secTargets(["."]) : [];
};

const secDoppler = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, project: 1, p: 1, config: 1, c: 1, token: 1,
    format: 1, "no-file": 0, "no-check-version": 0, "api-host": 1, "dashboard-host": 1,
    "config-dir": 1, silent: 0, json: 0, plain: 0, "name-transformer": 1, fallback: 1,
    "fallback-only": 0, "dynamic-ttl": 1, "preserve-env": 1, mount: 1, command: 1,
    "enable-rollback": 0, "no-read-env": 0, "no-exit-on-write-failure": 0, "exit-on-write-failure": 0,
    "max-retries": 1, "retry-interval": 1, "timeout": 1, "scope": 1, "file": 1, "output": 1,
    "value": 1, "visibility": 1, "no-verify-tls": 0, "verify-tls": 0, "disable-version-check": 0 });
  if (secAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  if (noun === "secrets" && verb === "download")
    return secFlag(scan, "no-file") ? [] : secTargets(["."]);
  if (/^(?:login|logout|setup|configure)$/.test(noun ?? "")) return secTargets(["."]);
  return [];
};

const secInfisical = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, env: 1, format: 1, "output-file": 1, path: 1,
    projectId: 1, token: 1, domain: 1, method: 1, "client-id": 1, "client-secret": 1,
    plain: 0, silent: 0, template: 1, tags: 1, expand: 1, "include-imports": 1,
    "secret-overriding": 1, config: 1, "report-path": 1, "project-config-dir": 1,
    "watch": 0, "watch-interval": 1, "command": 1, "file": 1, "recursive": 0, "name": 1,
    "value": 1, "type": 1, "secret-name": 1, "secret-value": 1, "environment": 1, "folder-path": 1 });
  if (secAsking(scan)) return [];
  const named = secNamed(scan, "output-file", "report-path").filter(Boolean);
  if (named.length && scan.operands.includes("export")) return secTargets(named);
  if (named.length && scan.operands[0] === "scan") return secTargets(named);
  if (/^(?:login|logout|init|agent)$/.test(scan.operands[0] ?? "")) return secTargets(["."]);
  return [];
};

const secGitCrypt = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, k: 1, "key-name": 1, f: 0, force: 0, e: 0,
    encrypted: 0, u: 0, unencrypted: 0, "trusted": 0, "no-commit": 0, "message": 1, m: 1 });
  if (secAsking(scan)) return [];
  const [sub, first] = scan.operands;
  if (sub === "export-key") return secTargets([first]);
  return /^(?:init|unlock|lock|refresh|add-gpg-user|migrate-key)$/.test(sub ?? "")
    ? secTargets(["."]) : [];
};

const secVeracrypt = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, create: 0, c: 0, mount: 1, dismount: 1, d: 1,
    list: 0, l: 0, test: 0, "volume-properties": 0, "change-password": 0, "backup-headers": 0,
    "restore-headers": 0, "create-keyfile": 0, size: 1, password: 1, p: 1, encryption: 1, e: 1,
    hash: 1, filesystem: 1, pim: 1, keyfiles: 1, k: 1, "random-source": 1, slot: 1,
    "protect-hidden": 0, truecrypt: 0, "non-interactive": 0, text: 0, t: 0, verbose: 0, v: 0,
    quiet: 0, q: 0, force: 0, f: 0, "mount-options": 1, o: 1, "auto-mount": 1, "explore": 0,
    "beep": 0, "cache": 0, "wipe-cache": 0, "password-cache": 0, "token-lib": 1, "token-slot": 1,
    "token-keyfile": 1, "new-password": 1, "new-pim": 1, "new-keyfiles": 1, "volume-type": 1,
    "inner-volume": 0, "outer-volume": 0, "quick": 0, "sector-size": 1, "cluster-size": 1,
    "quick-format": 0, "dynamic": 0, "sparse": 0, "no-size-check": 0, "filesystem-options": 1 });
  if (secAsking(scan)) return [];
  if (secFlag(scan, "list") || secFlag(scan, "l") || secFlag(scan, "test")
    || secFlag(scan, "volume-properties") || secNamed(scan, "dismount", "d").length) return [];
  const namedMount = secNamed(scan, "mount").filter(Boolean);
  if (namedMount.length) return secTargets(["."]);
  if (secFlag(scan, "create") || secFlag(scan, "c") || secFlag(scan, "change-password")
    || secFlag(scan, "backup-headers") || secFlag(scan, "restore-headers")
    || secFlag(scan, "create-keyfile")) return secTargets([scan.operands[0]]);
  return scan.operands.length >= 2 ? secTargets(["."]) : [];
};

const secGocryptfs = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, init: 0, passwd: 0, fsck: 0, info: 0, config: 1,
    passfile: 1, extpass: 1, cpuprofile: 1, plaintextnames: 0, reverse: 0, aessiv: 0,
    openssl: 0, sharedstorage: 0, acl: 0, xattr: 0, quiet: 0, q: 0, debug: 0, force_owner: 1,
    allow_other: 0, ro: 0, nosyslog: 0, zerokey: 0, scryptn: 1, longnamemax: 1, raw64: 0,
    trezor: 0, fido2: 1, hkdf: 0, salsaverify: 0, badname: 1, "ctlsock": 1, "idle": 1,
    "kernel_cache": 0, "cache": 1, "fuse-debug": 0, "notifypid": 1, "serialize_reads": 0,
    "deterministic-names": 0, "diriv": 0, "longnames": 0, "name": 1,
    "version": 0, "help": 0, "mount": 0, "unmount": 0, "check": 0, "cat": 0, "ls": 0 });
  if (secAsking(scan) || secFlag(scan, "fsck") || secFlag(scan, "info")) return [];
  if (secFlag(scan, "init") || secFlag(scan, "passwd")) return secTargets([scan.operands[0]]);
  return scan.operands.length >= 2 ? secTargets([scan.operands[0]]) : [];
};

const secMcrypt = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, a: 1, algorithm: 1, m: 1, mode: 1, k: 1, key: 1,
    s: 1, keysize: 1, d: 0, decrypt: 0, f: 0, force: 0, q: 0, quiet: 0, r: 0, bare: 0,
    "no-openpgp": 0, "openpgp-z": 1, u: 0, unlink: 0, z: 0, gzip: 0, p: 1, p2k: 1,
    hash: 1, salt: 1, iv: 1, flush: 0, list: 0, "list-hash": 0, "list-keymodes": 0,
    stdout: 0, "nodelete": 0, "double-encrypt": 0, "keymode": 1, "timed-p2k": 1 });
  if (secAsking(scan) || secFlag(scan, "stdout") || secFlag(scan, "list")
    || secFlag(scan, "list-hash") || secFlag(scan, "list-keymodes")) return [];
  const decrypting = secFlag(scan, "d") || secFlag(scan, "decrypt");
  return secTargets(scan.operands.map((file) => decrypting
    ? file.replace(/\.nc$/i, "") : file.endsWith(".nc") ? file : `${file}.nc`));
};

const secBcrypt = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, r: 0, recover: 0, o: 0, overwrite: 0, s: 0,
    silent: 0, c: 1, compress: 1 });
  if (secAsking(scan)) return [];
  const recovering = secFlag(scan, "r") || secFlag(scan, "recover");
  return secTargets(scan.operands.map((file) => recovering
    ? file.replace(/\.bfe$/i, "") : file.endsWith(".bfe") ? file : `${file}.bfe`));
};

const secRnpkeys = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, output: 1, o: 1, homedir: 1, keyfile: 1,
    "secret-keyfile": 1, password: 1, "pass-fd": 1, userid: 1, u: 1, "generate-key": 0,
    "gen-key": 0, "import-key": 0, "import-keys": 0, "export-key": 0, "export-secret-key": 0,
    "list-keys": 0, "remove-key": 0, "edit-key": 0, "revoke-key": 0, armor: 0, a: 0,
    "with-sigs": 0, "with-subkeys": 0, "s2k-iterations": 1, "s2k-msec": 1, hash: 1,
    cipher: 1, "creation": 1, "expiration": 1, bits: 1, curve: 1, expert: 0, force: 0,
    overwrite: 0, "allow-weak-hash": 0, "results": 1, "source": 1 });
  if (secAsking(scan) || secFlag(scan, "list-keys")) return [];
  const named = secNamed(scan, "output", "o").filter(Boolean);
  if (named.length) return secTargets(named);
  if (secFlag(scan, "generate-key") || secFlag(scan, "gen-key") || secFlag(scan, "import-key")
    || secFlag(scan, "import-keys") || secFlag(scan, "remove-key") || secFlag(scan, "edit-key")
    || secFlag(scan, "revoke-key")) return secTargets(["."]);
  return [];
};

const secYkman = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, device: 1, d: 1, reader: 1, r: 1, format: 1,
    f: 1, algorithm: 1, a: 1, "pin-policy": 1, "touch-policy": 1, "management-key": 1,
    "pin": 1, "puk": 1, "new-pin": 1, "new-puk": 1, "subject": 1, "valid-days": 1,
    "generate": 0, "self-signed": 0, "force": 0, "password": 1, "issuer": 1, "account": 1,
    "digits": 1, "period": 1, "counter": 1, "touch": 0, "require-touch": 0, "hidden": 0,
    "credential-id": 1, "application": 1, "name": 1, "user": 1, "type": 1, "slot": 1,
    "key": 1, "certificate": 1, "output": 1, "input": 1, "file": 1, "directory": 1,
    "enable": 1, "disable": 1, "auto-eject-timeout": 1, "challenge-response-timeout": 1,
    "usb": 0, "nfc": 0, "eject": 0, "list": 0, "info": 0, "reset": 0, "delete": 0, "add": 0 });
  if (secAsking(scan)) return [];
  const words = scan.operands;
  if (words.includes("export") || (words.includes("generate") && words.length >= 3))
    return secTargets([words.at(-1)]);
  if ((words[0] === "oath" && /^(?:add|delete|rename)$/.test(words[2] ?? ""))
    || (words[0] === "fido" && words.includes("delete"))
    || (words[0] === "config") || (words[0] === "piv" && /^(?:reset|import|move|delete)$/.test(words[2] ?? ""))
    || (words[0] === "openpgp" && /^(?:reset|import)$/.test(words[2] ?? "")))
    return secTargets(["."]);
  return [];
};

const secDbmmanage = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, i: 0, stdin: 0, "no-prompt": 0 });
  if (secAsking(scan)) return [];
  if (/^(?:view|check)$/.test(scan.operands[1] ?? "")) return [];
  return secTargets([scan.operands[0]]);
};

const secKadmin = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, k: 1, keytab: 1, q: 1, query: 1, p: 1,
    principal: 1, w: 1, password: 1, r: 1, realm: 1, s: 1, server: 1, c: 1, config: 1,
    d: 1, dbname: 1, x: 1, "db-args": 1, e: 1, encryption: 1, randkey: 0, keepold: 0,
    noold: 0, norandkey: 0, "allow-tickets": 0, "allow-forwardable": 0, "allow-renewable": 0,
    "allow-proxiable": 0, "allow-postdated": 0, "allow-svr": 0, "allow-tgt-based": 0,
    "allow-dup-skey": 0, "requires-preauth": 0, "requires-hw-auth": 0, "pwchange-service": 0,
    "support-desmd5": 0, "new-principal": 0, "ok-to-auth-as-delegate": 0, "ok-as-delegate": 0,
    "no-auth-data-required": 0, "lockdown-keys": 0, "expire": 1, "pwexpire": 1, "maxlife": 1,
    "maxrenewlife": 1, "kvno": 1, "policy": 1, "clearpolicy": 0, "unlock": 0, "failauthcount": 1,
    "tl-data": 1, "string-attr": 1, "add": 0, "remove": 0, "modify": 0, "delete": 0, "list": 0,
    "get": 0, "purgekeys": 0, "cpw": 0, "change-password": 0, "ktadd": 0, "ktremove": 0,
    "addprinc": 0, "modprinc": 0, "delprinc": 0, "renprinc": 0, "addpol": 0, "modpol": 0,
    "delpol": 0, "getprinc": 0, "listprincs": 0, "getpol": 0, "listpols": 0, "getprivs": 0 });
  if (secAsking(scan)) return [];
  const query = secNamed(scan, "q", "query")[0] ?? "";
  const words = [...query.split(/\s+/).filter(Boolean), ...scan.operands];
  const sub = words[0] ?? "";
  if (sub === "ktadd") {
    const named = secNamed(scan, "k", "keytab").filter(Boolean);
    return named.length ? secTargets(named) : secTargets(["."]);
  }
  return /^(?:addprinc|modprinc|delprinc|renprinc|addpol|modpol|delpol|cpw|change_password|ktremove|purgekeys)$/.test(sub)
    ? secTargets(["."]) : [];
};

const secCertutil = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, d: 1, n: 1, t: 1, i: 1, o: 1, f: 1, p: 1, h: 1,
    s: 1, v: 1, m: 1, y: 1, g: 1, q: 1, z: 1, k: 1, c: 1, e: 1, b: 1, w: 1, P: 1,
    "db-prefix": 1, "key-prefix": 1, "cert-prefix": 1, slot: 1, "token-name": 1, password: 1,
    "noise-file": 1, "ext-file": 1, "ext-key-usage": 1, "ns-cert-type": 1, "cert-type": 1,
    email: 1, subject: 1, issuer: 1, nickname: 1, trust: 1, input: 1, output: 1, ascii: 0,
    a: 0, "self-sign": 0, x: 0, batch: 0, B: 0, create: 0, "empty-password": 0,
    "key-type": 1, "curve": 1, "hash-alg": 1, "sign-alg": 1, "policy": 1, "ext-policy": 1,
    "ext-crl-dist": 1, "ext-aia": 1, "ext-sia": 1, "ext-ian": 1, "ext-san": 1, "dns-names": 1,
    "ip-addresses": 1, "email-addresses": 1, "serial-number": 1, "validity-months": 1,
    "key-size": 1, "exponent": 1, "token": 1, "slot-name": 1, "module": 1, "library": 1,
    "mechanism": 1, "mechanisms": 1, "ciphers": 1, "default": 1, "force": 0, "nocertdb": 0,
    "installdir": 1, "rawlist": 0, "chkfips": 0, "fips": 0, "pwfile": 1, "secmod": 1,
    "jar": 1, "add": 1, "delete": 1, "enable": 1, "disable": 1, "list": 0 });
  if (secAsking(scan)) return [];
  const named = secNamed(scan, "o", "output").filter(Boolean);
  if (named.length) return secTargets(named);
  const writing = ["A", "S", "G", "D", "M", "T", "F", "N", "W", "B"];
  if (writing.some((letter) => scan.flags.has(letter))) {
    const dir = secNamed(scan, "d")[0];
    return secTargets([dir ? dir.replace(/^(?:sql|dbm|extern):/, "") : "."]);
  }
  return [];
};

const secPk12 = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, o: 1, output: 1, i: 1, import: 1, d: 1, dbdir: 1,
    P: 1, "db-prefix": 1, n: 1, name: 1, W: 1, "pkcs12-password": 1, K: 1, "db-password": 1,
    c: 1, cipher: 1, C: 1, "cert-cipher": 1, k: 1, "key-cipher": 1, "key-len": 1,
    "cert-key-len": 1, "mac-iterations": 1, "key-iterations": 1, "cert-iterations": 1,
    chain: 0, "no-key": 0, "no-cert": 0, l: 0, list: 0, r: 0, raw: 0, "slot": 1,
    "token-name": 1, "password": 1, "key-password": 1, "cert-password": 1, "mac-password": 1 });
  if (secAsking(scan) || secFlag(scan, "l") || secFlag(scan, "list")) return [];
  const named = secNamed(scan, "o", "output").filter(Boolean);
  if (named.length) return secTargets(named);
  if (secNamed(scan, "i", "import").length) {
    const dir = secNamed(scan, "d", "dbdir")[0];
    return secTargets([dir ? dir.replace(/^(?:sql|dbm|extern):/, "") : "."]);
  }
  return [];
};

const secP11kit = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, format: 1, filter: 1, purpose: 1, "to": 1,
    "from": 1, comment: 1, label: 1, id: 1, "token": 1, "provider": 1, "module": 1,
    "socket": 1, "name": 1, "user": 1, "group": 1, "kill": 0, "background": 0, "foreground": 0,
    "verbose": 0, "quiet": 0, "dry-run": 0, "overwrite": 0, "force": 0, "in-place": 0,
    "output": 1, "input": 1, "file": 1, "directory": 1, "path": 1, "config": 1 });
  if (secAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  if (noun === "extract-trust") return secTargets([scan.operands.at(-1)]);
  if (noun === "trust" && /^(?:anchor|extract-compat)$/.test(verb ?? ""))
    return secTargets([scan.operands.at(-1)]);
  if (noun === "server") return secTargets(["."]);
  return [];
};

const secUsign = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, G: 0, generate: 0, S: 0, sign: 0, V: 0,
    verify: 0, F: 0, fingerprint: 0, s: 1, "secret-key": 1, p: 1, "public-key": 1, m: 1,
    message: 1, x: 1, signature: 1, c: 1, comment: 1, q: 0, quiet: 0 });
  if (secAsking(scan) || secFlag(scan, "V") || secFlag(scan, "verify")
    || secFlag(scan, "F") || secFlag(scan, "fingerprint")) return [];
  if (secFlag(scan, "G") || secFlag(scan, "generate"))
    return secTargets([...secNamed(scan, "s", "secret-key"), ...secNamed(scan, "p", "public-key")]);
  if (secFlag(scan, "S") || secFlag(scan, "sign")) {
    const named = secNamed(scan, "x", "signature").filter(Boolean);
    if (named.length) return secTargets(named);
    const message = secNamed(scan, "m", "message")[0];
    return message ? secTargets([`${message}.sig`]) : [];
  }
  return [];
};

const secEnvchain = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, set: 0, unset: 0, list: 0, "no-require-passphrase": 0,
    "require-passphrase": 0, "passphrase": 1, "namespace": 1, "variable": 1, "value": 1 });
  if (secAsking(scan)) return [];
  return secFlag(scan, "set") || secFlag(scan, "unset") ? secTargets(["."]) : [];
};

const secFscrypt = (args: string[]): string[] => {
  if (secAskingFirst(args)) return [];
  const scan = secScan(args, { ...SEC_COMMON, config: 1, mount: 1, user: 1, source: 1, name: 1,
    protector: 1, policy: 1, "key-provider": 1, "skip-unlock": 0, "no-recovery": 0, quiet: 0,
    q: 0, verbose: 0, "all-users": 0, force: 0, time: 1, target: 1, "protector-id": 1,
    "policy-id": 1, "mountpoint": 1, "directory": 1, "file": 1, "path": 1, "key": 1,
    "passphrase": 1, "recovery": 0, "pam": 0, "login": 0, "logout": 0, "session": 0 });
  if (secAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  if (/^(?:setup|encrypt|unlock|lock)$/.test(noun ?? "")) return secTargets(["."]);
  if (noun === "metadata" && /^(?:create|destroy|change-passphrase|add-protector|remove-protector|add-policy|remove-policy)$/.test(verb ?? ""))
    return secTargets(["."]);
  return [];
};

const SEC_TOOLS: Record<string, (args: string[]) => string[]> = {
  pass: secPass,
  gopass: secSubs(["init", "insert", "add", "generate", "edit", "rm", "remove", "delete", "mv",
    "copy", "cp", "sync", "clone", "config", "setup"],
    { store: 1, path: 1, clip: 0, c: 0, force: 0, f: 0, yes: 0, password: 1, length: 1,
      symbols: 0, generate: 0, editor: 1, mount: 1, remote: 1, branch: 1, config: 1, "no-symbols": 0 }),
  "keepassxc-cli": secKeepass,
  keepassxc: secTool({ takes: { config: 1, localconfig: 1, k: 1, keyfile: 1, "pw-stdin": 0,
      minimized: 0, "allow-screencapture": 0, lock: 0, "debug-info": 0, "start-minimized": 0 },
    out: ["config", "localconfig"], operandOut: "first", outDefault: "." }),
  kpcli: secTool({ takes: { kdb: 1, key: 1, readonly: 0, "no-recycle": 0, histfile: 1,
      command: 1, "kdb-version": 1, "pwfile": 1, "keyfile": 1 },
    out: ["kdb", "histfile"], require: ["kdb", "histfile"], silent: ["readonly"] }),
  bw: secBw,
  rbw: secSubs(["add", "edit", "remove", "rm", "generate", "sync", "register", "config", "import", "purge"],
    { folder: 1, user: 1, uri: 1, length: 1, "no-symbols": 0, clip: 0, field: 1, raw: 0,
      "no-lock": 0, "lock-timeout": 1, "sync-interval": 1, "pinentry": 1, "base-url": 1,
      "identity-url": 1, "notifications-url": 1, email: 1, "device-id": 1, "client-cert": 1 }),
  op: secOp,
  lpass: secSubs(["login", "logout", "add", "edit", "generate", "rm", "remove", "mv", "import",
    "sync", "passwd", "duplicate"],
    { username: 1, password: 1, url: 1, notes: 1, sync: 1, clip: 0, c: 0, quiet: 0, q: 0,
      "basic-regexp": 0, "fixed-strings": 0, field: 1, "password-length": 1, "no-symbols": 0,
      "non-interactive": 0, "color": 1, "format": 1, "name": 1, "group": 1, "id": 1 }),
  dcli: secSubs(["sync", "configure", "backup"],
    { directory: 1, output: 1, o: 1, field: 1, f: 1, format: 1, debug: 0, "no-password": 0,
      "save-master-password": 1, "disable-auto-sync": 1, "user-presence": 1, method: 1 },
    ["directory"]),
  keyring: secSubs(["set", "del", "delete", "disable"],
    { backend: 1, "list-backends": 0, "keyring-path": 1, "config-path": 1, "data-path": 1 }),
  "secret-tool": secSubs(["store", "clear"], { label: 1, collection: 1, "unlock": 0 }),
  "kwallet-query": secTool({ takes: { w: 1, "write-password": 1, r: 1, "read-password": 1,
      l: 0, "list-entries": 0, f: 1, folder: 1, password: 1, "wallet": 1, "entry": 1 },
    require: ["w", "write-password"], outDefault: "." }),
  security: secSecurity,
  cmdkey: secCmdkey,
  "git-credential-manager": secSubs(["store", "erase", "configure", "unconfigure"],
    { "no-ui": 0, timeout: 1, "provider": 1, "authority": 1, "namespace": 1, "trace": 0 }),
  "git-credential-libsecret": secSubs(["store", "erase"], {}),
  "git-credential-osxkeychain": secSubs(["store", "erase"], {}),
  "git-credential-wincred": secSubs(["store", "erase"], {}),
  "git-credential-store": secSubs(["store", "erase"], { file: 1, timeout: 1 }, ["file"]),
  "git-credential-cache": secSubs(["store", "erase", "exit"], { timeout: 1, socket: 1 }, ["socket"]),
  "gnome-keyring-daemon": secHere({ login: 0, replace: 0, daemonize: 0, foreground: 0,
    components: 1, "control-directory": 1, unlock: 0, start: 0, "login-timeout": 1 },
    { out: ["control-directory"] }),
  vault: secVault,
  bao: secVault,
  doppler: secDoppler,
  infisical: secInfisical,
  "aws-vault": secSubs(["add", "remove", "rm", "rotate", "clear"],
    { backend: 1, profile: 1, region: 1, duration: 1, "assume-role-ttl": 1, "session-ttl": 1,
      mfa: 1, "no-session": 0, debug: 0, prompt: 1, stdout: 0, format: 1, "env-file": 1,
      "source-profile": 1, "role-arn": 1, "external-id": 1, "mfa-token": 1, "sso": 0 }),
  vaulted: secSubs(["add", "edit", "rm", "remove", "rotate"],
    { "aws-config-file": 1, "aws-credentials-file": 1, profile: 1, region: 1, duration: 1 }),
  teller: secSubs(["new", "init"],
    { config: 1, "config-path": 1, provider: 1, project: 1, stage: 1, "redact": 0, "sync": 0 }),
  "dotenv-vault": secSubs(["new", "login", "logout", "push", "pull", "build", "rotate"],
    { "dotenv-me": 1, "environment": 1, env: 1, "file": 1, "yes": 0, y: 0, "force": 0 }),
  "git-secret": secSubs(["init", "add", "remove", "hide", "reveal", "tell", "removeperson",
    "clean", "killperson"],
    { d: 1, dir: 1, p: 1, passphrase: 1, f: 0, force: 0, v: 0, verbose: 0, i: 0, ignore: 0,
      m: 0, preserve: 0, F: 0, "no-commit": 0, "gpg": 1, "homedir": 1 }),
  "git-crypt": secGitCrypt,
  transcrypt: secTool({ takes: { c: 1, cipher: 1, p: 1, password: 1, "export-gpg": 1,
      "import-gpg": 1, display: 0, list: 0, "flush-credentials": 0, uninstall: 0, upgrade: 0,
      rekey: 0, y: 0, yes: 0, "set-context": 1, context: 1, "show-raw": 0, "raw": 0 },
    out: ["export-gpg"], outDefault: ".", silent: ["display", "list"] }),
  blackbox_initialize: secHere({}),
  blackbox_edit_start: secHere({}),
  blackbox_edit_end: secHere({}),
  blackbox_decrypt_all_files: secHere({}),
  blackbox_register_new_file: secHere({}),
  blackbox_remove_file: secHere({}),
  blackbox_update_all_files: secHere({}),
  blackbox_shred_all_files: secHere({}),
  eyaml: secEyaml,
  kubeseal: secTool({ takes: { w: 1, "sealed-secret-file": 1, f: 1, "secret-file": 1, cert: 1,
      "controller-name": 1, "controller-namespace": 1, format: 1, o: 1, scope: 1, namespace: 1,
      name: 1, "merge-into": 1, raw: 0, "from-file": 1, "fetch-cert": 0, "re-encrypt": 0,
      "allow-empty-data": 0, "recovery-unseal": 0, "recovery-private-key": 1, "kubeconfig": 1,
      "context": 1, "cluster": 1, "user": 1, "token": 1, "as": 1, "as-group": 1, "as-uid": 1,
      "cache-dir": 1, "certificate-authority": 1, "client-certificate": 1, "client-key": 1,
      "insecure-skip-tls-verify": 0, "proxy-url": 1, "request-timeout": 1, "server": 1,
      "tls-server-name": 1, "disable-compression": 0, "match-server-version": 0 },
    out: ["w", "sealed-secret-file", "merge-into"], require: ["w", "sealed-secret-file", "merge-into"] }),
  "consul-template": secConsulTemplate,
  vaultwarden: secTool({ takes: { config: 1, "data-folder": 1, "web-vault-folder": 1,
      "rsa-key-filename": 1, "icon-cache-folder": 1, "attachments-folder": 1, "sends-folder": 1,
      "tmp-folder": 1, "log-file": 1, "database-url": 1, "domain": 1, "rocket-address": 1,
      "rocket-port": 1, "rocket-workers": 1, "websocket-address": 1, "websocket-port": 1 },
    out: ["data-folder", "log-file", "rsa-key-filename"], outDefault: ".", allowNoSub: true,
    sub: { hash: { outDefault: undefined, out: [] } } }),
  veracrypt: secVeracrypt,
  truecrypt: secVeracrypt,
  encfs: secTool({ takes: { reverse: 0, public: 0, ondemand: 0, idle: 1, extpass: 1,
      standard: 0, paranoia: 0, anykey: 0, forcedecode: 0, "require-macs": 0, f: 0,
      foreground: 0, v: 0, verbose: 0, "no-default-flags": 0, nocache: 0, delaymount: 0,
      owner: 1, "config": 1, "password": 1, "stdinpass": 0, "test": 0, "info": 0,
      "cat": 0, "ls": 0, "show-defaults": 0, "new": 0, "passwd": 0, "export": 0 },
    operandOut: "first", requireOperand: true,
    silent: ["test", "info", "cat", "ls", "show-defaults", "export"] }),
  gocryptfs: secGocryptfs,
  cryfs: secTool({ takes: { config: 1, cipher: 1, blocksize: 1, f: 0, foreground: 0,
      "allow-replaced-filesystem": 0, "allow-filesystem-upgrade": 0, "create-missing-basedir": 0,
      "create-missing-mountpoint": 0, "unmount-idle": 1, "missing-block-is-integrity-violation": 0,
      "local-state-dir": 1, logfile: 1, "config-file": 1, "password": 1, "extpass": 1,
      "readonly": 0, "allow-other": 0, "allow-root": 0, "default-permission": 1, "uid": 1,
      "gid": 1, "umask": 1, "fuse-option": 1, "o": 1, "cipher-name": 1, "block-size": 1 },
    out: ["logfile", "local-state-dir"], operandOut: "first", requireOperand: true }),
  securefs: secTool({ takes: { config: 1, pass: 1, askpass: 1, keyfile: 1, format: 1,
      pbkdf2: 0, argon2: 0, iterations: 1, salt: 1, iv: 1, "max-name-len": 1, "long-name": 0,
      "store-time": 0, trace: 0, insecure: 0, background: 0, b: 0, foreground: 0, f: 0,
      "allow-other": 0, o: 1, "max-idle-seconds": 1, "password": 1, "key": 1, "name": 1 },
    sub: { create: { operandOut: "first" }, mount: { operandOut: "first" },
      chpass: { operandOut: "first" }, migrate: { operandOut: "first" },
      "fix": { operandOut: "first" } } }),
  ccrypt: secInPlace({ k: 1, key: 1, K: 1, keyfile: 1, S: 1, suffix: 1, r: 0, recursive: 0,
    f: 0, force: 0, q: 0, quiet: 0, v: 0, verbose: 0, t: 0, timid: 0, l: 0, loose: 0, m: 0,
    mismatch: 0, E: 1, envvar: 1, B: 0, braindamage: 0, e: 0, encrypt: 0, d: 0, decrypt: 0,
    x: 0, keychange: 0, c: 0, cat: 0 }, ["c", "cat"]),
  mcrypt: secMcrypt,
  aescrypt: secAescrypt,
  bcrypt: secBcrypt,
  ccencrypt: secInPlace({ k: 1, key: 1, K: 1, keyfile: 1, E: 1, envvar: 1, f: 0, force: 0,
    q: 0, quiet: 0, v: 0, verbose: 0, t: 0, timid: 0, l: 0, loose: 0, m: 0, mismatch: 0,
    B: 0, braindamage: 0, c: 0, cat: 0 }, ["c", "cat"], ".cpt"),
  ccdecrypt: secTool({ takes: { k: 1, key: 1, K: 1, keyfile: 1, E: 1, envvar: 1, f: 0,
      force: 0, q: 0, quiet: 0, v: 0, verbose: 0, t: 0, timid: 0, l: 0, loose: 0, m: 0,
      mismatch: 0, B: 0, braindamage: 0, c: 0, cat: 0 },
    operandOut: "all", operandReplace: [/\.cpt$/i, ""], silent: ["c", "cat"] }),
  rnp: secRnp,
  rnpkeys: secRnpkeys,
  gpgsm: secTool({ takes: { o: 1, output: 1, homedir: 1, keyring: 1, trustlist: 1, options: 1,
      recipient: 1, r: 1, signer: 1, u: 1, "local-user": 1, encrypt: 0, e: 0, sign: 0, s: 0,
      detach: 0, decrypt: 0, d: 0, verify: 0, import: 0, "gen-key": 0, "list-keys": 0, k: 0,
      "list-secret-keys": 0, K: 0, export: 0, "delete-keys": 0, armor: 0, a: 0, base64: 0,
      cipher: 1, digest: 1, passphrase: 1, "passphrase-file": 1, "pinentry-mode": 1, batch: 0,
      "with-fingerprint": 0, "with-keygrip": 0, "show-serial": 0, "dump-keys": 0,
      "dump-chain": 0, fingerprint: 0, "default-key": 1, "encrypt-to": 1, "status-fd": 1,
      "logger-fd": 1, "command-fd": 1, "log-file": 1, "debug-level": 1, "keyserver": 1,
      "auto-key-locate": 1, "trust-model": 1, "compliance": 1, "request-origin": 1 },
    out: ["o", "output"], require: ["o", "output", "import", "gen-key", "delete-keys"],
    outDefault: ".", silent: ["list-keys", "k", "list-secret-keys", "K", "verify", "export",
      "fingerprint", "dump-keys", "dump-chain"] }),
  sqop: secTool({ takes: { output: 1, o: 1, "signing-key": 1, "private-key": 1, "public-key": 1,
      "with-password": 0, armor: 0, binary: 0, "session-key": 1, recipient: 1, r: 1,
      "cert-file": 1, "cert": 1, "key": 1, "password": 1, "time": 1, "notation": 1,
      "profile": 1, "cipher-suite": 1, "hash-algorithm": 1, "compression": 1 },
    out: ["output", "o"], require: ["output", "o"], allowNoSub: true,
    silentSubs: ["verify"] }),
  puttygen: secTool({ takes: { o: 1, output: 1, O: 1, "output-type": 1, t: 1, type: 1, b: 1,
      bits: 1, C: 1, comment: 1, P: 1, "old-passphrase": 1, N: 1, "new-passphrase": 1,
      "old-passphrase-file": 1, "new-passphrase-file": 1, "random-device": 1, pgpfp: 0,
      fingerprint: 0, l: 0, public: 0, L: 0, "public-openssh": 0, quiet: 0, q: 0,
      "private-openssh": 0, "private-openssh-new": 0, "private": 0, "public-rfc4716": 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  ykman: secYkman,
  "piv-tool": secTool({ takes: { output: 1, o: 1, slot: 1, s: 1, algorithm: 1, a: 1,
      "pin-policy": 1, "touch-policy": 1, key: 1, certificate: 1, generate: 0, selfsign: 0,
      "write-certificate": 0, "read-certificate": 0, "verify-pin": 0, "change-pin": 0,
      "change-puk": 0, reset: 0, status: 0, "set-ccc": 0, "set-chuid": 0, "set-retries": 1,
      "move-key": 1, "delete-key": 1, "delete-certificate": 1, "import-key": 1, "import-certificate": 1,
      "attest": 1, "test-signature": 1, "test-decipher": 1, "sign": 1, "decipher": 1,
      "reader": 1, "pin": 1, "puk": 1, "management-key": 1, "subject": 1, "valid-days": 1,
      "hash": 1, "format": 1, "input": 1, "file": 1, "name": 1, "value": 1, "data": 1 },
    out: ["output", "o"], require: ["output", "o", "generate", "write-certificate",
      "change-pin", "change-puk", "reset", "set-ccc", "set-chuid", "set-retries", "move-key",
      "delete-key", "delete-certificate", "import-key", "import-certificate"],
    outDefault: ".", silent: ["status", "verify-pin"] }),
  "pkcs11-tool": secTool({ takes: { module: 1, "token-label": 1, slot: 1, id: 1, label: 1,
      type: 1, "output-file": 1, "input-file": 1, "signature-format": 1, mechanism: 1,
      keypairgen: 0, "write-object": 1, "read-object": 0, sign: 0, verify: 0, encrypt: 0,
      decrypt: 0, "list-objects": 0, "list-slots": 0, "list-token-slots": 0, "show-info": 0,
      "init-token": 0, "init-pin": 0, "change-pin": 0, login: 0, pin: 1, "so-pin": 1,
      "new-pin": 1, "application-label": 1, "application-id": 1, "object-id": 1,
      "attr-from": 1, "allowed-mechanisms": 1, "usage-sign": 0, "usage-decrypt": 0,
      "usage-encrypt": 0, "usage-verify": 0, "usage-wrap": 0, "usage-unwrap": 0,
      "usage-derive": 0, "sensitive": 0, "always-auth": 0, "extractable": 0, "private": 0,
      "public": 0, "token": 0, "session": 0, "slot-description": 1, "slot-index": 1,
      "token-serial": 1, "manufacturer": 1, "model": 1, "serial": 1,
      "key-type": 1, "key-usage": 1, "key-size": 1, "curve": 1, "hash-algorithm": 1,
      "salt-len": 1, "mgf": 1, "iv": 1, "aad": 1, "tag": 1, "data": 1, "file": 1, "path": 1 },
    out: ["output-file"], require: ["output-file", "keypairgen", "write-object", "init-token",
      "init-pin", "change-pin"], outDefault: ".",
    silent: ["list-objects", "list-slots", "list-token-slots", "show-info", "verify"] }),
  "softhsm2-util": secTool({ takes: { "init-token": 0, slot: 1, label: 1, pin: 1, "so-pin": 1,
      import: 1, id: 1, "show-slots": 0, "delete-token": 0, free: 0, "token": 1, "object": 1,
      "type": 1, "key-type": 1, "key-size": 1, "curve": 1, "path": 1, "file": 1, "name": 1 },
    require: ["init-token", "import", "delete-token"], outDefault: ".", silent: ["show-slots"] }),
  tpm2_createprimary: secTool({ takes: { c: 1, "primary-context": 1, C: 1, hierarchy: 1, g: 1,
      "hash-algorithm": 1, G: 1, "key-algorithm": 1, P: 1, "hierarchy-auth": 1, p: 1,
      "key-auth": 1, L: 1, policy: 1, a: 1, attributes: 1, "outside-info": 1,
      "creation-data": 1, "creation-hash": 1, "creation-ticket": 1, "pcr-list": 1,
      "pcr-digest": 1, "template-data": 1, "auth": 1, "session": 1, "flush": 0, "quiet": 0 },
    out: ["c", "primary-context", "creation-data", "creation-hash", "creation-ticket"],
    require: ["c", "primary-context", "creation-data", "creation-hash", "creation-ticket"] }),
  tpm2_create: secTool({ takes: { C: 1, "parent-context": 1, g: 1, G: 1, u: 1, public: 1, r: 1,
      private: 1, P: 1, p: 1, L: 1, a: 1, i: 1, "sealing-input": 1, "outside-info": 1,
      "creation-data": 1, "creation-hash": 1, "creation-ticket": 1, "pcr-list": 1,
      "pcr-digest": 1, "template-data": 1, "key-auth": 1, "parent-auth": 1, "policy": 1,
      "attributes": 1, "hash-algorithm": 1, "key-algorithm": 1, "auth": 1, "session": 1 },
    out: ["u", "public", "r", "private", "creation-data", "creation-hash", "creation-ticket"],
    require: ["u", "public", "r", "private", "creation-data", "creation-hash", "creation-ticket"] }),
  tpm2_load: secTool({ takes: { C: 1, "parent-context": 1, u: 1, public: 1, r: 1, private: 1,
      c: 1, "key-context": 1, P: 1, "parent-auth": 1, L: 1, policy: 1, name: 1,
      "qualified-name": 1, "auth": 1, "session": 1, "flush": 0, "quiet": 0 },
    out: ["c", "key-context", "name", "qualified-name"], require: ["c", "key-context"] }),
  tpm2_sign: secTool({ takes: { c: 1, "key-context": 1, g: 1, "hash-algorithm": 1, f: 1,
      format: 1, o: 1, signature: 1, t: 1, ticket: 1, p: 1, auth: 1, L: 1, policy: 1,
      d: 0, digest: 0, "session": 1, "flush": 0, "quiet": 0, "in-scheme": 1, "scheme": 1 },
    out: ["o", "signature", "t", "ticket"], require: ["o", "signature", "t", "ticket"] }),
  tpm2_readpublic: secTool({ takes: { c: 1, "object-context": 1, o: 1, output: 1, n: 1, name: 1,
      f: 1, format: 1, "qualified-name": 1, "auth": 1, "session": 1, "flush": 0, "quiet": 0 },
    out: ["o", "output", "n", "name", "qualified-name"],
    require: ["o", "output", "n", "name", "qualified-name"] }),
  clevis: secClevis,
  "systemd-creds": secSystemdCreds,
  "systemd-cryptenroll": secTool({ takes: { password: 0, recovery: 0, "recovery-key": 0,
      tpm2: 0, "tpm2-device": 1, "tpm2-pcrs": 1, "tpm2-public-key": 1, "tpm2-signature": 1,
      fido2: 0, "fido2-device": 1, pkcs11: 0, "pkcs11-token-uri": 1, wipe: 0, "wipe-slot": 1,
      unlock: 0, "unlock-key-file": 1, "unlock-password": 0, "unlock-tpm2-device": 1,
      "unlock-fido2-device": 1, "unlock-pkcs11-token-uri": 1, "unlock-recovery": 0,
      "unlock-headless": 0, headless: 0, "no-pager": 0, "tpm2-pcrlock": 1,
      "fido2-credential-algorithm": 1, "pkcs11-token-driver": 1, "recovery-key-file": 1,
      "password-file": 1, "key-file": 1, "slot": 1, "type": 1, "name": 1, "value": 1 },
    operandOut: "first", requireOperand: true }),
  notation: secNotation,
  gitsign: secTool({ takes: { "output-signature": 1, "output-certificate": 1,
      "certificate-chain": 1, "signing-key": 1, "public-key": 1, "private-key": 1,
      "rekor-url": 1, "fulcio-url": 1, "oidc-issuer": 1, "oidc-client-id": 1,
      "oidc-redirect-url": 1, timestamp: 0, "timestamp-url": 1, signature: 1, certificate: 1,
      "certificate-identity": 1, "certificate-oidc-issuer": 1, default: 0, config: 1,
      "fulcio-auth-flow": 1, "oidc-disable-providers": 0, "offline": 0, "detach": 0,
      "armor": 0, "insecure": 0, "allow-insecure": 0, "tlog-upload": 0, "no-tlog-upload": 0,
      "signing-config": 1, "trusted-root": 1, "bundle": 1, "output-bundle": 1, "key": 1,
      "identity-token": 1, "identity-token-file": 1, "certificate-identity-regexp": 1,
      "certificate-oidc-issuer-regexp": 1, "certificate-github-workflow-name": 1,
      "certificate-github-workflow-ref": 1, "certificate-github-workflow-repository": 1,
      "certificate-github-workflow-sha": 1, "certificate-github-workflow-trigger": 1 },
    out: ["output-signature", "output-certificate", "output-bundle"],
    sub: { "sign-blob": { require: ["output-signature", "output-certificate", "output-bundle"] },
      sign: { require: ["output-signature", "output-certificate", "output-bundle"] },
      initialize: { outDefault: "." } },
    silentSubs: ["verify", "verify-blob"] }),
  osslsigncode: secTool({ takes: { in: 1, out: 1, certs: 1, key: 1, pass: 1, pkcs12: 1, spc: 1,
      pvk: 1, ac: 1, t: 1, ts: 1, h: 1, comm: 0, n: 1, i: 1, info: 1, jp: 1, ph: 0, nest: 0,
      add: 0, index: 1, verbose: 0, quiet: 0, engine: 1, provider: 1, crl: 1, CRLfile: 1,
      CAfile: 1, "ignore-cdp": 0, "ignore-timestamp": 0, legacy: 0, pem: 0, "pkcs11engine": 1,
      "pkcs11module": 1, "pkcs11cert": 1, "pkcs11key": 1, "readpass": 1, "askpass": 0,
      "nolegacy": 0, "http": 1, "proxy": 1, "noverifypeer": 0, "nocrl": 0, "nochain": 0,
      "time": 1, "timestamp": 1, "hash": 1, "algorithm": 1, "name": 1, "url": 1, "info-url": 1 },
    out: ["out"], sub: { sign: { require: ["out"] }, "extract-signature": { require: ["out"] },
      "attach-signature": { require: ["out"] }, "remove-signature": { require: ["out"] },
      "extract-data": { require: ["out"] }, "add-signature": { require: ["out"] } },
    silentSubs: ["verify"] }),
  "in-toto-run": secHere({ "step-name": 1, "signing-key": 1, keyid: 1, gpg: 0, "gpg-home": 1,
    "gpg-keyid": 1, "use-dsse": 0, "metadata-directory": 1, products: 1, materials: 1,
    "record-streams": 0, "no-command": 0, "exclude-patterns": 1, "base-path": 1,
    "lstrip-paths": 1, environment: 1, "local-assignments": 1, "run-dir": 1,
    "signing-key-pw": 1, "keyid-prefix": 1, "dsse": 0, "in-toto": 0, "layout": 1 },
    { out: ["metadata-directory"] }),
  dehydrated: secTool({ takes: { register: 0, cron: 0, signcsr: 1, revoke: 1, cleanup: 0,
      config: 1, domain: 1, "accept-terms": 0, challenge: 1, hook: 1, out: 1, privkey: 1,
      account: 1, algo: 1, force: 0, "keep-going": 0, lockfile: 1, ocsp: 0,
      "preferred-chain": 1, "full-chain": 0, ipv4: 0, ipv6: 0, "ocsp-must-staple": 0,
      rename: 0, insecure: 0, ca: 1, "ca-path": 1, email: 1, env: 0, "private-key": 1,
      "account-key": 1, "domains-txt": 1, "base-dir": 1, "wellknown": 1, "key-algo": 1,
      "key-size": 1, "renew-days": 1, "api": 1, "contact-email": 1, "hook-chain": 0 },
    out: ["out", "lockfile"], outDefault: ".", silent: ["signcsr", "env"] }),
  "acme-tiny": secTool({ takes: { "account-key": 1, csr: 1, "acme-dir": 1, ca: 1,
      "disable-check": 0, contact: 1, "directory-url": 1, quiet: 0, "check": 0, "dry-run": 0 },
    out: ["acme-dir"], require: ["acme-dir"] }),
  getssl: secHere({ c: 1, config: 1, d: 1, domain: 1, a: 0, all: 0, f: 0, force: 0, q: 0,
    quiet: 0, w: 1, "working-dir": 1, u: 0, upgrade: 0, create: 0, "check-config": 0,
    "list": 0, "revoke": 0, "renew": 0, "test": 0, "staging": 0, "production": 0 },
    { out: ["w", "working-dir"], silent: ["check-config", "list", "test"] }),
  simp_le: secTool({ takes: { f: 1, file: 1, d: 1, domain: 1, email: 1, default_root: 1,
      tos_sha256: 1, reuse_key: 0, reuse_csr: 0, cert_min_time: 1, valid_min: 1, server: 1,
      account_key: 1, account_key_size: 1, key_size: 1, challenge: 1, root: 1, vhost: 0,
      user_agent: 1, "default-root": 1, "tos-sha256": 1, "reuse-key": 0, "reuse-csr": 0,
      "cert-min-time": 1, "valid-min": 1, "account-key": 1, "account-key-size": 1,
      "key-size": 1, "user-agent": 1, "tos": 0, "agree-tos": 0, "staging": 0, "test": 0 },
    out: ["f", "file"], require: ["f", "file"] }),
  uacme: secSubs(["new", "newaccount", "issue", "revoke", "renew", "deactivate"],
    { c: 1, confdir: 1, "acme-url": 1, challenge: 1, hook: 1, bits: 1, type: 1, key: 1,
      cert: 1, days: 1, "no-file": 0, "always": 0, force: 0, "staging": 0, "test": 0 },
    ["c", "confdir"]),
  htdigest: secTool({ takes: { c: 0, create: 0, n: 0, "no-file": 0, D: 0, delete: 0, m: 0,
      s: 0, "md5": 0, "sha": 0, "bcrypt": 0, "cost": 1, "algorithm": 1 },
    operandOut: "first", requireOperand: true, silent: ["n", "no-file"] }),
  chpasswd: secTool({ takes: { c: 1, "crypt-method": 1, e: 0, encrypted: 0, m: 0, md5: 0,
      R: 1, root: 1, s: 1, "sha-rounds": 1, "password": 1, "user": 1, "file": 1 },
    out: ["root", "R"], outDefault: "." }),
  saslpasswd2: secTool({ takes: { c: 0, create: 0, d: 0, delete: 0, n: 0, p: 0, f: 1, u: 1,
      a: 1, t: 0, "test": 0, "appname": 1, "domain": 1, "file": 1, "password": 1, "user": 1 },
    out: ["f", "file"], outDefault: "." }),
  dbmmanage: secDbmmanage,
  smbpasswd: secHere({ a: 0, add: 0, x: 0, delete: 0, d: 0, disable: 0, e: 0, enable: 0,
    n: 0, "null-password": 0, r: 1, remote: 1, R: 1, "remote-order": 1, s: 0, stdin: 0,
    w: 1, "machine-pass": 1, L: 0, local: 0, c: 1, configfile: 1, D: 1, debuglevel: 1,
    root: 1, "user": 1, "password": 1, "domain": 1, "workgroup": 1, "server": 1 }),
  pdbedit: secTool({ takes: { L: 0, list: 0, v: 0, verbose: 0, a: 0, add: 0, x: 0, delete: 0,
      u: 1, user: 1, M: 1, machine: 1, t: 0, stdin: 0, w: 0, smbpasswd: 0, e: 1, export: 1,
      i: 1, import: 1, b: 1, backend: 1, c: 1, "account-control": 1, f: 1, fullname: 1,
      h: 1, homedir: 1, D: 1, drive: 1, S: 1, script: 1, P: 1, policy: 1, "set-nt-hash": 0,
      "set-lm-hash": 0, "bad-password-count": 1, "account-desc": 1, domain: 1, group: 1,
      "kickoff-time": 1, "logon-time": 1, "logoff-time": 1, "password-last-set-time": 1,
      "pwd-can-change-time": 1, "pwd-must-change-time": 1, workstations: 1, "user-sid": 1,
      "group-sid": 1, rid: 1, profile: 1, "must-change-password": 0,
      "force-initialized-passwords": 0, "configfile": 1, "debuglevel": 1, "root": 1 },
    outDefault: ".", silent: ["L", "list", "w", "smbpasswd"] }),
  kadmin: secKadmin,
  "kadmin.local": secKadmin,
  kinit: secTool({ takes: { c: 1, cache: 1, k: 0, keytab: 0, t: 1, "keytab-file": 1, l: 1,
      lifetime: 1, r: 1, renewable: 1, s: 1, "start-time": 1, f: 0, forwardable: 0, F: 0,
      "no-forwardable": 0, p: 0, proxiable: 0, P: 0, "no-proxiable": 0, a: 0, addresses: 0,
      A: 0, "no-addresses": 0, R: 0, renew: 0, v: 0, validate: 0, canonicalize: 0, C: 0,
      anonymous: 0, n: 0, "no-flags": 0, "password-file": 1, stdin: 0, X: 1, enterprise: 0,
      I: 1, "input-cache": 1, S: 1, service: 1, "principal": 1, "password": 1, "realm": 1,
      "server": 1, "config": 1, "db-name": 1, "keytab-name": 1, "cache-name": 1 },
    out: ["c", "cache"], outDefault: "." }),
  kdestroy: secHere({ c: 1, cache: 1, A: 0, all: 0, q: 0, quiet: 0 }, { out: ["c", "cache"] }),
  kpasswd: secHere({ p: 1, principal: 1, r: 1, realm: 1, s: 1, server: 1, "no-prompt": 0,
    "password": 1, "new-password": 1, "config": 1, "db-name": 1 }),
  certutil: secCertutil,
  pk12util: secPk12,
  modutil: secTool({ takes: { dbdir: 1, d: 1, create: 0, add: 1, delete: 1, enable: 1,
      disable: 1, list: 0, jar: 1, secmod: 1, mechanisms: 1, ciphers: 1, default: 1, force: 0,
      nocertdb: 0, dbprefix: 1, installdir: 1, rawlist: 0, chkfips: 0, fips: 0, password: 1,
      pwfile: 1, slot: 1, token: 1, "module": 1, "library": 1, "name": 1, "value": 1,
      "mechanism": 1, "cipher": 1, "default-mechanism": 1, "default-cipher": 1 },
    out: ["dbdir", "d"], require: ["create", "add", "delete", "enable", "disable", "fips"],
    outDefault: ".", silent: ["list", "rawlist", "chkfips"] }),
  "p11-kit": secP11kit,
  "update-ca-certificates": secHere({ fresh: 0, verbose: 0, v: 0, etccertsdir: 1, hooksdir: 1,
    localcertsdir: 1, certsconf: 1, certsdir: 1, default: 0, root: 1, "config": 1, "file": 1 },
    { out: ["root", "etccertsdir"] }),
  "update-ca-trust": secSubs(["extract", "enable", "disable"], { o: 1, output: 1 }, ["o", "output"]),
  usign: secUsign,
  keychain: secHere({ eval: 0, clear: 0, "clear-mine": 0, stop: 0, "stop-mine": 0, agents: 1,
    inherit: 1, timeout: 1, lockwait: 1, quick: 0, noask: 0, quiet: 0, q: 0, host: 1, dir: 1,
    absolute: 0, confhost: 0, attempts: 1, "ssh-allow-fwd": 0, "gpg-allow-fwd": 0,
    systemd: 0, "ignore-missing": 0, missing: 1, "eval-once": 0, "agent": 1, "key": 1 },
    { out: ["dir"] }),
  envchain: secEnvchain,
  "aws-okta": secSubs(["add", "remove", "rm", "write-to-credentials"],
    { backend: 1, profile: 1, region: 1, duration: 1, "assume-role-ttl": 1, "session-ttl": 1,
      mfa: 1, debug: 0, stdout: 0, format: 1, "env-file": 1, "source-profile": 1,
      "role-arn": 1, "external-id": 1, "mfa-token": 1, "sso": 0, "okta-org-url": 1 }),
  saml2aws: secSubs(["configure", "login"],
    { profile: 1, idp: 1, "idp-provider": 1, username: 1, password: 1, url: 1, mfa: 1,
      "mfa-token": 1, role: 1, "aws-profile": 1, "aws-urn": 1, "session-duration": 1,
      "credentials-file": 1, "config-file": 1, "skip-prompt": 0, "download-browser-driver": 0,
      "browser-type": 1, "browser-autofill": 0, "browser-executable": 1, "duo-mfa-option": 1,
      keychain: 0, "cache-saml": 0, "cache-file": 1, "app-id": 1, "region": 1, "account": 1 },
    ["credentials-file", "config-file", "cache-file"]),
  "gimme-aws-creds": secHere({ profile: 1, "aws-cred-profile": 1, "aws-region": 1,
    "aws-default-duration": 1, "aws-role-arn": 1, "okta-org-url": 1, "okta-auth-server": 1,
    "client-id": 1, "gimme-creds-server": 1, "write-aws-creds": 0, resolve: 0, insecure: 0,
    "remember-device": 0, "mfa-code": 1, username: 1, password: 1, roles: 1,
    "output-format": 1, action: 1, "open-browser": 0, "force-classic": 0,
    "preferred-mfa-type": 1, "duo-universal-factor": 1, "verify-ssl-certs": 0,
    "aws-cred-file": 1, "aws-config-file": 1, "okta-username": 1, "okta-password": 1 },
    { out: ["aws-cred-file"] }),
  tomb: secTomb,
  fscrypt: secFscrypt,
  jose: secTool({ takes: { o: 1, output: 1, i: 1, input: 1, k: 1, key: 1, "key-file": 1, t: 1,
      template: 1, a: 1, alg: 1, e: 1, enc: 1, r: 1, recipient: 1, "recipient-key": 1,
      "signing-key": 1, "verification-key": 1, detached: 0, compact: 0, flattened: 0,
      general: 0, crit: 1, header: 1, protected: 1, unprotected: 1, payload: 1, signature: 1,
      ciphertext: 1, iv: 1, tag: 1, aad: 1, "encrypted-key": 1, thumbprint: 1, x5c: 1, x5t: 1,
      kid: 1, use: 1, "key-ops": 1, oct: 1, size: 1, curve: 1, exponent: 1, modulus: 1,
      prime: 1, factor: 1, seed: 1, raw: 0, base64: 0, decode: 0, encode: 0, "jwk": 1,
      "jwe": 1, "jws": 1, "jwt": 1, "b64": 1, "fmt": 1, "alg-list": 0, "list": 0 },
    out: ["o", "output"], require: ["o", "output"] }),
  "spire-agent": secTool({ takes: { config: 1, "data-dir": 1, "socket-path": 1, "join-token": 1,
      "server-address": 1, "server-port": 1, "trust-domain": 1, "log-level": 1, "log-file": 1,
      "insecure-bootstrap": 0, "node-attestor": 1, "key-manager": 1, "workload-attestor": 1,
      "rebootstrap-mode": 1, "rebootstrap-delay": 1, "use-sync-authorized-entries": 0,
      "sync-interval": 1, "availability-target": 1, "x509-svid-ttl": 1, "jwt-svid-ttl": 1,
      "admin-socket-path": 1, experimental: 1, "trust-bundle-path": 1, "trust-bundle-url": 1,
      "trust-bundle-format": 1, "server-spiffe-id": 1, "node-attestor-data": 1, "plugin": 1 },
    out: ["data-dir", "log-file"],
    sub: { run: { outDefault: "." }, healthcheck: {}, api: {} } }),
  "spire-server": secTool({ takes: { config: 1, "data-dir": 1, "socket-path": 1,
      "bind-address": 1, "bind-port": 1, "trust-domain": 1, "log-level": 1, "log-file": 1,
      "ca-ttl": 1, "default-x509-svid-ttl": 1, "default-jwt-svid-ttl": 1, "federates-with": 1,
      ratelimit: 1, "audit-log-enabled": 0, telemetry: 1, experimental: 1, "join-token": 1,
      "spiffe-id": 1, "parent-id": 1, selector: 1, dns: 1, ttl: 1, admin: 0, downstream: 0,
      "store-svid": 0, hint: 1, "jwt-ttl": 1, "x509-ttl": 1, format: 1, output: 1, show: 0,
      force: 0, expires: 1, node: 0, reattestable: 0, allow: 0, bootstrap: 0, cert: 1,
      key: 1, bundle: 1, path: 1, file: 1, dir: 1, name: 1, type: 1, value: 1, "entry-id": 1 },
    out: ["data-dir", "log-file"],
    sub: { run: { outDefault: "." }, validate: {}, healthcheck: {}, bundle: {}, entry: {},
      agent: {}, token: {} } }),
  "step-ca": secHere({ config: 1, "password-file": 1, "issuer-password-file": 1, "pid-file": 1,
    resolver: 1, "remote-management": 0, insecure: 0, "admin-subject": 1,
    "admin-provisioner": 1, "admin-password-file": 1, acme: 0, ssh: 0, federated: 0, crl: 0,
    "log-format": 1, "log-level": 1, "database": 1, "address": 1, "dns-names": 1 },
    { out: ["pid-file"] }),
  consul: secConsulLike,
  nomad: secConsulLike,
};

const SEC_MODULES: Record<string, string> = {
  keyring: "keyring",
};

function secName(verb: string): string {
  const base = secBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function secretsWrites(words: string[]): string[] {
  const command = secCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m") {
    const module = command[2] ?? "";
    if (Object.hasOwn(SEC_MODULES, module)) {
      return SEC_TOOLS[SEC_MODULES[module]!]!(command.slice(3));
    }
    return [];
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = secName(command[at]!);
      const tool = Object.hasOwn(SEC_TOOLS, name) ? SEC_TOOLS[name]! : undefined;
      if (tool) return secTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = secName(command[0] ?? "");
  const tool = Object.hasOwn(SEC_TOOLS, name) ? SEC_TOOLS[name]! : undefined;
  return secTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...secretsWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
