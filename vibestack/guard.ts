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

/** One reverse-engineering tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface ReScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a decompiler's or binary tool's arguments past its settings' values, so
 * `jadx -d gen/out app.apk`, `apktool d -o gen/out app.apk`
 * and `foremost -i disk.img -o gen/carved` write only what they name:
 * `--outputdir=gen/out`, `--outputdir gen/out`, `-ogen/out` and a
 * single-dash long option all name the same setting, an option that takes
 * several values takes them all (a count of -1 takes every word up to the
 * next option), an option whose value is optional and attached-only
 * records an empty value and never swallows the operand, and `--` ends the options. A letter's meaning is the
 * tool's: apktool's `-o` names the output where tsk_recover's `-o` is a
 * sector offset, jadx's `-d` names the output directory where binwalk's
 * `-d` caps recursion depth, and foremost's `-i` names the input image
 * where ilspycmd's `-i` is only a flag. Option tables
 * are read with `Object.hasOwn`, so `--constructor` is an unknown flag,
 * never a setting, and a known setting's value is consumed even when it
 * spells `--help` or `--dry-run`, so neither suppresses the write it
 * merely names.
 */
function reScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): ReScan {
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
    if (word.startsWith("--") || (word.length > 2 && countOf(word.slice(1).split("=")[0]!) !== undefined)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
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
      if (attached) record(letter, attached);
      else at = consume(letter, count, at);
      break;
    }
  }
  return { operands, options, flags };
}

/**
 * A segment's command with a delegating runner taken off its front, and a
 * tool fetched or run by name read as the tool itself: `uv run jadx
 * -d gen/out app.apk`, `python3 -m binwalk -e firmware.bin`,
 * `java -jar cfr-0.152.jar app.jar --outputdir gen/out` (the jar's name
 * says which decompiler it is), `xvfb-run -a -e gen/xvfb.err jadx -d
 * gen/out app.apk` (whose own `-e` error file is a write too) and
 * `timeout 60 foremost -i disk.img -o gen/carved`. A package script
 * (`pnpm run decompile`) is not a decompiler.
 */
function reCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (verb === "xvfb-run") {
      at++;
      const values = new Set(["-n", "--server-num", "-s", "--server-args", "-e", "--error-file", "-f", "--auth-file", "-w", "--wait"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        const eq = word.indexOf("=");
        const name = eq === -1 ? word : word.slice(0, eq);
        if (/^(?:-e|--error-file)$/.test(name)) extra.push(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1));
        if (eq === -1 && values.has(name)) at++;
      }
      continue;
    }
    if (/^(?:mpirun|mpiexec|orterun|srun|aprun|jsrun)$/.test(verb)) {
      at++;
      const values = new Set(["-np", "-n", "-N", "--np", "--n", "-hostfile", "--hostfile", "-machinefile", "--machinefile",
        "-ppn", "--map-by", "--bind-to", "--rank-by", "-x", "--export", "-env", "--chdir", "-w", "--wd", "--workdir",
        "-p", "--partition", "-A", "--account", "-t", "--time", "-c", "--cpus-per-task", "--mem", "-J", "--job-name",
        "--nodes", "--ntasks", "--ntasks-per-node", "--gpus", "--gres", "-d", "--dependency", "-q", "--qos"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        const eq = word.indexOf("=");
        const name = eq === -1 ? word : word.slice(0, eq);
        if (/^(?:-o|--output|-e|--error)$/.test(name)) extra.push(eq === -1 ? words[at + 1] ?? "" : word.slice(eq + 1));
        if (eq === -1 && (values.has(name) || /^(?:-o|--output|-e|--error)$/.test(name))) at++;
        else if (eq === -1 && /^-[a-zA-Z]$/.test(word) && "npNwptcAJ".includes(word[1]!)) at++;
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
  if (/^python[0-9.]*$/.test(rest[0] ?? "") && rest[1] === "-m" && rest[2] !== undefined) {
    if (/^(?:binwalk|uncompyle6|decompyle3)$/.test(rest[2])) return { words: [rest[2], ...rest.slice(3)], extra };
    return { words: rest, extra };
  }
  if (rest[0] === "java") {
    let jar = "", at2 = 1;
    for (; at2 < rest.length; at2++) {
      const word = rest[at2]!;
      if (word === "-jar") { jar = rest[at2 + 1] ?? ""; at2 += 2; break; }
      if (/^(?:-cp|-classpath|--class-path)$/.test(word)) { jar = rest[at2 + 1] ?? ""; at2 += 2; break; }
      if (!word.startsWith("-")) break;
    }
    const name = path.basename(jar).toLowerCase();
    const tool = /cfr/.test(name) ? "cfr"
      : /vineflower/.test(name) ? "vineflower"
      : /quiltflower/.test(name) ? "quiltflower"
      : /fernflower|java-decompiler/.test(name) ? "fernflower"
      : /procyon/.test(name) ? "procyon"
      : /jadx/.test(name) ? "jadx"
      : /apktool/.test(name) ? "apktool"
      : /baksmali/.test(name) ? "baksmali"
      : /smali/.test(name) ? "smali"
      : /dex2jar/.test(name) ? "dex2jar"
      : /jd-cli/.test(name) ? "jd-cli" : "";
    const args = rest.slice(at2).filter((word) => !/^org\.jetbrains\.java\.decompiler\./.test(word));
    return { words: tool ? [tool, ...args] : rest, extra };
  }
  if (rest[0] === "flatpak" && rest[1] === "run") {
    let at2 = 2;
    for (; rest[at2]?.startsWith("-"); at2++) if (/^(?:--env|--filesystem|--device|--socket|--share|--talk-name|--own-name|--system-talk-name|--system-own-name|--persist|--branch|--arch|--command)$/.test(rest[at2]!.split("=")[0]!) && !rest[at2]!.includes("=")) at2++;
    const app = (rest[at2] ?? "").split(".").at(-1)?.toLowerCase() ?? "";
    return { words: [app, ...rest.slice(at2 + 1)], extra };
  }
  if (rest[0] === "snap" && rest[1] === "run") return { words: [path.basename(rest[2] ?? ""), ...rest.slice(3)], extra };
  if (/^(?:busybox|toybox)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  if (/^(?:python[0-9.]*|perl|ruby|node)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const reNamed = ({ options }: ReScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a decompiler or binary tool can be said to write: not stdout, a device such as /dev/sda, a URL, or
 * a name only the shell can resolve.
 */
function reLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const reTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(reLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function reSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += (Object.hasOwn(takes, body) ? takes[body]! : 0);
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === letters.length - 1) at += takes[letters[first]!]!;
  }
  return ["", []];
}

/**
 * Whether a scan only asks for help or a version, or is a dry run, so it
 * writes nothing. Read from the scan, not the raw words: `--help` or
 * `--dry-run` consumed as a known setting's value (`jadx --single-class --help -d gen/out app.apk`,
 * `foremost -t --dry-run -o gen/carved`) is a value,
 * never a request, and does not suppress the write.
 */
const reAsking = (scan: ReScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version (`jadx --help`, `apktool help`). */
const reAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/app.apk` is `gen/app`, and a name with no extension is itself. */
const reStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name: `gen/app.apk` is `app.apk`. */
const reBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const rePlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A reverse-engineering tool that names no file this guard can count: it only prints, lists, or opens a GUI. */
const RE_SILENT = (): string[] => [];

/**
 * The file a decompiler or binary tool writes when an option names it, past
 * its other settings' values: `jadx -d gen/out app.apk`,
 * `cfr app.jar --outputdir gen/out` and `foremost -i disk.img -o
 * gen/carved`, where `-i` is the input image. A fixed default name counts
 * when no option does (`baksmali disassemble classes.dex` writes `out/`),
 * and a default derived from the input counts too (`dex2jar app.apk`
 * writes `app-dex2jar.jar` beside it in the working directory).
 */
const reOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[];
  defaultFile?: string | ((operands: string[]) => string | undefined);
  needsOperand?: boolean; extraNames?: string[];
} = {}) => (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const scan = reScan(args, takes, new Set(options.optional ?? []));
  if (reAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = reNamed(scan, ...(options.extraNames ?? []));
  const rawNamed = reNamed(scan, ...outNames);
  if (rawNamed.length) return reTargets([...rawNamed, ...extra]);
  if (options.needsOperand && !scan.operands.length) return reTargets(extra);
  const fallback = typeof options.defaultFile === "function"
    ? options.defaultFile(scan.operands) : options.defaultFile;
  return reTargets([fallback, ...extra]);
};

/**
 * The destination operand a tool writes after its input operand:
 * `vineflower app.jar gen/out`, `yarac rules.yar gen/rules.yarc`,
 * `tsk_recover disk.img gen/recovered` (whose `-o` is a sector offset,
 * never the output) and `zipalign 4 in.apk gen/out.apk`. One operand
 * alone is only the input, and a check flag writes none.
 */
const reLastOperand = (takes: Record<string, number>, options: { silentFlags?: string[] } = {}) =>
  (args: string[]): string[] => {
    if (reAskingFirst(args)) return [];
    const scan = reScan(args, takes);
    if (reAsking(scan)) return [];
    if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
    return scan.operands.length >= 2 ? reTargets(scan.operands.slice(-1)) : [];
  };

/**
 * A binary editor that rewrites its operand in place unless an option
 * names a separate output: `strip gen/app`, `upx gen/app` and
 * `patchelf --set-rpath /opt/lib gen/app` rewrite the operand, while
 * `strip -o gen/app.stripped gen/app` and `upx -o gen/app.packed gen/app`
 * write the named file instead. A test, list or print-only run writes none.
 */
const reInPlace = (takes: Record<string, number>, outNames: string[], options: {
  silentFlags?: string[]; allOperands?: boolean; needsChange?: string[]; alsoOperands?: boolean;
} = {}) => (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const scan = reScan(args, takes);
  if (reAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const named = reTargets(reNamed(scan, ...outNames));
  if (named.length) return options.alsoOperands ? reTargets([...named, ...scan.operands]) : named;
  if (options.needsChange
    && !options.needsChange.some((name) => scan.options.has(name) || scan.flags.has(name))) return [];
  return reTargets(options.allOperands ? scan.operands : scan.operands.slice(0, 1));
};

/** jadx: `-d` names the output directory (`-ds`/`-dr` its source and resource halves); with none, `sources/` and `resources/` land in the working directory, and `plugins` writes none here. */
const reJadx = (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const scan = reScan(args, {
    d: 1, "output-dir": 1, ds: 1, "output-dir-src": 1, dr: 1, "output-dir-res": 1,
    j: 1, "threads-count": 1, m: 1, "decompilation-mode": 1, "single-class": 1,
    "single-class-output": 1, "output-format": 1, "deobf-min": 1, "deobf-max": 1,
    "deobf-whitelist": 1, "mappings-path": 1, config: 1, "log-level": 1,
    r: 0, "no-res": 0, s: 0, "no-src": 0, e: 0, "export-gradle": 0,
    "show-bad-code": 0, deobf: 0, "no-debug-info": 0, "no-inline-anonymous": 0,
  });
  if (reAsking(scan) || scan.operands[0] === "plugins" || !scan.operands.length) return [];
  const rawNamed = reNamed(scan, "d", "output-dir", "ds", "output-dir-src", "dr", "output-dir-res", "single-class-output");
  if (rawNamed.length) return reTargets(rawNamed);
  const out: string[] = [];
  if (!scan.flags.has("s") && !scan.flags.has("no-src")) out.push("sources");
  if (!scan.flags.has("r") && !scan.flags.has("no-res")) out.push("resources");
  return out;
};

/** apktool: `d` decodes to `-o` or a directory named for the apk, `b` rebuilds to `-o`; installing a framework writes none here. */
const reApktool = (args: string[]): string[] => {
  const [sub, rest] = reSub(args, { p: 1, "frame-path": 1 });
  if (!/^(?:d|decode|b|build)$/.test(sub)) return [];
  const scan = reScan(rest, {
    o: 1, output: 1, p: 1, "frame-path": 1, t: 1, "frame-tag": 1,
    f: 0, force: 0, s: 0, "no-src": 0, r: 0, "no-res": 0, "no-assets": 0,
    "use-aapt2": 0, "copy-original": 0, "keep-broken-res": 0,
  });
  if (reAsking(scan)) return [];
  const named = reTargets(reNamed(scan, "o", "output"));
  if (named.length) return named;
  return /^(?:d|decode)$/.test(sub) && scan.operands[0]
    ? reTargets([reBase(reStem(scan.operands[0]))]) : [];
};

/** baksmali: `disassemble` writes smali to `-o` or `out/`; `list` only prints. A bare dex operand is the old spelling of the same. */
const reBaksmali = (args: string[]): string[] => {
  const [sub, rest] = reSub(args);
  const disassembling = /^(?:d|disassemble|deodex)$/.test(sub);
  if (!disassembling && !/\.(?:dex|odex|oat)$/.test(sub)) return [];
  const scan = reScan(disassembling ? rest : args, {
    o: 1, output: 1, a: 1, api: 1, j: 1, jobs: 1, b: 0, "no-debug-info": 0,
    l: 0, locals: 0, "sequential-labels": 0, "code-offsets": 0,
  });
  if (reAsking(scan)) return [];
  const named = reTargets(reNamed(scan, "o", "output"));
  return named.length ? named : ["out"];
};

/** smali: `assemble` writes the dex to `-o` or `out.dex`; a bare smali directory is the old spelling of the same. */
const reSmali = (args: string[]): string[] => {
  const [sub, rest] = reSub(args);
  const assembling = /^(?:a|assemble)$/.test(sub);
  if (!assembling && !sub) return [];
  const scan = reScan(assembling ? rest : args, { o: 1, output: 1, a: 1, api: 1, j: 1, jobs: 1 });
  if (reAsking(scan)) return [];
  const named = reTargets(reNamed(scan, "o", "output"));
  return named.length ? named : ["out.dex"];
};

/** binwalk: a signature scan only prints; `-e` extracts into `_<file>.extracted`, under `-C` when named, and `-f` names a log file either way. Its `-o` is a scan offset, never the output. */
const reBinwalk = (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const scan = reScan(args, {
    C: 1, directory: 1, d: 1, depth: 1, o: 1, offset: 1, O: 1, base: 1,
    l: 1, length: 1, j: 1, size: 1, n: 1, count: 1, y: 1, include: 1,
    x: 1, exclude: 1, D: 1, dd: 1, f: 1, log: 1,
    e: 0, extract: 0, M: 0, matryoshka: 0, B: 0, signature: 0, E: 0, entropy: 0,
    A: 0, opcodes: 0, z: 0, carve: 0, r: 0, rm: 0, v: 0, verbose: 0, q: 0, quiet: 0,
  });
  if (reAsking(scan)) return [];
  const out = reTargets(reNamed(scan, "f", "log"));
  const extracting = scan.flags.has("e") || scan.flags.has("extract")
    || scan.options.has("D") || scan.options.has("dd");
  if (!extracting) return out;
  const dir = reNamed(scan, "C", "directory").at(-1);
  const depth = reNamed(scan, "d").at(-1);
  if (dir === undefined && depth !== undefined && !/^\d+$/.test(depth)) out.push(depth);
  else for (const input of scan.operands) {
    const extracted = `_${reBase(input)}.extracted`;
    out.push(dir === undefined ? extracted : rePlace(dir, extracted));
  }
  return reTargets(out);
};

/** analyzeHeadless: the first operand is the Ghidra project directory it creates, and `-log`/`-scriptlog` name its log files; `-import` names the binary it reads. */
const reAnalyzeHeadless = (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const scan = reScan(args, {
    import: 1, log: 1, scriptlog: 1, scriptPath: 1, propertiesPath: 1,
    loader: 1, cspec: 1, processor: 1, analysisTimeoutPerFile: 1, keystore: 1,
    postScript: -1, preScript: -1, process: 1, commit: 1,
    deleteProject: 0, noanalysis: 0, overwrite: 0, readOnly: 0,
  }, new Set(["process", "commit"]));
  if (reAsking(scan)) return [];
  return reTargets([scan.operands[0], ...reNamed(scan, "log", "scriptlog")]);
};

/** radare2 and rizin: analysis only prints; `-w` opens the operand binary for writing and rewrites it. */
const reRadare = (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const scan = reScan(args, {
    a: 1, arch: 1, b: 1, bits: 1, c: 1, e: 1, i: 1, s: 1, B: 1, m: 1,
    p: 1, project: 1, P: 1, k: 1, o: 1, f: 1, F: 1,
    w: 0, write: 0, q: 0, N: 0, n: 0, L: 0, d: 0, debug: 0, A: 0,
  });
  if (reAsking(scan)) return [];
  return scan.flags.has("w") || scan.flags.has("write")
    ? reTargets(scan.operands.slice(0, 1)) : [];
};

/** objcopy: the last operand is the output, one operand alone is rewritten in place, and each `--dump-section name=file` writes its file beside it. */
const reObjcopy = (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const scan = reScan(args, {
    O: 1, "output-target": 1, I: 1, "input-target": 1, F: 1, target: 1,
    b: 1, "byte": 1, j: 1, "only-section": 1, R: 1, "remove-section": 1,
    G: 1, "keep-global-symbol": 1, K: 1, "keep-symbol": 1, N: 1, "strip-symbol": 1,
    L: 1, "localize-symbol": 1, W: 1, "weaken-symbol": 1,
    "add-section": 1, "update-section": 1, "dump-section": 1,
    "add-gnu-debuglink": 1, "set-section-flags": 1, "set-section-alignment": 1,
    "change-section-address": 1, "change-section-vma": 1, "change-section-lma": 1,
    "set-start": 1, "change-start": 1, "adjust-vma": 1, "gap-fill": 1, "pad-to": 1,
    S: 0, "strip-all": 0, g: 0, "strip-debug": 0, "only-keep-debug": 0,
    "strip-unneeded": 0, "weaken": 0, "discard-all": 0,
  });
  if (reAsking(scan) || !scan.operands.length) return [];
  const dumped = reNamed(scan, "dump-section").map((value) => value.split("=").slice(1).join("="));
  return reTargets([...dumped, scan.operands.at(-1)]);
};

/** aapt and aapt2: only the packaging subcommands write, to `-o`/`-F` (and `-J` for generated sources); `dump` only prints. */
const reAapt = (args: string[]): string[] => {
  const [sub, rest] = reSub(args);
  if (!/^(?:compile|link|package)$/.test(sub)) return [];
  const scan = reScan(rest, {
    o: 1, F: 1, J: 1, M: 1, manifest: 1, S: 1, A: 1, I: 1, R: 1,
    "min-sdk-version": 1, "target-sdk-version": 1, "version-code": 1, "version-name": 1,
    "auto-add-overlay": 0, "no-crunch": 0,
  });
  return reAsking(scan) ? [] : reTargets(reNamed(scan, "o", "F", "J"));
};

/** apksigner: `sign` rewrites the apk operand unless `--out` names a separate file; `verify` only prints. */
const reApksigner = (args: string[]): string[] => {
  const [sub, rest] = reSub(args);
  if (sub !== "sign") return [];
  const scan = reScan(rest, {
    out: 1, ks: 1, "ks-pass": 1, "key-pass": 1, "ks-key-alias": 1,
    "v1-signing-enabled": 1, "v2-signing-enabled": 1, "v3-signing-enabled": 1,
    "min-sdk-version": 1, "max-sdk-version": 1, "next-signer": 0,
  });
  if (reAsking(scan)) return [];
  const named = reTargets(reNamed(scan, "out"));
  return named.length ? named : reTargets(scan.operands.slice(0, 1));
};

/** bundletool: the building subcommands write `--output`/`--output-dir`; the sizing and listing ones only print. */
const reBundletool = (args: string[]): string[] => {
  const [sub, rest] = reSub(args);
  if (!/^(?:build-apks|build-bundle|extract-apks)$/.test(sub)) return [];
  const scan = reScan(rest, {
    output: 1, "output-dir": 1, bundle: 1, apks: 1, mode: 1, ks: 1,
    "ks-pass": 1, "key-pass": 1, "ks-key-alias": 1, "device-spec": 1, modules: 1,
  });
  return reAsking(scan) ? [] : reTargets(reNamed(scan, "output", "output-dir"));
};

/** A slash-option tool: dumpbin and ikdasm write only the file `/out:` names, and print otherwise. */
const reSlashOut = (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const out: string[] = [];
  for (const word of args) {
    const match = /^[/-]out:(.+)$/i.exec(word);
    if (match) out.push(match[1]!);
  }
  return reTargets(out);
};

/** photorec: interactive recovery names no file here; `/d` names the directory recovered files land in. */
const rePhotorec = (args: string[]): string[] => {
  if (reAskingFirst(args)) return [];
  const at = args.findIndex((word) => /^\/d$/i.test(word));
  return at === -1 ? [] : reTargets([args[at + 1]]);
};

/**
 * Every decompiler, disassembler and binary-extraction tool this guard
 * knows, by the file its command line names. The defect they share is
 * one: `shellWrites` counted only redirects, `tee` and in-place edits, so
 * `jadx -d gen/out app.apk`, `apktool d -o gen/out app.apk`,
 * `java -jar cfr.jar app.jar --outputdir gen/out`, `binwalk -e
 * firmware.bin` and `foremost -i disk.img -o gen/carved` wrote into a
 * generated tree, an evidence directory or a new document's home without
 * the guard ever seeing a write. A tool that only prints its analysis
 * (`objdump -d`, `readelf -a`, `strings`, `yara rules.yar file`, a CFR or
 * Procyon run with no output directory) names no file here and stays
 * silent; a fixed default name (`baksmali`'s `out/`, `smali`'s `out.dex`,
 * foremost's `output/`, binwalk's `_<file>.extracted`) is counted, and so
 * is an operand a binary editor rewrites in place (`strip`, `upx`,
 * `patchelf`, radare2's `-w`).
 */
const RE_TOOLS: Record<string, (args: string[]) => string[]> = {
  // Decompilers and disassemblers: an option, a destination operand, or a default directory.
  jadx: reJadx,
  apktool: reApktool,
  baksmali: reBaksmali,
  smali: reSmali,
  dex2jar: reOption(
    { o: 1, output: 1, e: 1, "exception-file": 1, f: 0, force: 0, n: 0, p: 0, r: 0, s: 0 },
    ["o", "output"],
    { defaultFile: (operands) => operands[0] ? `${reBase(reStem(operands[0]))}-dex2jar.jar` : undefined, needsOperand: true, extraNames: ["e", "exception-file"] },
  ),
  "d2j-dex2jar": reOption(
    { o: 1, output: 1, e: 1, "exception-file": 1, f: 0, force: 0, n: 0, p: 0, r: 0, s: 0 },
    ["o", "output"],
    { defaultFile: (operands) => operands[0] ? `${reBase(reStem(operands[0]))}-dex2jar.jar` : undefined, needsOperand: true, extraNames: ["e", "exception-file"] },
  ),
  "d2j-jar2dex": reOption(
    { o: 1, output: 1, f: 0, force: 0 },
    ["o", "output"],
    { defaultFile: (operands) => operands[0] ? `${reBase(reStem(operands[0]))}-jar2dex.dex` : undefined, needsOperand: true },
  ),
  "d2j-baksmali": reOption(
    { o: 1, output: 1, b: 0, "no-debug-info": 0 },
    ["o", "output"],
    { defaultFile: (operands) => operands[0] ? `${reBase(reStem(operands[0]))}-out` : undefined, needsOperand: true },
  ),
  cfr: reOption({ outputdir: 1, outputpath: 1, jar: 1 }, ["outputdir", "outputpath"]),
  procyon: reOption({ o: 1, "output-directory": 1, jar: 1 }, ["o", "output-directory"]),
  "jd-cli": reOption({ od: 1, outputDir: 1, "output-dir": 1, oc: 0, console: 0 }, ["od", "outputDir", "output-dir"]),
  fernflower: reLastOperand({}),
  vineflower: reLastOperand({}),
  quiltflower: reLastOperand({}),
  ilspycmd: reOption(
    { o: 1, outputdir: 1, "output-directory": 1, r: 1, referencepath: 1, languageversion: 1, targetframework: 1, p: 0, project: 0 },
    ["o", "outputdir", "output-directory"],
  ),
  monodis: reOption({ output: 1 }, ["output"]),
  ikdasm: reSlashOut,
  dumpbin: reSlashOut,
  uncompyle6: reOption({ o: 1, output: 1 }, ["o", "output"]),
  decompyle3: reOption({ o: 1, output: 1 }, ["o", "output"]),
  pyinstxtractor: (args) => {
    if (reAskingFirst(args)) return [];
    const scan = reScan(args, {});
    return reAsking(scan) || !scan.operands[0]
      ? [] : reTargets([`${reBase(scan.operands[0])}_extracted`]);
  },
  analyzeHeadless: reAnalyzeHeadless,
  r2: reRadare,
  radare2: reRadare,
  rizin: reRadare,
  rasm2: reOption({ o: 1, output: 1, a: 1, arch: 1, b: 1, bits: 1 }, ["o", "output"]),
  "rz-asm": reOption({ o: 1, output: 1, a: 1, arch: 1, b: 1, bits: 1 }, ["o", "output"]),
  // Binary editors: a named output, or the operand rewritten in place.
  objcopy: reObjcopy,
  "llvm-objcopy": reObjcopy,
  "eu-objcopy": reObjcopy,
  strip: reInPlace(
    { o: 1, output: 1, K: 1, "keep-symbol": 1, N: 1, "strip-symbol": 1, R: 1, "remove-section": 1, target: 1, I: 1, "input-target": 1, O: 1, "output-target": 1, s: 0, "strip-all": 0, g: 0, "strip-debug": 0 },
    ["o", "output"], { allOperands: true },
  ),
  "llvm-strip": reInPlace(
    { o: 1, output: 1, K: 1, "keep-symbol": 1, N: 1, "strip-symbol": 1, R: 1, "remove-section": 1, s: 0, "strip-all": 0, g: 0, "strip-debug": 0 },
    ["o", "output"], { allOperands: true },
  ),
  "eu-strip": (args) => {
    if (reAskingFirst(args)) return [];
    const scan = reScan(args, { o: 1, output: 1, f: 1, "remove-comment": 0, g: 0 });
    if (reAsking(scan)) return [];
    const named = reTargets(reNamed(scan, "o", "output", "f"));
    const inPlace = reNamed(scan, "o", "output").length ? [] : scan.operands;
    return reTargets([...named, ...inPlace]);
  },
  patchelf: reInPlace(
    {
      output: 1, "set-rpath": 1, "add-rpath": 1, "set-interpreter": 1,
      "replace-needed": 2, "add-needed": 1, "remove-needed": 1, "set-soname": 1,
      "remove-rpath": 0, "shrink-rpath": 0, "force-rpath": 0, "debug": 0,
      "print-rpath": 0, "print-interpreter": 0, "print-soname": 0, "print-needed": 0,
    },
    ["output"],
    { needsChange: ["set-rpath", "add-rpath", "set-interpreter", "replace-needed", "add-needed", "remove-needed", "set-soname", "remove-rpath", "shrink-rpath", "force-rpath"] },
  ),
  install_name_tool: reInPlace(
    { o: 1, id: 1, change: 2, rpath: 2, add_rpath: 1, delete_rpath: 1, install_name: 1 },
    ["o"],
  ),
  upx: reInPlace(
    { o: 1, output: 1, "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0, "8": 0, "9": 0, best: 0, brute: 0, d: 0, decompress: 0, f: 0, force: 0, k: 0, "keep-backup": 0, q: 0, quiet: 0, v: 0, verbose: 0 },
    ["o", "output"], { silentFlags: ["t", "test", "l", "list"] },
  ),
  // Carving and recovery: an output directory, named or defaulted.
  binwalk: reBinwalk,
  foremost: reOption(
    { i: 1, input: 1, o: 1, output: 1, t: 1, type: 1, c: 1, config: 1, b: 1, blocksize: 1, s: 1, skip: 1, v: 0, verbose: 0, q: 0, quiet: 0, Q: 0, T: 0, w: 0, d: 0 },
    ["o", "output"], { defaultFile: "output" },
  ),
  scalpel: reOption(
    { o: 1, output: 1, c: 1, config: 1, q: 0, v: 0, verbose: 0 },
    ["o", "output"], { defaultFile: "scalpel-output", needsOperand: true },
  ),
  bulk_extractor: reOption(
    { o: 1, outdir: 1, S: 1, x: 1, e: 1, R: 1, j: 1, w: 1, f: 1, q: 0, r: 0 },
    ["o", "outdir"],
  ),
  photorec: rePhotorec,
  testdisk: (args) => reAskingFirst(args) || args.some((word) => /^\/nolog$/i.test(word)) ? [] : ["testdisk.log"],
  tsk_recover: reLastOperand({ o: 1, i: 1, b: 1, f: 1, s: 1, e: 0, a: 0, d: 0, v: 0 }),
  volatility: reOption(
    { f: 1, file: 1, o: 1, "output-dir": 1, "output-file": 1, "dump-dir": 1, r: 1, renderer: 1, p: 1, "plugin-dirs": 1, "symbol-dirs": 1, config: 1 },
    ["o", "output-dir", "output-file", "dump-dir"],
  ),
  vol: reOption(
    { f: 1, file: 1, o: 1, "output-dir": 1, "output-file": 1, "dump-dir": 1, r: 1, renderer: 1, p: 1, "plugin-dirs": 1, "symbol-dirs": 1, config: 1 },
    ["o", "output-dir", "output-file", "dump-dir"],
  ),
  "vol.py": reOption(
    { f: 1, file: 1, o: 1, "output-dir": 1, "output-file": 1, "dump-dir": 1, r: 1, renderer: 1, p: 1, "plugin-dirs": 1, "symbol-dirs": 1, config: 1 },
    ["o", "output-dir", "output-file", "dump-dir"],
  ),
  yarac: reLastOperand({ d: 1, w: 0 }),
  // Android packaging: the apk or bundle a packaging subcommand writes.
  aapt: reAapt,
  aapt2: reAapt,
  apksigner: reApksigner,
  zipalign: reLastOperand({ c: 0, f: 0, p: 0, v: 0, z: 0 }, { silentFlags: ["c"] }),
  bundletool: reBundletool,
  // Print, list or GUI only: no file this guard can count.
  pycdc: RE_SILENT,
  pycdas: RE_SILENT,
  ghidraRun: RE_SILENT,
  rabin2: RE_SILENT,
  "rz-bin": RE_SILENT,
  rahash2: RE_SILENT,
  "rz-hash": RE_SILENT,
  objdump: RE_SILENT,
  "llvm-objdump": RE_SILENT,
  "eu-objdump": RE_SILENT,
  readelf: RE_SILENT,
  "llvm-readobj": RE_SILENT,
  "eu-readelf": RE_SILENT,
  nm: RE_SILENT,
  "llvm-nm": RE_SILENT,
  strings: RE_SILENT,
  "llvm-strings": RE_SILENT,
  dwarfdump: RE_SILENT,
  "llvm-dwarfdump": RE_SILENT,
  addr2line: RE_SILENT,
  "llvm-symbolizer": RE_SILENT,
  "c++filt": RE_SILENT,
  undname: RE_SILENT,
  pahole: RE_SILENT,
  bloaty: RE_SILENT,
  fls: RE_SILENT,
  icat: RE_SILENT,
  mmls: RE_SILENT,
  yara: RE_SILENT,
  capa: RE_SILENT,
  floss: RE_SILENT,
};

/** The files a decompiler, disassembler or binary-extraction tool in this segment writes, runner and all. */
function reWrites(words: string[]): string[] {
  const { words: command, extra } = reCommand(words);
  const tool = Object.hasOwn(RE_TOOLS, command[0] ?? "") ? RE_TOOLS[command[0]!]! : undefined;
  return reTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a decompiler, disassembler or binary-extraction tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...reWrites(words)]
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
