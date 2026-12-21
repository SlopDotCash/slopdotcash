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

interface ImgScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

function imgScan(args: string[], takes: Record<string, number> = {}): ImgScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  const countOf = (name: string) => (Object.hasOwn(takes, name) ? takes[name] : undefined);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")
      || (/^-\d/.test(word) && countOf(word[1]!) === undefined)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0 && eq !== -1 && /^(?:false|0|no|off|none)$/i.test(body.slice(eq + 1))) record(name, body.slice(eq + 1));
      else if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (count !== undefined) {
        if (args[at + 1] === undefined) record(name, "");
        for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(name, args[++at]!);
      } else flags.add(name);
      continue;
    }
    if (/^-[a-z][a-z0-9_-]{2,}(?:=|$)/.test(word) && countOf(word.slice(1).split("=")[0]!) !== undefined) {
      const body = word.slice(1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else {
        if (args[at + 1] === undefined) record(name, "");
        for (let n = 0; n < count! && args[at + 1] !== undefined; n++) record(name, args[++at]!);
      }
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = countOf(letter);
      if (count === undefined || count === 0) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else {
        if (args[at + 1] === undefined) record(letter, "");
        for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(letter, args[++at]!);
      }
      break;
    }
  }
  return { operands, options, flags };
}

function imgCommand(words: string[]): string[] {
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

const imgNamed = ({ options }: ImgScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

function imgLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

const imgTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(imgLocal).filter((target): target is string => target !== undefined))];

const imgAsking = (scan: ImgScan) =>
  ["help", "version", "dry-run", "dryrun", "h", "V"].some((name) => scan.flags.has(name));

const imgAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version|-\?|\/\?)$/.test(args[0] ?? "");

const imgFlag = (scan: ImgScan, name: string) =>
  scan.flags.has(name)
  || (scan.options.get(name) ?? []).some((value) => value !== "" && !/^(?:false|0|no|off|none)$/i.test(value));

const imgSwapExt = (file: string, ext: string) =>
  /\.[^/.]+$/.test(file) ? file.replace(/\.[^/.]+$/, ext) : file + ext;

interface ImgSpec {
  takes?: Record<string, number>;
  sub?: Record<string, ImgSpec>;
  allowNoSub?: boolean;
  silent?: string[];
  require?: string[];
  out?: string[];
  outDefault?: string;
  operandOut?: "first" | "second" | "last" | "all";
  operandUnlessOut?: boolean;
  operandSuffix?: string;
  operandExt?: string;
  requireOperand?: boolean;
  minOperands?: number;
  silentSubs?: string[];
}

const IMG_COMMON: Record<string, number> = { help: 0, version: 0, verbose: 0, quiet: 0, debug: 0 };

const imgTool = (spec: ImgSpec) => (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, ...(spec.takes ?? {}) });
  if (imgAsking(scan)) return [];
  let operands = scan.operands;
  let active = spec;
  if (spec.sub) {
    if (operands[0] !== undefined && (spec.silentSubs ?? []).includes(operands[0])) return [];
    const sub = operands[0] !== undefined && Object.hasOwn(spec.sub, operands[0]) ? spec.sub[operands[0]] : undefined;
    if (sub) { active = { ...spec, ...sub, sub: undefined }; operands = operands.slice(1); }
    else if (!spec.allowNoSub) return [];
  }
  if ((active.silent ?? []).some((name) => imgFlag(scan, name))) return [];
  if (active.require !== undefined
    && !active.require.some((name) => imgFlag(scan, name) || imgNamed(scan, name).some(Boolean))) return [];
  if (active.requireOperand && operands.length === 0) return [];
  if (active.minOperands !== undefined && operands.length < active.minOperands) return [];
  const out = imgNamed(scan, ...(active.out ?? [])).filter(Boolean);
  let operandFiles: string[] = [];
  if (!(active.operandUnlessOut && out.length)) {
    const picked = active.operandOut === "first" ? operands.slice(0, 1)
      : active.operandOut === "second" ? operands.slice(1, 2)
      : active.operandOut === "last" ? operands.slice(-1)
      : active.operandOut === "all" ? operands : [];
    operandFiles = picked.map((file) => {
      let name = file;
      if (active.operandExt) name = imgSwapExt(name, active.operandExt);
      if (active.operandSuffix && !name.endsWith(active.operandSuffix)) name += active.operandSuffix;
      return name;
    });
  }
  const files = [...out, ...operandFiles];
  const resolved = imgTargets(files);
  if (!resolved.length && !files.length && active.outDefault !== undefined) return imgTargets([active.outDefault]);
  return resolved;
};

const imgEditor = (takes: Record<string, number> = {}) =>
  imgTool({ takes, outDefault: ".", operandOut: "first" });

const imgHere = (takes: Record<string, number> = {}) =>
  imgTool({ takes, outDefault: "." });

const imgSilent = (takes: Record<string, number> = {}) => imgTool({ takes });

const imgConvert = (takes: Record<string, number> = {}) =>
  imgTool({ takes, operandOut: "second" });

const IMG_MAGICK_VALUES: Record<string, number> = { resize: 1, quality: 1, format: 1,
  path: 1, define: 1, set: 1, label: 1, font: 1, pointsize: 1, gravity: 1, background: 1,
  fill: 1, stroke: 1, strokewidth: 1, draw: 1, crop: 1, geometry: 1, density: 1, depth: 1,
  colors: 1, type: 1, compress: 1, alpha: 1, channel: 1, write: 1, extent: 1, thumbnail: 1,
  rotate: 1, scale: 1, sample: 1, blur: 1, sharpen: 1, level: 1, gamma: 1, modulate: 1,
  annotate: 1, caption: 1, comment: 1, delay: 1, dispose: 1, page: 1, units: 1, limit: 1,
  metric: 1, fuzz: 1, highlight: 1, lowlight: 1, subimage: 1, window: 1, screen: 0,
  "interlace": 1, "sampling-factor": 1, "colorspace": 1, "profile": 1, "bordercolor": 1,
  "mattecolor": 1, "undercolor": 1, "box": 1, "kerning": 1, "interline-spacing": 1 };

const imgMagick = (args: string[], bare?: string): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, ...IMG_MAGICK_VALUES });
  if (imgAsking(scan)) return [];
  const subs = ["convert", "composite", "montage", "compare", "mogrify", "identify",
    "import", "display", "animate", "conjure", "stream", "help", "version"];
  let operands = scan.operands;
  let sub = bare;
  if (sub === undefined && operands[0] !== undefined && subs.includes(operands[0])) {
    sub = operands[0];
    operands = operands.slice(1);
  }
  if (sub === "identify" || sub === "help" || sub === "version" || sub === "stream") return [];
  if (sub === "display" || sub === "animate") return imgTargets(["."]);
  const written = imgNamed(scan, "write").filter(Boolean);
  if (sub === "mogrify") {
    const dir = imgNamed(scan, "path").filter(Boolean).at(-1);
    const format = imgNamed(scan, "format").filter(Boolean).at(-1);
    const named = format === undefined ? operands
      : operands.map((file) => imgSwapExt(file, `.${format}`));
    const files = dir === undefined ? named
      : named.map((file) => `${dir.replace(/\/$/, "")}/${file.split("/").at(-1)}`);
    return imgTargets([...written, ...files]);
  }
  if (sub === "import") return imgTargets([...written, operands.at(-1)]);
  if (operands.length < 2) return imgTargets(written);
  return imgTargets([...written, operands.at(-1)]);
};

const imgInkscape = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, o: 1, "export-filename": 1, "export-type": 1,
    "export-area": 1, "export-width": 1, "export-height": 1, "export-dpi": 1,
    "export-background": 1, "export-background-opacity": 1, actions: 1, verb: 1,
    select: 1, "export-id": 1, "export-plain-svg": 0, "export-area-page": 0,
    "export-area-drawing": 0, "export-area-snap": 0, pipe: 0, shell: 0,
    "query-id": 1, I: 1, "query-x": 0, "query-y": 0, "query-width": 0,
    "query-height": 0, "query-all": 0, X: 0, Y: 0, W: 0, H: 0, S: 0,
    w: 1, b: 1, y: 1, i: 1, j: 0, l: 0, T: 0, t: 0, "vacuum-defs": 0,
    "with-gui": 0, g: 0, "batch-process": 0 });
  if (imgAsking(scan)) return [];
  const named = imgNamed(scan, "o", "export-filename").filter(Boolean).at(-1);
  if (named !== undefined) return imgTargets([named]);
  const input = scan.operands[0];
  const type = imgNamed(scan, "export-type").filter(Boolean).at(-1);
  if (type !== undefined && input !== undefined) return imgTargets([imgSwapExt(input, `.${type}`)]);
  for (const kind of ["png", "pdf", "eps", "ps", "svg"]) {
    const values = imgNamed(scan, `export-${kind}`).filter(Boolean);
    if (values.length) return imgTargets([values.at(-1)]);
    if (scan.flags.has(`export-${kind}`) && input !== undefined) {
      return imgTargets([imgSwapExt(input, `.${kind}`)]);
    }
  }
  const querying = ["query-x", "query-y", "query-width", "query-height", "query-all",
    "X", "Y", "W", "H", "S"].some((name) => imgFlag(scan, name));
  const editing = [...scan.flags, ...scan.options.keys()].some((name) =>
    name.startsWith("export-") || ["o", "w", "b", "y", "i", "j", "l", "T", "t",
      "actions", "verb", "select", "vacuum-defs", "with-gui", "g",
      "batch-process"].includes(name));
  if (querying && !editing) return [];
  if (imgFlag(scan, "pipe") || imgFlag(scan, "shell")) return [];
  return imgTargets([input ?? "."]);
};

const imgExiftool = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, o: 1, "tagsfromfile": 1, geotag: 1,
    config: 1, "api": 1, overwrite_original: 0, delete_original: 0, "d": 1, "p": 1, "w": 1, "W": 1, "ext": 1, "fileorder": 1 });
  if (imgAsking(scan)) return [];
  const out = imgNamed(scan, "o").filter(Boolean).at(-1);
  if (out !== undefined) return imgTargets([out]);
  const writes = args.some((arg) => /^-[A-Za-z0-9:]+[-+<]?=/.test(arg)
    || /^-(?:overwrite_original|delete_original|tagsfromfile|geotag)(?:=|$)/i.test(arg));
  if (!writes) return [];
  const overwrite = args.some((arg) => /^-overwrite_original(?:=|$)/i.test(arg));
  const files = scan.operands.flatMap((file) => overwrite ? [file] : [file, `${file}_original`]);
  return imgTargets(files);
};

const imgExiv2 = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, M: 1, m: 1, l: 1, e: 1, i: 1, d: 1, a: 1, g: 1, K: 1 });
  if (imgAsking(scan)) return [];
  const modifies = imgNamed(scan, "M", "m").some(Boolean)
    || scan.flags.has("r") || scan.flags.has("R") || scan.flags.has("e");
  return modifies ? imgTargets(scan.operands) : [];
};

const imgPngquant = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, o: 1, output: 1, ext: 1, quality: 1,
    speed: 1, colors: 0, posterize: 1, "nofs": 0, force: 0, skip: 0, "skip-if-larger": 0 });
  if (imgAsking(scan)) return [];
  const out = imgNamed(scan, "o", "output").filter(Boolean).at(-1);
  if (out !== undefined) return imgTargets([out]);
  const ext = imgNamed(scan, "ext").filter(Boolean).at(-1);
  return imgTargets(scan.operands.map((file) => ext === undefined
    ? file.replace(/(\.[^/.]+)$/, "-fs8$1") + (/\.[^/.]+$/.test(file) ? "" : "-fs8.png")
    : ext.startsWith(".") ? imgSwapExt(file, ext) : file + ext));
};

const imgInPlaceUnless = (spec: { takes: Record<string, number>; out?: string[];
  dir?: string[]; silent?: string[] }) => (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, ...spec.takes });
  if (imgAsking(scan)) return [];
  if ((spec.silent ?? []).some((name) => imgFlag(scan, name))) return [];
  const out = imgNamed(scan, ...(spec.out ?? [])).filter(Boolean).at(-1);
  if (out !== undefined) return imgTargets([out]);
  const dir = imgNamed(scan, ...(spec.dir ?? [])).filter(Boolean).at(-1);
  if (dir !== undefined) return imgTargets([dir]);
  return imgTargets(scan.operands);
};

const imgOutOnly = (takes: Record<string, number>, out: string[]) => (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, ...takes });
  if (imgAsking(scan)) return [];
  const named = imgNamed(scan, ...out).filter(Boolean).at(-1);
  return named === undefined ? [] : imgTargets([named]);
};

const imgSvgo = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, i: 1, input: 1, o: 1, output: 1, f: 1,
    folder: 1, config: 1, "datauri": 1, precision: 1, plugins: 1, exclude: 1 });
  if (imgAsking(scan)) return [];
  const out = imgNamed(scan, "o", "output").filter(Boolean).at(-1);
  if (out !== undefined) return imgTargets([out]);
  const folder = imgNamed(scan, "f", "folder").filter(Boolean).at(-1);
  if (folder !== undefined) return imgTargets([folder]);
  const inputs = imgNamed(scan, "i", "input").filter(Boolean);
  return imgTargets(inputs.length ? inputs : scan.operands);
};

const imgDcraw = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, O: 1, o: 1, q: 1, s: 1, b: 1, g: 2,
    r: 4, A: 4, C: 2, H: 1, t: 1, c: 0, T: 0, i: 0, v: 0, e: 0 });
  if (imgAsking(scan)) return [];
  if (imgFlag(scan, "c") || imgFlag(scan, "i")) return [];
  const out = imgNamed(scan, "O").filter(Boolean).at(-1);
  if (out !== undefined) return imgTargets([out]);
  const ext = imgFlag(scan, "T") ? ".tiff" : ".ppm";
  return imgTargets(scan.operands.map((file) => imgSwapExt(file, ext)));
};

const imgTesseract = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, l: 1, psm: 1, oem: 1, c: 1, dpi: 1,
    "tessdata-dir": 1, "user-words": 1, "user-patterns": 1 });
  if (imgAsking(scan)) return [];
  const base = scan.operands[1];
  if (base === undefined || base === "stdout") return [];
  const pdf = imgNamed(scan, "c").some((value) => /create_pdf\s*=\s*1/.test(value));
  return imgTargets([/\.[^/.]+$/.test(base) ? base : base + (pdf ? ".pdf" : ".txt")]);
};

const imgVips = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON });
  if (imgAsking(scan)) return [];
  const silent = ["list", "help", "avg", "getpoint", "header", "hist_find", "min", "max",
    "stats", "profile", "find_trim"];
  const sub = scan.operands[0];
  if (sub === undefined || silent.includes(sub)) return [];
  if (scan.operands.length < 3) return [];
  const two = ["join", "composite", "insert", "boolean", "bandjoin", "arrayjoin", "match", "mosaic", "merge"];
  return imgTargets([two.includes(sub) ? scan.operands[3] : scan.operands[2]]);
};

const imgFlameshot = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, p: 1, path: 1, d: 1, delay: 1, r: 0, raw: 0, c: 0, clipboard: 0 });
  if (imgAsking(scan)) return [];
  if (imgFlag(scan, "raw") || imgFlag(scan, "r")) return [];
  const named = imgNamed(scan, "p", "path").filter(Boolean).at(-1);
  if (named !== undefined) return imgTargets([named]);
  return scan.operands[0] === "gui" ? imgTargets(["."]) : [];
};

const imgSquoosh = (args: string[]): string[] => {
  if (imgAskingFirst(args)) return [];
  const scan = imgScan(args, { ...IMG_COMMON, "output-dir": 1, suffix: 1, resize: 1,
    mozjpeg: 1, webp: 1, avif: 1, jxl: 1, wp2: 1, oxipng: 1 });
  if (imgAsking(scan)) return [];
  if (!scan.operands.length) return [];
  const dir = imgNamed(scan, "output-dir").filter(Boolean).at(-1);
  return imgTargets([dir ?? "."]);
};

const imgLast = (takes: Record<string, number> = {}) =>
  imgTool({ takes, operandOut: "last", minOperands: 2 });

const imgSecond = (takes: Record<string, number> = {}) =>
  imgTool({ takes, operandOut: "second", minOperands: 2 });

const IMG_TOOLS: Record<string, (args: string[]) => string[]> = {
  magick: (args) => imgMagick(args),
  convert: (args) => imgMagick(args, "convert"),
  composite: (args) => imgMagick(args, "composite"),
  montage: (args) => imgMagick(args, "montage"),
  compare: (args) => imgMagick(args, "compare"),
  mogrify: (args) => imgMagick(args, "mogrify"),
  identify: (args) => imgMagick(args, "identify"),
  import: (args) => imgMagick(args, "import"),
  gm: (args) => imgMagick(args),
  inkscape: imgInkscape,
  exiftool: imgExiftool,
  exiv2: imgExiv2,
  pngquant: imgPngquant,
  svgo: imgSvgo,
  dcraw: imgDcraw,
  tesseract: imgTesseract,
  vips: imgVips,
  flameshot: imgFlameshot,
  squoosh: imgSquoosh,
  "squoosh-cli": imgSquoosh,
  optipng: imgInPlaceUnless({ takes: { o: 1, f: 1, i: 1, out: 1, dir: 1, simulate: 0, fix: 0, preserve: 0 },
    out: ["out"], dir: ["dir"], silent: ["simulate"] }),
  oxipng: imgInPlaceUnless({ takes: { o: 1, out: 1, dir: 1, stdout: 0, pretend: 0, backup: 0, strip: 1, filter: 1 },
    out: ["out"], dir: ["dir"], silent: ["stdout", "pretend"] }),
  jpegoptim: imgInPlaceUnless({ takes: { d: 1, dest: 1, m: 1, max: 1, S: 1, size: 1, T: 1, threshold: 1, stdout: 0, n: 0, noaction: 0 },
    dir: ["d", "dest"], silent: ["stdout", "n", "noaction"] }),
  gifsicle: (args) => {
    if (imgAskingFirst(args)) return [];
    const scan = imgScan(args, { ...IMG_COMMON, o: 1, output: 1, b: 0, batch: 0,
      colors: 1, resize: 1, scale: 1, delay: 1, "loopcount": 1, crop: 1, optimize: 1 });
    if (imgAsking(scan)) return [];
    const out = imgNamed(scan, "o", "output").filter(Boolean).at(-1);
    if (out !== undefined) return imgTargets([out]);
    return imgFlag(scan, "b") || imgFlag(scan, "batch") ? imgTargets(scan.operands) : [];
  },
  pngcrush: (args) => {
    if (imgAskingFirst(args)) return [];
    const scan = imgScan(args, { ...IMG_COMMON, d: 1, e: 1, o: 0, ow: 0, n: 0 });
    if (imgAsking(scan)) return [];
    if (imgFlag(scan, "n")) return [];
    const dir = imgNamed(scan, "d").filter(Boolean).at(-1);
    if (dir !== undefined) return imgTargets([dir]);
    if (scan.operands.length >= 2) return imgTargets([scan.operands[1]]);
    return imgTargets(scan.operands);
  },
  resvg: imgSecond({ w: 1, width: 1, h: 1, height: 1, zoom: 1, dpi: 1, "background": 1, "font-family": 1 }),
  svgexport: imgSecond({}),
  avifenc: imgLast({ o: 0, q: 1, speed: 1, jobs: 1, depth: 1, yuv: 1, min: 1, max: 1 }),
  avifdec: imgLast({ j: 1, jobs: 1, depth: 1 }),
  "heif-convert": imgLast({ q: 1, quality: 1 }),
  "heif-enc": imgOutOnly({ o: 1, q: 1, quality: 1, p: 1 }, ["o"]),
  cjxl: imgLast({ q: 1, quality: 1, d: 1, distance: 1, e: 1, effort: 1, j: 1, num_threads: 1 }),
  djxl: imgLast({ j: 1, num_threads: 1 }),
  guetzli: imgLast({ quality: 1, memlimit: 1 }),
  zopflipng: imgLast({ iterations: 1, filters: 1 }),
  "jpeg-recompress": imgLast({ quality: 1, method: 1, min: 1, max: 1, target: 1 }),
  "darktable-cli": imgLast({ width: 1, height: 1, hq: 1, upscaling: 1 }),
  cwebp: imgOutOnly({ o: 1, q: 1, quality: 1, m: 1, z: 1, preset: 1, resize: 2, crop: 4 }, ["o"]),
  dwebp: imgOutOnly({ o: 1, ppm: 0, bmp: 0, tiff: 0 }, ["o"]),
  gif2webp: imgOutOnly({ o: 1, q: 1, m: 1 }, ["o"]),
  img2webp: imgOutOnly({ o: 1, d: 1, loop: 1, q: 1 }, ["o"]),
  webpmux: imgOutOnly({ o: 1, set: 2, get: 1, frame: 2, strip: 1 }, ["o"]),
  jpegtran: imgOutOnly({ outfile: 1, copy: 1, rotate: 1, crop: 1, scale: 1 }, ["outfile"]),
  cjpeg: imgOutOnly({ outfile: 1, quality: 1, sample: 1, restart: 1 }, ["outfile"]),
  djpeg: imgOutOnly({ outfile: 1, scale: 1 }, ["outfile"]),
  qrencode: imgOutOnly({ o: 1, s: 1, size: 1, l: 1, level: 1, t: 1, type: 1, m: 1, margin: 1 }, ["o"]),
  potrace: imgOutOnly({ o: 1, output: 1, b: 1, backend: 1, W: 1, width: 1, H: 1, height: 1, r: 1, resolution: 1 }, ["o", "output"]),
  autotrace: imgOutOnly({ "output-file": 1, "input-format": 1, "output-format": 1 }, ["output-file"]),
  "rsvg-convert": imgOutOnly({ o: 1, output: 1, f: 1, format: 1, w: 1, width: 1, h: 1, height: 1, d: 1, dpi: 1, zoom: 1, background: 1 }, ["o", "output"]),
  cairosvg: imgOutOnly({ o: 1, output: 1, f: 1, format: 1, W: 1, output_width: 1, H: 1, output_height: 1, scale: 1, dpi: 1, background: 1 }, ["o", "output"]),
  sharp: imgOutOnly({ i: 1, input: 1, o: 1, output: 1, f: 1, format: 1, q: 1, quality: 1, resize: 1 }, ["o", "output"]),
  "rawtherapee-cli": imgOutOnly({ o: 1, c: 1, p: 1, s: 0, Y: 0, b: 1, f: 0, t: 0, j: 1, n: 0 }, ["o"]),
  spectacle: imgOutOnly({ o: 1, output: 1, d: 1, delay: 1, m: 0, fullscreen: 0, a: 0, activewindow: 0, r: 0, region: 0 }, ["o", "output"]),
  "gnome-screenshot": imgOutOnly({ f: 1, file: 1, d: 1, delay: 1, w: 0, window: 0, a: 0, area: 0 }, ["f", "file"]),
  xwd: imgOutOnly({ out: 1, id: 1, name: 1, display: 1 }, ["out"]),
  scrot: imgTool({ takes: { e: 1, exec: 1, t: 1, thumb: 1, d: 1, delay: 1, q: 1, quality: 1, F: 1, file: 1 },
    out: ["F", "file"], operandOut: "first", operandUnlessOut: true, outDefault: "." }),
  grim: imgTool({ takes: { g: 1, geometry: 1, o: 1, output: 1, t: 1, type: 1, q: 1, quality: 1, s: 1, scale: 1 },
    operandOut: "first", requireOperand: true }),
  maim: imgTool({ takes: { g: 1, geometry: 1, d: 1, delay: 1, m: 1, quality: 1, format: 1, x: 1, y: 1 },
    operandOut: "first", requireOperand: true }),
  screencapture: imgTool({ takes: { t: 1, T: 1, R: 1, W: 1, D: 1 }, operandOut: "all", requireOperand: true }),
  gimp: imgEditor({ b: 1, batch: 1, "batch-interpreter": 1 }),
  krita: imgEditor({}),
  mypaint: imgEditor({}),
  pinta: imgEditor({}),
  kolourpaint: imgEditor({}),
  drawing: imgEditor({}),
  xfig: imgEditor({}),
  dia: (args) => {
    if (imgAskingFirst(args)) return [];
    const scan = imgScan(args, { ...IMG_COMMON, e: 1, export: 1, t: 1, filter: 1, s: 1, size: 1 });
    if (imgAsking(scan)) return [];
    const out = imgNamed(scan, "e", "export").filter(Boolean).at(-1);
    if (out !== undefined) return imgTargets([out]);
    return imgTargets([scan.operands[0] ?? "."]);
  },
  darktable: imgEditor({}),
  rawtherapee: imgEditor({}),
  digikam: imgEditor({}),
  shotwell: imgEditor({}),
  xnview: imgEditor({}),
  eog: imgHere({}),
  loupe: imgHere({}),
  gwenview: imgHere({}),
  ristretto: imgHere({}),
  mirage: imgHere({}),
  qimgv: imgHere({}),
  imv: imgHere({}),
  feh: imgHere({ "output-dir": 1, geometry: 1, scale: 1 }),
  sxiv: imgHere({}),
  nsxiv: imgHere({}),
  eom: imgHere({}),
  gpicview: imgHere({}),
  pqiv: imgHere({}),
  swayimg: imgHere({}),
  oculante: imgHere({}),
  viu: imgSilent({ w: 1, width: 1, h: 1, height: 1 }),
  chafa: imgSilent({ s: 1, size: 1, f: 1, format: 1, colors: 1 }),
  jp2a: imgSilent({ width: 1, height: 1, size: 1 }),
  img2txt: imgSilent({ W: 1, width: 1, H: 1, height: 1 }),
  timg: imgSilent({ g: 1, geometry: 1 }),
  catimg: imgSilent({ w: 1, width: 1 }),
  pngcheck: imgSilent({}),
  webpinfo: imgSilent({}),
  jxlinfo: imgSilent({}),
  exif: imgOutOnly({ o: 1, output: 1 }, ["o", "output"]),
  vipsheader: imgSilent({ f: 1, field: 1 }),
};

function imgName(verb: string): string {
  const base = (verb.split("/").at(-1) ?? verb).replace(/@[^/]+$/, "");
  if (/squoosh/.test(verb)) return "squoosh";
  if (/svgo/.test(verb)) return "svgo";
  if (/sharp/.test(verb)) return "sharp";
  return base;
}

function imgWrites(words: string[]): string[] {
  const command = imgCommand(words);
  if (command[0] === "go" && command[1] === "run") {
    const at = command.findIndex((word, i) => i > 1 && !word.startsWith("-"));
    if (at !== -1) {
      const name = imgName(command[at]!);
      const tool = Object.hasOwn(IMG_TOOLS, name) ? IMG_TOOLS[name] : undefined;
      if (tool) return imgTargets(tool(command.slice(at + 1)));
    }
    return [];
  }
  const name = imgName(command[0] ?? "");
  const tool = Object.hasOwn(IMG_TOOLS, name) ? IMG_TOOLS[name] : undefined;
  return imgTargets(tool ? tool(command.slice(1)) : []);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...imgWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
