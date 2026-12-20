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

/** One music, MIDI or speech tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface MusScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a music, MIDI or speech tool's arguments past its settings' values, so
 * `lilypond -o gen/score gen/score.ly`, `timidity -Ow -o gen/song.wav gen/song.mid` and
 * `espeak-ng -w gen/voice.wav hello` write only what they name: `--output=gen/score`,
 * `--output gen/score`, `-ogen/score` and a single-dash long option (`sndfile-convert
 * -normalize gen/in.wav gen/out.flac`) all name the same setting, an option that takes several values takes them all (a count
 * of -1 takes every word up to the next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the tool's: abcm2ps's `-O` names
 * the score it writes where its `-o` is obsolete and ignored, and fluidsynth's `-o` only defines a
 * setting where its `-F` names the audio file it renders. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting.
 */
function musScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): MusScan {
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
 * the tool itself: `conda run -n music demucs -o gen/stems gen/song.mp3`,
 * `python3 musicxml2ly.py -o gen/score.ly gen/score.xml`, `xvfb-run -a -e gen/xvfb.err musescore -o gen/score.pdf gen/score.mscz`
 * (whose own `-e` error file is a write too) and `timeout 3600 whisper gen/talk.wav --output_dir gen/text`.
 * A package script (`pnpm run render`) is not a music, MIDI or speech tool.
 */
function musCommand(words: string[]): { words: string[]; extra: string[] } {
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
const musNamed = ({ options }: MusScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a music, MIDI or speech tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function musLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const musTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(musLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function musSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
 * Settings that take no value in any music, MIDI or speech tool's table, so a `--help` or
 * `--dry-run` after one is the tool's own flag: `demucs --mp3 --dry-run` is a dry run, where
 * `edge-tts --text --help --write-media gen/voice.mp3` only says the word and still writes.
 * A spelling that takes a value in any tool (or is in no table) is read as taking one, so an
 * ambiguous neighbour errs toward counting the write, never toward hiding it.
 */
const MUS_FLAG_ONLY = new Set([
  "P", "W", "X", "absolute", "aiff", "all-pages", "cuda", "debug", "di", "diarize", "displays", "double",
  "dump", "dump-hw-params", "dump-midi-out", "edit", "eps", "export-score-parts", "flac", "float", "float32",
  "force", "h", "heartbeat", "info", "int24", "interactive", "invert_spect", "json-input", "list-devices",
  "list-models", "list-pcms", "list-voices", "list_models", "markup", "midi", "mp3", "multiple-pitch-bends",
  "mwf", "no-midi-in", "no-shell", "no-sound", "no-version", "nocheck", "nonblock", "normalize", "nvi", "ocsv",
  "ojson", "olrc", "os", "osrt", "otxt", "output-csv", "output-json", "output-raw", "output-srt", "output-txt",
  "output-vtt", "output_raw", "ovtt", "owts", "pdf", "phonemes", "playback", "png", "probe", "ps", "record",
  "relative", "relocate", "save-midi", "save-model-outputs", "save-note-events", "scal", "score-media",
  "score-meta", "score-parts", "server", "show-edit", "silent", "single", "sonify-midi", "split-channels",
  "ssml", "stdout", "svg", "texinfo", "tr", "translate", "vec", "wav",
]);

/** Whether the word before `at` is a setting whose value the word at `at` is, so it is spoken text or a name, not a flag. */
function musValueAt(args: string[], at: number): boolean {
  const prev = args[at - 1];
  if (prev === undefined || !prev.startsWith("-") || prev === "-" || prev.includes("=")) return false;
  const name = prev.replace(/^-+/, "");
  if (prev.startsWith("--") || name.length > 1) return !MUS_FLAG_ONLY.has(name);
  return !MUS_FLAG_ONLY.has(name.at(-1)!);
}

/** Whether a command only asks for help or a version, or is a dry run, so it writes nothing: the flag itself, never a setting's value or an operand after `--`. */
function musSuppressed(args: string[], pattern: RegExp): boolean {
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { optionsEnded = true; continue; }
    if (!optionsEnded && pattern.test(word) && !musValueAt(args, at)) return true;
  }
  return false;
}

const musAsking = (args: string[]) => /^(?:help|version)$/.test(args[0] ?? "")
  || musSuppressed(args, /^(?:--help|-help|--version|-version)$/);

const musDry = (args: string[]) => musSuppressed(args, /^-{1,2}dry-run$/);

/** A file's stem: `gen/score.xml` is `gen/score`, and a name with no extension is itself. */
const musStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool that writes beside its input under the input's stem: `musicxml2ly gen/score.xml` writes `gen/score.ly`. */
const musBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = musScan(args).operands[0];
    return input === undefined ? [] : musTargets(extensions.map((ext) => musStem(input) + ext));
  };


/** A music viewer, player, print-only dump or script shell: what a project or script names is the project's, so nothing here. */
const MUS_SILENT = () => [] as string[];

/** The values of a tool's named output options: `lilypond -o gen/score gen/score.ly` writes `gen/score`, and the score is only read. */
const musNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => musTargets(musNamed(musScan(args, takes), ...names));

/** A converter whose last operand is the file it writes and whose earlier operands it reads: `midicsv gen/song.mid gen/song.csv`. */
const musLastOperand = (takes: Record<string, number> = {}, least = 2) =>
  (args: string[]) => {
    const { operands } = musScan(args, takes);
    return operands.length >= least ? musTargets([operands.at(-1)]) : [];
  };

/** A tool that rewrites each operand in place: `convert-ly -e gen/score.ly` rewrites the score it names. */
const musInPlace = (takes: Record<string, number> = {}) =>
  (args: string[]) => musTargets(musScan(args, takes).operands);

/**
 * LilyPond: `-o`/`--output` names the score it writes (the format's suffix is added, so the name
 * as given is counted), `--log-file` its log, and with no `-o` each `.ly` operand is typeset to
 * a PDF named for it in the working directory (`--png`/`--svg`/`--ps`/`-f` change the suffix).
 * The `-O` optimisation key and `-d` definitions are settings, not files.
 */
function lilypondWrites(args: string[]): string[] {
  const scan = musScan(args, {
    o: 1, output: 1, f: 1, format: 1, formats: 1, O: 1, pspdfopt: 1, d: 1, "define-default": 1,
    e: 1, evaluate: 1, i: 1, init: 1, I: 1, include: 1, j: 1, jobs: 1, "log-file": 1,
    pdf: 0, ps: 0, png: 0, svg: 0, eps: 0, midi: 0, relocate: 0,
  });
  const named = musNamed(scan, "o", "output");
  const log = musNamed(scan, "log-file");
  if (named.length) return musTargets([...named, ...log]);
  const formats = musNamed(scan, "f", "format", "formats").flatMap((value) => value.split(","));
  for (const flag of ["pdf", "ps", "png", "svg", "eps"]) if (scan.flags.has(flag)) formats.push(flag);
  const suffixes = formats.length ? formats : ["pdf"];
  const derived = scan.operands.filter((word) => word !== "-")
    .flatMap((input) => suffixes.map((format) => `${musStem(input.split("/").at(-1)!)}.${format}`));
  return musTargets([...derived, ...log]);
}

/** `convert-ly` prints the converted score; only `-e`/`--edit` rewrites its operand in place. */
function convertLyWrites(args: string[]): string[] {
  const takes = { from: 1, to: 1, e: 0, edit: 0, n: 0, "no-version": 0, s: 0, "show-edit": 0 };
  const scan = musScan(args, takes);
  return scan.flags.has("e") || scan.flags.has("edit") ? musTargets(scan.operands) : [];
}

/**
 * The LilyPond importers (`musicxml2ly`, `midi2ly`, `abc2ly`): `-o` names the `.ly` file, and
 * without it the input's name with its extension replaced by `.ly`, beside the input; `-o -`
 * prints and stays silent.
 */
function lyImportWrites(args: string[]): string[] {
  const scan = musScan(args, { o: 1, output: 1, m: 0, midi: 0, r: 0, relative: 0, a: 0, absolute: 0, l: 1, language: 1 });
  const named = musNamed(scan, "o", "output");
  if (named.length) return musTargets(named);
  const input = scan.operands.find((word) => word !== "-");
  return input === undefined ? [] : musTargets([`${musStem(input)}.ly`]);
}

/**
 * ABC notation: `abc2midi -o` names the MIDI file, and without it a `<stem><tune>.mid` per tune
 * lands in the working directory (`-c` only checks); `abcm2ps -O` names the score, `-O-` prints,
 * `-O=` derives it from the source name, and with no `-O` it is `Out.ps` in the working
 * directory. abcm2ps's `-o` is obsolete and ignored, and its `+O` reset takes no value.
 */
function abc2midiWrites(args: string[]): string[] {
  const scan = musScan(args, { o: 1, c: 0, v: 0, t: 0, n: 1, Q: 1, quiet: 0, silent: 0 });
  if (scan.flags.has("c")) return [];
  const named = musNamed(scan, "o");
  if (named.length) return musTargets(named);
  return scan.operands.length ? ["."] : [];
}

function abcm2psWrites(args: string[]): string[] {
  const scan = musScan(args.filter((word) => !/^\+[A-Za-z0-9]$/.test(word)), {
    O: 1, o: 0, E: 0, g: 0, v: 0, X: 0, z: 0, F: 1, s: 1, w: 1, j: 1, b: 1, d: 1, k: 1, m: 1, N: 1,
  });
  const named = musNamed(scan, "O");
  if (named.length) {
    return musTargets(named.map((value) => {
      if (value !== "=" && value !== "") return value;
      const input = scan.operands.find((word) => word !== "-");
      return input === undefined ? undefined : `${musStem(input)}.ps`;
    }));
  }
  if (!scan.operands.length) return [];
  return scan.flags.has("E") || scan.flags.has("g") || scan.flags.has("v") || scan.flags.has("X") ? ["."] : ["Out.ps"];
}

/**
 * MuseScore and Verovio render only where told: MuseScore's `-o`/`--export-to` switches it to
 * converter mode (without it the score opens in the GUI, `-j`'s job file and `-O`'s MIDI dump
 * write nothing here), and Verovio's `-o` names the SVG it writes.
 */
const musescoreWrites = musNamedOut({
  o: 1, "export-to": 1, j: 1, job: 1, M: 1, "midi-operations": 1, S: 1, style: 1, p: 1, plugin: 1,
  b: 1, bitrate: 1, r: 1, "image-resolution": 1, T: 1, "trim-image": 1, c: 1, "config-folder": 1,
  D: 1, "monitor-resolution": 1, x: 1, "gui-scaling": 1, a: 1, "use-audiodriver": 1, O: 0, "dump-midi-out": 0,
  P: 0, "export-score-parts": 0, f: 0, force: 0, "score-meta": 0, "score-parts": 0, "score-media": 0,
}, "o", "export-to");

const verovioWrites = musNamedOut({
  o: 1, outfile: 1, r: 1, resource: 1, t: 1, "input-from": 1, scale: 1, "page-height": 1,
  "page-width": 1, "header": 1, "footer": 1, "breaks": 1, "font": 1, "all-pages": 0, "page": 1,
}, "o", "outfile");

/**
 * TiMidity++ plays through the sound card by default: only a file output mode (`-Ow` wave, `-Or`
 * raw, `-Oa` AIFF, `-Ou` AU, `-Ov` Vorbis) writes, to its `-o` file or a derived name in the
 * working directory; an `-o` naming an audio file counts even with no mode spelled, and the
 * ALSA server form (`-iA`) writes nothing here.
 */
function timidityWrites(args: string[]): string[] {
  const scan = musScan(args, {
    o: 1, "output-file": 1, O: 1, "output-mode": 1, i: 1, interface: 1, c: 1, "config-file": 1,
    L: 1, "patch-path": 1, M: 1, "pcm-file": 1, m: 1, "decay-time": 1, s: 1, "sampling-freq": 1,
    A: 1, amplification: 1, D: 1, channel: 1, E: 1, "ext": 1, T: 1, adjust: 1, k: 1, "voice": 1,
    a: 0, F: 0, f: 0, q: 1, quiet: 1, t: 1, "output-charset": 1,
  });
  const named = musNamed(scan, "o", "output-file");
  const modes = musNamed(scan, "O", "output-mode");
  const fileMode = modes.some((mode) => /^[wrauv]/.test(mode));
  if (named.length && (fileMode || (!modes.length && named.some((value) => /\.(?:wav|mp3|ogg|flac|aiff?|au|raw)$/i.test(value))))) {
    return musTargets(named);
  }
  if (fileMode && scan.operands.length) return ["."];
  return [];
}

/**
 * FluidSynth plays in real time by default: `-F`/`--fast-render` names the audio file it renders
 * (its `-o` only defines a setting, though an `audio.file.name=` setting names that file, and
 * the `file` audio driver renders to `fluidsynth.wav` where it runs). SoundFonts and MIDI
 * operands are only read, and `-O`/`-T` name formats, not files.
 */
function fluidsynthWrites(args: string[]): string[] {
  const scan = musScan(args, {
    F: 1, "fast-render": 1, o: 1, a: 1, "audio-driver": 1, m: 1, "midi-driver": 1, r: 1,
    "sample-rate": 1, g: 1, gain: 1, c: 1, "audio-bufcount": 1, z: 1, "audio-bufsize": 1,
    K: 1, "midi-channels": 1, L: 1, "audio-channels": 1, f: 1, "load-config": 1, O: 1,
    "audio-file-format": 1, T: 1, "audio-file-type": 1, E: 1, "audio-file-endian": 1,
    R: 1, reverb: 1, C: 1, chorus: 1, G: 1, "audio-groups": 1, s: 0, server: 0, i: 0,
    "no-shell": 0, n: 0, "no-midi-in": 0, d: 0, dump: 0, q: 0, quiet: 0, v: 0, verbose: 0,
  });
  const named = musNamed(scan, "F", "fast-render");
  const setting = musNamed(scan, "o")
    .filter((value) => value.startsWith("audio.file.name=")).map((value) => value.slice("audio.file.name=".length));
  if (named.length || setting.length) return musTargets([...named, ...setting]);
  return musNamed(scan, "a", "audio-driver").includes("file") ? ["fluidsynth.wav"] : [];
}

/**
 * Csound renders to the sound card (`dac`) by default: `-o` names the audio file it writes and
 * `--logfile` its log; the score and orchestra operands are only read.
 */
function csoundWrites(args: string[]): string[] {
  const scan = musScan(args, {
    o: 1, output: 1, logfile: 1, L: 1, stdin: 1, M: 1, "midi-in": 1, Q: 1, "midi-out": 1,
    b: 1, "sample-buf": 1, B: 1, "io-buf": 1, r: 1, "sample-rate": 1, k: 1, "control-rate": 1,
    t: 1, tempo: 1, "opcode-lib": 1, env: 1, U: 1, utility: 1, W: 0, wav: 0, A: 0, aiff: 0,
    d: 0, displays: 0, g: 0, f: 0, float: 0, h: 0, heartbeat: 0, n: 0, "no-sound": 0,
  });
  const named = musNamed(scan, "o", "output")
    .filter((value) => !/^(?:dac|adc|null)$/i.test(value));
  return musTargets([...named, ...musNamed(scan, "logfile")]);
}

/** Faust prints the generated code; only `-o` names the file it writes, and `-svg` fills a `<stem>-svg` directory beside its input. */
function faustWrites(args: string[]): string[] {
  const scan = musScan(args, {
    o: 1, a: 1, architecture: 1, lang: 1, ftz: 1, I: 1, cn: 1, "class-name": 1, nvi: 0,
    vec: 0, scal: 0, os: 0, svg: 0, ps: 0, double: 0, single: 0,
  });
  const named = musNamed(scan, "o");
  if (named.length) return musTargets(named);
  const input = scan.operands.find((word) => /\.dsp$/i.test(word));
  return scan.flags.has("svg") && input !== undefined ? musTargets([`${musStem(input)}-svg`]) : [];
}

/** LMMS opens its project in the GUI; only the spelled render form writes, to its `-o`/`--output` file. */
function lmmsWrites(args: string[]): string[] {
  const scan = musScan(args, {
    o: 1, output: 1, r: 1, render: 1, f: 1, format: 1, samplerate: 1, bitrate: 1,
    interpolation: 1, oversampling: 1, loop: 1, upgrade: 1,
  });
  const rendering = scan.options.has("r") || scan.options.has("render");
  return rendering ? musTargets(musNamed(scan, "o", "output")) : [];
}

/** openmpt123 plays its module; `--render` writes the rendered audio into the working directory, and `--info` only prints. */
function openmptWrites(args: string[]): string[] {
  const scan = musScan(args, {
    render: 0, info: 0, probe: 0, "samplerate": 1, channels: 1, gain: 1, repeat: 1,
    "end-time": 1, "start-time": 1, driver: 1, device: 1, buffer: 1, period: 1,
  });
  return scan.flags.has("render") && scan.operands.length ? ["."] : [];
}

/**
 * Recording: `arecord`/`pw-record`/`parec`/`pacat --record` write the file they name (listing
 * devices or playing writes nothing), and `arecordmidi`/`amidi --receive` write the MIDI or
 * SysEx they capture where `aplaymidi` and `amidi --send` only send.
 */
function arecordWrites(args: string[]): string[] {
  const scan = musScan(args, {
    d: 1, duration: 1, D: 1, device: 1, f: 1, format: 1, r: 1, rate: 1, c: 1, channels: 1,
    t: 1, "file-type": 1, F: 1, "buffer-size": 1, B: 1, "period-size": 1, l: 0, "list-devices": 0,
    L: 0, "list-pcms": 0, "dump-hw-params": 0, v: 0, verbose: 0, q: 0, quiet: 0, N: 0, "nonblock": 0,
  });
  if (scan.flags.has("l") || scan.flags.has("list-devices") || scan.flags.has("L")
    || scan.flags.has("list-pcms") || scan.flags.has("dump-hw-params")) return [];
  return musTargets(scan.operands.slice(0, 1));
}

function pwCatWrites(args: string[]): string[] {
  const scan = musScan(args, {
    record: 0, playback: 0, p: 0, r: 0, rate: 1, channels: 1, format: 1, target: 1, latency: 1,
  });
  return scan.flags.has("record") || scan.flags.has("r") ? musTargets(scan.operands.slice(0, 1)) : [];
}

function pacatWrites(args: string[]): string[] {
  const scan = musScan(args, {
    record: 0, playback: 0, r: 0, p: 0, d: 1, device: 1, n: 1, "client-name": 1,
    "stream-name": 1, rate: 1, channels: 1, format: 1, "file-format": 1,
  });
  return scan.flags.has("record") || scan.flags.has("r") ? musTargets(scan.operands.slice(0, 1)) : [];
}

const amidiWrites = musNamedOut({
  r: 1, receive: 1, s: 1, send: 1, p: 1, port: 1, t: 1, timeout: 1, d: 0, dump: 0, l: 0, "list-devices": 0,
}, "r", "receive");

/**
 * Source separation and transcription fill a directory: Demucs writes its stems under `-o`/`--out`
 * or `separated` where it runs, Spleeter's `separate` under its `-o` (its default is a temporary
 * directory, so nothing here), basic-pitch into its first operand, and audio-separator under
 * `--output_dir` or the working directory. Model and device settings are only read.
 */
function demucsWrites(args: string[]): string[] {
  const scan = musScan(args, {
    o: 1, out: 1, n: 1, name: 1, d: 1, device: 1, j: 1, jobs: 1, segment: 1, shifts: 1,
    overlap: 1, "mp3-bitrate": 1, "mp3-preset": 1, filename: 1, "two-stems": 1, "clip-mode": 1,
    sr: 1, sample_rate: 1, repo: 1, mp3: 0, flac: 0, int24: 0, float32: 0, "list-models": 0,
  });
  if (scan.flags.has("list-models") || !scan.operands.length) return [];
  const named = musNamed(scan, "o", "out");
  return named.length ? musTargets(named) : ["separated"];
}

function spleeterWrites(args: string[]): string[] {
  const [verb, rest] = musSub(args);
  if (verb !== "separate") return [];
  return musNamedOut({
    o: 1, output_path: 1, i: 1, inputs: -1, p: 1, params_filename: 1, c: 1, codec: 1,
    b: 1, bitrate: 1, f: 1, filename_format: 1, d: 1, duration: 1, s: 1, offset: 1, mwf: 0,
  }, "o", "output_path")(rest);
}

function basicPitchWrites(args: string[]): string[] {
  const scan = musScan(args, {
    model: 1, "save-midi": 0, "sonify-midi": 0, "save-model-outputs": 0, "save-note-events": 0,
    "onset-threshold": 1, "frame-threshold": 1, "minimum-note-length": 1, "minimum-frequency": 1,
    "maximum-frequency": 1, "multiple-pitch-bends": 0, "midi-tempo": 1,
  });
  return scan.operands.length >= 2 ? musTargets([scan.operands[0]]) : [];
}

function audioSeparatorWrites(args: string[]): string[] {
  const scan = musScan(args, {
    output_dir: 1, m: 1, model_filename: 1, output_format: 1, output_bitrate: 1,
    model_file_dir: 1, log_level: 1, sample_rate: 1, single_stem: 1, invert_spect: 0,
    normalization: 1, "list-models": 0, "list-filter": 1,
  });
  if (scan.flags.has("list-models") || !scan.operands.length) return [];
  const named = musNamed(scan, "output_dir");
  return named.length ? musTargets(named) : ["."];
}

/**
 * Whisper writes its transcript beside where it runs: under `--output_dir` when spelled, else a
 * file named for the audio with the `--output_format` suffix in the working directory (every
 * format at once fills the working directory). whisper.cpp's `whisper-cli` prints unless an
 * `-otxt`-style flag or `-of` prefix names the transcript, and vosk-transcriber writes its `-o`.
 */
function whisperWrites(args: string[]): string[] {
  const scan = musScan(args, {
    output_dir: 1, output_format: 1, model: 1, language: 1, task: 1, initial_prompt: 1,
    temperature: 1, beam_size: 1, best_of: 1, patience: 1, length_penalty: 1, suppress_tokens: 1,
    condition_on_previous_text: 1, fp16: 1, device: 1, threads: 1, word_timestamps: 1,
    verbose: 1, model_dir: 1, download_root: 1,
  });
  const input = scan.operands.find((word) => word !== "-");
  if (input === undefined) return [];
  const named = musNamed(scan, "output_dir");
  if (named.length) return musTargets(named);
  const format = musNamed(scan, "output_format").at(-1) ?? "all";
  if (format === "all") return ["."];
  return musTargets([`${musStem(input.split("/").at(-1)!)}.${format}`]);
}

function whisperCliWrites(args: string[]): string[] {
  const scan = musScan(args, {
    m: 1, model: 1, f: 1, file: 1, of: 1, "output-file": 1, l: 1, language: 1, t: 1, threads: 1,
    p: 1, processors: 1, ot: 1, "offset-t": 1, on: 1, "offset-n": 1, d: 1, duration: 1,
    mc: 1, "max-context": 1, ml: 1, "max-len": 1, prompt: 1, otxt: 0, osrt: 0, ovtt: 0,
    ocsv: 0, ojson: 0, owts: 0, olrc: 0, "output-txt": 0, "output-srt": 0, "output-vtt": 0,
    "output-csv": 0, "output-json": 0, tr: 0, translate: 0, di: 0, diarize: 0,
  });
  const named = musNamed(scan, "of", "output-file");
  if (named.length) return musTargets(named);
  const formats: [string, string][] = [["otxt", "txt"], ["osrt", "srt"], ["ovtt", "vtt"],
    ["ocsv", "csv"], ["ojson", "json"], ["owts", "wts"], ["olrc", "lrc"],
    ["output-txt", "txt"], ["output-srt", "srt"], ["output-vtt", "vtt"],
    ["output-csv", "csv"], ["output-json", "json"]];
  const chosen = formats.filter(([flag]) => scan.flags.has(flag)).map(([, ext]) => ext);
  const input = musNamed(scan, "f", "file")[0] ?? scan.operands[0];
  if (!chosen.length || input === undefined) return [];
  return musTargets(chosen.map((ext) => `${musStem(input)}.${ext}`));
}

const voskWrites = musNamedOut({
  i: 1, input: 1, o: 1, output: 1, m: 1, model: 1, l: 1, lang: 1, "output-type": 1, t: 1, tasks: 1,
}, "o", "output");

/**
 * Speech synthesis speaks by default and writes only where told: eSpeak's `-w`, pico2wave's `-w`,
 * flite's `-o` or second operand, text2wave's `-o`, edge-tts's `--write-media`/`--write-subtitles`
 * and gtts-cli's `-o`. The text, voice and language settings are only read, and `--stdout` or a
 * phoneme dump prints.
 */
const espeakWrites = (args: string[]) =>
  musTargets(musNamed(musScan(args, {
    w: 1, f: 1, v: 1, voice: 1, s: 1, speed: 1, p: 1, pitch: 1, a: 1, amplitude: 1, g: 1,
    gap: 1, l: 1, "line-length": 1, k: 1, capitals: 1, b: 1, encoding: 1, ipa: 1, m: 0,
    markup: 0, x: 0, phonemes: 0, X: 0, q: 0, quiet: 0, stdout: 0,
  }, new Set(["ipa"])), "w"));

function fliteWrites(args: string[]): string[] {
  const scan = musScan(args, { o: 1, t: 1, text: 1, f: 1, file: 1, voice: 1, set: 1, ssml: 0 });
  const named = musNamed(scan, "o");
  if (named.length) return musTargets(named);
  if (scan.operands.length >= 2) return musTargets([scan.operands.at(-1)]);
  return scan.options.has("t") || scan.options.has("text") ? musTargets(scan.operands.slice(0, 1)) : [];
}

/**
 * A tool known by a generic name (`say`, `piper`, `tts`) is only that tool when its form is
 * spelled as the tool spells it, so `say gen/notes.txt`, a bare `piper` and `tts gen/notes.txt`
 * write nothing here; spd-say's `-o` names its output module, never a file.
 */
function sayWrites(args: string[]): string[] {
  const scan = musScan(args, { o: 1, "output-file": 1, f: 1, "input-file": 1, v: 1, voice: 1, r: 1, rate: 1, a: 1, "audio-device": 1, i: 0, interactive: 0 });
  return musTargets(musNamed(scan, "o", "output-file")
    .filter((value) => /\.(?:aiff?|caf|wav|m4a|mp3|ogg|flac)$/i.test(value)));
}

function piperWrites(args: string[]): string[] {
  const scan = musScan(args, {
    f: 1, "output-file": 1, output_file: 1, d: 1, "output-dir": 1, output_dir: 1, m: 1, model: 1,
    c: 1, config: 1, i: 1, "input-file": 1, speaker: 1, "length-scale": 1, length_scale: 1,
    "noise-scale": 1, noise_scale: 1, "noise-w": 1, noise_w: 1, "sentence-silence": 1,
    sentence_silence: 1, "espeak-data": 1, espeak_data: 1, "data-dir": 1, "download-dir": 1,
    "output-raw": 0, output_raw: 0, cuda: 0, "json-input": 0,
  });
  if (!scan.options.has("m") && !scan.options.has("model")) return [];
  if (scan.flags.has("output-raw") || scan.flags.has("output_raw")) return [];
  return musTargets(musNamed(scan, "f", "output-file", "output_file", "d", "output-dir", "output_dir"));
}

function coquiTtsWrites(args: string[]): string[] {
  const scan = musScan(args, {
    out_path: 1, text: 1, model_name: 1, vocoder_name: 1, speaker_idx: 1, language_idx: 1,
    config_path: 1, model_path: 1, vocoder_path: 1, encoder_path: 1, reference_wav: 1,
    speaker_wav: 1, "list_models": 0,
  });
  const spelled = scan.options.has("text") || scan.options.has("model_name") || scan.options.has("model_path");
  return spelled ? musTargets(musNamed(scan, "out_path")) : [];
}

/**
 * The music, MIDI and speech tools, in one table: each name's settings that take a value and
 * where its output goes, so a score, soundfont, voice or text a command reads is never mistaken
 * for the file it writes.
 */
const MUS_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // Notation: typeset, import and export scores
  lilypond: lilypondWrites,
  "lilypond-book": musNamedOut({ output: 1, "pdf": 0, "ps": 0, "latex-program": 1, "texinfo": 0 }, "output"),
  "convert-ly": convertLyWrites,
  musicxml2ly: lyImportWrites, midi2ly: lyImportWrites, abc2ly: lyImportWrites,
  abc2midi: abc2midiWrites, abcm2ps: abcm2psWrites,
  musescore: musescoreWrites, mscore: musescoreWrites, mscore3: musescoreWrites,
  mscore4: musescoreWrites, musescore4: musescoreWrites, verovio: verovioWrites,
  // Synthesis and rendering: play by default, write only where told
  timidity: timidityWrites, fluidsynth: fluidsynthWrites, csound: csoundWrites, faust: faustWrites,
  lmms: lmmsWrites, openmpt123: openmptWrites,
  pvanal: musLastOperand(), hetro: musLastOperand(), lpanal: musLastOperand(),
  cvanal: musLastOperand(), dnoise: musLastOperand(), makecsd: musLastOperand(),
  // MIDI and audio capture, conversion and waveform data
  midicsv: musLastOperand(), csvmidi: musLastOperand(),
  arecordmidi: musInPlace({ p: 1, port: 1, b: 1, beats: 1, t: 1, tempo: 1 }),
  amidi: amidiWrites,
  arecord: arecordWrites,
  "pw-record": musInPlace({ rate: 1, channels: 1, format: 1, target: 1, latency: 1 }),
  "pw-cat": pwCatWrites,
  parec: musInPlace({ d: 1, device: 1, n: 1, "client-name": 1, "stream-name": 1, rate: 1, channels: 1, format: 1, "file-format": 1 }),
  pacat: pacatWrites,
  "sndfile-convert": musLastOperand({ "override-sample-rate": 1, endian: 1, normalize: 0 }),
  "sndfile-salvage": musLastOperand(),
  "sndfile-deinterleave": (args: string[]) => (musScan(args).operands.length ? ["."] : []),
  audiowaveform: musNamedOut({ i: 1, "input-filename": 1, o: 1, "output-filename": 1, "pixels-per-second": 1, b: 1, bits: 1, z: 1, zoom: 1, "split-channels": 0 }, "o", "output-filename"),
  essentia_streaming_extractor_music: musLastOperand(),
  streaming_extractor_music: musLastOperand(),
  essentia_streaming_extractor_freesound: musLastOperand(),
  // Separation, transcription and speech recognition fill a directory or a transcript
  demucs: demucsWrites, spleeter: spleeterWrites, "basic-pitch": basicPitchWrites,
  "audio-separator": audioSeparatorWrites,
  whisper: whisperWrites, "whisper-cli": whisperCliWrites, "vosk-transcriber": voskWrites,
  // Speech synthesis: speak by default, write only where told
  espeak: espeakWrites, "espeak-ng": espeakWrites,
  pico2wave: musNamedOut({ w: 1, l: 1, lang: 1 }, "w"),
  flite: fliteWrites,
  text2wave: musNamedOut({ o: 1, eval: 1, scale: 1, f: 1, "wave-type": 1 }, "o"),
  say: sayWrites, piper: piperWrites, tts: coquiTtsWrites,
  "edge-tts": musNamedOut({ "write-media": 1, "write-subtitles": 1, text: 1, file: 1, voice: 1, rate: 1, volume: 1, pitch: 1, proxy: 1, "list-voices": 0 }, "write-media", "write-subtitles"),
  "gtts-cli": musNamedOut({ o: 1, output: 1, f: 1, file: 1, l: 1, lang: 1, t: 1, tld: 1, nocheck: 0, debug: 0 }, "o", "output"),
  "rhvoice-test": musNamedOut({ o: 1, p: 1, profile: 1, r: 1, rate: 1, v: 1, volume: 1, t: 1, pitch: 1, i: 1, input: 1 }, "o"),
  "sherpa-onnx-offline-tts": musNamedOut({ "output-filename": 1, "vits-model": 1, "vits-tokens": 1, "vits-data-dir": 1, "vits-lexicon": 1, sid: 1, speed: 1, "num-threads": 1 }, "output-filename"),
  // Players, GUIs, print-only dumps and script shells that write nothing here
  abc2abc: MUS_SILENT, denemo: MUS_SILENT, frescobaldi: MUS_SILENT, rosegarden: MUS_SILENT,
  tuxguitar: MUS_SILENT, ardour: MUS_SILENT, ardour8: MUS_SILENT, reaper: MUS_SILENT,
  audacity: MUS_SILENT, mixxx: MUS_SILENT, hydrogen: MUS_SILENT, schismtracker: MUS_SILENT,
  milkytracker: MUS_SILENT, furnace: MUS_SILENT, guitarix: MUS_SILENT, rakarrack: MUS_SILENT,
  vcvrack: MUS_SILENT, zynaddsubfx: MUS_SILENT, yoshimi: MUS_SILENT, amsynth: MUS_SILENT,
  chuck: MUS_SILENT, sclang: MUS_SILENT, scsynth: MUS_SILENT, pd: MUS_SILENT, puredata: MUS_SILENT,
  festival: MUS_SILENT, "spd-say": MUS_SILENT, mimic3: MUS_SILENT, marytts: MUS_SILENT,
  aplay: MUS_SILENT, aplaymidi: MUS_SILENT, aseqdump: MUS_SILENT, mididump: MUS_SILENT,
  smfinfo: MUS_SILENT, sndinfo: MUS_SILENT, "sndfile-info": MUS_SILENT, aubio: MUS_SILENT,
  "keyfinder-cli": MUS_SILENT, fpcalc: MUS_SILENT, "vamp-simple-host": MUS_SILENT,
  "sonic-visualiser": MUS_SILENT, praat: MUS_SILENT, elan: MUS_SILENT, solfege: MUS_SILENT,
  guitune: MUS_SILENT, lingot: MUS_SILENT, cmus: MUS_SILENT, mocp: MUS_SILENT, ncmpcpp: MUS_SILENT,
  deepspeech: MUS_SILENT, pocketsphinx_continuous: MUS_SILENT,
});

/**
 * The file a music, MIDI or speech tool writes in one segment, if it is one: a dry run, help and
 * version write nothing, a delegating runner's own log or error file counts, and a build or
 * version suffix (`lilypond.exe`, `musescore4`, `musicxml2ly.py`) is the tool itself.
 */
function musWrites(words: string[]): string[] {
  const { words: command, extra } = musCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return musTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  const versioned = /^(lilypond|musescore|mscore|timidity|fluidsynth|csound|verovio)\d[\d._-]*$/.exec(verb);
  if (versioned) verb = versioned[1]!;
  if (musAsking(args) || musDry(args)) return musTargets(extra);
  const tool = Object.hasOwn(MUS_TOOLS, verb) ? MUS_TOOLS[verb] : undefined;
  return musTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a music, MIDI or speech tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...musWrites(words)]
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
