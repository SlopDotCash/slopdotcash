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

/** One robotics simulation tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface RobScan {
  operands: string[];
  options: Map<string, string[]>;
  /** Every option value in the order it was given, so a single-valued option's last spelling wins. */
  ordered: [string, string][];
  flags: Set<string>;
}

/**
 * Scan an robotics simulation tool's arguments past its settings' values, so
 * `gz sim --record-path gen/log gen/world.sdf`, `ros2 bag record -o gen/bag /scan` and
 * `xacro -o gen/robot.urdf gen/robot.xacro` write only what they name: `--record-path=gen/log`,
 * `--record-path gen/log`, `-ogen/bag` and a single-dash long option (`gazebo -record_path gen/log
 * gen/world.world`) all name the same setting, an option that takes several values takes them all (a count
 * of -1 takes every word up to the next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the tool's: rosbag's `-O` names
 * the bag it writes where its `-e` topic regex is only a filter, and xacro's `-o` names the URDF it
 * writes where its `.xacro` operand is only read. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting.
 */
function robScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): RobScan {
  const operands: string[] = [], options = new Map<string, string[]>(), ordered: [string, string][] = [], flags = new Set<string>();
  const record = (name: string, value: string) => {
    options.set(name, [...(options.get(name) ?? []), value]);
    ordered.push([name, value]);
  };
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
  return { operands, options, ordered, flags };
}

/**
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `mpirun -np 8 gz sim --record-path gen/log gen/world.sdf`, `conda run -n ros ros2 bag record -o gen/bag -a`,
 * `python3 xacro.py -o gen/robot.urdf gen/robot.xacro`, `xvfb-run -a -e gen/xvfb.err webots gen/world.wbt`
 * (whose own `-e` error file is a write too) and `timeout 3600 gz sim --record-path gen/log gen/world.sdf`.
 * A package script (`pnpm run simulate`) is not a robotics simulation tool.
 */
function robCommand(words: string[]): { words: string[]; extra: string[] } {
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
const robNamed = ({ options }: RobScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file an robotics simulation tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function robLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const robTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(robLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function robSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const robAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help|--version|-version)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const robDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/city.inp` is `gen/city`, and a name with no extension is itself. */
const robStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool that writes beside its input under the input's stem: `urdf_to_graphiz gen/robot.urdf` writes `gen/robot.gv`. */
const robBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = robScan(args).operands[0];
    return input === undefined ? [] : robTargets(extensions.map((ext) => robStem(input) + ext));
  };


/** A robotics viewer, GUI, print-only dump or script/launch shell: what a project, scene or script names is the project's, so nothing here. */
const ROB_SILENT = () => [] as string[];

/** The values of a tool's named output options: `ros2 bag record -o gen/bag /scan` writes `gen/bag`, and `/scan` is a topic. */
const robNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => robTargets(robNamed(robScan(args, takes), ...names));

/**
 * A tool whose output option is single-valued, so only its last spelling is opened:
 * `xacro -o build/default.urdf -o build/final.urdf robot.xacro` writes only `build/final.urdf`,
 * and a final `-o -` writes to stdout, not to the overridden file. The spellings are read in
 * the order given, so `--output=gen/default.urdf -ogen/final.urdf` and its reverse each keep
 * the destination that came last.
 */
const robLastNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => {
    const last = robScan(args, takes).ordered.filter(([name]) => names.includes(name)).at(-1)?.[1];
    return robTargets([last]);
  };

/** A converter whose last operand is the file it writes and whose earlier operands it reads: `mcap convert gen/in.bag gen/out.mcap`. */
const robLastOperand = (takes: Record<string, number> = {}, least = 2) =>
  (args: string[]) => {
    const { operands } = robScan(args, takes);
    return operands.length >= least ? robTargets([operands.at(-1)]) : [];
  };

/** A tool that rewrites each operand in place: `rosbag compress gen/in.bag` rewrites the bag it names. */
const robInPlace = (takes: Record<string, number> = {}) =>
  (args: string[]) => robTargets(robScan(args, takes).operands);

/**
 * A tool known by a generic name (`compile`, `mavproxy`'s master, an ArduPilot SITL binary) is only
 * that tool when its model is spelled as the tool spells it, so `compile gen/notes.txt gen/out.txt`
 * and a bare `arducopter` write nothing here.
 */
const robSpelledCwd = (takes: Record<string, number>, spelled: (scan: RobScan) => boolean) =>
  (args: string[]) => (spelled(robScan(args, takes)) ? ["."] : []);

/**
 * Gazebo, classic and Sim: `--record-path`/`--record_path` is the directory the recording is
 * written to (a bare `--record` records under the home directory, so nothing here), the world
 * operand is only read, and classic Gazebo's `-r` records where `gz sim`'s `-r` merely runs.
 * Playback, topic/service/model inspection and the SDF printer only read or print.
 */
function gazeboWrites(args: string[]): string[] {
  const scan = robScan(args, {
    e: 1, physics: 1, record_encoding: 1, "record-encoding": 1, record_path: 1, "record-path": 1,
    record_period: 1, "record-period": 1, record_filter: 1, "record-filter": 1, seed: 1,
    iterations: 1, "physics-engine": 1, "render-engine": 1, v: 1, verbose: 1, playback: 1,
    p: 1, play: 1, "log-overwrite": 0, "log-compress": 0, "record-resources": 0, record: 0,
    r: 0, s: 0, server: 0, g: 0, gui: 0, u: 0, "headless-rendering": 0,
  });
  return robTargets(robNamed(scan, "record_path", "record-path"));
}

/** The `gz`/`ign` program: only its `sim`/`gazebo` recording form writes here; the rest inspect, print or fetch into the home directory. */
function gzWrites(args: string[]): string[] {
  const [sub, rest] = robSub(args);
  return /^(?:sim|gazebo)$/.test(sub) ? gazeboWrites(rest) : [];
}

/**
 * ROS 2 bags: `ros2 bag record -o gen/bag /scan` writes the bag directory it names, and without
 * `-o` a timestamped folder in the working directory; `reindex` rewrites a bag's metadata in
 * place. Topics are not files, `convert`'s `-o` names the options file it reads, and
 * info/play/list and every other `ros2` verb (launch, run, topic, service) write nothing here.
 */
function ros2Writes(args: string[]): string[] {
  const [sub, rest] = robSub(args);
  if (sub !== "bag") return [];
  const [verb, bagArgs] = robSub(rest);
  if (verb === "record") {
    const scan = robScan(bagArgs, {
      o: 1, output: 1, s: 1, storage: 1, f: 1, "serialization-format": 1, b: 1, "max-bag-size": 1,
      d: 1, "max-bag-duration": 1, e: 1, regex: 1, x: 1, exclude: 1, p: 1, "polling-interval": 1,
      "compression-mode": 1, "compression-format": 1, "qos-profile-overrides-path": 1,
      "storage-preset-profile": 1, "max-cache-size": 1, "max-cache-duration": 1, a: 0, all: 0,
      "no-discovery": 0, "use-sim-time": 0, "include-hidden-topics": 0, "include-unpublished-topics": 0,
    });
    const named = robNamed(scan, "o", "output");
    return named.length ? robTargets(named) : ["."];
  }
  if (verb === "reindex") return robInPlace({ s: 1, storage: 1 })(bagArgs);
  return [];
}

/**
 * ROS 1 bags: `rosbag record -O gen/run.bag /scan` writes the bag it names, `-o gen/run` the
 * timestamped bag under that prefix, and neither a timestamped bag in the working directory;
 * `filter`/`fix` write their second operand (a filter expression follows it), `compress`/`decompress`/`reindex` rewrite their
 * operand in place, and info/play only read. The `-e`/`-x` topic regexes are filters, not files.
 */
function rosbagWrites(args: string[]): string[] {
  const [verb, rest] = robSub(args);
  if (verb === "record") {
    const scan = robScan(rest, {
      o: 1, O: 1, e: 1, regex: 1, x: 1, exclude: 1, duration: 1, size: 1, limit: 1, node: 1,
      buffsize: 1, chunksize: 1, a: 0, all: 0, j: 0, bz2: 0, lz4: 0, split: 0, quiet: 0,
    });
    const named = robNamed(scan, "O", "o");
    return named.length ? robTargets(named) : ["."];
  }
  if (verb === "filter" || verb === "fix") { const { operands } = robScan(rest); return operands.length >= 2 ? robTargets([operands[1]]) : []; }
  if (/^(?:compress|decompress|reindex)$/.test(verb)) return robInPlace()(rest);
  return [];
}

/**
 * MCAP recordings: `convert` writes its last operand, `merge`/`filter`/`compress`/`decompress`/
 * `sort`/`recover` write their `-o`/`--output` or last operand, `get` writes its `--output`, and
 * `add` modifies its recording in place; cat/info/list/doctor only print.
 */
function mcapWrites(args: string[]): string[] {
  const [verb, rest] = robSub(args);
  const takes = { o: 1, output: 1, compression: 1, "include-topic": 1, "exclude-topic": 1,
    "start-time": 1, "end-time": 1, name: 1, file: 1, metadata: 1, distro: 1 };
  if (verb === "convert") {
    const named = robNamedOut(takes, "o", "output")(rest);
    return named.length ? named : robLastOperand(takes)(rest);
  }
  if (/^(?:merge|filter|compress|decompress|sort|recover)$/.test(verb)) {
    const named = robNamedOut(takes, "o", "output")(rest);
    return named.length ? named : robLastOperand(takes)(rest);
  }
  if (verb === "get") return robNamedOut(takes, "o", "output")(rest);
  if (verb === "add") return robLastOperand(takes, 1)(rest);
  return [];
}

/** MuJoCo's model compiler, known by the generic name `compile`: only a spelled model in and `.mjb` out is MuJoCo's. */
function mujocoCompileWrites(args: string[]): string[] {
  const { operands } = robScan(args);
  const [input, output] = operands;
  return input !== undefined && output !== undefined && /\.(?:xml|mjb)$/i.test(input) && /\.mjb$/i.test(output)
    ? robTargets([output]) : [];
}

/** `urdf_to_graphiz gen/robot.urdf` creates `robot.gv` and `robot.pdf` in the working directory; `check_urdf` only prints. */
function urdfGraphizWrites(args: string[]): string[] {
  const input = robScan(args).operands.find((word) => /\.urdf$/i.test(word));
  if (input === undefined) return [];
  const stem = robStem(input.split("/").at(-1)!);
  return robTargets([`${stem}.gv`, `${stem}.pdf`]);
}

/** Trajectory evaluation (evo): the trajectory operands are read; only the `--save_*` options name files it writes. */
const evoWrites = robNamedOut({
  "save_results": 1, "save_plot": 1, "save_table": 1, "save_as_tum": 1, "save_as_kitti": 1,
  "save_as_bag": 1, logfile: 1, config: 1, t_max_diff: 1, t_offset: 1, plot_mode: 1, ref: 1,
  pose_relation: 1, delta: 1, delta_unit: 1, "save_as_bag2": 1,
}, "save_results", "save_plot", "save_table", "save_as_tum", "save_as_kitti", "save_as_bag", "save_as_bag2", "logfile");

/** Kalibr calibration: a spelled `--bag` run writes its calibration and report into the working directory. */
const kalibrWrites = robSpelledCwd(
  { bag: 1, target: 1, models: 1, topics: 1, "bag-from": 1, "bag-to": 1, "timeoffset-padding": 1 },
  (scan) => scan.options.has("bag"));

/** FlightGear: only a `--generic=file,out,…,<file>,…` protocol writes a local file; a socket protocol writes nothing here. */
function flightgearWrites(args: string[]): string[] {
  const scan = robScan(args, {
    generic: 1, "fg-root": 1, aircraft: 1, airport: 1, runway: 1, timeofday: 1,
    "log-level": 1, "log-class": 1, geometry: 1, fdm: 1, "prop": 1,
  });
  return robTargets(robNamed(scan, "generic").map((value) => {
    const parts = value.split(",");
    return parts[0] === "file" && parts[1] === "out" ? parts[3] : undefined;
  }));
}

/**
 * The robotics simulation and recording tools, in one table: each name's settings that take a
 * value and where its output goes, so a world, scene, model or topic a command reads is never
 * mistaken for the file it writes.
 */
const ROB_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // Simulators that record only where they are told to
  gazebo: gazeboWrites, gzserver: gazeboWrites, gzclient: gazeboWrites, gz: gzWrites, ign: gzWrites,
  webots: robNamedOut({ "log-performance": 1, mode: 1, port: 1, "extern-urls": 1, "stdout": 0, "stderr": 0, batch: 0, minimize: 0, "no-rendering": 0 }, "log-performance"),
  jsbsim: robNamedOut({ outputlogfile: 1, script: 1, model: 1, logdirectivefile: 1, root: 1, catalog: 1 }, "outputlogfile"),
  fgfs: flightgearWrites,
  // ArduPilot SITL and MAVProxy fill the working directory with logs, spelled forms only
  arducopter: robSpelledCwd({ model: 1, speedup: 1, defaults: 1, home: 1 }, (scan) => scan.options.has("model")),
  arduplane: robSpelledCwd({ model: 1, speedup: 1, defaults: 1, home: 1 }, (scan) => scan.options.has("model")),
  ardurover: robSpelledCwd({ model: 1, speedup: 1, defaults: 1, home: 1 }, (scan) => scan.options.has("model")),
  ardusub: robSpelledCwd({ model: 1, speedup: 1, defaults: 1, home: 1 }, (scan) => scan.options.has("model")),
  mavproxy: robSpelledCwd({ master: 1, out: 1, "aircraft": 1, "state-basedir": 1 }, (scan) => scan.options.has("master")),
  pantler: robSpelledCwd({}, (scan) => scan.operands.some((word) => /\.moos$/i.test(word))),
  plogger: robSpelledCwd({}, (scan) => scan.operands.some((word) => /\.moos$/i.test(word))),
  // Recording and bag/recording file tools
  ros2: ros2Writes, rosbag: rosbagWrites, mcap: mcapWrites, "mcap-cli": mcapWrites, "pymcap-cli": mcapWrites,
  // Robot descriptions and model conversion
  xacro: robLastNamedOut({ o: 1, output: 1 }, "o", "output"),
  urdf_to_graphiz: urdfGraphizWrites,
  urdf2webots: robNamedOut({ input: 1, output: 1, "tool-slot": 1 }, "output"),
  compile: mujocoCompileWrites,
  // Trajectory evaluation and calibration
  evo_traj: evoWrites, evo_ape: evoWrites, evo_rpe: evoWrites, evo_res: evoWrites,
  kalibr_calibrate_cameras: kalibrWrites, kalibr_calibrate_imu: kalibrWrites,
  kalibr_calibrate_camera_imu: kalibrWrites,
  kalibr_bagcreater: robNamedOut({ folder: 1, "output-bag": 1 }, "output-bag"),
  kalibr_create_target_pdf: robSpelledCwd({ type: 1, nx: 1, ny: 1, csx: 1, csy: 1, "marker-size": 1 }, (scan) => scan.options.has("type")),
  // Depth-camera recording and conversion
  "rs-record": robNamedOut({ f: 1, file: 1, t: 1, time: 1 }, "f", "file"),
  "rs-convert": robNamedOut({ i: 1, input: 1, p: 1, prefix: 1 }, "p", "prefix"),
  // Point-cloud converters and filters: the last operand is the cloud they write
  pcl_convert_pcd_ascii_binary: robLastOperand(), pcl_pcd2ply: robLastOperand(),
  pcl_ply2pcd: robLastOperand(), pcl_ply2obj: robLastOperand(), pcl_obj2pcd: robLastOperand(),
  pcl_pcd2vtk: robLastOperand(), pcl_vtk2pcd: robLastOperand(), pcl_mesh2pcd: robLastOperand(),
  pcl_pcd2png: robLastOperand(), pcl_png2pcd: robLastOperand(), pcl_voxel_grid: robLastOperand(),
  pcl_outlier_removal: robLastOperand(), pcl_pass_through_filter: robLastOperand(),
  pcl_progressive_morphological_filter: robLastOperand(), pcl_fast_bilateral_filter: robLastOperand(),
  pcl_bilateral_filter: robLastOperand(), pcl_mls_smoothing: robLastOperand(),
  pcl_normal_estimation: robLastOperand(), pcl_pcd_change_viewpoint: robLastOperand(),
  pcl_transform_point_cloud: robLastOperand(), pcl_merge_pcd: robLastOperand(),
  pcl_concatenate_points_pcd: () => ["."],
  // Viewers, GUIs, print-only dumps and launch/script shells that write nothing here
  rviz: ROB_SILENT, rviz2: ROB_SILENT, rqt: ROB_SILENT, "rqt_gui": ROB_SILENT,
  foxglove: ROB_SILENT, "foxglove-studio": ROB_SILENT, lichtblick: ROB_SILENT,
  plotjuggler: ROB_SILENT, rerun: ROB_SILENT, simulate: ROB_SILENT, testspeed: ROB_SILENT,
  derivative: ROB_SILENT, check_urdf: ROB_SILENT, "moveit_setup_assistant": ROB_SILENT,
  "drake-visualizer": ROB_SILENT, model_visualizer: ROB_SILENT, "meshcat-server": ROB_SILENT,
  coppeliasim: ROB_SILENT, "isaac-sim": ROB_SILENT, isaacsim: ROB_SILENT, carla: ROB_SILENT,
  carlaue4: ROB_SILENT, airsim: ROB_SILENT, choreonoid: ROB_SILENT, openrave: ROB_SILENT,
  gmat: ROB_SILENT, gmatconsole: ROB_SILENT, px4: ROB_SILENT, qgroundcontrol: ROB_SILENT,
  missionplanner: ROB_SILENT, "betaflight-configurator": ROB_SILENT, "inav-configurator": ROB_SILENT,
  veloview: ROB_SILENT, "realsense-viewer": ROB_SILENT, "rs-depth-quality": ROB_SILENT,
  "rs-enumerate-devices": ROB_SILENT, pcl_viewer: ROB_SILENT, pcl_visualizer: ROB_SILENT,
  roslaunch: ROB_SILENT, rosrun: ROB_SILENT, roscore: ROB_SILENT, rosmaster: ROB_SILENT,
  cartographer_offline_node: ROB_SILENT, slam_toolbox: ROB_SILENT,
});

/**
 * The file a robotics simulation or recording tool writes in one segment, if it is one: a dry
 * run, help and version write nothing, a delegating runner's own log or error file counts, and a
 * build or version suffix (`gazebo.exe`, `webots2025`, `xacro.py`) is the tool itself.
 */
function robWrites(words: string[]): string[] {
  const { words: command, extra } = robCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return robTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  const versioned = /^(gazebo|webots|rosbag|fgfs|jsbsim)\d[\d._-]*$/.exec(verb);
  if (versioned) verb = versioned[1]!;
  if (robAsking(args) || robDry(args)) return robTargets(extra);
  const tool = Object.hasOwn(ROB_TOOLS, verb) ? ROB_TOOLS[verb] : undefined;
  return robTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a robotics simulation or recording tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...robWrites(words)]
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
