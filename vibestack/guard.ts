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

interface WebScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function webScan(args: string[], takes: Record<string, number> = {}): WebScan {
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

function webCommand(words: string[]): string[] {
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

const webNamed = ({ options }: WebScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function webLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const webTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(webLocal).filter((target): target is string => target !== undefined))];

const webAsking = (scan: WebScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const webAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const webBase = (file: string) => file.split("/").at(-1) ?? file;

const webPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const webDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface WebSpec {
  takes?: Record<string, number>;
  sub?: Record<string, WebSpec>;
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

const webFlag = (scan: WebScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const webValue = (scan: WebScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const WEB_COMMON: Record<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
  profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 };

const webTool = (spec: WebSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && webAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = webScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, { ...WEB_COMMON, ...(spec.takes ?? {}) });
  if (asking && webAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => webFlag(scan, name))) return [];
  if (webValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => webFlag(scan, name) || webNamed(scan, name).some(Boolean))
    || webValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = webNamed(scan, ...(active.out ?? [])).filter(Boolean);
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
    .filter(([name]) => webFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  const resolved = webTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return webTargets([active.outDefault]);
  return resolved;
};


const webHere = (takes: Record<string, number> = {}, extra: WebSpec = {}) =>
  webTool({ takes, outDefault: ".", ...extra });

const webSubs = (writing: string[], takes: Record<string, number> = {}, out: string[] = []) =>
  (args: string[]): string[] => {
    if (webAskingFirst(args)) return [];
    const scan = webScan(args, { ...WEB_COMMON, ...takes });
    if (webAsking(scan)) return [];
    if (!writing.includes(scan.operands[0] ?? "")) return [];
    const named = webNamed(scan, ...out).filter(Boolean);
    return named.length ? webTargets(named) : webTargets(["."]);
  };

const webNginx = webHere({ c: 1, p: 1, g: 1, s: 1, e: 1, q: 0 },
  { silent: ["t", "T", "v"], out: ["e"] });

const webApache = webHere({ d: 1, f: 1, C: 1, c: 1, D: 1, k: 1, E: 1 },
  { silent: ["t", "S", "M", "l", "L", "v"], silentValues: { k: ["configtest"] }, out: ["E"] });

const webApachectl = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, k: 1, d: 1, f: 1, C: 1, c: 1, D: 1 });
  if (webAsking(scan)) return [];
  const verb = scan.operands[0] ?? webNamed(scan, "k")[0] ?? "";
  return /^(?:start|stop|restart|graceful|graceful-stop)$/.test(verb) ? webTargets(["."]) : [];
};

const webCaddy = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, c: 1, config: 1, adapter: 1, envfile: 1,
    pidfile: 1, o: 1, output: 1, i: 1, input: 1, w: 0, overwrite: 0, d: 0, diff: 0,
    pretty: 0, address: 1, from: 1, to: 1, resume: 0, watch: 0, force: 0 });
  if (webAsking(scan)) return [];
  const [sub, verb, file] = scan.operands;
  if (sub === "fmt") {
    if (!webFlag(scan, "w") && !webFlag(scan, "overwrite")) return [];
    return webTargets([verb ?? "Caddyfile"]);
  }
  if (sub === "storage") {
    if (verb === "export") return webTargets(webNamed(scan, "o", "output").filter(Boolean));
    if (verb === "import") return webTargets(["."]);
    return [];
  }
  if (sub === "file-server") return webTargets(["."]);
  if (sub === "reverse-proxy") return webTargets(["."]);
  if (/^(?:run|start|stop|reload|trust|untrust)$/.test(sub ?? "")) {
    const named = webNamed(scan, "pidfile").filter(Boolean);
    return named.length ? webTargets(named) : webTargets(["."]);
  }
  void file;
  return [];
};

const webTraefik = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, configfile: 1, "log.filePath": 1,
    "accesslog.filePath": 1, "providers.file.filename": 1 });
  if (webAsking(scan)) return [];
  if (/^(?:healthcheck|version)$/.test(scan.operands[0] ?? "")) return [];
  const named = webNamed(scan, "log.filePath", "accesslog.filePath").filter(Boolean);
  return named.length ? webTargets(named) : webTargets(["."]);
};

const webFilebrowser = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, d: 1, database: 1, l: 1, log: 1, a: 1,
    address: 1, p: 1, port: 1, r: 1, root: 1, c: 1, config: 1, baseurl: 1, username: 1,
    password: 1, perm: 1, scope: 1, locale: 1, "auth.method": 1 });
  if (webAsking(scan)) return [];
  const [sub, verb] = scan.operands;
  if (sub === "config") return /^(?:init|set|import)$/.test(verb ?? "") ? webTargets(["."]) : [];
  if (sub === "users") return /^(?:add|update|rm|import)$/.test(verb ?? "") ? webTargets(["."]) : [];
  if (sub === "cmds") return /^(?:add|rm)$/.test(verb ?? "") ? webTargets(["."]) : [];
  if (sub !== undefined) return [];
  const named = webNamed(scan, "d", "database", "l", "log").filter(Boolean);
  return named.length ? webTargets(named) : webTargets(["."]);
};

const webDufs = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, p: 1, port: 1, b: 1, bind: 1, a: 1, auth: 1,
    c: 1, config: 1, "path-prefix": 1, "allow-upload": 0, "allow-delete": 0,
    "allow-archive": 0, "allow-search": 0, "render-index": 0, "render-try-index": 0,
    "render-spa": 0, "enable-cors": 0, "log-file": 1 });
  if (webAsking(scan)) return [];
  const named = webNamed(scan, "log-file").filter(Boolean);
  if (named.length) return webTargets(named);
  return webFlag(scan, "allow-upload") || webFlag(scan, "allow-delete") ? webTargets(["."]) : [];
};

const webV2ray = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, c: 1, config: 1, format: 1, d: 1, dir: 1,
    domain: 1, name: 1, org: 1, expire: 1, "ca-cert": 1, "ca-key": 1 });
  if (webAsking(scan)) return [];
  const [sub, verb] = scan.operands;
  if (sub === "run") return webTargets(["."]);
  if (sub === "tls" && verb === "cert") return webTargets(["."]);
  if (sub === undefined) return webTargets(["."]);
  return [];
};

const webXray = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, c: 1, config: 1, format: 1, d: 1, dir: 1,
    domain: 1, name: 1, org: 1, expire: 1, "ca-cert": 1, "ca-key": 1, test: 0 });
  if (webAsking(scan)) return [];
  const [sub, verb] = scan.operands;
  if (webFlag(scan, "test")) return [];
  if (sub === "run" || sub === undefined) return webTargets(["."]);
  if (sub === "tls" && verb === "cert") return webTargets(["."]);
  return [];
};

const webSingBox = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, c: 1, config: 1, C: 1, "config-directory": 1,
    D: 1, directory: 1, w: 0, write: 0 });
  if (webAsking(scan)) return [];
  const [sub, file] = scan.operands;
  if (sub === "run") {
    const named = webNamed(scan, "D", "directory").filter(Boolean);
    return named.length ? webTargets(named) : webTargets(["."]);
  }
  if (sub === "merge") return webTargets([file]);
  if (sub === "format") return webFlag(scan, "w") || webFlag(scan, "write") ? webTargets([file]) : [];
  return [];
};

const webFrp = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, c: 1, config: 1, "config-dir": 1 });
  if (webAsking(scan)) return [];
  if (/^(?:verify|status)$/.test(scan.operands[0] ?? "")) return [];
  return webTargets(["."]);
};

const webCloudflared = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, config: 1, logfile: 1, pidfile: 1, url: 1,
    token: 1, "credentials-file": 1, origincert: 1, hostname: 1, name: 1, "log-level": 1,
    "edge-ip-version": 1, protocol: 1, retries: 1, "grace-period": 1, tag: 1, id: 1,
    "cert-file": 1, "key-file": 1, listener: 1, "ssh-hostname": 1, "rdp-hostname": 1,
    "smb-hostname": 1, "tcp-hostname": 1, "unix-socket": 1, "warp-routing": 0 });
  if (webAsking(scan)) return [];
  const named = webNamed(scan, "logfile", "pidfile").filter(Boolean);
  const here = () => named.length ? webTargets(named) : webTargets(["."]);
  const [sub, verb] = scan.operands;
  if (sub === "tunnel") {
    if (verb === undefined) return here();
    if (/^(?:login|create|run|delete|cleanup)$/.test(verb)) return here();
    return [];
  }
  if (sub === "service") return /^(?:install|uninstall|start|stop)$/.test(verb ?? "") ? here() : [];
  if (sub === "access") return /^(?:login|tcp|ssh|rdp|smb)$/.test(verb ?? "") ? here() : [];
  if (sub === "proxy-dns" || sub === "update" || sub === "login") return here();
  if (sub === undefined) return here();
  return [];
};

const webNgrok = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, config: 1, log: 1, authtoken: 1, url: 1,
    domain: 1, region: 1, "traffic-policy-file": 1, "oauth-provider": 1, name: 1,
    "basic-auth": 1, "cidr-allow": 1, "cidr-deny": 1, "request-header-add": 1,
    "response-header-add": 1, "host-header": 1, "inspect": 0, "pooling-enabled": 0 });
  if (webAsking(scan)) return [];
  const named = webNamed(scan, "log").filter(Boolean);
  const here = () => named.length ? webTargets(named) : webTargets(["."]);
  const [sub, verb] = scan.operands;
  if (sub === "config") return /^(?:add-authtoken|edit)$/.test(verb ?? "") ? here() : [];
  if (sub === "service") return /^(?:install|uninstall|start|stop|restart)$/.test(verb ?? "") ? here() : [];
  if (/^(?:http|tcp|tls|start)$/.test(sub ?? "")) return here();
  return [];
};

const webPdnsutil = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, "config-dir": 1, "config-name": 1,
    force: 0, verbose: 0, v: 0 });
  if (webAsking(scan)) return [];
  const [sub, file] = scan.operands;
  if (sub === "create-bind-db") return webTargets([file]);
  const writing = ["create-zone", "delete-zone", "edit-zone", "load-zone", "increase-serial",
    "rectify-zone", "secure-zone", "add-zone-key", "remove-zone-key", "activate-zone-key",
    "deactivate-zone-key", "import-zone-key", "create-tsig-key", "delete-tsig-key",
    "set-meta", "set-kind", "change-secondary-zone-primary", "add-record", "delete-rrset",
    "replace-rrset", "set-nsec3", "unset-nsec3", "set-presigned", "unset-presigned"];
  return writing.includes(sub ?? "") ? webTargets(["."]) : [];
};

const webPihole = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, q: 1, query: 1, g: 0, gravity: 0, up: 0,
    r: 0, a: 0, w: 0, b: 0, wild: 0, regex: 0, t: 0, tail: 0, d: 0, debug: 0,
    f: 0, flush: 0, l: 0, logging: 0, c: 0, chronometer: 0, v: 0, version: 0 });
  if (webAsking(scan)) return [];
  if (["g", "gravity", "up", "r", "a", "w", "b", "wild", "regex", "f", "flush"]
    .some((name) => webFlag(scan, name))) return webTargets(["."]);
  const sub = scan.operands[0] ?? "";
  if (/^(?:enable|disable|updatePihole|reconfigure|arpflush|restartdns|allow|deny|whitelist|blacklist|logging|setpassword)$/.test(sub))
    return webTargets(["."]);
  return [];
};

const webBlocky = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, c: 1, config: 1, apiHost: 1, apiPort: 1 });
  if (webAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === undefined) return webTargets(["."]);
  return /^(?:blocking|cache)$/.test(sub) ? webTargets(["."]) : [];
};

const webAwstats = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, config: 1, dir: 1, output: 1, update: 0,
    staticlinks: 0, databasebreak: 1, month: 1, year: 1, hostinfo: 1 });
  if (webAsking(scan)) return [];
  if (!webFlag(scan, "update")) return [];
  const named = webNamed(scan, "dir").filter(Boolean);
  return named.length ? webTargets(named) : webTargets(["."]);
};

const webAnalog = (args: string[]): string[] => {
  if (webAskingFirst(args)) return [];
  const scan = webScan(args, { ...WEB_COMMON, O: 1, g: 1, OUTFILE: 1, LOGFILE: 1 });
  if (webAsking(scan)) return [];
  const plus = args.flatMap((word) => word.startsWith("+O") && word.length > 2 ? [word.slice(2)] : []);
  return webTargets([...webNamed(scan, "O", "OUTFILE").filter(Boolean), ...plus]);
};

const WEB_TOOLS: Record<string, (args: string[]) => string[]> = {
  nginx: webNginx,
  openresty: webNginx,
  angie: webNginx,
  tengine: webNginx,
  unitd: webHere({ "control": 1, "pid": 1, "log": 1, "state": 1, "tmp": 1, "user": 1,
    "group": 1, "modules": 1, "no-daemon": 0 },
    { out: ["pid", "log", "state"] }),
  apache2: webApache,
  httpd: webApache,
  apachectl: webApachectl,
  apache2ctl: webApachectl,
  lighttpd: webHere({ f: 1, m: 1, D: 0, "test-conf": 0 },
    { silent: ["t", "p", "v"] }),
  caddy: webCaddy,
  hiawatha: webHere({ c: 1, d: 0 }, { silent: ["v"] }),
  boa: webHere({ c: 1, d: 0 }, { silent: ["v"] }),
  thttpd: webHere({ d: 1, dd: 1, l: 1, p: 1, i: 1, u: 1, h: 1, c: 1, t: 1, D: 0 },
    { out: ["l", "i"] }),
  darkhttpd: webHere({ port: 1, addr: 1, log: 1, pidfile: 1, daemon: 0, index: 1,
    "no-listing": 0, "no-server-id": 0, "forward-all": 1, "forward-https": 1 },
    { out: ["log", "pidfile"] }),
  filebrowser: webFilebrowser,
  dufs: webDufs,
  "static-web-server": webHere({ "config-file": 1, root: 1, port: 1, host: 1,
    "log-file": 1, "log-level": 1, "page-404": 1, "page-50x": 1, "directory-listing": 0,
    "compression": 0, "cache-control-headers": 0 }, { out: ["log-file"] }),
  haproxy: webHere({ f: 1, p: 1, D: 0, db: 0, W: 0, m: 1, n: 1, N: 1, L: 1, s: 0 },
    { silent: ["c", "v"], out: ["p"] }),
  traefik: webTraefik,
  envoy: webHere({ c: 1, "config-path": 1, "config-yaml": 1, mode: 1, "log-path": 1,
    "base-id": 1, concurrency: 1, "log-level": 1, "component-log-level": 1,
    "drain-strategy": 1, "parent-shutdown-time-s": 1 },
    { silentValues: { mode: ["validate"] }, out: ["log-path"] }),
  kong: webSubs(["start", "stop", "restart", "reload", "prepare", "migrations", "config"],
    { c: 1, p: 1, prefix: 1 }, ["p", "prefix"]),
  apisix: webSubs(["start", "stop", "restart", "reload", "init"], { c: 1, p: 1 }, ["p"]),
  varnishd: webHere({ a: 1, b: 1, f: 1, n: 1, P: 1, T: 1, p: 1, s: 1, j: 1, l: 1, F: 0 },
    { silent: ["C"], out: ["n", "P"] }),
  varnishadm: webSubs(["ban", "vcl.load", "vcl.use", "vcl.discard", "start", "stop",
    "param.set", "backend.set_health"], { T: 1, S: 1, n: 1, t: 1 }),
  varnishlog: webTool({ takes: { w: 1, P: 1, n: 1, q: 1, r: 1, g: 1, i: 1, I: 1, x: 1,
    X: 1, b: 0, c: 0, d: 0, D: 0 }, out: ["w", "P"] }),
  varnishncsa: webTool({ takes: { w: 1, P: 1, n: 1, q: 1, r: 1, g: 1, i: 1, I: 1, x: 1,
    X: 1, b: 0, c: 0, d: 0, D: 0, F: 1, f: 1 }, out: ["w", "P"] }),
  traffic_server: webHere({ "config-dir": 1, "run-root": 1 }),
  squid: webHere({ f: 1, k: 1, N: 0, F: 0, s: 0, d: 1, z: 0 },
    { silent: ["v"], silentValues: { k: ["parse", "check"] } }),
  privoxy: webHere({ pidfile: 1, user: 1, "no-daemon": 0 }, { out: ["pidfile"] }),
  tinyproxy: webHere({ c: 1, d: 0 }, { silent: ["v"] }),
  polipo: webHere({ c: 1, daemonise: 0, "log-file": 1, pidFile: 1 },
    { out: ["log-file", "pidFile"] }),
  "3proxy": webHere({}),
  microsocks: webHere({ i: 1, p: 1, u: 1, P: 1, b: 1, w: 1, "auth-once": 0 }),
  redsocks: webHere({ c: 1, p: 1 }, { out: ["p"] }),
  sockd: webHere({ f: 1, p: 1, N: 1, d: 1 }, { silent: ["v"], out: ["p"] }),
  "ss-local": webHere({ s: 1, p: 1, l: 1, k: 1, m: 1, c: 1, f: 1, t: 1, b: 1, u: 0, v: 0 },
    { out: ["f"] }),
  "ss-server": webHere({ s: 1, p: 1, k: 1, m: 1, c: 1, f: 1, t: 1, d: 1, u: 0, v: 0 },
    { out: ["f"] }),
  "ss-redir": webHere({ s: 1, p: 1, l: 1, k: 1, m: 1, c: 1, f: 1, t: 1, u: 0, v: 0 },
    { out: ["f"] }),
  "ss-tunnel": webHere({ s: 1, p: 1, l: 1, L: 1, k: 1, m: 1, c: 1, f: 1, t: 1, u: 0, v: 0 },
    { out: ["f"] }),
  v2ray: webV2ray,
  xray: webXray,
  "sing-box": webSingBox,
  hysteria: webSubs(["server", "client"], { c: 1, config: 1, "log-level": 1,
    "log-file": 1 }, ["log-file"]),
  trojan: webHere({ c: 1, config: 1, l: 1, log: 1, t: 0 },
    { silent: ["v", "t"], out: ["l", "log"] }),
  stunnel: webHere({ "pid": 1, output: 1 }, { out: ["pid", "output"] }),
  stunnel4: webHere({ "pid": 1, output: 1 }, { out: ["pid", "output"] }),
  gost: webHere({ L: 1, F: 1, C: 1, D: 0, "api": 1 }),
  frpc: webFrp,
  frps: webFrp,
  cloudflared: webCloudflared,
  ngrok: webNgrok,
  zrok: webSubs(["enable", "disable", "share", "access", "config", "invite"],
    { "api-endpoint": 1, "headless": 0, "backend-mode": 1 }),
  wstunnel: webSubs(["client", "server"], { "http-upgrade-path-prefix": 1,
    "restrict-to": 1, "restrict-http-upgrade-path-prefix": 1, "websocket-ping-frequency": 1 }),
  bore: webSubs(["local", "server"], { to: 1, port: 1, secret: 1, "min-port": 1 }),
  keepalived: webHere({ f: 1, p: 1, r: 1, c: 1, D: 0, l: 0, "log-console": 0,
    "log-file": 1, "pid": 1, "vrrp-pid": 1, "checkers-pid": 1 },
    { silent: ["v", "t"], out: ["p", "r", "c", "log-file", "pid", "vrrp-pid", "checkers-pid"] }),
  named: webHere({ c: 1, d: 1, p: 1, t: 1, u: 1, E: 1, g: 0, f: 0, "4": 0, "6": 0 },
    { silent: ["v"] }),
  rndc: webSubs(["reload", "reconfig", "flush", "flushname", "freeze", "thaw", "sync",
    "dumpdb", "stats", "notify", "retransfer", "refresh", "addzone", "delzone", "modzone",
    "signing", "stop", "halt", "managed-keys", "secroots"],
    { s: 1, p: 1, c: 1, k: 1, y: 1, class: 1, view: 1 }),
  "dnssec-keygen": webHere({ K: 1, a: 1, b: 1, f: 1, n: 1, t: 1, T: 1, l: 1, k: 1, L: 1,
    p: 1, q: 0, G: 0, F: 0, "3": 0 }, { out: ["K"] }),
  "dnssec-signzone": webHere({ d: 1, f: 1, o: 1, k: 1, t: 0, S: 0, g: 0, P: 0, x: 0,
    "3": 1, H: 1, N: 1, O: 1, a: 0, e: 1, s: 1 }, { out: ["d", "f"] }),
  "dnssec-importkey": webHere({ K: 1, f: 1, l: 1, u: 1, P: 1, A: 1, I: 1, D: 1, R: 1 },
    { out: ["K"] }),
  "dnssec-revoke": webTool({ takes: { K: 1, l: 1, u: 1 }, operandOut: "first" }),
  "dnssec-settime": webTool({ takes: { P: 1, A: 1, I: 1, D: 1, R: 1, K: 1, l: 1, u: 1,
    s: 0 }, operandOut: "first" }),
  nsd: webHere({ c: 1, a: 1, p: 1, P: 1, l: 1, t: 1, N: 1, i: 1, f: 1, d: 0,
    "4": 0, "6": 0 }, { out: ["P", "l", "f"] }),
  "nsd-control": webSubs(["reload", "notify", "transfer", "force_transfer", "addzone",
    "delzone", "changezone", "writezone", "stop", "log_reopen"], { c: 1, s: 1 }),
  unbound: webHere({ c: 1, d: 0, v: 0, "4": 0, "6": 0 }),
  "unbound-control": webSubs(["reload", "flush", "flush_zone", "flush_type", "forward_add",
    "forward_remove", "stub_add", "stub_remove", "insecure_add", "insecure_remove",
    "local_zone", "local_data", "local_datas", "local_zones_remove", "stop", "log_reopen",
    "verbosity", "ratelimit_list"], { c: 1, s: 1 }),
  "unbound-anchor": webHere({ a: 1, r: 1, v: 0, "4": 0, "6": 0 }, { out: ["a"] }),
  knotd: webHere({ c: 1, d: 0 }),
  knotc: webSubs(["reload", "zone-reload", "zone-flush", "zone-backup", "zone-refresh",
    "zone-retransfer", "zone-sign", "zone-begin", "zone-commit", "zone-abort", "conf-begin",
    "conf-commit", "conf-abort", "stop"], { c: 1, s: 1, t: 1, backupdir: 1 }, ["backupdir"]),
  kresd: webHere({ c: 1, a: 1, "4": 0, "6": 0, "noninteractive": 0, "forks": 1 }),
  pdns_server: webHere({ "config-dir": 1, "config-name": 1, daemon: 0, guardian: 0,
    "socket-dir": 1, "launch": 1 }),
  pdnsutil: webPdnsutil,
  pdns_control: webSubs(["purge", "rediscover", "notify", "notify-host", "retrieve",
    "quit", "ccounts", "reload"], { "config-dir": 1, "config-name": 1, "socket-dir": 1 }),
  pdns_recursor: webHere({ "config-dir": 1, daemon: 0, "socket-dir": 1 }),
  rec_control: webSubs(["reload-zones", "wipe-cache", "add-forward-zone", "add-nta",
    "clear-nta", "quit", "reload-lua-script", "set-carbon-server"],
    { "config-dir": 1, "socket-dir": 1 }),
  coredns: webHere({ conf: 1, "dns.port": 1, plugins: 0, version: 0 },
    { silent: ["plugins"] }),
  dnsmasq: webHere({ C: 1, "conf-file": 1, "pid-file": 1, "log-facility": 1,
    "dhcp-leasefile": 1, port: 1, interface: 1, "listen-address": 1, "addn-hosts": 1,
    hostsdir: 1, "dhcp-hostsfile": 1, "dhcp-optsfile": 1, user: 1, group: 1,
    "no-daemon": 0, "keep-in-foreground": 0, test: 0 },
    { silent: ["test", "v"], out: ["pid-file", "log-facility", "dhcp-leasefile"] }),
  pihole: webPihole,
  adguardhome: webHere({ c: 1, config: 1, w: 1, "work-dir": 1, l: 1, logfile: 1,
    pidfile: 1, s: 1, service: 1, "web-addr": 1, host: 1, h: 1, "check-config": 0,
    "no-check-update": 0, verbose: 0 },
    { silent: ["check-config"], silentValues: { s: ["status"], service: ["status"] },
      out: ["w", "work-dir", "l", "logfile", "pidfile"] }),
  AdGuardHome: webHere({ c: 1, config: 1, w: 1, "work-dir": 1, l: 1, logfile: 1,
    pidfile: 1, s: 1, service: 1, "web-addr": 1, host: 1, h: 1, "check-config": 0,
    "no-check-update": 0, verbose: 0 },
    { silent: ["check-config"], silentValues: { s: ["status"], service: ["status"] },
      out: ["w", "work-dir", "l", "logfile", "pidfile"] }),
  blocky: webBlocky,
  maradns: webHere({ f: 1 }),
  tinydns: webHere({}),
  dnscache: webHere({}),
  "tinydns-data": webHere({}),
  axfrdns: webHere({}),
  rbldnsd: webHere({ f: 1, b: 1, c: 1, r: 1, w: 1, u: 1, t: 1, q: 0 },
    { out: ["w"] }),
  gdnsd: webSubs(["start", "stop", "restart", "reload", "condrestart"], { c: 1 }),
  gdnsdctl: webSubs(["start", "stop", "restart", "reload", "condrestart"], { c: 1 }),
  dnsdist: webHere({ C: 1, config: 1, supervised: 0, "disable-syslog": 0,
    "check-config": 0, "client": 0, "local": 1, "acl": 1 },
    { silent: ["check-config"] }),
  "dnscrypt-proxy": webHere({ config: 1, service: 1, check: 0, resolve: 1,
    "child": 0, "pidfile": 1 }, { silent: ["check", "resolve"], out: ["pidfile"] }),
  stubby: webHere({ C: 1, l: 0, g: 0, i: 0 }, { silent: ["l"] }),
  smartdns: webHere({ c: 1, p: 1, x: 0, R: 0 }, { silent: ["v"], out: ["p"] }),
  mosdns: webSubs(["start", "service"], { c: 1, config: 1, d: 1, dir: 1 }, ["d", "dir"]),
  "chinadns-ng": webHere({ b: 1, l: 1, c: 1, g: 1, o: 1, "4": 0, "6": 0, verbose: 0 }),
  "hickory-dns": webHere({ c: 1, config: 1, z: 1, zonedir: 1, p: 1, port: 1,
    "tls-cert": 1, "tls-key": 1, "https-cert": 1, "https-key": 1 },
    { out: ["z", "zonedir"] }),
  yadifa: webHere({ c: 1, config: 1 }),
  "doh-server": webHere({ c: 1, conf: 1 }),
  "https-dns-proxy": webHere({ a: 1, p: 1, b: 1, r: 1, u: 1, d: 0, g: 1, x: 1 }),
  gunicorn: webHere({ b: 1, bind: 1, w: 1, workers: 1, p: 1, pid: 1, "access-logfile": 1,
    "error-logfile": 1, "log-file": 1, daemon: 0, D: 0, c: 1, config: 1, chdir: 1, u: 1,
    g: 1, "worker-class": 1, threads: 1, timeout: 1, "check-config": 0, "print-config": 0,
    "access-logformat": 1, "log-level": 1, keyfile: 1, certfile: 1, "ca-certs": 1 },
    { silent: ["check-config", "print-config"],
      out: ["p", "pid", "access-logfile", "error-logfile", "log-file"] }),
  uvicorn: webHere({ host: 1, port: 1, workers: 1, "log-config": 1, "ssl-keyfile": 1,
    "ssl-certfile": 1, "root-path": 1, "app-dir": 1, reload: 0, "log-level": 1,
    "access-log": 0, "no-access-log": 0, factory: 0, lifespan: 1, loop: 1, http: 1,
    ws: 1, "timeout-keep-alive": 1, "limit-concurrency": 1 }),
  hypercorn: webHere({ b: 1, bind: 1, w: 1, workers: 1, pid: 1, "access-logfile": 1,
    "error-logfile": 1, certfile: 1, keyfile: 1, c: 1, config: 1, daemon: 0,
    "log-level": 1, "root-path": 1, "worker-class": 1, "keep-alive-timeout": 1 },
    { out: ["pid", "access-logfile", "error-logfile"] }),
  daphne: webHere({ b: 1, bind: 1, p: 1, port: 1, "root-path": 1, "proxy-headers": 0,
    "application-close-timeout": 1, verbosity: 1, v: 1, "access-log": 1 },
    { out: ["access-log"] }),
  granian: webHere({ host: 1, port: 1, workers: 1, interface: 1, "log-level": 1,
    threads: 1, "blocking-threads": 1, "ssl-certificate": 1, "ssl-keyfile": 1,
    "working-dir": 1, reload: 0 }),
  "waitress-serve": webHere({ host: 1, port: 1, listen: 1, threads: 1, "url-scheme": 1,
    "ident": 1, "connection-limit": 1, "cleanup-interval": 1, "channel-timeout": 1,
    "log-socket-errors": 0, "no-log-socket-errors": 0, call: 0 }),
  uwsgi: webHere({ ini: 1, http: 1, socket: 1, pidfile: 1, logto: 1, daemonize: 1,
    chdir: 1, module: 1, "wsgi-file": 1, processes: 1, threads: 1, master: 0,
    "die-on-term": 0, "enable-threads": 0, "vacuum": 0, "log-maxsize": 1, uid: 1, gid: 1,
    "touch-reload": 1, "stats": 1 }, { out: ["pidfile", "logto", "daemonize"] }),
  puma: webHere({ b: 1, bind: 1, p: 1, port: 1, w: 1, workers: 1, pidfile: 1, state: 1,
    "redirect-stdout": 1, "redirect-stderr": 1, C: 1, config: 1, dir: 1, daemon: 0, d: 0,
    e: 1, environment: 1, t: 1, threads: 1, "control-url": 1, "control-token": 1 },
    { out: ["pidfile", "state", "redirect-stdout", "redirect-stderr"] }),
  unicorn: webHere({ c: 1, config: 1, P: 1, pid: 1, l: 1, listen: 1, E: 1, env: 1, D: 0,
    daemonize: 0 }, { out: ["P", "pid"] }),
  passenger: webSubs(["start", "stop", "restart"], { p: 1, port: 1, address: 1,
    environment: 1, daemonize: 0, "log-file": 1, "pid-file": 1, "user": 1, "app-type": 1,
    "startup-file": 1 }, ["log-file", "pid-file"]),
  "passenger-config": webSubs(["install-agent", "install-standalone-runtime",
    "compile-agent", "build-native-support"], {}),
  "php-fpm": webHere({ y: 1, "php-ini": 1, c: 1, p: 1, prefix: 1, D: 0, F: 0, O: 0,
    R: 0, "nodaemonize": 0, "daemonize": 0 }, { silent: ["t", "i", "v"] }),
  catalina: webSubs(["run", "start", "stop", "restart"], { config: 1, force: 0 }),
  asadmin: webSubs(["start-domain", "stop-domain", "restart-domain", "create-domain",
    "delete-domain", "deploy", "undeploy", "enable", "disable", "create-service",
    "delete-service", "start-database", "stop-database", "backup-domain", "restore-domain"],
    { H: 1, host: 1, p: 1, port: 1, u: 1, user: 1, passwordfile: 1, domaindir: 1,
      "backup-dir": 1, "target": 1, "contextroot": 1 }, ["domaindir", "backup-dir"]),
  goaccess: webTool({ takes: { o: 1, output: 1, "log-format": 1, "date-format": 1,
    "time-format": 1, "config-file": 1, p: 1, "db-path": 1, "keep-db-files": 0,
    restore: 0, "html-report-title": 1, "real-time-html": 0, "addr": 1, "port": 1,
    "origin": 1, "ssl-cert": 1, "ssl-key": 1, "ws-url": 1 },
    out: ["o", "output", "db-path"] }),
  webalizer: webHere({ o: 1, c: 1, n: 1, t: 1, D: 0, Q: 0, q: 0, p: 0, "output-dir": 1 },
    { out: ["o", "output-dir"] }),
  awstats: webAwstats,
  analog: webAnalog,
  tor: webHere({ datadirectory: 1, DataDirectory: 1, pidfile: 1, PidFile: 1, log: 1,
    Log: 1, config: 1, f: 1, "verify-config": 0, "hash-password": 0,
    "list-fingerprint": 0, keygen: 0, "runasdaemon": 1, RunAsDaemon: 1, "socksport": 1,
    SocksPort: 1, "controlport": 1, ControlPort: 1, "cookieauthentication": 1 },
    { silent: ["verify-config", "hash-password", "list-fingerprint"],
      out: ["datadirectory", "DataDirectory", "pidfile", "PidFile"] }),
  i2pd: webHere({ datadir: 1, pidfile: 1, logfile: 1, conf: 1, daemon: 0,
    "loglevel": 1, "http.address": 1, "http.port": 1 },
    { out: ["datadir", "pidfile", "logfile"] }),
  lokinet: webHere({ config: 1, g: 0, generate: 0 }),
};

const WEB_MODULES: Record<string, string> = {
  uvicorn: "uvicorn",
  gunicorn: "gunicorn",
};

function webName(verb: string): string {
  const base = webBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function webWrites(words: string[]): string[] {
  const command = webCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m") {
    const module = command[2] ?? "";
    if (Object.hasOwn(WEB_MODULES, module)) {
      return WEB_TOOLS[WEB_MODULES[module]!]!(command.slice(3));
    }
    return [];
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = webName(command[at]!);
      const tool = Object.hasOwn(WEB_TOOLS, name) ? WEB_TOOLS[name]! : undefined;
      if (tool) return webTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = webName(command[0] ?? "");
  const tool = Object.hasOwn(WEB_TOOLS, name) ? WEB_TOOLS[name]! : undefined;
  return webTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...webWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
