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

/** One CAD, mesh or 3D-printing tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface CadScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a CAD, mesh or 3D-printing tool's arguments past its settings' values, so
 * `openscad -o gen/part.stl gen/part.scad`, `prusa-slicer --export-gcode -o gen/part.gcode gen/part.stl` and
 * `meshlabserver -i gen/part.obj -o gen/part.ply` write only what they name: `--output=gen/part.gcode`,
 * `--output gen/part.gcode`, `-ogen/part.gcode` and a single-dash long option (`gmsh
 * -format stl gen/part.geo -2`) all name the same setting, an option that takes several values takes them all (a count
 * of -1 takes every word up to the next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the tool's: openscad's `-O` only defines a
 * setting where its `-o` names the model it exports, and blender's `-F` names a format
 * where its `-o` names the render path. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting.
 */
function cadScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): CadScan {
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
 * the tool itself: `conda run -n cad meshio convert gen/part.msh gen/part.vtk`,
 * `python3 meshio.py convert gen/part.msh gen/part.vtk`, `xvfb-run -a -e gen/xvfb.err openscad -o gen/part.stl gen/part.scad`
 * (whose own `-e` error file is a write too) and `timeout 3600 prusa-slicer --export-gcode gen/part.stl`.
 * A package script (`pnpm run slice`) is not a CAD, mesh or 3D-printing tool.
 */
function cadCommand(words: string[]): { words: string[]; extra: string[] } {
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
const cadNamed = ({ options }: CadScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a CAD, mesh or 3D-printing tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function cadLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const cadTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(cadLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function cadSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const cadAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help|--version|-version)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const cadDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/part.geo` is `gen/part`, and a name with no extension is itself. */
const cadStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool that writes beside its input under the input's stem: `tetgen gen/part.poly` writes `gen/part.1.node` and its siblings. */
const cadBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = cadScan(args).operands[0];
    return input === undefined ? [] : cadTargets(extensions.map((ext) => cadStem(input) + ext));
  };


/** A CAD viewer, GUI, print-only dump or script shell: what a project or script names is the project's, so nothing here. */
const CAD_SILENT = () => [] as string[];

/** The values of a tool's named output options: `openscad -o gen/part.stl gen/part.scad` writes `gen/part.stl`, and the script is only read. */
const cadNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => cadTargets(cadNamed(cadScan(args, takes), ...names));

/** A converter whose last operand is the file it writes and whose earlier operands it reads: `meshio convert gen/part.msh gen/part.vtk`. */
const cadLastOperand = (takes: Record<string, number> = {}, least = 2) =>
  (args: string[]) => {
    const { operands } = cadScan(args, takes);
    return operands.length >= least ? cadTargets([operands.at(-1)]) : [];
  };

/** A tool that rewrites each operand in place: `meshio compress gen/part.vtu` rewrites the mesh it names. */
const cadInPlace = (takes: Record<string, number> = {}) =>
  (args: string[]) => cadTargets(cadScan(args, takes).operands);

/**
 * OpenSCAD opens its GUI on a bare script; only `-o` exports, and it may be given several times
 * for several exports. Its `-O` only defines an export setting and `--export-format` only names
 * a format, and `-o null`/`-o -` evaluates without writing a file.
 */
function openscadWrites(args: string[]): string[] {
  const scan = cadScan(args, {
    o: 1, O: 1, D: 1, p: 1, P: 1, "export-format": 1, camera: 1, imgsize: 1, projection: 1,
    colorscheme: 1, "csglimit": 1, q: 0, quiet: 0, "hardwarnings": 0, "check-parameters": 0,
  });
  return cadTargets(cadNamed(scan, "o").filter((value) => value !== "null"));
}

/**
 * The Slic3r family (PrusaSlicer, SuperSlicer, Slic3r) opens its GUI on a bare model; an export
 * action (`--export-gcode`/`-g`, `--export-stl`, `--export-obj`, `--export-amf`, `--export-3mf`)
 * slices or converts to its `--output`/`-o` file, or to a file based on the input's name beside
 * it. `--load` only reads a profile, `--info` only prints, and `--save` writes the configuration
 * file it names.
 */
function slic3rWrites(args: string[]): string[] {
  const scan = cadScan(args, {
    o: 1, output: 1, load: 1, datadir: 1, save: 1, "layer-height": 1, "fill-density": 1,
    "fill-pattern": 1, center: 1, rotate: 1, scale: 1, cut: 1, "gcode-flavor": 1,
    "export-gcode": 0, gcode: 0, g: 0, "export-stl": 0, "export-obj": 0, "export-amf": 0,
    "export-3mf": 0, info: 0, "merge": 0, "dont-arrange": 0,
  });
  const saved = cadNamed(scan, "save");
  const action = ["export-gcode", "gcode", "g", "export-stl", "export-obj", "export-amf", "export-3mf"]
    .find((name) => scan.flags.has(name));
  if (action === undefined) return cadTargets(saved);
  const named = cadNamed(scan, "o", "output");
  if (named.length) return cadTargets([...named, ...saved]);
  const input = scan.operands.find((word) => /\.(?:stl|obj|3mf|amf|step|stp|ply)$/i.test(word));
  if (input === undefined) return cadTargets(saved);
  const ext = action === "export-stl" ? ".stl" : action === "export-obj" ? ".obj"
    : action === "export-amf" ? ".amf" : action === "export-3mf" ? ".3mf" : ".gcode";
  return cadTargets([cadStem(input) + ext, ...saved]);
}

/**
 * OrcaSlicer and Bambu Studio open their GUI on a bare model; `--slice <plate>` slices headless
 * to `plate_1.gcode` in `--outputdir` (or where it runs), and the exports name their files
 * there too: `--export-3mf` (default `output.3mf`), `--export-stl`, `--export-stls` (a
 * directory) and `--export-settings` (default `output.json`). `--load-settings` and
 * `--load-filaments` only read profiles, and `--info` only prints.
 */
function orcaWrites(args: string[]): string[] {
  const scan = cadScan(args, {
    slice: 1, outputdir: 1, "export-3mf": 1, "export-stl": 1, "export-stls": 1,
    "export-settings": 1, "load-settings": 1, "load-filaments": 1, datadir: 1, arrange: 1,
    orient: 1, repetitions: 1, "layer-height": 1, info: 0, "min-save": 0, "export-statistics": 0,
  }, new Set(["export-3mf", "export-stl", "export-settings"]));
  const dir = cadNamed(scan, "outputdir").at(-1);
  const place = (name: string) => dir === undefined || name.startsWith("/") || name.startsWith(`${dir}/`)
    ? name : `${dir}/${name}`;
  const targets: string[] = [];
  if (scan.options.has("slice")) targets.push(place("plate_1.gcode"));
  for (const [name, fallback] of [["export-3mf", "output.3mf"], ["export-stl", "output.stl"],
    ["export-settings", "output.json"]] as const) {
    for (const value of cadNamed(scan, name)) targets.push(place(value === "" ? fallback : value));
  }
  for (const value of cadNamed(scan, "export-stls")) targets.push(place(value));
  return cadTargets(targets);
}

/**
 * CuraEngine slices only under its `slice` subcommand, to its `-o` G-code file; `-l` loads the
 * model and `-j`/`-s` only read settings, and with no `-o` the G-code goes to stdout.
 * `connect` and `help` write nothing here.
 */
function curaEngineWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  if (sub !== "slice") return [];
  const scan = cadScan(rest, { o: 1, l: 1, j: 1, s: 1, e: 1, v: 0, p: 0, g: 0, next: 0 });
  return cadTargets(cadNamed(scan, "o"));
}

/**
 * Gmsh opens its GUI on a bare geometry; a dimension switch (`-0`/`-1`/`-2`/`-3`) meshes and
 * exits, writing its `-o` file or a mesh named for the input beside it (the `-format` setting
 * changes the suffix, and is a format, never a file).
 */
function gmshWrites(args: string[]): string[] {
  const scan = cadScan(args, {
    o: 1, format: 1, algo: 1, clscale: 1, tol: 1, nt: 1, v: 1, bin: 0, optimize: 0,
    "optimize-netgen": 0, "save-all": 0,
  });
  const named = cadNamed(scan, "o");
  if (named.length) return cadTargets(named);
  if (!args.some((word) => /^-[0-3]$/.test(word))) return [];
  const input = scan.operands.find((word) => !word.startsWith("-"));
  if (input === undefined) return [];
  const format = cadNamed(scan, "format").at(-1);
  return cadTargets([`${cadStem(input)}.${format === undefined || format === "auto" ? "msh" : format}`]);
}

/**
 * TetGen tetrahedralizes its operand and writes the mesh beside it under the input's stem
 * (`gen/part.poly` gives `gen/part.1.node`, `.1.ele` and `.1.face`, plus `.1.edge` under `-p`);
 * the `-N`/`-E`/`-F` switches suppress their files, and `-h` only prints.
 */
function tetgenWrites(args: string[]): string[] {
  const switches = args.filter((word) => /^-[a-zA-Z]/.test(word)).join("");
  if (switches.includes("h")) return [];
  const extensions = [
    ...(switches.includes("N") ? [] : [".1.node"]),
    ...(switches.includes("E") ? [] : [".1.ele"]),
    ...(switches.includes("F") ? [] : [".1.face"]),
    ...(!switches.includes("F") && /[pe]/.test(switches) ? [".1.edge"] : []),
  ];
  return cadBeside(...extensions)(args);
}

/** Triangle triangulates its `.poly` operand beside it (`gen/part.poly` gives `gen/part.1.node`, `.1.ele` and `.1.poly`). */
const triangleWrites = cadBeside(".1.node", ".1.ele", ".1.poly");

/**
 * MeshLab's batch server reads its `-i` meshes, `-s` script and `-p` project, and writes each
 * `-o` mesh, its `-w` output project and its `-d` filter dump; a `-l` before any `-o` is the
 * log file it writes, where a `-l` after an `-o` only names a layer.
 */
function meshlabServerWrites(args: string[]): string[] {
  const targets: string[] = [];
  let seenOutput = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (/^-om(?:=|$)/.test(word)) continue;
    const match = /^-([iodwlsmp])(.*)$/.exec(word);
    if (!match) continue;
    const [, letter, attached] = match as unknown as [string, string, string];
    const value = attached.replace(/^=/, "") || args[++at] || "";
    if (letter === "o") { seenOutput = true; targets.push(value); }
    else if (letter === "d" || letter === "w") targets.push(value);
    else if (letter === "l" && !seenOutput) targets.push(value);
  }
  return cadTargets(targets);
}

/**
 * ADMesh only checks and repairs in memory on a bare STL operand; it writes only where a
 * `--write-…=` option (or `-b`/`-a`) names the file, and `--merge=` names a mesh it reads.
 */
const admeshWrites = cadNamedOut({
  "write-binary-stl": 1, "write-ascii-stl": 1, "write-vrml": 1, "write-off": 1, "write-dxf": 1,
  b: 1, a: 1, merge: 1, tolerance: 1, iterations: 1, "no-check": 0, exact: 0, nearby: 0,
  "fill-holes": 0, "normal-directions": 0, "normal-values": 0, "remove-unconnected": 0,
}, "write-binary-stl", "write-ascii-stl", "write-vrml", "write-off", "write-dxf", "b", "a");

/**
 * Assimp prints under `info`, `listext`, `listexport`, `knowext` and `exportinfo`; only
 * `export`, `dump` and `extract` write, to the operand after the model they read.
 */
function assimpWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  if (!/^(?:export|dump|extract)$/.test(sub)) return [];
  return cadLastOperand({ c: 1, f: 1, t: 1 })(rest);
}

/**
 * meshio converts between mesh formats under `convert` (its `-o` names the output *format*,
 * never the file, which is the last operand), rewrites its operand in place under `compress`,
 * `decompress`, `binary` and `ascii`, and only prints under `info`.
 */
function meshioWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  if (/^(?:convert|c)$/.test(sub)) {
    return cadLastOperand({ i: 1, o: 1, "input-format": 1, "output-format": 1, ascii: 0 })(rest);
  }
  if (/^(?:compress|decompress|binary|ascii)$/.test(sub)) return cadInPlace()(rest);
  return [];
}

/**
 * Blender opens its GUI on a bare `.blend` and a `-P` script is the project's; it renders only
 * in background mode (`-b`) under `-a`/`--render-anim` or `-f`/`--render-frame`, to its
 * `-o`/`--render-output` path (the frame suffix is added, so the path as given is counted, and
 * a leading `//` is relative to the `.blend` file). `-F` only names the format.
 */
function blenderWrites(args: string[]): string[] {
  const scan = cadScan(args, {
    o: 1, "render-output": 1, F: 1, "render-format": 1, f: 1, "render-frame": 1, S: 1, scene: 1,
    P: 1, python: 1, "python-expr": 1, x: 1, "use-extension": 1, s: 1, "frame-start": 1,
    e: 1, "frame-end": 1, j: 1, "frame-jump": 1, E: 1, engine: 1, t: 1, threads: 1,
    b: 0, background: 0, a: 0, "render-anim": 0, y: 0, "enable-autoexec": 0,
  });
  const background = scan.flags.has("b") || scan.flags.has("background");
  const rendering = scan.flags.has("a") || scan.flags.has("render-anim")
    || scan.options.has("f") || scan.options.has("render-frame");
  if (!background || !rendering) return [];
  const blend = scan.operands.find((word) => /\.blend$/i.test(word));
  const blendDir = blend === undefined || !blend.includes("/") ? "" : blend.slice(0, blend.lastIndexOf("/") + 1);
  return cadTargets(cadNamed(scan, "o", "render-output")
    .map((value) => value.startsWith("//") ? blendDir + value.slice(2) : value));
}

/**
 * POV-Ray renders its `+I` scene (or `.pov` operand) to its `+O` image; with no `+O` the image
 * is named for the scene in the working directory (`+FN` PNG by default, `+FJ` JPEG, `+FT`
 * TGA). Its options are spelled with `+`/`-` and no space, and `-H` only prints help.
 */
function povrayWrites(args: string[]): string[] {
  if (args.some((word) => /^[+-]H$/i.test(word))) return [];
  let output: string | undefined, input: string | undefined, format = "png";
  for (const word of args) {
    const named = /^[+-]([IOF])(.*)$/i.exec(word);
    if (named) {
      const [, letter, value] = named as unknown as [string, string, string];
      if (letter.toUpperCase() === "O" && value) output = value;
      else if (letter.toUpperCase() === "I" && value) input = value;
      else if (letter.toUpperCase() === "F") {
        format = /^J/i.test(value) ? "jpg" : /^T/i.test(value) ? "tga" : /^P/i.test(value) ? "ppm" : "png";
      }
      continue;
    }
    const setting = /^(Output|Input)_File_Name=(.+)$/i.exec(word);
    if (setting) { if (/^output/i.test(setting[1]!)) output = setting[2]; else input = setting[2]; continue; }
    if (/\.pov$/i.test(word)) input = word;
  }
  if (output !== undefined) return cadTargets([output]);
  if (input === undefined) return [];
  return cadTargets([`${cadStem(input.split("/").at(-1)!)}.${format}`]);
}

/**
 * glTF Transform prints under `inspect` and `validate`; its converting subcommands write the
 * last operand, reading the one before it.
 */
function gltfTransformWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  if (!/^(?:copy|optimize|draco|meshopt|quantize|resize|webp|avif|ktx|join|merge|flatten|dedup|prune|sparse|weld|simplify|instance|palette|metalrough|unlit|tangents|normals)$/.test(sub)) return [];
  const files = cadScan(rest).operands.filter((word) => /\.(?:glb|gltf)$/i.test(word));
  return files.length >= 2 ? cadTargets([files.at(-1)]) : cadLastOperand()(rest);
}

/**
 * usdzip creates the `.usdz` package its first operand names from the files after it (a single
 * operand is only inspected); `-l`/`-d` instead list or dump that package, to the file they
 * name or to stdout.
 */
function usdzipWrites(args: string[]): string[] {
  const scan = cadScan(args, {
    a: 1, asset: 1, arkitAsset: 1, l: 1, list: 1, d: 1, dump: 1,
    r: 0, recurse: 0, c: 0, checkCompliance: 0, v: 0, verbose: 0,
  }, new Set(["l", "list", "d", "dump"]));
  const listed = cadNamed(scan, "l", "list", "d", "dump").filter((value) => value !== "");
  if (listed.length || scan.options.has("l") || scan.options.has("list")
    || scan.options.has("d") || scan.options.has("dump")) return cadTargets(listed);
  if (scan.operands.length >= 2 || (scan.operands.length === 1 && scan.options.has("a"))) {
    return cadTargets([scan.operands[0]]);
  }
  return [];
}

/**
 * The CAD, mesh and 3D-printing tools, in one table: each name's settings that take a value and
 * where its output goes, so a model, profile, script or scene a command reads is never mistaken
 * for the file it writes.
 */
const CAD_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // CAD export and meshing: a GUI or a check by default, a file only where told
  openscad: openscadWrites,
  gmsh: gmshWrites, tetgen: tetgenWrites, triangle: triangleWrites,
  meshlabserver: meshlabServerWrites, admesh: admeshWrites,
  // Slicers: slice or export only under their action, never on a bare model
  "prusa-slicer": slic3rWrites, prusaslicer: slic3rWrites, slic3r: slic3rWrites,
  superslicer: slic3rWrites, "super-slicer": slic3rWrites,
  "orca-slicer": orcaWrites, orcaslicer: orcaWrites,
  "bambu-studio": orcaWrites, bambustudio: orcaWrites,
  curaengine: curaEngineWrites,
  // Mesh and scene conversion: the last operand, a named output, or in place
  assimp: assimpWrites, meshio: meshioWrites,
  "meshio-convert": cadLastOperand({ i: 1, o: 1, "input-format": 1, "output-format": 1 }),
  "meshio-compress": cadInPlace(), "meshio-decompress": cadInPlace(),
  "meshio-binary": cadInPlace(), "meshio-ascii": cadInPlace(),
  draco_encoder: cadNamedOut({ i: 1, o: 1, qp: 1, cl: 1, point_cloud: 0 }, "o"),
  draco_decoder: cadNamedOut({ i: 1, o: 1 }, "o"),
  draco_transcoder: cadNamedOut({ i: 1, o: 1, qp: 1, cl: 1 }, "o"),
  gltfpack: cadNamedOut({ i: 1, o: 1, r: 1 }, "o", "r"),
  obj2gltf: cadNamedOut({ i: 1, input: 1, o: 1, output: 1, binary: 0, separate: 0 }, "o", "output"),
  "gltf-transform": gltfTransformWrites,
  usdcat: cadNamedOut({ o: 1, out: 1, usdFormat: 1, mask: 1, l: 0, loadOnly: 0, f: 0, flatten: 0 }, "o", "out"),
  usdzip: usdzipWrites,
  usdrecord: cadLastOperand({ imageWidth: 1, renderer: 1, camera: 1, frames: 1, complexity: 1 }),
  usdstitch: cadNamedOut({ out: 1 }, "out"),
  usdstitchclips: cadNamedOut({ out: 1, startTimeCode: 1, endTimeCode: 1, frameRate: 1, templateFile: 1 }, "out"),
  // Rendering: a GUI or a display by default, an image only where told
  blender: blenderWrites, povray: povrayWrites,
  mitsuba: cadNamedOut({ o: 1, p: 1, D: 1, r: 1, s: 1 }, "o"),
  // Viewers, GUIs, print-only dumps and script shells that write nothing here
  meshlab: CAD_SILENT, freecad: CAD_SILENT, freecadcmd: CAD_SILENT, librecad: CAD_SILENT,
  solvespace: CAD_SILENT, "prusa-gcodeviewer": CAD_SILENT, tetview: CAD_SILENT,
  usdview: CAD_SILENT, usdtree: CAD_SILENT, usdchecker: CAD_SILENT, usdresolve: CAD_SILENT,
  usddiff: CAD_SILENT, "meshio-info": CAD_SILENT,
});

/**
 * The file a CAD, mesh or 3D-printing tool writes in one segment, if it is one: a dry run, help
 * and version write nothing, a delegating runner's own log or error file counts, and a build or
 * version suffix (`openscad.exe`, `blender4`, `meshio.py`) is the tool itself.
 */
function cadWrites(words: string[]): string[] {
  const { words: command, extra } = cadCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return cadTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  const versioned = /^(blender|openscad|gmsh|prusa-slicer|orca-slicer)\d[\d._-]*$/.exec(verb);
  if (versioned) verb = versioned[1]!;
  if (cadAsking(args) || cadDry(args)) return cadTargets(extra);
  const tool = Object.hasOwn(CAD_TOOLS, verb) ? CAD_TOOLS[verb] : undefined;
  return cadTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a CAD, mesh or 3D-printing tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...cadWrites(words)]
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
