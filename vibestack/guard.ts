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

/** One engineering-simulation tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface EngScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan an engineering-simulation tool's arguments past its settings' values, so `simpleFoam -case gen/wing`,
 * `comsol batch -inputfile gen/heat.mph -outputfile gen/heat-out.mph` and `febio4 -i gen/tissue.feb -p gen/tissue.xplt` write only what they
 * name: `--case=gen/x`, `--case gen/x`, `-pgen/x` and a single-dash long option (`comsol batch … -outputfile gen/out.mph`,
 * `dakota -input gen/study.in -output gen/study.out`) all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next option), an option whose value is optional records
 * an empty value when none follows, and `--` ends the options. A letter's meaning is the tool's: MAPDL's `-o` names the output it writes where its `-i` input is only read,
 * FEBio's `-i` names the model it reads where its `-p` names the plot file it writes, and Abaqus's `cpus=`
 * names a processor count, never a file. Option tables are
 * read with `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting.
 */
function engScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): EngScan {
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
 * the tool itself: `mpirun -np 8 simpleFoam -parallel`, `srun -n 16 SU2_CFD gen/wing.cfg`, `conda run -n eng simpleFoam …`,
 * `python3 foamToVTK.py -case gen/wing`, `xvfb-run -a paraview …` (whose own `-e` error file is a write too)
 * and `timeout 3600 simpleFoam`. A package script (`pnpm run simulate`) is not an engineering-simulation tool.
 */
function engCommand(words: string[]): { words: string[]; extra: string[] } {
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
const engNamed = ({ options }: EngScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file an engineering-simulation tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function engLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const engTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(engLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function engSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const engAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help|--version|-version)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const engDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/city.inp` is `gen/city`, and a name with no extension is itself. */
const engStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `comsol batch -inputfile gen/heat.mph -outputfile gen/heat-out.mph`. */
const engNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => engTargets(engNamed(engScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `surfaceConvert gen/wing.stl gen/wing.vtk`. */
const engLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = engScan(args, takes);
    return operands.length >= 2 ? engTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `ccx gen/beam` writes beside its job name. */
const engBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = engScan(args).operands[0];
    return input === undefined ? [] : engTargets(extensions.map((ext) => engStem(input) + ext));
  };


/** Every value an option was given, whatever case its name was spelled in: solver option spellings vary in case. */
const engNamedCI = ({ options }: EngScan, ...names: string[]) => {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return [...options].filter(([name]) => wanted.has(name.toLowerCase())).flatMap(([, values]) => values);
};

/** The values of `key=value` operands under any of these keys: `lsdyna i=gen/crash.k jobid=crash`. */
const engKeyword = (operands: string[], ...keys: string[]) => {
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  return operands.flatMap((word) => {
    const eq = word.indexOf("=");
    return eq > 0 && wanted.has(word.slice(0, eq).toLowerCase()) ? [word.slice(eq + 1)] : [];
  });
};

/** A comma-separated list of files as one value names them: a comma-separated option value. */
const engComma = (values: string[]) => values.flatMap((value) => value.split(",").map((part) => part.trim()).filter(Boolean));

/** A file inside a named directory, or the file itself when no directory is named. */
const engJoin = (dir: string | undefined, file: string) =>
  dir === undefined || dir === "" || file.startsWith("/") ? file : `${dir.replace(/\/+$/, "")}/${file}`;

/** An engineering viewer, print-only dump or script shell: what a project, macro or script names is the project's, so nothing here. */
const ENG_SILENT = () => [] as string[];

/** A solver that fills its working directory: `SU2_CFD gen/wing.cfg` writes its restart and history where it runs, so the directory itself. */
const ENG_CWD = () => ["."];

/** A tool whose last operand is the file it writes, once it names an input too: `surfaceConvert gen/wing.stl gen/wing.vtk`. */
const ENG_LAST = engLastOperand();

/** The operands from a position on. */
const engOperandsFrom = (at: number, takes: Record<string, number> = {}) =>
  (args: string[]) => engTargets(engScan(args, takes).operands.slice(at));

/** One operand by position. */
const engOperandAt = (at: number, takes: Record<string, number> = {}) =>
  (args: string[]) => engTargets([engScan(args, takes).operands[at]]);

/** An in-place editor: every operand file is rewritten where it sits. */
const engInPlace = (takes: Record<string, number> = {}) =>
  (args: string[]) => engTargets(engScan(args, takes).operands);

/**
 * A solver run named by a config/deck operand or option that fills its working directory:
 * `elmersolver gen/heat.sif`, `nekrs --setup gen/channel.par`. A bare invocation (or flags alone)
 * names no deck, errors out and writes nothing, so it counts nothing — as `su2Writes` and
 * `engDeckCwd` already require. Only a tool that genuinely runs its case on bare invocation
 * (`converge`, pinned `ENG_CWD` below) is exempt.
 */
const engConfigCwd = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const scan = engScan(args, takes);
    return scan.operands.length || scan.options.size ? ["."] : [];
  };

/** Whether an operand names a deck file rather than a subcommand word: `gen/forging.for`, `forging.for`, `gen/testrun`. */
const engDeckOperand = (word: string) => /[/\\]/.test(word) || /\.[^/.]+$/.test(word);

/**
 * A generic name another tool also answers to (`cm`, `impact`, `magma` — Magma the algebra system
 * runs `magma script.m`): only a deck-file operand counts, so a bare invocation or a plain
 * subcommand word (`cm status`) is not this solver filling its working directory.
 */
const engGenericConfigCwd = (notDeck: RegExp = /$^/) =>
  (args: string[]) =>
    engScan(args).operands.some((word) => engDeckOperand(word) && !notDeck.test(word)) ? ["."] : [];

/**
 * Transvalor FORGE, whose forming deck fills its working directory — but `forge` is also Foundry's
 * CLI (whose `foundry.toml` this registry parses), so only a forming-deck operand counts:
 * `forge gen/forging.for` writes here, while Foundry subcommands (`forge test`, `forge build`,
 * `forge script gen/Deploy.s.sol`, `forge --root gen/contracts test`) and bare `forge` do not.
 */
function forgeWrites(args: string[]): string[] {
  const foundry = /^(?:test|build|script|create|fmt|snapshot|coverage|doc|init|install|update|remappings|inspect|flatten|config|bind|geiger|clean|completions|cache|verify-contract|verify-bytecode|verify-check|clone|generate|lint|eip712|compiler|soldeer|keystore|wallet|selectors|tree|check|debug|fuzz|t|b|s|c|f)$/i;
  const [first] = engScan(args, { root: 1 }).operands;
  if (first === undefined || foundry.test(first)) return [];
  return engDeckOperand(first) && !/\.(?:sol|toml)$/i.test(first) ? ["."] : [];
}

/**
 * An OpenFOAM solver or case utility: the `-case` directory it fills with time directories, mesh or
 * post-processing (or its working directory, OpenFOAM's default case); `-parallel`, `-overwrite` and
 * `-region` name no file, and a `-dry-run` is already silent above.
 */
const foamWrites = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const scan = engScan(args, { case: 1, region: 1, solver: 1, dict: 1, func: 1, time: 1, latestTime: 0, parallel: 0, overwrite: 0, ...takes });
    const named = engNamed(scan, "case");
    return engTargets(named.length ? named : ["."]);
  };

/** OpenFOAM `checkMesh`: a report it prints, unless a `-write…` flag makes it write fields or sets into the case. */
function checkMeshWrites(args: string[]): string[] {
  return args.some((word) => /^-write/.test(word)) ? foamWrites()(args) : [];
}

/** OpenFOAM `foamDictionary`: printing an entry writes nothing; `-set`/`-add`/`-remove` rewrite the dictionary operand in place. */
function foamDictionaryWrites(args: string[]): string[] {
  const scan = engScan(args, { entry: 1, set: 1, add: 1, remove: 1, case: 1 });
  const edits = ["set", "add", "remove"].some((name) => scan.options.has(name) || scan.flags.has(name));
  return edits ? engTargets(scan.operands) : [];
}

/** An SU2 module: its config operand is read, its restart/history/surface files fill the working directory; `-d` only lists output fields. */
function su2Writes(args: string[]): string[] {
  if (args.some((word) => /^(?:-d|--dry-run)$/.test(word))) return [];
  const scan = engScan(args, { t: 1, threads: 1 });
  return scan.operands.length ? ["."] : [];
}

/**
 * Abaqus: `job=` names every file the analysis generates in the working directory (`.odb`, `.dat`,
 * `.msg`, `.sta`), `input=` is only read and `cpus=` a count; `fetch job=` copies the example input
 * into the working directory, while CAE/Viewer, its Python shell and the information forms write
 * nothing here — what a CAE script names is the project's.
 */
function abaqusWrites(args: string[]): string[] {
  const scan = engScan(args, {});
  const [first] = scan.operands;
  if (/^(?:cae|viewer|python|help|info|doc|licensing|whereami|system|support)$/i.test(first ?? "")) return [];
  const job = engKeyword(scan.operands, "job", "j", "oldjob")[0];
  if (/^fetch$/i.test(first ?? "")) return job === undefined ? [] : engTargets([`${engStem(job)}.inp`]);
  if (/^make$/i.test(first ?? "")) return ["."];
  return job === undefined ? [] : ["."];
}

/**
 * ANSYS Mechanical APDL: `-o` is the output file it writes, `-i` the input it reads, `-j` the job
 * name and `-dir` the working directory its result files fill; without a batch form it is the
 * launcher or GUI, which writes nothing here.
 */
function mapdlWrites(args: string[]): string[] {
  const scan = engScan(args, {
    i: 1, o: 1, j: 1, dir: 1, p: 1, np: 1, m: 1, db: 1, s: 1, d: 1, g: 1, mpi: 1, machines: 1,
    b: 0, dis: 0, smp: 0, aas: 0, noread: 0, list: 0, nolist: 0,
  });
  const named = engNamed(scan, "o");
  const dir = engNamed(scan, "dir")[0];
  const batch = scan.flags.has("b") || scan.options.has("i") || named.length > 0;
  if (!batch) return [];
  return engTargets([...named, dir ?? "."]);
}

/**
 * COMSOL: `batch` saves its `-outputfile` (or overwrites its `-inputfile` when none is named) plus
 * any `-batchlog`; `compile` writes the `.class` beside its Java file; the server and GUI forms
 * write nothing here. The bare `comsolbatch` command is the batch form itself.
 */
const comsolBatchWrites = (args: string[]) => {
  const scan = engScan(args, {
    inputfile: 1, outputfile: 1, batchlog: 1, job: 1, jobfile: 1, methodcall: 1,
    np: 1, nn: 1, mpi: 1, mpibootstrap: 1, alivetime: 1, recover: 0, batchlogout: 0,
  });
  const output = engNamed(scan, "outputfile")[0] ?? engNamed(scan, "inputfile")[0];
  return engTargets([output, ...engNamed(scan, "batchlog")]);
};
function comsolWrites(args: string[]): string[] {
  // Global options may precede the target: `comsol -np 4 batch -inputfile …`.
  let at = 0;
  for (; args[at]?.startsWith("-"); at++) if (/^-(?:np|nn|mpi|mpibootstrap)$/.test(args[at]!)) at++;
  const [sub, rest] = engSub(args.slice(at), {});
  if (/^batch$/i.test(sub)) return comsolBatchWrites(rest);
  if (/^compile$/i.test(sub)) {
    const input = engScan(rest).operands[0];
    return input === undefined ? [] : engTargets([`${engStem(input)}.class`]);
  }
  return [];
}

/** LS-DYNA: `i=` names the keyword deck it reads; `d3plot`, `messag` and kin fill the working directory, and any `o=` output counts too. */
function lsdynaWrites(args: string[]): string[] {
  const scan = engScan(args, {});
  const input = engKeyword(scan.operands, "i")[0] ?? scan.operands.find((word) => !word.includes("="));
  if (input === undefined) return [];
  return engTargets([".", ...engKeyword(scan.operands, "o")]);
}

/** CalculiX `ccx`: the job name (after `-i` or bare) is read as `<job>.inp` and written beside it as `<job>.dat` and `<job>.frd`. */
function ccxWrites(args: string[]): string[] {
  const scan = engScan(args, { i: 1 });
  const job = engNamed(scan, "i")[0] ?? scan.operands[0];
  if (job === undefined) return [];
  const stem = job.replace(/\.inp$/i, "");
  return engTargets([`${stem}.dat`, `${stem}.frd`]);
}

/**
 * FEBio: `-i` is the model it reads, `-p` its plot file and `-o` its log; unnamed, both are written
 * beside the input under its stem (`.xplt` and `.log`).
 */
function febioWrites(args: string[]): string[] {
  const scan = engScan(args, { i: 1, r: 1, p: 1, o: 1, s: 1, dump: 1, cnf: 1, task: 1 });
  const input = engNamed(scan, "i")[0] ?? engNamed(scan, "r")[0];
  if (input === undefined && !scan.options.has("p") && !scan.options.has("o")) return [];
  const stem = input === undefined ? undefined : engStem(input);
  return engTargets([
    engNamed(scan, "p")[0] ?? (stem === undefined ? undefined : `${stem}.xplt`),
    engNamed(scan, "o")[0] ?? (stem === undefined ? undefined : `${stem}.log`),
  ]);
}

/** Dakota: `-input` is the study it reads, `-output`/`-error` the files it writes, and its restart/tabular files fill the working directory. */
function dakotaWrites(args: string[]): string[] {
  const scan = engScan(args, { input: 1, json: 1, output: 1, error: 1, preproc: 1, i: 1, o: 1, e: 1 });
  const input = engNamed(scan, "input", "json", "i")[0] ?? scan.operands.at(-1);
  if (input === undefined) return [];
  return engTargets([".", ...engNamed(scan, "output", "o", "error", "e")]);
}

/** ElmerGrid: the `-out` mesh directory it writes, or beside its input mesh under the input's stem. */
function elmerGridWrites(args: string[]): string[] {
  const scan = engScan(args, { out: 1, autoclean: 0, removeunused: 0 });
  const named = engNamed(scan, "out");
  if (named.length) return engTargets(named);
  const input = scan.operands.at(-1);
  return input === undefined ? [] : engTargets([engStem(input)]);
}

/** GetDP: the `.pro` model it reads and the `.res` it writes beside it, or the file its `-o` names. */
function getdpWrites(args: string[]): string[] {
  const scan = engScan(args, { solve: 1, pos: 1, o: 1, v: 1, binary: 0 });
  const named = engNamed(scan, "o");
  if (named.length) return engTargets(named);
  const input = scan.operands[0];
  return input === undefined ? [] : engTargets([`${engStem(input)}.res`]);
}

/** code_saturne: `create` makes its `--case` directory, `run` fills its case (or working) directory, the GUI and information forms write nothing here. */
function codeSaturneWrites(args: string[]): string[] {
  const [sub, rest] = engSub(args, {});
  const scan = engScan(rest, { case: 1, p: 1, param: 1, n: 1, id: 1 });
  if (/^create$/i.test(sub)) return engTargets([engNamed(scan, "case")[0] ?? scan.operands[0]]);
  if (/^run$/i.test(sub)) return engTargets([engNamed(scan, "case")[0] ?? "."]);
  return [];
}

/** Adams: the `ru-solver` form runs a deck and fills the working directory; View/Post and the other GUI/script forms write nothing here. */
function adamsWrites(args: string[]): string[] {
  const [sub] = engSub(args, {});
  return /^(?:ru-solver|solver|run-solver)$/i.test(sub) ? ["."] : [];
}

/** A solver whose named input deck is read and whose results fill the working directory, once it names one: `cfx5solve -def gen/flow.def`. */
const engDeckCwd = (takes: Record<string, number>) =>
  (args: string[]) => {
    const scan = engScan(args, takes);
    return scan.operands.length || scan.options.size ? ["."] : [];
  };

/** MSC Marc: `-j` names the job whose `.out` (and `.t16`) it writes; Mentat is its GUI. */
function marcWrites(args: string[]): string[] {
  const scan = engScan(args, { j: 1, v: 1, nps: 1, mode: 1 });
  const job = engNamed(scan, "j")[0] ?? scan.operands[0];
  return job === undefined ? [] : engTargets([`${engStem(job)}.out`]);
}

/** A named-output solver: `pamcrash -inp gen/crash.pc -outdir gen/out`, else its working directory once it names a deck. */
const engOutdirOrCwd = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => {
    const scan = engScan(args, takes);
    const named = engNamed(scan, ...names);
    if (named.length) return engTargets(named);
    return scan.operands.length || scan.options.size ? ["."] : [];
  };

/**
 * The CFD, structural and engineering-simulation tools whose writes the guard counts, by name:
 * OpenFOAM solvers and case utilities, other CFD codes, structural and explicit-dynamics solvers,
 * multiphysics batch forms, multibody and vehicle solvers, manufacturing-process simulation, and
 * design-optimisation drivers. A case or working directory a solver fills is counted as that
 * directory, a named output option is the file it writes, a beside-the-deck result is counted under
 * the deck's stem, and a viewer, print-only dump or macro/script shell writes nothing here — what a
 * journal, macro or script names is the project's. Meshing tools already counted with the CAD family
 * (gmsh, tetgen and kin) are not repeated here. The table is null-prototype and read with
 * `Object.hasOwn`, so `constructor` and `toString` are no tool.
 */
const ENG_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // OpenFOAM solvers: -case directory or the working directory, filled with time directories
  icofoam: foamWrites(), simplefoam: foamWrites(), pisofoam: foamWrites(), pimplefoam: foamWrites(),
  rhopimplefoam: foamWrites(), rhosimplefoam: foamWrites(), sonicfoam: foamWrites(), rhosonicfoam: foamWrites(),
  rhocentralfoam: foamWrites(), interfoam: foamWrites(), intermixingfoam: foamWrites(),
  compressibleinterfoam: foamWrites(), multiphaseinterfoam: foamWrites(), twophaseeulerfoam: foamWrites(),
  reactingfoam: foamWrites(), firefoam: foamWrites(), chtmultiregionfoam: foamWrites(),
  chtmultiregionsimplefoam: foamWrites(), buoyantpimplefoam: foamWrites(), buoyantsimplefoam: foamWrites(),
  buoyantboussinesqpimplefoam: foamWrites(), buoyantboussinesqsimplefoam: foamWrites(),
  potentialfoam: foamWrites(), laplacianfoam: foamWrites(), scalartransportfoam: foamWrites(),
  boundaryfoam: foamWrites(), adjointshapeoptimizationfoam: foamWrites(), shallowwaterfoam: foamWrites(),
  viscoelasticfoam: foamWrites(), nonnewtonianicofoam: foamWrites(), dnsfoam: foamWrites(),
  enginefoam: foamWrites(), sprayfoam: foamWrites(), coalchemistryfoam: foamWrites(), pdrfoam: foamWrites(),
  xifoam: foamWrites(), rhoreactingfoam: foamWrites(), reactingtwophaseeulerfoam: foamWrites(),
  compressiblemultiphaseinterfoam: foamWrites(), interphasechangefoam: foamWrites(), cavitatingfoam: foamWrites(),
  multiphaseeulerfoam: foamWrites(), driftfluxfoam: foamWrites(), poroussimplefoam: foamWrites(),
  srfpimplefoam: foamWrites(), srfsimplefoam: foamWrites(), overinterfoam: foamWrites(),
  oversimplefoam: foamWrites(), overpimplefoam: foamWrites(), kinematicparcelfoam: foamWrites(),
  mppicfoam: foamWrites(), dpmfoam: foamWrites(), foamrun: foamWrites(), foamexec: foamWrites(),
  movedynamicmesh: foamWrites(), moveenginemesh: foamWrites(),
  // OpenFOAM case utilities: mesh, fields and post-processing written into the case
  blockmesh: foamWrites(), snappyhexmesh: foamWrites(), cartesianmesh: foamWrites(),
  surfacefeatureextract: foamWrites(), toposet: foamWrites(), setfields: foamWrites(),
  createpatch: foamWrites(), createbaffles: foamWrites(), decomposepar: foamWrites(),
  reconstructpar: foamWrites(), reconstructparmesh: foamWrites(), foamtovtk: foamWrites(),
  foamtoensight: foamWrites(), foamtogmv: foamWrites(), foamtofieldview: foamWrites(),
  postprocess: foamWrites(), mapfields: foamWrites(), refinemesh: foamWrites(),
  refinewalllayer: foamWrites(), extrudemesh: foamWrites(), mirrormesh: foamWrites(),
  rotatemesh: foamWrites(), transformpoints: foamWrites(), renumbermesh: foamWrites(),
  splitmeshregions: foamWrites(), mergemeshes: foamWrites(), stitchmesh: foamWrites(),
  subsetmesh: foamWrites(), collapseedges: foamWrites(), fluentmeshtofoam: foamWrites(),
  ansystofoam: foamWrites(), cfx4tofoam: foamWrites(), startofoam: foamWrites(),
  ideasunvtofoam: foamWrites(), checkmesh: checkMeshWrites, surfacecheck: ENG_SILENT,
  patchsummary: ENG_SILENT, foamdictionary: foamDictionaryWrites,
  surfaceconvert: ENG_LAST, surfacetransformpoints: ENG_LAST,
  // Other CFD codes
  su2_cfd: su2Writes, su2_cfd_ad: su2Writes, su2_def: su2Writes, su2_dot: su2Writes,
  su2_geo: su2Writes, su2_sol: su2Writes, su2_msh: su2Writes,
  code_saturne: codeSaturneWrites, converge: ENG_CWD, // bare CONVERGE runs the case in its working directory
  nek5000: ENG_CWD, nekrs: engConfigCwd({ setup: 1 }),
  genmap: ENG_CWD, genbox: ENG_CWD, cfx5solve: engDeckCwd({ def: 1, initial: 1, double: 0 }),
  powerflow: ENG_CWD, scflow: ENG_CWD, scstream: ENG_CWD, flow3d: ENG_CWD, "flow-3d": ENG_CWD,
  kiva: ENG_CWD, forte: ENG_CWD, gtpower: ENG_CWD, acusolve: engDeckCwd({ pb: 1, inp: 1 }),
  polyflow: engConfigCwd(), fidap: engConfigCwd(),
  fluent: ENG_SILENT, cfx5pre: ENG_SILENT, cfx5post: ENG_SILENT, "starccm+": ENG_SILENT,
  xflow: ENG_SILENT, floefd: ENG_SILENT,
  // Structural, explicit-dynamics and multiphysics solvers
  abaqus: abaqusWrites, mapdl: mapdlWrites, ansys: mapdlWrites, comsol: comsolWrites,
  comsolbatch: comsolBatchWrites, lsdyna: lsdynaWrites, mppdyna: lsdynaWrites,
  ccx: ccxWrites, calculix: ccxWrites, febio: febioWrites,
  nastran: engBeside(".f06"), optistruct: engBeside(".out"), genesis: engBeside(".out"),
  radioss: engDeckCwd({ i: 1 }), starter_linux64_gf: engDeckCwd({ i: 1 }), engine_linux64_gf: engDeckCwd({ i: 1 }),
  starter_linux64: engDeckCwd({ i: 1 }), engine_linux64: engDeckCwd({ i: 1 }),
  pamcrash: engOutdirOrCwd({ inp: 1, outdir: 1, i: 1, o: 1 }, ["outdir", "o"]),
  madymo: engOutdirOrCwd({ o: 1, outdir: 1 }, ["o", "outdir"]),
  marc: marcWrites, dytran: engConfigCwd(), autodyn: engConfigCwd(),
  elmersolver: engConfigCwd(), elmergrid: elmerGridWrites, getdp: getdpWrites,
  as_run: engConfigCwd(), run_aster: engConfigCwd(), code_aster: engConfigCwd(),
  z88r: engConfigCwd(), impact: engGenericConfigCwd(), tosca: engConfigCwd(),
  actran: engDeckCwd({ i: 1 }), fesafe: engConfigCwd(), "fe-safe": engConfigCwd(),
  ncode: engConfigCwd(), designlife: engConfigCwd(), femfat: engConfigCwd(),
  // Multibody, vehicle and powertrain solvers
  adams: adamsWrites, mdi: adamsWrites, motionsolve: engConfigCwd(), simpack: engConfigCwd(),
  recurdyn: engConfigCwd(), carsim: engConfigCwd(), trucksim: engConfigCwd(), bikesim: engConfigCwd(),
  carmaker: engConfigCwd(), cm: engGenericConfigCwd(),
  // Manufacturing-process simulation: casting, forming, moulding and welding decks fill the working directory
  magma: engGenericConfigCwd(/\.(?:m|magma)$/i), magmasoft: engConfigCwd(), procast: engConfigCwd(), deform: engConfigCwd(),
  deform3d: engConfigCwd(), simufact: engConfigCwd(), forge: forgeWrites, qform: engConfigCwd(),
  afdex: engConfigCwd(), anycasting: engConfigCwd(), moldflow: engConfigCwd(), moldex3d: engConfigCwd(),
  cadmould: engConfigCwd(), sigmasoft: engConfigCwd(), pamstamp: engConfigCwd(), pamform: engConfigCwd(),
  autoform: engConfigCwd(), dynaform: engConfigCwd(), rocky: engConfigCwd(), edem: engConfigCwd(),
  // Design optimisation and uncertainty drivers
  dakota: dakotaWrites,
  // Viewers, pre/post processors, macro and script shells that write nothing here
  paraview: ENG_SILENT, pvpython: ENG_SILENT, tecplot: ENG_SILENT, ensight: ENG_SILENT,
  visit: ENG_SILENT, lsprepost: ENG_SILENT, cgx: ENG_SILENT, hypermesh: ENG_SILENT,
  hyperview: ENG_SILENT, hypergraph: ENG_SILENT, patran: ENG_SILENT, femap: ENG_SILENT,
  pointwise: ENG_SILENT, icemcfd: ENG_SILENT, ansa: ENG_SILENT, salome: ENG_SILENT,
  "freefem++": ENG_SILENT, freefem: ENG_SILENT, runwb2: ENG_SILENT, mentat: ENG_SILENT,
  motionview: ENG_SILENT, isight: ENG_SILENT, heeds: ENG_SILENT, optislang: ENG_SILENT,
  modefrontier: ENG_SILENT, hyperstudy: ENG_SILENT, prepomax: ENG_SILENT, welsim: ENG_SILENT,
  flac3d: ENG_SILENT, flac: ENG_SILENT, udec: ENG_SILENT, "3dec": ENG_SILENT,
  pfc2d: ENG_SILENT, pfc3d: ENG_SILENT, plaxis: ENG_SILENT,
});

/**
 * The file a CFD, structural or engineering-simulation tool writes in one segment, if it is one: a
 * dry run, help and version write nothing, a delegating runner's own log or error file counts, and a
 * build or version suffix (`simpleFoam.exe`, `ansys251`, `febio4`, `foamToVTK.py`) is the tool itself.
 */
function engWrites(words: string[]): string[] {
  const { words: command, extra } = engCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return engTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  const versioned = /^(ansys|febio|abaqus|adams|converge|comsol|optistruct|radioss|nastran|lsdyna|mppdyna)\d[\d._-]*$/.exec(verb);
  if (versioned) verb = versioned[1]!;
  if (engAsking(args) || engDry(args)) return engTargets(extra);
  const tool = Object.hasOwn(ENG_TOOLS, verb) ? ENG_TOOLS[verb] : undefined;
  return engTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a CFD, structural or engineering-simulation tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...engWrites(words)]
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
