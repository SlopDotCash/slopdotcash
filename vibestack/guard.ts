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

/** One security-assessment tool's arguments read as the tool reads them. */
interface SaScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** Scan arguments past settings' values; `--out=gen/x`, `--out gen/x`, `-ogen/x`, `-out gen/x` and `--target:cs` read alike, and `--` ends the options. */
function saScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): SaScan {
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
    if (optional.has(name)) { record(name, ""); return at; }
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
      if (count === 0) flags.add(name);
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
      if (count === 0) flags.add(name);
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

/** A segment's command with a delegating runner taken off its front; a package script is not a security-assessment tool. */
function saCommand(words: string[]): { words: string[]; extra: string[] } {
  const extra: string[] = [];
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
      let next = at + 1;
      for (; words[next]?.startsWith("-"); next++) if (RUNNER_VALUES.has(words[next]!)) next++;
      if (/^(?:exec|dlx|x)$/.test(words[next] ?? "")) { at = next + 1; continue; }
      if (/^(?:npx|pnpx|bunx|yarn)$/.test(verb) && words[next] !== undefined && !/^(?:run|run-script)$/.test(words[next]!)) { at = next; continue; }
      break;
    }
    if (verb === "bun" && words[at + 1] === "x") { at += 2; continue; }
    if (/^(?:uv|pipx|poetry|hatch)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (verb === "uvx") {
      at++;
      const values = new Set(["--from", "--with", "--python", "--package"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (/^(?:conda|micromamba|mamba)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["-n", "--name", "-p", "--prefix", "--cwd"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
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
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (/^(?:busybox|toybox|coreutils)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const saNamed = ({ options }: SaScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/** A file a security-assessment tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
function saLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr|null:)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const saTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(saLocal).filter((target): target is string => target !== undefined))];

/** Whether a scan only asks for help or a version, or is a dry run; read from the scan, so a value spelling `--help` never suppresses a write. */
const saAsking = (scan: SaScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version. */
const saAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's base name. */
const saBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const saPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A security-assessment tool that names no file this guard can count: it only prints, or writes where only it knows. */
const SA_SILENT = (): string[] => [];

/** The file an option names, past the tool's other settings' values. */
const saOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; extraNames?: string[]; silentFlags?: string[];
} = {}) => (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, takes, new Set(options.optional ?? []));
  if (saAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  return saTargets([...saNamed(scan, ...outNames), ...saNamed(scan, ...(options.extraNames ?? []))]);
};

/** The files a base name grows: each extension appended to the value an option names. */
const saBaseFiles = (takes: Record<string, number>, names: string[], extensions: string[]) => (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, takes);
  if (saAsking(scan)) return [];
  return saTargets(saNamed(scan, ...names).flatMap((base) => extensions.map((ext) => base + ext)));
};

/** nmap and ncrack: -oN/-oX/-oG/-oS name a file, -oA a base growing .nmap, .xml and .gnmap; an attached -oXfile is the old spelling of a normal-format file named Xfile. */
const saNmap = (all: boolean) => (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const attached = args.filter((word) => /^-o[NXGSA]./.test(word)).map((word) => word.slice(2));
  const scan = saScan(args, { oN: 1, oX: 1, oG: 1, oS: 1, oA: 1, iL: 1, iR: 1, p: 1, e: 1, S: 1, g: 1,
    "source-port": 1, resume: 1, stylesheet: 1, datadir: 1, servicelib: 1, versiondb: 1, U: 1, P: 1,
    "min-rate": 1, "max-rate": 1, "host-timeout": 1, "script-args": 1, "script-args-file": 1 });
  if (saAsking(scan)) return [];
  const bases = saNamed(scan, "oA").flatMap((base) => [base + ".nmap", base + ".xml", ...(all ? [base + ".gnmap"] : [])]);
  return saTargets([...attached, ...saNamed(scan, "oN", "oX", "oG", "oS"), ...bases]);
};

/** enum4linux-ng: -oJ/-oY name a file, -oA a base growing .json, .yaml and .txt. */
const saEnum4linuxNg = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, { oJ: 1, oY: 1, oA: 1, u: 1, p: 1, w: 1, L: 1, T: 1 });
  if (saAsking(scan)) return [];
  return saTargets([...saNamed(scan, "oJ", "oY"),
    ...saNamed(scan, "oA").flatMap((base) => [base + ".json", base + ".yaml", base + ".txt"])]);
};

/** airodump-ng: -w names a prefix growing -01.cap and friends, --output-format picking which. */
const saAirodump = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, { w: 1, write: 1, c: 1, channel: 1, bssid: 1, essid: 1, "output-format": 1, r: 1, ivs: 1 });
  if (saAsking(scan)) return [];
  const kinds: Record<string, string> = { pcap: "-01.cap", csv: "-01.csv", kismet: "-01.kismet.csv",
    netxml: "-01.kismet.netxml", logcsv: "-01.log.csv" };
  const format = saNamed(scan, "output-format").at(-1);
  const suffixes = format === undefined ? Object.values(kinds)
    : format.split(",").map((kind) => kinds[kind.trim()]).filter((suffix): suffix is string => suffix !== undefined);
  return saTargets(saNamed(scan, "w", "write").flatMap((prefix) => suffixes.map((suffix) => prefix + suffix)));
};

/** John: --session names the .rec, .log and .pot files it keeps, --pot the pot file alone; --show, --test and --restore only read. */
const saJohn = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, { session: 1, pot: 1, restore: 1, wordlist: 1, rules: 1, format: 1,
    fork: 1, node: 1, config: 1, "mem-file-size": 1, encoding: 1, "input-encoding": 1, "target-encoding": 1 },
    new Set(["restore", "rules"]));
  if (saAsking(scan) || ["show", "test", "list", "stdout"].some((name) => scan.flags.has(name))) return [];
  if (saNamed(scan, "restore").length && !saNamed(scan, "session", "pot").length) return [];
  return saTargets([...saNamed(scan, "pot"),
    ...saNamed(scan, "session").flatMap((name) => [name + ".rec", name + ".log", name + ".pot"])]);
};

/** sherlock: -o names the report, --folder-output its directory, and --csv/--xlsx a file per username. */
const saSherlock = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, { o: 1, output: 1, "folder-output": 1, timeout: 1, proxy: 1, "proxy-list": 1 });
  if (saAsking(scan)) return [];
  const named = saNamed(scan, "o", "output", "folder-output");
  if (named.length) return saTargets(named);
  const ext = scan.flags.has("csv") ? ".csv" : scan.flags.has("xlsx") ? ".xlsx" : undefined;
  return ext === undefined ? [] : saTargets(scan.operands.map((name) => name + ext));
};

/** certipy: find's -output grows .txt and .json, req's -out names the certificate file. */
const saCertipy = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, { output: 1, out: 1, u: 1, username: 1, p: 1, password: 1, "dc-ip": 1,
    "target-ip": 1, "ca": 1, template: 1, upn: 1, dns: 1, pfx: 1, account: 1, hashes: 1 });
  if (saAsking(scan)) return [];
  const bases = scan.operands[0] === "find"
    ? saNamed(scan, "output").flatMap((base) => [base + ".txt", base + ".json"]) : [];
  return saTargets([...saNamed(scan, "out"), ...bases]);
};

/** searchsploit mirrors an exploit into here only under -m; searching and -p only print. */
const saSearchsploit = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, {});
  if (saAsking(scan)) return [];
  if (!scan.flags.has("m") && !scan.flags.has("mirror")) return [];
  return saTargets(scan.operands.map((name) => saBase(name)));
};

/** prowler: -o names the output directory, -F the report name inside it. */
const saProwler = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, { o: 1, "output-directory": 1, F: 1, "output-filename": 1, M: 1,
    "output-formats": 1, p: 1, profile: 1, r: 1, region: 1, f: 1, filter: 1, "compliance": 1 });
  if (saAsking(scan)) return [];
  const dir = saNamed(scan, "o", "output-directory").at(-1);
  const name = saNamed(scan, "F", "output-filename").at(-1);
  return saTargets([dir, name === undefined ? undefined : saPlace(dir, name)]);
};

/** wfuzz: -f names file,format; its -o names a printer, not a file. */
const saWfuzz = (args: string[]): string[] => {
  if (saAskingFirst(args)) return [];
  const scan = saScan(args, { f: 1, o: 1, w: 1, z: 1, d: 1, H: 1, b: 1, t: 1, s: 1, "hc": 1, "sc": 1 });
  if (saAsking(scan)) return [];
  return saTargets(saNamed(scan, "f").map((value) => value.split(",")[0]));
};

/**
 * The security-assessment tools: port and host scanners, reconnaissance and subdomain
 * enumeration, web fuzzers and vulnerability scanners, credential auditing, wireless,
 * Active Directory, cloud and fuzzing tools. Each names where its report, loot, session
 * or output goes; a target, a wordlist, a format word or a setting's value is never that
 * file, so sqlmap's -o (optimisation), ffuf's -of (format), massdns's -o (format),
 * hashcat's --outfile-format and --session, and wfuzz's -o (printer) stay silent, as do
 * the print-only tools at the end.
 */
const SA_TOOLS: Record<string, (args: string[]) => string[]> = {
  // Port, host and service scanning.
  nmap: saNmap(true),
  ncrack: saNmap(false),
  masscan: saOption({ "output-filename": 1, "output-format": 1, oJ: 1, oX: 1, oG: 1, oL: 1, oB: 1,
    p: 1, ports: 1, rate: 1, e: 1, adapter: 1, "source-ip": 1, excludefile: 1, "exclude": 1, config: 1 },
    ["output-filename"], { extraNames: ["oJ", "oX", "oG", "oL", "oB"] }),
  zmap: saOption({ o: 1, "output-file": 1, "log-file": 1, "metadata-file": 1, p: 1, "target-port": 1,
    B: 1, bandwidth: 1, r: 1, rate: 1, w: 1, whitelist: 1, b: 1, blacklist: 1, c: 1, config: 1, i: 1, interface: 1 },
    ["o", "output-file"], { extraNames: ["log-file", "metadata-file"] }),
  zgrab2: saOption({ o: 1, "output-file": 1, l: 1, "log-file": 1, m: 1, "metadata-file": 1, p: 1, port: 1,
    t: 1, timeout: 1, f: 1, "input-file": 1, senders: 1 }, ["o", "output-file"],
    { extraNames: ["l", "log-file", "m", "metadata-file"] }),
  naabu: saOption({ o: 1, output: 1, host: 1, list: 1, p: 1, port: 1, "top-ports": 1, rate: 1, c: 1,
    config: 1, "exclude-ports": 1, "exclude-hosts": 1 }, ["o", "output"]),
  unicornscan: saOption({ l: 1, logfile: 1, p: 1, ports: 1, r: 1, rate: 1, i: 1, interface: 1, m: 1, mode: 1 },
    ["l", "logfile"]),
  onesixtyone: saOption({ o: 1, c: 1, w: 1, i: 1, d: 1 }, ["o"]),
  "smtp-user-enum": saOption({ o: 1, M: 1, mode: 1, U: 1, u: 1, t: 1, p: 1, w: 1 }, ["o"]),
  enum4linux: saOption({ o: 1, u: 1, p: 1, w: 1 }, ["o"]),
  "enum4linux-ng": saEnum4linuxNg,
  // Reconnaissance: subdomains, DNS, URLs and HTTP probing.
  amass: saOption({ o: 1, json: 1, dir: 1, d: 1, domain: 1, df: 1, "domains-file": 1, config: 1, src: 1,
    "exclude": 1, "include": 1, "passive": 0 }, ["o"], { extraNames: ["json", "dir"] }),
  subfinder: saOption({ o: 1, oJ: 0, output: 1, d: 1, domain: 1, dL: 1, list: 1, config: 1, "provider-config": 1,
    r: 1, resolvers: 1, t: 1, threads: 1, timeout: 1, "max-time": 1 }, ["o", "output"]),
  sublist3r: saOption({ o: 1, output: 1, d: 1, domain: 1, t: 1, threads: 1, p: 1, ports: 1, b: 0, bruteforce: 0 },
    ["o", "output"]),
  dnsrecon: saOption({ xml: 1, csv: 1, json: 1, db: 1, d: 1, domain: 1, t: 1, type: 1, n: 1, "name-server": 1,
    D: 1, dictionary: 1, r: 1, range: 1 }, ["xml"], { extraNames: ["csv", "json", "db"] }),
  dnsenum: saOption({ o: 1, output: 1, dnsserver: 1, f: 1, file: 1, threads: 1, timeout: 1, "subfile": 1 },
    ["o", "output"]),
  fierce: saOption({ output: 1, domain: 1, "subdomain-file": 1, dnsserver: 1, delay: 1 }, ["output"]),
  theHarvester: saBaseFiles({ f: 1, filename: 1, d: 1, domain: 1, b: 1, source: 1, l: 1, limit: 1,
    S: 1, start: 1, p: 1, proxies: 1, c: 0 }, ["f", "filename"], [".xml", ".json"]),
  gau: saOption({ o: 1, providers: 1, threads: 1, retries: 1, timeout: 1, proxy: 1, blacklist: 1, mt: 1 },
    ["o"]),
  katana: saOption({ o: 1, output: 1, u: 1, list: 1, d: 1, depth: 1, c: 1, concurrency: 1, kf: 1,
    "known-files": 1, "field-scope": 1, config: 1, proxy: 1 }, ["o", "output"]),
  gospider: saOption({ o: 1, output: 1, s: 1, site: 1, S: 1, sites: 1, d: 1, depth: 1, c: 1, concurrent: 1,
    t: 1, threads: 1, "user-agent": 1, cookie: 1 }, ["o", "output"]),
  paramspider: saOption({ o: 1, output: 1, d: 1, domain: 1, exclude: 1, level: 1, quiet: 0 }, ["o", "output"]),
  arjun: saOption({ o: 1, oT: 1, u: 1, url: 1, i: 1, input: 1, t: 1, threads: 1, d: 1, delay: 1,
    "rate-limit": 1, headers: 1 }, ["o"], { extraNames: ["oT"] }),
  x8: saOption({ o: 1, output: 1, u: 1, url: 1, w: 1, wordlist: 1, X: 1, method: 1, H: 1, header: 1,
    c: 1, concurrency: 1 }, ["o", "output"]),
  waymore: saOption({ oU: 1, oR: 1, i: 1, input: 1, mode: 1, "filter-responses-only": 0, xap: 1, xat: 1 },
    ["oU"], { extraNames: ["oR"] }),
  httpx: saOption({ o: 1, output: 1, u: 1, target: 1, l: 1, list: 1, p: 1, ports: 1, t: 1, threads: 1,
    timeout: 1, proxy: 1, config: 1, "status-code": 0 }, ["o", "output"]),
  dnsx: saOption({ o: 1, output: 1, l: 1, list: 1, d: 1, domain: 1, r: 1, resolver: 1, t: 1, threads: 1,
    resp: 0 }, ["o", "output"]),
  tlsx: saOption({ o: 1, output: 1, u: 1, host: 1, l: 1, list: 1, p: 1, port: 1, c: 1, concurrency: 1,
    timeout: 1 }, ["o", "output"]),
  cdncheck: saOption({ o: 1, output: 1, i: 1, input: 1, l: 1, list: 1 }, ["o", "output"]),
  asnmap: saOption({ o: 1, output: 1, a: 1, asn: 1, d: 1, domain: 1, i: 1, ip: 1, org: 1 }, ["o", "output"]),
  mapcidr: saOption({ o: 1, output: 1, cidr: 1, l: 1, list: 1, count: 1, "aggregate": 0 }, ["o", "output"]),
  uncover: saOption({ o: 1, output: 1, q: 1, query: 1, e: 1, engine: 1, l: 1, limit: 1, config: 1 },
    ["o", "output"]),
  chaos: saOption({ o: 1, output: 1, d: 1, domain: 1, key: 1, count: 0 }, ["o", "output"]),
  shuffledns: saOption({ o: 1, output: 1, d: 1, domain: 1, list: 1, r: 1, resolver: 1, w: 1, wordlist: 1,
    mode: 1, t: 1, threads: 1 }, ["o", "output"]),
  alterx: saOption({ o: 1, output: 1, l: 1, list: 1, p: 1, pattern: 1, limit: 1 }, ["o", "output"]),
  cloudlist: saOption({ o: 1, output: 1, provider: 1, config: 1, host: 1 }, ["o", "output"]),
  tldfinder: saOption({ o: 1, output: 1, d: 1, domain: 1, l: 1, list: 1 }, ["o", "output"]),
  urlfinder: saOption({ o: 1, output: 1, d: 1, domain: 1, l: 1, list: 1, config: 1 }, ["o", "output"]),
  puredns: saOption({ w: 1, write: 1, "write-wildcards": 1, "write-massdns": 1, r: 1, resolvers: 1,
    "rate-limit": 1, "wildcard-batch": 1, config: 1 }, ["w", "write"],
    { extraNames: ["write-wildcards", "write-massdns"] }),
  massdns: saOption({ w: 1, o: 1, r: 1, s: 1, c: 1, t: 1 }, ["w"]),
  zdns: saOption({ "output-file": 1, "name-servers": 1, "input-file": 1, threads: 1, timeout: 1,
    "local-addr": 1 }, ["output-file"]),
  "interactsh-client": saOption({ o: 1, output: 1, server: 1, token: 1, n: 1, "number": 1, poll: 1 },
    ["o", "output"]),
  // Web content discovery and fuzzing.
  ffuf: saOption({ o: 1, od: 1, of: 1, "debug-log": 1, "audit-log": 1, u: 1, url: 1, w: 1, wordlist: 1,
    H: 1, header: 1, d: 1, data: 1, X: 1, method: 1, t: 1, threads: 1, config: 1, request: 1, mode: 1,
    mc: 1, fc: 1, ms: 1, fs: 1 }, ["o"], { extraNames: ["od", "debug-log", "audit-log"] }),
  gobuster: saOption({ o: 1, output: 1, u: 1, url: 1, w: 1, wordlist: 1, d: 1, domain: 1, t: 1, threads: 1,
    a: 1, useragent: 1, x: 1, extensions: 1, s: 1, "status-codes": 1, timeout: 1, proxy: 1 }, ["o", "output"]),
  feroxbuster: saOption({ o: 1, output: 1, u: 1, url: 1, w: 1, wordlist: 1, config: 1, t: 1, threads: 1,
    d: 1, depth: 1, x: 1, extensions: 1, "status-codes": 1, proxy: 1, "user-agent": 1 }, ["o", "output"]),
  dirsearch: saOption({ o: 1, output: 1, u: 1, url: 1, w: 1, wordlists: 1, format: 1, e: 1, extensions: 1,
    t: 1, threads: 1, "user-agent": 1, cookie: 1, proxy: 1, config: 1 }, ["o", "output"]),
  dirb: saOption({ o: 1, a: 1, c: 1, H: 1, p: 1, P: 1, u: 1, x: 1, z: 1 }, ["o"]),
  wfuzz: saWfuzz,
  dalfox: saOption({ o: 1, output: 1, w: 1, worker: 1, "user-agent": 1, cookie: 1, header: 1, data: 1,
    "custom-payload": 1, config: 1, format: 1 }, ["o", "output"]),
  // Vulnerability and CMS scanning, TLS auditing.
  nuclei: saOption({ o: 1, output: 1, je: 1, "json-export": 1, se: 1, "sarif-export": 1, me: 1,
    "markdown-export": 1, "store-resp-dir": 1, u: 1, target: 1, l: 1, list: 1, t: 1, templates: 1,
    config: 1, severity: 1, tags: 1, c: 1, concurrency: 1, "rate-limit": 1, timeout: 1, proxy: 1 },
    ["o", "output"], { extraNames: ["je", "json-export", "se", "sarif-export", "me", "markdown-export", "store-resp-dir"] }),
  nikto: saOption({ o: 1, output: 1, Save: 1, Format: 1, host: 1, config: 1, Tuning: 1, evasion: 1,
    Display: 1, Pause: 1, port: 1, root: 1, id: 1, useragent: 1, vhost: 1, "Cgidirs": 1, ask: 1 },
    ["o", "output"], { extraNames: ["Save"] }),
  wpscan: saOption({ o: 1, output: 1, url: 1, format: 1, e: 1, enumerate: 1, "api-token": 1, U: 1,
    usernames: 1, P: 1, passwords: 1, "user-agent": 1, proxy: 1, "max-threads": 1 }, ["o", "output"]),
  whatweb: saOption({ "log-json": 1, "log-xml": 1, "log-verbose": 1, "log-errors": 1, "log-sql": 1,
    a: 1, aggression: 1, "user-agent": 1, proxy: 1, "max-threads": 1, "input-file": 1 }, ["log-json"],
    { extraNames: ["log-xml", "log-verbose", "log-errors", "log-sql"] }),
  wafw00f: saOption({ o: 1, output: 1, f: 1, format: 1, i: 1, input: 1, a: 0, "findall": 0 }, ["o", "output"]),
  "testssl.sh": saOption({ logfile: 1, jsonfile: 1, csvfile: 1, htmlfile: 1, outfile: 1, log: 1, json: 1,
    csv: 1, html: 1, "openssl": 1, "connect-timeout": 1, "openssl-timeout": 1, "file": 1, "mode": 1 },
    ["logfile"], { optional: ["log", "json", "csv", "html"],
      extraNames: ["jsonfile", "csvfile", "htmlfile", "outfile", "log", "json", "csv", "html"] }),
  testssl: saOption({ logfile: 1, jsonfile: 1, csvfile: 1, htmlfile: 1, outfile: 1, log: 1, json: 1,
    csv: 1, html: 1, "openssl": 1, "connect-timeout": 1, "openssl-timeout": 1, "file": 1, "mode": 1 },
    ["logfile"], { optional: ["log", "json", "csv", "html"],
      extraNames: ["jsonfile", "csvfile", "htmlfile", "outfile", "log", "json", "csv", "html"] }),
  sslyze: saOption({ json_out: 1, targets_in: 1, "tlsv1": 0, "tlsv1_1": 0, "tlsv1_2": 0, "tlsv1_3": 0 },
    ["json_out"]),
  sslscan: saOption({ xml: 1, json: 1, "no-colour": 0, "no-color": 0, "show-certificate": 0, "tlsall": 0 },
    ["xml"], { extraNames: ["json"] }),
  "zap.sh": saOption({ quickout: 1, quickurl: 1, dir: 1, config: 1, o: 1, port: 1, host: 1, "newsession": 1,
    session: 1, script: 1 }, ["quickout"]),
  // Injection.
  sqlmap: saOption({ "output-dir": 1, "traffic-file": 1, t: 1, u: 1, url: 1, m: 1, bulkfile: 1, r: 1,
    requestfile: 1, data: 1, cookie: 1, "user-agent": 1, level: 1, risk: 1, threads: 1, dbms: 1,
    "dump-format": 1, "csv-del": 1, "session-file": 1, "har-file": 1, config: 1 },
    ["output-dir"], { extraNames: ["traffic-file", "t"], silentFlags: ["purge-output"] }),
  commix: saOption({ "output-dir": 1, u: 1, url: 1, data: 1, cookie: 1, "user-agent": 1, level: 1,
    config: 1, "request-file": 1 }, ["output-dir"]),
  // Credential auditing and wordlists.
  hydra: saOption({ o: 1, b: 1, l: 1, L: 1, p: 1, P: 1, C: 1, t: 1, tasks: 1, s: 1, port: 1, m: 1,
    module: 1, w: 1, W: 1, e: 1, x: 1, M: 1, "output-format": 1 }, ["o"]),
  medusa: saOption({ O: 1, h: 1, H: 1, u: 1, U: 1, p: 1, P: 1, M: 1, m: 1, n: 1, t: 1, T: 1, e: 1, s: 1 },
    ["O"]),
  crowbar: saOption({ o: 1, output: 1, b: 1, brute: 1, s: 1, server: 1, u: 1, username: 1, C: 1,
    passlist: 1, S: 1, "server-file": 1, n: 1, "thread-count": 1, p: 1, port: 1 }, ["o", "output"]),
  hashcat: saOption({ o: 1, outfile: 1, "debug-file": 1, "potfile-path": 1, "restore-file-path": 1,
    m: 1, "hash-type": 1, a: 1, "attack-mode": 1, r: 1, rules: 1, session: 1, "outfile-format": 1,
    p: 1, separator: 1, "markov-hcstat2": 1, "brain-session": 1, runtime: 1, "status-timer": 1 },
    ["o", "outfile"], { extraNames: ["debug-file", "potfile-path", "restore-file-path"],
      silentFlags: ["show", "left", "stdout", "benchmark", "keyspace", "identify", "example-hashes"] }),
  john: saJohn,
  crunch: saOption({ o: 1, b: 1, c: 1, d: 1, e: 1, f: 1, l: 1, p: 1, q: 1, s: 1, t: 1, u: 1, z: 1 }, ["o"]),
  cewl: saOption({ w: 1, write: 1, d: 1, depth: 1, m: 1, "min-word-length": 1, "max-word-length": 1,
    "user-agent": 1, "proxy-host": 1, "proxy-port": 1, "auth-type": 1, "auth-user": 1, "auth-pass": 1 },
    ["w", "write"]),
  rsmangler: saOption({ o: 1, output: 1, f: 1, file: 1, "min-length": 1, "max-length": 1 }, ["o", "output"]),
  // Wireless.
  "aircrack-ng": saOption({ l: 1, w: 1, b: 1, e: 1, a: 1, n: 1, p: 1, q: 0 }, ["l"]),
  "airodump-ng": saAirodump,
  hcxdumptool: saOption({ w: 1, i: 1, interface: 1, "filterlist_ap": 1, "filterlist_client": 1, rds: 1,
    "rds_max": 1, "bpfc": 1 }, ["w"]),
  hcxpcapngtool: saOption({ o: 1, E: 1, I: 1, U: 1, R: 1, "csv": 1, "raw": 1, "raw_out": 1, "nonce-error-corrections": 1 },
    ["o"], { extraNames: ["E", "I", "U", "R", "csv", "raw", "raw_out"] }),
  // Exploitation frameworks and Active Directory.
  msfconsole: saOption({ o: 1, output: 1, r: 1, resource: 1, x: 1, execute: 1, "environment": 1, "yaml": 1 },
    ["o", "output"]),
  msfvenom: saOption({ o: 1, out: 1, p: 1, payload: 1, f: 1, format: 1, e: 1, encoder: 1, b: 1,
    "bad-chars": 1, a: 1, arch: 1, platform: 1, i: 1, iterations: 1, s: 1, space: 1, "template": 1 },
    ["o", "out"]),
  searchsploit: saSearchsploit,
  "secretsdump.py": saBaseFiles({ outputfile: 1, "just-dc": 0, "just-dc-ntlm": 0, hashes: 1, "dc-ip": 1 },
    ["outputfile"], [".ntds", ".sam", ".secrets"]),
  "impacket-secretsdump": saBaseFiles({ outputfile: 1, "just-dc": 0, "just-dc-ntlm": 0, hashes: 1, "dc-ip": 1 },
    ["outputfile"], [".ntds", ".sam", ".secrets"]),
  "GetUserSPNs.py": saOption({ outputfile: 1, "dc-ip": 1, request: 0, hashes: 1 }, ["outputfile"]),
  "impacket-GetUserSPNs": saOption({ outputfile: 1, "dc-ip": 1, request: 0, hashes: 1 }, ["outputfile"]),
  "GetNPUsers.py": saOption({ outputfile: 1, "dc-ip": 1, "usersfile": 1, format: 1, hashes: 1 }, ["outputfile"]),
  "impacket-GetNPUsers": saOption({ outputfile: 1, "dc-ip": 1, "usersfile": 1, format: 1, hashes: 1 }, ["outputfile"]),
  "ntlmrelayx.py": saOption({ l: 1, lootdir: 1, of: 1, logfile: 1, t: 1, target: 1, tf: 1, targets: 1,
    "smb2support": 0, "socks": 0 }, ["l", "lootdir"], { extraNames: ["of", "logfile"] }),
  "impacket-ntlmrelayx": saOption({ l: 1, lootdir: 1, of: 1, logfile: 1, t: 1, target: 1, tf: 1, targets: 1,
    "smb2support": 0, "socks": 0 }, ["l", "lootdir"], { extraNames: ["of", "logfile"] }),
  certipy: saCertipy,
  kerbrute: saOption({ o: 1, output: 1, d: 1, domain: 1, "dc": 1, t: 1, threads: 1, "user-file": 1,
    "password-file": 1 }, ["o", "output"]),
  ldapdomaindump: saOption({ o: 1, outdir: 1, u: 1, user: 1, p: 1, password: 1, "auth-method": 1 },
    ["o", "outdir"]),
  adidnsdump: saOption({ o: 1, output: 1, u: 1, username: 1, p: 1, password: 1, "dc-ip": 1, "zone": 1 },
    ["o", "output"]),
  netexec: saOption({ log: 1, u: 1, username: 1, p: 1, password: 1, H: 1, hash: 1, d: 1, domain: 1,
    "local-auth": 0, "shares": 0, "users": 0 }, ["log"]),
  crackmapexec: saOption({ log: 1, u: 1, username: 1, p: 1, password: 1, H: 1, hash: 1, d: 1, domain: 1,
    "local-auth": 0, "shares": 0, "users": 0 }, ["log"]),
  "evil-winrm": saOption({ l: 1, log: 1, i: 1, ip: 1, u: 1, user: 1, p: 1, password: 1, H: 1, hash: 1,
    s: 1, scripts: 1, e: 1, executables: 1 }, ["l", "log"]),
  // Interception.
  mitmdump: saOption({ w: 1, "save-stream-file": 1, "flow-detail": 1, p: 1, "listen-port": 1,
    "listen-host": 1, mode: 1, s: 1, scripts: 1, "set": 1 }, ["w", "save-stream-file"]),
  mitmproxy: saOption({ w: 1, "save-stream-file": 1, "flow-detail": 1, p: 1, "listen-port": 1,
    "listen-host": 1, mode: 1, s: 1, scripts: 1, "set": 1 }, ["w", "save-stream-file"]),
  mitmweb: saOption({ w: 1, "save-stream-file": 1, "flow-detail": 1, p: 1, "listen-port": 1,
    "listen-host": 1, mode: 1, s: 1, scripts: 1, "set": 1, "web-port": 1 }, ["w", "save-stream-file"]),
  ettercap: (args) => {
    if (saAskingFirst(args)) return [];
    const scan = saScan(args, { l: 1, logfile: 1, L: 1, "logfile-prefix": 1, w: 1, write: 1, i: 1,
      interface: 1, M: 1, mitm: 1, P: 1, plugin: 1, o: 1, "only-mitm": 0 });
    if (saAsking(scan)) return [];
    return saTargets([...saNamed(scan, "l", "logfile", "w", "write"),
      ...saNamed(scan, "L", "logfile-prefix").flatMap((prefix) => [prefix + ".eci", prefix + ".ecp"])]);
  },
  dnschef: saOption({ logfile: 1, interface: 1, port: 1, nameservers: 1, file: 1, "fakeip": 1,
    "fakedomains": 1 }, ["logfile"]),
  // Cloud and Kubernetes auditing.
  prowler: saProwler,
  scoutsuite: saOption({ "report-dir": 1, "report-name": 1, profile: 1, region: 1, "aws-access-key-id": 1,
    "aws-secret-access-key": 1, "no-browser": 0 }, ["report-dir"]),
  cloudfox: saOption({ o: 1, outdir: 1, p: 1, profile: 1, "aws-regions": 1, "verbosity": 1 }, ["o", "outdir"]),
  "kube-bench": saOption({ outputfile: 1, config: 1, benchmark: 1, targets: 1, json: 0 }, ["outputfile"]),
  // Fuzzing harnesses.
  "afl-fuzz": saOption({ o: 1, i: 1, M: 1, S: 1, m: 1, t: 1, x: 1, f: 1, "dict": 1 }, ["o"]),
  "afl-showmap": saOption({ o: 1, t: 1, m: 1, q: 0, c: 0 }, ["o"]),
  honggfuzz: saOption({ report: 1, W: 1, workspace: 1, i: 1, input: 1, n: 1, threads: 1, "run-time": 1,
    "dict": 1, "linux_perf_ipt_block": 0 }, ["report"], { extraNames: ["W", "workspace"] }),
  // People search.
  sherlock: saSherlock,
  h8mail: saOption({ o: 1, output: 1, t: 1, targets: 1, c: 1, config: 1, "chase": 1 }, ["o", "output"]),
  // Print-only, or writing only where only the tool knows.
  rustscan: SA_SILENT,
  "arp-scan": SA_SILENT,
  fping: SA_SILENT,
  hping3: SA_SILENT,
  assetfinder: SA_SILENT,
  waybackurls: SA_SILENT,
  hakrawler: SA_SILENT,
  notify: SA_SILENT,
  "bloodhound-python": SA_SILENT,
  responder: SA_SILENT,
  ldapsearch: SA_SILENT,
  smbclient: SA_SILENT,
  spiderfoot: SA_SILENT,
  wifite: SA_SILENT,
  kismet: SA_SILENT,
};

/** A Python module run as a security-assessment tool: `python3 -m sqlmap …` is sqlmap. */
const SA_MODULES: Record<string, string> = {
  sqlmap: "sqlmap", sslyze: "sslyze", wafw00f: "wafw00f", commix: "commix", dirsearch: "dirsearch",
  paramspider: "paramspider", arjun: "arjun", sherlock: "sherlock", theHarvester: "theHarvester",
  dnsrecon: "dnsrecon", sublist3r: "sublist3r", scoutsuite: "scoutsuite", h8mail: "h8mail",
};

/** The files a security-assessment tool in this segment writes, runner and all. */
function securityAssessmentWrites(words: string[]): string[] {
  const { words: command, extra } = saCommand(words);
  if (/^python[0-9.]*$/.test(command[0] ?? "") && command[1] === "-m"
    && Object.hasOwn(SA_MODULES, command[2] ?? "")) {
    const tool = SA_TOOLS[SA_MODULES[command[2]!]!]!;
    return saTargets([...extra, ...tool(command.slice(3))]);
  }
  const tool = Object.hasOwn(SA_TOOLS, command[0] ?? "") ? SA_TOOLS[command[0]!]! : undefined;
  return saTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a security-assessment tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...securityAssessmentWrites(words)]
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
