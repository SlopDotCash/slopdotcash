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

/** One energy or power-system simulation tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface NrgScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan an energy or power-system simulation tool's arguments past its settings' values, so
 * `energyplus -w gen/weather.epw -d gen/out gen/model.idf`, `openstudio run -w gen/workflow.osw` and
 * `gridlabd -o gen/model.out gen/feeder.glm` write only what they name: `--output-directory=gen/out`,
 * `--output-directory gen/out`, `-dgen/out` and a single-dash long option (`gridlabd -output gen/out.txt
 * gen/feeder.glm`) all name the same setting, an option that takes several values takes them all (a count
 * of -1 takes every word up to the next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the tool's: EnergyPlus's `-d` names
 * the output directory it fills where its `-w` weather file is only read, and GridLAB-D's `-o` names the
 * output it writes where its `.glm` operand is only read. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting.
 */
function nrgScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): NrgScan {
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
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `mpirun -np 8 flow gen/case.DATA`, `srun -n 16 openfast gen/turbine.fst`, `conda run -n energy energyplus …`,
 * `python3 turbsim.py gen/wind.inp`, `xvfb-run -a openstudioapp …` (whose own `-e` error file is a write too)
 * and `timeout 3600 energyplus gen/model.idf`. A package script (`pnpm run simulate`) is not an energy or power-system simulation tool.
 */
function nrgCommand(words: string[]): { words: string[]; extra: string[] } {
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
const nrgNamed = ({ options }: NrgScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file an energy or power-system simulation tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function nrgLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const nrgTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(nrgLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function nrgSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const nrgAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help|--version|-version)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const nrgDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/city.inp` is `gen/city`, and a name with no extension is itself. */
const nrgStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool that writes beside its input under the input's stem: `openfast gen/turbine.fst` writes `gen/turbine.out`. */
const nrgBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = nrgScan(args).operands[0];
    return input === undefined ? [] : nrgTargets(extensions.map((ext) => nrgStem(input) + ext));
  };



/** An energy viewer, print-only dump or GUI/script shell: what a project, macro or script names is the project's, so nothing here. */
const NRG_SILENT = () => [] as string[];

/** A simulator that fills its working directory: `expandobjects` writes `expanded.idf` where it runs, so the directory itself. */
const NRG_CWD = () => ["."];

/** A deck-driven simulator that fills its working directory once it names a deck: `opendsscmd gen/feeder.dss` exports where it runs. */
const nrgDeckCwd = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const scan = nrgScan(args, takes);
    return scan.operands.length || scan.options.size ? ["."] : [];
  };

/**
 * A simulator known by a generic name (`flow`, `eclipse`, `gem`, `stars`, `atp`, `emtp`, `bps`) is only
 * that simulator when its deck is spelled as the tool spells it — a `.DATA`, `.dat`, `.atp` or `.cfg`
 * operand, or the option that names the deck — so `flow gen/notes.txt` and a bare `gem` write nothing here.
 * It writes beside the deck under the deck's stem, or into the directory its output option names.
 */
const nrgSpelledDeck = (deck: RegExp, takes: Record<string, number>, deckOptions: string[], outputOptions: string[], extensions: string[]) =>
  (args: string[]) => {
    const scan = nrgScan(args, takes);
    const named = nrgNamed(scan, ...deckOptions)[0] ?? scan.operands.find((word) => deck.test(word));
    if (named === undefined) return [];
    const out = nrgNamed(scan, ...outputOptions)[0];
    if (out !== undefined) return nrgTargets([out]);
    if (extensions.length === 0) return ["."];
    return nrgTargets(extensions.map((ext) => nrgStem(named) + ext));
  };

/**
 * EnergyPlus: `-d`/`--output-directory` is the directory it fills with `eplusout.*` (the working
 * directory by default, where a bare run reads `in.idf`/`in.epw`), `-w` weather and `-i` dictionary
 * are only read, and `-p`/`-s` only rename the outputs inside that directory.
 */
function energyplusWrites(args: string[]): string[] {
  const scan = nrgScan(args, {
    d: 1, "output-directory": 1, w: 1, weather: 1, i: 1, idd: 1, p: 1, "output-prefix": 1,
    s: 1, "output-suffix": 1, a: 0, annual: 0, c: 0, convert: 0, D: 0, "design-day": 0,
    m: 0, epmacro: 0, r: 0, readvars: 0, x: 0, expandobjects: 0, "convert-only": 0,
  });
  const dir = nrgNamed(scan, "d", "output-directory")[0];
  return nrgTargets([dir ?? "."]);
}

/**
 * OpenStudio CLI: `run -w workflow.osw` fills the `run/` directory beside the workflow and writes
 * `out.osw` beside it, `update -w workflow.osw` rewrites the workflow in place, and
 * `measure --update dir` rewrites the measure metadata in that directory; the app and the
 * information forms write nothing here.
 */
function openstudioWrites(args: string[]): string[] {
  const [sub, rest] = nrgSub(args, { verbose: 0, debug: 0 });
  const scan = nrgScan(rest, { w: 1, workflow: 1, update: 0, measures_only: 0, "measures-only": 0, debug: 0, verbose: 0 });
  const named = nrgNamed(scan, "w", "workflow")[0] ?? scan.operands.find((word) => /\.osw$/i.test(word));
  const workflow = named === undefined || /[$`]/.test(named) ? undefined : named;
  const beside = (file: string, name: string) => {
    const at = file.lastIndexOf("/");
    return at === -1 ? name : `${file.slice(0, at)}/${name}`;
  };
  if (/^run$/i.test(sub)) {
    return workflow === undefined ? [] : nrgTargets([beside(workflow, "run"), beside(workflow, "out.osw")]);
  }
  if (/^update$/i.test(sub)) return workflow === undefined ? [] : nrgTargets([workflow]);
  if (/^measure$/i.test(sub) && (scan.flags.has("update") || scan.options.has("update"))) {
    return nrgTargets(scan.operands);
  }
  return [];
}

/**
 * GridLAB-D: a `.glm` model fills its working directory (or the `-W` work directory) with the
 * recorder/collector files the model names, `-o`/`--output` is a file it writes, `--validate`
 * writes `validate.txt`, and a tool form such as `fire_report -o=gen/fires.csv` writes its `-o`;
 * the `--modhelp`/`--example`/`--info`/`--globals` information forms only print.
 */
function gridlabdWrites(args: string[]): string[] {
  if (args.some((word) => /^--(?:modhelp|example|info|globals|copyright|check)$/.test(word))) return [];
  const scan = nrgScan(args, {
    o: 1, output: 1, W: 1, workdir: 1, D: 1, define: 1, validate: 0, verbose: 0, debug: 0,
    quiet: 0, warn: 0, threadcount: 1, randomseed: 1, kml: 0, dumpall: 0, profiler: 1,
  });
  const named = nrgNamed(scan, "o", "output");
  const model = scan.operands.find((word) => /\.glm$/i.test(word));
  const work = nrgNamed(scan, "W", "workdir")[0];
  const targets: (string | undefined)[] = [...named];
  if (scan.flags.has("validate")) targets.push("validate.txt");
  if (model !== undefined) targets.push(work ?? ".");
  return nrgTargets(targets);
}

/**
 * OpenDSS: `opendsscmd feeder.dss` runs the script and its `Show`/`Export` results land in the
 * working directory; the bare interactive prompt and the GUI write nothing here, and `/nogui`
 * is a switch, never a script.
 */
function opendssWrites(args: string[]): string[] {
  const scan = nrgScan(args, { f: 0 });
  const script = scan.operands.find((word) => /\.dss$/i.test(word));
  return script === undefined ? [] : ["."];
}

/**
 * OPM Flow, known by the generic name `flow` (and its `flow_blackoil`/`flow_comp` kin): only a
 * `.DATA` deck operand or `--ecl-deck-file-name` makes it the reservoir simulator, so
 * `flow gen/notes.txt` writes nothing here. It fills `--output-dir`, or the deck's own directory.
 */
function flowWrites(args: string[]): string[] {
  const scan = nrgScan(args, {
    "ecl-deck-file-name": 1, "output-dir": 1, "linear-solver": 1, "threads-per-process": 1,
    "output-mode": 1, "enable-ecl-output": 1, "enable-vtk-output": 1, "solver-max-time-step-in-days": 1,
  });
  const deck = nrgNamed(scan, "ecl-deck-file-name")[0] ?? scan.operands.find((word) => /\.data$/i.test(word));
  if (deck === undefined) return [];
  const out = nrgNamed(scan, "output-dir")[0];
  if (out !== undefined) return nrgTargets([out]);
  const at = deck.lastIndexOf("/");
  return nrgTargets([at === -1 ? "." : deck.slice(0, at)]);
}

/** TurbSim: the input operand's root name gains `.bts` beside it; a bare run reads `TurbSim.inp` and writes `TurbSim.bts` where it runs. */
function turbsimWrites(args: string[]): string[] {
  const scan = nrgScan(args, { h: 0 });
  const input = scan.operands[0];
  return nrgTargets([input === undefined ? "TurbSim.bts" : `${nrgStem(input)}.bts`]);
}

/**
 * URBANopt, known by the generic name `uo`: only a `run`/`process`/`opendss` form spelling its
 * `--feature`/`--scenario` files is the district-energy runner, and it fills its working
 * directory with the run and reports; `uo gen/notes.txt` writes nothing here.
 */
function urbanoptWrites(args: string[]): string[] {
  const [sub, rest] = nrgSub(args, {});
  if (!/^(?:run|process|opendss)$/i.test(sub)) return [];
  const scan = nrgScan(rest, { feature: 1, scenario: 1, equipment: 1, config: 1, reopt: 0, default: 0 });
  const spelled = ["feature", "scenario", "config"].some((name) => scan.options.has(name));
  return spelled ? ["."] : [];
}

/**
 * OpenModelica's compiler, known by the generic name `omc`: a `.mos` script is a script shell
 * (what it names is the project's), while `-s model.mo` generates the simulation code and
 * executable in the working directory.
 */
function omcWrites(args: string[]): string[] {
  const scan = nrgScan(args, { s: 0, simulation: 0, i: 0, interactive: 0, d: 1, debug: 1 });
  const model = scan.operands.find((word) => /\.mo$/i.test(word));
  const generating = scan.flags.has("s") || scan.flags.has("simulation");
  return generating && model !== undefined ? ["."] : [];
}

/** An in-place updater: every operand file is rewritten where it sits, as `idfversionupdater gen/model.idf` rewrites the model. */
const nrgInPlace = (takes: Record<string, number> = {}) =>
  (args: string[]) => nrgTargets(nrgScan(args, takes).operands);

/**
 * The energy and power-system simulation tools whose writes the guard counts, by name: building
 * energy, distribution and transmission power flow, electromagnetic transients, wind-turbine
 * aeroelasticity, reservoir simulation, district energy and energy-system planning. A directory
 * a simulator fills is counted as that directory, a named output option is the file it writes, a
 * beside-the-deck result is counted under the deck's stem, and a viewer, GUI, print-only dump or
 * macro/script shell writes nothing here — what a project, macro or script names is the project's.
 * A tool known by a generic name (`flow`, `eclipse`, `gem`, `stars`, `atp`, `emtp`, `bps`, `uo`,
 * `omc`) is only counted when its deck or feature files are spelled as the tool spells them, so
 * `flow gen/notes.txt`, a bare `gem` and `uo gen/notes.txt` write nothing here. The table is
 * null-prototype and read with `Object.hasOwn`, so `constructor` and `toString` are no tool.
 */
const NRG_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // Building energy: output directory filled, run directory beside the workflow, listing beside the deck
  energyplus: energyplusWrites, openstudio: openstudioWrites,
  trnexe: nrgBeside(".lst"), trnsys: nrgBeside(".lst"),
  expandobjects: NRG_CWD, readvarseso: nrgDeckCwd(), epmacro: nrgBeside(".idf"),
  idfversionupdater: nrgInPlace(),
  // Distribution power flow and co-simulation decks fill the working directory
  gridlabd: gridlabdWrites, opendsscmd: opendssWrites, opendss: opendssWrites,
  // Electromagnetic transients: listing and plot file beside the spelled deck
  atp: nrgSpelledDeck(/\.atp$/i, {}, [], [], [".lis", ".pl4"]),
  emtp: nrgSpelledDeck(/\.atp$/i, {}, [], [], [".lis", ".pl4"]),
  tpbig: nrgSpelledDeck(/\.atp$/i, {}, [], [], [".lis", ".pl4"]),
  pl42mat: nrgBeside(".mat"),
  // Wind-turbine aeroelasticity: output beside the spelled input, HAWC2 relative to the working directory
  openfast: nrgSpelledDeck(/\.fstf?$/i, {}, [], [], [".out"]),
  "fast.farm": nrgSpelledDeck(/\.fstf?$/i, {}, [], [], [".out"]),
  fastfarm: nrgSpelledDeck(/\.fstf?$/i, {}, [], [], [".out"]),
  turbsim: turbsimWrites,
  aerodyn_driver: nrgBeside(".out"), beamdyn_driver: nrgBeside(".out"),
  hydrodyn_driver: nrgBeside(".out"), moordyn_driver: nrgBeside(".out"),
  subdyn_driver: nrgBeside(".out"), elastodyn_driver: nrgBeside(".out"),
  servodyn_driver: nrgBeside(".out"), inflowwind_driver: nrgBeside(".out"),
  hawc2: nrgSpelledDeck(/\.htc$/i, {}, [], [], []), hawc2mb: nrgSpelledDeck(/\.htc$/i, {}, [], [], []),
  hawcstab2: nrgSpelledDeck(/\.htc$/i, {}, [], [], []),
  flex5: nrgDeckCwd(),
  // Reservoir simulation: beside the spelled deck, or the named output directory
  flow: flowWrites, flow_blackoil: flowWrites, flow_comp: flowWrites, flow_ebos: flowWrites,
  eclipse: nrgSpelledDeck(/\.data$/i, {}, [], [], [".PRT"]),
  frontsim: nrgSpelledDeck(/\.data$/i, {}, [], [], [".PRT"]),
  intersect: nrgSpelledDeck(/\.(?:data|ixf)$/i, {}, [], [], [".PRT"]),
  imex: nrgSpelledDeck(/\.dat$/i, { f: 1, wd: 1 }, ["f"], ["wd"], [".out"]),
  gem: nrgSpelledDeck(/\.dat$/i, { f: 1, wd: 1 }, ["f"], ["wd"], [".out"]),
  stars: nrgSpelledDeck(/\.dat$/i, { f: 1, wd: 1 }, ["f"], ["wd"], [".out"]),
  waiwera: nrgSpelledDeck(/\.json$/i, {}, [], [], [".h5"]),
  // District energy and Modelica code generation, spelled forms only
  uo: urbanoptWrites, urbanopt: urbanoptWrites, omc: omcWrites,
  // ESP-r, known by the generic name `bps`: only a spelled `-file model.cfg` run fills the working directory
  bps: nrgSpelledDeck(/\.cfg$/i, { file: 1, mode: 1 }, ["file"], [], []),
  // Viewers, GUIs, print-only dumps and macro/script shells that write nothing here
  eplaunch: NRG_SILENT, idfeditor: NRG_SILENT, openstudioapp: NRG_SILENT,
  trnbuild: NRG_SILENT, trnedit: NRG_SILENT, doe2: NRG_SILENT, equest: NRG_SILENT,
  iesve: NRG_SILENT, designbuilder: NRG_SILENT, tas: NRG_SILENT, hevacomp: NRG_SILENT,
  ecotect: NRG_SILENT, rpict: NRG_SILENT, rtrace: NRG_SILENT, oconv: NRG_SILENT,
  gensky: NRG_SILENT, rcontrib: NRG_SILENT, mkillum: NRG_SILENT, falsecolor: NRG_SILENT,
  daysim: NRG_SILENT, psse: NRG_SILENT, psse33: NRG_SILENT, psse34: NRG_SILENT, psse35: NRG_SILENT,
  powerfactory: NRG_SILENT, digsilent: NRG_SILENT, etap: NRG_SILENT, cyme: NRG_SILENT,
  cymdist: NRG_SILENT, neplan: NRG_SILENT, eurostag: NRG_SILENT, sincal: NRG_SILENT,
  easypower: NRG_SILENT, skm: NRG_SILENT, oneliner: NRG_SILENT, cape: NRG_SILENT,
  windmil: NRG_SILENT, synergi: NRG_SILENT, powerworld: NRG_SILENT, pslf: NRG_SILENT,
  gridcal: NRG_SILENT, veragrid: NRG_SILENT, pandapower: NRG_SILENT, matpower: NRG_SILENT,
  psat: NRG_SILENT, pscad: NRG_SILENT, emtprv: NRG_SILENT, "emtp-rv": NRG_SILENT,
  atpdraw: NRG_SILENT, plotxy: NRG_SILENT, rscad: NRG_SILENT, rtlab: NRG_SILENT,
  sam: NRG_SILENT, sdktool: NRG_SILENT, pvsyst: NRG_SILENT, pvsol: NRG_SILENT,
  helioscope: NRG_SILENT, homer: NRG_SILENT, homerpro: NRG_SILENT, retscreen: NRG_SILENT,
  leap: NRG_SILENT, plexos: NRG_SILENT, promod: NRG_SILENT, gridview: NRG_SILENT,
  uplan: NRG_SILENT, encompass: NRG_SILENT, servm: NRG_SILENT, energyplan: NRG_SILENT,
  windpro: NRG_SILENT, windsim: NRG_SILENT, meteodyn: NRG_SILENT, bladed: NRG_SILENT,
  qblade: NRG_SILENT, xfoil: NRG_SILENT, xflr5: NRG_SILENT, ashes: NRG_SILENT,
  orcaflex: NRG_SILENT, windfarmer: NRG_SILENT, openwind: NRG_SILENT, windographer: NRG_SILENT,
  solarpilot: NRG_SILENT, solartrace: NRG_SILENT, petrel: NRG_SILENT, tnavigator: NRG_SILENT,
  mrst: NRG_SILENT, winprop: NRG_SILENT, petrasim: NRG_SILENT, termis: NRG_SILENT,
  stanet: NRG_SILENT, polysun: NRG_SILENT, tsol: NRG_SILENT, aspenplus: NRG_SILENT,
  hysys: NRG_SILENT, chemcad: NRG_SILENT, proii: NRG_SILENT, unisim: NRG_SILENT,
  petrosim: NRG_SILENT, symmetry: NRG_SILENT, gproms: NRG_SILENT, dynsim: NRG_SILENT,
  dwsim: NRG_SILENT, cofe: NRG_SILENT, idaes: NRG_SILENT, pyomo: NRG_SILENT,
  refprop: NRG_SILENT, coolprop: NRG_SILENT, ees: NRG_SILENT, pybamm: NRG_SILENT,
  dymola: NRG_SILENT, simulationx: NRG_SILENT, amesim: NRG_SILENT, gtsuite: NRG_SILENT,
});

/**
 * The file an energy or power-system simulation tool writes in one segment, if it is one: a dry
 * run, help and version write nothing, a delegating runner's own log or error file counts, and a
 * build or version suffix (`energyplus.exe`, `trnexe64`, `turbsim.py`) is the tool itself.
 */
function nrgWrites(words: string[]): string[] {
  const { words: command, extra } = nrgCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return nrgTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  const versioned = /^(energyplus|openstudio|gridlabd|opendsscmd|openfast|turbsim|trnexe)\d[\d._-]*$/.exec(verb);
  if (versioned) verb = versioned[1]!;
  if (nrgAsking(args) || nrgDry(args)) return nrgTargets(extra);
  const tool = Object.hasOwn(NRG_TOOLS, verb) ? NRG_TOOLS[verb] : undefined;
  return nrgTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an energy or power-system simulation tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...nrgWrites(words)]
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
