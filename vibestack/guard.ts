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

interface RssScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function rssScan(args: string[], takes: Record<string, number> = {}): RssScan {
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

function rssCommand(words: string[]): string[] {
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

const rssNamed = ({ options }: RssScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function rssLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const rssTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(rssLocal).filter((target): target is string => target !== undefined))];

const rssAsking = (scan: RssScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const rssAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const rssBase = (file: string) => file.split("/").at(-1) ?? file;

const rssPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const rssDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface RssSpec {
  takes?: Record<string, number>;
  sub?: Record<string, RssSpec>;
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

const rssFlag = (scan: RssScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const rssValue = (scan: RssScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const RSS_COMMON: Record<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
  profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 };

const rssTool = (spec: RssSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && rssAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = rssScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, { ...RSS_COMMON, ...(spec.takes ?? {}) });
  if (asking && rssAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => rssFlag(scan, name))) return [];
  if (rssValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => rssFlag(scan, name) || rssNamed(scan, name).some(Boolean))
    || rssValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = rssNamed(scan, ...(active.out ?? [])).filter(Boolean);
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
    .filter(([name]) => rssFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  const resolved = rssTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return rssTargets([active.outDefault]);
  return resolved;
};


const rssHere = (takes: Record<string, number> = {}, extra: RssSpec = {}) =>
  rssTool({ takes, outDefault: ".", ...extra });

const rssDataFile = (takes: Record<string, number> = {}, extra: RssSpec = {}) =>
  rssTool({ takes, outDefault: ".", operandOut: "first", ...extra });

const rssOutOnly = (takes: Record<string, number> = {}, out: string[] = ["o", "output", "output-file"]) =>
  rssTool({ takes: { ...Object.fromEntries(out.map((name) => [name, 1])), ...takes }, out });

const rssSilent = (takes: Record<string, number> = {}) => rssTool({ takes });

const rssSubs = (writing: string[], takes: Record<string, number> = {}, out: string[] = []) =>
  (args: string[]): string[] => {
    if (rssAskingFirst(args)) return [];
    const scan = rssScan(args, { ...RSS_COMMON, ...takes });
    if (rssAsking(scan)) return [];
    if (!writing.includes(scan.operands[0] ?? "")) return [];
    const named = rssNamed(scan, ...out).filter(Boolean);
    return named.length ? rssTargets(named) : rssTargets(["."]);
  };

const rssNewsboat = (args: string[]): string[] => {
  if (rssAskingFirst(args)) return [];
  const scan = rssScan(args, { ...RSS_COMMON, r: 0, "refresh-on-start": 0, e: 0,
    "export-to-opml": 0, "export-to-opml2": 0, X: 0, vacuum: 0, cleanup: 0, o: 0,
    i: 1, "import-from-opml": 1, u: 1, "url-file": 1, c: 1, "cache-file": 1,
    C: 1, "config-file": 1, x: -1, execute: -1, E: 1, "export-to-file": 1,
    I: 1, "import-from-file": 1 });
  if (rssAsking(scan)) return [];
  const exported = rssNamed(scan, "E", "export-to-file").filter(Boolean);
  if (exported.length) return rssTargets(exported);
  const cache = rssNamed(scan, "c", "cache-file").filter(Boolean);
  const urls = rssNamed(scan, "u", "url-file").filter(Boolean);
  if (rssNamed(scan, "i", "import-from-opml").some(Boolean)) {
    return urls.length ? rssTargets(urls) : rssTargets(["."]);
  }
  if (rssNamed(scan, "I", "import-from-file").some(Boolean)) {
    return cache.length ? rssTargets(cache) : rssTargets(["."]);
  }
  const executed = [...rssNamed(scan, "x", "execute"), ...scan.operands];
  if (executed.length && executed.every((word) => word === "print-unread")) return [];
  if (rssFlag(scan, "e") || rssFlag(scan, "export-to-opml") || rssFlag(scan, "export-to-opml2")) return [];
  return cache.length ? rssTargets(cache) : rssTargets(["."]);
};

const rssMiniflux = (args: string[]): string[] => {
  if (rssAskingFirst(args)) return [];
  const scan = rssScan(args, { ...RSS_COMMON, c: 1, "config-file": 1, "config-dump": 0,
    "create-admin": 0, debug: 0, "export-user-feeds": 1, "flush-sessions": 0,
    healthcheck: 1, i: 0, info: 0, migrate: 0, "refresh-feeds": 0,
    "reset-feed-errors": 0, "reset-password": 0, "run-cleanup-tasks": 0, v: 0 });
  if (rssAsking(scan)) return [];
  if (["config-dump", "healthcheck", "i", "info", "export-user-feeds"]
    .some((name) => rssFlag(scan, name) || rssNamed(scan, name).some(Boolean))) return [];
  return rssTargets(["."]);
};

const rssCastget = (args: string[]): string[] => {
  if (rssAskingFirst(args)) return [];
  const scan = rssScan(args, { ...RSS_COMMON, c: 0, catchup: 0, l: 0, list: 0,
    n: 0, "new-only": 0, f: 1, filter: 1, r: 0, resume: 0, q: 0, quiet: 0,
    v: 0, verbose: 0, d: 0, debug: 0, C: 1, rcfile: 1 });
  if (rssAsking(scan)) return [];
  if (rssFlag(scan, "l") || rssFlag(scan, "list")) return [];
  return rssTargets(["."]);
};

const rssPodget = (args: string[]): string[] => {
  if (rssAskingFirst(args)) return [];
  const scan = rssScan(args, { ...RSS_COMMON, c: 1, config: 1, "create-config": 1,
    C: 0, cleanup: 0, cleanup_days: 1, d: 1, dir_config: 1, dir_session: 1,
    f: 0, force: 0, import_opml: 1, l: 1, library: 1, n: 0, "no-playlist": 0,
    p: 0, "playlist-asx": 0, r: 1, recent: 1, serverlist: 1, s: 0, silent: 0,
    verbosity: 1, V: 0 });
  if (rssAsking(scan)) return [];
  const created = rssNamed(scan, "create-config").filter(Boolean);
  if (created.length) return rssTargets(created);
  const library = rssNamed(scan, "l", "library").filter(Boolean);
  return library.length ? rssTargets(library) : rssTargets(["."]);
};

const rssLiferea = (args: string[]): string[] => {
  if (rssAskingFirst(args)) return [];
  const scan = rssScan(args, { ...RSS_COMMON, a: 1, add: 1, i: 1, import: 1,
    e: 1, export: 1, w: 0, "mainwindow-state": 1, debug: 0 });
  if (rssAsking(scan)) return [];
  const exported = rssNamed(scan, "e", "export").filter(Boolean);
  return exported.length ? rssTargets(exported) : [];
};

const rssNewsraft = (args: string[]): string[] => {
  if (rssAskingFirst(args)) return [];
  const scan = rssScan(args, { ...RSS_COMMON, c: 1, config: 1, f: 1, feeds: 1,
    d: 1, database: 1, e: 0, export: 0, i: 1, import: 1, l: 1, log: 1 });
  if (rssAsking(scan)) return [];
  if (rssFlag(scan, "e") || rssFlag(scan, "export")) return [];
  const database = rssNamed(scan, "d", "database").filter(Boolean);
  return database.length ? rssTargets(database) : rssTargets(["."]);
};

const RSS_TOOLS: Record<string, (args: string[]) => string[]> = {
  newsboat: rssNewsboat,
  newsbeuter: rssNewsboat,
  snownews: rssHere({ u: 1, c: 1, C: 1, "config-file": 1 }),
  canto: rssSubs(["fetch", "add", "del", "kill", "transform"], { C: 1, config: 1, d: 1, dir: 1 }),
  "canto-curses": rssHere({ C: 1, config: 1, d: 1, dir: 1 }),
  "canto-remote": rssSubs(["add", "del", "kill", "transform", "fetch"], { C: 1, config: 1 }),
  newsraft: rssNewsraft,
  nom: rssHere({ c: 1, config: 1 }),
  rawdog: rssSubs(["update", "write", "add", "remove"], { d: 1, dir: 1, o: 1, output: 1 },
    ["o", "output"]),
  rss2email: rssSubs(["run", "add", "delete", "email", "opmlimport"], { c: 1, config: 1, d: 1, data: 1 }),
  r2e: rssSubs(["run", "add", "delete", "email", "opmlimport"], { c: 1, config: 1, d: 1, data: 1 }),
  feed2imap: rssHere({ c: 1, config: 1, v: 0, verbose: 0 }),
  feed2exec: rssHere({ c: 1, config: 1, s: 1, state: 1 }),
  sfeed_update: rssHere({}),
  "sfeed-update": rssHere({}),
  sfeed_curses: rssHere({}),
  "sfeed-curses": rssHere({}),
  sfeed: rssSilent({}),
  sfeed_plain: rssSilent({}),
  sfeed_html: rssSilent({}),
  sfeed_json: rssSilent({}),
  sfeed_atom: rssSilent({}),
  sfeed_mbox: rssSilent({}),
  sfeed_frames: rssSilent({}),
  sfeed_opml_import: rssSilent({}),
  sfeed_opml_export: rssSilent({}),
  rsstail: rssSilent({ u: 1, i: 1, n: 1, b: 1, o: 1, x: 1, y: 1, A: 1, Z: 1 }),
  rssguard: rssTool({ takes: { "data-dir": 1, "user-data-dir": 1, "data-folder": 1, s: 0, single: 0 },
    out: ["data-dir", "user-data-dir", "data-folder"] }),
  RSSGuard: rssTool({ takes: { "data-dir": 1, "user-data-dir": 1, "data-folder": 1 },
    out: ["data-dir", "user-data-dir", "data-folder"] }),
  liferea: rssLiferea,
  akregator: rssTool({ takes: { a: 1, add: 1, i: 1, import: 1, e: 1, export: 1 },
    out: ["e", "export"] }),
  quiterss: rssTool({ takes: { "db-file": 1, portable: 0 }, out: ["db-file"] }),
  QuiteRSS: rssTool({ takes: { "db-file": 1, portable: 0 }, out: ["db-file"] }),
  "fluent-reader": rssSilent({}),
  feedreader: rssSilent({}),
  gfeeds: rssSilent({}),
  "gnome-feeds": rssSilent({}),
  newsflash: rssSilent({}),
  straw: rssSilent({}),
  yarssr: rssSilent({}),
  blam: rssSilent({}),
  oregano: rssSilent({}),
  rssowl: rssSilent({}),
  vienna: rssSilent({}),
  netnewswire: rssSilent({}),
  newsfire: rssSilent({}),
  feeddemon: rssSilent({}),
  greatnews: rssSilent({}),
  sharpreader: rssSilent({}),
  snackr: rssSilent({}),
  blogbridge: rssSilent({}),
  rssbandit: rssSilent({}),
  awasu: rssSilent({}),
  miniflux: rssMiniflux,
  yarr: rssHere({ db: 1, addr: 1, base: 1 }, { out: ["db"] }),
  commafeed: rssSilent({}),
  selfoss: rssSilent({}),
  wallabag: rssSilent({}),
  readeck: rssSubs(["serve", "migrate", "import", "user", "cleanup"], { c: 1, config: 1, o: 1, output: 1 },
    ["o", "output"]),
  shaarli: rssSilent({}),
  linkding: rssSilent({}),
  karakeep: rssSilent({}),
  hoarder: rssSilent({}),
  omnivore: rssSilent({}),
  "rss-bridge": rssSilent({}),
  rssbridge: rssSilent({}),
  huginn: rssSilent({}),
  rsshub: rssSilent({}),
  planet: rssHere({}),
  "planet-venus": rssHere({}),
  castget: rssCastget,
  podget: rssPodget,
  gpodder: rssSilent({}),
  gpo: rssSilent({}),
  cpod: rssSilent({}),
  vocal: rssSilent({}),
  "gnome-podcasts": rssSilent({}),
  kasts: rssSilent({}),
  poddr: rssSilent({}),
  miro: rssSilent({}),
  juice: rssSilent({}),
  ipodder: rssSilent({}),
  castpodder: rssSilent({}),
  penguintv: rssSilent({}),
  hpodder: rssTool({ takes: { d: 1, dir: 1 }, out: ["d", "dir"] }),
  bashpodder: rssHere({}),
  happyfish: rssSilent({}),
  podnova: rssSilent({}),
  podracer: rssSilent({}),
  tin: rssSilent({}),
  slrn: rssTool({ takes: { f: 1, file: 1, h: 1, host: 1, create: 0, "spool-dir": 1 },
    out: ["spool-dir"] }),
  nn: rssSilent({}),
  pan: rssSilent({}),
  xrn: rssSilent({}),
  knews: rssSilent({}),
  leafnode: rssSilent({}),
  fetchnews: rssSilent({}),
  slrnpull: rssDataFile({ h: 1, host: 1, d: 1, dir: 1 }, { out: ["d", "dir"] }),
  suck: rssHere({ h: 1, host: 1, d: 1, dir: 1 }, { out: ["d", "dir"] }),
  newsx: rssSilent({}),
  innd: rssSilent({}),
  ctlinnd: rssSilent({}),
  rnews: rssSilent({}),
  inews: rssSilent({ h: 0, S: 0 }),
  postnews: rssSilent({}),
  diablo: rssSilent({}),
  nntpcache: rssSilent({}),
};

function rssName(verb: string): string {
  const base = rssBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function rssWrites(words: string[]): string[] {
  const command = rssCommand(words);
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
    const names = [mod.replaceAll("_", "-"), mod.split(".")[0]!.replaceAll("_", "-"),
      mod.split(".").at(-1)!.replaceAll("_", "-")];
    const name = names.find((candidate) => Object.hasOwn(RSS_TOOLS, candidate));
    const tool = name === undefined ? undefined : RSS_TOOLS[name]!;
    return rssTargets(tool ? tool(command.slice(at + 2)) : []);
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = rssName(command[at]!);
      const tool = Object.hasOwn(RSS_TOOLS, name) ? RSS_TOOLS[name]! : undefined;
      if (tool) return rssTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = rssName(command[0] ?? "");
  const tool = Object.hasOwn(RSS_TOOLS, name) ? RSS_TOOLS[name]! : undefined;
  return rssTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...rssWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
