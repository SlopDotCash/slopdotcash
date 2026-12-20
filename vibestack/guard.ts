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

/** One game tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface GameScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a game tool's arguments past its settings' values, so `godot --export-release Linux gen/game.x86_64`,
 * `aseprite -b gen/in.aseprite --sheet gen/sheet.png` and `chdman createcd -i gen/in.cue -o gen/out.chd` write only what they
 * name: `--output=gen/x`, `--output gen/x`, `-ogen/x` and a single-dash long option (`Unity -buildLinux64Player gen/game`,
 * `UnrealPak gen/out.pak -Create=gen/list.txt`) all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next option), an option whose value is optional records
 * an empty value when none follows, and `--` ends the options. A letter's meaning is the tool's: chdman's `-i` names the disc it reads where its `-o` names the CHD it writes,
 * Aseprite's `--format` names a data format where its `--data` names the data file, and Godot's `--path` project
 * directory is where an export path is resolved, never the export itself. Option tables are
 * read with `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting.
 */
function gameScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): GameScan {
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
    if (optional.has(name) && !valueLike(args[at + 1])) { record(name, ""); return at; }
    if (args[at + 1] === undefined) record(name, "");
    for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(name, args[++at]!);
    return at;
  };
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-") && !word.startsWith("+")
      || (/^-\d/.test(word) && countOf(word[1]!) === undefined)) { operands.push(word); continue; }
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
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `conda run -n games tweego …`, `uvx --from renpy renpy …`, `python3 inklecate.py …`,
 * `xvfb-run -a godot …` (whose own `-e` error file is a write too) and `timeout 600 chdman …`. A package
 * script (`pnpm run game`) is not a game tool.
 */
function gameCommand(words: string[]): { words: string[]; extra: string[] } {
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
  if (rest[0] === "java") {
    const jar = rest.indexOf("-jar");
    if (jar !== -1 && rest[jar + 1] !== undefined) {
      const name = path.basename(rest[jar + 1]!).replace(/\.jar$/i, "").replace(/[-_]?\d.*$/, "");
      return { words: [name, ...rest.slice(jar + 2)], extra };
    }
    return { words: rest, extra };
  }
  if (/^(?:python[0-9.]*|perl|ruby)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const gameNamed = ({ options }: GameScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a game tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function gameLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const gameTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(gameLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `renpy launcher distribute …` runs. */
function gameSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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

/** Whether a command only asks for help or a version, so it writes nothing however it is spelled. */
const gameAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const gameDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/in.fits` is `gen/in`, and a name with no extension is itself. */
const gameStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `tweego -o gen/story.html gen/src`. */
const gameNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => gameTargets(gameNamed(gameScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `elf2nro gen/in.elf gen/out.nro`. */
const gameLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = gameScan(args, takes);
    return operands.length >= 2 ? gameTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `maxcso gen/in.iso` writes `gen/in.cso`. */
const gameBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = gameScan(args).operands[0];
    return input === undefined ? [] : gameTargets(extensions.map((ext) => gameStem(input) + ext));
  };


/** Every value an option was given, whatever case its name was spelled in: Unity and Unreal spellings vary in case. */
const gameNamedCI = ({ options }: GameScan, ...names: string[]) => {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return [...options].filter(([name]) => wanted.has(name.toLowerCase())).flatMap(([, values]) => values);
};

/** The values of `key=value` operands under any of these keys: `RunUAT BuildCookRun -archivedirectory=gen/out`. */
const gameKeyword = (operands: string[], ...keys: string[]) => {
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  return operands.flatMap((word) => {
    const eq = word.indexOf("=");
    return eq > 0 && wanted.has(word.slice(0, eq).toLowerCase()) ? [word.slice(eq + 1)] : [];
  });
};

/** A comma-separated list of files as one value names them: a comma-separated option value. */
const gameComma = (values: string[]) => values.flatMap((value) => value.split(",").map((part) => part.trim()).filter(Boolean));

/** A file inside a named directory, or the file itself when no directory is named. */
const gameJoin = (dir: string | undefined, file: string) =>
  dir === undefined || dir === "" || file.startsWith("/") ? file : `${dir.replace(/\/+$/, "")}/${file}`;

/** A game editor, emulator or launcher shell: what a project, script or config names is the project's, so nothing here. */
const GAME_SILENT = () => [] as string[];

/** A game tool whose last operand is the file it writes, once it names an input too: `elf2nro gen/in.elf gen/out.nro`. */
const GAME_LAST = gameLastOperand();

/** Godot: an export's preset and path (the path resolved in the `--path` project), a movie, an API dump, imported data. */
function godotWrites(args: string[]): string[] {
  const scan = gameScan(args, {
    path: 1, "export-release": 2, "export-debug": 2, "export-pack": 2, "export-patch": 2,
    "write-movie": 1, "dump-extension-api": 1, doctool: 1, "generate-mono-glue": 1,
    script: 1, "main-pack": 1, "log-file": 1, "rendering-driver": 1, "rendering-method": 1,
    "display-driver": 1, "audio-driver": 1, resolution: 1, position: 1, "quit-after": 1,
  }, new Set(["dump-extension-api", "doctool"]));
  const project = gameNamed(scan, "path").at(-1);
  const exports = ["export-release", "export-debug", "export-pack", "export-patch"]
    .flatMap((name) => gameNamed(scan, name).filter((_, at) => at % 2 === 1))
    .map((target) => (project === undefined ? target : gameJoin(project, target)));
  const dump = gameNamed(scan, "dump-extension-api").map((target) => target || "extension_api.json");
  const docs = gameNamed(scan, "doctool").map((target) => target || ".");
  const imported = scan.flags.has("import") ? [project === undefined ? ".godot" : gameJoin(project, ".godot")] : [];
  return gameTargets([...exports, ...gameNamed(scan, "write-movie", "generate-mono-glue", "log-file"), ...dump, ...docs, ...imported]);
}

/** Unity in batch mode: the player it builds, its log and test results, a package it exports, a project it creates. */
function unityWrites(args: string[]): string[] {
  const scan = gameScan(args, {
    buildWindowsPlayer: 1, buildWindows64Player: 1, buildLinux32Player: 1, buildLinux64Player: 1,
    buildOSXPlayer: 1, buildOSXUniversalPlayer: 1, logFile: 1, projectPath: 1, createProject: 1,
    buildTarget: 1, executeMethod: 1, importPackage: 1, exportPackage: -1, testResults: 1,
    testPlatform: 1, testFilter: 1, coverageResultsPath: 1, serial: 1, username: 1, password: 1,
    manualLicenseFile: 1, cacheServerEndpoint: 1, profilerLogFile: 1,
  });
  const exported = gameNamed(scan, "exportPackage");
  return gameTargets([
    ...gameNamedCI(scan, "buildWindowsPlayer", "buildWindows64Player", "buildLinux32Player", "buildLinux64Player",
      "buildOSXPlayer", "buildOSXUniversalPlayer", "logFile", "createProject", "testResults", "coverageResultsPath", "profilerLogFile"),
    ...(exported.length >= 2 ? [exported.at(-1)!] : []),
  ]);
}

/** Unreal Editor headless: its absolute log; a `-run=` commandlet and the project it opens are the project's. */
const unrealEditorWrites = gameNamedOutput({ abslog: 1, log: 1, project: 1, run: 1, ExecCmds: 1 }, ["abslog"]);

/** RunUAT BuildCookRun: the archive, staging and cook-output directories it fills. */
function runUatWrites(args: string[]): string[] {
  const scan = gameScan(args, {
    project: 1, archivedirectory: 1, stagingdirectory: 1, cookoutputdir: 1, platform: 1,
    clientconfig: 1, serverconfig: 1, targetplatform: 1, uat: 1, scriptsforproject: 1,
  });
  return gameTargets(gameNamedCI(scan, "archivedirectory", "stagingdirectory", "cookoutputdir"));
}

/** UnrealPak: the `.pak` it creates or appends to (its first operand), or the directory it extracts into. */
function unrealPakWrites(args: string[]): string[] {
  const scan = gameScan(args, { Create: 1, Extract: 1, EncryptionKey: 1, signingkeys: 1, platform: 1, List: 0, Test: 0, Info: 0 });
  const extracted = gameNamedCI(scan, "Extract");
  if (extracted.length) return gameTargets(extracted);
  if (scan.flags.has("List") || scan.flags.has("Test") || scan.flags.has("Info")) return [];
  return gameTargets([scan.operands[0]]);
}

/** BuildPatchTool: the cloud directory a generated Steam-style build lands in. */
const buildPatchWrites = gameNamedOutput(
  { mode: 1, BuildRoot: 1, CloudDir: 1, AppID: 1, BuildVersion: 1, AppLaunch: 1 }, ["CloudDir"]);

/** Ren'Py: a distribution's destination directory, a translation tree; running or linting a project writes nothing here. */
function renpyWrites(args: string[]): string[] {
  const scan = gameScan(args, { destination: 1, savedir: 1, format: 1, package: 1, macapp: 1, language: 1 });
  const words = scan.operands;
  const at = words.findIndex((word) => /^(?:distribute|android_build|web_build|ios_build|translate)$/.test(word));
  if (at === -1) return gameTargets(gameNamed(scan, "savedir"));
  if (words[at] === "translate") {
    const [basedir, language] = words.slice(at + 1);
    return basedir === undefined || language === undefined ? [] : gameTargets([`${basedir.replace(/\/+$/, "")}/game/tl/${language}`]);
  }
  return gameTargets([...gameNamed(scan, "destination"), ...gameNamed(scan, "savedir")]);
}

/** Tiled: an exported map or tileset's target file; `--export-formats` and opening a map print or edit. */
function tiledWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    if (!/^--export-(?:map|tileset)$/.test(args[at]!)) continue;
    const rest = args.slice(at + 1).filter((word) => !word.startsWith("-"));
    if (rest.length >= 2) out.push(rest.at(-1)!);
  }
  return gameTargets(out);
}

/** chdman: a created or extracted image; `verify`/`info` print, `addmeta`/`delmeta` rewrite the CHD in place. */
function chdmanWrites(args: string[]): string[] {
  const [sub, ...rest] = args;
  if (sub === undefined || /^(?:verify|info|help)$/.test(sub)) return [];
  const scan = gameScan(rest, { i: 1, input: 1, o: 1, output: 1, ob: 1, outputbin: 1, op: 1, outputparent: 1, ip: 1, inputparent: 1, c: 1, compression: 1, hs: 1, hunk: 1, np: 1, processors: 1, t: 1, tag: 1, vt: 1, valuetag: 1 });
  if (/^(?:addmeta|delmeta)$/.test(sub)) return gameTargets(gameNamed(scan, "i", "input"));
  return gameTargets(gameNamed(scan, "o", "output", "ob", "outputbin", "op", "outputparent"));
}

/** DolphinTool: a converted disc image; `verify` and `header` print. */
function dolphinWrites(args: string[]): string[] {
  const [sub, ...rest] = args;
  if (sub !== "convert") return [];
  return gameTargets(gameNamed(gameScan(rest, { i: 1, input: 1, o: 1, output: 1, f: 1, format: 1, b: 1, block_size: 1, c: 1, compression: 1 }), "o", "output"));
}

/** wit: the destination of a copy, extraction, creation or conversion; listing and verifying print. */
function witWrites(args: string[]): string[] {
  const [sub, ...rest] = args;
  if (sub === undefined || !/^(?:copy|extract|create|convert|edit)$/.test(sub)) return [];
  const scan = gameScan(rest, { d: 1, dest: 1, psel: 1, include: 1, exclude: 1, section: 1, id: 1, name: 1, region: 1, wbfs: 1, split: 1, compression: 1 });
  const named = gameNamed(scan, "d", "dest");
  if (named.length) return gameTargets(named);
  return scan.operands.length >= 2 ? gameTargets([scan.operands.at(-1)]) : [];
}

/** MonoGame's mgcb: its output and intermediate directories, spelled `/outputDir:gen/out`. */
function mgcbWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const match = /^\/(outputDir|intermediateDir)(?::(.*))?$/i.exec(args[at]!);
    if (match) out.push(match[2] ?? args[++at] ?? "");
  }
  return gameTargets(out);
}

/** Cocos console: the project directory `cocos new` creates; compiling or running is the project's build. */
function cocosWrites(args: string[]): string[] {
  if (args[0] !== "new") return [];
  const scan = gameScan(args.slice(1), { d: 1, directory: 1, p: 1, package: 1, l: 1, language: 1, t: 1, template: 1 });
  const name = scan.operands[0];
  if (name === undefined) return [];
  const dir = gameNamed(scan, "d", "directory").at(-1);
  return gameTargets([dir === undefined ? name : gameJoin(dir, name)]);
}

/** WwiseConsole: a generated soundbank's or converted sources' output directory, a new project's path. */
function wwiseWrites(args: string[]): string[] {
  const scan = gameScan(args, { "output-dir": 1, platform: 1, language: 1, "project-path": 1 });
  const named = gameNamed(scan, "output-dir", "project-path");
  if (named.length) return gameTargets(named);
  return scan.operands[0] === "create-new-project" ? gameTargets([scan.operands[1]]) : [];
}

/** Aseprite in batch mode: its sheet, sheet data and save-as file; `--preview` only prints what it would do. */
function asepriteWrites(args: string[]): string[] {
  const scan = gameScan(args, {
    "save-as": 1, sheet: 1, data: 1, format: 1, "sheet-type": 1, "sheet-width": 1, "sheet-height": 1,
    palette: 1, script: 1, tag: 1, "ignore-layer": 1, "filename-format": 1, scale: 1, "color-mode": 1,
  });
  if (scan.flags.has("preview") || scan.flags.has("p")) return [];
  return gameTargets(gameNamed(scan, "save-as", "sheet", "data"));
}

/** TexturePacker and PhysicsEditor: the sheet, data and class files they pack, and a project file they save. */
const packerWrites = gameNamedOutput(
  { sheet: 1, data: 1, "class-file": 1, "classfile-file": 1, save: 1, format: 1, "texture-format": 1, "max-size": 1, "max-width": 1, "max-height": 1, algorithm: 1, padding: 1, extrude: 1, replace: 1, variant: 1, scale: 1 },
  ["sheet", "data", "class-file", "classfile-file", "save"]);

/** Spine: the export directory or file `-o` names; `-i` and the `-e` export settings are read. */
const spineWrites = gameNamedOutput({ i: 1, input: 1, o: 1, output: 1, e: 1, export: 1 }, ["o", "output"]);

/** Substance Automation Toolkit: an output path or file; the archive and presets are read. */
const substanceWrites = gameNamedOutput(
  { input: 1, inputs: 1, output: 1, "output-path": 1, "output-name": 1, "output-format": 1, preset: 1, "input-graph": 1 },
  ["output", "output-path"]);

/** igir: the output directory of a copy, move, zip or extraction; test and check only report. */
function igirWrites(args: string[]): string[] {
  if (!/^(?:copy|move|zip|extract)$/.test(args[0] ?? "")) return [];
  const scan = gameScan(args.slice(1), { o: 1, output: 1, dat: 1, input: 1, i: 1, dir: 1, "dir-dat": 1, "dir-rom": 1 });
  return gameTargets(gameNamed(scan, "o", "output"));
}

/** ndstool: the `.nds` it creates, or the parts it extracts under their own names. */
function ndstoolWrites(args: string[]): string[] {
  const scan = gameScan(args, { c: 1, x: 1, "9": 1, "7": 1, y9: 1, y7: 1, d: 1, y: 1, t: 1, h: 1, g: 1, o: 1, r: 1, w: 1, l: 1 });
  const created = gameNamed(scan, "c");
  if (created.length) return gameTargets(created);
  if (gameNamed(scan, "x").length) return gameTargets(gameNamed(scan, "9", "7", "y9", "y7", "d", "y", "t", "h"));
  return [];
}

/** asar: the ROM it patches in place (its second operand) and a symbols file it names. */
function asarWrites(args: string[]): string[] {
  const scan = gameScan(args, { symbols: 1, "symbols-path": 1, D: 1, define: 1, I: 1, include: 1 });
  return gameTargets([scan.operands[1], ...gameNamed(scan, "symbols-path")]);
}

/** A patch applier (flips, beat): the patched or created file, its last operand; checking a patch prints. */
function patchWrites(args: string[]): string[] {
  const scan = gameScan(args, { apply: 0, create: 0, check: 0 });
  const mode = [...scan.flags, ...scan.operands].some((word) => /^(?:apply|create)$/.test(word.replace(/^-+/, "")));
  return mode && scan.operands.length >= 2 ? gameTargets([scan.operands.at(-1)]) : [];
}

/** Valve's vpk: a directory packed to `<dir>.vpk`, or a `.vpk` extracted to its stem directory. */
function vpkWrites(args: string[]): string[] {
  const operand = gameScan(args, {}).operands[0];
  if (operand === undefined) return [];
  return gameTargets([/\.vpk$/i.test(operand) ? gameStem(operand) : `${operand.replace(/\/+$/, "")}.vpk`]);
}

/** q3map2: a `.bsp` beside the map it compiles, the `.bsp` its vis/light stages rewrite, a converted model. */
function q3map2Writes(args: string[]): string[] {
  const scan = gameScan(args, { format: 1, game: 1, fs_basepath: 1, fs_game: 1, samples: 1, bounce: 1, meta: 0, vis: 0, light: 0, convert: 0 });
  const operand = scan.operands.at(-1);
  if (operand === undefined) return [];
  if (scan.flags.has("convert")) return gameTargets([`${gameStem(operand)}.${gameNamed(scan, "format").at(-1) ?? "ase"}`]);
  if (scan.flags.has("vis") || scan.flags.has("light")) return gameTargets([operand]);
  return gameTargets([`${gameStem(operand)}.bsp`]);
}

/** Archive2: the `.ba2` it creates or the directory it extracts into; listing prints. */
const archive2Writes = gameNamedOutput({ create: 1, extract: 1, compression: 1, root: 1 }, ["create", "extract"]);

/** RetroArch: a recorded video, SRAM and state files, and its log; the core and content are read. */
const retroarchWrites = gameNamedOutput(
  { L: 1, libretro: 1, c: 1, config: 1, appendconfig: 1, record: 1, recordconfig: 1, save: 1, savestate: 1, "log-file": 1, menu: 0 },
  ["record", "save", "savestate", "log-file"]);

/** MAME: a recorded input, AVI or WAV capture, and its snapshot directory; playback reads. */
const mameWrites = gameNamedOutput(
  { record: 1, playback: 1, aviwrite: 1, wavwrite: 1, snapshot_directory: 1, snapname: 1, state: 1, rompath: 1, cfg_directory: 1, nvram_directory: 1, homepath: 1, seconds_to_run: 1 },
  ["record", "aviwrite", "wavwrite", "snapshot_directory"]);

/** A Doom port: a recorded demo, save and screenshot directories, and its log; `-iwad`/`-file` are read. */
const doomWrites = gameNamedOutput(
  { iwad: 1, file: -1, record: 1, playdemo: 1, timedemo: 1, savedir: 1, shotdir: 1, config: 1, extraconfig: 1, logfile: 1, warp: 1, skill: 1, episode: 1 },
  ["record", "savedir", "shotdir", "logfile"]);

/** A Quake port: a recorded demo; `-basedir` and `-game` name what it reads. */
const quakeWrites = gameNamedOutput({ basedir: 1, game: 1, record: 1, playdemo: 1, demo: 1 }, ["record"]);

/** Factorio: a created save and a generated map preview; settings files are read, a served save is the server's. */
const factorioWrites = gameNamedOutput(
  { create: 1, "generate-map-preview": 1, "map-gen-settings": 1, "map-settings": 1, "server-settings": 1, "start-server": 1, "start-server-load-scenario": 1, benchmark: 1, "benchmark-ticks": 1, "map-preview-size": 1, config: 1 },
  ["create", "generate-map-preview"]);

/**
 * The game tools whose writes the guard counts, by name: engine exports and builds, narrative compilers, sprite,
 * atlas, map and font pipelines, disc and ROM image tools, patchers and assemblers, emulator recordings, game
 * servers' worlds and logs, and chess and Go match records. A named output option is the file it writes, a last
 * operand is the file it writes once it names an input, and an editor, emulator, launcher or script shell writes
 * nothing here — what a project, config or script names is the project's. The table is null-prototype and read
 * with `Object.hasOwn`, so `constructor` and `toString` are no tool.
 */
const GAME_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // engines and their exporters
  godot: godotWrites, godot4: godotWrites, godot3: godotWrites,
  unity: unityWrites, "unity-editor": unityWrites,
  unrealeditor: unrealEditorWrites, "unrealeditor-cmd": unrealEditorWrites,
  runuat: runUatWrites, unrealpak: unrealPakWrites, buildpatchtool: buildPatchWrites,
  bob: gameNamedOutput({ "bundle-output": 1, "build-report-html": 1, "build-report-json": 1, platform: 1, variant: 1, root: 1, identity: 1, email: 1, auth: 1 }, ["bundle-output", "build-report-html", "build-report-json"]),
  mgcb: mgcbWrites, cocos: cocosWrites, renpy: renpyWrites,
  // narrative and interactive-fiction compilers
  tweego: gameNamedOutput({ o: 1, output: 1, m: 1, module: 1, head: 1, f: 1, format: 1, s: 1, start: 1, c: 1, charset: 1 }, ["o", "output"]),
  inklecate: gameNamedOutput({ o: 1, output: 1 }, ["o", "output"]),
  ysc: gameNamedOutput({ o: 1, output: 1 }, ["o", "output"]),
  dialogc: gameNamedOutput({ o: 1, output: 1 }, ["o", "output"]),
  t3make: gameNamedOutput({ o: 1, output: 1, f: 1, makefile: 1 }, ["o", "output"]),
  inform6: gameNamedOutput({ o: 1, output: 1 }, ["o", "output"]),
  // sprite, atlas, map, font and texture pipelines
  aseprite: asepriteWrites, texturepacker: packerWrites, physicseditor: packerWrites,
  spine: spineWrites, tiled: tiledWrites,
  tmxrasterizer: gameLastOperand({ s: 1, scale: 1, t: 1, tilesize: 1, size: 1, "hide-layer": 1, "show-layer": 1, frames: 1, "frame-duration": 1 }),
  "msdf-atlas-gen": gameNamedOutput({ font: 1, charset: 1, type: 1, format: 1, dimensions: 2, imageout: 1, json: 1, csv: 1, pxrange: 1, size: 1 }, ["imageout", "json", "csv"]),
  msdfgen: gameNamedOutput({ o: 1, output: 1, font: 1, svg: 1, dimensions: 2, type: 1, range: 1, scale: 1 }, ["o", "output"]),
  fontbm: gameNamedOutput({ output: 1, "font-file": 1, "texture-size": 1, "data-format": 1, chars: 1 }, ["output"]),
  bmfont: gameNamedOutput({ o: 1, output: 1, c: 1, config: 1 }, ["o", "output"]),
  bmfont64: gameNamedOutput({ o: 1, output: 1, c: 1, config: 1 }, ["o", "output"]),
  sbsrender: substanceWrites, sbsbaker: substanceWrites, sbsmutator: substanceWrites,
  simplygon: gameNamedOutput({ input: 1, output: 1, settings: 1 }, ["output"]),
  wwiseconsole: wwiseWrites,
  // disc and ROM images
  chdman: chdmanWrites, "dolphin-tool": dolphinWrites, wit: witWrites,
  maxcso: (args: string[]) => {
    const scan = gameScan(args, { o: 1, output: 1, block: 1, format: 1 });
    const named = gameNamed(scan, "o", "output");
    if (named.length) return gameTargets(named);
    return scan.operands[0] === undefined ? [] : gameTargets([`${gameStem(scan.operands[0])}.cso`]);
  },
  ciso: GAME_LAST, makerom: gameNamedOutput({ f: 1, format: 1, o: 1, output: 1, elf: 1, rsf: 1, icon: 1, banner: 1, logo: 1 }, ["o", "output"]),
  ctrtool: gameNamedOutput({ contents: 1, exefsdir: 1, romfsdir: 1, logo: 1, plainrgn: 1, exheader: 1, t: 1, type: 1 }, ["contents", "exefsdir", "romfsdir"]),
  hactool: gameNamedOutput({ outdir: 1, section0dir: 1, section1dir: 1, section2dir: 1, section3dir: 1, exefsdir: 1, romfsdir: 1, t: 1, type: 1, k: 1, keyset: 1 }, ["outdir", "section0dir", "section1dir", "section2dir", "section3dir", "exefsdir", "romfsdir"]),
  nstool: gameNamedOutput({ outdir: 1, t: 1, type: 1, k: 1, keyset: 1 }, ["outdir"]),
  mkpsxiso: gameNamedOutput({ o: 1, output: 1, c: 1, cuefile: 1, l: 1, lba: 1 }, ["o", "output", "c", "cuefile"]),
  dumpsxiso: gameNamedOutput({ x: 1, extract: 1, s: 1, sort: 1 }, ["x", "extract"]),
  "extract-xiso": gameNamedOutput({ d: 1, destination: 1 }, ["d", "destination"]),
  cdi4dc: GAME_LAST, make_fself: GAME_LAST, scetool: GAME_LAST, sign_np: GAME_LAST,
  elf2nro: GAME_LAST, nacptool: GAME_LAST, wuhbtool: GAME_LAST, elf2rpl: GAME_LAST,
  "vita-make-fself": GAME_LAST, "vita-mksfoex": GAME_LAST, pkg2zip: GAME_LAST,
  bannertool: gameNamedOutput({ i: 1, input: 1, o: 1, output: 1, a: 1, audio: 1 }, ["o", "output"]),
  makesmdh: gameNamedOutput({ i: 1, input: 1, o: 1, output: 1, s: 1, shorttitle: 1, l: 1, longtitle: 1, p: 1, publisher: 1 }, ["o", "output"]),
  ndstool: ndstoolWrites, igir: igirWrites,
  datutil: gameNamedOutput({ o: 1, output: 1, f: 1, format: 1 }, ["o", "output"]),
  // patchers, assemblers and homebrew toolchains
  flips: patchWrites, beat: patchWrites, asar: asarWrites,
  armips: gameNamedOutput({ sym: 1, temp: 1, equ: 1, strequ: 1 }, ["sym", "temp"]),
  bass: gameNamedOutput({ o: 1, output: 1, d: 1, define: 1, i: 1, include: 1 }, ["o", "output"]),
  rgbfix: (args: string[]) => gameTargets([gameScan(args, { p: 1, pad: 1, i: 1, game: 1, t: 1, title: 1, n: 1, "new-licensee": 1, k: 1, "old-licensee": 1, r: 1, "ram-size": 1, l: 1, logo: 1 }).operands.at(-1)]),
  rgbgfx: gameNamedOutput({ o: 1, output: 1, t: 1, tilemap: 1, a: 1, attrmap: 1, p: 1, palette: 1, d: 1, depth: 1, P: 1, "palette-size": 1 }, ["o", "output", "t", "tilemap", "a", "attrmap", "p", "palette"]),
  grit: gameNamedOutput({ o: 1, output: 1 }, ["o", "output"]),
  mmutil: gameNamedOutput({ o: 1, output: 1, h: 1, header: 1 }, ["o", "output", "h", "header"]),
  // map compilers and mod archives
  q3map2: q3map2Writes,
  vbsp: (args: string[]) => { const operand = gameScan(args, { game: 1 }).operands.at(-1); return operand === undefined ? [] : gameTargets([`${gameStem(operand)}.bsp`]); },
  vvis: (args: string[]) => gameTargets([gameScan(args, { game: 1 }).operands.at(-1)]),
  vrad: (args: string[]) => gameTargets([gameScan(args, { game: 1 }).operands.at(-1)]),
  vtex: (args: string[]) => {
    const scan = gameScan(args, { outdir: 1, game: 1, shader: 1 });
    const named = gameNamed(scan, "outdir");
    if (named.length) return gameTargets(named);
    const operand = scan.operands.at(-1);
    return operand === undefined ? [] : gameTargets([`${gameStem(operand)}.vtf`]);
  },
  vpk: vpkWrites, archive2: archive2Writes, nifconvert: GAME_LAST,
  "wcc_lite": gameNamedOutput({ platform: 1, mod: 1, basedir: 1, outdir: 1, depot: 1 }, ["outdir"]),
  wolvenkit: gameNamedOutput({ p: 1, path: 1, o: 1, output: 1, i: 1, input: 1 }, ["o", "output"]),
  chunker: gameNamedOutput({ i: 1, input: 1, o: 1, output: 1, f: 1, format: 1, c: 1, converter: 1 }, ["o", "output"]),
  deutex: (args: string[]) => {
    const scan = gameScan(args, { wadir: 1, dir: 1, rgb: 1, create: 0, extract: 0 });
    return scan.flags.has("create") ? gameTargets([scan.operands.at(-1)]) : [];
  },
  // emulator recordings and game saves
  retroarch: retroarchWrites, mame: mameWrites,
  mednafen: gameNamedOutput({ "save.path": 1, "state.path": 1, "movie.path": 1, "snap.path": 1 }, ["save.path", "state.path", "movie.path", "snap.path"]),
  scummvm: gameNamedOutput({ savepath: 1, "record-file": 1, "record-mode": 1, screenshotpath: 1, config: 1, path: 1 }, ["savepath", "record-file", "screenshotpath"]),
  wesnoth: gameNamedOutput({ screenshot: 1, "data-dir": 1, "config-dir": 1, save: 1, load: 1, scenario: 1 }, ["screenshot"]),
  gzdoom: doomWrites, "chocolate-doom": doomWrites, "crispy-doom": doomWrites, "prboom-plus": doomWrites,
  "dsda-doom": doomWrites, woof: doomWrites, eternity: doomWrites, zandronum: doomWrites, odamex: doomWrites,
  quakespasm: quakeWrites, vkquake: quakeWrites, ironwail: quakeWrites, quake: quakeWrites,
  // game servers and world generators
  factorio: factorioWrites,
  terrariaserver: gameNamedOutput({ world: 1, autocreate: 1, logfile: 1, config: 1, worldname: 1, port: 1, password: 1, maxplayers: 1 }, ["world", "logfile"]),
  valheim_server: gameNamedOutput({ world: 1, savedir: 1, logfile: 1, logFile: 1, name: 1, port: 1, password: 1 }, ["savedir", "logfile", "logFile"]),
  rustdedicated: gameNamedOutput({ logfile: 1, batchmode: 0 }, ["logfile"]),
  vintagestoryserver: gameNamedOutput({ datapath: 1, logfile: 1, config: 1 }, ["datapath", "logfile"]),
  minetest: gameNamedOutput({ world: 1, logfile: 1, config: 1, port: 1, gameid: 1 }, ["world", "logfile"]),
  luanti: gameNamedOutput({ world: 1, logfile: 1, config: 1, port: 1, gameid: 1 }, ["world", "logfile"]),
  cataclysm: gameNamedOutput({ savedir: 1, world: 1, configdir: 1 }, ["savedir"]),
  "freeciv-server": gameNamedOutput({ f: 1, file: 1, s: 1, saves: 1, l: 1, log: 1, p: 1, port: 1, r: 1, read: 1 }, ["s", "saves", "l", "log"]),
  // chess and Go match records
  "cutechess-cli": gameNamedOutput({ pgnout: 1, recover: 1, engine: -1, each: -1, rounds: 1, games: 1, tournament: 1, sprt: -1, opening: -1, variant: 1, concurrency: 1 }, ["pgnout", "recover"]),
  fastchess: gameNamedOutput({ pgnout: 1, recover: 1, log: 1, engine: -1, each: -1, rounds: 1, games: 1, tournament: 1, sprt: -1, opening: -1, variant: 1, concurrency: 1 }, ["pgnout", "recover", "log"]),
  "pgn-extract": gameNamedOutput({ o: 1, output: 1, l: 1, logfile: 1, e: 1, elo: 1, t: 1, tag: 1 }, ["o", "output", "l", "logfile"]),
  gnugo: gameNamedOutput({ o: 1, outfile: 1, l: 1, infile: 1, level: 1, boardsize: 1, handicap: 1 }, ["o", "outfile"]),
  // editors, emulators, launchers and script shells that write nothing here
  gamemaker: GAME_SILENT, construct: GAME_SILENT, gdevelop: GAME_SILENT, rpgmaker: GAME_SILENT,
  "gb-studio": GAME_SILENT, ldtk: GAME_SILENT, ogmo: GAME_SILENT, blockbench: GAME_SILENT,
  trenchbroom: GAME_SILENT, netradiant: GAME_SILENT, gtkradiant: GAME_SILENT, hammer: GAME_SILENT,
  slade: GAME_SILENT, nifskope: GAME_SILENT, xedit: GAME_SILENT, sseedit: GAME_SILENT, fo4edit: GAME_SILENT,
  loot: GAME_SILENT, creationkit: GAME_SILENT, bodyslide: GAME_SILENT, dyndolod: GAME_SILENT,
  synthesis: GAME_SILENT, zedit: GAME_SILENT, vortex: GAME_SILENT, modorganizer: GAME_SILENT,
  openmw: GAME_SILENT, gemrb: GAME_SILENT, exult: GAME_SILENT, openttd: GAME_SILENT, simutrans: GAME_SILENT,
  dwarfortress: GAME_SILENT, angband: GAME_SILENT, nethack: GAME_SILENT, crawl: GAME_SILENT,
  fmodstudio: GAME_SILENT, fmodstudiocl: GAME_SILENT, dragonbones: GAME_SILENT, spriter: GAME_SILENT,
  rive: GAME_SILENT, materialmaker: GAME_SILENT, instalod: GAME_SILENT, speedtree: GAME_SILENT,
  toolbag: GAME_SILENT, love: GAME_SILENT, pico8: GAME_SILENT, tic80: GAME_SILENT,
  solar2d: GAME_SILENT, corona: GAME_SILENT, unityhub: GAME_SILENT, unrealbuildtool: GAME_SILENT,
  ubt: GAME_SILENT, shadercompileworker: GAME_SILENT, butler: GAME_SILENT, steamcmd: GAME_SILENT,
  steam: GAME_SILENT, itch: GAME_SILENT, heroic: GAME_SILENT, lutris: GAME_SILENT, playnite: GAME_SILENT,
  launchbox: GAME_SILENT, bigbox: GAME_SILENT, dolphin: GAME_SILENT, pcsx2: GAME_SILENT, rpcs3: GAME_SILENT,
  ppsspp: GAME_SILENT, citra: GAME_SILENT, azahar: GAME_SILENT, ryujinx: GAME_SILENT, yuzu: GAME_SILENT,
  sudachi: GAME_SILENT, cemu: GAME_SILENT, xemu: GAME_SILENT, mgba: GAME_SILENT, snes9x: GAME_SILENT,
  bsnes: GAME_SILENT, mesen: GAME_SILENT, fceux: GAME_SILENT, nestopia: GAME_SILENT, ares: GAME_SILENT,
  flycast: GAME_SILENT, duckstation: GAME_SILENT, desmume: GAME_SILENT, melonds: GAME_SILENT,
  vita3k: GAME_SILENT, xenia: GAME_SILENT, dosbox: GAME_SILENT, "dosbox-x": GAME_SILENT,
  stockfish: GAME_SILENT, lc0: GAME_SILENT, gnuchess: GAME_SILENT, crafty: GAME_SILENT,
  yaneuraou: GAME_SILENT, livesplit: GAME_SILENT, bizhawk: GAME_SILENT, clrmamepro: GAME_SILENT,
  romvault: GAME_SILENT, romcenter: GAME_SILENT, skraper: GAME_SILENT, minecraft: GAME_SILENT,
  prismlauncher: GAME_SILENT, multimc: GAME_SILENT, curseforge: GAME_SILENT, modrinth: GAME_SILENT,
});

/**
 * The file a game tool writes in one segment, if it is one: a dry run, help and version write nothing, a
 * delegating runner's own error file counts, and a build suffix (`renpy.sh`, `chdman.exe`) is the tool itself.
 */
function gameWrites(words: string[]): string[] {
  const { words: command, extra } = gameCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return gameTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (gameAsking(args) || gameDry(args)) return gameTargets(extra);
  const tool = Object.hasOwn(GAME_TOOLS, verb) ? GAME_TOOLS[verb] : undefined;
  return gameTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}
/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a game tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...gameWrites(words)]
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
