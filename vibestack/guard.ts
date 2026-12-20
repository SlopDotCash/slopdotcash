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

/** One font tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface FontScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a font tool's arguments past its settings' values, so
 * `ttx -o gen/App.ttx fonts/App.ttf`, `pyftsubset fonts/App.ttf --unicodes=U+0041` and
 * `fontmake -g src/App.glyphs -o variable` write only what they name: `--output-file=gen/App-subset.ttf`,
 * `--output-file gen/App-subset.ttf`, `-ogen/App.ttx` and a single-dash long option (`hb-subset
 * -output-file=gen/App-subset.ttf fonts/App.ttf A`) all name the same setting, an option that takes several values takes them all (a count
 * of -1 takes every word up to the next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the tool's: fontmake's `-o` names
 * output formats where ttx's `-o` names the file, and ttx's `-l` only lists tables where glyphhanger's
 * `--subset` names the font it subsets. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting.
 */
function fontScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): FontScan {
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
 * the tool itself: `uv run fontmake -g src/App.glyphs -o variable`,
 * `python3 -m fontTools.ttx -o gen/App.ttx fonts/App.ttf`, `xvfb-run -a -e gen/xvfb.err fontforge -c Generate`
 * (whose own `-e` error file is a write too) and `timeout 60 ttx -o gen/App.ttx fonts/App.ttf`.
 * A package script (`pnpm run fonts`) is not a font tool.
 */
function fontCommand(words: string[]): { words: string[]; extra: string[] } {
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
    const mod = rest[2].replace(/^fontTools\./, "");
    if (mod === "ttx") return { words: ["ttx", ...rest.slice(3)], extra };
    if (mod === "subset") return { words: ["pyftsubset", ...rest.slice(3)], extra };
    if (mod === "merge") return { words: ["pyftmerge", ...rest.slice(3)], extra };
    return { words: ["fonttools", mod, ...rest.slice(3)], extra };
  }
  if (/^(?:python[0-9.]*|perl|ruby|node)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const fontNamed = ({ options }: FontScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a font tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function fontLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const fontTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(fontLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function fontSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const fontAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help|--version|-version)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const fontDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/App.ttf` is `gen/App`, and a name with no extension is itself. */
const fontStem = (file: string) => file.replace(/\[[^\]]*\](?=\.[^/.]+$)/, "").replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");
/** A print-only font reader or inspector: what a pipeline names is the pipeline's, so nothing here. */
const FONT_SILENT = () => [] as string[];

/** The values of a tool's named output options: `ttx -o gen/App.ttx fonts/App.ttf` writes `gen/App.ttx`, and the font is only read. */
const fontNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => fontTargets(fontNamed(fontScan(args, takes), ...names));

/** Place `name` in `dir` unless it already carries a path there. */
const fontPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") || name.startsWith(`${dir}/`) ? name : `${dir.replace(/\/$/, "")}/${name}`;

/** A file's base name: `fonts/App.ttf` is `App.ttf`. */
const fontBase = (file: string) => file.split("/").at(-1) ?? file;

/**
 * ttx dumps a binary font to the `.ttx` beside it and compiles a `.ttx` back to a
 * binary beside it, unless `-o` names the file (`-o -` streams) or `-d` the
 * directory it lands in. `-l` only lists tables, `-t`/`-x` name tables, and a
 * `-m` merge font is only read.
 */
function ttxWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    o: 1, d: 1, m: 1, t: 1, x: 1, l: 0, s: 0, q: 0, f: 0, "recalc-timestamp": 0,
    "no-recalc-timestamp": 0, "flavor": 1, "unicodes": 1,
  });
  if (scan.flags.has("l")) return [];
  const named = fontNamed(scan, "o");
  if (named.length) return fontTargets(named);
  const dir = fontNamed(scan, "d").at(-1);
  return fontTargets(scan.operands.map((file) => {
    const out = /\.ttx$/i.test(file) ? `${fontStem(file)}.ttf` : `${fontStem(file)}.ttx`;
    return dir === undefined ? out : fontPlace(dir, fontBase(out));
  }));
}

/**
 * pyftsubset writes the `--output-file` it names, else the input's stem with
 * `.subset` before its extension (the `--flavor` extension when one is named):
 * a bare `pyftsubset fonts/App.ttf --unicodes=U+0041` still writes
 * `fonts/App.subset.ttf`. The unicodes, text and glyphs it keeps are not files.
 */
function pyftsubsetWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    "output-file": 1, flavor: 1, unicodes: 1, "unicodes-file": 1, text: 1, "text-file": 1,
    glyphs: 1, "glyph-names": 1, "layout-features": 1, "layout-scripts": 1, "name-IDs": 1,
    "name-languages": 1, "notdef-glyph": 0, "notdef-outline": 0, "recommended-glyphs": 0,
    "no-hinting": 0, hinting: 0, "desubroutinize": 0, "retain-gids": 0, "no-prune-unicode-ranges": 0,
    "prune-unicode-ranges": 0, "passthrough-tables": 0, "drop-tables": 1, "no-layout-closure": 0,
    "glyph-order": 1, "font-number": 1, "verbose": 0, "timing": 0,
  });
  const named = fontNamed(scan, "output-file");
  if (named.length) return fontTargets(named);
  const input = scan.operands[0];
  if (input === undefined) return [];
  const flavor = fontNamed(scan, "flavor").at(-1);
  const ext = flavor !== undefined && flavor !== "" ? flavor : (input.split(".").at(-1) ?? "ttf");
  return fontTargets([`${fontStem(input)}.subset.${ext}`]);
}

/** pyftmerge writes the `-o`/`--output-file` it names, else `merged.ttf` in the working directory. */
function pyftmergeWrites(args: string[]): string[] {
  const scan = fontScan(args, { o: 1, "output-file": 1, verbose: 0, timing: 0 });
  const named = fontNamed(scan, "o", "output-file");
  return fontTargets(named.length ? named : scan.operands.length ? ["merged.ttf"] : []);
}

/**
 * The `fonttools` dispatcher runs a fontTools module by name: `ttx`, `subset`
 * and `merge` are the tools above; `varLib.instancer` writes its `-o` file or
 * the `-instance` font beside its input; `varLib` writes its `-o` variable
 * font or the `-VF` font beside its designspace; `ttLib.woff2 compress` and
 * `decompress` write their second operand or the derived `.woff2`/`.ttf`;
 * `ttLib.scaleUpem` writes only its `-o`. Inspecting modules write nothing.
 */
function fonttoolsWrites(args: string[]): string[] {
  const [sub, rest] = fontSub(args);
  if (sub === "ttx") return ttxWrites(rest);
  if (sub === "subset") return pyftsubsetWrites(rest);
  if (sub === "merge") return pyftmergeWrites(rest);
  if (sub === "varLib.instancer") {
    const scan = fontScan(rest, {
      o: 1, output: 1, "update-name-table": 0, "no-recalc-timestamp": 0, "recalc-timestamp": 0,
      "downgrade-cff2": 0, static: 0, "no-static": 0, "remove-avar": 0, "keep-avar": 0,
    });
    const named = fontNamed(scan, "o", "output");
    if (named.length) return fontTargets(named);
    const input = scan.operands.find((word) => /\.(?:ttf|otf|woff2?)$/i.test(word));
    return input === undefined ? [] : fontTargets([`${fontStem(input)}-instance.${input.split(".").at(-1)}`]);
  }
  if (sub === "varLib") {
    const scan = fontScan(rest, { o: 1, output: 1, "exclude-variations": 1, "no-recalc-timestamp": 0 });
    const named = fontNamed(scan, "o", "output");
    if (named.length) return fontTargets(named);
    const input = scan.operands[0];
    return input === undefined ? [] : fontTargets([`${fontStem(input)}-VF.ttf`]);
  }
  if (sub === "ttLib.woff2") {
    const [mode, tail] = fontSub(rest);
    const scan = fontScan(tail, {});
    if (scan.operands.length >= 2) return fontTargets([scan.operands[1]]);
    const input = scan.operands[0];
    if (input === undefined) return [];
    return fontTargets([mode === "decompress" ? `${fontStem(input)}.ttf` : `${fontStem(input)}.woff2`]);
  }
  if (sub === "ttLib.scaleUpem") {
    return fontNamedOut({ o: 1, output: 1 }, "o", "output")(rest);
  }
  return [];
}

/**
 * fontmake compiles a Glyphs, UFO or designspace source: `--output-path` names
 * the single font, `--output-dir` the folder, and with neither the per-format
 * folders in the working directory (`otf/` and `ttf/` by default, the `-o`
 * formats naming them — `-o` here is formats, never a file). A `--master-dir`
 * or `--instance-dir` it names is written too.
 */
function fontmakeWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    g: 1, "glyphs-path": 1, u: -1, "ufo-paths": -1, m: 1, "mm-designspace": 1,
    o: -1, output: -1, "output-path": 1, "output-dir": 1, i: 0, interpolate: 0,
    "variable-fonts": 0, M: 0, "family-name": 1, "round-instances": 0,
    "designspace-path": 1, "master-dir": 1, "instance-dir": 1, "glyph-data": 1,
    "fea-include-dir": 1, "save-ufo-as-zip": 0, "ufo-structure": 1, "validate-ufo": 0,
    "check-compatibility": 0, "no-check-compatibility": 0, "expand-features-to-instances": 0,
    "no-generate-GDEF": 0, "production-names": 0, "keep-overlaps": 0, "overlaps-backend": 1,
    "keep-direction": 0, "ttf-curves": 1, "flatten-components": 0, f: 0, "autohint": 1,
    "use-production-names": 0, "no-write-skipexportglyphs": 0, "indent-json": 0,
  });
  const dirs = [...fontNamed(scan, "master-dir", "instance-dir")];
  const named = fontNamed(scan, "output-path");
  if (named.length) return fontTargets([...named, ...dirs]);
  const outDir = fontNamed(scan, "output-dir").at(-1);
  if (outDir !== undefined) return fontTargets([outDir, ...dirs]);
  const formats = fontNamed(scan, "o", "output");
  const folder = (format: string) => format === "variable" || format === "variable-cff2" ? "variable_ttf"
    : format === "ufo" ? "master_ufo" : format.replace(/-interpolatable$/, "").replace(/-cff2$/, "");
  const folders = (formats.length ? formats : ["otf", "ttf"]).map(folder);
  return fontTargets([...folders, ...dirs]);
}

/**
 * A HarfBuzz utility (`hb-subset`, `hb-view`, `hb-raster`, `hb-vector`,
 * `hb-shape`) streams to stdout by default and writes only the `-o` /
 * `--output-file` it names; the font, text and `--unicodes` it reads are not
 * files it writes, and `-O` names a format, never a file.
 */
const harfbuzzWrites = fontNamedOut({
  o: 1, "output-file": 1, O: 1, "output-format": 1, "font-file": 1, "font-index": 1,
  "font-funcs": 1, "font-ptem": 1, "font-ppem": 1, "font-size": 1, "font-variations": 1,
  text: 1, "text-file": 1, unicodes: 1, glyphs: 1, features: 1, "layout-features": 1,
  variations: 1, "instance-index": 1, "no-hinting": 0, "retain-gids": 0, "keep-everything": 0,
  "foreground": 1, background: 1, margin: 1, "line-space": 1, annotate: 0, n: 1, "num-iterations": 1,
}, "o", "output-file");

/**
 * A converter that writes its second operand and streams with one: `svg2ttf
 * icons/app.svg gen/app.ttf`, `t1disasm fonts/App.pfb gen/App.t1`. A named
 * `-o`/`--output` wins where the tool has one; the first operand is only read.
 */
const fontPairWrites = (takes: Record<string, number> = {}) => (args: string[]) => {
  const scan = fontScan(args, { o: 1, output: 1, ...takes });
  const named = fontNamed(scan, "o", "output");
  if (named.length) return fontTargets(named);
  return scan.operands.length >= 2 ? fontTargets([scan.operands[1]]) : [];
};

/**
 * A converter that derives its output beside each input: `woff2_compress
 * fonts/App.ttf` writes `fonts/App.woff2` with no output option at all, and
 * `tftopl fonts/cmr10.tfm` writes `fonts/cmr10.pl`. A second operand, where
 * the tool takes one, names the file instead.
 */
const fontDerivedWrites = (ext: string, takes: Record<string, number> = {}, pair = false) => (args: string[]) => {
  const scan = fontScan(args, { o: 1, output: 1, ...takes });
  const named = fontNamed(scan, "o", "output");
  if (named.length) return fontTargets(named);
  if (pair && scan.operands.length >= 2) return fontTargets([scan.operands[1]]);
  return fontTargets(scan.operands.map((file) => `${fontStem(file)}.${ext}`));
};

/**
 * A tool that rewrites its font operands in place unless `-o` or an output
 * directory names where the result goes: `otfautohint fonts/App.otf`,
 * `ufonormalizer src/App.ufo`. A `--check` run writes nothing.
 */
const fontInPlaceWrites = (takes: Record<string, number> = {}) => (args: string[]) => {
  const scan = fontScan(args, {
    o: 1, output: 1, "output-dir": 1, outdir: 1, outputdir: 1, out: 1, check: 0, "dry-run": 0, ...takes,
  });
  if (scan.flags.has("check") || scan.flags.has("dry-run")) return [];
  const named = fontNamed(scan, "o", "output", "output-dir", "outdir", "outputdir", "out");
  if (named.length) return fontTargets(named);
  return fontTargets(scan.operands);
};

/**
 * fc-cache only scans the directories it names: the cache it rebuilds lands in
 * Fontconfig's configured cache directory (a `<cachedir>` in its config, the
 * system or user cache by default), never in a scanned directory, and that
 * destination is not named on the command line. So its operands are read
 * inputs, like fc-list's, and no repository write is attributed to it.
 */
const fcCacheWrites = FONT_SILENT;

/**
 * fontforge writes what its `-c` code tells it to: a native or Python
 * `Generate("gen/App.ttf")` / `font.generate("gen/App.ttf")` (likewise
 * `Save`/`Export`) names the file, and `Generate($2)` names the second
 * argument after the code. A `-script` file's contents, a bare `Generate`
 * with no file, and opening a font in the GUI name no write here.
 */
function fontforgeWrites(args: string[]): string[] {
  const scan = fontScan(args, { c: 1, lang: 1, script: 1, "no-windows": 0, new: 0, recover: 0, quiet: 0 });
  const targets: (string | undefined)[] = [];
  for (const code of fontNamed(scan, "c")) {
    for (const call of code.matchAll(/\b(?:Generate|GenerateFamily|Save|Export|generate|save|export)\s*\(\s*(?:"([^"]+)"|'([^']+)'|\$(\d+))/g)) {
      targets.push(call[3] === undefined ? call[1] ?? call[2] : scan.operands[Number(call[3]) - 1]);
    }
  }
  return fontTargets(targets);
}

/** mkfontscale and mkfontdir write `fonts.scale` / `fonts.dir` in each directory they name (the working directory by default), or the `-o` file. */
const mkfontWrites = (name: string) => (args: string[]) => {
  const scan = fontScan(args, { o: 1, e: 1, encoding: 1, b: 0, l: 0, n: 0, p: 1, prefix: 1, a: 1 });
  const named = fontNamed(scan, "o");
  if (named.length) return fontTargets(named);
  const dirs = scan.operands.length ? scan.operands : ["."];
  return fontTargets(dirs.map((dir) => dir === "." ? name : `${dir.replace(/\/$/, "")}/${name}`));
};

/**
 * makeotf compiles the UFO its `-f` names to the `-o` font, else the `.otf`
 * of the same stem in the working directory; its feature and glyph-order
 * files are only read.
 */
function makeotfWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    f: 1, o: 1, ff: 1, gf: 1, mf: 1, "fontinfo": 1, r: 0, release: 0, "shw": 0,
    "licensetext": 1, "licensefile": 1, "omitMacNames": 0, "maxpOnly": 0, "osbOn": 0,
  });
  const named = fontNamed(scan, "o");
  if (named.length) return fontTargets(named);
  const input = fontNamed(scan, "f").at(-1) ?? scan.operands[0];
  return input === undefined ? [] : fontTargets([`${fontBase(fontStem(input))}.otf`]);
}

/**
 * glyphhanger subsets the font its `--subset` names to a `-subset` file per
 * `--formats` format beside it (or in `--output`), so `--subset=fonts/App.ttf
 * --formats=woff2,woff` writes both web fonts; without `--subset` it only
 * reports the glyphs a page uses.
 */
function glyphhangerWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    subset: 1, formats: 1, output: 1, css: 0, whitelist: 1, "family": 1, timeout: 1,
  });
  const subset = fontNamed(scan, "subset").at(-1);
  if (subset === undefined) return [];
  const formats = (fontNamed(scan, "formats").at(-1) ?? "woff2,woff,ttf").split(",").map((f) => f.trim()).filter(Boolean);
  const dir = fontNamed(scan, "output").at(-1);
  return fontTargets(formats.map((format) => {
    const name = `${fontStem(subset)}-subset.${format}`;
    return dir === undefined ? name : fontPlace(dir, fontBase(name));
  }));
}

/**
 * fontbakery checks fonts and writes only the report files it names
 * (`--html`, `--md`, `--json`, `-o` log); the fonts it checks are only read.
 */
function fontbakeryWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    o: 1, log: 1, html: 1, md: 1, markdown: 1, json: 1, ghmarkdown: 1, "badges": 1,
    c: 1, checkid: 1, l: 1, loglevel: 1, n: 0, "no-progress": 0, profile: 1, config: 1,
  });
  return fontTargets(fontNamed(scan, "o", "log", "html", "md", "markdown", "json", "ghmarkdown"));
}

/**
 * gftools builds, fixes and packs fonts: `builder` writes its `fonts/`
 * output (or the `--output-dir` it names), a `fix-*`/`gen-*` command rewrites
 * its font operands in place unless `-o`/`--outdir` names where they go, and
 * an inspecting subcommand writes nothing.
 */
function gftoolsWrites(args: string[]): string[] {
  const [sub, rest] = fontSub(args);
  const scan = fontScan(rest, {
    o: 1, output: 1, outdir: 1, "output-dir": 1, "output-file": 1, config: 1,
    "inplace": 0, "no-inplace": 0, verbose: 0,
  });
  const named = fontNamed(scan, "o", "output", "outdir", "output-dir", "output-file");
  if (sub === "builder") return fontTargets(named.length ? named : ["fonts"]);
  if (/^(?:fix-|gen-|packager|push|bump-fontversion|rename-font|update-version)/.test(sub)) {
    if (named.length) return fontTargets(named);
    return fontTargets(scan.operands.filter((word) => /\.(?:ttf|otf|woff2?|ufo|designspace)$/i.test(word)));
  }
  return fontTargets(named);
}

/** nanoemoji compiles a colour font from its config: the `--output_file` it names, else its build directory. */
function nanoemojiWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    output_file: 1, "output-file": 1, build_dir: 1, "build-dir": 1, config_file: 1,
    family: 1, color_format: 1, "color-format": 1, precision: 1, keep_glyph_names: 0,
  });
  const named = fontNamed(scan, "output_file", "output-file");
  if (named.length) return fontTargets(named);
  return fontTargets([fontNamed(scan, "build_dir", "build-dir").at(-1) ?? "build"]);
}

/** fontc compiles a Glyphs, UFO or designspace source into its `--output-dir` (`build/` by default) or `--output-file`. */
function fontcWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    "output-dir": 1, "output-file": 1, "emit-ir": 0, "emit-debug": 0, "timing": 0,
    "compile-features": 0, "no-compile-features": 0, "flatten-components": 0,
  });
  const named = fontNamed(scan, "output-file", "output-dir");
  return fontTargets(named.length ? named : scan.operands.length ? ["build"] : []);
}

/**
 * An icon-font generator (`fantasticon`, `svgtofont`, `webfont`) writes the
 * font and stylesheet bundle into the output directory it names, else its
 * default bundle directory; the SVG operands are only read.
 */
const iconFontWrites = (fallback: string) => (args: string[]) => {
  const scan = fontScan(args, {
    o: 1, output: 1, "output-dir": 1, dest: 1, d: 1, name: 1, "font-name": 1,
    sources: 1, src: 1, types: 1, formats: 1, template: 1, prefix: 1, tag: 1,
  });
  const named = fontNamed(scan, "o", "output", "output-dir", "dest", "d");
  return fontTargets(named.length ? named : [fallback]);
};

/**
 * Metafont writes the `.tfm` and `.log` of the font it runs (`mf cmr10`, or
 * the `input` name inside its TeX string), in its `-output-directory` or the
 * working directory; `-jobname` names them instead.
 */
function mfWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    "output-directory": 1, jobname: 1, interaction: 1, "progname": 1, fmt: 1, base: 1,
  });
  const job = fontNamed(scan, "jobname").at(-1);
  const operand = scan.operands[0] ?? "";
  const input = /input\s+([\w.-]+)/.exec(operand)?.[1] ?? operand.replace(/^\\/, "");
  const stem = job ?? (input === "" ? undefined : fontBase(fontStem(input)));
  if (stem === undefined || stem === "") return [];
  const dir = fontNamed(scan, "output-directory").at(-1);
  return fontTargets([fontPlace(dir, `${stem}.tfm`), fontPlace(dir, `${stem}.log`)]);
}

/**
 * afm2tfm writes the `.tfm` beside its AFM operand (plus the `-v` virtual
 * property list it names); otftotfm writes the `.tfm` of its font operand in
 * its `--tfm-directory` or beside it. Their encoding files are only read.
 */
function afm2tfmWrites(args: string[]): string[] {
  const scan = fontScan(args, { v: 1, e: 1, p: 1, u: 1, c: 1, s: 1, t: 1, T: 1, a: 0 });
  const input = scan.operands[0];
  const targets = [...fontNamed(scan, "v")];
  if (input !== undefined) targets.unshift(`${fontStem(input)}.tfm`);
  return fontTargets(targets);
}
function otftotfmWrites(args: string[]): string[] {
  const scan = fontScan(args, {
    a: 0, auto: 0, e: 1, encoding: 1, "tfm-directory": 1, "vf-directory": 1,
    "encoding-directory": 1, "map-file": 1, feature: 1, script: 1, language: 1,
  });
  const input = scan.operands.at(-1);
  if (input === undefined) return [];
  const dir = fontNamed(scan, "tfm-directory").at(-1);
  const name = `${fontBase(fontStem(input))}.tfm`;
  return fontTargets([dir === undefined ? `${fontStem(input)}.tfm` : fontPlace(dir, name)]);
}

/** vptovf writes both the `.vf` and the `.tfm` of its property-list operand, or the pair it names. */
function vptovfWrites(args: string[]): string[] {
  const scan = fontScan(args, {});
  if (scan.operands.length >= 3) return fontTargets([scan.operands[1], scan.operands[2]]);
  const input = scan.operands[0];
  return input === undefined ? [] : fontTargets([`${fontStem(input)}.vf`, `${fontStem(input)}.tfm`]);
}

/** bdf2psf writes its last operand; its `--fb`/`--equivalents` files are only read. */
function bdf2psfWrites(args: string[]): string[] {
  const scan = fontScan(args, { fb: 1, equivalents: 1, psf: 1 });
  const out = scan.operands.at(-1);
  return scan.operands.length >= 2 && out !== undefined ? fontTargets([out]) : [];
}

/** diffenator2 writes its report bundle into the `-o`/`--output` directory it names, else `diffenator/`. */
function diffenatorWrites(args: string[]): string[] {
  const scan = fontScan(args, { o: 1, output: 1, "output-dir": 1, "font-size": 1, "no-browser": 0 });
  const named = fontNamed(scan, "o", "output", "output-dir");
  return fontTargets(named.length ? named : ["diffenator"]);
}

/**
 * Every font creation, conversion, subsetting and inspection tool the guard
 * knows, by the name it runs as, and where its output goes. A name not here —
 * a package script, a prototype verb — is no font tool.
 */
const FONT_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  ttx: ttxWrites,
  pyftsubset: pyftsubsetWrites,
  pyftmerge: pyftmergeWrites,
  pyftinspect: FONT_SILENT,
  fonttools: fonttoolsWrites,
  fontmake: fontmakeWrites,
  fontc: fontcWrites,
  "hb-subset": harfbuzzWrites,
  "hb-view": harfbuzzWrites,
  "hb-raster": harfbuzzWrites,
  "hb-vector": harfbuzzWrites,
  "hb-shape": harfbuzzWrites,
  "hb-info": harfbuzzWrites,
  "fc-cache": fcCacheWrites,
  "fc-list": FONT_SILENT,
  "fc-match": FONT_SILENT,
  "fc-query": FONT_SILENT,
  "fc-scan": FONT_SILENT,
  "fc-validate": FONT_SILENT,
  "fc-cat": FONT_SILENT,
  mkfontscale: mkfontWrites("fonts.scale"),
  mkfontdir: mkfontWrites("fonts.dir"),
  bdftopcf: fontNamedOut({ o: 1, t: 0, p: 1, u: 1, l: 1, m: 1, L: 1, M: 1, S: 1, s: 1, f: 1, F: 1 }, "o"),
  pcftobdf: fontNamedOut({ o: 1 }, "o"),
  fonttosfnt: fontNamedOut({ o: 1, m: 1, v: 0, g: 1, c: 1 }, "o"),
  otfinfo: FONT_SILENT,
  ttfinfo: FONT_SILENT,
  printafm: FONT_SILENT,
  otf2otc: fontDerivedWrites("ttc"),
  otc2otf: fontDerivedWrites("otf"),
  tx: fontPairWrites({}),
  makeotf: makeotfWrites,
  checkoutlinesufo: fontInPlaceWrites({ "error-correction-mode": 1, "allow-curve-overlap": 0 }),
  autohint: fontInPlaceWrites({ "no-zones": 0, "no-stems": 0, "decimal": 0, q: 0 }),
  psautohint: fontInPlaceWrites({ "no-zones": 0, "no-stems": 0, decimal: 0, q: 0 }),
  otfautohint: fontInPlaceWrites({ "no-zones": 0, "no-stems": 0, decimal: 0, q: 0, "allow-changes": 0 }),
  ttfautohint: fontPairWrites({
    l: 1, "hinting-limit": 1, r: 1, "hinting-range-max": 1, G: 1, "increase-x-height": 1,
    x: 1, "x-height-snapping-exceptions": 1, D: 1, "default-script": 1, f: 1, "fallback-script": 1,
    "fallback-stem-width": 1, w: 1, "stem-width-mode": 1, a: 1, "control-file": 1,
    "reference": 1, "family-suffix": 1, "ttfa-info": 0, "no-info": 0, v: 0, verbose: 0,
  }),
  t1disasm: fontPairWrites({}),
  t1asm: fontPairWrites({ b: 0, binary: 0, a: 0, ascii: 0 }),
  t1binary: fontPairWrites({}),
  t1ascii: fontPairWrites({}),
  t1unmac: fontPairWrites({}),
  t1mac: fontPairWrites({}),
  fondu: fontDerivedWrites("ttf", { d: 0, l: 0, "show": 0 }),
  woff2_compress: fontDerivedWrites("woff2"),
  woff2_decompress: fontDerivedWrites("ttf"),
  woff2_info: FONT_SILENT,
  sfnt2woff: fontDerivedWrites("woff", { m: 1, metadata: 1, v: 1, major: 1, minor: 1 }),
  woff2sfnt: fontNamedOut({ o: 1 }, "o"),
  ttf2woff: fontPairWrites({}),
  ttf2eot: FONT_SILENT,
  eot2ttf: fontPairWrites({}),
  svg2ttf: fontPairWrites({}),
  ttf2svg: fontPairWrites({}),
  glyphhanger: glyphhangerWrites,
  subfont: fontInPlaceWrites({ "root": 1, "canonical-root": 1, "inline-css": 0, "no-recursive": 0, "formats": 1 }),
  fantasticon: iconFontWrites("icons-dist"),
  svgtofont: iconFontWrites("fonts"),
  webfont: iconFontWrites("fonts"),
  "font-patcher": fontInPlaceWrites({ out: 1, outputdir: 1, "complete": 0, "fontawesome": 0, "octicons": 0, "powerline": 0, "quiet": 0 }),
  nanoemoji: nanoemojiWrites,
  picosvg: fontPairWrites({}),
  "ots-sanitize": fontPairWrites({}),
  fontimage: fontNamedOut({
    o: 1, output: 1, "pixelsize": 1, "fontname": 1, "text": 1, "width": 1, "height": 1,
    "fgcolor": 1, "bgcolor": 1, "outlinewidth": 1,
  }, "o", "output"),
  fontlint: FONT_SILENT,
  sfddiff: FONT_SILENT,
  fontforge: fontforgeWrites,
  fontbakery: fontbakeryWrites,
  gftools: gftoolsWrites,
  ufonormalizer: fontInPlaceWrites({ "indent": 1, "write-mod-times": 0, "no-write-mod-times": 0 }),
  designspaceProblems: FONT_SILENT,
  diffenator2: diffenatorWrites,
  diffenator: diffenatorWrites,
  tftopl: fontDerivedWrites("pl", { verbose: 0 }, true),
  pltotf: fontDerivedWrites("tfm", { verbose: 0 }, true),
  vftovp: fontDerivedWrites("vpl", {}, true),
  vptovf: vptovfWrites,
  pktogf: fontDerivedWrites("gf", {}, true),
  gftopk: fontDerivedWrites("pk", {}, true),
  gftype: FONT_SILENT,
  mf: mfWrites,
  afm2tfm: afm2tfmWrites,
  otftotfm: otftotfmWrites,
  ttf2tfm: fontDerivedWrites("tfm", { e: 1, encoding: 1, s: 1, slant: 1, p: 1, u: 0, q: 0 }, true),
  ttf2pk: fontDerivedWrites("pk", { e: 1, encoding: 1, s: 1, slant: 1, p: 1, r: 1, dpi: 1 }, true),
  ttf2afm: fontNamedOut({ o: 1, e: 1, encoding: 1, u: 0 }, "o"),
  afm2pl: fontPairWrites({}),
  bdf2psf: bdf2psfWrites,
  psf2txt: fontPairWrites({}),
  txt2psf: fontPairWrites({}),
  showconsolefont: fontNamedOut({ O: 1, v: 0, verbose: 0 }, "O"),
  setfont: FONT_SILENT,
  hex2bdf: fontPairWrites({}),
  bdf2hex: fontPairWrites({}),
});

/**
 * The files a font tool in this segment writes: the tool's own output, plus a
 * delegating runner's own error or output file. Help, version and dry-run
 * write nothing; a package script is not a font tool.
 */
function fontWrites(words: string[]): string[] {
  const { words: command, extra } = fontCommand(words);
  const verb = command[0] ?? "";
  const tool = Object.hasOwn(FONT_TOOLS, verb) ? FONT_TOOLS[verb] : undefined;
  if (tool === undefined) return fontTargets(extra);
  const args = command.slice(1);
  if (fontAsking(args) || fontDry(args)) return fontTargets(extra);
  return fontTargets([...extra, ...tool(args)]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a font tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...fontWrites(words)]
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
