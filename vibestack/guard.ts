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

/** One weather-model tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface WxScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a weather-model tool's arguments past its settings' values, so `grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir gen/met`,
 * `swmm5 gen/city.inp gen/city.rpt gen/city.out` and `concplot -icdump -ogen/plot` write only what they
 * name: `--outdir=gen/x`, `--outdir gen/x`, `-ogen/x` and a single-dash long option (`grid_stat … -outdir gen/met`,
 * `create_newcase --case gen/case --compset FHIST`) all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next option), an option whose value is optional records
 * an empty value when none follows, and `--` ends the options. A letter's meaning is the tool's: grid_stat's `-log` names the log it writes where its config operand is only read,
 * concplot's `-i` names the dump it reads where its `-o` names the plot it writes, and create_newcase's `--compset`
 * names a component set, never a file. Option tables are
 * read with `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting.
 */
function wxScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): WxScan {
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
 * the tool itself: `mpirun -np 8 ./wrf.exe`, `srun -n 16 ./oceanS gen/roms.in`, `conda run -n wx grid_stat …`,
 * `python3 telemac2d.py gen/river.cas`, `xvfb-run -a panoply …` (whose own `-e` error file is a write too)
 * and `timeout 3600 ./wrf.exe`. A package script (`pnpm run forecast`) is not a weather-model tool.
 */
function wxCommand(words: string[]): { words: string[]; extra: string[] } {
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
const wxNamed = ({ options }: WxScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a weather-model tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function wxLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const wxTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(wxLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function wxSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const wxAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help|--version|-version)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const wxDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/city.inp` is `gen/city`, and a name with no extension is itself. */
const wxStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir gen/met`. */
const wxNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => wxTargets(wxNamed(wxScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `swmm5 gen/city.inp gen/city.rpt gen/city.out`. */
const wxLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = wxScan(args, takes);
    return operands.length >= 2 ? wxTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `mf2005 gen/aquifer.nam` writes beside its name file. */
const wxBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = wxScan(args).operands[0];
    return input === undefined ? [] : wxTargets(extensions.map((ext) => wxStem(input) + ext));
  };


/** Every value an option was given, whatever case its name was spelled in: MET and HYSPLIT spellings vary in case. */
const wxNamedCI = ({ options }: WxScan, ...names: string[]) => {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return [...options].filter(([name]) => wanted.has(name.toLowerCase())).flatMap(([, values]) => values);
};

/** The values of `key=value` operands under any of these keys: `gettrk in='gen/fcst' out='gen/tracks'`. */
const wxKeyword = (operands: string[], ...keys: string[]) => {
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  return operands.flatMap((word) => {
    const eq = word.indexOf("=");
    return eq > 0 && wanted.has(word.slice(0, eq).toLowerCase()) ? [word.slice(eq + 1)] : [];
  });
};

/** A comma-separated list of files as one value names them: a comma-separated option value. */
const wxComma = (values: string[]) => values.flatMap((value) => value.split(",").map((part) => part.trim()).filter(Boolean));

/** A file inside a named directory, or the file itself when no directory is named. */
const wxJoin = (dir: string | undefined, file: string) =>
  dir === undefined || dir === "" || file.startsWith("/") ? file : `${dir.replace(/\/+$/, "")}/${file}`;

/** A weather viewer, print-only dump or script shell: what a project, config or script names is the project's, so nothing here. */
const WX_SILENT = () => [] as string[];

/** A model executable that fills its working directory: `wrf.exe` writes `wrfout_d01_…` where it runs, so the directory itself. */
const WX_CWD = () => ["."];

/** A tool whose last operand is the file it writes, once it names an input too: `pb2nc gen/obs.prepbufr gen/obs.nc`. */
const WX_LAST = wxLastOperand();

/** The operands from a position on: `swmm5 gen/city.inp gen/city.rpt gen/city.out` writes its report and binary output. */
const wxOperandsFrom = (at: number, takes: Record<string, number> = {}) =>
  (args: string[]) => wxTargets(wxScan(args, takes).operands.slice(at));

/** One operand by position: `gen_vx_mask gen/grid.grb2 gen/land.poly gen/mask.nc` writes its last, the mask. */
const wxOperandAt = (at: number, takes: Record<string, number> = {}) =>
  (args: string[]) => wxTargets([wxScan(args, takes).operands[at]]);

/** An in-place editor: every operand file is rewritten where it sits. */
const wxInPlace = (takes: Record<string, number> = {}) =>
  (args: string[]) => wxTargets(wxScan(args, takes).operands);

/**
 * A MET verification tool: its `-outdir` directory (or its working directory, MET's default) and any
 * `-log` file; the forecast, observation and config operands are only read.
 */
const metWrites = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const scan = wxScan(args, { outdir: 1, log: 1, v: 1, compress: 1, ugrid_config: 1, ...takes });
    const named = wxNamed(scan, "outdir", "log");
    return wxTargets(named.length ? named : ["."]);
  };

/** A HYSPLIT utility: its attached `-o` plot or table; `-i` names the dump it reads and `+g1` a graphics mode. */
const hysplitWrites = wxNamedOutput(
  { i: 1, o: 1, j: 1, k: 1, z: 1, x: 1, y: 1, m: 1, b: 1, c: 1, q: 1, u: 1, v: 1, g: 1, d: 1, r: 1, s: 1, t: 1, n: 1, p: 1, l: 1, f: 1, a: 1, e: 1, h: 1, w: 1 },
  ["o"]);

/** A LROSE/Radx tool: the `-outdir`/`-outpath` it names; without one its parameter file names the output, so nothing here. */
const radxWrites = wxNamedOutput(
  { params: 1, outdir: 1, outpath: 1, inpath: 1, in: 1, start: 1, end: 1, f: -1, file: -1, debug: 0, verbose: 0 },
  ["outdir", "outpath"]);

/** CESM/E3SM `create_newcase`: the `--case` directory it creates; `--compset`/`--res` name settings, never files. */
const createNewcaseWrites = wxNamedOutput(
  { case: 1, compset: 1, res: 1, machine: 1, compiler: 1, project: 1, "run-unsupported": 0, "output-root": 1, "case-name": 1 },
  ["case", "case-name"]);

/** A JEDI/IODA converter: its named output file; the observation input it reads is never the file it writes. */
const iodaWrites = wxNamedOutput(
  { i: 1, input: 1, o: 1, output: 1, "output-file": 1, c: 1, config: 1, "date": 1 },
  ["o", "output", "output-file"]);

/** The GFDL vortex tracker: its `out=` track file; `in=` names the forecast it reads. */
function gettrkWrites(args: string[]): string[] {
  const scan = wxScan(args, {});
  return wxTargets(wxKeyword(scan.operands, "out", "output", "trk", "atcf"));
}

/** A model run named by a steering/config operand that fills its working directory: `oceanS gen/roms.in`, `pschism gen/param.nml`. */
const wxConfigCwd = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    void wxScan(args, takes);
    return ["."];
  };

/**
 * The weather, climate, ocean and hydrology tools whose writes the guard counts, by name: WRF/WPS and
 * other atmosphere models, Earth-system and regional-climate models, data assimilation and JEDI,
 * MET verification, air-quality and dispersion models, ocean/wave/coastal models, and hydrology,
 * groundwater and water-quality models. A model executable fills its working directory, a named
 * output option is the file it writes, a last operand is the file it writes once it names an input,
 * and a viewer, print-only dump or script shell writes nothing here — what a project, config or
 * script names is the project's. The table is null-prototype and read with `Object.hasOwn`, so
 * `constructor` and `toString` are no tool.
 */
const WX_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // WRF, WPS and WRF-Hydro: namelist-driven executables that fill their run directory
  wrf: WX_CWD, real: WX_CWD, ideal: WX_CWD, ndown: WX_CWD, tc: WX_CWD,
  geogrid: WX_CWD, ungrib: WX_CWD, metgrid: WX_CWD, avg_tsfc: WX_CWD, calc_ecmwf_p: WX_CWD,
  da_wrfvar: WX_CWD, da_update_bc: WX_CWD, obsproc: WX_CWD, wrf_hydro: WX_CWD, noahmp: WX_CWD,
  unipost: WX_CWD, arwpost: WX_CWD, p_interp: WX_CWD, rip4: WX_CWD, read_wrf_nc: WX_SILENT,
  // Other atmosphere and Earth-system models
  fv3: WX_CWD, ufs_model: WX_CWD, chgres_cube: WX_CWD, global_cycle: WX_CWD, enkf: WX_CWD,
  gsi: WX_CWD, nceppost: WX_CWD, orog: WX_CWD, sfc_climo_gen: WX_CWD, atmosphere_model: WX_CWD,
  init_atmosphere_model: WX_CWD, mpas_atmosphere: WX_CWD, icon: WX_CWD, iconremap: WX_CWD,
  cosmo: WX_CWD, cclm: WX_CWD, aladin: WX_CWD, arome: WX_CWD, harmonie: WX_CWD, hirlam: WX_CWD,
  gemdm: WX_CWD, mm5: WX_CWD, rams: wxConfigCwd(), olam: WX_CWD, nmmb: WX_CWD, nems: WX_CWD,
  regcm: WX_CWD, regcmmpi: WX_CWD, terrain: WX_CWD, icbc: WX_CWD, sst: WX_CWD, mksurfdata: WX_CWD,
  remo: WX_CWD, rca: WX_CWD, hirham: WX_CWD, precis: WX_CWD, create_newcase: createNewcaseWrites,
  jules: WX_CWD, surfex: WX_CWD, crocus: WX_CWD, snowmodel: WX_CWD, fsm2: WX_CWD, lis: WX_CWD,
  ldt: WX_CWD, vic: wxConfigCwd({ g: 1, global: 1 }), vic_image: wxConfigCwd({ g: 1, global: 1 }),
  // Data assimilation, JEDI and observation converters
  fv3jedi_var: wxConfigCwd(), mpasjedi_var: wxConfigCwd(), ufsjedi_var: wxConfigCwd(),
  fv3jedi_hofx: wxConfigCwd(), mpasjedi_hofx: wxConfigCwd(), jedi_var: wxConfigCwd(),
  obs2ioda: iodaWrites, ioda_convert: iodaWrites, "gdas_obs": iodaWrites,
  gettrk: gettrkWrites, vortex_reloc: WX_CWD, reloc: WX_CWD, prepbufr: WX_CWD, prepobs: WX_CWD,
  // MET verification: -outdir or the working directory, plus any -log
  grid_stat: metWrites(), point_stat: metWrites(), ensemble_stat: metWrites(), mode: metWrites(),
  tc_stat: metWrites(), tc_pairs: metWrites(), tc_diag: metWrites(), tc_rmw: metWrites(),
  series_analysis: metWrites(), wavelet_stat: metWrites(), stat_analysis: metWrites({ out: 1 }),
  mtd: metWrites(), grid_diag: metWrites(), ensemble_diag: metWrites(),
  gen_vx_mask: wxLastOperand({ config: 1, log: 1, v: 1 }), pb2nc: wxLastOperand({ config: 1, log: 1, v: 1 }),
  ascii2nc: wxLastOperand({ config: 1, log: 1, v: 1 }), madis2nc: wxLastOperand({ config: 1, log: 1, v: 1 }),
  modis_regrid: wxLastOperand({ config: 1, log: 1, v: 1 }), plot_data_plane: wxLastOperand({ config: 1, log: 1, v: 1 }),
  plot_point_obs: wxLastOperand({ config: 1, log: 1, v: 1 }),
  regrid_data_plane: wxLastOperand({ config: 1, log: 1, v: 1 }), shift_data_plane: wxLastOperand({ config: 1, log: 1, v: 1 }), pair_stat: WX_SILENT,
  // Air quality, emissions and dispersion
  cctm: WX_CWD, mcip: WX_CWD, jproc: WX_CWD, bcon: WX_CWD, bldoverlay: WX_CWD,
  camx: WX_CWD, chimere: WX_CWD, gcclassic: WX_CWD, hemco_standalone: wxConfigCwd(),
  anthro_emis: WX_CWD, epa_anthro_emis: WX_CWD, fire_emis: WX_CWD, mozbc: WX_CWD,
  smkinven: WX_CWD, spcmat: WX_CWD, grdmat: WX_CWD, temporal: WX_CWD, laypoint: WX_CWD,
  smkmerge: WX_CWD, movesmrg: WX_CWD, smkreport: WX_CWD, m3stat: WX_CWD, m3diff: WX_CWD,
  m3xtract: WX_CWD, m3merge: WX_CWD, m3mask: WX_CWD, m3combo: WX_CWD, m3fake: WX_CWD,
  aermod: WX_CWD, aermet: WX_CWD, aermap: WX_CWD, calpuff: WX_CWD, calmet: WX_CWD,
  blp: WX_CWD, bpip: WX_CWD, aerplot: WX_CWD, screen3: WX_SILENT,
  hycs_std: WX_CWD, hyts_std: WX_CWD, flexpart: wxConfigCwd(), flexwrf: wxConfigCwd(),
  ash3d: wxConfigCwd(), fall3d: wxConfigCwd(), tephra2: WX_LAST,
  concplot: hysplitWrites, gridplot: hysplitWrites, parxplot: hysplitWrites, trajplot: hysplitWrites,
  poleplot: hysplitWrites, c2array: hysplitWrites, splitsvg: hysplitWrites, matrix: hysplitWrites,
  conprob: hysplitWrites, statmain: hysplitWrites, c2datem: hysplitWrites, dat2cntl: hysplitWrites,
  // Ocean, wave and coastal models
  nemo: WX_CWD, opa: WX_CWD, roms: wxConfigCwd(), oceans: wxConfigCwd(), oceang: wxConfigCwd(),
  oceanm: wxConfigCwd(), mom6: WX_CWD, mitgcm: WX_CWD, mitgcmuv: WX_CWD, fvcom: wxConfigCwd(), croco: WX_CWD,
  schism: wxConfigCwd(), pschism: wxConfigCwd(), adcirc: WX_CWD, padcirc: WX_CWD, adcprep: WX_CWD,
  swan: wxConfigCwd(), swanrun: wxConfigCwd(), swash: wxConfigCwd(), funwave: wxConfigCwd(),
  ww3_shel: WX_CWD, ww3_grid: WX_CWD, ww3_strt: WX_CWD, ww3_prep: WX_CWD, ww3_bound: WX_CWD,
  ww3_ounf: WX_CWD, ww3_ounp: WX_CWD, ww3_trck: WX_CWD, ww3_grib: WX_CWD,
  delft3d: wxConfigCwd(), d_hydro: wxConfigCwd(), telemac2d: wxConfigCwd(), telemac3d: wxConfigCwd(),
  artemis: wxConfigCwd(), tomawac: wxConfigCwd(), sisyphe: wxConfigCwd(), gaia: wxConfigCwd(),
  xbeach: wxConfigCwd(), gotm: wxConfigCwd(), glm: wxConfigCwd(), tuflow: wxConfigCwd(),
  lisflood: wxConfigCwd(), "lisflood-fp": wxConfigCwd(), stwave: WX_CWD, refdif: WX_CWD,
  sbeach: WX_CWD, genews: WX_CWD, cms_wave: WX_CWD, cms_flow: WX_CWD,
  // Hydrology, groundwater and water quality
  swmm5: wxOperandsFrom(1), runswmm: wxOperandsFrom(1), runepanet: wxOperandsFrom(1),
  epanet: wxOperandsFrom(1), swat: WX_CWD, swatplus: WX_CWD, mizuroute: wxConfigCwd(),
  wflow: wxConfigCwd(), hymod: wxConfigCwd(), topmodel: wxConfigCwd(), gr4j: wxConfigCwd(),
  mf6: (args: string[]) => (args.some((word) => /^(?:-v|--version)$/.test(word)) ? [] : ["."]), mf2005: wxBeside(".lst"), mf2000: wxBeside(".lst"), mt3d: wxBeside(".out"),
  mt3dusgs: wxBeside(".out"), seawat: wxBeside(".out"), modpath: wxBeside(".mpend"),
  zonebudget: wxBeside(".zbout"), pflotran: wxConfigCwd({ pflotranin: 1 }),
  hydrogeosphere: wxConfigCwd(), grok: wxConfigCwd(), tough2: wxConfigCwd(),
  wasp: wxConfigCwd(), qual2k: wxConfigCwd(), efdc: wxConfigCwd(), hec_ras: wxConfigCwd(),
  hec_hms: wxConfigCwd(), ras: wxConfigCwd(),
  // Radar (LROSE/Radx): named output directory only, else the parameter file names it
  radxconvert: radxWrites, radx2grid: radxWrites, radxdiff: radxWrites, radx2netcdf: radxWrites,
  titan: radxWrites, radxprint: WX_SILENT, rview: WX_SILENT, hawkeye: WX_SILENT,
  // Viewers, print-only dumps, workflow and script shells that write nothing here
  ncl: WX_SILENT, grads: WX_SILENT, opengrads: WX_SILENT, ferret: WX_SILENT, panoply: WX_SILENT,
  idv: WX_SILENT, mcv: WX_SILENT, ncview: WX_SILENT, xconv: WX_SILENT, metview: WX_SILENT,
  cylc: WX_SILENT, rose: WX_SILENT, ecflow_client: WX_SILENT, autosubmit: WX_SILENT,
  rocotorun: WX_SILENT, metplus: WX_SILENT, parflow: WX_SILENT, feflow: WX_SILENT,
  gms: WX_SILENT, riverware: WX_SILENT, sobek: WX_SILENT,
});

/**
 * The file a weather, climate, ocean or hydrology tool writes in one segment, if it is one: a dry
 * run, help and version write nothing, a delegating runner's own log or error file counts, and a
 * build suffix (`wrf.exe`, `telemac2d.py`, `fv3jedi_var.x`) is the tool itself.
 */
function wxWrites(words: string[]): string[] {
  const { words: command, extra } = wxCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return wxTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (wxAsking(args) || wxDry(args)) return wxTargets(extra);
  const tool = Object.hasOwn(WX_TOOLS, verb) ? WX_TOOLS[verb] : undefined;
  return wxTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a weather, climate, ocean or hydrology tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...wxWrites(words)]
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
