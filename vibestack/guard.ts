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

interface PmScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function pmScan(args: string[], takes: Recopm<string, number> = {}): PmScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const recopm = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  const countOf = (name: string) => (Object.hasOwn(takes, name) ? takes[name] : undefined);
  const valueLike = (wopm: string | undefined) => wopm !== undefined && (!wopm.startsWith("-") || /^-\d/.test(wopm) || wopm === "-");
  const consume = (name: string, count: number, at: number): number => {
    if (count === -1) {
      let taken = 0;
      while (valueLike(args[at + 1])) { recopm(name, args[++at]!); taken++; }
      if (taken === 0) recopm(name, "");
      return at;
    }
    if (args[at + 1] === undefined) recopm(name, "");
    for (let n = 0; n < count && args[at + 1] !== undefined; n++) recopm(name, args[++at]!);
    return at;
  };
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const wopm = args[at]!;
    if (optionsEnded || wopm === "-" || !wopm.startsWith("-") && !wopm.startsWith("+")
      || (/^-\d/.test(wopm) && countOf(wopm[1]!) === undefined && countOf(wopm.slice(1).split("=")[0]!) === undefined)) { operands.push(wopm); continue; }
    if (wopm === "--") { optionsEnded = true; continue; }
    if (wopm.startsWith("+")) {
      const body = wopm.slice(1), eq = body.indexOf("=");
      const name = eq === -1 ? body.split("+")[0]! : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0 && eq !== -1 && /^(?:false|0|no|off|none)$/i.test(body.slice(eq + 1))) recopm(name, body.slice(eq + 1));
      else if (count === 0) flags.add(name);
      else if (eq !== -1) recopm(name, body.slice(eq + 1));
      else if (body.includes("+")) recopm(name, body.slice(body.indexOf("+") + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const candidate = wopm.slice(wopm.startsWith("--") ? 2 : 1).split(/[:=]/)[0]!;
    if (wopm.startsWith("--") || (wopm.length > 2 && countOf(candidate) !== undefined)) {
      const body = wopm.slice(wopm.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name) ?? countOf(candidate);
      if (count === 0 && eq !== -1 && /^(?:false|0|no|off|none)$/i.test(body.slice(eq + 1))) recopm(name, body.slice(eq + 1));
      else if (count === 0) flags.add(name);
      else if (eq !== -1) recopm(name, body.slice(eq + 1));
      else if (body.includes(":") && countOf(candidate) !== undefined) recopm(candidate, body.slice(body.indexOf(":") + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const letters = wopm.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = countOf(letter);
      if (count === undefined || count === 0) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached && !attached.startsWith(":")) recopm(letter, attached);
      else at = consume(attached ? letter + attached : letter, count, at);
      break;
    }
  }
  return { operands, options, flags };
}

function pmCommand(wopms: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = wopms[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
      let next = at + 1;
      const values = new Set(["--filter", "-F", "--filter-prod", "-C", "--dir", "--prefix", "--workspace", "--cwd", "--package", "-p", "--call", "-c", "--registry", "--userconfig", "--node-options"]);
      for (; wopms[next]?.startsWith("-"); next++) if (values.has(wopms[next]!.split("=")[0]!)) next++;
      if (/^(?:exec|dlx|x)$/.test(wopms[next] ?? "")) { at = next + 1; continue; }
      if (/^(?:npx|pnpx|bunx|yarn)$/.test(verb) && wopms[next] !== undefined && !/^(?:run|run-script)$/.test(wopms[next]!)) { at = next; continue; }
      break;
    }
    if (verb === "bun" && wopms[at + 1] === "x") { at += 2; continue; }
    if (verb === "deno" && wopms[at + 1] === "x") { at += 2; continue; }
    if (/^(?:uv|pipx|poetry|hatch|pdm)$/.test(verb) && wopms[at + 1] === "run") {
      at += 2;
      const values = new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]);
      for (; wopms[at]?.startsWith("-"); at++) if (values.has(wopms[at]!.split("=")[0]!)) at++;
      continue;
    }
    if ((verb === "uv" && wopms[at + 1] === "tool" && wopms[at + 2] === "run")
      || (verb === "pipx" && wopms[at + 1] === "run")) {
      at += verb === "uv" ? 3 : 2;
      const values = new Set(["--with", "--python", "--package", "--from", "--spec", "--index-url", "--pip-args"]);
      for (; wopms[at]?.startsWith("-"); at++) if (values.has(wopms[at]!.split("=")[0]!)) at++;
      continue;
    }
    if (verb === "uvx") {
      at++;
      const values = new Set(["--from", "--with", "--python", "--package", "--index-url"]);
      for (; wopms[at]?.startsWith("-"); at++) if (values.has(wopms[at]!.split("=")[0]!)) at++;
      continue;
    }
    if (/^(?:conda|micromamba|mamba)$/.test(verb) && wopms[at + 1] === "run") {
      at += 2;
      const values = new Set(["-n", "--name", "-p", "--prefix", "--cwd"]);
      for (; wopms[at]?.startsWith("-"); at++) if (values.has(wopms[at]!.split("=")[0]!)) at++;
      continue;
    }
    if (verb === "bundle" && wopms[at + 1] === "exec") { at += 2; continue; }
    if (verb === "stdbuf") {
      at++;
      const values = new Set(["-i", "--input", "-o", "--output", "-e", "--error"]);
      for (; wopms[at]?.startsWith("-"); at++) {
        const wopm = wopms[at]!;
        if (wopm === "--") { at++; break; }
        if (!wopm.includes("=") && values.has(wopm)) at++;
      }
      continue;
    }
    if (verb === "timeout") {
      at++;
      const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
      for (; wopms[at]?.startsWith("-"); at++) {
        const wopm = wopms[at]!;
        if (wopm === "--") { at++; break; }
        if (!wopm.includes("=") && values.has(wopm)) at++;
      }
      if (/^[\d.]+[smhd]?$/.test(wopms[at] ?? "")) at++;
      continue;
    }
    break;
  }
  const rest = wopms.slice(at);
  if (rest[0]?.includes("/") && !rest[0].startsWith("@")) rest[0] = path.basename(rest[0]);
  if (/^(?:busybox|toybox|coreutils)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return [path.basename(rest[1]), ...rest.slice(2)];
  }
  return rest;
}

const pmNamed = ({ options }: PmScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function pmLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const pmTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(pmLocal).filter((target): target is string => target !== undefined))];

const pmAsking = (scan: PmScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const pmAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const pmBase = (file: string) => file.split("/").at(-1) ?? file;

const pmPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

const pmDirOf = (file: string) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) || "/" : ".";

interface PmSpec {
  takes?: Recopm<string, number>;
  sub?: Recopm<string, PmSpec>;
  allowNoSub?: boolean;
  silent?: string[];
  silentValues?: Recopm<string, string[]>;
  require?: string[];
  requireValues?: Recopm<string, string[]>;
  out?: string[];
  outDefault?: string;
  operandOut?: "first" | "second" | "last" | "all" | "none";
  operandUnlessOut?: boolean;
  operandSuffix?: string;
  operandReplace?: [RegExp, string];
  flagFiles?: Recopm<string, string | string[]>;
  stopAtDashDash?: boolean;
  afterDashDashSilent?: string[];
  requireOperand?: boolean;
  asking?: boolean;
  silentSubs?: string[];
}

const pmFlag = (scan: PmScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const pmValue = (scan: PmScan, values: Recopm<string, string[]> | undefined) =>
  Object.entries(values ?? {}).some(([name, wanted]) =>
    (scan.options.get(name) ?? []).some((value) => wanted.includes(value)));

const PM_COMMON: Recopm<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0, trace: 0,
  profile: 0, benchmark: 0, test: 0, check: 0, list: 0, info: 0 };

const pmTool = (spec: PmSpec) => (args: string[]): string[] => {
  const asking = spec.asking !== false;
  if (asking && pmAskingFirst(args)) return [];
  const dashDash = args.indexOf("--");
  if (dashDash !== -1 && (spec.afterDashDashSilent ?? []).some((wopm) => args.slice(dashDash + 1).includes(wopm))) return [];
  const scan = pmScan(spec.stopAtDashDash && dashDash !== -1 ? args.slice(0, dashDash) : args, { ...PM_COMMON, ...(spec.takes ?? {}) });
  if (asking && pmAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => pmFlag(scan, name))) return [];
  if (pmValue(scan, active.silentValues)) return [];
  const required = active.require === undefined && active.requireValues === undefined
    || (active.require ?? []).some((name) => pmFlag(scan, name) || pmNamed(scan, name).some(Boolean))
    || pmValue(scan, active.requireValues);
  if (!required) return [];
  if (active.requireOperand && operands.length === 0) return [];
  const out = pmNamed(scan, ...(active.out ?? [])).filter(Boolean);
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
    .filter(([name]) => pmFlag(scan, name))
    .flatMap(([, file]) => Array.isArray(file) ? file : [file]);
  const files = [...out, ...operandFiles, ...flagFiles];
  const resolved = pmTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return pmTargets([active.outDefault]);
  return resolved;
};

const pmNotmuch = (args: string[]): string[] => {
  if (pmAskingFirst(args)) return [];
  const scan = pmScan(args, { ...PM_COMMON, config: 1, output: 1, format: 1, gzip: 0, folder: 1,
    "create-folder": 0, tags: 1, batch: 0, input: 1, exclude: 0, "entire-thread": 0, duplicate: 1,
    part: 1, body: 0, html: 0, decrypt: 0, verify: 0, sort: 1, limit: 1, offset: 1, include: 1 });
  if (pmAsking(scan)) return [];
  const sub = scan.operands[0];
  if (sub === "dump") return pmTargets(pmNamed(scan, "output"));
  if (sub === "config" && /^(?:get|list)$/.test(scan.operands[1] ?? "")) return [];
  if (sub === "new" || sub === "tag" || sub === "insert" || sub === "restore" || sub === "compact"
    || sub === "reindex" || sub === "setup" || sub === "config" || sub === "properties") return pmTargets(["."]);
  return [];
};

const pmHimalaya = (args: string[]): string[] => {
  if (pmAskingFirst(args)) return [];
  const scan = pmScan(args, { ...PM_COMMON, config: 1, output: 1, account: 1, path: 1, dir: 1,
    "downloads-dir": 1, d: 1, full: 0, folder: 1, mailbox: 1, from: 1, to: 1, subject: 1, body: 1,
    template: 1, signature: 1, quiet: 0, debug: 0, trace: 0 });
  if (pmAsking(scan)) return [];
  const [noun, verb] = scan.operands;
  if (noun === "message" && (verb === "save" || verb === "export")) return pmTargets(pmNamed(scan, "path", "d"));
  if (noun === "attachment" && verb === "download") {
    const named = pmNamed(scan, "dir", "path", "downloads-dir");
    return named.length ? pmTargets(named) : pmTargets(["."]);
  }
  if (noun === "account" && verb === "configure") {
    const named = pmNamed(scan, "config");
    return named.length ? pmTargets(named) : pmTargets(["."]);
  }
  return [];
};

const pmDoveadm = (args: string[]): string[] => {
  if (pmAskingFirst(args)) return [];
  const scan = pmScan(args, { ...PM_COMMON, u: 1, F: 1, S: 1, m: 1, g: 1, n: 1, x: 1, a: 1, s: 1,
    T: 1, t: 1, e: 1, O: 1, I: 1, p: 1, r: 1, c: 1, config: 1, socket: 1, user: 1, mailbox: 1 });
  if (pmAsking(scan)) return [];
  const sub = scan.operands[0];
  const dest = (value: string | undefined) => {
    if (value === undefined || /^(?:remote|imapc|pop3c):/.test(value)) return [];
    return pmTargets([value.replace(/^(?:maildir|mdbox|mbox|sdbox|dbox):/, "")]);
  };
  if (sub === "backup" || sub === "sync") return dest(scan.operands.at(-1));
  if (sub === "export") return dest(scan.operands[1]);
  if (sub === "import") return dest(scan.operands[2]);
  if (sub === "expunge" || sub === "move" || sub === "copy" || sub === "save" || sub === "flags"
    || sub === "mailbox" || sub === "subscribe" || sub === "unsubscribe" || sub === "purge"
    || sub === "index" || sub === "force-resync" || sub === "deduplicate" || sub === "altmove") return pmTargets(["."]);
  return [];
};

const pmTask = (args: string[]): string[] => {
  if (pmAskingFirst(args)) return [];
  const scan = pmScan(args, { ...PM_COMMON, rc: 1, data: 1 });
  if (pmAsking(scan)) return [];
  const writing = ["add", "modify", "done", "delete", "import", "annotate", "denotate", "start",
    "stop", "undo", "sync", "config", "context", "duplicate", "append", "prepend", "log", "edit"];
  if (!scan.operands.some((word) => writing.includes(word))) return [];
  const location = scan.operands.find((word) => word.startsWith("rc.data.location="));
  return pmTargets([location ? location.slice("rc.data.location=".length) : "."]);
};

const pmJrnl = (args: string[]): string[] => {
  if (pmAskingFirst(args)) return [];
  const scan = pmScan(args, { ...PM_COMMON, export: 1, import: 1, "config-file": 1, config: 1,
    format: 1, list: 0, l: 0, search: 1, edit: 0, delete: 0, encrypt: 0, decrypt: 0, diagnose: 0,
    "on": 1, "from": 1, "to": 1, "starred": 0, "tagged": 1, "contains": 1, "short": 0, "and": 1 });
  if (pmAsking(scan)) return [];
  if (scan.flags.has("list") || scan.flags.has("l") || scan.flags.has("diagnose")
    || pmNamed(scan, "search").length) return [];
  const exported = pmNamed(scan, "export");
  if (exported.length) return pmTargets(exported);
  return pmTargets(["."]);
};

const pmSignal = (args: string[]): string[] => {
  if (pmAskingFirst(args)) return [];
  const scan = pmScan(args, { ...PM_COMMON, a: 1, account: 1, c: 1, config: 1, d: 1, "data-dir": 1,
    o: 1, output: 1, m: 1, message: 1, group: 1, recipient: 1, attachment: 1, name: 1, avatar: 1,
    timeout: 1, t: 1, "ignore-attachments": 0, "ignore-stories": 0, "ignore-avatars": 0,
    "ignore-stickers": 0, "send-read-receipts": 0, "no-receive-stdout": 0, socket: 1, tcp: 1,
    http: 1, dbus: 0, "dbus-system": 0, id: 1, voice: 0, captcha: 1, pin: 1, uri: 1 });
  if (pmAsking(scan)) return [];
  const writing = ["receive", "register", "verify", "link", "daemon", "updateAccount",
    "updateProfile", "updateContact", "updateGroup", "createGroup", "joinGroup", "leaveGroup",
    "removeContact", "block", "unblock", "setPin", "removePin", "unregister",
    "deleteLocalAccountData", "getAttachment", "getAvatar", "getSticker", "sendReceipt",
    "sendSyncRequest", "trust", "removeDevice", "addDevice", "updateDevice", "quitGroup",
    "sendContacts", "sendMessageRequestResponse"];
  if (!writing.includes(scan.operands[0] ?? "")) return [];
  const named = pmNamed(scan, "data-dir", "config");
  return named.length ? pmTargets(named) : pmTargets(["."]);
};

const pmMutt = () => pmTool({ takes: { f: 1, file: 1, F: 1, config: 1, e: 1, a: 1, attach: 1, s: 1,
    subject: 1, c: 1, cc: 1, b: 1, bcc: 1, H: 1, draft: 1, i: 1, include: 1, l: 1, logfile: 1,
    log: 1, D: 0, "dump-config": 0, R: 0, readonly: 0, z: 0, Z: 0 },
  out: ["f", "file", "l", "logfile"], require: ["f", "file", "l", "logfile"],
  silent: ["D", "dump-config"] });

const pmMailx = () => pmTool({ takes: { f: 1, file: 1, s: 1, subject: 1, a: 1, attach: 1, c: 1,
    b: 1, r: 1, from: 1, H: 0, e: 0, q: 1, S: 1, T: 1 },
  out: ["f", "file"], require: ["f", "file"], silent: ["H", "e"] });

const pmPostmap = () => pmTool({ takes: { q: 1, query: 1, s: 0, dump: 0, c: 1, config: 1, o: 1,
    p: 0, v: 0, w: 0, m: 0, N: 0 },
  operandOut: "first", operandSuffix: ".db", operandReplace: [/^(?:hash|btree|dbm):/, ""],
  requireOperand: true, silent: ["q", "query", "s", "dump"] });

const pmHere = (takes: Record<string, number> = {}, extra: PmSpec = {}) =>
  pmTool({ takes, outDefault: ".", ...extra });

const PM_TOOLS: Record<string, (args: string[]) => string[]> = {
  mbsync: pmTool({ takes: { c: 1, config: 1, C: 1, channel: 1, g: 1, group: 1, l: 0, list: 0,
      a: 0, all: 0, D: 0, debug: 0, q: 0, quiet: 0, verbose: 0, n: 0, "dry-run": 0 },
    silent: ["l", "list", "n", "dry-run"], outDefault: "." }),
  offlineimap: pmTool({ takes: { c: 1, C: 1, a: 1, account: 1, u: 1, interface: 1, o: 0,
      quick: 0, "dry-run": 0, P: 1, k: 1, l: 1, logfile: 1 },
    silent: ["dry-run"], out: ["logfile", "l"], outDefault: "." }),
  getmail: pmTool({ takes: { r: 1, rcfile: 1, g: 1, getmaildir: 1, dump: 0, "dump-config": 0,
      v: 0, q: 0 },
    silent: ["dump", "dump-config"], out: ["g", "getmaildir"], outDefault: "." }),
  fetchmail: pmTool({ takes: { f: 1, fetchmailrc: 1, check: 0, c: 0, configdump: 0, k: 0,
      keep: 0, a: 0, all: 0, u: 1, user: 1, p: 1, proto: 1, S: 1, smtphost: 1, mda: 1, idfile: 1 },
    silent: ["check", "c", "configdump"], out: ["idfile"], outDefault: "." }),
  imapsync: pmTool({ takes: { host1: 1, user1: 1, password1: 1, host2: 1, user2: 1, password2: 1,
      logfile: 1, logdir: 1, dry: 0, justlogin: 0, justfolders: 0, justconnect: 0, folder: 1,
      exclude: 1, timeout: 1, port1: 1, port2: 1, ssl1: 0, ssl2: 0, delete2: 0, expunge: 0 },
    silent: ["dry", "justlogin", "justfolders", "justconnect"],
    out: ["logfile", "logdir"], outDefault: "LOG_imapsync" }),
  imapfilter: pmTool({ takes: { c: 1, config: 1, e: 1, execute: 1, n: 0, "dry-run": 0, v: 0 },
    silent: ["n", "dry-run"], outDefault: "." }),
  gmi: pmTool({ takes: { C: 1, repository: 1, quiet: 0, verbose: 0 }, out: ["C", "repository"],
    sub: { sync: { outDefault: "." }, pull: { outDefault: "." }, push: { outDefault: "." },
      init: { operandOut: "first", outDefault: "." }, set: { outDefault: "." },
      send: { outDefault: "." } },
    silentSubs: ["get", "search", "version", "help"] }),
  notmuch: pmNotmuch,
  mu: pmTool({ takes: { maildir: 1, muhome: 1, "target-dir": 1, targetdir: 1, format: 1,
      fields: 1, sortfield: 1, maxnum: 1, quiet: 0, nocolor: 0, debug: 0, personal: 0, after: 1,
      flags: 1, rename: 0, update: 0, "allow-rename": 0, bookmarks: 1 },
    sub: { index: { out: ["maildir", "muhome"], outDefault: "." },
      init: { out: ["maildir", "muhome"], outDefault: "." },
      extract: { out: ["target-dir", "targetdir"], require: ["target-dir", "targetdir"] },
      mkdir: { operandOut: "first" }, move: { operandOut: "second" },
      server: { outDefault: "." } },
    silentSubs: ["find", "cfind", "verify", "info", "help", "version"] }),
  afew: pmTool({ takes: { C: 1, config: 1, m: 0, "move-mails": 0, t: 0, tag: 0,
      "update-reference": 0, "update-folder-list": 0, "all-folders": 0, v: 0 },
    require: ["m", "move-mails", "t", "tag", "update-reference", "update-folder-list"],
    outDefault: "." }),
  doveadm: pmDoveadm,
  sievec: pmTool({ takes: { c: 1, config: 1, d: 0, dump: 0 }, operandOut: "second",
    requireOperand: true, silent: ["d", "dump"] }),
  "sieve-filter": pmTool({ takes: { c: 1, config: 1, u: 1, user: 1, m: 1, mailbox: 1, W: 0,
      e: 0, execute: 0, v: 0 },
    requireOperand: true, outDefault: "." }),
  maildirmake: pmTool({ takes: { f: 1, S: 0, s: 1, q: 1, "add-maildir": 0 },
    operandOut: "last", requireOperand: true }),
  procmail: pmHere({ m: 0, o: 0, t: 0, f: 1, a: 1, p: 0 }),
  maildrop: pmHere({ d: 1, V: 1, M: 1, A: 1, w: 1, m: 0 }),
  fdm: pmTool({ takes: { f: 1, config: 1, a: 1, account: 1, n: 0, "dry-run": 0, l: 0, list: 0,
      v: 0, q: 0 },
    silent: ["n", "dry-run", "l", "list"], requireOperand: true, outDefault: "." }),
  msmtp: pmTool({ takes: { file: 1, C: 1, account: 1, a: 1, logfile: 1, log: 1, serverinfo: 0,
      pretend: 0, configure: 0, t: 0, "read-recipients": 0, f: 1, from: 1 },
    silent: ["serverinfo", "pretend"], out: ["logfile"], require: ["logfile"] }),
  msmtpq: pmTool({ takes: { r: 0, run: 0, p: 0, purge: 0, d: 0, delete: 0, l: 0, list: 0 },
    silent: ["l", "list"], require: ["r", "run", "p", "purge", "d", "delete"], outDefault: "." }),
  postmap: pmPostmap(),
  postalias: pmPostmap(),
  newaliases: pmHere({ c: 1, config: 1, v: 0 }),
  postsuper: pmTool({ takes: { d: 1, delete: 1, h: 1, hold: 1, H: 1, release: 1, r: 1,
      requeue: 1, s: 0, p: 0, purge: 0, c: 1, config: 1 },
    silent: ["s"], require: ["d", "delete", "h", "hold", "H", "release", "r", "requeue", "p", "purge"],
    outDefault: "." }),
  postqueue: pmTool({ takes: { p: 0, print: 0, f: 0, flush: 0, c: 1, config: 1 },
    silent: ["p", "print"], require: ["f", "flush"], outDefault: "." }),
  mutt: pmMutt(),
  neomutt: pmMutt(),
  aerc: pmTool({ takes: { C: 1, config: 1, a: 1, account: 1 }, out: ["C", "config"],
    require: ["C", "config"] }),
  himalaya: pmHimalaya,
  alot: pmTool({ takes: { c: 1, config: 1, n: 1, "notmuch-config": 1, r: 0, "read-only": 0 },
    out: ["c", "config"], require: ["c", "config"] }),
  astroid: pmTool({ takes: { c: 1, config: 1, "new-thread": 0, s: 1, search: 1 },
    out: ["c", "config"], require: ["c", "config"] }),
  sup: pmTool({ takes: { o: 1, config: 1, "list-hooks": 0, "no-initial-poll": 0 },
    silent: ["list-hooks"], out: ["o", "config"], outDefault: "." }),
  meli: pmTool({ takes: { c: 1, config: 1 }, out: ["c", "config"], outDefault: "." }),
  alpine: pmTool({ takes: { p: 1, f: 1, folder: 1, c: 1, context: 1, l: 0, list: 0, o: 1,
      option: 1, I: 1, r: 0 },
    silent: ["l", "list"], out: ["p", "f", "folder"], require: ["p", "f", "folder"] }),
  pine: pmTool({ takes: { p: 1, f: 1, folder: 1, c: 1, context: 1, l: 0, list: 0, o: 1,
      option: 1, I: 1, r: 0 },
    silent: ["l", "list"], out: ["p", "f", "folder"], require: ["p", "f", "folder"] }),
  elm: pmTool({ takes: { f: 1, file: 1, s: 1, subject: 1, a: 0, c: 1, b: 1, i: 1 },
    out: ["f", "file"], require: ["f", "file"] }),
  mailx: pmMailx(),
  "s-nail": pmMailx(),
  "heirloom-mailx": pmMailx(),
  cone: pmTool({ takes: { C: 1, config: 1 }, out: ["C", "config"], outDefault: "." }),
  "claws-mail": pmTool({ takes: { "config-dir": 1, "alternate-config-dir": 1, compose: 1,
      receive: 0, send: 0, "receive-all": 0, "send-queued": 0 },
    out: ["config-dir", "alternate-config-dir"], outDefault: "." }),
  sylpheed: pmTool({ takes: { "config-dir": 1, compose: 1, receive: 0, send: 0 },
    out: ["config-dir"], outDefault: "." }),
  thunderbird: pmTool({ takes: { P: 1, profile: 1, ProfileManager: 0, compose: 1, mail: 0,
      addressbook: 0, calendar: 0, chat: 0 },
    silent: ["ProfileManager"], out: ["profile"], require: ["profile"] }),
  inc: pmTool({ takes: { file: 1, form: 1, truncate: 0, notruncate: 0, width: 1, silent: 0,
      changecur: 0, nochangecur: 0 },
    out: ["file"], outDefault: "." }),
  comp: pmTool({ takes: { form: 1, editor: 1, draftfolder: 1, file: 1, use: 0, whatnowproc: 1,
      nowhatnowproc: 0 },
    out: ["file", "draftfolder"], outDefault: "." }),
  repl: pmTool({ takes: { form: 1, editor: 1, draftfolder: 1, file: 1, cc: 1, fcc: 1, group: 0,
      query: 0, noquery: 0, annotate: 0 },
    out: ["file", "draftfolder"], outDefault: "." }),
  forw: pmTool({ takes: { form: 1, editor: 1, draftfolder: 1, file: 1, annotate: 0, digest: 0,
      mime: 0 },
    out: ["file", "draftfolder"], outDefault: "." }),
  dist: pmTool({ takes: { form: 1, editor: 1, draftfolder: 1, file: 1, annotate: 0 },
    out: ["file", "draftfolder"], outDefault: "." }),
  refile: pmHere({ file: 1, link: 0, preserve: 0, src: 1, draft: 0, unlink: 0 }),
  rmm: pmHere({ unlink: 0, nounlink: 0 }),
  mark: pmHere({ add: 0, delete: 0, sequence: 1, list: 0, public: 0, private: 0, zero: 0,
    nozero: 0 }),
  sortm: pmHere({ datefield: 1, limit: 1, textfield: 1, subject: 0, verbose: 0, noverbose: 0 }),
  packf: pmTool({ takes: { file: 1, mbox: 0 }, out: ["file"], outDefault: "msgbox" }),
  burst: pmHere({ inplace: 0, quiet: 0, noquiet: 0, verbose: 0 }),
  anno: pmHere({ component: 1, text: 1, date: 0, nodate: 0, delete: 0, inplace: 0, list: 0 }),
  folder: pmTool({ takes: { create: 0, delete: 0, pack: 0, refile: 0, total: 0, all: 0, fast: 0,
      recurse: 0, header: 0, noheader: 0, push: 0, pop: 0, list: 0 },
    silent: ["total"], require: ["create", "delete", "pack", "refile", "push", "pop"],
    outDefault: "." }),
  vdirsyncer: pmTool({ takes: { c: 1, config: 1, v: 1, verbosity: 1, "force-delete": 0 },
    sub: { sync: { outDefault: "." }, discover: { outDefault: "." },
      metasync: { outDefault: "." }, repair: { outDefault: "." } },
    silentSubs: ["showconfig", "help"] }),
  khal: pmTool({ takes: { c: 1, config: 1, a: 1, calendar: 1, format: 1, "day-format": 1,
      "start-day": 1, once: 0, today: 0, tomorrow: 0, yesterday: 0, batch: 0, randomize: 0 },
    sub: { new: { outDefault: "." }, import: { outDefault: "." }, edit: { outDefault: "." },
      configure: { outDefault: "." } },
    silentSubs: ["list", "calendar", "search", "at", "printcalendars", "help"] }),
  ikhal: pmHere({ c: 1, config: 1 }),
  khard: pmTool({ takes: { c: 1, config: 1, a: 1, addressbook: 1, format: 1, field: 1,
      search: 1, "search-in-source-files": 0, uid: 1 },
    sub: { new: { outDefault: "." }, modify: { outDefault: "." }, remove: { outDefault: "." },
      merge: { outDefault: "." } },
    silentSubs: ["list", "show", "export", "addressbooks", "help"] }),
  calcurse: pmTool({ takes: { C: 1, confdir: 1, D: 1, datadir: 1, i: 1, import: 1, x: 1,
      export: 1, a: 0, appointment: 0, t: 0, todo: 0, Q: 0, query: 0, r: 1, range: 1, s: 1,
      startday: 1 },
    silent: ["a", "appointment", "t", "todo", "Q", "query"],
    out: ["C", "confdir", "D", "datadir"], flagFiles: { i: ".", import: "." },
    require: ["C", "confdir", "D", "datadir", "i", "import"] }),
  todo: pmTool({ takes: { c: 1, config: 1, porcelain: 0, humanize: 0, colour: 1, color: 1,
      due: 1, start: 1, location: 1, description: 1, priority: 1, category: 1, list: 1,
      uid: 1, repeat: 1 },
    sub: { new: { outDefault: "." }, edit: { outDefault: "." }, done: { outDefault: "." },
      delete: { outDefault: "." }, flush: { outDefault: "." }, copy: { outDefault: "." },
      move: { outDefault: "." }, cancel: { outDefault: "." } },
    silentSubs: ["list", "show", "help"] }),
  task: pmTask,
  timew: pmTool({ takes: { id: 1, annotation: 1 },
    sub: { start: { outDefault: "." }, stop: { outDefault: "." }, track: { outDefault: "." },
      cancel: { outDefault: "." }, continue: { outDefault: "." }, delete: { outDefault: "." },
      modify: { outDefault: "." }, tag: { outDefault: "." }, untag: { outDefault: "." },
      shorten: { outDefault: "." }, lengthen: { outDefault: "." }, move: { outDefault: "." },
      split: { outDefault: "." }, undo: { outDefault: "." }, config: { outDefault: "." },
      annotate: { outDefault: "." } },
    silentSubs: ["summary", "day", "week", "month", "export", "show", "help", "diagnostics",
      "extensions", "tags", "gaps", "totals", "chart", "get"] }),
  dstask: pmTool({ takes: { template: 1 },
    sub: { add: { outDefault: "." }, modify: { outDefault: "." }, done: { outDefault: "." },
      resolve: { outDefault: "." }, remove: { outDefault: "." }, undo: { outDefault: "." },
      sync: { outDefault: "." }, context: { outDefault: "." }, "import-todo": { outDefault: "." } },
    silentSubs: ["open", "next", "show", "help", "version", "template"] }),
  jrnl: pmJrnl,
  buku: pmTool({ takes: { add: 1, import: 1, export: 1, db: 1, update: -1, delete: 1, p: 0,
      print: 0, s: 0, search: 0, tag: 1, title: 1, comment: 1, immutable: 1, "suggest": 0,
      "ai": 0, "replace": 1, "offline": 0, "nostdin": 0, "json": 0, "np": 0, "nc": 0 },
    silent: ["p", "print", "s", "search"], out: ["export", "db"],
    require: ["add", "import", "export", "db", "update", "delete"], outDefault: "." }),
  anki: pmTool({ takes: { b: 1, base: 1, p: 1, profile: 1, lang: 1 },
    out: ["b", "base"], require: ["b", "base"] }),
  mnemosyne: pmTool({ takes: { datadir: 1, "data-dir": 1, config: 1, import: 1 },
    out: ["datadir", "data-dir"], require: ["datadir", "data-dir"] }),
  joplin: pmTool({ takes: { format: 1, profile: 1, config: 1, "log-level": 1, "allow-warnings": 0 },
    out: ["profile"],
    sub: { import: { outDefault: "." }, sync: { outDefault: "." }, mkbook: { outDefault: "." },
      mknote: { outDefault: "." }, set: { outDefault: "." }, rm: { outDefault: "." },
      mv: { outDefault: "." }, cp: { outDefault: "." }, rename: { outDefault: "." },
      config: { outDefault: "." }, use: { outDefault: "." }, attach: { outDefault: "." },
      export: { operandOut: "first" } },
    silentSubs: ["ls", "cat", "search", "status", "version", "help", "find", "tree"] }),
  abook: pmTool({ takes: { datafile: 1, config: 1, convert: 0, informat: 1, outformat: 1,
      infile: 1, outfile: 1, "mutt-query": 1 },
    silent: ["mutt-query"], out: ["datafile", "outfile"],
    require: ["datafile", "outfile", "convert"], outDefault: "." }),
  when: pmTool({ takes: { calendar: 1, preferences: 1, edit: 0, future: 1, past: 1, now: 1,
      wrap: 1, rows: 1, columns: 1, language: 1, header: 0, noheader: 0 },
    out: ["calendar", "preferences"], outDefault: ".",
    require: ["calendar", "preferences", "edit"] }),
  pal: pmTool({ takes: { f: 1, file: 1, p: 1, c: 1, r: 1, s: 1, d: 1, m: 1, w: 0, x: 1,
      color: 0, nocolor: 0 },
    out: ["f", "file"], require: ["f", "file"] }),
  gcalcli: pmTool({ takes: { "config-folder": 1, calendar: 1, title: 1, when: 1, duration: 1,
      where: 1, description: 1, reminder: 1, color: 1, "default-calendar": 1, "details": 1 },
    out: ["config-folder"],
    sub: { add: { outDefault: "." }, import: { outDefault: "." }, quick: { outDefault: "." },
      edit: { outDefault: "." }, delete: { outDefault: "." } },
    silentSubs: ["agenda", "calw", "calm", "search", "list", "remind", "updates", "help"] }),
  weechat: pmTool({ takes: { d: 1, dir: 1, r: 1, "run-command": 1, a: 0, "no-connect": 0,
      "no-plugin": 0, "upgrade": 0 },
    out: ["d", "dir"], require: ["d", "dir"] }),
  irssi: pmTool({ takes: { config: 1, home: 1, c: 1, connect: 1, n: 1, nick: 1, w: 1,
      password: 1, p: 1, port: 1 },
    out: ["config", "home"], require: ["config", "home"] }),
  profanity: pmTool({ takes: { a: 1, account: 1, c: 1, config: 1, l: 1, log: 1 },
    out: ["c", "config", "l", "log"], outDefault: "." }),
  hexchat: pmTool({ takes: { d: 1, configdir: 1, a: 0, "no-auto": 0, n: 0, "no-plugins": 0,
      url: 1 },
    out: ["d", "configdir"], require: ["d", "configdir"] }),
  pidgin: pmTool({ takes: { c: 1, config: 1, d: 0, debug: 0, f: 0, force: 0, l: 1, login: 1,
      n: 0, nologin: 0 },
    out: ["c", "config"], require: ["c", "config"] }),
  finch: pmTool({ takes: { c: 1, config: 1, d: 0, debug: 0, f: 0, force: 0, l: 1, login: 1,
      n: 0, nologin: 0 },
    out: ["c", "config"], require: ["c", "config"] }),
  bitlbee: pmTool({ takes: { c: 1, config: 1, d: 1, configdir: 1, F: 0, fork: 0, i: 1,
      interface: 1, p: 1, port: 1, u: 1, user: 1, n: 0, nofork: 0 },
    out: ["d", "configdir"], require: ["d", "configdir"] }),
  mcabber: pmHere({ f: 1, config: 1 }),
  centerim: pmTool({ takes: { c: 1, config: 1, b: 1, bindir: 1, o: 0, offline: 0, a: 0 },
    out: ["c", "config"], outDefault: "." }),
  centerim5: pmTool({ takes: { c: 1, config: 1, b: 1, bindir: 1, o: 0, offline: 0, a: 0 },
    out: ["c", "config"], outDefault: "." }),
  poezio: pmTool({ takes: { c: 1, config: 1, d: 1, "data-dir": 1, jid: 1, password: 1 },
    out: ["c", "config", "d", "data-dir"], outDefault: "." }),
  gajim: pmTool({ takes: { c: 1, config: 1, q: 0, quiet: 0, w: 0, "show-main-window": 0 },
    out: ["c", "config"], require: ["c", "config"] }),
  gomuks: pmTool({ takes: { c: 1, config: 1, l: 1, log: 1 },
    out: ["c", "config", "l", "log"], outDefault: "." }),
  nheko: pmTool({ takes: { c: 1, config: 1, profile: 1, p: 1 },
    out: ["c", "config"], require: ["c", "config"] }),
  "signal-cli": pmSignal,
  "matrix-commander": pmTool({ takes: { store: 1, credentials: 1, login: 0, logout: 0,
      listen: 0, send: 0, message: 1, room: 1, verify: 0, "room-invite": 1, "room-join": 1,
      "room-leave": 1, "room-create": 1, "set-display-name": 1, "set-avatar": 1 },
    silent: ["send"], out: ["store", "credentials"],
    require: ["store", "credentials", "login", "listen", "room-create", "set-display-name"],
    outDefault: "." }),
  toot: pmTool({ takes: { config: 1, account: 1, instance: 1, media: 1, description: 1,
      visibility: 1, language: 1, "in-reply-to": 1, spoiler: 1 },
    out: ["config"],
    sub: { login: { outDefault: "." }, "login_cli": { outDefault: "." },
      logout: { outDefault: "." }, "auth": { outDefault: "." } },
    silentSubs: ["post", "whoami", "delete", "favourite", "unfavourite", "boost", "unboost",
      "follow", "unfollow", "search", "timeline", "notifications", "status", "help"] }),
  tut: pmTool({ takes: { c: 1, config: 1, user: 1 }, out: ["c", "config"], outDefault: "." }),
  znc: pmTool({ takes: { d: 1, datadir: 1, makeconf: 0, makepem: 0, foreground: 0, debug: 0 },
    out: ["d", "datadir"], outDefault: "." }),
  quasselcore: pmTool({ takes: { configdir: 1, logfile: 1, listen: 1, port: 1, loglevel: 1,
      "add-user": 0, "change-password": 1 },
    out: ["configdir", "logfile"], require: ["configdir", "logfile", "add-user"] }),
  thelounge: pmTool({ takes: { home: 1, config: 1, port: 1, host: 1, public: 0, private: 0 },
    out: ["home"],
    sub: { start: { outDefault: "." }, add: { outDefault: "." }, remove: { outDefault: "." },
      reset: { outDefault: "." }, edit: { outDefault: "." } },
    silentSubs: ["help", "version", "list"] }),
  ergo: pmTool({ takes: { conf: 1, config: 1, quiet: 0, verbose: 0 },
    sub: { initdb: { outDefault: "." }, mkcerts: { outDefault: "." }, run: { outDefault: "." },
      "upgrade-db": { outDefault: "." } },
    silentSubs: ["genpasswd", "help", "version"] }),
  soju: pmHere({ config: 1, debug: 0 }),
  mumble: pmTool({ takes: { config: 1, "multiple": 0, "noidentity": 0, "jackconnect": 0 },
    out: ["config"], outDefault: "." }),
  murmur: pmHere({ ini: 1, fg: 0, "limits": 0 }),
  "telegram-cli": pmTool({ takes: { C: 1, config: 1, L: 1, logfile: 1, daemonize: 0, e: 1,
      execute: 1, P: 1, port: 1, k: 1, pubkey: 1, W: 0, wait: 0, R: 0, enable: 0, disable: 0 },
    out: ["L", "logfile"], outDefault: "." }),
  discordo: pmTool({ takes: { config: 1 }, out: ["config"], outDefault: "." }),
  matterhorn: pmTool({ takes: { c: 1, config: 1, i: 1, instance: 1 },
    out: ["c", "config"], outDefault: "." }),
  iamb: pmTool({ takes: { c: 1, config: 1, profile: 1, P: 1 },
    out: ["c", "config"], outDefault: "." }),
};

const PM_MODULES: Record<string, string> = {
  jrnl: "jrnl", buku: "buku", khal: "khal", khard: "khard", vdirsyncer: "vdirsyncer",
  afew: "afew", offlineimap: "offlineimap",
};

function pmName(verb: string): string {
  const base = pmBase(verb);
  return base.replace(/@[^/]+$/, "");
}

function personalWrites(words: string[]): string[] {
  const command = pmCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m") {
    const module = command[2] ?? "";
    if (Object.hasOwn(PM_MODULES, module)) {
      return PM_TOOLS[PM_MODULES[module]!]!(command.slice(3));
    }
    return [];
  }
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = pmName(command[at]!);
      const tool = Object.hasOwn(PM_TOOLS, name) ? PM_TOOLS[name]! : undefined;
      if (tool) return pmTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = pmName(command[0] ?? "");
  const tool = Object.hasOwn(PM_TOOLS, name) ? PM_TOOLS[name]! : undefined;
  return pmTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...personalWrites(words)]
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
