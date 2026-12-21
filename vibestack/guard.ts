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

/** One machine-learning tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface MlScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a machine-learning tool's arguments past its settings' values, so
 * `ludwig train --dataset train.csv --output_directory gen/run`,
 * `huggingface-cli download org/model --local-dir gen/model` and
 * `tesseract scan.png gen/scan` write only what they name:
 * `--output-dir=gen/run`, `--output-dir gen/run`, `-ogen/out` and a
 * single-dash long option (`trtexec -saveEngine=gen/model.engine`)
 * all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next
 * option), an option whose value is optional and attached-only
 * records an empty value and never swallows the operand, and `--`
 * ends the options. A letter's meaning is the tool's: tesseract's
 * second operand names the text it writes where llama-quantize's
 * third operand is only a quantization type, vw's `-f` names the
 * model it writes where its `-i` names the model it reads, and
 * huggingface-cli's download operand is only a repository name
 * where its `--local-dir` names the directory it fills. Option
 * tables are read with `Object.hasOwn`, so `--constructor` is an
 * unknown flag, never a setting, and a known setting's value is
 * consumed even when it spells `--help` or `--dry-run`, so neither
 * suppresses the write it merely names.
 */
function mlScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): MlScan {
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
 * tool fetched or run by name read as the tool itself: `uv run ludwig
 * train --output_directory gen/run`, `python3 -m mlx_lm.convert
 * --hf-path org/model --mlx-path gen/model`, `java -jar weka.jar
 * weka.classifiers.trees.J48 -t train.arff -d gen/model.model`,
 * `xvfb-run -a -e gen/xvfb.err colmap mapper --output_path gen/sparse`
 * (whose own `-e` error file is a write too) and `timeout 60
 * llama-quantize model.gguf gen/model-q4.gguf Q4_K_M`. A package
 * script (`pnpm run train`) is not a machine-learning tool.
 */
function mlCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (/^(?:mlx_lm\.(?:convert|lora|fuse|generate)|mlx_vlm\.(?:convert|generate)|ludwig\.train)$/.test(rest[2])) return { words: [rest[2] === "ludwig.train" ? "ludwig" : rest[2], ...(rest[2] === "ludwig.train" ? ["train"] : []), ...rest.slice(3)], extra };
    return { words: rest, extra };
  }
  if (rest[0] === "java") {
    let jar = "", at2 = 1;
    for (; at2 < rest.length; at2++) {
      const word = rest[at2]!;
      if (word === "-jar") { jar = rest[at2 + 1] ?? ""; at2 += 2; break; }
      if (!word.startsWith("-")) break;
    }
    const name = path.basename(jar).toLowerCase();
    const tool = /weka/.test(name) ? "weka" : "";
    return { words: tool ? [tool, ...rest.slice(at2)] : rest, extra };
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
const mlNamed = ({ options }: MlScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a machine-learning tool can be said to write: not stdout, a device such as /dev/null, a URL, or
 * a name only the shell can resolve.
 */
function mlLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || /^(?:stdout|stderr)$/i.test(target) || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const mlTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(mlLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function mlSubcommand(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += (Object.hasOwn(takes, body) ? takes[body]! : 0);
      continue;
    }
    const body = word.slice(1), eq = body.indexOf("=");
    const name = eq === -1 ? body : body.slice(0, eq);
    if (body.length > 1 && Object.hasOwn(takes, name)) {
      if (eq === -1) at += takes[name]!;
      continue;
    }
    const letters = body;
    const first = [...letters].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === letters.length - 1) at += takes[letters[first]!]!;
  }
  return ["", []];
}

/**
 * Whether a scan only asks for help or a version, or is a dry run, so it
 * writes nothing. Read from the scan, not the raw words: `--help` or
 * `--dry-run` consumed as a known setting's value (`ludwig train
 * --experiment_name --help --output_directory gen/run`, `trl sft
 * --dataset_name --dry-run --output_dir gen/run`) is a value, never a
 * request, and does not suppress the write.
 */
const mlAsking = (scan: MlScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version (`ludwig --help`, `mlflow help`). */
const mlAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/model.gguf` is `gen/model`, and a name with no extension is itself. */
const mlStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name: `gen/model.gguf` is `model.gguf`. */
const mlBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const mlPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A machine-learning tool that names no file this guard can count: it only prints, serves, or writes under the home directory. */
const ML_SILENT = (): string[] => [];

/**
 * The file a machine-learning tool writes when an option names it, past
 * its other settings' values: `ludwig train --output_directory gen/run`,
 * `huggingface-cli download org/model --local-dir gen/model` and
 * `trtexec --onnx=model.onnx --saveEngine=gen/model.engine`. A fixed
 * default name counts when no option does (`ludwig train` writes
 * `results/`), and a default derived from the operands counts too
 * (`litgpt download org/model` writes `checkpoints/org/model`).
 */
const mlOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[];
  defaultFile?: string | ((operands: string[]) => string | undefined);
  needsOperand?: boolean; extraNames?: string[];
} = {}) => (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const scan = mlScan(args, takes, new Set(options.optional ?? []));
  if (mlAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = mlNamed(scan, ...(options.extraNames ?? []));
  const rawNamed = mlNamed(scan, ...outNames);
  if (rawNamed.length) return mlTargets([...rawNamed, ...extra]);
  if (options.needsOperand && !scan.operands.length) return mlTargets(extra);
  const fallback = typeof options.defaultFile === "function"
    ? options.defaultFile(scan.operands) : options.defaultFile;
  return mlTargets([fallback, ...extra]);
};

/** The destination operand a tool writes after its inputs: `llama-quantize model.gguf gen/model-q4.gguf Q4_K_M`, `onnxsim model.onnx gen/model.onnx`. */
const mlOperand = (index: number, takes: Record<string, number> = {}, options: { silentFlags?: string[] } = {}) =>
  (args: string[]): string[] => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, takes);
    if (mlAsking(scan)) return [];
    if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
    return mlTargets([scan.operands[index]]);
  };

/** A tool whose output lands in a fixed directory: `wandb init` writes `wandb/`. */
const mlFixed = (file: string, takes: Record<string, number> = {}, silentFlags: string[] = []) =>
  mlOption(takes, [], { defaultFile: file, silentFlags });

/**
 * A subcommand tool: the first operand names the subcommand (a two-word
 * name such as `datasets download` or `export onnx` wins over its first
 * word), and only the subcommands in the table write a file this guard
 * can name. Global options before the subcommand are scanned past, so
 * `kaggle --proxy http://proxy datasets download -p gen/data` and
 * `mlflow --tracking-uri file:gen/mlruns run .` read as they run.
 */
const mlSub = (subs: Record<string, (args: string[]) => string[]>, globalTakes: Record<string, number> = {}) =>
  (args: string[]): string[] => {
    if (mlAskingFirst(args)) return [];
    const [sub, rest] = mlSubcommand(args, globalTakes);
    const [next, afterNext] = mlSubcommand(rest);
    const two = `${sub} ${next}`;
    if (Object.hasOwn(subs, two)) return subs[two]!(afterNext);
    return Object.hasOwn(subs, sub) ? subs[sub]!(rest) : [];
  };

/** Settings a training script takes from its launcher: the directory its checkpoints and logs land in. */
const ML_TRAIN_OUT = ["output_dir", "output-dir", "output_directory", "output-directory",
  "save_folder", "save_dir", "save-dir", "checkpoint_dir", "checkpoint-dir", "logging_dir", "log_dir", "log-dir"];

/**
 * A training launcher (`accelerate launch train.py --output_dir gen/run`,
 * `torchrun --log-dir gen/logs train.py --output_dir gen/run`): the
 * script is an operand and its own settings follow it, so the whole
 * line is scanned for the settings that name where training writes.
 * Configuring or probing the launcher (`accelerate config`,
 * `accelerate env`) writes only under the home directory or prints.
 */
const mlLauncher = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  if (/^(?:config|env|test|estimate-memory)$/.test(args[0] ?? "")) return [];
  const takes = Object.fromEntries(ML_TRAIN_OUT.map((name) => [name, 1]));
  const scan = mlScan(args, takes);
  if (mlAsking(scan)) return [];
  return mlTargets(mlNamed(scan, ...ML_TRAIN_OUT));
};

/** A `key=value` tool (xgboost, lightgbm, yolo): the settings are operands, and only the named keys write. */
const mlKeyValues = (args: string[]): Map<string, string> => {
  const scan = mlScan(args, {});
  const pairs = new Map<string, string>();
  for (const operand of scan.operands) {
    const eq = operand.indexOf("=");
    if (eq > 0) pairs.set(operand.slice(0, eq), operand.slice(eq + 1));
  }
  return pairs;
};

/** xgboost's command line: `xgboost train.conf model_out=gen/model name_pred=gen/pred.txt`; the config operand is read. */
const mlXgboost = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const pairs = mlKeyValues(args);
  return mlTargets([pairs.get("model_out"), pairs.get("name_pred"), pairs.get("dump_model")]);
};

/** lightgbm's command line: `lightgbm config=train.conf output_model=gen/model.txt`; training and predicting name a fixed default file. */
const mlLightgbm = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const pairs = mlKeyValues(args);
  const task = pairs.get("task") ?? "train";
  return mlTargets([
    pairs.get("output_model") ?? (task === "train" ? "LightGBM_model.txt" : undefined),
    pairs.get("predict_result") ?? (task === "predict" ? "LightGBM_predict_result.txt" : undefined),
  ]);
};

/**
 * Ultralytics yolo: `yolo train model=yolo11n.pt data=coco.yaml
 * project=gen name=exp1` writes `gen/exp1`, and `yolo export
 * model=gen/best.pt format=onnx` writes the model beside itself with
 * the format's extension. A run that names neither project nor
 * save_dir lands in a task directory this guard does not guess.
 */
const mlYolo = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const [sub, rest] = mlSubcommand(args);
  if (!/^(?:train|val|predict|track|benchmark|export)$/.test(sub)) return [];
  const pairs = mlKeyValues(rest);
  if (sub === "export") {
    const model = pairs.get("model"), format = pairs.get("format") ?? "onnx";
    const ext = format === "engine" ? "engine" : format === "torchscript" ? "torchscript" : format;
    return model ? mlTargets([`${mlStem(model)}.${ext}`]) : [];
  }
  if (pairs.has("save_dir")) return mlTargets([pairs.get("save_dir")]);
  const project = pairs.get("project"), name = pairs.get("name");
  return project ? mlTargets([name ? mlPlace(project, name) : project]) : [];
};

/** tesseract: `tesseract scan.png gen/scan` writes `gen/scan.txt`, a config operand names the extension instead, and `stdout` prints. */
const mlTesseract = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const scan = mlScan(args, { l: 1, oem: 1, psm: 1, c: 1, dpi: 1, "tessdata-dir": 1, "user-words": 1, "user-patterns": 1 });
  if (mlAsking(scan) || scan.flags.has("list-langs")) return [];
  const base = scan.operands[1];
  if (base === undefined || base === "stdout") return [];
  const config = scan.operands[2];
  const ext = config !== undefined && /^(?:pdf|tsv|hocr|alto|box|makebox|osd|txt)$/.test(config) ? config : "txt";
  return mlTargets([`${base}.${ext}`]);
};

/** kraken: each `-i input output` pair names the file the ocr, segment or binarize step writes. */
const mlKraken = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const scan = mlScan(args, { i: 2, d: 1, device: 1, r: 1, resize: 1, m: 1, model: 1, "model-file": 1 });
  if (mlAsking(scan)) return [];
  const pairs = mlNamed(scan, "i");
  return mlTargets(pairs.filter((_, at) => at % 2 === 1));
};

/** whisper and whisperx: the transcript lands beside the audio or in `--output_dir`, one file per `--output_format`. */
const mlWhisper = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const scan = mlScan(args, { "output_dir": 1, "output-dir": 1, "output_format": 1, "output-format": 1,
    model: 1, "model_dir": 1, language: 1, task: 1, device: 1, "compute_type": 1, "batch_size": 1,
    "initial_prompt": 1, temperature: 1, "beam_size": 1, threads: 1, f: 1 });
  if (mlAsking(scan)) return [];
  const audio = scan.operands[0];
  if (audio === undefined) return [];
  const dir = mlNamed(scan, "output_dir", "output-dir")[0];
  const format = mlNamed(scan, "output_format", "output-format")[0] ?? "all";
  const exts = format === "all" ? ["txt", "srt", "vtt", "tsv", "json"] : [format];
  return mlTargets(exts.map((ext) => mlPlace(dir, `${mlStem(mlBase(audio))}.${ext}`)));
};

/** whisper.cpp: `-of gen/out` with a format flag (`-otxt`, `-osrt`) names `gen/out.txt`; no format flag prints. */
const mlWhisperCli = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const scan = mlScan(args, { m: 1, model: 1, f: 1, file: 1, of: 1, "output-file": 1, l: 1, language: 1,
    t: 1, threads: 1, p: 1, processors: 1, d: 1, duration: 1, ot: 1, "offset-t": 1, on: 1, "offset-n": 1,
    ml: 1, "max-len": 1, prompt: 1, "carry-initial-prompt": 0, nf: 0, "no-fallback": 0, fp: 0, "font-path": 1,
    otxt: 0, osrt: 0, ovtt: 0, ocsv: 0, oj: 0, ojf: 0, olrc: 0, owts: 0, "output-txt": 0, "output-srt": 0,
    "output-vtt": 0, "output-csv": 0, "output-json": 0, "output-json-full": 0, "output-lrc": 0, "output-words": 0 });
  if (mlAsking(scan)) return [];
  const formats: [string[], string][] = [[["otxt", "output-txt"], "txt"], [["osrt", "output-srt"], "srt"],
    [["ovtt", "output-vtt"], "vtt"], [["ocsv", "output-csv"], "csv"], [["oj", "output-json"], "json"],
    [["ojf", "output-json-full"], "json"], [["olrc", "output-lrc"], "lrc"], [["owts", "output-words"], "wts"]];
  const audio = mlNamed(scan, "f", "file")[0] ?? scan.operands[0];
  const prefix = mlNamed(scan, "of", "output-file")[0] ?? (audio ? mlStem(audio) : undefined);
  if (prefix === undefined) return [];
  return mlTargets(formats.filter(([names]) => names.some((name) => scan.flags.has(name)))
    .map(([, ext]) => `${prefix}.${ext}`));
};

/** llama-quantize: `llama-quantize model.gguf gen/model-q4.gguf Q4_K_M`, or the type alone names `ggml-model-Q4_K_M.gguf`. */
const mlLlamaQuantize = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const scan = mlScan(args, { imatrix: 1, "tensor-type": 1, "tensor-type-file": 1, "override-kv": 1,
    "prune-layers": 1, "max-buffer-size": 1, "target-bpw": 1, "target-size": 1, "target-exclude": 1,
    "state-file": 0, "allow-requantize": 0, "leave-output-tensor": 0, pure: 0, "keep-split": 0,
    "include-weights": 1, "exclude-weights": 1, "output-tensor-type": 1, "token-embedding-type": 1 },
    new Set(["state-file"]));
  if (mlAsking(scan)) return [];
  const [, second] = scan.operands;
  if (second === undefined) return [];
  return /^(?:Q\d|IQ\d|F16|F32|BF16|TQ\d)/i.test(second)
    ? mlTargets([`ggml-model-${second.toUpperCase()}.gguf`]) : mlTargets([second]);
};

/** llama-gguf-split: `--split model.gguf gen/model` writes the shards under that prefix, `--merge shard1 shard2 gen/model.gguf` writes its last operand. */
const mlGgufSplit = (args: string[]): string[] => {
  if (mlAskingFirst(args)) return [];
  const scan = mlScan(args, { "split-max-size": 1, "split-max-tensors": 1, split: 0, merge: 0 });
  if (mlAsking(scan)) return [];
  if (scan.flags.has("merge")) return mlTargets([scan.operands.at(-1)]);
  return mlTargets([scan.operands[1]]);
};

/** dvc: `dvc add gen/data.csv` writes `gen/data.csv.dvc`, `dvc repro` writes `dvc.lock`, and a checkout's tracked names are not guessed. */
const mlDvc = mlSub({
  add: (args) => {
    const scan = mlScan(args, { f: 1, file: 1, "out": 1, o: 1, type: 1, desc: 1, "no-commit": 0, "to-remote": 0 });
    if (mlAsking(scan)) return [];
    const named = mlNamed(scan, "f", "file", "out", "o");
    return mlTargets(named.length ? named : scan.operands.map((operand) => `${operand}.dvc`));
  },
  init: mlFixed(".dvc", { subdir: 0, "no-scm": 0, force: 0, f: 0 }),
  import: mlOperand(1, { o: 1, out: 1, rev: 1, "no-download": 0, "to-remote": 0 }),
  get: (args) => {
    const scan = mlScan(args, { o: 1, out: 1, rev: 1 });
    if (mlAsking(scan)) return [];
    const named = mlNamed(scan, "o", "out")[0];
    return mlTargets([named ?? scan.operands[1] ?? (scan.operands[0] ? mlBase(scan.operands[0]) : undefined)]);
  },
  repro: mlFixed("dvc.lock", { f: 1, file: 1, "dry": 0, force: 0, "no-commit": 0, "no-lock": 0, "pull": 0, "allow-missing": 0 }),
}, { v: 0, verbose: 0, q: 0, quiet: 0, c: 1, cd: 1 });

/**
 * The machine-learning tools and the file each writes. One table, read
 * with `Object.hasOwn`, so `constructor` is no tool and `--constructor`
 * is no setting. A tool that only prints, serves a model, or writes
 * under the home directory (a hub cache, an ollama store) is silent: a
 * checkpoint, export, transcript or download directory an agent names
 * is counted, a name only the tool's config could know is not guessed.
 */
const ML_TOOLS: Record<string, (args: string[]) => string[]> = {
  // Training launchers and fine-tuning frameworks.
  accelerate: mlLauncher,
  torchrun: mlLauncher,
  deepspeed: mlLauncher,
  composer: mlLauncher,
  axolotl: mlSub({
    train: mlOption({ "output-dir": 1, "output_dir": 1, config: 1, "saves-per-epoch": 1 }, ["output-dir", "output_dir"]),
    preprocess: mlOption({ "output-dir": 1, "output_dir": 1, config: 1 }, ["output-dir", "output_dir"]),
    fetch: mlOption({ dest: 1, "output-dir": 1 }, ["dest", "output-dir"], { defaultFile: "examples" }),
    "merge-lora": mlOption({ "output-dir": 1, "output_dir": 1, config: 1, "lora-model-dir": 1 }, ["output-dir", "output_dir"]),
    "merge-sharded-fsdp-weights": mlOption({ "output-dir": 1, config: 1 }, ["output-dir"]),
    quantize: mlOption({ "output-dir": 1, config: 1 }, ["output-dir"]),
  }),
  tune: mlSub({
    run: mlOption({ "output_dir": 1, "output-dir": 1, "log_dir": 1, "log-dir": 1, config: 1,
      "checkpoint_dir": 1, device: 1, dtype: 1, seed: 1 }, ["output_dir", "output-dir", "log_dir", "log-dir"]),
    download: mlOption({ "output-dir": 1, "output_dir": 1, "ignore-patterns": -1, "hf-token": 1 },
      ["output-dir", "output_dir"]),
    cp: mlOperand(1),
  }),
  "llamafactory-cli": mlSub({
    train: mlOption({ "output_dir": 1, "output-dir": 1, "logging_dir": 1, config: 1 }, ["output_dir", "output-dir", "logging_dir"]),
    eval: mlOption({ "output_dir": 1, "output-dir": 1, config: 1 }, ["output_dir", "output-dir"]),
    predict: mlOption({ "output_dir": 1, "output-dir": 1, config: 1 }, ["output_dir", "output-dir"]),
    export: mlOption({ "export_dir": 1, "export-dir": 1, "model_name_or_path": 1, "adapter_name_or_path": 1,
      "export_size": 1, "export_quantization_bit": 1 }, ["export_dir", "export-dir"]),
  }),
  llamafactory: mlSub({
    train: mlOption({ "output_dir": 1, "output-dir": 1, "logging_dir": 1, config: 1 }, ["output_dir", "output-dir", "logging_dir"]),
    eval: mlOption({ "output_dir": 1, "output-dir": 1, config: 1 }, ["output_dir", "output-dir"]),
    predict: mlOption({ "output_dir": 1, "output-dir": 1, config: 1 }, ["output_dir", "output-dir"]),
    export: mlOption({ "export_dir": 1, "export-dir": 1, "model_name_or_path": 1, "adapter_name_or_path": 1,
      "export_size": 1, "export_quantization_bit": 1 }, ["export_dir", "export-dir"]),
  }),
  trl: mlSub({
    sft: mlOption({ "output_dir": 1, "output-dir": 1, "model_name_or_path": 1, "dataset_name": 1,
      "logging_dir": 1, "report_to": 1 }, ["output_dir", "output-dir", "logging_dir"]),
    dpo: mlOption({ "output_dir": 1, "output-dir": 1, "model_name_or_path": 1, "dataset_name": 1,
      "logging_dir": 1 }, ["output_dir", "output-dir", "logging_dir"]),
    ppo: mlOption({ "output_dir": 1, "output-dir": 1, "model_name_or_path": 1, "dataset_name": 1,
      "logging_dir": 1 }, ["output_dir", "output-dir", "logging_dir"]),
    grpo: mlOption({ "output_dir": 1, "output-dir": 1, "model_name_or_path": 1, "dataset_name": 1,
      "logging_dir": 1 }, ["output_dir", "output-dir", "logging_dir"]),
    kto: mlOption({ "output_dir": 1, "output-dir": 1, "model_name_or_path": 1, "dataset_name": 1,
      "logging_dir": 1 }, ["output_dir", "output-dir", "logging_dir"]),
    reward: mlOption({ "output_dir": 1, "output-dir": 1, "model_name_or_path": 1, "dataset_name": 1,
      "logging_dir": 1 }, ["output_dir", "output-dir", "logging_dir"]),
  }),
  litgpt: mlSub({
    pretrain: mlOption({ "out_dir": 1, "out-dir": 1, "data_dir": 1, "tokenizer_dir": 1, devices: 1,
      "num_nodes": 1, precision: 1, seed: 1 }, ["out_dir", "out-dir"]),
    finetune: mlOption({ "out_dir": 1, "out-dir": 1, "checkpoint_dir": 1, "data_dir": 1, devices: 1,
      precision: 1, seed: 1, quantize: 1 }, ["out_dir", "out-dir"]),
    download: (args) => {
      const scan = mlScan(args, { "checkpoint_dir": 1, "checkpoint-dir": 1, "model_name": 1,
        "access_token": 1, "from_checkpoint": 1 });
      if (mlAsking(scan)) return [];
      const dir = mlNamed(scan, "checkpoint_dir", "checkpoint-dir")[0] ?? "checkpoints";
      return scan.operands[0] ? mlTargets([mlPlace(dir, scan.operands[0])]) : [];
    },
    convert: mlOption({ "checkpoint_dir": 1, "checkpoint-dir": 1, "out_dir": 1, "out-dir": 1,
      "model_name": 1 }, ["out_dir", "out-dir"]),
    evaluate: mlOption({ "out_dir": 1, "out-dir": 1, "checkpoint_dir": 1, "batch_size": 1 }, ["out_dir", "out-dir"]),
    "merge_lora": mlOption({ "checkpoint_dir": 1, "lora_path": 1, "out_dir": 1, "out-dir": 1 }, ["out_dir", "out-dir"]),
  }),
  litdata: mlSub({
    optimize: mlOption({ "output-dir": 1, "output_dir": 1, "input-dir": 1, "input_dir": 1,
      "num-workers": 1, "chunk-bytes": 1 }, ["output-dir", "output_dir"]),
  }),
  ludwig: mlSub({
    train: mlOption({ "output_directory": 1, od: 1, "output-directory": 1, dataset: 1, config: 1,
      "experiment_name": 1, "model_name": 1, "skip_save_model": 0, "skip_save_progress": 0,
      "skip_save_log": 0, "skip_save_training_statistics": 0 }, ["output_directory", "od", "output-directory"],
      { defaultFile: "results" }),
    predict: mlOption({ "output_directory": 1, od: 1, dataset: 1, "model_path": 1, split: 1 },
      ["output_directory", "od"], { defaultFile: "results" }),
    evaluate: mlOption({ "output_directory": 1, od: 1, dataset: 1, "model_path": 1, split: 1 },
      ["output_directory", "od"], { defaultFile: "results" }),
    experiment: mlOption({ "output_directory": 1, od: 1, dataset: 1, config: 1,
      "experiment_name": 1, "model_name": 1 }, ["output_directory", "od"], { defaultFile: "results" }),
    forecast: mlOption({ "output_directory": 1, od: 1, dataset: 1, "model_path": 1 },
      ["output_directory", "od"], { defaultFile: "results" }),
    visualize: mlOption({ "output_directory": 1, od: 1, "training_statistics": -1, "model_path": 1 },
      ["output_directory", "od"], { defaultFile: "visualizations" }),
    preprocess: mlOption({ "output_directory": 1, od: 1, dataset: 1, config: 1 },
      ["output_directory", "od"], { defaultFile: "results" }),
    "render_config": mlOption({ config: 1, output: 1, o: 1 }, ["output", "o"]),
  }),
  mallet: mlSub({
    "import-dir": mlOption({ output: 1, input: 1, "keep-sequence": 0, "remove-stopwords": 0,
      "stoplist-file": 1, "token-regex": 1, encoding: 1 }, ["output"]),
    "import-file": mlOption({ output: 1, input: 1, "keep-sequence": 0, "remove-stopwords": 0,
      "stoplist-file": 1, "token-regex": 1, encoding: 1, "label": 1, "line-regex": 1 }, ["output"]),
    "import-svmlight": mlOption({ output: 1, input: 1 }, ["output"]),
    "train-classifier": mlOption({ input: 1, "output-classifier": 1, trainer: 1,
      "training-proportion": 1, "testing-proportion": 1, report: 1, "num-trials": 1 },
      ["output-classifier", "report"]),
    "train-topics": mlOption({ input: 1, "num-topics": 1, "output-state": 1, "output-topic-keys": 1,
      "output-doc-topics": 1, "inferencer-filename": 1, "diagnostics-file": 1,
      "topic-word-weights-file": 1, "evaluator-filename": 1, "word-topic-counts-file": 1,
      "num-iterations": 1, "random-seed": 1 },
      ["output-state", "output-topic-keys", "output-doc-topics", "inferencer-filename",
        "diagnostics-file", "topic-word-weights-file", "evaluator-filename", "word-topic-counts-file"]),
    "classify-file": mlOption({ input: 1, classifier: 1, output: 1, encoding: 1 }, ["output"]),
    "classify-dir": mlOption({ input: 1, classifier: 1, output: 1, encoding: 1 }, ["output"]),
    prune: mlOption({ input: 1, output: 1, "prune-document-frequency": 1, "prune-count": 1 }, ["output"]),
    split: mlOption({ input: 1, "training-file": 1, "testing-file": 1, "validation-file": 1,
      "training-portion": 1, "testing-portion": 1, "validation-portion": 1, "random-seed": 1 },
      ["training-file", "testing-file", "validation-file"]),
  }),
  vw: mlOption({ d: 1, data: 1, f: 1, "final_regressor": 1, i: 1, "initial_regressor": 1,
    p: 1, predictions: 1, "readable_model": 1, "invert_hash": 1, "cache_file": 1, c: 0, cache: 0,
    k: 0, "kill_cache": 0, t: 0, testonly: 0, b: 1, bit_precision: 1, l: 1, learning_rate: 1,
    passes: 1, q: 1, quadratic: 1, "holdout_off": 0, audit: 0, "random_seed": 1, "noconstant": 0,
    "l2": 1, "l1": 1, "loss_function": 1, link: 1, "initial_t": 1, "power_t": 1 },
    ["f", "final_regressor", "p", "predictions", "readable_model", "invert_hash", "cache_file"]),
  weka: mlOption({ t: 1, T: 1, l: 1, d: 1, x: 1, s: 1, p: 1, c: 1, o: 0, v: 0, i: 0, k: 0 }, ["d"]),
  xgboost: mlXgboost,
  lightgbm: mlLightgbm,
  catboost: mlSub({
    fit: mlOption({ "learn-set": 1, "test-set": 1, "model-file": 1, "train-dir": 1, iterations: 1,
      depth: 1, "learning-rate": 1, "loss-function": 1, "random-seed": 1, "column-description": 1 },
      ["model-file", "train-dir"]),
    calc: mlOption({ "model-file": 1, "input-path": 1, "output-path": 1, "column-description": 1 },
      ["output-path"]),
    "eval-metrics": mlOption({ "model-file": 1, "input-path": 1, "output-path": 1, metrics: 1 },
      ["output-path"]),
    fstr: mlOption({ "model-file": 1, "input-path": 1, "output-path": 1, "fstr-type": 1 }, ["output-path"]),
    roc: mlOption({ "model-file": 1, "input-path": 1, "output-path": 1 }, ["output-path"]),
    "metadata set": mlOption({ "model-file": 1, key: 1, value: 1 }, ["model-file"]),
  }),
  yolo: mlYolo,
  mim: mlSub({
    download: mlOption({ dest: 1, config: 1, checkpoint: 1 }, ["dest"], { defaultFile: "." }),
    train: mlOption({ "work-dir": 1, "work_dir": 1, gpus: 1, "launcher": 1, "cfg-options": -1 },
      ["work-dir", "work_dir"]),
    test: mlOption({ out: 1, checkpoint: 1, gpus: 1, "launcher": 1, "cfg-options": -1 }, ["out"]),
  }),
  spacy: mlSub({
    train: mlOption({ output: 1, o: 1, "paths.train": 1, "paths.dev": 1, gpu_id: 1 }, ["output", "o"]),
    assemble: mlOption({ output: 1, o: 1, gpu_id: 1 }, ["output", "o"]),
    package: mlOperand(1, { "code-path": 1, name: 1, version: 1, create_meta: 0, force: 0, f: 0 }),
    convert: mlOperand(1, { "file-type": 1, n: 1, "n-sents": 1, "converter": 1 }),
    evaluate: mlOption({ output: 1, o: 1, "displacy-path": 1, gpu_id: 1 }, ["output", "o", "displacy-path"]),
    "benchmark accuracy": mlOption({ output: 1, o: 1, gpu_id: 1 }, ["output", "o"]),
    "benchmark speed": mlOption({ output: 1, o: 1, gpu_id: 1 }, ["output", "o"]),
    "init fill-config": mlOperand(1),
    "init config": mlOption({ output: 1, o: 1, lang: 1, pipeline: 1, optimize: 1 }, ["output", "o"]),
  }),
  skops: mlSub({
    convert: mlOperand(1),
  }),
  // Model export, conversion and quantization.
  "optimum-cli": mlSub({
    "export onnx": mlOperand(0, { m: 1, model: 1, task: 1, opset: 1, device: 1, dtype: 1,
      optimize: 1, variant: 1, framework: 1, atol: 1, "cache_dir": 1, "library-name": 1,
      "model-kwargs": 1, "batch_size": 1, "sequence_length": 1, monolith: 0, "no-post-process": 0,
      "trust-remote-code": 0, "no-dynamic-axes": 0, "no-constant-folding": 0, slim: 0, dynamo: 0 }),
    "export tflite": mlOperand(0, { m: 1, model: 1, task: 1, device: 1, "cache_dir": 1 }),
    "export openvino": mlOperand(0, { m: 1, model: 1, task: 1, device: 1, "cache_dir": 1,
      "weight-format": 1, "library-name": 1 }),
    "export executorch": mlOperand(0, { m: 1, model: 1, task: 1, device: 1, recipe: 1, "cache_dir": 1 }),
    "onnxruntime quantize": mlOption({ "onnx_model": 1, o: 1, output: 1, "per_channel": 0,
      avx512: 0, avx512_vnni: 0, arm64: 0, "quantization-approach": 1 }, ["o", "output"]),
    "onnxruntime optimize": mlOption({ "onnx_model": 1, o: 1, output: 1, "optimization-level": 1,
      "fp16": 0 }, ["o", "output"]),
  }),
  onnxsim: mlOperand(1, { "input-shape": -1, "dynamic-input-shape": 0, "skip-optimization": 0,
    "skip-fuse-bn": 0, "check-n": 1, verbose: 0 }),
  polygraphy: mlSub({
    convert: mlOption({ o: 1, output: 1, "model-type": 1, "input-shapes": -1, fp16: 0, int8: 0,
      "calibration-cache": 1, workspace: 1 }, ["o", "output"]),
    run: mlOption({ "save-results": 1, "save-inputs": 1, "load-inputs": 1, "load-results": 1,
      "atol": 1, "rtol": 1, "trt": 0, "onnxrt": 0, "tf": 0, "input-shapes": -1 },
      ["save-results", "save-inputs"]),
    "surgeon extract": mlOption({ o: 1, output: 1, "inputs": -1, "outputs": -1 }, ["o", "output"]),
    "surgeon sanitize": mlOption({ o: 1, output: 1, "fold-constants": 0, "cleanup": 0 }, ["o", "output"]),
  }),
  "saved_model_cli": mlSub({
    convert: mlOption({ dir: 1, "output_dir": 1, "output-dir": 1, "tag_set": 1, "signature_def": 1 },
      ["output_dir", "output-dir"]),
  }),
  "tflite_convert": mlOption({ "output_file": 1, "saved_model_dir": 1, "keras_model_file": 1,
    "signature_key": 1, "tag_set": 1, "inference_type": 1, "input_arrays": 1, "output_arrays": 1 },
    ["output_file"]),
  "tf_upgrade_v2": (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, { reportfile: 1, "inplace": 0 });
    if (mlAsking(scan)) return [];
    return mlTargets([scan.flags.has("inplace") ? scan.operands[0] : scan.operands[1],
      ...mlNamed(scan, "reportfile")]);
  },
  trtexec: mlOption({ onnx: 1, "saveEngine": 1, "loadEngine": 1, "exportTimes": 1, "exportOutput": 1,
    "exportProfile": 1, "exportLayerInfo": 1, shapes: 1, "minShapes": 1, "optShapes": 1, "maxShapes": 1,
    fp16: 0, int8: 0, best: 0, "noDataTransfers": 0, "dumpProfile": 0, "dumpOutput": 0, "dumpLayerInfo": 0,
    iterations: 1, warmUp: 1, duration: 1, streams: 1, device: 1, "buildOnly": 0, "skipInference": 0 },
    ["saveEngine", "exportTimes", "exportOutput", "exportProfile", "exportLayerInfo"]),
  ovc: mlOption({ "output_model": 1, "output-model": 1, "input_model": 1, "input-model": 1,
    "compress_to_fp16": 1, "scale": 1, "mean_values": 1, "input": 1, "output": 1 },
    ["output_model", "output-model"]),
  mo: (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, { "input_model": 1, "output_dir": 1, "model_name": 1, "data_type": 1,
      "input_shape": 1, scale: 1, "mean_values": 1, "compress_to_fp16": 0, "framework": 1 });
    if (mlAsking(scan)) return [];
    const input = mlNamed(scan, "input_model")[0] ?? scan.operands[0];
    const name = mlNamed(scan, "model_name")[0] ?? (input ? mlStem(mlBase(input)) : undefined);
    const dir = mlNamed(scan, "output_dir")[0];
    return name ? mlTargets([mlPlace(dir, `${name}.xml`)]) : [];
  },
  "compile_tool": mlOption({ m: 1, model: 1, o: 1, output: 1, d: 1, device: 1, c: 1, config: 1 }, ["o", "output"]),
  coremlcompiler: mlSub({
    compile: mlOperand(1),
  }),
  tvmc: mlSub({
    compile: mlOption({ output: 1, o: 1, target: 1, "input-shapes": -1, "opt-level": 1,
      "pass-config": -1, "disabled-pass": -1, "executor": 1, "runtime": 1 }, ["output", "o"]),
    tune: mlOption({ output: 1, o: 1, target: 1, "input-shapes": -1, trials: 1, timeout: 1,
      "executor": 1, "rpc-key": 1 }, ["output", "o"]),
    run: mlOption({ output: 1, o: 1, device: 1, "print-time": 0, repeat: 1, number: 1 }, ["output", "o"]),
  }),
  onnx2ncnn: (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, {});
    if (mlAsking(scan)) return [];
    return mlTargets([scan.operands[1], scan.operands[2]]);
  },
  ncnnoptimize: (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, {});
    if (mlAsking(scan)) return [];
    return mlTargets([scan.operands[2], scan.operands[3]]);
  },
  ncnn2mem: (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, {});
    if (mlAsking(scan)) return [];
    return mlTargets([scan.operands[2], scan.operands[3]]);
  },
  MNNConvert: mlOption({ f: 1, framework: 1, "modelFile": 1, "MNNModel": 1, "bizCode": 1,
    "fp16": 0, "weightQuantBits": 1, "saveExternalData": 0 }, ["MNNModel"]),
  MNNQuant: mlOperand(1),
  paddle2onnx: mlOption({ "model_dir": 1, "model_filename": 1, "params_filename": 1, "save_file": 1,
    "opset_version": 1, "enable_onnx_checker": 1 }, ["save_file"]),
  x2paddle: mlOption({ framework: 1, model: 1, "save_dir": 1, "caffe_proto": 1, "caffe_model": 1,
    "define_input_shape": 0 }, ["save_dir"]),
  "torch-model-archiver": (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, { "model-name": 1, "serialized-file": 1, "model-file": 1,
      "handler": 1, "export-path": 1, "extra-files": -1, version: 1, runtime: 1, force: 0, f: 0 });
    if (mlAsking(scan)) return [];
    const name = mlNamed(scan, "model-name")[0];
    const dir = mlNamed(scan, "export-path")[0];
    return name ? mlTargets([mlPlace(dir, `${name}.mar`)]) : [];
  },
  "llama-quantize": mlLlamaQuantize,
  "llama-imatrix": mlOption({ m: 1, model: 1, f: 1, file: 1, o: 1, output: 1, "output-format": 1,
    "chunks": 1, "chunk-size": 1, t: 1, threads: 1, "parse-special": 0 }, ["o", "output"],
    { defaultFile: "imatrix.gguf" }),
  "llama-export-lora": mlOption({ m: 1, model: 1, lora: 1, o: 1, outfile: 1, "lora-scaled": 1 },
    ["o", "outfile"]),
  "llama-gguf-split": mlGgufSplit,
  "convert_hf_to_gguf.py": mlOption({ outfile: 1, outtype: 1, remote: 1, "model-name": 1,
    vocab_only: 0, "vocab-only": 0, verbose: 0 }, ["outfile"]),
  "convert_lora_to_gguf.py": mlOption({ outfile: 1, outtype: 1, base: 1, "base-model-id": 1, verbose: 0 },
    ["outfile"]),
  "gguf-convert-endian": mlOperand(1),
  "gguf-set-metadata": mlOperand(0),
  "gguf-new-metadata": mlOperand(1),
  "mlx_lm.convert": mlOption({ "hf-path": 1, "mlx-path": 1, quantize: 0, q: 0, "q-bits": 1,
    "q-group-size": 1, dtype: 1, "dequantize": 0 }, ["mlx-path"], { defaultFile: "mlx_model" }),
  "mlx_lm.lora": (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, { model: 1, data: 1, "adapter-path": 1, "resume-adapter-file": 1,
      iters: 1, "batch-size": 1, "learning-rate": 1, "num-layers": 1, config: 1, train: 0, test: 0 });
    if (mlAsking(scan) || !scan.flags.has("train")) return [];
    return mlTargets([mlNamed(scan, "adapter-path")[0] ?? "adapters"]);
  },
  "mlx_lm.fuse": mlOption({ model: 1, "adapter-path": 1, "save-path": 1, "de-quantize": 0 },
    ["save-path"], { defaultFile: "fused_model" }),
  "mlx_vlm.convert": mlOption({ "hf-path": 1, "mlx-path": 1, quantize: 0, q: 0, "q-bits": 1,
    "q-group-size": 1, dtype: 1, "dequantize": 0 }, ["mlx-path"], { defaultFile: "mlx_model" }),
  "whisper-cli": mlWhisperCli,
  "sd-cli": mlOption({ m: 1, model: 1, o: 1, output: 1, p: 1, prompt: 1, n: 1, "negative-prompt": 1,
    W: 1, width: 1, H: 1, height: 1, steps: 1, seed: 1, "cfg-scale": 1, "sampling-method": 1,
    "init-img": 1, strength: 1, "lora-model-dir": 1, vae: 1, clip_l: 1, clip_g: 1, t5xxl: 1 },
    ["o", "output"], { defaultFile: "output.png" }),
  kfp: mlSub({
    "dsl compile": mlOption({ py: 1, "function": 1, output: 1, o: 1, "pipeline-parameters": 1 },
      ["output", "o"]),
    "component build": (args) => {
      const scan = mlScan(args, { output: 1, o: 1, "component-file-pattern": 1, "no-push-image": 0 });
      if (mlAsking(scan)) return [];
      const named = mlNamed(scan, "output", "o")[0];
      return mlTargets([named ?? (scan.operands[0] ? mlPlace(scan.operands[0], "component.yaml") : undefined)]);
    },
  }),
  bentoml: mlSub({
    export: mlOperand(1),
  }),
  cog: mlSub({
    predict: mlOption({ o: 1, output: 1, i: -1, input: -1, "use-cog-base-image": 0 }, ["o", "output"]),
    train: mlOption({ o: 1, output: 1, i: -1, input: -1 }, ["o", "output"]),
  }),
  feast: mlSub({
    init: mlOperand(0, { t: 1, template: 1, minimal: 0 }),
  }),
  // Hub, dataset and experiment tools.
  "huggingface-cli": mlSub({
    download: mlOption({ "local-dir": 1, "cache-dir": 1, include: -1, exclude: -1, revision: 1,
      "repo-type": 1, token: 1, "max-workers": 1, force: 0 }, ["local-dir"]),
    "lfs-enable-largefiles": mlFixed(".gitattributes"),
  }, { token: 1 }),
  hf: mlSub({
    download: mlOption({ "local-dir": 1, "cache-dir": 1, include: -1, exclude: -1, revision: 1,
      "repo-type": 1, token: 1, "max-workers": 1, force: 0 }, ["local-dir"]),
    "lfs-enable-largefiles": mlFixed(".gitattributes"),
  }, { token: 1 }),
  kaggle: mlSub({
    "datasets download": mlOption({ d: 1, dataset: 1, p: 1, path: 1, unzip: 0, force: 0, quiet: 0 },
      ["p", "path"], { defaultFile: "." }),
    "competitions download": mlOption({ c: 1, competition: 1, p: 1, path: 1, force: 0, quiet: 0 },
      ["p", "path"], { defaultFile: "." }),
    "models download": mlOption({ p: 1, path: 1, force: 0, quiet: 0 }, ["p", "path"],
      { defaultFile: "." }),
    "kernels output": mlOption({ p: 1, path: 1, force: 0, quiet: 0 }, ["p", "path"],
      { defaultFile: "." }),
  }, { proxy: 1 }),
  mlflow: mlSub({
    run: mlFixed("mlruns", { "experiment-name": 1, "experiment-id": 1, P: -1, param: -1,
      "entry-point": 1, e: 1, "backend": 1, "backend-config": 1, "env-manager": 1, "run-name": 1,
      "run-id": 1, "storage-dir": 1, "docker-args": 1, "no-conda": 0, "build-image": 0 }),
    "artifacts download": mlOption({ "artifact-uri": 1, u: 1, "run-id": 1, "dst-path": 1, d: 1 },
      ["dst-path", "d"], { defaultFile: "." }),
  }, { "tracking-uri": 1 }),
  wandb: mlSub({
    init: mlFixed("wandb", { entity: 1, project: 1, mode: 1 }),
    agent: mlFixed("wandb", { count: 1, entity: 1, project: 1 }),
    "artifact get": mlOption({ root: 1, type: 1 }, ["root"], { defaultFile: "artifacts" }),
  }),
  dvc: mlDvc,
  lakectl: mlSub({
    "fs download": mlOperand(1, { parallel: 0, recursive: 0, r: 0, force: 0, f: 0 }),
  }),
  aim: mlSub({
    init: mlFixed(".aim"),
  }),
  vllm: mlSub({
    "bench serve": mlOption({ model: 1, dataset: 1, "result-dir": 1, "result-filename": 1,
      "output-json": 1, "num-prompts": 1, "request-rate": 1, host: 1, port: 1, "save-result": 0,
      "save-detailed": 0 }, ["result-dir", "output-json"]),
    "bench throughput": mlOption({ model: 1, dataset: 1, "output-json": 1, "num-prompts": 1,
      "input-len": 1, "output-len": 1 }, ["output-json"]),
    "bench latency": mlOption({ model: 1, "output-json": 1, "batch-size": 1, "input-len": 1,
      "output-len": 1 }, ["output-json"]),
  }),
  comfy: mlSub({
    "model download": (args) => {
      const scan = mlScan(args, { url: 1, "relative-path": 1, filename: 1, "set-civitai-api-token": 1,
        "set-hf-api-token": 1 });
      if (mlAsking(scan)) return [];
      const dir = mlNamed(scan, "relative-path")[0];
      const name = mlNamed(scan, "filename")[0]
        ?? (mlNamed(scan, "url")[0] ? mlBase(mlNamed(scan, "url")[0]!.split("?")[0]!) : undefined);
      return name ? mlTargets([mlPlace(dir, name)]) : mlTargets([dir]);
    },
    "node install": (args) => {
      const scan = mlScan(args, {});
      if (mlAsking(scan)) return [];
      return scan.operands[0] ? mlTargets([mlPlace("custom_nodes", scan.operands[0])]) : [];
    },
    install: mlOption({ "install-dir": 1, "fast-deps": 0, cpu: 0, nvidia: 0, amd: 0, m: 0, mac: 0 },
      ["install-dir"], { defaultFile: "ComfyUI" }),
  }),
  // OCR, document-AI and transcription tools.
  tesseract: mlTesseract,
  ocrmypdf: (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, { sidecar: 1, l: 1, language: 1, jobs: 1, j: 1, "output-type": 1,
      "rotate-pages": 0, deskew: 0, clean: 0, "force-ocr": 0, "skip-text": 0, "redo-ocr": 0,
      "tesseract-config": -1, "plugin": -1, "optimize": 1, "pdf-renderer": 1 });
    if (mlAsking(scan)) return [];
    return mlTargets([scan.operands[1], ...mlNamed(scan, "sidecar")]);
  },
  easyocr: mlOption({ l: -1, lang: -1, f: 1, file: 1, "model_storage_directory": 1,
    "user_network_directory": 1, gpu: 1, detail: 1, paragraph: 0, decoder: 1 },
    ["model_storage_directory"]),
  kraken: mlKraken,
  ketos: mlSub({
    train: mlOption({ output: 1, o: 1, format_type: 1, "format-type": 1, epochs: 1, workers: 1,
      "load": 1, resize: 1, device: 1, augment: 0 }, ["output", "o"]),
    compile: mlOption({ output: 1, o: 1, format_type: 1, "format-type": 1 }, ["output", "o"]),
  }),
  "surya_ocr": mlOption({ "output_dir": 1, "output-dir": 1, images: 1, langs: 1, "batch_size": 1 },
    ["output_dir", "output-dir"], { defaultFile: "results" }),
  "surya_detect": mlOption({ "output_dir": 1, "output-dir": 1, images: 1, "batch_size": 1 },
    ["output_dir", "output-dir"], { defaultFile: "results" }),
  "surya_layout": mlOption({ "output_dir": 1, "output-dir": 1, images: 1, "batch_size": 1 },
    ["output_dir", "output-dir"], { defaultFile: "results" }),
  "surya_recognition": mlOption({ "output_dir": 1, "output-dir": 1, images: 1, langs: 1 },
    ["output_dir", "output-dir"], { defaultFile: "results" }),
  "surya_table_recognition": mlOption({ "output_dir": 1, "output-dir": 1, images: 1 },
    ["output_dir", "output-dir"], { defaultFile: "results" }),
  marker: mlOption({ "output_dir": 1, "output-dir": 1, "workers": 1, "max_files": 1,
    "min_length": 1, "debug": 0 }, ["output_dir", "output-dir"]),
  "marker_single": mlOption({ "output_dir": 1, "output-dir": 1, "output_format": 1,
    "page_range": 1, "debug": 0 }, ["output_dir", "output-dir"]),
  docling: (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, { output: 1, o: 1, to: 1, "from": 1, "image-export-mode": 1,
      pipeline: 1, device: 1, "num-threads": 1, "pdf-backend": 1, "ocr-engine": 1, "ocr-lang": 1,
      verbose: 0, v: 0, "no-ocr": 0, "no-tables": 0 });
    if (mlAsking(scan)) return [];
    const named = mlNamed(scan, "output", "o")[0];
    if (named) return mlTargets([named]);
    const input = scan.operands[0];
    const format = mlNamed(scan, "to")[0] ?? "md";
    return input && !/^[a-z][a-z0-9+.-]*:\/\//i.test(input)
      ? mlTargets([`${mlStem(mlBase(input))}.${format}`]) : [];
  },
  "docling-tools": mlSub({
    "models download": mlOption({ "output-dir": 1, "output_dir": 1, all: 0 }, ["output-dir", "output_dir"]),
  }),
  "unstructured-ingest": (args) => {
    if (mlAskingFirst(args)) return [];
    const scan = mlScan(args, { "input-path": 1, "output-dir": 1, "output_dir": 1, "num-processes": 1,
      "recursive": 0, "partition-by-api": 0, verbose: 0 });
    if (mlAsking(scan)) return [];
    return mlTargets(mlNamed(scan, "output-dir", "output_dir"));
  },
  whisper: mlWhisper,
  whisperx: mlWhisper,
  // 3D reconstruction tools.
  "ns-train": mlOption({ "output-dir": 1, "output_dir": 1, data: 1, "experiment-name": 1,
    "timestamp": 1, "machine.seed": 1, "vis": 1 }, ["output-dir", "output_dir"], { defaultFile: "outputs" }),
  "ns-export": mlSub({
    poisson: mlOption({ "load-config": 1, "output-dir": 1, "output_dir": 1, "num-points": 1,
      "remove-outliers": 0 }, ["output-dir", "output_dir"]),
    pointcloud: mlOption({ "load-config": 1, "output-dir": 1, "output_dir": 1, "num-points": 1,
      "remove-outliers": 0 }, ["output-dir", "output_dir"]),
    tsdf: mlOption({ "load-config": 1, "output-dir": 1, "output_dir": 1 }, ["output-dir", "output_dir"]),
    "gaussian-splat": mlOption({ "load-config": 1, "output-dir": 1, "output_dir": 1 },
      ["output-dir", "output_dir"]),
    cameras: mlOption({ "load-config": 1, "output-dir": 1, "output_dir": 1 }, ["output-dir", "output_dir"]),
  }),
  "ns-render": mlSub({
    "camera-path": mlOption({ "load-config": 1, "camera-path-filename": 1, "output-path": 1,
      "output_format": 1 }, ["output-path"]),
    interpolate: mlOption({ "load-config": 1, "output-path": 1, "output_format": 1 }, ["output-path"]),
    dataset: mlOption({ "load-config": 1, "output-path": 1, "output_format": 1 }, ["output-path"]),
    spiral: mlOption({ "load-config": 1, "output-path": 1, "output_format": 1 }, ["output-path"]),
  }),
  "ns-eval": mlOption({ "load-config": 1, "output-path": 1 }, ["output-path"]),
  "ns-process-data": mlSub({
    images: mlOption({ data: 1, "output-dir": 1, "output_dir": 1, "camera-type": 1,
      "matching-method": 1, "sfm-tool": 1, verbose: 0 }, ["output-dir", "output_dir"]),
    video: mlOption({ data: 1, "output-dir": 1, "output_dir": 1, "num-frames-target": 1,
      "matching-method": 1, "sfm-tool": 1 }, ["output-dir", "output_dir"]),
    polycam: mlOption({ data: 1, "output-dir": 1, "output_dir": 1 }, ["output-dir", "output_dir"]),
    record3d: mlOption({ data: 1, "output-dir": 1, "output_dir": 1 }, ["output-dir", "output_dir"]),
  }),
  "ns-download-data": mlOption({ "save-dir": 1, "save_dir": 1, capture: 1 }, ["save-dir", "save_dir"],
    { defaultFile: "data" }),
  colmap: mlSub({
    "feature_extractor": mlOption({ "database_path": 1, "image_path": 1, "image_list_path": 1,
      "camera_model": 1, "single_camera": 1 }, ["database_path"]),
    "feature_importer": mlOption({ "database_path": 1, "image_path": 1, "import_path": 1 }, ["database_path"]),
    "exhaustive_matcher": mlOption({ "database_path": 1, "SiftMatching.use_gpu": 1 }, ["database_path"]),
    "sequential_matcher": mlOption({ "database_path": 1, "SequentialMatching.overlap": 1 }, ["database_path"]),
    "vocab_tree_matcher": mlOption({ "database_path": 1, "VocabTreeMatching.vocab_tree_path": 1 },
      ["database_path"]),
    "matches_importer": mlOption({ "database_path": 1, "match_list_path": 1, "match_type": 1 },
      ["database_path"]),
    mapper: mlOption({ "database_path": 1, "image_path": 1, "output_path": 1, "input_path": 1 },
      ["output_path"]),
    "point_triangulator": mlOption({ "database_path": 1, "image_path": 1, "input_path": 1,
      "output_path": 1 }, ["output_path"]),
    "bundle_adjuster": mlOption({ "input_path": 1, "output_path": 1 }, ["output_path"]),
    "image_undistorter": mlOption({ "image_path": 1, "input_path": 1, "output_path": 1,
      "output_type": 1, "max_image_size": 1 }, ["output_path"]),
    "patch_match_stereo": mlOption({ "workspace_path": 1, "workspace_format": 1, "PatchMatchStereo.geom_consistency": 1 },
      ["workspace_path"]),
    "stereo_fusion": mlOption({ "workspace_path": 1, "workspace_format": 1, "input_type": 1,
      "output_path": 1 }, ["output_path"]),
    "model_converter": mlOption({ "input_path": 1, "output_path": 1, "output_type": 1 }, ["output_path"]),
    "model_aligner": mlOption({ "input_path": 1, "output_path": 1, "ref_images_path": 1,
      "ref_is_gps": 1 }, ["output_path"]),
    "automatic_reconstructor": mlOption({ "workspace_path": 1, "image_path": 1, "mask_path": 1,
      "data_type": 1, quality: 1, dense: 1, sparse: 1 }, ["workspace_path"]),
    "database_creator": mlOption({ "database_path": 1 }, ["database_path"]),
  }),
  "meshroom_batch": mlOption({ input: 1, i: 1, output: 1, o: 1, cache: 1, pipeline: 1, force: 0 },
    ["output", "o"]),
  InterfaceCOLMAP: mlOption({ i: 1, "input-file": 1, o: 1, "output-file": 1, w: 1, "working-folder": 1 },
    ["o", "output-file"]),
  DensifyPointCloud: mlOption({ i: 1, "input-file": 1, o: 1, "output-file": 1, w: 1,
    "working-folder": 1, "resolution-level": 1 }, ["o", "output-file"]),
  ReconstructMesh: mlOption({ i: 1, "input-file": 1, o: 1, "output-file": 1, w: 1,
    "working-folder": 1, "smooth-factor": 1 }, ["o", "output-file"]),
  RefineMesh: mlOption({ i: 1, "input-file": 1, o: 1, "output-file": 1, w: 1, "working-folder": 1,
    iterations: 1 }, ["o", "output-file"]),
  TextureMesh: mlOption({ i: 1, "input-file": 1, o: 1, "output-file": 1, w: 1, "working-folder": 1,
    "export-type": 1 }, ["o", "output-file"]),
  // Print, serve and home-directory tools stay silent.
  tensorboard: ML_SILENT,
  ollama: ML_SILENT,
  lms: ML_SILENT,
  tritonserver: ML_SILENT,
  torchserve: ML_SILENT,
  "label-studio": ML_SILENT,
  ray: ML_SILENT,
  deepface: ML_SILENT,
  "face_recognition": ML_SILENT,
  "llama-cli": ML_SILENT,
  "llama-server": ML_SILENT,
  "llama-perplexity": ML_SILENT,
  "llama-bench": ML_SILENT,
  "llama-embedding": ML_SILENT,
  "whisper-stream": ML_SILENT,
  "sd-server": ML_SILENT,
  "gguf-dump": ML_SILENT,
  "mlx_lm.generate": ML_SILENT,
  "mlx_vlm.generate": ML_SILENT,
  "benchmark_app": ML_SILENT,
  "onnxruntime_perf_test": ML_SILENT,
};

/** The files a machine-learning tool in this segment writes, runner and all. */
function machineLearningWrites(words: string[]): string[] {
  const { words: command, extra } = mlCommand(words);
  const tool = Object.hasOwn(ML_TOOLS, command[0] ?? "") ? ML_TOOLS[command[0]!]! : undefined;
  return mlTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a machine-learning tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...machineLearningWrites(words)]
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
