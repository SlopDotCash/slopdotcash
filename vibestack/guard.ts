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

interface ObsScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function obsScan(args: string[], takes: Record<string, number> = {}): ObsScan {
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

function obsCommand(words: string[]): string[] {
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

const obsNamed = ({ options }: ObsScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function obsLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const obsTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(obsLocal).filter((target): target is string => target !== undefined))];

const obsAsking = (scan: ObsScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const obsAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const obsBase = (file: string) => file.split("/").at(-1) ?? file;

const obsPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const obsDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface ObsSpec {
  takes?: Record<string, number>;
  sub?: Record<string, ObsSpec>;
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

const obsFlag = (scan: ObsScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const obsValue = (scan: ObsScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const OBS_COMMON: Record<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
  profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 };

const obsTool = (spec: ObsSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && obsAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = obsScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, { ...OBS_COMMON, ...(spec.takes ?? {}) });
  if (asking && obsAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => obsFlag(scan, name))) return [];
  if (obsValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => obsFlag(scan, name) || obsNamed(scan, name).some(Boolean))
    || obsValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = obsNamed(scan, ...(active.out ?? [])).filter(Boolean);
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
    .filter(([name]) => obsFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  const resolved = obsTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return obsTargets([active.outDefault]);
  return resolved;
};


const obsHere = (takes: Record<string, number> = {}, extra: ObsSpec = {}) =>
  obsTool({ takes, outDefault: ".", ...extra });

const obsSubs = (writing: string[], takes: Record<string, number> = {}, out: string[] = []) =>
  (args: string[]): string[] => {
    if (obsAskingFirst(args)) return [];
    const scan = obsScan(args, { ...OBS_COMMON, ...takes });
    if (obsAsking(scan)) return [];
    if (!writing.includes(scan.operands[0] ?? "")) return [];
    const named = obsNamed(scan, ...out).filter(Boolean);
    return named.length ? obsTargets(named) : obsTargets(["."]);
  };

const obsPromtool = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, "output-dir": 1, o: 1, url: 1, start: 1, end: 1,
    label: 1, "http.config.file": 1, lint: 1, extended: 0, "syntax-only": 0, agent: 0,
    eval: 1, "eval-interval": 1, "max-block-duration": 1, "human-readable": 0, r: 0, q: 0,
    "min-time": 1, "max-time": 1, match: 1, format: 1, "max-samples": 1 });
  if (obsAsking(scan)) return [];
  const [sub, verb, kind, input, output] = scan.operands;
  if (sub === "tsdb" && verb === "create-blocks-from") {
    if (kind === "openmetrics") return obsTargets([output ?? "data"]);
    if (kind === "rules") {
      const named = obsNamed(scan, "output-dir").filter(Boolean);
      return named.length ? obsTargets(named) : obsTargets(["data"]);
    }
    return [];
  }
  if (sub === "tsdb" && verb === "bench") return obsTargets(["."]);
  void input;
  return [];
};

const obsGrafana = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, homepath: 1, config: 1, pluginsDir: 1,
    pluginUrl: 1, configOverrides: 1, pidfile: 1, user: 1 });
  if (obsAsking(scan)) return [];
  const ops = scan.operands[0] === "cli" ? scan.operands.slice(1) : scan.operands;
  const [sub, verb] = ops;
  if (sub === "server" || sub === undefined) {
    const named = obsNamed(scan, "pidfile").filter(Boolean);
    return named.length ? obsTargets(named) : obsTargets(["."]);
  }
  if (sub === "plugins") {
    if (!/^(?:install|uninstall|update|update-all)$/.test(verb ?? "")) return [];
    const named = obsNamed(scan, "pluginsDir").filter(Boolean);
    return named.length ? obsTargets(named) : obsTargets(["."]);
  }
  if (sub === "admin") {
    return /^(?:reset-admin-password|data-migration|reset-encryption-key)$/.test(verb ?? "")
      ? obsTargets(["."]) : [];
  }
  return [];
};

const obsRrdtool = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, b: 1, start: 1, s: 1, step: 1, e: 1, end: 1,
    t: 1, template: 1, daemon: 1, d: 1, width: 1, w: 1, height: 1, h: 1, title: 1,
    "vertical-label": 1, v: 1, "upper-limit": 1, u: 1, "lower-limit": 1, l: 1,
    "imgformat": 1, a: 1, f: 0, "force-overwrite": 0, r: 0, "range-check": 0,
    "no-header": 0, n: 0, "skip-past-updates": 0, "source": 1, "destination": 1 });
  if (obsAsking(scan)) return [];
  const [sub, first, second] = scan.operands;
  if (/^(?:create|update|updatev|graph|graphv|tune|resize|flushcached)$/.test(sub ?? "")) {
    return first === undefined ? [] : obsTargets([first]);
  }
  if (sub === "restore") return second === undefined ? [] : obsTargets([second]);
  if (sub === "dump") return second === undefined ? [] : obsTargets([second]);
  if (sub === "xport") return [];
  return [];
};

const obsVnstat = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, i: 1, iface: 1, dbdir: 1, config: 1,
    begin: 1, end: 1, limit: 1, format: 1, add: 0, remove: 0, update: 0, forceupdate: 0,
    reset: 0, setalias: 1, json: 1, xml: 0, oneline: 0, short: 0, days: 0, months: 0,
    years: 0, hours: 0, top: 0, live: 1, traffic: 1, alert: 1, estimate: 0, showconfig: 0,
    iflist: 0, daemon: 0, pidfile: 1, user: 1, group: 1 });
  if (obsAsking(scan)) return [];
  const named = obsNamed(scan, "dbdir", "pidfile").filter(Boolean);
  const writing = ["add", "remove", "update", "forceupdate", "reset", "daemon"].some((name) => obsFlag(scan, name))
    || obsNamed(scan, "setalias").length > 0;
  if (!writing) return [];
  return named.length ? obsTargets(named) : obsTargets(["."]);
};

const obsLogrotate = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, s: 1, state: 1, log: 1, m: 1, mail: 1,
    f: 0, force: 0, d: 0, debug: 0, v: 0, verbose: 0, "skip-state-lock": 0,
    "wait-for-state-lock": 0 });
  if (obsAsking(scan)) return [];
  if (obsFlag(scan, "d") || obsFlag(scan, "debug")) return [];
  if (scan.operands.length === 0) return [];
  const named = obsNamed(scan, "s", "state", "log").filter(Boolean);
  return named.length ? obsTargets(named) : obsTargets(["."]);
};

const obsJournalctl = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, file: 1, directory: 1, D: 1, u: 1, unit: 1,
    n: 1, lines: 1, o: 1, output: 1, p: 1, priority: 1, S: 1, since: 1, U: 1, until: 1,
    g: 1, grep: 1, b: 1, boot: 1, "vacuum-size": 1, "vacuum-time": 1, "vacuum-files": 1,
    rotate: 0, sync: 0, flush: 0, "relinquish-var": 0, "smart-relinquish-var": 0,
    "setup-keys": 0, "verify": 0, "header": 0, "disk-usage": 0, f: 0, follow: 0,
    "no-pager": 0, pager: 0, catalog: 0, x: 0, e: 0, "pager-end": 0, r: 0, reverse: 0,
    k: 0, dmesg: 0, "list-boots": 0, "list-catalog": 0, "field": 1, F: 1,
    "output-fields": 1, cursor: 1, "after-cursor": 1, "show-cursor": 0, root: 1,
    image: 1, namespace: 1, M: 1, machine: 1, t: 1, identifier: 1, "exclude-identifier": 1 });
  if (obsAsking(scan)) return [];
  const writing = ["rotate", "sync", "flush", "relinquish-var", "smart-relinquish-var", "setup-keys"]
    .some((name) => obsFlag(scan, name))
    || ["vacuum-size", "vacuum-time", "vacuum-files"].some((name) => obsNamed(scan, name).length > 0);
  if (!writing) return [];
  const named = obsNamed(scan, "directory", "D", "root").filter(Boolean);
  return named.length ? obsTargets(named) : obsTargets(["."]);
};

const obsSar = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, o: 1, f: 1, s: 1, e: 1, i: 1, P: 1, I: 1,
    n: 1, q: 1, "human": 0, A: 0, b: 0, B: 0, c: 0, d: 0, F: 0, H: 0, j: 1, m: 1,
    p: 0, r: 0, R: 0, S: 0, t: 0, u: 0, v: 0, w: 0, W: 0, y: 0, "iface": 1, "int": 1,
    "dev": 1, "fs": 1, "fsopt": 1 });
  if (obsAsking(scan)) return [];
  return obsTargets(obsNamed(scan, "o").filter(Boolean));
};

const obsSadf = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, O: 1, s: 1, e: 1, i: 1, P: 1, I: 1, n: 1,
    t: 0, d: 0, j: 0, p: 0, x: 0, r: 0, "human": 0, A: 0, b: 0, B: 0, c: 0, F: 0,
    H: 0, m: 1, q: 1, R: 0, S: 0, u: 0, v: 0, w: 0, W: 0, y: 0 });
  if (obsAsking(scan)) return [];
  const opts = obsNamed(scan, "O").join(",");
  const out = /(?:^|,)fname=([^,]+)/.exec(opts)?.[1];
  return out === undefined ? [] : obsTargets([out]);
};

const obsThanos = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, "data-dir": 1, "objstore.config-file": 1,
    "objstore.config": 1, "http-address": 1, "grpc-address": 1, "log.level": 1,
    "log.format": 1, "config-file": 1, "prometheus.url": 1, "tsdb.path": 1,
    "storage.tsdb.path": 1, "label": 1, "min-time": 1, "max-time": 1, "output": 1,
    o: 1, "id": 1, "selector": 1, "resolution": 1, "retention.resolution-raw": 1,
    "retention.resolution-5m": 1, "retention.resolution-1h": 1, "consistency-delay": 1,
    "wait": 0, "dry-run": 0, "delete-delay": 1, "hash-func": 1, "max-block-duration": 1 });
  if (obsAsking(scan)) return [];
  const sub = scan.operands[0] ?? "";
  if (/^(?:sidecar|store|query|query-frontend|rule|compact|receive|tools|downsample)$/.test(sub)) {
    if (sub === "tools" && !/^(?:bucket|rules-check|website)$/.test(scan.operands[1] ?? "")) return [];
    if (sub === "tools" && scan.operands[1] === "rules-check") return [];
    const named = obsNamed(scan, "data-dir", "tsdb.path", "storage.tsdb.path", "output", "o").filter(Boolean);
    return named.length ? obsTargets(named) : obsTargets(["."]);
  }
  return [];
};

const obsExporter = obsHere({ "web.listen-address": 1, "web.config.file": 1,
  "web.telemetry-path": 1, "log.level": 1, "log.format": 1, config: 1, "config.file": 1,
  "path.procfs": 1, "path.sysfs": 1, "path.rootfs": 1, "collector.textfile.directory": 1,
  "runtime.gomaxprocs": 1, "snmp.target": 1, "config.path": 1, "mysqld.address": 1,
  "redis.addr": 1, "redis.password": 1, "statsd.listen-udp": 1, "statsd.mapping-config": 1,
  "ping.hostname": 1, "target": 1, "timeout": 1, "log.file": 1, "pidfile": 1 },
  { out: ["log.file", "pidfile"] });

const obsDaemon = obsHere({ config: 1, c: 1, "config.file": 1, "config-file": 1,
  "log.level": 1, "log.format": 1, "web.listen-address": 1, "http-address": 1,
  "listen-address": 1, pidfile: 1, "pid-file": 1, logfile: 1, "log.file": 1,
  "log-file": 1, "data-dir": 1, "storage.path": 1, user: 1, group: 1 },
  { out: ["pidfile", "pid-file", "logfile", "log.file", "log-file", "data-dir", "storage.path"] });


const obsAlloy = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, "storage.path": 1,
    "server.http.listen-addr": 1, "disable-reporting": 0, w: 0, write: 0, test: 0,
    "stability.level": 1, "cluster.enabled": 0, "cluster.node-name": 1 });
  if (obsAsking(scan)) return [];
  const [sub, file] = scan.operands;
  if (sub === "run") {
    const named = obsNamed(scan, "storage.path").filter(Boolean);
    return named.length ? obsTargets(named) : obsTargets(["."]);
  }
  if (sub === "fmt") {
    if (!obsFlag(scan, "w") && !obsFlag(scan, "write")) return [];
    return obsTargets([file ?? "."]);
  }
  return [];
};

const obsIcinga2 = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, c: 1, config: 1, C: 0, validate: 0,
    e: 1, "log-level": 1, D: 1, define: 1, "ticket": 1, "cn": 1, "master": 1,
    "endpoint": 1, "zone": 1, "parent_host": 1, "parent_zone": 1, "accept-config": 0,
    "accept-commands": 0, "disable-confd": 0, "type": 1, "name": 1 });
  if (obsAsking(scan)) return [];
  if (obsFlag(scan, "C") || obsFlag(scan, "validate")) return [];
  const [sub, verb] = scan.operands;
  if (sub === "daemon") return obsTargets(["."]);
  if (sub === "feature") return /^(?:enable|disable)$/.test(verb ?? "") ? obsTargets(["."]) : [];
  if (sub === "node") return /^(?:setup|wizard)$/.test(verb ?? "") ? obsTargets(["."]) : [];
  if (sub === "api") return verb === "setup" ? obsTargets(["."]) : [];
  if (sub === "pki") return /^(?:new-ca|new-cert|sign-csr|request|save-cert|ticket)$/.test(verb ?? "") ? obsTargets(["."]) : [];
  return [];
};

const obsCmk = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, v: 0, verbose: 0, debug: 0, "dry-run": 0,
    "force": 0, "interactive": 0, "keepalive": 0, "timeout": 1, "interval": 1 });
  if (obsAsking(scan)) return [];
  if (obsFlag(scan, "dry-run")) return [];
  const writing = ["R", "O", "reload", "restart", "U", "update", "II", "inventory",
    "bake-agents", "backup", "restore", "create", "remove", "activate-changes",
    "automation", "check", "check-discovery"];
  const hit = args.some((word) => /^-I+$/.test(word))
    || writing.some((name) => obsFlag(scan, name))
    || scan.operands.some((word) => writing.includes(word.replace(/^--/, "")));
  return hit ? obsTargets(["."]) : [];
};

const obsVector = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, config: 1, c: 1, "config-dir": 1,
    "data-dir": 1, "log-format": 1, q: 0, quiet: 0, v: 0, verbose: 0,
    "require-healthy": 0, "watch-config": 0, "graceful-shutdown-limit-secs": 1,
    "threads": 1, "format": 1, "no-environment": 0, "deny-env": 0, "allow-env": 1,
    "skip-healthchecks": 0, "isolate-healthcheck": 0, "dangerously-allow-env-var-interpolation": 0 });
  if (obsAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub !== undefined && /^(?:validate|generate|top|test|list|completion|vrl)$/.test(sub)) return [];
  const named = obsNamed(scan, "data-dir").filter(Boolean);
  return named.length ? obsTargets(named) : obsTargets(["."]);
};

const obsMuninRun = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, config: 1, "paranoia": 0, debug: 0, "pidebug": 0 });
  if (obsAsking(scan)) return [];
  const [plugin, verb] = scan.operands;
  if (plugin === undefined) return [];
  if (/^(?:config|autoconf|suggest|snmpconf)$/.test(verb ?? "")) return [];
  return obsTargets(["."]);
};


const obsBeatTool = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, c: 1, path: 1, "path.home": 1,
    "path.config": 1, "path.data": 1, "path.logs": 1, E: 1, D: 1, "strict.perms": 1,
    e: 0, d: 1, output: 1, "setup.dashboards": 0, "setup.template": 0,
    "setup.ilm": 0, "setup.pipelines": 0, "setup.monitoring": 0, "keystore.password": 1 });
  if (obsAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub !== undefined && /^(?:test|export|version|completion)$/.test(sub)) return [];
  const named = obsNamed(scan, "path.data", "path.logs").filter(Boolean);
  return named.length ? obsTargets(named) : obsTargets(["."]);
};

const obsMonit = (args: string[]): string[] => {
  if (obsAskingFirst(args)) return [];
  const scan = obsScan(args, { ...OBS_COMMON, c: 1, p: 1, s: 1, l: 1, I: 0, i: 0,
    t: 0, v: 0, B: 0, g: 1 });
  if (obsAsking(scan)) return [];
  if (obsFlag(scan, "t")) return [];
  const sub = scan.operands[0];
  if (sub !== undefined && /^(?:status|summary|report|validate|procmatch|id)$/.test(sub)) return [];
  const named = obsNamed(scan, "p", "s", "l").filter(Boolean);
  return named.length ? obsTargets(named) : obsTargets(["."]);
};

const OBS_TOOLS: Record<string, (args: string[]) => string[]> = {
  prometheus: obsHere({ "config.file": 1, "storage.tsdb.path": 1, "storage.tsdb.retention.time": 1,
    "storage.tsdb.retention.size": 1, "web.listen-address": 1, "web.config.file": 1,
    "web.external-url": 1, "web.route-prefix": 1, "log.level": 1, "log.format": 1,
    "storage.agent.path": 1, "enable-feature": 1, "agent": 0, "web.enable-admin-api": 0,
    "web.enable-lifecycle": 0, "query.lookback-delta": 1, "scrape.discovery-reload-interval": 1 },
    { out: ["storage.tsdb.path", "storage.agent.path"] }),
  promtool: obsPromtool,
  alertmanager: obsHere({ "config.file": 1, "storage.path": 1, "web.listen-address": 1,
    "web.config.file": 1, "web.external-url": 1, "cluster.listen-address": 1,
    "cluster.peer": 1, "log.level": 1, "log.format": 1, "data.retention": 1,
    "cluster.advertise-address": 1, "cluster.gossip-interval": 1 },
    { out: ["storage.path"] }),
  grafana: obsGrafana,
  "grafana-server": obsHere({ homepath: 1, config: 1, pidfile: 1, "configOverrides": 1 },
    { out: ["pidfile"] }),
  "grafana-cli": obsGrafana,
  loki: obsHere({ "config.file": 1, "config.expand-env": 0, target: 1, "log.level": 1,
    "log.format": 1, "server.http-listen-address": 1, "server.grpc-listen-address": 1,
    "common.storage.filesystem.chunk-directory": 1, "common.storage.filesystem.rules-directory": 1,
    "compactor.working-directory": 1, "ingester.wal-dir": 1, "print-config-stderr": 0,
    "verify-config": 0, "list-targets": 0 },
    { silent: ["verify-config", "list-targets"],
      out: ["common.storage.filesystem.chunk-directory", "common.storage.filesystem.rules-directory",
        "compactor.working-directory", "ingester.wal-dir"] }),
  promtail: obsHere({ "config.file": 1, "positions.file": 1, "log.level": 1, "log.format": 1,
    "server.http-listen-address": 1, "client.url": 1, "dry-run": 0, "inspect": 0,
    "stdin": 0, "file": 1, "print-config-stderr": 0 },
    { silent: ["dry-run", "inspect"], out: ["positions.file"] }),
  tempo: obsHere({ "config.file": 1, target: 1, "log.level": 1, "log.format": 1,
    "storage.trace.local.path": 1, "storage.trace.wal.path": 1, "server.http-listen-address": 1,
    "ingester.lifecycler.ring.kvstore.store": 1, "print-config-stderr": 0, "verify-config": 0 },
    { silent: ["verify-config"], out: ["storage.trace.local.path", "storage.trace.wal.path"] }),
  mimir: obsHere({ "config.file": 1, target: 1, "log.level": 1, "log.format": 1,
    "server.http-listen-address": 1, "blocks-storage.filesystem.dir": 1,
    "ingester.ring.kvstore.store": 1, "compactor.data-dir": 1, "ruler.rule-path": 1,
    "alertmanager.storage.path": 1, "print-config-stderr": 0, "verify-config": 0,
    "list-targets": 0 },
    { silent: ["verify-config", "list-targets"],
      out: ["blocks-storage.filesystem.dir", "compactor.data-dir", "ruler.rule-path",
        "alertmanager.storage.path"] }),
  cortex: obsHere({ "config.file": 1, target: 1, "log.level": 1, "log.format": 1,
    "server.http-listen-address": 1, "blocks-storage.filesystem.dir": 1,
    "compactor.data-dir": 1, "ruler.rule-path": 1, "alertmanager.storage.path": 1,
    "print-config-stderr": 0, "verify-config": 0, "list-targets": 0 },
    { silent: ["verify-config", "list-targets"],
      out: ["blocks-storage.filesystem.dir", "compactor.data-dir", "ruler.rule-path",
        "alertmanager.storage.path"] }),
  thanos: obsThanos,
  alloy: obsAlloy,
  otelcol: obsHere({ config: 1, "config.file": 1, "feature-gates": 1, "set": 1 }),
  "otelcol-contrib": obsHere({ config: 1, "config.file": 1, "feature-gates": 1, "set": 1 }),
  "jaeger-agent": obsDaemon,
  "jaeger-collector": obsDaemon,
  "jaeger-all-in-one": obsDaemon,
  "zipkin-server": obsDaemon,
  victoriametrics: obsHere({ storageDataPath: 1, httpListenAddr: 1, retentionPeriod: 1,
    search: 1, "dedup.minScrapeInterval": 1, "loggerLevel": 1, "loggerFormat": 1,
    "promscrape.config": 1, "promscrape.config.strictParse": 0, "influxListenAddr": 1 },
    { out: ["storageDataPath"] }),
  vmagent: obsHere({ promscrape: 1, "promscrape.config": 1, remoteWrite: 1,
    "remoteWrite.url": 1, "remoteWrite.tmpDataPath": 1, httpListenAddr: 1,
    "promscrape.config.strictParse": 0, "remoteWrite.maxDiskUsagePerURL": 1 },
    { out: ["remoteWrite.tmpDataPath"] }),
  vmalert: obsHere({ rule: 1, datasource: 1, "datasource.url": 1, notifier: 1,
    "notifier.url": 1, httpListenAddr: 1, "evaluationInterval": 1, "external.label": 1 }),
  vmbackup: obsHere({ storageDataPath: 1, snapshotCreateURL: 1, dst: 1, concurrency: 1,
    origin: 1, "customHeaders": 1 }, { out: ["dst"] }),
  vmrestore: obsHere({ storageDataPath: 1, src: 1, concurrency: 1, origin: 1 },
    { out: ["storageDataPath"] }),
  vmctl: obsSubs(["prometheus", "influx", "opentsdb", "remote-read", "vm-native"],
    { "prom-addr": 1, "vm-addr": 1, "influx-addr": 1, "cc": 1 }),
  telegraf: obsHere({ config: 1, "config-directory": 1, pidfile: 1, input: 1, output: 1,
    aggregator: 1, processor: 1, secretstore: 1, test: 0, "test-wait": 1, once: 0,
    "usage": 1, "sample-config": 0, "section-filter": 1, "input-filter": 1,
    "output-filter": 1, "aggregator-filter": 1, "processor-filter": 1, "deprecation-list": 0 },
    { silent: ["test", "sample-config", "deprecation-list", "usage"], out: ["pidfile"] }),
  chronograf: obsHere({ b: 1, bolt: 1, c: 1, canned: 1, "auth-duration": 1, p: 1, port: 1,
    host: 1, "influxdb-url": 1, "kapacitor-url": 1, l: 1, log: 1, "log-level": 1,
    "reporting-disabled": 0, "basepath": 1, "tls-certificate": 1, "tls-private-key": 1 },
    { out: ["b", "bolt", "l", "log"] }),
  kapacitord: obsHere({ config: 1, hostname: 1, "skip-config-overrides": 0 }),
  zabbix_server: obsHere({ c: 1, config: 1, R: 1, runtime: 1, f: 0, foreground: 0 },
    { silentValues: { R: ["ha_status", "log_level_increase", "log_level_decrease"] } }),
  zabbix_agentd: obsHere({ c: 1, config: 1, R: 1, runtime: 1, f: 0, foreground: 0, p: 0,
    print: 0, t: 1, test: 1 },
    { silent: ["p", "print", "t", "test"], silentValues: { R: ["userparameter_reload"] } }),
  zabbix_agent2: obsHere({ c: 1, config: 1, R: 1, runtime: 1, f: 0, foreground: 0, p: 0,
    print: 0, t: 1, test: 1 },
    { silent: ["p", "print", "t", "test"], silentValues: { R: ["userparameter_reload"] } }),
  nagios: obsHere({ s: 0, v: 0, x: 0, p: 0, d: 0, "verify-config": 0, "verify-scheduling": 0,
    "precache-objects": 0, "use-precached-objects": 0 },
    { silent: ["s", "v", "x", "p"] }),
  icinga2: obsIcinga2,
  cmk: obsCmk,
  netdata: obsHere({ c: 1, config: 1, D: 0, "dont-fork": 0, W: 1, P: 1, pidfile: 1,
    s: 1, "host-prefix": 1, "test": 0, "buildinfo": 0, "show-config": 0, "where": 0 },
    { silent: ["test", "buildinfo", "show-config", "where"], silentValues: { W: ["buildinfo", "version", "show-config"] }, out: ["P", "pidfile"] }),
  glances: obsTool({ takes: { C: 1, config: 1, o: 1, output: 1, "export": 1, "export-csv-file": 1,
    "export-json-file": 1, "export-xml-file": 1, w: 0, webserver: 0, s: 0, server: 0,
    c: 1, client: 1, p: 1, port: 1, B: 1, bind: 1, t: 1, time: 1, "stdout": 1,
    "stdout-csv": 1, "stdout-json": 1, "stdout-xml": 1, q: 0, quiet: 0, "fetch": 0 },
    out: ["export-csv-file", "export-json-file", "export-xml-file"],
    flagFiles: { w: ".", webserver: ".", s: ".", server: "." } }),
  htop: obsTool({ takes: { d: 1, delay: 1, u: 1, user: 1, p: 1, pid: 1, s: 1, "sort-key": 1,
    "readonly": 0, "no-mouse": 0, "no-color": 0, "tree": 0, "highlight-changes": 0 },
    flagFiles: { "readonly": [] } }),
  btop: obsHere({ "preset": 1, "tty": 0, "utf-force": 0, "low-color": 0 }),
  atop: obsTool({ takes: { w: 1, r: 1, b: 1, e: 1, P: 1, L: 1, a: 0, c: 0, d: 0, g: 0, j: 0, l: 0,
    m: 0, n: 0, s: 0, u: 0, y: 0, "1": 0 }, out: ["w"] }),
  iotop: obsTool({ takes: { o: 0, only: 0, b: 0, batch: 0, n: 1, "iter": 1, d: 1, delay: 1,
    p: 1, pid: 1, u: 1, user: 1, P: 0, processes: 0, a: 0, accumulated: 0, k: 0,
    kilobytes: 0, t: 0, time: 0, q: 0, quiet: 0 } }),
  "iotop-c": obsTool({ takes: { o: 0, b: 0, n: 1, d: 1, p: 1, u: 1, P: 0, a: 0, k: 0,
    t: 0, q: 0 } }),
  iftop: obsTool({ takes: { i: 1, interface: 1, f: 1, filter: 1, n: 0, N: 0, p: 0, P: 0,
    b: 0, B: 0, m: 1, c: 1, config: 1, t: 0, s: 1, L: 1, l: 0 } }),
  nethogs: obsTool({ takes: { d: 1, delay: 1, v: 1, view: 1, c: 1, count: 1, t: 0,
    tracemode: 0, p: 0, promisc: 0, b: 0, "bug-ubuntu1404": 0, s: 0, "sort": 1, a: 0 } }),
  nvtop: obsTool({ takes: { d: 1, delay: 1, C: 0, "no-color": 0, P: 0, "no-plot": 0,
    r: 0, "reverse-abs": 0, s: 1, "gpu-select": 1 } }),
  powertop: obsHere({ html: 1, csv: 1, md: 1, time: 1, iteration: 1, workload: 1,
    calibrate: 0, "auto-tune": 0, "auto-tune-dump": 0, quiet: 0, debug: 0,
    "extech": 1, "sample": 1, "once": 0 },
    { out: ["html", "csv", "md"], flagFiles: { calibrate: ".", "auto-tune": "." } }),
  nmon: obsTool({ takes: { f: 0, F: 1, s: 1, c: 1, t: 0, T: 0, d: 0, D: 0, m: 1, M: 0, N: 0,
    r: 1, R: 0, U: 0, V: 0, x: 0, z: 0, "1": 0, "2": 0 },
    out: ["F"], flagFiles: { f: "." } }),
  vnstat: obsVnstat,
  vnstatd: obsHere({ config: 1, d: 0, daemon: 0, n: 0, "noadd": 0, "alwaysadd": 0,
    pidfile: 1, user: 1, group: 1, dbdir: 1 }, { out: ["pidfile", "dbdir"] }),
  sar: obsSar,
  sadf: obsSadf,
  iostat: obsTool({ takes: { c: 0, d: 0, h: 0, j: 1, k: 0, m: 0, N: 0, o: 1, p: 1, s: 0,
    t: 0, x: 0, y: 0, z: 0, "human": 0, "pretty": 0, "compact": 0 } }),
  vmstat: obsTool({ takes: { a: 0, active: 0, f: 0, forks: 0, m: 0, slabs: 0, n: 0,
    "one-header": 0, s: 0, stats: 0, d: 0, disk: 0, D: 0, "disk-sum": 0, p: 1,
    partition: 1, S: 1, unit: 1, t: 0, timestamp: 0, w: 0, wide: 0, y: 0 } }),
  mpstat: obsTool({ takes: { A: 0, I: 1, "int": 1, o: 1, P: 1, u: 0, "human": 0 } }),
  pidstat: obsTool({ takes: { C: 1, d: 0, e: 1, G: 1, h: 0, H: 0, I: 0, l: 0, p: 1,
    r: 0, R: 0, s: 0, S: 0, t: 0, T: 1, U: 1, u: 0, v: 0, w: 0, "human": 0 } }),
  dstat: obsTool({ takes: { output: 1, "noheaders": 0, "noupdate": 0, "integer": 0, "bits": 0,
    "bw": 0, "full": 0, "list": 0, a: 0, c: 0, d: 0, g: 0, i: 0, l: 0, m: 0, n: 0,
    p: 0, r: 0, s: 0, t: 0, y: 0, "tcp": 0, "udp": 0, "unix": 0, "raw": 0 },
    silent: ["list"], out: ["output"] }),
  collectd: obsHere({ C: 1, P: 1, pidfile: 1, f: 0, B: 0, t: 0, T: 0, "test-mode": 0 },
    { silent: ["t", "T", "test-mode"], out: ["P", "pidfile"] }),
  collectdctl: obsSubs(["flush", "putval", "putnotif"], { s: 1, socket: 1 }),
  monit: obsMonit,
  munin: obsHere({}),
  "munin-node": obsHere({ config: 1, pidfile: 1, logfile: 1, "background": 0,
    "foreground": 0, "paranoia": 0 }, { out: ["pidfile", "logfile"] }),
  "munin-cron": obsHere({ config: 1, "fork": 0, "debug": 0, "host": 1, "service": 1,
    "timeout": 1, "stdout": 0 }),
  "munin-run": obsMuninRun,
  "munin-update": obsHere({ config: 1, "debug": 0, "fork": 0, "host": 1, "service": 1,
    "timeout": 1, "stdout": 0 }),
  "munin-graph": obsHere({ config: 1, "debug": 0, "fork": 0, "host": 1, "service": 1,
    "timeout": 1, "stdout": 0 }),
  "munin-html": obsHere({ config: 1, "debug": 0, "fork": 0, "host": 1, "service": 1,
    "timeout": 1, "stdout": 0 }),
  "munin-limits": obsHere({ config: 1, "debug": 0, "fork": 0, "host": 1, "service": 1,
    "timeout": 1, "stdout": 0, "force": 0, "contact": 1, "always-send": 1 }),
  node_exporter: obsExporter,
  cadvisor: obsHere({ port: 1, listen_ip: 1, log_dir: 1, "storage_driver": 1,
    "storage_driver_host": 1, "storage_driver_db": 1, "docker_only": 0,
    "housekeeping_interval": 1, "max_housekeeping_interval": 1, "event_storage_event_limit": 1 },
    { out: ["log_dir"] }),
  blackbox_exporter: obsExporter,
  snmp_exporter: obsExporter,
  mysqld_exporter: obsExporter,
  postgres_exporter: obsExporter,
  redis_exporter: obsExporter,
  statsd_exporter: obsExporter,
  windows_exporter: obsExporter,
  "process-exporter": obsExporter,
  json_exporter: obsExporter,
  ping_exporter: obsExporter,
  pushgateway: obsHere({ "web.listen-address": 1, "web.config.file": 1,
    "persistence.file": 1, "persistence.interval": 1, "log.level": 1, "log.format": 1 },
    { out: ["persistence.file"] }),
  "carbon-cache": obsHere({ config: 1, debug: 0, pidfile: 1, "instance": 1, "umask": 1 },
    { out: ["pidfile"] }),
  "carbon-relay": obsHere({ config: 1, debug: 0, pidfile: 1, "instance": 1 },
    { out: ["pidfile"] }),
  "carbon-aggregator": obsHere({ config: 1, debug: 0, pidfile: 1, "instance": 1 },
    { out: ["pidfile"] }),
  "whisper-create": obsTool({ takes: { xFilesFactor: 1, aggregationMethod: 1,
    "x-files-factor": 1, "aggregation-method": 1, sparse: 0, "noSparse": 0,
    "fallocate": 0 }, operandOut: "first", requireOperand: true }),
  "whisper-update": obsTool({ takes: { "json": 0 }, operandOut: "first", requireOperand: true }),
  "whisper-fetch": obsTool({ takes: { "from": 1, until: 1, json: 0, pretty: 0 } }),
  "whisper-info": obsTool({ takes: { json: 0 } }),
  "whisper-resize": obsTool({ takes: { xFilesFactor: 1, aggregationMethod: 1,
    "x-files-factor": 1, "aggregation-method": 1, "new-path": 1, "nobackup": 0 },
    operandOut: "first", requireOperand: true, out: ["new-path"] }),
  "whisper-dump": obsTool({ takes: { pretty: 0 } }),
  "whisper-set-aggregation-method": obsTool({ takes: { xFilesFactor: 1,
    "x-files-factor": 1 }, operandOut: "first", requireOperand: true }),
  rrdtool: obsRrdtool,
  rrdcached: obsHere({ l: 1, listen: 1, p: 1, pidfile: 1, j: 1, journal: 1, b: 1,
    basedir: 1, B: 0, F: 0, w: 1, write: 1, z: 1, delay: 1, f: 1, flush: 1,
    R: 0, "restrict": 0, s: 1, "sock-group": 1, m: 1, "sock-mode": 1, g: 0,
    foreground: 0, o: 0, "no-overwrite": 0, P: 1, "pid-file": 1, G: 1, group: 1,
    t: 1, threads: 1, a: 1, "write-threads": 1, W: 1, "write-queue-high": 1,
    Q: 1, "queue-threshold": 1, q: 1, "queue-length": 1, "ignore-corpse": 0,
    "logfile": 1 },
    { out: ["p", "pidfile", "j", "journal", "b", "basedir", "P", "pid-file", "logfile"] }),
  gmond: obsHere({ c: 1, conf: 1, p: 1, pidfile: 1, f: 0, foreground: 0, m: 0, "mute": 0,
    d: 1, debug: 1 }, { out: ["p", "pidfile"] }),
  gmetad: obsHere({ c: 1, conf: 1, p: 1, pidfile: 1, d: 1, debug: 1, "rrd-rootdir": 1 },
    { out: ["p", "pidfile", "rrd-rootdir"] }),
  "sensu-agent": obsHere({ c: 1, config: 1, "config-dir": 1, "cache-dir": 1,
    "state-dir": 1, "log-level": 1, "log-file": 1, "backend-url": 1, "namespace": 1,
    "name": 1, "subscriptions": 1, "deregister": 0, "deregistration-handler": 1 },
    { out: ["cache-dir", "state-dir", "log-file"] }),
  "sensu-backend": obsHere({ c: 1, config: 1, "config-dir": 1, "state-dir": 1,
    "cache-dir": 1, "log-level": 1, "log-file": 1, "api-url": 1, "dashboard-host": 1,
    "dashboard-port": 1, "etcd-data-dir": 1, "etcd-wal-dir": 1 },
    { out: ["state-dir", "cache-dir", "log-file", "etcd-data-dir", "etcd-wal-dir"] }),
  "datadog-agent": obsSubs(["run", "start", "stop", "restart",
    "import", "install", "remove", "dogstatsd-start", "dogstatsd-stop", "trace-agent",
    "process-agent", "system-probe", "security-agent", "flare"],
    { c: 1, cfgpath: 1, pidfile: 1, "check-rate": 1, "log-level": 1 }, ["pidfile"]),
  "dd-agent": obsHere({ c: 1, config: 1, pidfile: 1 }, { out: ["pidfile"] }),
  "newrelic-infra": obsHere({ config: 1, "config-file": 1, pidfile: 1, "log-file": 1,
    "data-dir": 1, "app-data-dir": 1, "agent-dir": 1, "verbose": 0, "dry_run": 0,
    "dry-run": 0 }, { silent: ["dry_run", "dry-run"], out: ["pidfile", "log-file", "data-dir"] }),
  vector: obsVector,
  fluentd: obsHere({ c: 1, config: 1, o: 1, "log-file": 1, "dry-run": 0, "setup": 1,
    "gemfile": 1, p: 1, plugin: 1, "use-v1-config": 0, "without-source": 0,
    "suppress-repeated-stacktrace": 0, "no-supervisor": 0, "daemon": 1, "pidfile": 1,
    "log-rotate-age": 1, "log-rotate-size": 1, q: 0, quiet: 0, v: 0, verbose: 0,
    "workers": 1, "under-supervisor": 0, "config-file-type": 1 },
    { silent: ["dry-run"], out: ["o", "log-file", "daemon", "pidfile", "setup"] }),
  "fluent-bit": obsHere({ c: 1, config: 1, R: 1, parser: 1, p: 1, plugin: 1, D: 0,
    daemon: 0, l: 1, log: 1, "log_file": 1, "dry-run": 0, "storage_path": 1,
    "http_listen": 1, "http_port": 1, i: 1, input: 1, F: 1, filter: 1, o: 1, output: 1,
    t: 1, tag: 1, m: 1, match: 1, q: 0, quiet: 0, v: 0, verbose: 0 },
    { silent: ["dry-run"], out: ["l", "log", "log_file", "storage_path"] }),
  filebeat: obsBeatTool,
  metricbeat: obsBeatTool,
  heartbeat: obsBeatTool,
  auditbeat: obsBeatTool,
  packetbeat: obsBeatTool,
  journalbeat: obsBeatTool,
  logstash: obsHere({ f: 1, "path.config": 1, e: 1, "config.string": 1, "path.data": 1,
    "path.logs": 1, "path.settings": 1, "config.test_and_exit": 0, t: 0,
    "config.reload.automatic": 0, "log.level": 1, "pipeline.workers": 1,
    "pipeline.batch.size": 1, "queue.type": 1, "queue.max_bytes": 1, "node.name": 1,
    "http.host": 1, "http.port": 1, "monitoring.enabled": 0, "xpack.monitoring.enabled": 0 },
    { silent: ["config.test_and_exit", "t"], out: ["path.data", "path.logs"] }),
  rsyslogd: obsHere({ f: 1, i: 1, pidfile: 1, N: 1, "configtest": 0, n: 0, C: 0, d: 0,
    q: 0, "no-unload-modules": 0, v: 0, "version": 0 },
    { silent: ["configtest"], silentValues: { N: ["1"] }, out: ["i", "pidfile"] }),
  "syslog-ng": obsHere({ f: 1, cfgfile: 1, p: 1, pidfile: 1, R: 1, persistfile: 1,
    c: 1, control: 1, F: 0, foreground: 0, e: 0, stderr: 0, v: 0, verbose: 0,
    d: 0, debug: 0, t: 0, trace: 0, s: 0, "syntax-only": 0, "preprocess-into": 1,
    "module-path": 1, "no-caps": 0, "seed": 1 },
    { silent: ["s", "syntax-only"], out: ["p", "pidfile", "R", "persistfile", "preprocess-into"] }),
  syslogd: obsHere({ f: 1, i: 1, p: 1, m: 1, n: 0, r: 0, S: 0, "no-forward": 0,
    "pidfile": 1, "logfile": 1 }, { out: ["i", "pidfile", "logfile"] }),
  journalctl: obsJournalctl,
  logrotate: obsLogrotate,
  smokeping: obsHere({ config: 1, "config-file": 1, logfile: 1, "pid-dir": 1,
    "static": 0, "gen-examples": 0, "check": 0, "debug-daemon": 0, "filter": 1,
    "master-url": 1, "cache-dir": 1, "shared-secret": 1, "no-daemon": 0,
    "reload": 0, "restart": 0 },
    { silent: ["check"], out: ["logfile", "pid-dir", "cache-dir"] }),
  lnav: obsHere({ n: 0, "headless": 0, c: 1, command: 1, e: 1, exec: 1, f: 1, file: 1,
    I: 1, "include": 1, q: 0, quiet: 0, r: 0, recursive: 0, t: 0, tail: 0, w: 1,
    write: 1, "write-to": 1, "check-config": 0, "dump-config": 0 },
    { silent: ["check-config", "dump-config"], out: ["w", "write", "write-to"] }),
  logwatch: obsTool({ takes: { detail: 1, service: 1, range: 1, "output": 1, format: 1,
    filename: 1, "mailto": 1, "logdir": 1, "configdir": 1, "hostformat": 1,
    "archives": 0, "numeric": 0, "debug": 1, "html_wrap": 1, "encode": 1 },
    out: ["filename"] }),
  multitail: obsTool({ takes: { i: 1, I: 1, l: 1, L: 1, j: 0, n: 1, s: 1, sw: 1,
    "config": 1, C: 1, "no-repeat": 0, "merge-all": 0, "retry-all": 0 } }),
  gatus: obsHere({ config: 1, "config-file": 1 }),
  uptimed: obsHere({ p: 1, pidfile: 1, b: 1, bootid: 1, "record-file": 1, f: 0,
    foreground: 0 }, { out: ["p", "pidfile", "record-file"] }),
  saidar: obsTool({ takes: { d: 1, delay: 1, c: 0, color: 0, p: 0, plain: 0 } }),
};

function obsName(verb: string): string {
  const base = obsBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function obsWrites(words: string[]): string[] {
  const command = obsCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m") {
    return [];
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = obsName(command[at]!);
      const tool = Object.hasOwn(OBS_TOOLS, name) ? OBS_TOOLS[name]! : undefined;
      if (tool) return obsTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = obsName(command[0] ?? "");
  const tool = Object.hasOwn(OBS_TOOLS, name) ? OBS_TOOLS[name]! : undefined;
  return obsTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...obsWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
