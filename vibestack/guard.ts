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

/** One blockchain tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface ChainScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a blockchain tool's arguments past its settings' values, so
 * `solc --bin -o gen/out Token.sol`, `forge build --out gen/out`
 * and `solana-keygen new --outfile gen/id.json` write only what they
 * name: `--out=gen/out`, `--out gen/out`, `-ogen/out` and a
 * single-dash long option all name the same setting, an option that
 * takes several values takes them all (a count of -1 takes every word
 * up to the next option), an option whose value is optional and
 * attached-only records an empty value and never swallows the operand,
 * and `--` ends the options. A letter's meaning is the tool's:
 * solc's `-o` names the output directory where cgminer's `-o` is a
 * mining-pool URL, forge's `--out` names artifacts where cast's
 * `--rpc-url` only names a node, and anchor's `-o` on `idl fetch`
 * names the IDL file where solana's `-o` on `program dump` is no
 * option at all. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting, and a known
 * setting's value is consumed even when it spells `--help` or
 * `--dry-run`, so neither suppresses the write it merely names.
 */
function chainScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): ChainScan {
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
 * tool fetched or run by name read as the tool itself: `npx hardhat
 * compile`, `uv run brownie compile`, `python3 -m vyper -o gen/out.json
 * Token.vy`, `cargo contract build` and `cargo build-sbf
 * --sbf-out-dir gen/deploy` (cargo's subcommand says which chain tool
 * it is), `java -jar besu.jar operator generate-blockchain-config --to
 * gen/network`, `xvfb-run -a -e gen/xvfb.err forge build` (whose own
 * `-e` error file is a write too) and `timeout 60 anchor build`. A
 * package script (`pnpm run compile`) is not a chain tool.
 */
function chainCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (/^(?:vyper|brownie|ape)$/.test(rest[2])) return { words: [rest[2], ...rest.slice(3)], extra };
    return { words: rest, extra };
  }
  if (rest[0] === "cargo" && /^(?:contract|near|stylus|build-sbf|build-bpf|prove)$/.test(rest[1] ?? "")) {
    return { words: [`cargo-${rest[1]}`, ...rest.slice(2)], extra };
  }
  if (rest[0] === "java") {
    let jar = "", at2 = 1;
    for (; at2 < rest.length; at2++) {
      const word = rest[at2]!;
      if (word === "-jar") { jar = rest[at2 + 1] ?? ""; at2 += 2; break; }
      if (!word.startsWith("-")) break;
    }
    const name = path.basename(jar).toLowerCase();
    const tool = /besu/.test(name) ? "besu" : /solc/.test(name) ? "solc" : "";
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
const chainNamed = ({ options }: ChainScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a blockchain tool can be said to write: not stdout, a device such as /dev/null, a URL, or
 * a name only the shell can resolve.
 */
function chainLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target.startsWith("/dev/") || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const chainTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(chainLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function chainSubcommand(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
 * `--dry-run` consumed as a known setting's value (`forge build --skip --help --out gen/out`,
 * `solc --libraries --dry-run -o gen/out Token.sol`) is a value,
 * never a request, and does not suppress the write.
 */
const chainAsking = (scan: ChainScan) =>
  ["help", "version", "dry-run", "dryrun"].some((name) => scan.flags.has(name));

/** Whether the first word alone asks for help or a version (`forge --help`, `anchor help`). */
const chainAskingFirst = (args: string[]) =>
  /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/Token.sol` is `gen/Token`, and a name with no extension is itself. */
const chainStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A file's base name: `gen/Token.sol` is `Token.sol`. */
const chainBase = (file: string) => file.split("/").at(-1) ?? file;

/** Place `name` in `dir` unless it already carries a path there. */
const chainPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") ? name
    : `${dir.replace(/\/$/, "")}/${name.replace(/^\.\//, "")}`;

/** A blockchain tool that names no file this guard can count: it only prints, talks to a node, or writes under the home directory. */
const CHAIN_SILENT = (): string[] => [];

/**
 * The file a blockchain tool writes when an option names it, past its
 * other settings' values: `solc --bin -o gen/out Token.sol`,
 * `vyper -f abi -o gen/Token.json Token.vy` and `solana-keygen new
 * --outfile gen/id.json`. A fixed default name counts when no option
 * does (`waffle` writes `build/`), and a default derived from the
 * input counts too (`solang compile Token.sol` writes `Token.so`).
 */
const chainOption = (takes: Record<string, number>, outNames: string[], options: {
  optional?: string[]; silentFlags?: string[];
  defaultFile?: string | ((operands: string[]) => string | undefined);
  needsOperand?: boolean; extraNames?: string[];
} = {}) => (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, takes, new Set(options.optional ?? []));
  if (chainAsking(scan)) return [];
  if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
  const extra = chainNamed(scan, ...(options.extraNames ?? []));
  const rawNamed = chainNamed(scan, ...outNames);
  if (rawNamed.length) return chainTargets([...rawNamed, ...extra]);
  if (options.needsOperand && !scan.operands.length) return chainTargets(extra);
  const fallback = typeof options.defaultFile === "function"
    ? options.defaultFile(scan.operands) : options.defaultFile;
  return chainTargets([fallback, ...extra]);
};

/** The destination operand a tool writes after its inputs: `ipfs get <cid>`, `ethkey generate gen/key`. */
const chainOperand = (index: number, takes: Record<string, number> = {}, options: { silentFlags?: string[] } = {}) =>
  (args: string[]): string[] => {
    if (chainAskingFirst(args)) return [];
    const scan = chainScan(args, takes);
    if (chainAsking(scan)) return [];
    if ((options.silentFlags ?? []).some((name) => scan.flags.has(name))) return [];
    return chainTargets([scan.operands[index]]);
  };

/** A tool whose build lands in a fixed directory: `anchor build` writes `target/`, `hardhat compile` writes `artifacts/`. */
const chainFixed = (file: string, takes: Record<string, number> = {}, silentFlags: string[] = []) =>
  chainOption(takes, [], { defaultFile: file, silentFlags });

/**
 * A subcommand tool: the first operand names the subcommand (a two-word
 * name such as `idl fetch` or `move compile` wins over its first word),
 * and only the subcommands in the table write a file this guard can
 * name. Global options before the subcommand are scanned past, so
 * `solana --config gen/cli.yml program dump <id> gen/prog.so` and
 * `gaiad --home gen/node init mymoniker` read as they run.
 */
const chainSub = (subs: Record<string, (args: string[]) => string[]>, globalTakes: Record<string, number> = {}) =>
  (args: string[]): string[] => {
    if (chainAskingFirst(args)) return [];
    const [sub, rest] = chainSubcommand(args, globalTakes);
    const [next, afterNext] = chainSubcommand(rest);
    const two = `${sub} ${next}`;
    if (Object.hasOwn(subs, two)) return subs[two]!(afterNext);
    return Object.hasOwn(subs, sub) ? subs[sub]!(rest) : [];
  };

/** forge: build, test and script write `out/` (or `--out`), a broadcast script also writes `broadcast/`, fmt rewrites its operands, and flatten, doc, snapshot and install name their files. */
const chainForge = chainSub({
  build: chainOption({ o: 1, out: 1, root: 1, contracts: 1, "cache-path": 1, "build-info-path": 1, "extra-output": 1, "extra-output-files": 1, skip: 1, "evm-version": 1, "optimizer-runs": 1, remappings: 1, "lib-paths": 1, sizes: 0, names: 0 }, ["o", "out"], { defaultFile: "out" }),
  b: chainOption({ o: 1, out: 1, root: 1, contracts: 1, "cache-path": 1, skip: 1 }, ["o", "out"], { defaultFile: "out" }),
  test: chainOption({ o: 1, out: 1, root: 1, contracts: 1, "cache-path": 1, "match-test": 1, "match-contract": 1, "match-path": 1, "fork-url": 1, "fork-block-number": 1, "gas-report": 0, "fail-fast": 0 }, ["o", "out"], { defaultFile: "out" }),
  t: chainOption({ o: 1, out: 1, root: 1, "match-test": 1, "fork-url": 1 }, ["o", "out"], { defaultFile: "out" }),
  script: (args) => {
    const scan = chainScan(args, { o: 1, out: 1, root: 1, contracts: 1, "cache-path": 1, "rpc-url": 1, "private-key": 1, sender: 1, account: 1, sig: 1, tc: 1, "target-contract": 1, "chain-id": 1, "gas-limit": 1, broadcast: 0, resume: 0, verify: 0, "slow": 0 });
    if (chainAsking(scan)) return [];
    const named = chainTargets(chainNamed(scan, "o", "out"));
    return chainTargets([...(named.length ? named : ["out"]), ...(scan.flags.has("broadcast") || scan.flags.has("resume") ? ["broadcast"] : [])]);
  },
  coverage: (args) => {
    const scan = chainScan(args, { o: 1, out: 1, root: 1, report: 1, "match-test": 1, "fork-url": 1, "report-file": 1 });
    if (chainAsking(scan)) return [];
    const named = chainTargets(chainNamed(scan, "o", "out", "report-file"));
    const lcov = chainNamed(scan, "report").some((value) => value.includes("lcov")) && !chainNamed(scan, "report-file").length;
    return chainTargets([...(named.length ? named : ["out"]), ...(lcov ? ["lcov.info"] : [])]);
  },
  doc: chainOption({ o: 1, out: 1, root: 1, "serve-port": 1, serve: 0 }, ["o", "out"], { defaultFile: "docs" }),
  flatten: chainOption({ o: 1, output: 1, root: 1 }, ["o", "output"]),
  snapshot: chainOption({ snap: 1, root: 1, "match-test": 1, "fork-url": 1, check: 0, diff: 0 }, ["snap"], { defaultFile: ".gas-snapshot", silentFlags: ["check", "diff"] }),
  init: (args) => {
    const scan = chainScan(args, { template: 1, branch: 1, "no-commit": 0, force: 0 });
    return chainAsking(scan) ? [] : chainTargets([scan.operands[0] ?? "foundry.toml"]);
  },
  install: (args) => {
    const scan = chainScan(args, { root: 1, branch: 1, tag: 1, "no-commit": 0, "no-git": 0 });
    if (chainAsking(scan)) return [];
    return chainTargets(scan.operands.length
      ? scan.operands.map((repo) => `lib/${chainBase(repo.replace(/@.*$/, ""))}`) : ["lib"]);
  },
  update: chainFixed("lib", { root: 1 }),
  fmt: (args) => {
    const scan = chainScan(args, { root: 1, check: 0, "raw": 0 });
    if (chainAsking(scan) || scan.flags.has("check")) return [];
    return chainTargets(scan.operands.length ? scan.operands : ["src"]);
  },
});

/** cast: only `wallet new <path>` names a local file; sends, calls and encodings print or talk to a node. */
const chainCast = chainSub({
  "wallet new": chainOperand(0, { password: 1, "unsafe-password": 1 }),
});

/** anvil: a local node writes only the state, config or socket file it is told to. */
const chainAnvil = chainOption(
  { "dump-state": 1, state: 1, "config-out": 1, ipc: 1, "load-state": 1, "fork-url": 1, "fork-block-number": 1, port: 1, host: 1, "chain-id": 1, accounts: 1, balance: 1, mnemonic: 1, "derivation-path": 1, "gas-limit": 1, "block-time": 1, "prune-history": 0, silent: 0 },
  ["dump-state", "state", "config-out", "ipc"],
);

/** solc: `-o` names the output directory and no `-o` prints; `--link` rewrites its operands in place and `--standard-json` prints. */
const chainSolc = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    o: 1, "output-dir": 1, libraries: 1, "evm-version": 1, "optimize-runs": 1,
    "base-path": 1, "include-path": 1, "allow-paths": 1, "metadata-hash": 1,
    bin: 0, "bin-runtime": 0, abi: 0, asm: 0, "ast-json": 0, optimize: 0,
    overwrite: 0, link: 0, "standard-json": 0, "combined-json": 1,
  });
  if (chainAsking(scan) || scan.flags.has("standard-json")) return [];
  if (scan.flags.has("link")) return chainTargets(scan.operands);
  return chainTargets(chainNamed(scan, "o", "output-dir"));
};

/** solang: `compile` writes the program beside the source unless `-o` names a directory. */
const chainSolang = chainSub({
  compile: chainOption(
    { o: 1, output: 1, target: 1, importpath: 1, importmap: 1, "contract-version": 1, "address-length": 1, "value-length": 1, opt: 1, "generate-object-file": 0, "no-constant-folding": 0 },
    ["o", "output"],
    { defaultFile: (operands) => operands[0] ? `${chainBase(chainStem(operands[0]))}.so` : undefined, needsOperand: true },
  ),
});

/** hardhat: compile, test and run write `artifacts/`, typechain writes its types, and an Ignition deploy writes its deployment directory. */
const chainHardhat = chainSub({
  compile: chainFixed("artifacts", { config: 1, network: 1, force: 0, quiet: 0, "show-stack-traces": 0 }),
  test: chainFixed("artifacts", { config: 1, network: 1, grep: 1, bail: 0, parallel: 0 }),
  run: chainFixed("artifacts", { config: 1, network: 1, "no-compile": 0 }),
  coverage: chainFixed("coverage", { config: 1, network: 1, testfiles: 1 }),
  typechain: chainFixed("typechain-types", { config: 1, network: 1 }),
  "ignition deploy": chainFixed("ignition/deployments", { network: 1, config: 1, "deployment-id": 1, parameters: 1, verify: 0, reset: 0 }),
  init: chainOperand(0, {}),
}, { config: 1, network: 1 });

/** truffle: compile, migrate and test write `build/`; create names the file it scaffolds. */
const chainTruffle = chainSub({
  compile: chainFixed("build", { all: 0, list: 0, quiet: 0 }, ["list"]),
  migrate: chainFixed("build", { network: 1, f: 1, to: 1, reset: 0, "dry-run": 0 }),
  test: chainFixed("build", { network: 1, grep: 1, "show-events": 0 }),
  init: (args) => {
    const scan = chainScan(args, { force: 0 });
    return chainAsking(scan) ? [] : chainTargets([scan.operands[0] ?? "truffle-config.js"]);
  },
  unbox: (args) => {
    const scan = chainScan(args, { force: 0 });
    return chainAsking(scan) ? [] : chainTargets([scan.operands[1] ?? scan.operands[0] ?? "truffle-config.js"]);
  },
  "create contract": (args) => {
    const scan = chainScan(args, {});
    return chainAsking(scan) || !scan.operands[0] ? [] : chainTargets([`contracts/${scan.operands[0]}.sol`]);
  },
  "create migration": chainFixed("migrations"),
  "create test": chainFixed("test"),
}, { network: 1, config: 1 });

/** brownie and ape: compile and test write the build directory; init scaffolds the project. */
const chainBrownie = chainSub({
  compile: chainFixed("build", { all: 0 }),
  test: chainFixed("build", { network: 1, coverage: 0, gas: 0, hypothesis: 1 }),
  init: (args) => {
    const scan = chainScan(args, { force: 0 });
    return chainAsking(scan) ? [] : chainTargets([scan.operands[0] ?? "brownie-config.yaml"]);
  },
  bake: (args) => {
    const scan = chainScan(args, {});
    return chainAsking(scan) ? [] : chainTargets([scan.operands[1] ?? scan.operands[0]]);
  },
});
const chainApe = chainSub({
  compile: chainFixed(".build", { size: 0 }),
  test: chainFixed(".build", { network: 1, coverage: 0 }),
  init: chainFixed("ape-config.yaml", { force: 0 }),
});

/** geth: init and account write the named data directory; export names its file; a bare node writes its data directory. */
const chainGeth = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    datadir: 1, config: 1, keystore: 1, networkid: 1, port: 1, "http.port": 1,
    "ws.port": 1, "authrpc.port": 1, syncmode: 1, gcmode: 1, cache: 1,
    password: 1, "unlock": 1, "allow-insecure-unlock": 0, dev: 0, "dev.period": 1,
  });
  if (chainAsking(scan)) return [];
  const [sub, next] = scan.operands;
  if (/^(?:console|attach|dumpconfig|removedb|version|license|dumpgenesis|inspect)$/.test(sub ?? "")) return [];
  if (sub === "export" || sub === "export-preimages") return chainTargets([next]);
  const datadir = chainNamed(scan, "datadir", "keystore");
  if (sub === "init" || sub === "account" || sub === undefined) return chainTargets(datadir);
  return [];
};

/** besu: the operator and key exports name their destination; a running node writes its data path. */
const chainBesu = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    to: 1, "data-path": 1, "config-file": 1, "genesis-file": 1, network: 1,
    "rpc-http-port": 1, "p2p-port": 1, "key-file": 1, "node-private-key-file": 1,
  });
  if (chainAsking(scan)) return [];
  const words = scan.operands.join(" ");
  if (/^(?:operator generate-blockchain-config|operator export-account|keys export|public-key export|rlp export)/.test(words)) {
    return chainTargets(chainNamed(scan, "to"));
  }
  return scan.operands.length ? [] : chainTargets(chainNamed(scan, "data-path"));
};

/** A node binary that writes only the data directory it is named: erigon, reth, prysm, lighthouse, teku, lodestar, cardano-node, eclair, lnd, lightningd, electrs. */
const chainNode = (outNames: string[], takes: Record<string, number>, writingSubs?: RegExp) =>
  (args: string[]): string[] => {
    if (chainAskingFirst(args)) return [];
    const scan = chainScan(args, takes);
    if (chainAsking(scan)) return [];
    if (scan.operands.some((word) => /^(?:list|show|stats|info|version|help)$/.test(word))) return [];
    if (writingSubs && scan.operands.length && !writingSubs.test(scan.operands.join(" "))) return [];
    return chainTargets(chainNamed(scan, ...outNames));
  };

/** anchor: build, test and deploy write `target/`; idl fetch names its file; keys sync rewrites Anchor.toml. */
const chainAnchor = chainSub({
  build: chainFixed("target", { "tools-version": 1, arch: 1, "program-name": 1, verifiable: 0, "no-idl": 0, "skip-lint": 0 }),
  test: chainFixed("target", { "skip-build": 0, "skip-deploy": 0, "skip-local-validator": 0, validator: 1 }),
  deploy: chainFixed("target", { "program-name": 1, "program-id": 1, "provider.cluster": 1, "provider.wallet": 1 }),
  upgrade: chainFixed("target", { "program-id": 1, "provider.cluster": 1, "provider.wallet": 1 }),
  init: chainOperand(0, { javascript: 0, "no-git": 0, "test-template": 1 }),
  new: chainOperand(0, {}),
  "idl build": chainOption({ o: 1, out: 1, "out-file": 1, "program-name": 1 }, ["o", "out", "out-file"], { defaultFile: "target/idl" }),
  "idl fetch": chainOption({ o: 1, out: 1, "provider.cluster": 1 }, ["o", "out"]),
  "keys sync": chainFixed("Anchor.toml"),
  "keys new": chainFixed("target/deploy"),
  "keygen new": chainOption({ outfile: 1, o: 1, silent: 0, "no-passphrase": 0 }, ["outfile", "o"]),
  localnet: chainFixed("test-ledger", { "skip-build": 0 }),
}, { "provider.cluster": 1, "provider.wallet": 1 });

/** solana: program dump names its file and config set rewrites the named config; the rest talks to a cluster. */
const chainSolana = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    config: 1, C: 1, keypair: 1, k: 1, url: 1, u: 1, "commitment": 1,
    "output": 1, "fee-payer": 1, "with-seed": 1, "from": 1, "to": 1,
  });
  if (chainAsking(scan)) return [];
  const [sub, next] = scan.operands;
  if (sub === "program" && next === "dump") return chainTargets([scan.operands[3]]);
  if (sub === "config" && next === "set") return chainTargets(chainNamed(scan, "config", "C"));
  return [];
};

/** solana-keygen: new, recover and grind write the keypair file they name; pubkey and verify only print. */
const chainSolanaKeygen = chainSub({
  new: chainOption({ outfile: 1, o: 1, "word-count": 1, language: 1, silent: 0, "no-bip39-passphrase": 0, force: 0 }, ["outfile", "o"]),
  recover: chainOption({ outfile: 1, o: 1, silent: 0, force: 0 }, ["outfile", "o"]),
  grind: chainOption({ outfile: 1, o: 1, "starts-with": 1, "ends-with": 1, "num-threads": 1 }, ["outfile", "o"]),
});

/** sugar: launch, upload, deploy and update write the cache file; create-config writes config.json. */
const chainSugar = chainSub({
  launch: chainOption({ c: 1, config: 1, k: 1, keypair: 1, r: 1, "rpc-url": 1, cache: 1, strict: 0 }, ["cache"], { defaultFile: "sugar-cache.json" }),
  upload: chainOption({ c: 1, config: 1, k: 1, keypair: 1, r: 1, "rpc-url": 1, cache: 1 }, ["cache"], { defaultFile: "sugar-cache.json" }),
  deploy: chainOption({ c: 1, config: 1, k: 1, keypair: 1, r: 1, "rpc-url": 1, cache: 1 }, ["cache"], { defaultFile: "sugar-cache.json" }),
  update: chainOption({ c: 1, config: 1, k: 1, keypair: 1, r: 1, "rpc-url": 1, cache: 1 }, ["cache"], { defaultFile: "sugar-cache.json" }),
  "create-config": chainFixed("config.json"),
});

/** A Cosmos SDK daemon (gaiad, osmosisd, wasmd and kin): init, keys, genesis and start write the named home or keyring; queries and transactions talk to a node. */
const chainCosmos = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    home: 1, "keyring-dir": 1, "keyring-backend": 1, "chain-id": 1, node: 1,
    output: 1, "log_level": 1, "output-file": 1, "default-denom": 1,
    "staking-bond-denom": 1, overwrite: 0, recover: 0, interactive: 0,
  });
  if (chainAsking(scan)) return [];
  const words = scan.operands.join(" ");
  if (/^keys export\b/.test(words)) return chainTargets(chainNamed(scan, "output-file"));
  if (/^(?:init|start|keys add|keys import|genesis add-account|genesis gentx|genesis collect-gentxs|config set|rollback)\b/.test(words)) {
    return chainTargets(chainNamed(scan, "keyring-dir", "home"));
  }
  return [];
};

/** ignite: chain build names its binary, chain init and scaffold name what they create. */
const chainIgnite = chainSub({
  "chain build": chainOption({ o: 1, output: 1, path: 1, "clear-cache": 0, "skip-proto": 0 }, ["o", "output"]),
  "chain init": chainOperand(0, { path: 1, "no-module": 0, "address-prefix": 1 }),
  "scaffold chain": chainOperand(0, { path: 1, "no-module": 0 }),
  "scaffold module": chainFixed("x", { path: 1, dep: 1, ibc: 0 }),
  "scaffold message": chainFixed("x", { path: 1, module: 1, signer: 1, response: 1 }),
  "scaffold query": chainFixed("x", { path: 1, module: 1, response: 1 }),
  "scaffold type": chainFixed("x", { path: 1, module: 1, signer: 1, index: 1 }),
  "scaffold list": chainFixed("x", { path: 1, module: 1, signer: 1 }),
  "scaffold single": chainFixed("x", { path: 1, module: 1, signer: 1 }),
  "scaffold map": chainFixed("x", { path: 1, module: 1, signer: 1, index: 1 }),
});

/** sui: move build and test write `build/`, a publish writes Published.toml, and genesis names its config directory. */
const chainSui = chainSub({
  "move build": chainFixed("build", { path: 1, "build-env": 1, "with-unpublished-dependencies": 0 }),
  "move test": chainFixed("build", { path: 1, filter: 1, coverage: 0, gas: 0 }),
  "move new": chainOperand(0, {}),
  "client publish": chainFixed("Published.toml", { "gas-budget": 1, "skip-dependency-verification": 0, "with-unpublished-dependencies": 0 }),
  "client upgrade": chainFixed("Published.toml", { "gas-budget": 1, "upgrade-capability": 1 }),
  genesis: chainOption({ "write-config": 1, "from-config": 1, "working-dir": 1, "epoch-duration-ms": 1, force: 0 }, ["write-config"]),
}, { "client.config": 1, config: 1 });

/** aptos: move compile and test write `build/`, init writes `.aptos/`, and key generate names its file. */
const chainAptos = chainSub({
  "move compile": chainFixed("build", { "package-dir": 1, "named-addresses": 1, "dev": 0, "skip-fetch-latest-git-deps": 0 }),
  "move test": chainFixed("build", { "package-dir": 1, filter: 1, coverage: 0 }),
  "move publish": chainFixed("build", { "package-dir": 1, profile: 1, "assume-yes": 0 }),
  "move init": chainFixed("Move.toml", { name: 1, "package-dir": 1 }),
  init: chainFixed(".aptos", { profile: 1, network: 1, "assume-yes": 0, "skip-faucet": 0 }),
  "key generate": chainOption({ "output-file": 1, o: 1, "key-type": 1, "assume-yes": 0 }, ["output-file", "o"]),
  "node run-local-testnet": chainOption({ "test-dir": 1, "force-restart": 0, "assume-yes": 0 }, ["test-dir"], { defaultFile: ".aptos" }),
});

/** stellar and soroban: contract build writes `target/`, contract init names its directory, and a snapshot names its file. */
const chainStellar = chainSub({
  "contract build": chainFixed("target", { package: 1, manifest: 1, out: 1, "meta": 1 }),
  "contract init": chainOperand(0, { name: 1 }),
  "snapshot create": chainOption({ output: 1, address: 1, ledger: 1, network: 1 }, ["output"]),
});

/** scarb: build and test write `target/`, fmt rewrites its operands, and add or remove rewrites Scarb.toml. */
const chainScarb = chainSub({
  build: chainFixed("target", { package: 1, workspace: 0, release: 0, "target-dir": 1 }),
  test: chainFixed("target", { package: 1, workspace: 0, filter: 1 }),
  new: chainOperand(0, { name: 1, vcs: 1 }),
  init: chainFixed("Scarb.toml", { name: 1, vcs: 1 }),
  fmt: (args) => {
    const scan = chainScan(args, { check: 0, package: 1, workspace: 0 });
    if (chainAsking(scan) || scan.flags.has("check")) return [];
    return chainTargets(scan.operands.length ? scan.operands : ["src"]);
  },
  add: chainFixed("Scarb.toml", { dev: 0, path: 1, git: 1, branch: 1, tag: 1, rev: 1 }),
  remove: chainFixed("Scarb.toml", { dev: 0 }),
});

/** starkli: a keystore names its file and an account fetch names its output; declares and invokes talk to a node. */
const chainStarkli = chainSub({
  "signer keystore": (args) => {
    const [action, rest] = chainSubcommand(args);
    return /^(?:new|from-key)$/.test(action)
      ? chainOperand(0, { password: 1, force: 0 })(rest) : [];
  },
  "account fetch": chainOption({ output: 1, o: 1, rpc: 1, network: 1 }, ["output", "o"]),
});

/** nargo: compile, test, execute and prove write `target/`; check writes Prover.toml and codegen-verifier writes the verifier contract. */
const chainNargo = chainSub({
  compile: chainFixed("target", { program: 1, "program-dir": 1, "silence-warnings": 0 }),
  test: chainFixed("target", { "program-dir": 1, "show-output": 0 }),
  execute: chainFixed("target", { "program-dir": 1, "prover-name": 1 }),
  prove: chainFixed("target", { "program-dir": 1 }),
  new: chainOperand(0, { lib: 0, name: 1 }),
  init: chainFixed("Nargo.toml", { lib: 0, name: 1 }),
  check: chainFixed("Prover.toml", { "program-dir": 1, overwrite: 0 }),
  "codegen-verifier": chainFixed("contract", { "program-dir": 1 }),
  fmt: (args) => {
    const scan = chainScan(args, { check: 0, "program-dir": 1 });
    if (chainAsking(scan) || scan.flags.has("check")) return [];
    return chainTargets(scan.operands.length ? scan.operands : ["src"]);
  },
});

/** circom: each output flag writes its derived file in the `-o` directory; no flag only prints constraint counts. */
const chainCircom = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    o: 1, output: 1, prime: 1, O: 1, "O0": 0, "O1": 0, "O2": 0, l: 1,
    r1cs: 0, wasm: 0, sym: 0, c: 0, json: 0, inspect: 0, verbose: 0,
  });
  if (chainAsking(scan) || !scan.operands[0]) return [];
  const stem = chainBase(chainStem(scan.operands[0]));
  const dir = chainNamed(scan, "o", "output").at(-1);
  const out: string[] = [];
  if (scan.flags.has("r1cs")) out.push(chainPlace(dir, `${stem}.r1cs`));
  if (scan.flags.has("wasm")) out.push(chainPlace(dir, `${stem}_js`));
  if (scan.flags.has("sym")) out.push(chainPlace(dir, `${stem}.sym`));
  if (scan.flags.has("c")) out.push(chainPlace(dir, `${stem}_cpp`));
  if (scan.flags.has("json")) out.push(chainPlace(dir, `${stem}_constraints.json`));
  return chainTargets(out);
};

/** snarkjs: setup, contribute, export and prove name their output operand last (prove names proof and public signals); verify, info and print only read. */
const chainSnarkjs = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, { name: 1, entropy: 1, v: 0, verbose: 0 });
  if (chainAsking(scan)) return [];
  const [family, action] = scan.operands;
  if (!/^(?:powersoftau|groth16|plonk|fflonk|zkey|wtns|r1cs)$/.test(family ?? "")) return [];
  if (/^(?:verify|info|print|check)$/.test(action ?? "")) return [];
  if (action === "prove") return chainTargets(scan.operands.slice(-2));
  if (action === "beacon") return chainTargets([scan.operands[3]]);
  return chainTargets(scan.operands.slice(-1));
};

/** A Substrate node (polkadot, kusama, moonbeam and kin): it writes its base path; build-spec and key generate only print, and export-blocks names its file. */
const chainSubstrate = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    "base-path": 1, d: 1, chain: 1, port: 1, "rpc-port": 1, "ws-port": 1,
    name: 1, output: 1, o: 1, raw: 0, "disable-default-bootnode": 0, validator: 0, archive: 0,
  });
  if (chainAsking(scan)) return [];
  const sub = scan.operands[0];
  if (/^(?:build-spec|purge-chain|sign|verify|vanity|generate-node-key)$/.test(sub ?? "")) return [];
  if (sub === "key") return scan.operands[1] === "insert" ? chainTargets(chainNamed(scan, "base-path", "d")) : [];
  if (sub === "export-blocks") return chainTargets(chainNamed(scan, "output", "o"));
  if (sub === "import-blocks" || sub === "check-block" || sub === "revert") return chainTargets(chainNamed(scan, "base-path", "d"));
  return scan.operands.length ? [] : chainTargets(chainNamed(scan, "base-path", "d"));
};

/** bitcoin-cli: dumpwallet and backupwallet name their file; the rest talks to bitcoind. */
const chainBitcoinCli = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, { datadir: 1, conf: 1, rpcconnect: 1, rpcport: 1, rpcuser: 1, rpcpassword: 1, rpcwallet: 1, named: 0, stdin: 0, generate: 0 });
  if (chainAsking(scan)) return [];
  const [sub, file] = scan.operands;
  return /^(?:dumpwallet|backupwallet)$/.test(sub ?? "") ? chainTargets([file]) : [];
};

/** cardano-cli: key generation and transaction building name their files; queries only print, and a signing key named to sign is an input, never the output. */
const chainCardanoCli = (args: string[]): string[] => {
  if (chainAskingFirst(args)) return [];
  const scan = chainScan(args, {
    "out-file": 1, "out-dir": 1, "genesis-dir": 1,
    "verification-key-file": 1, "signing-key-file": 1,
    "cold-verification-key-file": 1, "cold-signing-key-file": 1,
    "operational-certificate-issue-counter-file": 1,
    "vrf-verification-key-file": 1, "vrf-signing-key-file": 1,
    "kes-verification-key-file": 1, "kes-signing-key-file": 1,
    "tx-body-file": 1, "tx-file": 1, "tx-in": 1, "tx-out": 1, "change-address": 1,
    address: 1, "payment-verification-key-file": 1, "stake-verification-key-file": 1,
    network: 1, mainnet: 0, "testnet-magic": 1, era: 1, "socket-path": 1,
  });
  if (chainAsking(scan) || scan.operands[0] === "query") return [];
  const keyGen = scan.operands.some((word) => word === "key-gen" || word.startsWith("key-gen-"));
  const names = keyGen
    ? ["verification-key-file", "signing-key-file", "cold-verification-key-file", "cold-signing-key-file",
      "operational-certificate-issue-counter-file", "vrf-verification-key-file", "vrf-signing-key-file",
      "kes-verification-key-file", "kes-signing-key-file"]
    : ["out-file", "out-dir", "genesis-dir"];
  return chainTargets(chainNamed(scan, ...names));
};

/** goal: account, wallet and node write the named data directory; clerk and app talk to algod. */
const chainGoal = chainSub({
  "account new": chainOption({ datadir: 1, d: 1 }, ["datadir", "d"]),
  "wallet new": chainOption({ datadir: 1, d: 1 }, ["datadir", "d"]),
  "node start": chainOption({ datadir: 1, d: 1 }, ["datadir", "d"]),
  "node create": chainOption({ datadir: 1, d: 1, r: 1, network: 1, template: 1 }, ["datadir", "d"]),
});

/** flow: init writes flow.json and the emulator writes its database directory. */
const chainFlow = chainSub({
  init: chainFixed("flow.json", { reset: 0, config: 1 }),
  emulator: chainOption({ dbpath: 1, port: 1, "grpc-port": 1, "rest-port": 1, "service-signing-key": 1, verbose: 0 }, ["dbpath"], { defaultFile: "flowdb" }),
});

/** ipfs: get writes the file or directory it names (the cid itself by default); add, pin and files write only the repo or MFS. */
const chainIpfs = chainSub({
  get: (args) => {
    const scan = chainScan(args, { o: 1, output: 1, a: 0, archive: 0, C: 0, compress: 0, "compression-level": 1 });
    if (chainAsking(scan) || !scan.operands[0]) return [];
    const rawNamed = chainNamed(scan, "o", "output");
    return rawNamed.length ? chainTargets(rawNamed)
      : chainTargets([chainBase(scan.operands[0].replace(/\/$/, ""))]);
  },
});

/** lotus: the daemon writes its repo and chain export names its CAR file; wallet and mpool talk to the daemon. */
const chainLotus = chainSub({
  daemon: chainOption({ repo: 1, "config": 1, "genesis": 1, "import-snapshot": 1, "bootstrap": 0 }, ["repo"]),
  "chain export": chainOperand(0, { tipset: 1, "skip-old-msgs": 0, "recent-stateroots": 1 }),
});
const chainForest = chainSub({
  "snapshot export": chainOption({ output: 1, o: 1, epoch: 1, "data-dir": 1 }, ["output", "o"]),
  daemon: chainOption({ "data-dir": 1, config: 1, "import-snapshot": 1 }, ["data-dir"]),
});

/** chia: plots create writes its final and temporary directories; keys, farm and wallet write under the home directory. */
const chainChia = chainSub({
  "plots create": chainOption(
    { d: 1, t: 1, "2": 1, k: 1, n: 1, b: 1, u: 1, r: 1, f: 1, p: 1, a: 1, e: 0, x: 0 },
    ["d", "t", "2"],
  ),
});

/**
 * Every blockchain or smart-contract tool this guard knows, by the file
 * its command line names. The defect they share is one: `shellWrites`
 * counted only redirects, `tee` and in-place edits, so `forge build`,
 * `solc --bin -o gen/out Token.sol`, `npx hardhat compile`, `anchor
 * build`, `solana-keygen new --outfile gen/id.json`, `circom
 * circuit.circom --r1cs --wasm -o gen/zk` and `bitcoind -datadir
 * gen/node` wrote into a generated tree, an evidence directory or a
 * new document's home without the guard ever seeing a write. A tool
 * that only prints, talks to a node or writes under the home
 * directory (`cast call`, `solana balance`, `spl-token mint`, a bare
 * `solc --bin Token.sol`, `snarkjs groth16 verify`) names no file
 * here and stays silent; a fixed default name (`forge`'s `out/`,
 * `anchor`'s `target/`, `hardhat`'s `artifacts/`, the test
 * validator's `test-ledger/`) is counted, and so is a derived name
 * (`circom`'s `<circuit>.r1cs`, `solang`'s `<contract>.so`).
 */
const CHAIN_TOOLS: Record<string, (args: string[]) => string[]> = {
  // EVM toolchains and compilers.
  forge: chainForge,
  cast: chainCast,
  anvil: chainAnvil,
  chisel: CHAIN_SILENT,
  foundryup: CHAIN_SILENT,
  solc: chainSolc,
  solcjs: chainOption({ o: 1, "output-dir": 1, bin: 0, abi: 0, optimize: 0, "evm-version": 1 }, ["o", "output-dir"]),
  vyper: chainOption({ o: 1, output: 1, f: 1, format: 1, "evm-version": 1, "optimize": 1, "show-gas-estimates": 0 }, ["o", "output"]),
  huffc: chainOption({ o: 1, output: 1, b: 0, r: 0, "bytecode": 0, "runtime-bytecode": 0, "alt-main": 1, "alt-constructor": 1, "evm-version": 1 }, ["o", "output"]),
  solang: chainSolang,
  resolc: chainOption({ o: 1, "output-dir": 1, bin: 0, abi: 0, optimize: 1, "evm-version": 1 }, ["o", "output-dir"]),
  zksolc: chainOption({ o: 1, "output-dir": 1, bin: 0, abi: 0, optimize: 0, "system-mode": 0 }, ["o", "output-dir"]),
  fe: chainSub({ build: chainOption({ o: 1, "output-dir": 1, overwrite: 0, "emit": 1 }, ["o", "output-dir"], { defaultFile: "output" }) }),
  tact: chainOption({ o: 1, output: 1, "with-decompilation": 0, "with-experimental": 0 }, ["o", "output"]),
  func: chainOption({ o: 1, output: 1, W: 0, P: 1 }, ["o", "output"]),
  hardhat: chainHardhat,
  truffle: chainTruffle,
  brownie: chainBrownie,
  ape: chainApe,
  waffle: chainFixed("build", { config: 1 }),
  dapp: chainSub({
    build: chainFixed("out", {}),
    test: chainFixed("out", { match: 1, verbose: 1 }),
    create: chainOperand(0, {}),
  }),
  seth: CHAIN_SILENT,
  hevm: CHAIN_SILENT,
  // Ethereum clients and validators.
  geth: chainGeth,
  clef: chainSub({
    newaccount: chainOption({ keystore: 1, "configdir": 1 }, ["keystore"]),
    init: chainOption({ configdir: 1, keystore: 1 }, ["configdir"]),
  }),
  ethkey: chainSub({ generate: chainOperand(0, {}) }),
  bootnode: chainOption({ genkey: 1, nodekey: 1, addr: 1, "writeaddress": 0, v: 1 }, ["genkey"]),
  besu: chainBesu,
  erigon: chainNode(["datadir"], { datadir: 1, config: 1, chain: 1, "http.port": 1, port: 1 }, /^(?:init|daemon)\b/),
  reth: chainNode(["datadir"], { datadir: 1, chain: 1, "http.port": 1, port: 1, config: 1 }, /^(?:init|node|stage|import|prune)\b/),
  prysm: chainNode(["wallet-dir", "datadir"], { "wallet-dir": 1, datadir: 1, "accept-terms-of-use": 0, network: 1, "execution-endpoint": 1 }),
  lighthouse: chainNode(["datadir", "output-dir"], { datadir: 1, "output-dir": 1, network: 1, "execution-endpoint": 1, port: 1 }),
  teku: chainNode(["data-path", "output-file"], { "data-path": 1, "output-file": 1, network: 1, "ee-endpoint": 1, "rest-api-port": 1 }),
  lodestar: chainNode(["dataDir", "data-dir"], { dataDir: 1, "data-dir": 1, network: 1, port: 1, "execution.urls": 1 }),
  "mev-boost": CHAIN_SILENT,
  // Solana.
  anchor: chainAnchor,
  solana: chainSolana,
  "solana-keygen": chainSolanaKeygen,
  "solana-test-validator": chainOption(
    { ledger: 1, l: 1, "account-dir": 1, mint: 1, "faucet-sol": 1, "rpc-port": 1, reset: 0, quiet: 0 },
    ["ledger", "l"], { defaultFile: "test-ledger" },
  ),
  "solana-validator": chainOption(
    { ledger: 1, accounts: 1, snapshots: 1, log: 1, "identity": 1, "vote-account": 1, "rpc-port": 1, "gossip-port": 1, "entrypoint": 1, "expected-genesis-hash": 1 },
    ["ledger", "accounts", "snapshots", "log"],
  ),
  "solana-ledger-tool": CHAIN_SILENT,
  "solana-faucet": CHAIN_SILENT,
  "spl-token": CHAIN_SILENT,
  sugar: chainSugar,
  avm: CHAIN_SILENT,
  "cargo-build-sbf": chainOption({ "sbf-out-dir": 1, "out-dir": 1, "manifest-path": 1, "tools-version": 1, arch: 1 }, ["sbf-out-dir", "out-dir"], { defaultFile: "target/deploy" }),
  "cargo-build-bpf": chainOption({ "bpf-out-dir": 1, "out-dir": 1, "manifest-path": 1 }, ["bpf-out-dir", "out-dir"], { defaultFile: "target/deploy" }),
  // Cosmos.
  ignite: chainIgnite,
  gaiad: chainCosmos,
  osmosisd: chainCosmos,
  wasmd: chainCosmos,
  junod: chainCosmos,
  starsd: chainCosmos,
  evmosd: chainCosmos,
  injectived: chainCosmos,
  seid: chainCosmos,
  "celestia-appd": chainCosmos,
  neutrond: chainCosmos,
  archwayd: chainCosmos,
  strided: chainCosmos,
  // Move, Stellar and NEAR.
  sui: chainSui,
  aptos: chainAptos,
  move: chainSub({
    build: chainFixed("build", { path: 1, "install-dir": 1, "dev": 0 }),
    test: chainFixed("build", { path: 1, filter: 1 }),
    new: chainOperand(0, { name: 1 }),
    docgen: chainFixed("doc", { path: 1 }),
  }),
  stellar: chainStellar,
  soroban: chainStellar,
  near: CHAIN_SILENT,
  "cargo-near": chainSub({
    build: chainFixed("target/near", { "manifest-path": 1, "no-abi": 0 }),
    new: chainOperand(0, {}),
  }),
  // Starknet, Cairo, Noir and zero-knowledge circuits.
  scarb: chainScarb,
  starkli: chainStarkli,
  "cairo-compile": chainOption({ output: 1, o: 1, "cairo-path": 1, "no-debug-info": 0 }, ["output", "o"]),
  "starknet-compile": chainOption({ output: 1, o: 1, "cairo-path": 1, "allowed-libfuncs-list-name": 1 }, ["output", "o"]),
  "cairo-run": chainOption(
    { program: 1, layout: 1, "trace_file": 1, "memory_file": 1, "air_public_input": 1, "air_private_input": 1, "print_output": 0, "proof_mode": 0 },
    ["trace_file", "memory_file", "air_public_input", "air_private_input"],
  ),
  nargo: chainNargo,
  circom: chainCircom,
  snarkjs: chainSnarkjs,
  "cargo-prove": chainSub({
    build: chainFixed("target", { "elf-name": 1, "docker": 0 }),
    new: chainOperand(0, {}),
  }),
  // Bitcoin and Lightning.
  bitcoind: chainOption({ datadir: 1, conf: 1, port: 1, rpcport: 1, daemon: 0, server: 0, txindex: 0, prune: 1 }, ["datadir"]),
  "bitcoin-cli": chainBitcoinCli,
  "bitcoin-tx": CHAIN_SILENT,
  "bitcoin-wallet": (args) => {
    const scan = chainScan(args, { wallet: 1, datadir: 1 });
    if (chainAsking(scan)) return [];
    return /^(?:create|salvage)$/.test(scan.operands[0] ?? "")
      ? chainTargets(chainNamed(scan, "wallet")) : [];
  },
  electrs: chainNode(["db-dir", "daemon-dir"], { "db-dir": 1, "daemon-dir": 1, network: 1, "electrum-rpc-addr": 1, "daemon-rpc-addr": 1 }),
  lnd: chainNode(["lnddir"], { lnddir: 1, configfile: 1, "bitcoin.active": 0, "bitcoin.mainnet": 0, alias: 1 }),
  lncli: chainSub({
    exportchanbackup: chainOption({ output_file: 1, "all": 0 }, ["output_file"]),
  }, { lnddir: 1, network: 1, rpcserver: 1 }),
  lightningd: chainNode(["lightning-dir", "log-file"], { "lightning-dir": 1, "log-file": 1, network: 1, alias: 1 }),
  "lightning-cli": CHAIN_SILENT,
  hsmtool: chainSub({ generatehsm: chainOperand(0, {}) }),
  eclair: chainNode(["datadir"], { datadir: 1, "server.port": 1, alias: 1 }),
  // Substrate and Polkadot.
  polkadot: chainSubstrate,
  kusama: chainSubstrate,
  moonbeam: chainSubstrate,
  acala: chainSubstrate,
  astar: chainSubstrate,
  "chain-spec-builder": chainSub({
    create: chainOption({ output: 1, o: 1, t: 1, "relay-chain": 1, "para-id": 1, runtime: 1, "chain-name": 1 }, ["output", "o"]),
  }),
  "cargo-contract": chainSub({
    build: chainFixed("target/ink", { manifest: 1, release: 0, "optimization-passes": 1 }),
    new: chainOperand(0, {}),
    test: chainFixed("target", { manifest: 1 }),
  }),
  "cargo-stylus": chainSub({
    new: chainOperand(0, {}),
    "export-abi": chainOption({ output: 1, o: 1, json: 0 }, ["output", "o"]),
  }),
  // Cardano, Algorand, Tezos and Flow.
  "cardano-cli": chainCardanoCli,
  "cardano-node": chainNode(["database-path", "socket-path"], { "database-path": 1, "socket-path": 1, config: 1, topology: 1, port: 1, host: 1 }, /^run\b/),
  goal: chainGoal,
  "tezos-client": CHAIN_SILENT,
  "octez-client": CHAIN_SILENT,
  flow: chainFlow,
  // Filecoin, IPFS, Chia and mining.
  lotus: chainLotus,
  forest: chainForest,
  "forest-cli": chainForest,
  ipfs: chainIpfs,
  chia: chainChia,
  xmrig: chainOption({ "log-file": 1, config: 1, o: 1, url: 1, u: 1, p: 1, pass: 1, "donate-level": 1 }, ["log-file"]),
  cgminer: CHAIN_SILENT,
  bfgminer: CHAIN_SILENT,
  ethminer: CHAIN_SILENT,
};

/** The files a blockchain or smart-contract tool in this segment writes, runner and all. */
function chainWrites(words: string[]): string[] {
  const { words: command, extra } = chainCommand(words);
  const tool = Object.hasOwn(CHAIN_TOOLS, command[0] ?? "") ? CHAIN_TOOLS[command[0]!]! : undefined;
  return chainTargets([...extra, ...(tool ? tool(command.slice(1)) : [])]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a blockchain or smart-contract tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...chainWrites(words)]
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
