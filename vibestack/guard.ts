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

interface PkScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function pkScan(args: string[], takes: Record<string, number> = {}): PkScan {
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

function pkCommand(words: string[]): string[] {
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

const pkNamed = ({ options }: PkScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function pkLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const pkTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(pkLocal).filter((target): target is string => target !== undefined))];

const pkAsking = (scan: PkScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const pkAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const pkBase = (file: string) => file.split("/").at(-1) ?? file;

const pkPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const pkDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface PkSpec {
  takes?: Record<string, number>;
  sub?: Record<string, PkSpec>;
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

const pkFlag = (scan: PkScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const pkValue = (scan: PkScan, values: Record<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const pkTool = (spec: PkSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && pkAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((word) => args.slice(dashDash + 1).includes(word))) return [];
  const scan = pkScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, spec.takes ?? {});
  if (asking && pkAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => pkFlag(scan, name))) return [];
  if (pkValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => pkFlag(scan, name) || pkNamed(scan, name).some(Boolean))
    || pkValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = pkNamed(scan, ...(active.out ?? [])).filter(Boolean);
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
    .filter(([name]) => pkFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  if (!files.length && active.outDefault !== undefined) files.push(active.outDefault);
  return pkTargets(files);
};


function pkSlash(args: string[], takes: Set<string>): { operands: string[]; options: Map<string, string[]>; flags: Set<string> } {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  const names = [...takes].sort((a, b) => b.length - a.length);
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word.startsWith("/") && word.length > 1 && /[A-Za-z]/.test(word[1]!)) {
      const body = word.slice(1);
      const name = names.find((candidate) => body === candidate || body.startsWith(`${candidate}:`) || body.startsWith(`${candidate}=`)
        || (candidate.length <= 2 && body.startsWith(candidate) && body.length > candidate.length));
      if (name !== undefined) {
        const attached = body.slice(name.length).replace(/^[:=]/, "");
        if (attached !== "") record(name, attached);
        else if (args[at + 1] !== undefined && !/^\/[A-Za-z]/.test(args[at + 1]!)) record(name, args[++at]!);
        else record(name, "");
        continue;
      }
      const flag = body.split(/[:=]/)[0]!;
      if (/^[A-Za-z][\w-]*$/.test(flag)) { flags.add(flag); continue; }
    }
    if (word.startsWith("-") && word.length > 1) { flags.add(word.replace(/^-+/, "").split("=")[0]!); continue; }
    operands.push(word);
  }
  return { operands, options, flags };
}

const pkSlashNamed = (scan: { options: Map<string, string[]> }, ...names: string[]) =>
  names.flatMap((name) => scan.options.get(name) ?? []);

const pkMakensis = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { O: 1, X: 1, D: 1, V: 1, P: 1, INPUTCHARSET: 1, OUTPUTCHARSET: 1,
    NOCD: 0, WX: 0, HELP: 0, VERSION: 0, CMDHELP: 0, HDRINFO: 0, LICENSE: 0, PPO: 0, SAFEPPO: 0 });
  if (["HELP", "VERSION", "CMDHELP", "HDRINFO", "LICENSE", "PPO", "SAFEPPO"].some((name) => scan.flags.has(name))) return [];
  if (!scan.operands.length) return [];
  const outFile = pkNamed(scan, "X").map((value) => /OutFile\s+"?([^"\s]+)"?/.exec(value)?.[1]).find(Boolean);
  return pkTargets([...pkNamed(scan, "O"), outFile ?? "."]);
};

const pkIscc = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkSlash(args, new Set(["O", "F", "D", "I", "S", "P", "J", "Q", "CC", "SP", "SL", "SW", "O-", "F-"]));
  if (scan.flags.has("?") || !scan.operands.length) return [];
  const dir = pkSlashNamed(scan, "O").at(-1);
  if (dir === "-") return [];
  const base = pkSlashNamed(scan, "F").at(-1);
  const output = base ? pkPlace(dir ?? "Output", base.endsWith(".exe") ? base : `${base}.exe`) : dir ?? "Output";
  return pkTargets([output]);
};

const pkMakeappx = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkSlash(args, new Set(["d", "p", "f", "h", "bv", "kt", "ep", "epf", "ac", "sm", "sha1", "l", "o", "nv", "v", "s", "m", "u", "nc", "nd", "r", "x"]));
  const sub = scan.operands[0];
  if (sub === "pack" || sub === "bundle") return pkTargets(pkSlashNamed(scan, "p"));
  if (sub === "unpack" || sub === "unbundle") return pkTargets(pkSlashNamed(scan, "d"));
  if (sub === "encrypt") return pkTargets(pkSlashNamed(scan, "ep"));
  return [];
};

const pkSigntool = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const sub0 = args[0];
  const takes = new Set(["f", "p", "fd", "t", "tr", "td", "d", "du", "sha1", "ac", "csp", "kc", "sg", "ss"]);
  if (sub0 === "sign" || sub0 === "timestamp") takes.add("s");
  const scan = pkSlash(args, takes);
  const sub = scan.operands[0];
  if (sub !== "sign" && sub !== "timestamp" && sub !== "remove") return [];
  return pkTargets(scan.operands.slice(1));
};

const pkAdvancedInstaller = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkSlash(args, new Set(["build", "edit", "newproject", "type", "name", "version", "output", "AddFile", "AddFolder", "SetProperty", "SetVersion", "SetOutputPath", "SetPackageName", "SetCurrentFeature", "SetCurrentComponent", "help", "rebuild", "verbose", "quiet", "debug", "trace", "profile", "benchmark", "test", "check", "list", "info"]));
  if (scan.flags.has("help")) return [];
  const project = pkSlashNamed(scan, "build", "edit", "newproject").at(-1) ?? scan.operands[0];
  if (!project) return [];
  if (pkSlashNamed(scan, "edit", "newproject").length) return pkTargets([project]);
  if (pkSlashNamed(scan, "build").length || scan.flags.has("build") || scan.flags.has("rebuild")) {
    return pkTargets([pkSlashNamed(scan, "output", "SetOutputPath").at(-1) ?? pkDirOf(project)]);
  }
  return [];
};

const pkWix = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { o: 1, output: 1, ext: 1, extension: 1, arch: 1, d: 1, define: 1,
    bindpath: 1, b: 1, cultures: 1, culture: 1, loc: 1, localization: 1, pdb: 1, pdbtype: 1,
    outputType: 1, intermediateFolder: 1, verbose: 0, quiet: 0, debug: 0, trace: 0, help: 0, version: 0,
    suppressValidation: 0, suppressAllWarnings: 0, treatWarningsAsErrors: 0, warningLevel: 1, suppressWarning: 1 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const second = scan.operands[1];
  const out = pkNamed(scan, "o", "output").filter(Boolean);
  if (sub === "build" || sub === "convert") return pkTargets(out.length ? out : ["."]);
  if ((sub === "burn" && (second === "detach" || second === "reattach"))
    || (sub === "msi" && (second === "decompile" || second === "transform" || second === "insignia"))) {
    return pkTargets(out);
  }
  return [];
};

const pkPkgutil = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { volume: 1, forget: 1, learn: 1, help: 0, version: 0,
    expand: 0, flatten: 0, "expand-full": 0, "check-signature": 0, "payload-files": 0,
    bom: 0, info: 0, pkgs: 0, "pkg-info": 0, files: 0, lsbom: 0, "pkg-info-plist": 0 });
  if (pkAsking(scan)) return [];
  if (!["expand", "flatten", "expand-full"].some((name) => scan.flags.has(name))) return [];
  return pkTargets(scan.operands.slice(1, 2));
};

const pkHdiutil = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { o: 1, output: 1, srcfolder: 1, volname: 1, format: 1, size: 1,
    fs: 1, filesystem: 1, type: 1, layout: 1, imagekey: 1, encryption: 1, stdinpass: 0,
    agentpass: 0, passprompt: 0, ov: 0, verbose: 0, quiet: 0, debug: 0, help: 0, version: 0,
    attach: 0, detach: 0, info: 0, verify: 0, checksum: 0, imageinfo: 0, burn: 0, erasevolume: 0,
    partition: 0, flatten: 0, segment: 0, resize: 0, create: 0, convert: 0, makehybrid: 0,
    "hfs-volume-name": 1, "hfs-openfolder": 1, "hfs-startupfile": 1, "iso-volume-name": 1,
    "joliet-volume-name": 1, "udf-volume-name": 1, "apple-volume-name": 1, "only-hfs": 0,
    "only-iso": 0, "only-joliet": 0, "only-udf": 0, "only-apple": 0, hfs: 0, iso: 0, joliet: 0, udf: 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const out = pkNamed(scan, "o", "output").filter(Boolean);
  if (sub === "create") return pkTargets(scan.operands.slice(1, 2));
  if (sub === "convert" || sub === "makehybrid" || sub === "segment") return pkTargets(out);
  if (sub === "resize" || sub === "flatten") return pkTargets(scan.operands.slice(1, 2));
  return [];
};

const pkInstallerMac = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { pkg: 1, target: 1, language: 1, config: 1, plist: 1,
    applyChoiceChangesXML: 1, showChoiceChangesXML: 1, showChoicesAfterApplyingChangesXML: 1,
    dumplog: 0, verbose: 0, allowUntrusted: 0, store: 0, dominfo: 0, volinfo: 0, pkginfo: 0,
    showChoicesXML: 0, help: 0, version: 0, quiet: 0, debug: 0, trace: 0, profile: 0 });
  if (pkAsking(scan)) return [];
  if (["dominfo", "volinfo", "pkginfo", "showChoicesXML"].some((name) => scan.flags.has(name))) return [];
  const target = pkNamed(scan, "target").at(-1);
  if (!pkNamed(scan, "pkg").length || !target || target === "/") return [];
  return pkTargets([target]);
};

const pkDpkgDeb = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { b: 0, build: 0, c: 0, contents: 0, I: 0, info: 0, f: 0, field: 0,
    e: 0, control: 0, x: 0, extract: 0, X: 0, vextract: 0, R: 0, "raw-extract": 0,
    "fsys-tarfile": 0, "ctrl-tarfile": 0, show: 0, help: 0, version: 0, z: 1, Z: 1, S: 1,
    "root-owner-group": 0, "uniform-compression": 0, "no-uniform-compression": 0, nocheck: 0, D: 0, debug: 0 });
  if (pkAsking(scan)) return [];
  const has = (...names: string[]) => names.some((name) => scan.flags.has(name));
  if (has("b", "build")) {
    const dir = scan.operands[0];
    if (!dir) return [];
    return pkTargets([scan.operands[1] ?? `${dir.replace(/\/$/, "")}.deb`]);
  }
  if (has("e", "control", "x", "extract", "X", "vextract", "R", "raw-extract")) {
    return pkTargets(scan.operands.slice(1, 2));
  }
  return [];
};

const pkDpkgBuildpackage = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { b: 0, S: 0, A: 0, B: 0, F: 0, G: 0, build: 1, us: 0, uc: 0, ui: 0,
    "buildinfo-file": 1, "changes-file": 1, "buildinfo-option": 1, "changes-option": 1,
    "source-option": 1, "build-option": 1, "check-option": 1, "sign-option": 1, tag: 1,
    i: 1, I: 1, j: 1, r: 1, R: 1, T: 1, p: 1, k: 1, m: 1, e: 1, "target-arch": 1, "target-type": 1,
    "host-arch": 1, "host-type": 1, "build-arch": 1, "build-type": 1, "rules-target": 1,
    "rules-file": 1, parallel: 1, jobs: 1, "load-average": 1, timeout: 1, "sign-key": 1,
    "sign-keyid": 1, "force-sign": 0, "no-sign": 0, "no-check-builddeps": 0, "check-builddeps": 0,
    "pre-clean": 0, "post-clean": 0, clean: 0, "no-pre-clean": 0, "no-post-clean": 0,
    lintian: 0, "no-lintian": 0, "lintian-opts": 1, tarball: 1, "tgz-check": 0,
    "check-dirname-level": 1, "check-dirname-regex": 1, "preserve-env": 0, "preserve-envvar": 1,
    "set-envvar": 1, "prepend-path": 1, rootcmd: 1, rules: 1, target: 1, "unsigned-source": 0,
    "unsigned-changes": 0, "unsigned-buildinfo": 0, source: 0, binary: 0, arch: 1, help: 0, version: 0 });
  if (pkAsking(scan)) return [];
  if (pkNamed(scan, "T", "rules-target", "target").length) return [];
  return pkTargets(["..", ...pkNamed(scan, "buildinfo-file", "changes-file")]);
};

const pkPbuilder = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { buildresult: 1, basetgz: 1, basepath: 1, distribution: 1,
    architecture: 1, mirror: 1, othermirror: 1, components: 1, debootstrapopts: 1,
    extrapackages: 1, hookdir: 1, logfile: 1, timeout: 1, debbuildopts: 1, configfile: 1,
    aptcache: 1, buildplace: 1, removepackages: 1, keyring: 1, "binary-all": 0,
    "source-only-changes": 0, "preserve-buildplace": 0, "no-targz": 0, "allow-untrusted": 0,
    "override-config": 0, "save-after-login": 0, "save-after-exec": 0, build: 0, create: 0,
    update: 0, login: 0, execute: 0, clean: 0, dumpconfig: 0, help: 0, version: 0,
    verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const flagged = (...names: string[]) => names.some((name) => scan.flags.has(name));
  if (sub === "build" || flagged("build")) {
    return pkTargets([...pkNamed(scan, "buildresult", "logfile"), ...(pkNamed(scan, "buildresult").length ? [] : ["."])]);
  }
  if (sub === "create" || sub === "update" || flagged("create", "update")) {
    return pkTargets(pkNamed(scan, "basetgz", "basepath"));
  }
  if ((sub === "login" || sub === "execute" || flagged("login", "execute"))
    && flagged("save-after-login", "save-after-exec")) {
    return pkTargets(pkNamed(scan, "basetgz", "basepath"));
  }
  return [];
};

const pkMock = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { r: 1, root: 1, resultdir: 1, uniqueext: 1, configdir: 1,
    offline: 0, online: 0, "enable-network": 0, "disable-network": 0, "enable-plugin": 1,
    "disable-plugin": 1, "plugin-option": 1, macro: 1, define: 1, with: 1, without: 1,
    target: 1, arch: 1, forcearch: 1, isolation: 1, "bootstrap-chroot": 0,
    "use-bootstrap-image": 0, "bootstrap-image": 1, "cache-alterations": 0, postinstall: 0,
    preinstall: 0, install: -1, remove: -1, update: 0, clean: 0, scrub: 1, init: 0,
    rebuild: -1, buildsrpm: 0, spec: 1, sources: 1, chain: -1, copyin: 2, copyout: 2,
    shell: 0, chroot: 1, cwd: 1, unpriv: 0, verbose: 0, quiet: 0, trace: 0, debug: 0,
    help: 0, version: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
  if (pkAsking(scan)) return [];
  const building = ["rebuild", "buildsrpm", "chain"].some((name) => scan.flags.has(name) || pkNamed(scan, name).length);
  if (!building) return [];
  const resultdir = pkNamed(scan, "resultdir").filter(Boolean);
  return pkTargets(resultdir.length ? resultdir : ["."]);
};

const pkRpmbuild = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { define: 1, buildroot: 1, target: 1, with: 1, without: 1,
    nodeps: 0, nobuild: 0, "short-circuit": 0, rmsource: 0, rmspec: 0, clean: 0, sign: 0,
    addsign: 0, resign: 0, checksig: 0, query: 0, verify: 0, help: 0, version: 0,
    verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
  if (pkAsking(scan) || scan.flags.has("nobuild") || scan.flags.has("checksig")) return [];
  const building = scan.flags.has("b") || scan.flags.has("t")
    || [...scan.flags].some((flag) => /^(?:bb|ba|bs|bc|bi|bp|tb|ta|ts)$/.test(flag));
  if (!building && !scan.operands.length) return [];
  if ([...scan.flags].some((flag) => flag === "bl")) return [];
  const dirs = pkNamed(scan, "define").flatMap((value) => {
    const match = /^(_rpmdir|_srcrpmdir|_builddir|_buildrootdir|buildroot)\s+(.+)$/.exec(value.trim());
    return match ? [match[2]!] : [];
  });
  return pkTargets([...dirs, ...pkNamed(scan, "buildroot")]);
};

const pkElectronBuilder = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { config: 1, c: 1, projectDir: 1, prepackaged: 1, publish: 1,
    win: 0, mac: 0, linux: 0, x64: 0, arm64: 0, ia32: 0, armv7l: 0, dir: 0, help: 0, version: 0,
    verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "install-app-deps" || sub === "clear-cache") return [];
  if (sub === "create-self-signed-cert") return pkTargets(["."]);
  let output: string | undefined;
  for (let at = 0; at < args.length; at++) {
    const match = /^--?config\.directories\.output(?:=(.*))?$/.exec(args[at]!);
    if (match) output = match[1] ?? args[at + 1];
  }
  if (output) return pkTargets([output]);
  const projectDir = pkNamed(scan, "projectDir").at(-1);
  return pkTargets([projectDir ? pkPlace(projectDir, "dist") : "dist"]);
};

const pkGoreleaser = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { config: 1, dist: 1, skip: 1, parallelism: 1, timeout: 1,
    "release-notes": 1, "release-header": 1, "release-footer": 1, draft: 0, prerelease: 0,
    "fail-fast": 0, "auto-snapshot": 0, nightly: 0, snapshot: 0, clean: 0, verbose: 0,
    debug: 0, quiet: 0, help: 0, version: 0, output: 1, id: 1, "single-target": 0,
    target: 1, "build-flags": 1, ldflags: 1, tags: 1, env: 1, "project-name": 1,
    profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, trace: 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const dist = pkNamed(scan, "dist").filter(Boolean);
  if (sub === "release" || sub === "continue" || sub === "publish") return pkTargets(dist.length ? dist : ["dist"]);
  if (sub === "build") {
    const output = pkNamed(scan, "output").filter(Boolean);
    return pkTargets(output.length ? output : dist.length ? dist : ["dist"]);
  }
  if (sub === "init") return pkTargets([scan.operands[1] ?? ".goreleaser.yaml"]);
  if (sub === "schema") return pkTargets(pkNamed(scan, "output"));
  return [];
};

const pkLinuxdeployqt = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { executable: 1, "extra-plugins": 1, qmldir: 1, verbose: 1,
    updateinformation: 1, "sign-key": 1, appimage: 0, "no-strip": 0, "no-translations": 0,
    "unsupported-allow-new-glibc": 0, "unsupported-bundle-everything": 0, sign: 0,
    help: 0, version: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
  if (pkAsking(scan)) return [];
  return scan.flags.has("appimage") ? pkTargets(["."]) : [];
};

const pkRake = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { rakefile: 1, f: 1, rakelibdir: 1, libdir: 1, require: 1,
    execute: 1, print: 1, jobs: 1, "load-average": 1, logfile: 1, logger: 1, listener: 1,
    lib: 1, buildfile: 1, file: 1, options: 1, propertyfile: 1, inputhandler: 1, find: 1,
    s: 1, main: 1, nice: 1, help: 0, version: 0, tasks: 0, prereqs: 0, where: 0,
    "dry-run": 0, trace: 0, verbose: 0, quiet: 0, silent: 0, emacs: 0, "keep-going": 0,
    nouserlib: 0, noclasspath: 0, autoproxy: 0, diagnostics: 0, projecthelp: 0, p: 0,
    multitask: 0, "job-stats": 0, "execute-continue": 1, debug: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
  if (pkAsking(scan)) return [];
  if (["tasks", "prereqs", "where", "dry-run", "diagnostics", "projecthelp", "p"].some((name) => scan.flags.has(name))) return [];
  const files = [...pkNamed(scan, "logfile")];
  if (scan.operands.some((task) => /^(?:build|package|build:checksum|gem)$/.test(task))) files.push("pkg");
  return pkTargets(files);
};

const pkTauri = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { target: 1, bundles: 1, config: 1, features: 1, debug: 0,
    verbose: 0, quiet: 0, help: 0, version: 0, "app-name": 1, "window-title": 1, "dev-url": 1,
    "frontend-dist": 1, "before-dev-command": 1, "before-build-command": 1, ci: 0, force: 0,
    output: 1, o: 1, "write-keys": 1, "private-key": 1, "private-key-path": 1, password: 1,
    apk: 0, aab: 0, "open": 0, "skip-stapling": 0, "no-sign": 0, runner: 1, "manifest-path": 1,
    profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, trace: 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const second = scan.operands[1];
  if (sub === "build" || sub === "bundle") return pkTargets(["src-tauri/target"]);
  if (sub === "init" || sub === "migrate") return pkTargets(["src-tauri"]);
  if (sub === "icon") return pkTargets([pkNamed(scan, "output", "o").at(-1) ?? "src-tauri/icons"]);
  if (sub === "signer" && second === "generate") return pkTargets(pkNamed(scan, "write-keys"));
  if (sub === "signer" && second === "sign" && scan.operands[2]) return pkTargets([`${scan.operands[2]}.sig`]);
  if ((sub === "android" || sub === "ios") && (second === "build" || second === "init")) {
    return pkTargets(["src-tauri/gen"]);
  }
  return [];
};

const pkIonic = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { prod: 0, configuration: 1, template: 1, help: 0, version: 0,
    verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0,
    type: 1, project: 1, package: 1, "no-git": 0, "no-deps": 0, link: 0, wizard: 0, git: 0, deps: 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const second = scan.operands[1];
  const third = scan.operands[2];
  if (sub === "build") return pkTargets(["www"]);
  if (sub === "capacitor" && ["build", "sync", "copy", "update", "add"].includes(second ?? "")) {
    return pkTargets([third ?? "."]);
  }
  if (sub === "cordova" && ["build", "prepare", "compile", "platform", "plugin"].includes(second ?? "")) {
    return pkTargets(["platforms"]);
  }
  if (sub === "start") return pkTargets(scan.operands.slice(1, 2));
  if (sub === "init") return pkTargets(["ionic.config.json"]);
  if (sub === "generate") return pkTargets(["src/app"]);
  if (sub === "resources") return pkTargets(["resources"]);
  return [];
};

const pkEas = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { platform: 1, profile: 1, local: 0, output: 1, "non-interactive": 0,
    "clear-cache": 0, wait: 0, "no-wait": 0, message: 1, "auto-submit": 0, help: 0, version: 0,
    environment: 1, path: 1, "output-dir": 1, prod: 0, verbose: 0, quiet: 0, debug: 0,
    trace: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, "project-id": 1, id: 1 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "build") {
    if (!scan.flags.has("local")) return [];
    const output = pkNamed(scan, "output").filter(Boolean);
    return pkTargets(output.length ? output : ["."]);
  }
  if (["init", "configure", "build:configure", "project:init", "update:configure", "submit:configure"].includes(sub ?? "")) {
    return pkTargets(["eas.json"]);
  }
  if (sub === "env:pull") return pkTargets([pkNamed(scan, "path").at(-1) ?? ".env.local"]);
  if (sub === "fingerprint:generate") return pkTargets(pkNamed(scan, "output"));
  if (sub === "deploy") return pkTargets([pkNamed(scan, "output-dir").at(-1) ?? "dist"]);
  return [];
};

const pkFastlane = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { workspace: 1, scheme: 1, configuration: 1, output_directory: 1,
    output_name: 1, export_method: 1, export_options: 1, archive_path: 1, derived_data_path: 1,
    buildlog_path: 1, clean: 0, silent: 0, help: 0, version: 0, output_types: 1, output_files: 1,
    result_bundle_path: 1, xcargs: 1, device: 1, devices: 1, only_testing: 1, skip_testing: 1,
    languages: 1, clear_previous_screenshots: 0, output_path: 1, development: 0, force: 0,
    username: 1, team_id: 1, keychain_path: 1, keychain_password: 1, adhoc: 0,
    app_identifier: 1, filename: 1, provisioning_name: 1, platform: 1, p12_password: 1,
    generate_p12: 0, active_days_limit: 1, path: 1, white: 0, silver: 0, gold: 0, rose_gold: 0,
    "output-directory": 1, "input-format": 1, project: 1, "build-directory": 1,
    "source-directory": 1, ignore: 1, "binary-basename": 1, "binary-file": 1, arch: 1,
    verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0,
    extension: 1, output: 1, format: 1, destination: 1, destinations: 1, testplan: 1,
    code_coverage: 0, include_simulator_logs: 0, result_bundle: 0, build_for_testing: 0,
    test_without_building: 0, derived_data_path: 1, buildlog_path: 1, output_directory: 1,
    output_types: 1, output_files: 1, result_bundle_path: 1, xcargs: 1, scheme: 1,
    workspace: 1, project: 1, device: 1, devices: 1, only_testing: 1, skip_testing: 1 });
  if (pkAsking(scan)) return [];
  const action = scan.operands[0]?.replace(/^ios\s+/, "");
  const named = (...names: string[]) => pkNamed(scan, ...names).filter(Boolean);
  if (action === "gym") {
    const dir = named("output_directory").at(-1);
    const name = named("output_name").at(-1);
    const files = [...named("archive_path"), ...(dir && name ? [pkPlace(dir, name)] : dir ? [dir] : name ? [name] : ["."])];
    return pkTargets(files);
  }
  if (action === "scan") return pkTargets([...named("result_bundle_path"), named("output_directory").at(-1) ?? "fastlane/test_output"]);
  if (action === "snapshot") return pkTargets([...named("result_bundle_path"), named("output_directory").at(-1) ?? "fastlane/screenshots"]);
  if (action === "cert" || action === "pem") return pkTargets([named("output_path").at(-1) ?? "."]);
  if (action === "sigh") return pkTargets([...named("filename"), ...(named("filename").length ? [] : [named("output_path").at(-1) ?? "."])]);
  if (action === "frameit") return pkTargets([named("output_directory").at(-1) ?? named("path").at(-1) ?? "fastlane/screenshots"]);
  if (action === "slather") return pkTargets([named("output-directory").at(-1) ?? "."]);
  if (action === "xcov") return pkTargets([named("output_directory").at(-1) ?? "fastlane/xcov_output"]);
  if (action === "trainer") return pkTargets([named("output_directory").at(-1) ?? "fastlane/test_output"]);
  return [];
};

const pkCargo = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { "allow-dirty": 0, list: 0, "no-verify": 0, "no-metadata": 0,
    "exclude-lockfile": 0, "manifest-path": 1, target: 1, features: 1, "all-features": 0,
    "no-default-features": 0, color: 1, quiet: 0, verbose: 0, help: 0, version: 0,
    package: 1, p: 1, workspace: 0, all: 0, exclude: 1, profile: 1, release: 0, debug: 0,
    offline: 0, frozen: 0, locked: 0, config: 1, "target-dir": 1, bin: 1, lib: 0, bins: 0,
    examples: 0, tests: 0, benches: 0, "all-targets": 0, jobs: 1, j: 1, keep: 0, future: 0,
    "future-incompat-report": 0, timings: 1, "message-format": 1, build: 0, doc: 0,
    open: 0, "no-deps": 0, document: 0, private: 0, index: 1, registry: 1, token: 1,
    name: 1, vcs: 1, edition: 1, lib: 0, bin: 1, registry: 1, index: 1, token: 1 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const rest = args.slice(args.indexOf(sub ?? "") + 1);
  if (sub === "deb" || sub === "rpm" || sub === "wix" || sub === "bundle" || sub === "dist" || sub === "tauri") {
    const tool = PK_TOOLS[`cargo-${sub}`] ?? PK_TOOLS[sub];
    return tool ? tool(rest) : [];
  }
  if (sub === "package") return scan.flags.has("list") ? [] : pkTargets(["target/package"]);
  if (sub === "vendor") return pkTargets([scan.operands[1] ?? "vendor"]);
  if (sub === "new" || sub === "init") return pkTargets([scan.operands[1] ?? "."]);
  if (sub === "generate-lockfile") return pkTargets(["Cargo.lock"]);
  return [];
};

const pkPkg = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const sub = args[0];
  if (sub === "create" || sub === "repo" || sub === "backup") {
    const scan = pkScan(args.slice(1), { m: 1, manifest: 1, r: 1, root: 1, o: 1, output: 1,
      f: 1, format: 1, p: 1, plist: 1, x: 1, v: 0, q: 0, l: 1, label: 1, k: 1, key: 1,
      s: 1, signing: 1, d: 1, dir: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0,
      trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
    if (pkAsking(scan)) return [];
    if (sub === "create") {
      const out = pkNamed(scan, "o", "output").filter(Boolean);
      return pkTargets(out.length ? out : ["."]);
    }
    if (sub === "repo") {
      const out = pkNamed(scan, "o", "output").filter(Boolean);
      return pkTargets(out.length ? out : scan.operands.slice(0, 1));
    }
    const out = pkNamed(scan, "o", "output", "d", "dir").filter(Boolean);
    return pkTargets(out.length ? out : ["."]);
  }
  if (["install", "remove", "upgrade", "info", "search", "which", "annotate", "version",
    "fetch", "restore", "audit", "update", "register", "add", "delete", "lock", "unlock",
    "set", "shell", "config", "plugins", "stats", "query", "rquery", "check", "clean",
    "autoremove", "help"].includes(sub ?? "")) return [];
  const scan = pkScan(args, { o: 1, output: 1, targets: 1, t: 1, compress: 1, public: 0,
    debug: 0, help: 0, version: 0, verbose: 0, quiet: 0, trace: 0, profile: 0,
    benchmark: 0, test: 0, check: 0, list: 0, info: 0, bytecode: 0, "no-bytecode": 0,
    "public-packages": 1, assets: 1, patches: 1, dictionary: 1, "build": 0, "no-build": 0 });
  if (pkAsking(scan)) return [];
  if (!scan.operands.length) return [];
  const out = pkNamed(scan, "o", "output").filter(Boolean);
  return pkTargets(out.length ? out : ["."]);
};

const pkMaturin = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { out: 1, interpreter: 1, release: 0, strip: 0, sdist: 0,
    compatibility: 1, zig: 0, "cargo-extra-args": 1, "manifest-path": 1, offline: 0,
    frozen: 0, locked: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
    profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, bindings: 1, mixed: 0,
    "strip": 0, "auditwheel": 1, "skip-auditwheel": 0, "zig": 0, "sdist": 0, "release": 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  const second = scan.operands[1];
  if (sub === "build" || sub === "sdist") {
    const out = pkNamed(scan, "out").filter(Boolean);
    return pkTargets(out.length ? out : ["target/wheels"]);
  }
  if (sub === "pep517" && (second === "build-wheel" || second === "write-dist-info")) {
    return pkTargets(pkNamed(scan, "out"));
  }
  if (sub === "new") return pkTargets(scan.operands.slice(1, 2));
  if (sub === "init") return pkTargets(["."]);
  return [];
};

const pkDotnet = (args: string[]): string[] => {
  if (pkAskingFirst(args)) return [];
  const scan = pkScan(args, { o: 1, output: 1, c: 1, configuration: 1, runtime: 1,
    "version-suffix": 1, "include-source": 0, "include-symbols": 0, "symbol-package-format": 1,
    "no-build": 0, "no-restore": 0, interactive: 0, verbosity: 1, help: 0, version: 0,
    name: 1, n: 1, language: 1, framework: 1, force: 0, "dry-run": 0, verbose: 0, quiet: 0,
    debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0,
    project: 1, solution: 1, sln: 1, add: 0, remove: 0, list: 0, migrate: 0, update: 0,
    tool: 0, nuget: 0, workload: 0, format: 0, publish: 0, build: 0, run: 0, test: 0,
    restore: 0, clean: 0, pack: 0, new: 0, sln: 0, add: 0, remove: 0, list: 0 });
  if (pkAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "pack") {
    const out = pkNamed(scan, "o", "output").filter(Boolean);
    return pkTargets(out.length ? out : ["bin/Release"]);
  }
  if (sub === "new") {
    if (scan.flags.has("dry-run") || scan.flags.has("list")) return [];
    const out = pkNamed(scan, "o", "output").filter(Boolean);
    if (out.length) return pkTargets(out);
    const name = pkNamed(scan, "name", "n").at(-1);
    return pkTargets([name ?? "."]);
  }
  if (sub === "sln" && (scan.operands.includes("add") || scan.operands.includes("remove"))) {
    return pkTargets(scan.operands.slice(1, 2));
  }
  return [];
};

const PK_TOOLS: Record<string, (args: string[]) => string[]> = {
  makensis: pkMakensis,
  iscc: pkIscc,
  candle: pkTool({ takes: { out: 1, o: 1, d: 1, ext: 1, arch: 1, i: 1, sw: 1, wx: 0, nologo: 0, pedantic: 0, v: 0, sval: 0, help: 0, version: 0 },
    out: ["out", "o"], operandOut: "all", operandUnlessOut: true, operandReplace: [/\.wxs$/i, ".wixobj"], requireOperand: true }),
  light: pkTool({ takes: { out: 1, o: 1, pdbout: 1, ext: 1, cultures: 1, loc: 1, dcl: 1, sw: 1, wx: 0, nologo: 0, sval: 0, spdb: 0, help: 0, version: 0, b: 1, bindpath: 1, contentsfile: 1, outputsfile: 1, builtoutputsfile: 1, wixprojectfile: 1, wixobj: 1, wixlib: 1, wixout: 1, wixpdb: 1, msi: 1, msm: 1, msp: 1, mst: 1, cab: 1, exe: 1, dll: 1 },
    out: ["out", "o", "pdbout"], operandOut: "all", operandUnlessOut: true, operandReplace: [/\.(?:wixobj|wixlib)$/i, ".msi"], requireOperand: true }),
  heat: pkTool({ takes: { out: 1, o: 1, cg: 1, dr: 1, gg: 0, g1: 0, ag: 0, ke: 0, srd: 0, sfrag: 0, scom: 0, sreg: 0, svb6: 0, template: 1, var: 1, ext: 1, sw: 1, nologo: 0, help: 0, version: 0, directory: 1, file: 1, proj: 1, reg: 1, perf: 1, service: 1, website: 1, wix: 1, xml: 1, xsl: 1, transform: 1, preprocess: 0, indent: 1, suppress: 1, component: 1, feature: 1, directoryref: 1, componentgroup: 1, fragment: 0, module: 0, package: 0, product: 0, bundle: 0, patch: 0, merge: 0, library: 0, object: 0, source: 0, output: 1 },
    sub: { dir: {}, file: {}, proj: {}, reg: {}, perf: {}, service: {} }, out: ["out", "o"], require: ["out", "o"] }),
  insignia: pkTool({ takes: { im: 1, ib: 1, o: 1, out: 1, nologo: 0, sw: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["o", "out"], operandOut: "all", operandUnlessOut: true }),
  dark: pkTool({ takes: { out: 1, o: 1, x: 1, ext: 1, sw: 1, nologo: 0, sui: 0, sct: 0, sdt: 0, svt: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["out", "o", "x"], require: ["out", "o", "x"] }),
  torch: pkTool({ takes: { out: 1, o: 1, p: 0, xi: 0, xo: 0, sw: 1, nologo: 0, ext: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["out", "o"], require: ["out", "o"] }),
  lit: pkTool({ takes: { out: 1, o: 1, bf: 1, sw: 1, nologo: 0, ext: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["out", "o"], operandOut: "all", operandUnlessOut: true, operandReplace: [/\.wixobj$/i, ".wixlib"], requireOperand: true }),
  melt: pkTool({ takes: { out: 1, o: 1, x: 1, ext: 1, sw: 1, nologo: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["out", "o", "x"], require: ["out", "o", "x"] }),
  pyro: pkTool({ takes: { out: 1, o: 1, t: 2, sw: 1, nologo: 0, ext: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["out", "o"], require: ["out", "o"] }),
  wix: pkWix,
  makeappx: pkMakeappx,
  signtool: pkSigntool,
  squirrel: pkTool({ takes: { releasify: 1, releaseDir: 1, loadingGif: 1, setupIcon: 1, "framework-version": 1, "no-msi": 0, update: 1, install: 1, uninstall: 0, download: 1, checkForUpdate: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["releaseDir"], outDefault: "Releases", require: ["releasify"] }),
  vpk: pkTool({ takes: { packId: 1, packVersion: 1, packDir: 1, outputDir: 1, mainExe: 1, icon: 1, framework: 1, packAuthors: 1, packTitle: 1, releaseNotes: 1, delta: 1, channel: 1, runtime: 1, os: 1, arch: 1, signTemplate: 1, signExclude: 1, shortcuts: 1, installLocation: 1, verbose: 0, quiet: 0, help: 0, version: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    sub: { pack: { out: ["outputDir"], outDefault: "Releases" } } }),
  install4jc: pkTool({ takes: { release: 1, destination: 1, "build-ids": 1, "media-file": 1, test: 0, "list-media": 0, help: 0, version: 0, verbose: 0, quiet: 0, config: 1, license: 1, "java-home": 1, debug: 0, trace: 0, profile: 0, benchmark: 0, check: 0, list: 0, info: 0 },
    out: ["destination"], outDefault: ".", requireOperand: true, silent: ["test", "list-media"] }),
  "AdvancedInstaller.com": pkAdvancedInstaller,
  pkgbuild: pkTool({ takes: { root: 1, identifier: 1, version: 1, "install-location": 1, component: 1, "component-plist": 1, scripts: 1, sign: 1, keychain: 1, timestamp: 1, ownership: 1, filter: 1, compression: 1, "min-os-version": 1, "large-payload": 0, quiet: 0, verbose: 0, analyze: 0, help: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "last", requireOperand: true, asking: false }),
  productbuild: pkTool({ takes: { distribution: 1, package: 1, "package-path": 1, resources: 1, identifier: 1, version: 1, product: 1, sign: 1, keychain: 1, timestamp: 1, quiet: 0, verbose: 0, synthesize: 0, component: 2, help: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "last", requireOperand: true, asking: false }),
  pkgutil: pkPkgutil,
  "create-dmg": pkTool({ takes: { volname: 1, volicon: 1, background: 1, eula: 1, codesign: 1, notarize: 1, format: 1, filesystem: 1, "disk-image-size": 1, "window-pos": 2, "window-size": 2, "icon-size": 1, icon: 3, "hide-extension": 1, "app-drop-link": 2, "ql-drop-link": 2, "add-file": 4, "add-folder": 4, identity: 1, keychain: 1, "hdiutil-verbose": 0, "sandbox-safe": 0, "internet-enable": 0, "no-internet-enable": 0, encrypt: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "first", requireOperand: true }),
  appdmg: pkTool({ takes: { verbose: 0, help: 0, version: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "last", requireOperand: true }),
  "electron-installer-dmg": (args: string[]): string[] => {
    if (pkAskingFirst(args)) return [];
    const scan = pkScan(args, { out: 1, title: 1, icon: 1, background: 1, overwrite: 0, debug: 0, help: 0, version: 0, verbose: 0, quiet: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 });
    if (pkAsking(scan) || scan.operands.length < 2) return [];
    const dir = pkNamed(scan, "out").at(-1);
    const name = scan.operands[1]!;
    return pkTargets([pkPlace(dir, name.endsWith(".dmg") ? name : `${name}.dmg`)]);
  },
  dmgbuild: pkTool({ takes: { s: 1, settings: 1, D: 1, define: 1, "no-hidpi": 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "last", requireOperand: true }),
  hdiutil: pkHdiutil,
  installer: pkInstallerMac,
  "dpkg-deb": pkDpkgDeb,
  "dpkg-buildpackage": pkDpkgBuildpackage,
  debuild: pkDpkgBuildpackage,
  pbuilder: pkPbuilder,
  cowbuilder: pkPbuilder,
  sbuild: pkTool({ takes: { dist: 1, arch: 1, "build-dir": 1, "build-path": 1, chroot: 1, "log-dir": 1, "stats-dir": 1, "apt-update": 0, "apt-upgrade": 0, "apt-distupgrade": 0, "apt-clean": 0, keyid: 1, maintainer: 1, uploader: 1, keyring: 1, archive: 1, "build-dep-resolver": 1, "build-profiles": 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, source: 0, binary: 0, "arch-all": 0, "arch-any": 0, indep: 0, full: 0, "source-only-changes": 0, binNMU: 1, "make-binNMU": 1, "append-to-version": 1, "ignore-depends": 1, "add-depends": 1, "add-conflicts": 1, "extra-repository": 1, "extra-package": 1, "run-lintian": 0, "run-autopkgtest": 0, "run-piuparts": 0, "check-space": 0, "apt-allow-unauthenticated": 0},
    out: ["build-dir", "log-dir"], outDefault: "." }),
  mock: pkMock,
  rpmbuild: pkRpmbuild,
  fpm: pkTool({ takes: { s: 1, "input-type": 1, t: 1, "output-type": 1, p: 1, package: 1, n: 1, name: 1, v: 1, version: 1, iteration: 1, epoch: 1, license: 1, vendor: 1, category: 1, maintainer: 1, url: 1, description: 1, architecture: 1, depends: 1, provides: 1, conflicts: 1, replaces: 1, "config-files": 1, directories: 1, exclude: 1, C: 1, prefix: 1, force: 0, f: 0, verbose: 0, debug: 0, help: 0, h: 0, edit: 0, e: 0, "before-install": 1, "after-install": 1, "before-remove": 1, "after-remove": 1, "before-upgrade": 1, "after-upgrade": 1, "template-scripts": 0, "template-value": 1, workdir: 1, log: 1, output: 1, inputs: 1, "fpm-options-file": 1, "rpm-os": 1, "rpm-compression": 1, "rpm-digest": 1, "rpm-user": 1, "rpm-group": 1, "rpm-attr": 1, "rpm-init": 1, "rpm-systemd": 1, "deb-user": 1, "deb-group": 1, "deb-priority": 1, "deb-field": 1, "deb-recommends": 1, "deb-suggests": 1, "deb-enhances": 1, "deb-pre-depends": 1, "deb-activation": 1, "deb-changelog": 1, "deb-templates": 1, "deb-config": 1, "deb-conffiles": 1, "deb-shlibs": 1, "deb-init": 1, "deb-default": 1, "deb-upstart": 1, "deb-systemd": 1, "osxpkg-identifier-prefix": 1, "osxpkg-payload-free": 0, "python-bin": 1, "python-pypi": 1, "python-package-name-prefix": 1, "python-obey-requirements-txt": 0, "python-disable-dependency": 1, "gem-bin-path": 1, "gem-disable-dependency": 1, "npm-bin": 1, "npm-registry": 1, "pear-channel": 1, "cpan-cpanm-bin": 1, "virtualenv-bin": 1, "pleaserun-name": 1, "snap-confinement": 1, "snap-grade": 1, "flatpak-arch": 1, "flatpak-branch": 1, "flatpak-runtime": 1, "flatpak-runtime-version": 1, "flatpak-sdk": 1, "flatpak-sdk-version": 1, "flatpak-finish-args": 1, "flatpak-appdata": 1, "flatpak-icon": 1, "flatpak-desktop": 1, "flatpak-license": 1, "flatpak-summary": 1, "flatpak-description": 1, "flatpak-developer": 1, "flatpak-homepage": 1, "flatpak-bugtracker": 1, "flatpak-help": 1, "flatpak-donation": 1, "flatpak-translate": 1, "flatpak-categories": 1, "flatpak-keywords": 1, "flatpak-screenshots": 1, "flatpak-releases": 1, "flatpak-content-rating": 1, "flatpak-provides": 1, "flatpak-requires": 1, "flatpak-conflicts": 1, "flatpak-replaces": 1, "flatpak-depends": 1, "flatpak-recommends": 1, "flatpak-suggests": 1, "flatpak-enhances": 1, "flatpak-pre-depends": 1, "flatpak-activation": 1, "flatpak-changelog": 1, "flatpak-templates": 1, "flatpak-config": 1, "flatpak-conffiles": 1, "flatpak-shlibs": 1, "flatpak-init": 1, "flatpak-default": 1, "flatpak-upstart": 1, "flatpak-systemd": 1 },
    out: ["p", "package"], outDefault: ".", require: ["t", "output-type"], silent: ["help", "h"], asking: false }),
  nfpm: pkTool({ takes: { f: 1, config: 1, p: 1, packager: 1, t: 1, target: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    sub: { package: { out: ["target", "t"], outDefault: "." }, pkg: { out: ["target", "t"], outDefault: "." },
      init: { out: ["f", "config"], outDefault: "nfpm.yaml" } } }),
  goreleaser: pkGoreleaser,
  snapcraft: pkTool({ takes: { output: 1, "destructive-mode": 0, "use-lxd": 0, "enable-manifest": 0, "manifest-image-information": 1, "build-for": 1, platform: 1, "target-arch": 1, debug: 0, verbose: 0, quiet: 0, trace: 0, help: 0, version: 0, pro: 0, "ua-token": 1, "http-proxy": 1, "https-proxy": 1, "no-proxy": 1, "bind-ssh": 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["output"], outDefault: ".", allowNoSub: true,
    silentSubs: ["clean", "lint", "list", "register", "login", "logout", "upload", "release", "close", "promote", "download", "whoami", "names", "extensions", "tracks", "revisions", "status", "validate", "init", "remote-build", "try", "export-login", "export", "import", "sign-build", "create-key", "register-key", "list-keys", "sign", "gated", "set-default-track", "set-requirements", "metrics", "filler"],
    sub: { pack: {}, stage: { out: [], outDefault: "." }, prime: { out: [], outDefault: "." },
      pull: { out: [], outDefault: "." }, build: { out: [], outDefault: "." } } }),
  appimagetool: pkTool({ takes: { comp: 1, "mksquashfs-opt": 1, "exclude-file": 1, sign: 0, "sign-key": 1, "sign-args": 1, updateinformation: 1, "runtime-file": 1, verbose: 0, help: 0, version: 0, list: 0, guess: 0, "appimage-extract": 0, "appimage-mount": 0, "appimage-offset": 0, "appimage-portable-home": 0, "appimage-portable-config": 0, "appimage-signature": 0, "appimage-updateinfo": 0, "appimage-help": 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, info: 0 },
    operandOut: "second", outDefault: ".", requireOperand: true, silent: ["list", "guess", "appimage-extract", "appimage-mount", "appimage-offset", "appimage-signature", "appimage-updateinfo", "appimage-help"] }),
  "appimage-builder": pkTool({ takes: { recipe: 1, "build-dir": 1, appdir: 1, "skip-test": 0, "skip-appimage": 0, version: 0, help: 0, verbose: 0, quiet: 0, debug: 0, generate: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["build-dir", "appdir"], outDefault: "appimage-build" }),
  linuxdeploy: pkTool({ takes: { appdir: 1, output: 1, executable: 1, "icon-file": 1, "desktop-file": 1, plugin: 1, "exclude-library": 1, library: 1, "custom-apprun": 1, "create-desktop-file": 0, verbosity: 1, help: 0, version: 0, updateinformation: 1, sign: 0, "sign-key": 1, "sign-args": 1, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["appdir"], require: ["appdir"] }),
  linuxdeployqt: pkLinuxdeployqt,
  makeself: pkTool({ takes: { target: 1, header: 1, preextract: 1, cleanup: 1, "ssl-pass-src": 1, "ssl-passwd": 1, sign: 1, license: 1, "help-header": 1, "tar-format": 1, "tar-extra": 1, "untar-extra": 1, gzip: 0, bzip2: 0, xz: 0, zstd: 0, lz4: 0, compress: 0, nocomp: 0, notemp: 0, "keep-umask": 0, current: 0, "ssl-encrypt": 0, noprogress: 0, nox11: 0, nowait: 0, append: 0, check: 0, list: 0, info: 0, help: 0, version: 0, quiet: 0, verbose: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0 },
    operandOut: "second", requireOperand: true, silent: ["check", "list", "info"] }),
  checkinstall: pkTool({ takes: { pkgname: 1, pkgversion: 1, pkgrelease: 1, pkgarch: 1, pkggroup: 1, pkgsource: 1, pkgaltsource: 1, pkglicense: 1, maintainer: 1, provides: 1, requires: 1, conflicts: 1, replaces: 1, rpmflags: 1, dpkgflags: 1, slackflags: 1, installpkg: 1, removepkg: 1, arch: 1, type: 1, install: 1, fstrans: 1, pakdir: 1, backup: 1, docdir: 1, help: 0, version: 0, copyright: 0, showinstall: 0, inspect: 0, default: 0, yes: 0, no: 0, quiet: 0, verbose: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["pakdir"], outDefault: ".", stopAtDashDash: true, silent: ["copyright", "showinstall"] }),
  alien: pkTool({ takes: { "to-deb": 0, "to-rpm": 0, "to-tgz": 0, "to-slp": 0, "to-lsb": 0, d: 0, r: 0, t: 0, l: 0, i: 0, install: 0, scripts: 0, "keep-version": 0, bump: 0, version: 1, fixperms: 0, test: 0, verbose: 0, generate: 0, patch: 1, description: 1, single: 0, veryverbose: 0, quiet: 0, help: 0, copyright: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, check: 0, list: 0, info: 0 },
    outDefault: ".", requireOperand: true, silent: ["test", "install", "i", "copyright"], asking: false }),
  makepkg: pkTool({ takes: { config: 1, dir: 1, pkgdir: 1, srcdir: 1, log: 0, nocolor: 0, syncdeps: 0, install: 0, clean: 0, cleanbuild: 0, force: 0, nodeps: 0, nobuild: 0, noextract: 0, noprepare: 0, holdver: 0, skipinteg: 0, skippgpcheck: 0, skipchecksums: 0, sign: 0, key: 1, allsource: 0, source: 0, geninteg: 0, printsrcinfo: 0, packagelist: 0, verifysource: 0, ignorearch: 0, needed: 0, asdeps: 0, asexplicit: 0, rmdeps: 0, noconfirm: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, s: 0, i: 0, c: 0, C: 0, f: 0, d: 0, e: 0, o: 0, p: 1, r: 0, m: 0, L: 0, S: 0, R: 0, A: 0, g: 0, G: 0, h: 0, V: 0 },
    out: ["pkgdir", "srcdir", "dir"], outDefault: ".", silent: ["printsrcinfo", "packagelist", "verifysource", "geninteg", "g", "G"] }),
  pacstrap: pkTool({ takes: { c: 0, G: 0, M: 0, i: 0, d: 0, K: 0, U: 0, h: 0, V: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "first", requireOperand: true }),
  mkarchroot: pkTool({ takes: { C: 1, M: 1, f: 0, h: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "first", requireOperand: true }),
  makechrootpkg: pkTool({ takes: { r: 1, c: 0, d: 1, D: 1, I: 1, l: 1, n: 0, T: 0, u: 0, h: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["r"], require: ["r"], stopAtDashDash: true }),
  pkgctl: pkTool({ takes: { arch: 1, repo: 1, dbext: 1, clean: 0, nobuild: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    sub: { build: { outDefault: "." } } }),
  poudriere: pkTool({ takes: { t: 1, j: 1, h: 1, o: 1, s: 1, n: 1, f: 1, m: 1, c: 1, X: 1, P: 1, A: 1, B: 1, S: 1, w: 1, k: 1, u: 0, v: 0, x: 0, z: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    sub: { image: { out: ["o"], outDefault: "." } } }),
  pkg: pkPkg,
  swpackage: pkTool({ takes: { s: 1, d: 1, x: 1, v: 0, q: 0, p: 0, t: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["d"], require: ["d"], silent: ["p"] }),
  pkgmk: pkTool({ takes: { d: 1, r: 1, f: 1, o: 0, a: 1, v: 1, p: 1, l: 1, b: 1, n: 0, e: 0, k: 0, i: 0, s: 0, t: 0, x: 0, y: 0, z: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["d"], outDefault: "/var/spool/pkg" }),
  pkgtrans: pkTool({ takes: { s: 0, o: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    operandOut: "second", requireOperand: true }),
  pkgask: pkTool({ takes: { d: 1, r: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["r"], require: ["r"] }),
  constructor: pkTool({ takes: { "output-dir": 1, platform: 1, debug: 0, test: 0, verbose: 0, help: 0, version: 0, quiet: 0, trace: 0, profile: 0, benchmark: 0, check: 0, list: 0, info: 0, "keep-temp": 0, "installer-type": 1, "signing-identity": 1, "notarization-identity": 1, "team-identifier": 1, "bundle-identifier": 1, "company": 1, "product": 1, "license": 1, "readme": 1, "welcome": 1, "conclusion": 1, "background": 1, "icon": 1, "banner": 1, "dialog": 1, "eula": 1 },
    out: ["output-dir"], outDefault: ".", requireOperand: true }),
  briefcase: pkTool({ takes: { platform: 1, format: 1, "adhoc-sign": 0, identity: 1, "packaging-format": 1, template: 1, "template-branch": 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, app: 1, target: 1, update: 0, "update-resources": 0, "update-requirements": 0, "update-support": 0, "no-input": 0, input: 0, "no-isolation": 0, isolation: 0 },
    sub: { package: { outDefault: "dist" }, create: { outDefault: "build" }, build: { outDefault: "build" },
      update: { outDefault: "build" }, run: { outDefault: "build" }, new: { operandOut: "first" },
      convert: { outDefault: "." }, dev: { outDefault: "." } } }),
  pyinstaller: pkTool({ takes: { distpath: 1, workpath: 1, specpath: 1, name: 1, n: 1, icon: 1, i: 1, "add-data": 1, "add-binary": 1, "hidden-import": 1, "collect-all": 1, "collect-submodules": 1, "collect-data": 1, "collect-binaries": 1, "collect-dynamic-libs": 1, "copy-metadata": 1, "recursive-copy-metadata": 1, "exclude-module": 1, onefile: 0, F: 0, onedir: 0, D: 0, windowed: 0, w: 0, console: 0, c: 0, clean: 0, noconfirm: 0, y: 0, "log-level": 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 1, strip: 0, noupx: 0, "upx-dir": 1, "runtime-hook": 1, "runtime-tmpdir": 1, "bootloader-ignore-signals": 0, "disable-windowed-traceback": 0, "target-arch": 1, "codesign-identity": 1, "osx-bundle-identifier": 1, "osx-entitlements-file": 1, "version-file": 1, manifest: 1, resource: 1, "uac-admin": 0, "uac-uiaccess": 0, "win-private-assemblies": 0, "win-no-prefer-redirects": 0, paths: 1, p: 1, "additional-hooks-dir": 1, key: 1, "splash": 1, "contents-directory": 1, "hide-console": 1, "argv-emulation": 0, "no-argv-emulation": 0},
    out: ["distpath", "workpath"], outDefault: "dist", requireOperand: true }),
  cxfreeze: pkTool({ takes: { "target-dir": 1, "target-name": 1, "base-name": 1, icon: 1, "include-modules": 1, "exclude-modules": 1, "include-files": 1, "zip-include-packages": 1, "zip-exclude-packages": 1, "include-msvcr": 0, silent: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, script: 1, init_script: 1, base: 1, target_dir: 1, target_name: 1, compress: 0, optimize: 1, include_path: 1, replace_paths: 1, path: 1, bin_path_includes: 1, bin_path_excludes: 1, bin_includes: 1, bin_excludes: 1, includes: 1, excludes: 1, packages: 1, zip_includes: 1, constants: 1, build_exe: 1, build_msi: 1, bdist_msi: 1, bdist_rpm: 1, bdist_mac: 1, bdist_dmg: 1, bdist_deb: 1, bdist_appimage: 1, bdist_flatpak: 1, bdist_snap: 1, bdist_wheel: 1, bdist_egg: 1, bdist_wininst: 1},
    out: ["target-dir"], outDefault: "build", requireOperand: true }),
  py2applet: pkTool({ takes: { "make-setup": 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, aliases: 1, arch: 1, argv_emulation: 0, background: 0, bdist_base: 1, build_dir: 1, dist_dir: 1, dry_run: 0, emu: 0, exclude: 1, frameworks: 1, graph: 0, iconfile: 1, includes: 1, optimize: 1, packages: 1, plist: 1, resources: 1, semi_standalone: 0, site_packages: 0, strip: 0, use_pythonpath: 0, xref: 0 },
    require: ["make-setup"], flagFiles: { "make-setup": "setup.py" } }),
  nuitka: pkTool({ takes: { "output-dir": 1, "output-filename": 1, "enable-plugin": 1, "include-package": 1, "include-module": 1, "include-data-dir": 1, "include-data-files": 1, "windows-icon-from-ico": 1, "macos-app-icon": 1, "linux-icon": 1, "company-name": 1, "product-name": 1, "file-version": 1, "product-version": 1, "file-description": 1, copyright: 1, trademarks: 1, "assume-yes-for-downloads": 0, "download-cache-dir": 1, "cache-dir": 1, "show-progress": 0, "show-memory": 0, verbose: 0, quiet: 0, help: 0, version: 0, module: 0, package: 1, "python-flag": 1, "python-debug": 0, debug: 0, unstripped: 0, "static-libpython": 1, lto: 1, clang: 0, mingw64: 0, msvc: 1, jobs: 1, "low-memory": 0, experimental: 1, "warn-implicit-exceptions": 0, "warn-unusual-code": 0, "full-compat": 0, "file-reference-choice": 1, "module-parameter": 1, "plugin-parameter": 1, "user-package-configuration-file": 1, "include-plugin-directory": 1, "include-plugin-files": 1, "include-raw-dir": 1, "include-onefile-external-data": 1, "onefile-tempdir-spec": 1, "onefile-child-grace-time": 1, "onefile-no-compression": 0, "onefile-no-dll": 0, "onefile-as-archive": 0, "onefile-windows-splash-screen-image": 1, "macos-create-app-bundle": 0, "macos-target-arch": 1, "macos-sign-identity": 1, "macos-sign-notarization": 0, "macos-app-name": 1, "macos-app-version": 1, "macos-app-mode": 1, "macos-protected-resource": 1, "windows-console-mode": 1, "windows-uac-admin": 0, "windows-uac-uiaccess": 0, "windows-icon-from-exe": 1, "linux-app-name": 1, standalone: 0, onefile: 0, "remove-output": 0, "no-pyi-file": 0, deployment: 0, "no-deployment-flag": 1, "force-stdout-spec": 1, "force-stderr-spec": 1, "python-path": 1, main: 1, run: 0, report: 1, "report-diffable": 0, "report-template": 1, xml: 1, "show-scons": 0, "show-modules": 0, "show-modules-output": 1, "show-source-changes": 0, "show-inclusion": 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
    out: ["output-dir", "output-filename"], outDefault: ".", requireOperand: true }),
  shiv: pkTool({ takes: { o: 1, "output-file": 1, e: 1, "entry-point": 1, p: 1, python: 1, "site-packages": 1, compressed: 0, c: 0, preamble: 1, "build-id": 1, "extend-pythonpath": 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, "console-script": 1, "reproducible": 0, "compile-pyc": 0, "no-compile-pyc": 0, "root": 1, "interpreter": 1, "entry": 1, "output": 1, "site": 1, "packages": 1, "build": 1, "extend": 0},
    out: ["o", "output-file"], require: ["o", "output-file"] }),
  pex: pkTool({ takes: { o: 1, "output-file": 1, e: 1, "entry-point": 1, m: 1, script: 1, python: 1, platform: 1, manylinux: 1, "inherit-path": 1, venv: 0, "venv-dir": 1, "sh-boot": 0, compile: 0, "disable-cache": 0, "cache-dir": 1, "pex-root": 1, tmpdir: 1, jobs: 1, "resolver-version": 1, "index-url": 1, "find-links": 1, requirement: 1, constraints: 1, "only-binary": 1, "no-binary": 1, "prefer-binary": 0, "use-pip-config": 0, "pip-version": 1, "setuptools-version": 1, "wheel-version": 1, "ignore-errors": 0, "no-emit-warnings": 0, "emit-warnings": 0, verbose: 0, quiet: 0, help: 0, version: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, "python-path": 1, "interpreter-constraint": 1, "complete-platform": 1, "local-platform": 1},
    out: ["o", "output-file"], require: ["o", "output-file"] }),
  auditwheel: pkTool({ takes: { w: 1, "wheel-dir": 1, plat: 1, "only-plat": 1, exclude: 1, strip: 0, "no-update-tags": 0, "disable-isa-ext-check": 0, "allow-pure-wheel": 0, verbose: 0, help: 0, version: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, "lib-sdir": 1, "patch": 0, "no-patch": 0, "update-tags": 0, "no-strip": 0},
    sub: { repair: { out: ["w", "wheel-dir"], outDefault: "wheelhouse", requireOperand: true } } }),
  "delocate-wheel": pkTool({ takes: { w: 1, "wheel-dir": 1, L: 1, "lib-path": 1, "require-target-macos-version": 1, "ignore-missing-dependencies": 0, "sanitize-rpaths": 0, v: 0, verbose: 0, help: 0, version: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, "dylibs-only": 0, "no-dylibs-only": 0},
    out: ["w", "wheel-dir"], outDefault: ".", requireOperand: true }),
  delvewheel: pkTool({ takes: { w: 1, "wheel-dir": 1, "add-path": 1, "namespace-pkg-policy": 1, strip: 0, exclude: 1, "no-dll": 0, verbose: 0, help: 0, version: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, "add-dll": 1, "exclude-dll": 1},
    sub: { repair: { out: ["w", "wheel-dir"], outDefault: ".", requireOperand: true } } }),
  wheel: pkTool({ takes: { d: 1, "dest-dir": 1, b: 1, "build-number": 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, "dest": 1, "dir": 1, "build": 1, "number": 1 },
    sub: { pack: { out: ["d", "dest-dir"], outDefault: ".", requireOperand: true },
      unpack: { out: ["d", "dest-dir"], outDefault: ".", requireOperand: true },
      convert: { out: ["d", "dest-dir"], outDefault: ".", requireOperand: true } } }),
  flit: pkTool({ takes: { format: 1, "setup-py": 0, "use-vcs": 0, "no-use-vcs": 0, debug: 0, help: 0, version: 0, verbose: 0, quiet: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, template: 1, author: 1, "author-email": 1, module: 1, "home-page": 1, license: 1, python: 1, "symlink": 0, "deps": 1, "extras": 1, "all": 0, "only-deps": 0, "no-deps": 0, "repository": 1, "repository-url": 1, "username": 1, "password": 1, "config-file": 1},
    sub: { build: { outDefault: "dist" }, init: { outDefault: "pyproject.toml" } } }),
  hatch: pkTool({ takes: { t: 1, target: 1, d: 1, directory: 1, clean: 0, "clean-only": 0, "hooks-only": 0, "no-hooks": 0, debug: 0, verbose: 0, quiet: 0, help: 0, version: 0, template: 1, init: 0, cli: 0, app: 0, feature: 1, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { build: { out: ["d", "directory"], outDefault: "dist" }, new: { operandOut: "first" },
      init: { outDefault: "pyproject.toml" } } }),
  poetry: pkTool({ takes: { f: 1, format: 1, o: 1, output: 1, clean: 0, "local-version": 1, debug: 0, verbose: 0, quiet: 0, help: 0, version: 0, "without-hashes": 0, with: 1, only: 1, dev: 0, extras: 1, "all-extras": 0, "all-groups": 0, "only-root": 0, "no-interaction": 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { build: { out: ["o", "output"], outDefault: "dist" },
      export: { out: ["o", "output"], require: ["o", "output"] },
      new: { operandOut: "first" }, init: { outDefault: "pyproject.toml" } } }),
  pdm: pkTool({ takes: { dest: 1, "no-sdist": 0, "no-wheel": 0, clean: 0, "config-setting": 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, o: 1, output: 1, f: 1, format: 1, "without-hashes": 0, prod: 0, dev: 0, group: 1, "no-default": 0, "no-isolation": 0},
    sub: { build: { out: ["dest"], outDefault: "dist" },
      export: { out: ["o", "output"], require: ["o", "output"] },
      init: { outDefault: "pyproject.toml" }, new: { operandOut: "first" } } }),
  uv: pkTool({ takes: { "out-dir": 1, wheel: 0, sdist: 0, package: 1, "all-packages": 0, "no-sources": 0, "build-constraints": 1, "require-hashes": 0, python: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, o: 1, "output-file": 1, format: 1, "no-hashes": 0, frozen: 0, locked: 0, "no-dev": 0, "only-dev": 0, group: 1, extra: 1, "all-extras": 0, "all-groups": 0, "no-default-groups": 0, "no-emit-project": 0, "no-emit-workspace": 0, "no-emit-package": 1, seed: 0, "system-site-packages": 0, relocatable: 0, clear: 0, "allow-existing": 0, prompt: 1},
    sub: { build: { out: ["out-dir"], outDefault: "dist" },
      export: { out: ["o", "output-file"], require: ["o", "output-file"] },
      init: { operandOut: "first", outDefault: "." },
      venv: { operandOut: "first", outDefault: ".venv" } } }),
  maturin: pkMaturin,
  gem: pkTool({ takes: { output: 1, strict: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, target: 1, build: 1, add: 1, remove: 1, directory: 1, from: 1, to: 1},
    sub: { build: { out: ["output"], outDefault: ".", requireOperand: true },
      unpack: { out: ["target"], outDefault: ".", requireOperand: true },
      cert: { flagFiles: { build: ["gem-public_cert.pem", "gem-private_key.pem"] } },
      generate_index: { out: ["directory"], outDefault: "." },
      mirror: { out: ["to"], require: ["to"] } } }),
  bundle: pkTool({ takes: { all: 0, "all-platforms": 0, path: 1, "no-install": 0, "cache-path": 1, gemfile: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, exe: 0, ext: 0, ci: 1, mit: 0, coc: 0, changelog: 0, linter: 1},
    sub: { package: { out: ["path"], outDefault: "vendor/cache" },
      init: { outDefault: "Gemfile" }, gem: { operandOut: "first" } } }),
  rake: pkRake,
  choco: pkTool({ takes: { outputdirectory: 1, version: 1, debug: 0, verbose: 0, trace: 0, "limit-output": 0, "no-progress": 0, "accept-license": 0, yes: 0, force: 0, help: 0, template: 1, maintainer: 1, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, quiet: 0},
    sub: { pack: { out: ["outputdirectory"], outDefault: ".", requireOperand: true, asking: false },
      export: { operandOut: "first", outDefault: "packages.config" },
      new: { out: ["outputdirectory"], operandOut: "first", operandUnlessOut: true } } }),
  nuget: pkTool({ takes: { OutputDirectory: 1, Version: 1, Symbols: 0, SymbolPackageFormat: 1, Build: 0, Tool: 0, Exclude: 1, ExcludeEmptyDirectories: 0, Properties: 1, MinClientVersion: 1, NoPackageAnalysis: 0, NoDefaultExcludes: 0, Verbosity: 1, NonInteractive: 0, ForceEnglishOutput: 0, Help: 0, CertificatePath: 1, CertificatePassword: 1, Timestamper: 1, TimestamperPassword: 1, HashAlgorithm: 1, TimestampHashAlgorithm: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { pack: { out: ["OutputDirectory"], outDefault: ".", requireOperand: true, asking: false },
      spec: { operandOut: "first", operandSuffix: ".nuspec", outDefault: "Package.nuspec" },
      init: { operandOut: "second" }, mirror: { operandOut: "second" },
      sign: { operandOut: "first" } } }),
  dotnet: pkDotnet,
  paket: pkTool({ takes: { output: 1, version: 1, template: 1, "build-config": 1, "build-platform": 1, "minimum-from-lock-file": 0, "lock-dependencies": 0, "include-referenced-projects": 0, symbols: 0, help: 0, framework: 1, type: 1, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { pack: { out: ["output"], outDefault: ".", asking: false },
      init: { outDefault: "paket.dependencies" },
      "convert-from-nuget": { outDefault: "paket.dependencies" },
      "generate-load-scripts": { out: ["output"], outDefault: ".paket/load" } } }),
  cargo: pkCargo,
  "cargo-deb": pkTool({ takes: { output: 1, target: 1, "manifest-path": 1, install: 0, "no-build": 0, "no-strip": 0, "separate-debug-symbols": 0, dbgsym: 0, fast: 0, verbose: 0, quiet: 0, help: 0, version: 0, package: 1, p: 1, features: 1, "all-features": 0, "no-default-features": 0, profile: 1, release: 0, debug: 0, strip: 0, compress: 1, compression: 1, maintainer: 1, description: 1, license: 1, homepage: 1, repository: 1, documentation: 1, keywords: 1, categories: 1, readme: 1, authors: 1, edition: 1, "rust-version": 1, build: 1, links: 1, exclude: 1, include: 1, publish: 1, workspace: 0, "default-members": 1, members: 1, "exclude-members": 1, resolver: 1, dependencies: 1, "dev-dependencies": 1, "build-dependencies": 1, patch: 1, replace: 1, source: 1, registry: 1, registries: 1, "credential-provider": 1, http: 1, net: 1, term: 1, doc: 1, alias: 1, env: 1, paths: 1, unstable: 1, "future-incompat-report": 0, offline: 0, frozen: 0, locked: 0, color: 1, config: 1, "target-dir": 1, trace: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    out: ["output"], outDefault: "target/debian" }),
  "cargo-rpm": pkTool({ takes: { output: 1, target: 1, "manifest-path": 1, verbose: 0, quiet: 0, help: 0, version: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { build: { out: ["output"], outDefault: "target/release/rpmbuild" }, init: { outDefault: ".rpm" } } }),
  "cargo-wix": pkTool({ takes: { output: 1, "install-version": 1, license: 1, banner: 1, dialog: 1, icon: 1, eula: 1, target: 1, "manifest-path": 1, nocapture: 0, verbose: 0, quiet: 0, help: 0, version: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    out: ["output"], outDefault: "target/wix", allowNoSub: true,
    silentSubs: ["print", "purge", "clean", "help", "version"],
    sub: { init: { out: [], outDefault: "wix/main.wxs" }, create: {} } }),
  "cargo-bundle": pkTool({ takes: { format: 1, output: 1, target: 1, "manifest-path": 1, release: 0, debug: 0, verbose: 0, quiet: 0, help: 0, version: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    out: ["output"], outDefault: "target/release/bundle" }),
  "cargo-dist": pkTool({ takes: { artifacts: 1, target: 1, "output-format": 1, ci: 1, tag: 1, "allow-dirty": 0, verbose: 0, quiet: 0, help: 0, version: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, output: 1},
    sub: { build: { outDefault: "target/distrib" }, init: { outDefault: "dist-workspace.toml" },
      generate: { outDefault: ".github/workflows" }, manifest: { out: ["output"], require: ["output"] } } }),
  tauri: pkTauri,
  "electron-builder": pkElectronBuilder,
  "electron-packager": pkTool({ takes: { platform: 1, arch: 1, out: 1, overwrite: 0, asar: 0, icon: 1, "app-version": 1, "build-version": 1, "electron-version": 1, ignore: 1, prune: 0, quiet: 0, help: 0, version: 0, all: 0, "download.cacheRoot": 1, "osx-sign": 0, "osx-notarize": 0, win32metadata: 1, protocol: 1, "protocol-name": 1, verbose: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    out: ["out"], outDefault: ".", requireOperand: true }),
  "electron-forge": pkTool({ takes: { platform: 1, arch: 1, "out-dir": 1, targets: 1, "skip-package": 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { package: { out: ["out-dir"], outDefault: "out" }, make: { out: ["out-dir"], outDefault: "out" },
      init: { operandOut: "first" }, import: { outDefault: "." } } }),
  nwbuild: pkTool({ takes: { mode: 1, flavor: 1, platform: 1, arch: 1, outDir: 1, cacheDir: 1, downloadUrl: 1, manifestUrl: 1, version: 1, glob: 1, managedManifest: 1, help: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    out: ["outDir"], outDefault: "out", requireValues: { mode: ["build"] }, asking: false }),
  neu: pkTool({ takes: { release: 0, "copy-storage": 0, "embed-resources": 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, template: 1},
    sub: { build: { outDefault: "dist" }, create: { operandOut: "first" } } }),
  cap: pkTool({ takes: { configuration: 1, flavor: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { add: { operandOut: "first" }, init: { outDefault: "capacitor.config.ts" },
      sync: { operandOut: "first", outDefault: "." }, copy: { operandOut: "first", outDefault: "." },
      update: { operandOut: "first", outDefault: "." }, build: { operandOut: "first", outDefault: "." },
      migrate: { outDefault: "." } } }),
  capacitor: pkTool({ takes: { configuration: 1, flavor: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { add: { operandOut: "first" }, init: { outDefault: "capacitor.config.ts" },
      sync: { operandOut: "first", outDefault: "." }, copy: { operandOut: "first", outDefault: "." },
      update: { operandOut: "first", outDefault: "." }, build: { operandOut: "first", outDefault: "." },
      migrate: { outDefault: "." } } }),
  cordova: pkTool({ takes: { template: 1, id: 1, name: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, release: 0, device: 0, emulator: 0, buildConfig: 1, packageType: 1},
    sub: { create: { operandOut: "first" }, build: { outDefault: "platforms" },
      prepare: { outDefault: "platforms" }, compile: { outDefault: "platforms" },
      platform: { outDefault: "platforms" }, plugin: { outDefault: "plugins" } } }),
  ionic: pkIonic,
  expo: pkTool({ takes: { "output-dir": 1, platform: 1, dev: 1, minify: 0, clear: 0, "dump-assetmap": 0, "dump-sourcemap": 0, "source-maps": 1, "max-workers": 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, clean: 0, "no-install": 0, template: 1, "bundle-output": 1, "assets-dest": 1, "entry-file": 1, "sourcemap-output": 1, config: 1, "reset-cache": 0, transformer: 1},
    sub: { export: { out: ["output-dir"], outDefault: "dist" },
      prebuild: { outDefault: "." },
      "export:embed": { out: ["bundle-output", "assets-dest", "sourcemap-output"], require: ["bundle-output"] },
      "export:web": { out: ["output-dir"], outDefault: "web-build" },
      customize: { outDefault: "." }, init: { operandOut: "first" }, create: { operandOut: "first" },
      "run:ios": { outDefault: "ios" }, "run:android": { outDefault: "android" } } }),
  "create-expo-app": pkTool({ takes: { template: 1, yes: 0, "no-install": 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    operandOut: "first", requireOperand: true }),
  "react-native": pkTool({ takes: { "entry-file": 1, platform: 1, dev: 1, "bundle-output": 1, "assets-dest": 1, "sourcemap-output": 1, minify: 0, "reset-cache": 0, transformer: 1, config: 1, "max-workers": 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, mode: 1, scheme: 1, configuration: 1},
    sub: { bundle: { out: ["bundle-output", "assets-dest", "sourcemap-output"], require: ["bundle-output"] },
      "build-ios": { outDefault: "ios/build" }, "build-android": { outDefault: "android/app/build" },
      init: { operandOut: "first" }, codegen: { outDefault: "." }, upgrade: { outDefault: "." },
      link: { outDefault: "." }, unlink: { outDefault: "." } } }),
  eas: pkEas,
  fastlane: pkFastlane,
  nexe: pkTool({ takes: { o: 1, output: 1, t: 1, target: 1, b: 1, build: 0, python: 1, make: 1, configure: 1, clean: 0, verbose: 0, help: 0, version: 0, input: 1, i: 1, resource: 1, r: 1, snapshot: 1, flags: 1, vcvars: 1, temp: 1, "source-url": 1, source: 1, enableNodeCli: 0, ico: 1, rc: 1, info: 1, debug: 0, quiet: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0},
    out: ["o", "output"], outDefault: "." }),
  caxa: pkTool({ takes: { input: 1, i: 1, output: 1, o: 1, command: 1, exclude: 1, "no-include-node": 0, stub: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    out: ["output", "o"], require: ["output", "o"] }),
  postject: pkTool({ takes: { "sentinel-fuse": 1, "macho-segment-name": 1, overwrite: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    operandOut: "first", requireOperand: true }),
  "scala-cli": pkTool({ takes: { o: 1, output: 1, assembly: 0, standalone: 0, native: 0, "native-image": 0, js: 0, power: 0, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0, mill: 0, sbt: 0, json: 0},
    sub: { package: { out: ["o", "output"], require: ["o", "output"] },
      doc: { out: ["output"], outDefault: "docs" },
      export: { out: ["output"], outDefault: "." },
      "setup-ide": { outDefault: ".bsp" } } }),
  coursier: pkTool({ takes: { o: 1, output: 1, standalone: 0, assembly: 0, preamble: 1, "java-opt": 1, property: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { bootstrap: { out: ["o", "output"], require: ["o", "output"], requireOperand: true } } }),
  cs: pkTool({ takes: { o: 1, output: 1, standalone: 0, assembly: 0, preamble: 1, "java-opt": 1, property: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0},
    sub: { bootstrap: { out: ["o", "output"], require: ["o", "output"], requireOperand: true } } }),
};

const PK_MODULES: Record<string, string> = {
  PyInstaller: "pyinstaller", briefcase: "briefcase", nuitka: "nuitka", shiv: "shiv",
  pex: "pex", constructor: "constructor", flit: "flit", hatch: "hatch", poetry: "poetry",
  pdm: "pdm", uv: "uv", maturin: "maturin", wheel: "wheel", auditwheel: "auditwheel",
  delvewheel: "delvewheel", cxfreeze: "cxfreeze", py2applet: "py2applet",
};

const PK_SCOPED: Record<string, string> = {
  "@electron/packager": "electron-packager", "@electron-forge/cli": "electron-forge",
  "@tauri-apps/cli": "tauri", "@capacitor/cli": "cap", "@ionic/cli": "ionic",
  "@expo/cli": "expo", "@react-native-community/cli": "react-native",
};

function pkName(verb: string): string {
  const scoped = Object.keys(PK_SCOPED).find((name) => verb === name || verb.startsWith(`${name}@`));
  if (scoped) return PK_SCOPED[scoped]!;
  const base = pkBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function installerWrites(words: string[]): string[] {
  const command = pkCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m") {
    const module = command[2] ?? "";
    if (module === "zipapp") {
      return pkTool({ takes: { o: 1, output: 1, p: 1, python: 1, c: 0, compressed: 0, m: 1, main: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
        out: ["o", "output"], require: ["o", "output"] })(command.slice(3));
    }
    if (module === "installer") {
      return pkTool({ takes: { destdir: 1, "compile-bytecode": 0, "no-compile-bytecode": 0, "overwrite-existing": 0, scheme: 1, prefix: 1, scripts: 1, data: 1, purelib: 1, platlib: 1, headers: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
        out: ["destdir"], require: ["destdir"] })(command.slice(3));
    }
    if (module === "build") {
      return pkTool({ takes: { outdir: 1, o: 1, wheel: 0, w: 0, sdist: 0, s: 0, "no-isolation": 0, n: 0, "skip-dependency-check": 0, x: 0, installer: 1, "config-setting": 1, C: 1, help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0, profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 },
        out: ["outdir", "o"], outDefault: "dist" })(command.slice(3));
    }
    if (Object.hasOwn(PK_MODULES, module)) {
      return PK_TOOLS[PK_MODULES[module]!]!(command.slice(3));
    }
    return [];
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = pkName(command[at]!);
      const tool = Object.hasOwn(PK_TOOLS, name) ? PK_TOOLS[name]! : undefined;
      if (tool) return pkTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  if (command[0] === "xcrun" && command[1] !== undefined) {
    const name = pkName(command[1]);
    const tool = Object.hasOwn(PK_TOOLS, name) ? PK_TOOLS[name]! : undefined;
    if (tool) return pkTargets(tool(command.slice(2)));
    return [];
  }
  const name = pkName(command[0] ?? "");
  const tool = Object.hasOwn(PK_TOOLS, name) ? PK_TOOLS[name]! : undefined;
  return pkTargets(tool ? tool(command.slice(1)) : []);
}


/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...installerWrites(words)]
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
