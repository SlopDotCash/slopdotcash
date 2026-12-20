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

/** One capture tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface ShotScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a capture tool's arguments past its settings' values, so
 * `grim -g 0,0,800x600 gen/shot.png`, `scrot -e 'optipng $f' gen/shot.png`
 * and `wf-recorder -o DP-1 -f gen/rec.mp4` write only what they name:
 * `--file=gen/rec.mp4`, `--file gen/rec.mp4`, `-fgen/rec.mp4` and a
 * single-dash long option all name the same setting, an option that takes
 * several values takes them all (a count of -1 takes every word up to the
 * next option), an option whose value is optional and attached-only (`scrot -s`,
 * `script -t`) records an empty value and never swallows the operand, and `--` ends the options. A letter's meaning is the
 * tool's: wf-recorder's `-f` names the file where xfce4-screenshooter's
 * `-f` only means fullscreen, grim's `-o` names the display to capture
 * where spectacle's `-o` names the output file, and flameshot's `-p`
 * names a path where screencapture's `-P` only previews. Option tables
 * are read with `Object.hasOwn`, so `--constructor` is an unknown flag,
 * never a setting, and a known setting's value is consumed even when it
 * spells `--help` or `--dry-run`, so neither suppresses the write it
 * merely names.
 */
function shotScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): ShotScan {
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
 * tool fetched or run by name read as the tool itself: `uv run asciinema
 * rec gen/demo.cast`, `python3 -m asciinema rec gen/demo.cast`,
 * `flatpak run org.flameshot.Flameshot gui -p gen/shot.png`,
 * `xvfb-run -a -e gen/xvfb.err scrot gen/shot.png` (whose own `-e` error
 * file is a write too) and `timeout 60 wf-recorder -f gen/rec.mp4`. A
 * package script (`pnpm run screenshot`) is not a capture tool.
 */
function shotCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (rest[2] === "asciinema") return { words: ["asciinema", ...rest.slice(3)], extra };
    return { words: rest, extra };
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
const shotNamed = ({ options }: ShotScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a capture tool can be said to write: not stdout, a device such as /dev/video2, a URL, or
 * a name only the shell can resolve.
 */
function shotLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const shotTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(shotLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function shotSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
 * `--dry-run` consumed as a known setting's value (`scrot --exec --help gen/shot.png`,
 * `grim --geometry --dry-run gen/shot.png`) is a value,
 * never a request, and does not suppress the write.
 */
const shotAsking = (scan: ShotScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version (`grim --help`, `flameshot help`). */
const shotAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/shot.png` is `gen/shot`, and a name with no extension is itself. */
const shotStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name: `gen/shot.png` is `shot.png`. */
const shotBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const shotPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A capture tool that names no file this guard can count: it only displays, copies, streams, or saves under a name only it knows. */
const SHOT_SILENT = (): string[] => [];

/**
 * The file a capture tool writes when it is simply its first operand, past
 * its settings' values: `grim -g 0,0,800x600 gen/shot.png` and
 * `maim --format jpg gen/shot.jpg`. No operand writes only where the tool
 * has a fixed default name (`wf-recorder` is not one of these; `script`
 * writes `typescript`), a clipboard or raw-stream flag suppresses the
 * operand, and a thumbnail setting adds the thumbnail beside the shot.
 */
const shotOperand = (takes: Record<string, number>, options: {
  optional?: string[]; silentFlags?: string[]; defaultFile?: string; thumbnail?: string[]; allOperands?: boolean;
} = {}) => (args: string[]): string[] => {
  if (shotAskingFirst(args)) return [];
  const scan = shotScan(args, takes, new Set(options.optional ?? []));
  if (shotAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const raw = scan.operands.slice(0, options.allOperands ? undefined : 1);
  const named = shotTargets(raw);
  const out = raw.length ? named : shotTargets([options.defaultFile]);
  if (options.thumbnail?.some((name) => scan.options.has(name)) && out[0]) {
    const file = out[0];
    const dot = file.lastIndexOf(".");
    out.push(dot > file.lastIndexOf("/") ? `${file.slice(0, dot)}-thumb${file.slice(dot)}` : `${file}-thumb`);
  }
  return shotTargets(out);
};

/**
 * The file a capture tool writes when an option names it, past its other
 * settings' values: `gnome-screenshot -f gen/shot.png`,
 * `spectacle --output=gen/shot.png --background --fullscreen` and
 * `wf-recorder -o DP-1 -f gen/rec.mp4`, where `-o` is the display. An
 * operand may name it instead when the tool allows both (`scrot -F` or
 * the operand), and a fixed default name counts when neither does.
 */
const shotOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[]; defaultFile?: string; operandToo?: boolean; thumbnail?: string[];
} = {}) => (args: string[]): string[] => {
  if (shotAskingFirst(args)) return [];
  const scan = shotScan(args, takes, new Set(options.optional ?? []));
  if (shotAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const rawNamed = shotNamed(scan, ...outNames);
  const named = shotTargets(rawNamed);
  const operand = options.operandToo ? shotTargets(scan.operands.slice(0, 1)) : [];
  const out = rawNamed.length ? named : operand.length ? operand : shotTargets([options.defaultFile]);
  if (options.thumbnail?.some((name) => scan.options.has(name)) && out[0]) {
    const file = out[0];
    const dot = file.lastIndexOf(".");
    out.push(dot > file.lastIndexOf("/") ? `${file.slice(0, dot)}-thumb${file.slice(dot)}` : `${file}-thumb`);
  }
  return shotTargets(out);
};

/** Flameshot: a subcommand, then `-p`/`--path` naming the file or the directory a timestamped shot lands in; `-c` copies and `-r` streams instead. */
const shotFlameshot = (args: string[]): string[] => {
  const [sub, rest] = shotSub(args);
  if (!/^(?:gui|full|screen)$/.test(sub)) return [];
  const scan = shotScan(rest, { p: 1, path: 1, d: 1, delay: 1, g: 1, region: 1, "accept-on-select": 0, c: 0, clipboard: 0, r: 0, raw: 0 });
  if (shotAsking(scan)) return [];
  return shotTargets(shotNamed(scan, "p", "path"));
};

/** grimblast and grimshot: an action and a target, then the file only a saving action writes; copying writes none. */
const shotGrimHelper = (args: string[]): string[] => {
  const scan = shotScan(args, { wait: 1, scale: 1, freeze: 0, notify: 0, cursor: 0 });
  if (shotAsking(scan)) return [];
  const [action, , file] = scan.operands;
  return /^(?:save|copysave|edit)$/.test(action ?? "") ? shotTargets([file]) : [];
};

/** hyprshot: `-o` is the directory and `-f` the filename inside it; either alone still names where the shot lands, and `--raw` streams instead. */
const shotHyprshot = (args: string[]): string[] => {
  const scan = shotScan(args, { m: 1, mode: 1, o: 1, "output-folder": 1, f: 1, filename: 1, d: 1, delay: 1, "notif-timeout": 1, r: 0, raw: 0, "clipboard-only": 0, s: 0, silent: 0, z: 0, freeze: 0 });
  if (shotAsking(scan) || scan.flags.has("r") || scan.flags.has("raw") || scan.flags.has("clipboard-only")) return [];
  const dir = shotNamed(scan, "o", "output-folder").at(-1);
  const name = shotNamed(scan, "f", "filename").at(-1);
  return shotTargets([dir && name ? shotPlace(dir, name) : name ?? dir]);
};

/** hyprscreenshot: `--output-dir` and `--filename` together name the shot; a copy action or `--stdout` writes none. */
const shotHyprscreenshot = (args: string[]): string[] => {
  const scan = shotScan(args, { action: 1, f: 1, filename: 1, o: 1, "output-dir": 1, ocr: 1, region: 1, stdout: 0, c: 0, cursor: 0, n: 0, notify: 0 });
  if (shotAsking(scan) || scan.flags.has("stdout")) return [];
  const action = shotNamed(scan, "action").at(-1);
  if (action !== undefined && !/save/.test(action)) return [];
  const dir = shotNamed(scan, "o", "output-dir").at(-1);
  const name = shotNamed(scan, "f", "filename").at(-1);
  return shotTargets([dir && name ? shotPlace(dir, name) : name ?? dir]);
};

/** asciinema: only `rec` writes, to its operand cast file; `play`, `cat` and `upload` write none here. */
const shotAsciinema = (args: string[]): string[] => {
  const [sub, rest] = shotSub(args);
  if (!/^(?:rec|record)$/.test(sub)) return [];
  const scan = shotScan(rest, { c: 1, command: 1, i: 1, "idle-time-limit": 1, t: 1, title: 1, cols: 1, rows: 1, env: 1, "output-format": 1, overwrite: 0, stdin: 0, append: 0, raw: 0, return: 0 });
  return shotAsking(scan) ? [] : shotTargets(scan.operands.slice(0, 1));
};

/** script: the operand log, `typescript` when none is named, and each `--log-*` file beside it; `-c` names the command, not a file. */
const shotScript = (args: string[]): string[] => {
  if (shotAskingFirst(args)) return [];
  const scan = shotScan(args, {
    c: 1, command: 1, O: 1, "log-out": 1, I: 1, "log-in": 1, B: 1, "log-io": 1, T: 1, "log-timing": 1,
    m: 1, "output-format": 1, t: 1, timing: 1, a: 0, append: 0, q: 0, quiet: 0, e: 0, return: 0, f: 0, flush: 0,
  }, new Set(["t", "timing"]));
  if (shotAsking(scan)) return [];
  const logs = shotTargets(shotNamed(scan, "O", "log-out", "I", "log-in", "B", "log-io", "T", "log-timing"));
  const operand = shotTargets(scan.operands.slice(0, 1));
  return shotTargets([...(operand.length ? operand : logs.length ? [] : ["typescript"]), ...logs]);
};

/** agg: a cast in and a GIF out, so the second operand is the write. */
const shotAgg = (args: string[]): string[] => {
  const scan = shotScan(args, { cols: 1, rows: 1, theme: 1, "font-family": 1, "font-size": 1, "line-height": 1, speed: 1, "idle-time-limit": 1, "last-frame-duration": 1, renderer: 1 });
  return shotAsking(scan) ? [] : shotTargets(scan.operands.slice(1, 2));
};

/** idb: only its screenshot and video subcommands write, to their operand. */
const shotIdb = (args: string[]): string[] => {
  const [sub, rest] = shotSub(args, { udid: 1 });
  if (!/^(?:screenshot|record-video|record_video)$/.test(sub)) return [];
  const scan = shotScan(rest, { udid: 1, json: 0 });
  return shotAsking(scan) ? [] : shotTargets(scan.operands.slice(0, 1));
};

/** xcrun: `simctl io <device> screenshot|recordVideo <file>` writes the file; every other xcrun form writes none here. */
const shotXcrun = (args: string[]): string[] => {
  const scan = shotScan(args, { sdk: 1, toolchain: 1, find: 1 });
  const [first, second, , action, file] = scan.operands;
  return first === "simctl" && second === "io" && /^(?:screenshot|recordVideo)$/.test(action ?? "")
    ? shotTargets([file]) : [];
};

/** niri: `msg action screenshot* --path <file>` writes the file; other messages write none. */
const shotNiri = (args: string[]): string[] => {
  const scan = shotScan(args, { path: 1, json: 0 });
  const [first, second, action] = scan.operands;
  return first === "msg" && second === "action" && /^screenshot(?:-window|-screen)?$/.test(action ?? "")
    ? shotTargets(shotNamed(scan, "path")) : [];
};

/** nircmd: only its savescreenshot commands write, to their operand. */
const shotNircmd = (args: string[]): string[] => {
  const [sub, rest] = shotSub(args);
  return /^savescreenshot(?:win|full)?$/i.test(sub) ? shotTargets(rest.slice(0, 1)) : [];
};

/**
 * Every screenshot, screen-recording, camera-capture and terminal-recording
 * tool this guard knows, by the file its command line names. The defect
 * they share is one: `shellWrites` counted only redirects, `tee` and
 * in-place edits, so `grim gen/shot.png`, `flameshot gui -p gen/shot.png`
 * and `wf-recorder -f gen/rec.mp4` wrote into a generated tree, an
 * evidence directory or a new document's home without the guard ever
 * seeing a write. A tool that only displays, copies to the clipboard,
 * streams to stdout, or saves under a timestamped name only it knows
 * (`grim` with no operand, OBS recording to its profile's folder, a vhs
 * tape's own Output lines) names no file here and stays silent; a fixed
 * default name (`script`'s `typescript`, wf-recorder's `recording.mp4`,
 * recordmydesktop's `out.ogv`, ttyrec's `ttyrecord`) is counted, and so
 * is a directory a timestamped shot is saved into, since the write lands
 * there whatever the tool calls it.
 */
const SCREENSHOT_TOOLS: Record<string, (args: string[]) => string[]> = {
  // Operand is the shot.
  grim: shotOperand({ g: 1, geometry: 1, o: 1, output: 1, t: 1, type: 1, q: 1, quality: 1, s: 1, scale: 1, l: 1, level: 1, T: 1, c: 0, cursor: 0 }),
  maim: shotOperand({
    g: 1, geometry: 1, i: 1, window: 1, d: 1, delay: 1, f: 1, format: 1, m: 1, mask: 1, q: 1, quality: 1,
    t: 1, tolerance: 1, c: 1, color: 1, b: 1, bordersize: 1, p: 1, padding: 1, shader: 1, highlight: 0,
    s: 0, select: 0, u: 0, hidecursor: 0, nodrag: 0, nodecorations: 0, open: 0,
  }),
  screencapture: shotOperand(
    { t: 1, T: 1, R: 1, D: 1, l: 1, W: 1, c: 0, i: 0, s: 0, w: 0, o: 0, P: 0, M: 0, m: 0, a: 0, x: 0, r: 0, C: 0 },
    { silentFlags: ["c"], allOperands: true },
  ),
  import: shotOperand({
    window: 1, crop: 1, resize: 1, quality: 1, density: 1, pause: 1, display: 1, geometry: 1, frame: 0,
    screen: 0, silent: 0, descend: 0, border: 0, monochrome: 0, negated: 0, rotate: 1, type: 1, depth: 1,
  }),
  "byzanz-record": shotOperand({ d: 1, duration: 1, delay: 1, x: 1, y: 1, w: 1, width: 1, h: 1, height: 1, e: 1, exec: 1, c: 0, cursor: 0, v: 0, verbose: 0, a: 0, audio: 0 }),
  recordmydesktop: shotOption(
    { o: 1, output: 1, fps: 1, delay: 1, windowid: 1, x: 1, y: 1, width: 1, height: 1, device: 1, channels: 1, freq: 1, "buffer-size": 1, "ring-buffer-size": 1, workdir: 1, "no-sound": 0, "no-frame": 0, "full-shots": 0, "follow-mouse": 0, "on-the-fly-encoding": 0, "overwrite": 0 },
    ["o", "output"], { operandToo: true, defaultFile: "out.ogv" },
  ),
  screencap: shotOperand({ d: 1, p: 0 }),
  screenrecord: shotOperand({ "time-limit": 1, size: 1, "bit-rate": 1, verbose: 0, rotate: 0, bugreport: 0 }),
  fswebcam: shotOption(
    {
      d: 1, device: 1, r: 1, resolution: 1, S: 1, skip: 1, F: 1, frames: 1, D: 1, delay: 1, l: 1, loop: 1,
      jpeg: 1, png: 1, title: 1, subtitle: 1, timestamp: 1, font: 1, "banner-colour": 1, "line-colour": 1,
      "text-colour": 1, "top-banner": 0, "no-banner": 0, "no-timestamp": 0, greyscale: 0, invert: 0, b: 0, background: 0,
      save: 1, "log": 1, config: 1, c: 1,
    },
    ["save"], { operandToo: true },
  ),
  termtosvg: shotOperand({ c: 1, command: 1, t: 1, template: 1, g: 1, geometry: 1, m: 1, "min-frame-duration": 1, l: 1, "loop-delay": 1, s: 1, "screen-geometry": 1, "still-frames": 0 }),
  ttyrec: shotOperand({ e: 1, a: 0, u: 0, f: 0 }, { defaultFile: "ttyrecord" }),
  // An option names the shot; the operand may too where the tool allows both.
  scrot: shotOption(
    {
      F: 1, file: 1, a: 1, autoselect: 1, C: 1, class: 1, D: 1, display: 1, d: 1, delay: 1, e: 1, exec: 1,
      k: 1, stack: 1, l: 1, line: 1, M: 1, monitor: 1, n: 1, note: 1, q: 1, quality: 1, S: 1, script: 1,
      s: 1, select: 1, t: 1, thumb: 1, w: 1, window: 1, Z: 1, compression: 1, format: 1,
      b: 0, border: 0, c: 0, count: 0, f: 0, freeze: 0, i: 0, focused: 0, focussed: 0, m: 0, multidisp: 0,
      o: 0, overwrite: 0, p: 0, pointer: 0, u: 0, silent: 0, v: 0, version: 0, z: 0, "list-options": 1,
    },
    ["F", "file"], { operandToo: true, thumbnail: ["t", "thumb"], optional: ["s", "select", "k", "stack", "list-options"] },
  ),
  xwd: shotOption({ out: 1, display: 1, id: 1, name: 1, add: 1, root: 0, screen: 0, xy: 0, nobdrs: 0, gray: 0, frame: 0, silent: 0, "help": 0 }, ["out"]),
  "gnome-screenshot": shotOption(
    { f: 1, file: 1, d: 1, delay: 1, e: 1, effect: 1, display: 1, a: 0, area: 0, w: 0, window: 0, c: 0, clipboard: 0, p: 0, "include-pointer": 0, i: 0, interactive: 0, b: 0, "include-border": 0 },
    ["f", "file"], { silentFlags: ["c", "clipboard"] },
  ),
  "mate-screenshot": shotOption(
    { f: 1, file: 1, d: 1, delay: 1, e: 1, effect: 1, display: 1, a: 0, area: 0, w: 0, window: 0, c: 0, clipboard: 0, p: 0, "include-pointer": 0, i: 0, interactive: 0, b: 0, "include-border": 0 },
    ["f", "file"], { silentFlags: ["c", "clipboard"] },
  ),
  "xfce4-screenshooter": shotOption(
    { s: 1, save: 1, d: 1, delay: 1, o: 1, open: 1, r: 0, region: 0, w: 0, window: 0, f: 0, fullscreen: 0, u: 0, upload: 0, c: 0, clipboard: 0, m: 0, mouse: 0 },
    ["s", "save"], { silentFlags: ["c", "clipboard"] },
  ),
  spectacle: shotOption(
    { o: 1, output: 1, d: 1, delay: 1, b: 0, background: 0, n: 0, notify: 0, c: 0, clipboard: 0, f: 0, fullscreen: 0, r: 0, region: 0, a: 0, activewindow: 0, u: 0, windowundercursor: 0, m: 0, current: 0, e: 0, edit: 0, p: 0, pointer: 0, i: 0, "include-decorations": 0, l: 0, launchonly: 0, "release-capture": 0, "remember-region": 0 },
    ["o", "output"],
  ),
  ksnip: shotOption(
    { s: 1, saveto: 1, "save-to": 1, output: 1, d: 1, delay: 1, e: 1, edit: 1, o: 1, open: 1, f: 0, fullscreen: 0, a: 0, area: 0, w: 0, window: 0, c: 0, cursor: 0, upload: 0 },
    ["s", "saveto", "save-to", "output"],
  ),
  shutter: shotOption(
    { o: 1, output: 1, d: 1, delay: 1, e: 1, execute: 1, p: 1, profile: 1, w: 1, window: 1, f: 0, full: 0, a: 0, active: 0, s: 0, selection: 0, "disable_systray": 0, "min_at_startup": 0, "clear_cache": 0, remove_cursor: 0, debug: 0 },
    ["o", "output"], { optional: ["w", "window"] },
  ),
  "deepin-screenshot": shotOption(
    { s: 1, "save-path": 1, savepath: 1, output: 1, d: 1, delay: 1, fullscreen: 0, "top-window": 0, "no-notification": 0 },
    ["s", "save-path", "savepath", "output"],
  ),
  satty: shotOption(
    { f: 1, filename: 1, o: 1, "output-filename": 1, "copy-command": 1, "initial-tool": 1, "actions-on-enter": 1, "actions-on-escape": 1, "early-exit": 1, fullscreen: 0, "save-after-copy": 0, "from-clipboard": 1 },
    ["o", "output-filename"], { optional: ["early-exit", "from-clipboard"] },
  ),
  swappy: shotOption({ f: 1, file: 1, o: 1, output: 1, c: 1, config: 1 }, ["o", "output"]),
  wayshot: shotOption(
    { f: 1, file: 1, o: 1, output: 1, s: 1, slurp: 1, encoding: 1, stdout: 0, clipboard: 0, cursor: 0, "list-outputs": 0, "list-toplevels": 0 },
    ["f", "file"], { silentFlags: ["stdout", "clipboard"], optional: ["s", "slurp"] },
  ),
  gscreenshot: shotOption(
    { f: 1, file: 1, filename: 1, d: 1, delay: 1, s: 0, select: 0, w: 0, window: 0, c: 0, clipboard: 0, cursor: 0 },
    ["f", "file", "filename"], { operandToo: true, silentFlags: ["c", "clipboard"] },
  ),
  screengrab: shotOption(
    { o: 1, output: 1, save: 1, d: 1, delay: 1, f: 0, fullscreen: 0, r: 0, region: 0, w: 0, window: 0 },
    ["o", "output", "save"],
  ),
  "wf-recorder": shotOption(
    {
      f: 1, file: 1, o: 1, output: 1, g: 1, geometry: 1, c: 1, codec: 1, d: 1, device: 1, F: 1, filter: 1,
      r: 1, framerate: 1, b: 1, bitrate: 1, p: 1, "pixel-format": 1, muxer: 1, "audio-device": 1,
      audio: 0, y: 0, overwrite: 0, L: 0, "list-output": 0, t: 0, toggles: 0, v: 0, verbose: 0,
    },
    ["f", "file"], { defaultFile: "recording.mp4", silentFlags: ["L", "list-output"] },
  ),
  "wl-screenrec": shotOption(
    { f: 1, filename: 1, o: 1, output: 1, g: 1, geometry: 1, codec: 1, bitrate: 1, "encode-pixfmt": 1, "encode-format": 1, audio: 0, "low-power": 0, verbose: 0 },
    ["f", "filename"],
  ),
  "gpu-screen-recorder": shotOption(
    { o: 1, output: 1, w: 1, window: 1, f: 1, fps: 1, a: 1, audio: 1, c: 1, container: 1, q: 1, quality: 1, r: 1, replay: 1, k: 1, codec: 1, ac: 1, "audio-codec": 1, ab: 1, "audio-bitrate": 1, fm: 1, "framerate-mode": 1, df: 1, "damage-fix": 1, v: 0, verbose: 0, "restore-portal-session": 0 },
    ["o", "output"],
  ),
  "svg-term": shotOption(
    { out: 1, in: 1, width: 1, height: 1, from: 1, to: 1, at: 1, "padding-x": 1, "padding-y": 1, term: 1, window: 0, "no-cursor": 0 },
    ["out"],
  ),
  scrcpy: shotOption(
    {
      r: 1, record: 1, s: 1, serial: 1, "window-title": 1, m: 1, "max-size": 1, b: 1, "video-bit-rate": 1,
      crop: 1, display: 1, "record-format": 1, "max-fps": 1, "video-codec": 1, "audio-codec": 1,
      "no-display": 0, "no-playback": 0, "no-audio": 0, fullscreen: 0, "stay-awake": 0, "turn-screen-off": 0,
    },
    ["r", "record"],
  ),
  "v4l2-ctl": shotOption(
    { d: 1, device: 1, "stream-to": 1, "stream-count": 1, "set-fmt-video": 1, c: 1, "set-ctrl": 1, "stream-mmap": 0, "stream-poll": 0, "list-devices": 0, all: 0 },
    ["stream-to"],
  ),
  streamer: shotOption(
    { o: 1, output: 1, f: 1, format: 1, r: 1, fps: 1, t: 1, time: 1, s: 1, size: 1, c: 1, device: 1, i: 1, input: 1, n: 1, norm: 1, F: 1, q: 1, quality: 1, j: 1, jpeg: 1, "video-only": 0, "audio-only": 0 },
    ["o", "output"],
  ),
  gphoto2: shotOption(
    { filename: 1, folder: 1, camera: 1, port: 1, "get-file": 1, "capture-image": 0, "capture-image-and-download": 0, "capture-movie": 0, "download-all-files": 0, "force-overwrite": 0, "list-cameras": 0, "auto-detect": 0 },
    ["filename"],
  ),
  guvcview: shotOption(
    { photo_filename: 1, video_filename: 1, d: 1, device: 1, f: 1, format: 1, s: 1, size: 1, c: 1, "capture-method": 1, photo_timer: 1, video_timer: 1, "photo-inc": 1 },
    ["photo_filename", "video_filename"],
  ),
  // Subcommand and directory-plus-name forms.
  flameshot: shotFlameshot,
  grimblast: shotGrimHelper,
  grimshot: shotGrimHelper,
  hyprshot: shotHyprshot,
  hyprscreenshot: shotHyprscreenshot,
  asciinema: shotAsciinema,
  script: shotScript,
  agg: shotAgg,
  idb: shotIdb,
  xcrun: shotXcrun,
  niri: shotNiri,
  nircmd: shotNircmd,
  // Display, copy, stream or save under a name only the tool knows.
  xwud: SHOT_SILENT,
  slurp: SHOT_SILENT,
  obs: SHOT_SILENT,
  "obs-studio": SHOT_SILENT,
  ttyplay: SHOT_SILENT,
  vhs: SHOT_SILENT,
  simplescreenrecorder: SHOT_SILENT,
  vokoscreen: SHOT_SILENT,
  vokoscreenNG: SHOT_SILENT,
  kazam: SHOT_SILENT,
  peek: SHOT_SILENT,
  cheese: SHOT_SILENT,
  kooha: SHOT_SILENT,
  "blue-recorder": SHOT_SILENT,
  "green-recorder": SHOT_SILENT,
  hyprpicker: SHOT_SILENT,
  "wl-mirror": SHOT_SILENT,
};

/** The files a screenshot, recording or capture tool in this segment writes, runner and all. */
function screenshotWrites(words: string[]): string[] {
  const { words: command, extra } = shotCommand(words);
  const tool = Object.hasOwn(SCREENSHOT_TOOLS, command[0] ?? "") ? SCREENSHOT_TOOLS[command[0]!]! : undefined;
  return shotTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}


/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a screenshot, recording or capture tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...screenshotWrites(words)]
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
