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

/** One sequencing or genomics tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface BioScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * The values the current tool's scans consumed, while `bioWrites` runs it: a
 * `--help` or `--dry-run` among them is an option's value (a bcftools query
 * `-f` format, a snippy `--ref`), never the flag that writes nothing.
 */
let bioOptionValues: Set<string> | undefined;

/**
 * Scan a sequencing or genomics tool's arguments past its settings' values, so
 * `samtools sort -o gen/aln.sorted.bam gen/aln.bam`, `bcftools call -o gen/calls.vcf gen/pileup.bcf` and
 * `salmon quant -i gen/index -o gen/quant` write only what they name: `--output=gen/calls.vcf`,
 * `--output gen/calls.vcf`, `-ogen/calls.vcf` and a single-dash long option (`blastn
 * -out gen/hits.tsv`) all name the same setting, an option that takes several values takes them all (a count
 * of -1 takes every word up to the next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the tool's: bcftools' `-O` only names an
 * output *type* where its `-o` names the file, and salmon's `-i` is the index it writes under `index`
 * where it is the index it reads under `quant`. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting.
 */
function bioScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set(),
  unknownValue = false): BioScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => {
    options.set(name, [...(options.get(name) ?? []), value]);
    bioOptionValues?.add(value);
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
    if (word.startsWith("--") || (word.length > 2
      && (countOf(word.slice(1).split("=")[0]!) !== undefined || unknownValue))) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (count !== undefined) at = consume(name, count, at);
      // An operand-position tool's unknown long option is read as taking the next
      // word, so its value never shifts the operands the output is read from;
      // its known boolean options are in the table above as taking none.
      else if (unknownValue && valueLike(args[at + 1])) record(name, args[++at]!);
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
 * the tool itself: `conda run -n bio samtools sort -o gen/aln.sorted.bam gen/aln.bam`,
 * `env OMP_NUM_THREADS=4 samtools sort …`, `nice -n 10 samtools sort …`,
 * `apptainer exec img.sif samtools sort …` (the image operand is not the command),
 * `python3 spades.py -o gen/assembly`, `xvfb-run -a -e gen/xvfb.err fastqc gen/reads.fq.gz`
 * (whose own `-e` error file is a write too) and `timeout 3600 bwa index gen/ref.fa`.
 * A package script (`pnpm run align`) is not a sequencing or genomics tool.
 */
function bioCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (verb === "env") {
      at++;
      const values = new Set(["-u", "--unset", "-C", "--chdir", "-S", "--split-string"]);
      for (; words[at] !== undefined; at++) {
        const word = words[at]!;
        if (/^[A-Za-z_]\w*=/.test(word)) continue;
        if (!word.startsWith("-") || word === "-") break;
        if (word === "--") { at++; break; }
        const eq = word.indexOf("=");
        const name = eq === -1 ? word : word.slice(0, eq);
        if (eq === -1 && (values.has(name) || /^-[a-zA-Z]*[uCS]$/.test(word))) at++;
      }
      continue;
    }
    if (verb === "nice") {
      at++;
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (word === "-n" || word === "--adjustment") at++;
      }
      continue;
    }
    if (/^(?:apptainer|singularity)$/.test(verb)) {
      let next = at + 1;
      for (; words[next]?.startsWith("-"); next++) if (words[next] === "--config") next++;
      if (words[next] !== "exec") break;
      at = next + 1;
      const values = new Set(["-B", "--bind", "-H", "--home", "-W", "--workdir", "-s", "--shell",
        "--pwd", "--env", "--env-file", "--overlay", "--mount", "--network", "--network-args",
        "--hostname", "--dns", "--scratch", "--tmpdir", "--fusemount", "--security", "--add-caps",
        "--drop-caps", "--apply-cgroups", "--memory", "--memory-swap", "--memory-reservation",
        "--cpus", "--blkio-weight", "--pids-limit", "--umask", "--no-mount", "--compat"]);
      for (; words[at]?.startsWith("-"); at++) {
        const word = words[at]!;
        if (word === "--") { at++; break; }
        if (!word.includes("=") && (values.has(word) || /^-[a-zA-Z]*[BHsW]$/.test(word))) at++;
      }
      if (words[at] !== undefined) at++;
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
const bioNamed = ({ options }: BioScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a sequencing or genomics tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function bioLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const bioTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(bioLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: a subcommand form runs. */
function bioSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      const count = eq === -1 && Object.hasOwn(takes, body) ? takes[body]! : 0;
      for (let n = 1; n <= count; n++) bioOptionValues?.add(args[at + n] ?? "");
      at += count;
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === letters.length - 1) {
      for (let n = 1; n <= takes[letters[first]!]!; n++) bioOptionValues?.add(args[at + n] ?? "");
      at += takes[letters[first]!]!;
    }
  }
  return ["", []];
}

/**
 * The help or version words a command carries as flags, so it writes nothing
 * however they are spelled: a word after `--` is an operand, and a word an
 * option consumed as its value is filtered out by `bioWrites` once the tool's
 * own scan has run.
 */
const bioAsking = (args: string[]) => args.filter((word, at) =>
  (/^(?:--help|-help|--version|-version)$/.test(word) && !args.slice(0, at).includes("--"))
  || (at === 0 && /^(?:help|version)$/.test(word)));

/** The dry-run words a command carries as flags, read the same way. */
const bioDry = (args: string[]) => args.filter((word, at) =>
  /^-{1,2}dry-run$/.test(word) && !args.slice(0, at).includes("--"));

/** A file's stem: `gen/reads.fq` is `gen/reads`, and a name with no extension is itself. */
const bioStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A sequencing viewer, print-only dump or stdout stream: what a pipeline names is the pipeline's, so nothing here. */
const BIO_SILENT = () => [] as string[];

/** The values of a tool's named output options: `cutadapt -o gen/trimmed.fq.gz gen/reads.fq.gz` writes `gen/trimmed.fq.gz`, and the reads are only read. */
const bioNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => bioTargets(bioNamed(bioScan(args, takes), ...names));

/** A converter whose last operand is the file it writes and whose earlier operands it reads. */
const bioLastOperand = (takes: Record<string, number> = {}, least = 2) =>
  (args: string[]) => {
    const { operands } = bioScan(args, takes);
    return operands.length >= least ? bioTargets([operands.at(-1)]) : [];
  };

/** Place `name` in `dir` unless it already carries a path there. */
const bioPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") || name.startsWith(`${dir}/`) ? name : `${dir.replace(/\/$/, "")}/${name}`;

/**
 * samtools streams to stdout by default; only a named `-o` (or view's `-U` for the
 * alignments its filters reject, fastq's `-1`/`-2`/`-s`/`-0`, split's `-f` pattern)
 * writes a file, except the subcommands that write beside or instead of an operand:
 * `merge`'s first operand is its output, `fixmate`/`markdup` write their last
 * operand (markdup's `-f` its statistics), `index` writes the `.bai`/`.csi`/`.crai`
 * beside its alignment (or the index operand it is given), and `faidx`/`fqidx`
 * write the `.fai`/`.fqi` beside their reference — but a faidx region only prints,
 * as do flagstat, idxstats, stats and tview. `-O` only names an output *format*.
 */
function samtoolsWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  const common = { "@": 1, O: 1, "output-fmt": 1, T: 1, reference: 1, t: 1, l: 1, m: 1 };
  if (sub === "index") {
    const scan = bioScan(rest, { m: 1, "@": 1, b: 0, c: 0 });
    const [input, named] = scan.operands;
    if (input === undefined) return [];
    if (named !== undefined) return bioTargets([named]);
    const ext = scan.flags.has("c") ? ".csi" : /\.cram$/i.test(input) ? ".crai" : ".bai";
    return bioTargets([input + ext]);
  }
  if (sub === "faidx" || sub === "fqidx") {
    const { operands } = bioScan(rest, { r: 1, "region-file": 1, "@": 1, f: 0, "fai-idx": 1, "gzi-idx": 1 });
    if (operands.length !== 1) return [];
    const input = operands[0]!;
    return bioTargets(sub === "fqidx" ? [`${input}.fqi`]
      : /\.gz$/i.test(input) ? [`${input}.fai`, `${input}.gzi`] : [`${input}.fai`]);
  }
  if (sub === "merge") {
    const scan = bioScan(rest, { ...common, o: 1, b: 1, R: 1, f: 0, r: 0, c: 0, p: 0, u: 0, n: 0 });
    const named = bioNamed(scan, "o");
    if (named.length) return bioTargets(named);
    return scan.operands.length >= 2 || (scan.operands.length === 1 && scan.options.has("b"))
      ? bioTargets([scan.operands[0]]) : [];
  }
  if (sub === "fixmate" || sub === "markdup" || sub === "rmdup") {
    const scan = bioScan(rest, { ...common, f: 1, s: 0, r: 0, S: 0, d: 1, m: 0, "read-coords": 0 });
    const targets = [...bioNamed(scan, "f")];
    if (scan.operands.length >= 2) targets.unshift(scan.operands.at(-1)!);
    return bioTargets(targets);
  }
  if (sub === "fastq" || sub === "fasta") {
    return bioNamedOut({ ...common, 1: 1, 2: 1, s: 1, 0: 1, F: 1, f: 1, G: 1, rf: 1, ff: 1, n: 0, N: 0 }, "1", "2", "s", "0")(rest);
  }
  if (sub === "split") {
    return bioNamedOut({ ...common, f: 1, v: 0 }, "f")(rest);
  }
  if (/^(?:view|sort|collate|cat|addreplacerg|mpileup|depth|dict|coverage|ampliconstats|ampliconclip|consensus|import|reset)$/.test(sub)) {
    return bioNamedOut({
      ...common, o: 1, U: 1, L: 1, r: 1, R: 1, s: 1, q: 1, Q: 1, f: 1, F: 1, G: 1, a: 1, u: 1,
      "output-fmt-option": 1, b: 0, C: 0, h: 0, H: 0, c: 0, n: 0, "no-PG": 0,
    }, "o", "U")(rest);
  }
  return [];
}

/**
 * bcftools streams to stdout by default; its converting subcommands write only
 * under `-o`/`--output` (`-O` only names the output *type*), `isec` writes the
 * directory its `-p` names, `cnv` the prefix its `-o` names, and `index` writes
 * the `.csi` (or `.tbi` under `-t`) beside its VCF/BCF unless `-o` names it.
 * stats and head only print, and query's `-f` is a format string, never a file.
 */
function bcftoolsWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  const takes = {
    o: 1, output: 1, O: 1, "output-type": 1, r: 1, regions: 1, R: 1, "regions-file": 1,
    s: 1, samples: 1, S: 1, f: 1, format: 1, "apply-filters": 1, i: 1, include: 1, e: 1, exclude: 1,
    threads: 1, a: 1, annotations: 1, c: 1, columns: 1, h: 1, header: 1, m: 1, mode: 1,
    d: 1, g: 1, T: 1, "temp-dir": 1, "max-mem": 1, p: 1, prefix: 1, w: 1, write: 1,
    "fasta-ref": 1, "no-version": 0, D: 0, G: 0, u: 0, t: 0, tbi: 0, csi: 0,
  };
  if (sub === "index") {
    const scan = bioScan(rest, takes);
    const named = bioNamed(scan, "o", "output");
    if (named.length) return bioTargets(named);
    const input = scan.operands[0];
    if (input === undefined) return [];
    return bioTargets([input + (scan.flags.has("t") || scan.flags.has("tbi") ? ".tbi" : ".csi")]);
  }
  if (sub === "isec") {
    const scan = bioScan(rest, takes);
    return bioTargets([...bioNamed(scan, "o", "output"), ...bioNamed(scan, "p", "prefix")]);
  }
  if (/^(?:view|call|norm|merge|concat|annotate|filter|sort|reheader|convert|consensus|mpileup|query|cnv|roh|gtcheck)$/.test(sub)) {
    return bioNamedOut(takes, "o", "output")(rest);
  }
  return [];
}

/**
 * tabix indexes its operand when no region follows, writing the `.tbi` (or `.csi`
 * under `-C`) beside it; a region or `-l` only queries or lists. bgzip replaces
 * each operand with its `.gz` (and strips it back under `-d`), writes the `.gzi`
 * beside it under `-i`/`-r` or where `-I` names, and streams under `-c` or only
 * tests under `-t`.
 */
function tabixWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    p: 1, preset: 1, c: 1, comment: 1, s: 1, sequence: 1, b: 1, begin: 1, e: 1, end: 1,
    S: 1, "skip-lines": 1, R: 1, regions: 1, T: 1, targets: 1, "@": 1,
    l: 0, list: 0, f: 0, force: 0, C: 0, csi: 0, h: 0, "print-header": 0, u: 0, unique: 0, 0: 0,
  });
  if (scan.flags.has("l") || scan.flags.has("list") || scan.operands.length !== 1) return [];
  return bioTargets([scan.operands[0]! + (scan.flags.has("C") || scan.flags.has("csi") ? ".csi" : ".tbi")]);
}

function bgzipWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    I: 1, "index-name": 1, b: 1, s: 1, "@": 1, threads: 1, l: 1, "compression-level": 1,
    c: 0, stdout: 0, d: 0, decompress: 0, f: 0, force: 0, i: 0, index: 0, r: 0, reindex: 0,
    t: 0, test: 0, k: 0, keep: 0,
  });
  const files = scan.operands.filter((word) => !/^-\d+$/.test(word));
  const named = bioNamed(scan, "I", "index-name");
  if (scan.flags.has("t") || scan.flags.has("test")) return [];
  if (scan.flags.has("c") || scan.flags.has("stdout")) return bioTargets(named);
  const targets: string[] = [...named];
  for (const file of files) {
    if (scan.flags.has("r") || scan.flags.has("reindex")) targets.push(`${file}.gzi`);
    else if (scan.flags.has("d") || scan.flags.has("decompress")) {
      targets.push(file.replace(/\.(?:gz|bgz|bgzf)$/i, ""));
    } else {
      targets.push(`${file}.gz`);
      if (scan.flags.has("i") || scan.flags.has("index")) targets.push(`${file}.gz.gzi`);
    }
  }
  return bioTargets(targets);
}

/**
 * BWA aligns to stdout; only `index` writes, the five index files under its `-p`
 * prefix or beside the reference it reads, and `samse`/`sampe` write the SAM
 * their `-f` names. Bowtie2 and HISAT2 likewise align to stdout unless `-S`
 * names the SAM (their `--al`/`--un` mates and `--met-file` write too), and
 * their `-build` companions write the index files under the prefix operand
 * after the reference. minimap2 maps to stdout; only `-d` writes its index
 * (and `--split-prefix` its split indexes).
 */
const bwaWrites = (mem2: boolean) => (args: string[]): string[] => {
  const [sub, rest] = bioSub(args);
  if (sub === "index") {
    const scan = bioScan(rest, { p: 1, a: 1, "block-size": 1 });
    const prefix = bioNamed(scan, "p").at(-1) ?? scan.operands[0];
    if (prefix === undefined) return [];
    const exts = mem2 ? [".0123", ".amb", ".ann", ".bwt.2bit.64", ".pac"]
      : [".amb", ".ann", ".bwt", ".pac", ".sa"];
    return bioTargets(exts.map((ext) => prefix + ext));
  }
  if (sub === "samse" || sub === "sampe") {
    return bioNamedOut({ f: 1, n: 1, N: 1, r: 1 }, "f")(rest);
  }
  return [];
};

const bowtieWrites = bioNamedOut({
  S: 1, x: 1, 1: 1, 2: 1, U: 1, p: 1, threads: 1, "met-file": 1, al: 1, un: 1,
  "al-conc": 1, "un-conc": 1, "al-conc-gz": 1, "un-conc-gz": 1, "rg-id": 1, rg: 1,
  "minins": 1, "maxins": 1, seed: 1, "very-fast": 0, fast: 0, sensitive: 0,
  "very-sensitive": 0, "no-unal": 0, "no-head": 0, quiet: 0,
}, "S", "met-file", "al", "un", "al-conc", "un-conc", "al-conc-gz", "un-conc-gz");

const indexBuildWrites = (exts: string[]) => (args: string[]): string[] => {
  const scan = bioScan(args, {
    p: 1, threads: 1, seed: 1, a: 1, bmax: 1, "dcv": 1, f: 0, c: 0, r: 0, quiet: 0, "large-index": 0,
  });
  const prefix = scan.operands.at(-1);
  return scan.operands.length >= 2 && prefix !== undefined
    ? bioTargets(exts.map((ext) => prefix + ext)) : [];
};

const minimap2Writes = bioNamedOut({
  d: 1, "split-prefix": 1, x: 1, k: 1, w: 1, t: 1, threads: 1, I: 1, K: 1, m: 1, n: 1,
  "secondary-seq": 0, a: 0, c: 0, "cs": 1, "eqx": 0, L: 0, "no-long-join": 0,
}, "d", "split-prefix");

/**
 * STAR writes a directory of index files under `--genomeDir` when generating a
 * genome, and an alignment under its `--outFileNamePrefix` when aligning
 * (`Aligned.out.sam`, or the BAM its `--outSAMtype` names) beside its log;
 * `--readFilesIn` and `--genomeFastaFiles` only read, however many follow.
 */
function starWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    runMode: 1, genomeDir: 1, genomeFastaFiles: -1, sjdbGTFfile: 1, sjdbOverhang: 1,
    readFilesIn: -1, readFilesCommand: -1, outFileNamePrefix: 1, outSAMtype: -1,
    outSAMattributes: -1, outSAMmode: 1, outStd: 1, quantMode: 1, runThreadN: 1,
    limitGenomeGenerateRAM: 1, genomeLoad: 1, outTmpDir: 1, twopassMode: 1,
    outFilterMultimapNmax: 1, alignSJoverhangMin: 1, alignIntronMin: 1, outSAMmapqUnique: 1,
    outSAMunmapped: 1, outSAMstrandField: 1, genomeSAindexNbases: 1, inputBAMfile: 1,
  });
  const mode = bioNamed(scan, "runMode").at(-1);
  if (mode === "genomeGenerate") return bioTargets(bioNamed(scan, "genomeDir"));
  if (!scan.options.has("readFilesIn") && !scan.options.has("genomeDir") && mode === undefined) return [];
  const prefix = (bioNamed(scan, "outFileNamePrefix").at(-1) ?? "./").replace(/^\.\//, "");
  const targets = [`${prefix}Log.out`];
  const samType = bioNamed(scan, "outSAMtype");
  const samMode = bioNamed(scan, "outSAMmode").at(-1);
  const outStd = bioNamed(scan, "outStd").at(-1);
  if (samMode !== "None" && outStd !== "SAM") {
    targets.unshift(prefix + (samType.includes("BAM")
      ? samType.includes("SortedByCoordinate") ? "Aligned.sortedByCoord.out.bam" : "Aligned.out.bam"
      : "Aligned.out.sam"));
  }
  return bioTargets(targets);
}

/**
 * FastQC writes an HTML report and a zip beside each FASTQ it reads, or in its
 * `--outdir`. MultiQC writes its report and data directory in its `--outdir`
 * (where it runs by default), named by `--filename`. fastp writes its trimmed
 * reads where `-o`/`-O` name them and its HTML/JSON reports where `-h`/`-j`
 * name them, defaulting to `fastp.html`/`fastp.json` where it runs — its `-h`
 * is a report, never help. cutadapt streams to stdout unless `-o` (and `-p`
 * for the second mate) names the trimmed reads.
 */
function fastqcWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    o: 1, outdir: 1, t: 1, threads: 1, f: 1, format: 1, c: 1, contaminants: 1,
    a: 1, adapters: 1, l: 1, limits: 1, k: 1, kmers: 1, memory: 1, dir: 1,
    q: 0, quiet: 0, extract: 0, "noextract": 0, nogroup: 0, "java": 1,
  });
  const dir = bioNamed(scan, "o", "outdir").at(-1);
  const targets: string[] = [];
  for (const input of scan.operands) {
    const stem = input.replace(/\.(?:gz|bz2|xz)$/i, "").replace(/\.[^/.]+$/, "");
    const base = stem.split("/").at(-1)!;
    const home = dir ?? (stem.includes("/") ? stem.slice(0, stem.lastIndexOf("/")) : undefined);
    targets.push(bioPlace(home, `${base}_fastqc.html`), bioPlace(home, `${base}_fastqc.zip`));
  }
  return bioTargets(targets);
}

function multiqcWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    o: 1, outdir: 1, n: 1, filename: 1, c: 1, config: 1, t: 1, template: 1, title: 1,
    s: 1, "sample-names": 1, f: 0, force: 0, d: 0, dirs: 0, "dirs-depth": 1, interactive: 0,
  });
  const dir = bioNamed(scan, "o", "outdir").at(-1);
  const named = bioNamed(scan, "n", "filename").at(-1);
  const name = named ?? "multiqc_report";
  const html = /\.html?$/i.test(name) ? name : `${name}.html`;
  const data = named === undefined ? "multiqc_data" : `${bioStem(html)}_data`;
  return bioTargets([bioPlace(dir, html), bioPlace(dir, data)]);
}

function fastpWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    i: 1, in1: 1, I: 1, in2: 1, o: 1, out1: 1, O: 1, out2: 1, h: 1, html: 1, j: 1, json: 1,
    R: 1, report_title: 1, w: 1, thread: 1, q: 1, qualified_quality_phred: 1, u: 1,
    unqualified_percent_limit: 1, n: 1, n_base_limit: 1, l: 1, length_required: 1,
    a: 1, adapter_sequence: 1, adapter_sequence_r2: 1, unpaired1: 1, unpaired2: 1,
    failed_out: 1, overlapped_out: 1, "detect_adapter_for_pe": 0, "trim_poly_g": 0,
    "trim_poly_x": 0, "cut_front": 0, "cut_tail": 0, "cut_right": 0, "dont_overwrite": 0,
  });
  if (!scan.options.has("i") && !scan.options.has("in1")) return [];
  return bioTargets([
    ...bioNamed(scan, "o", "out1", "O", "out2", "unpaired1", "unpaired2", "failed_out", "overlapped_out"),
    bioNamed(scan, "h", "html").at(-1) ?? "fastp.html",
    bioNamed(scan, "j", "json").at(-1) ?? "fastp.json",
  ]);
}

const cutadaptWrites = bioNamedOut({
  o: 1, output: 1, p: 1, "paired-output": 1, "untrimmed-output": 1,
  "untrimmed-paired-output": 1, "too-short-output": 1, "too-long-output": 1,
  json: 1, "info-file": 1, "rest-file": 1, "wildcard-file": 1,
  a: 1, A: 1, g: 1, G: 1, b: 1, B: 1, q: 1, quality_cutoff: 1, m: 1, "minimum-length": 1,
  M: 1, "maximum-length": 1, j: 1, cores: 1, e: 1, "error-rate": 1, O: 1, overlap: 1,
  "discard-untrimmed": 0, "pair-filter": 1, "action": 1,
}, "o", "output", "p", "paired-output", "untrimmed-output", "untrimmed-paired-output",
  "too-short-output", "too-long-output", "json", "info-file", "rest-file", "wildcard-file");

/**
 * Trimmomatic's operands after `PE` are its two inputs then its four outputs
 * (or one in and one out after `SE`), the trimming steps after them writing
 * nothing; `-baseout` names the four by suffix, and `-trimlog`/`-summary` the
 * logs. Trim Galore writes each input trimmed beside it or in `--output_dir`,
 * `_val_1`/`_val_2` when `--paired`.
 */
function trimmomaticWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    threads: 1, trimlog: 1, summary: 1, basein: 1, baseout: 1, phred33: 0, phred64: 0,
    quiet: 0, validatePairs: 0, version: 0,
  }, new Set(), true);
  const [mode, ...operands] = scan.operands;
  if (mode !== "PE" && mode !== "SE") return [];
  const targets = [...bioNamed(scan, "trimlog", "summary")];
  const baseout = bioNamed(scan, "baseout").at(-1);
  if (baseout !== undefined) {
    const stem = baseout.replace(/(\.(?:fq|fastq)(?:\.gz)?)$/i, "");
    const ext = baseout.slice(stem.length);
    targets.unshift(...["_1P", "_1U", "_2P", "_2U"].map((suffix) => stem + suffix + ext));
  } else if (mode === "PE") {
    targets.unshift(...operands.slice(2, 6));
  } else if (operands.length >= 2) {
    targets.unshift(operands[1]!);
  }
  return bioTargets(targets);
}

function trimGaloreWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    o: 1, output_dir: 1, basename: 1, q: 1, quality: 1, length: 1, a: 1, adapter: 1,
    a2: 1, adapter2: 1, j: 1, cores: 1, e: 1, error_rate: 1, stringency: 1,
    paired: 0, "gzip": 0, "dont_gzip": 0, "retain_unpaired": 0, "clip_R1": 1, "clip_R2": 1,
  });
  const dir = bioNamed(scan, "o", "output_dir").at(-1);
  const basename = bioNamed(scan, "basename").at(-1);
  const paired = scan.flags.has("paired");
  const targets: string[] = [];
  scan.operands.forEach((input, at) => {
    const gz = /\.gz$/i.test(input) && !scan.flags.has("dont_gzip");
    const stem = basename ?? input.replace(/\.(?:fq|fastq)(?:\.gz)?$/i, "").split("/").at(-1)!;
    const home = dir ?? (input.includes("/") ? input.slice(0, input.lastIndexOf("/")) : undefined);
    const suffix = paired ? `_val_${at % 2 + 1}` : "_trimmed";
    targets.push(bioPlace(home, `${stem}${suffix}.fq${gz ? ".gz" : ""}`));
  });
  return bioTargets(targets);
}

/**
 * Salmon and kallisto read the index their `-i` names under `quant` but write
 * it under `index`; quantification writes the directory its `-o` names.
 * featureCounts writes its `-o` counts and their `.summary`; StringTie streams
 * its GTF unless `-o` names it (`-A` its abundance table); RSEM writes its
 * gene and isoform results under the sample-name operand last on the line.
 */
function salmonWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  const takes = {
    i: 1, index: 1, t: 1, transcripts: 1, d: 1, decoys: 1, k: 1, p: 1, threads: 1,
    l: 1, libType: 1, 1: 1, mates1: 1, 2: 1, mates2: 1, r: 1, unmatedReads: 1,
    o: 1, output: 1, g: 1, geneMap: 1, quants: -1, tgMap: 1, a: 1, alignments: 1,
    gcBias: 0, seqBias: 0, validateMappings: 0, chromium: 0, gencode: 0,
  };
  if (sub === "index") return bioNamedOut(takes, "i", "index")(rest);
  if (/^(?:quant|alevin|quantmerge)$/.test(sub)) return bioNamedOut(takes, "o", "output")(rest);
  return [];
}

function kallistoWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  const takes = {
    i: 1, index: 1, o: 1, output: 1, "output-dir": 1, b: 1, bootstrap: 1, t: 1, threads: 1,
    l: 1, "fragment-length": 1, s: 1, sd: 1, k: 1, "kmer-size": 1, x: 1, technology: 1,
    single: 0, "single-overhang": 0, fr_stranded: 0, rf_stranded: 0, plaintext: 0,
  };
  if (sub === "index") return bioNamedOut(takes, "i", "index")(rest);
  if (/^(?:quant|bus|pseudo)$/.test(sub)) return bioNamedOut(takes, "o", "output", "output-dir")(rest);
  return [];
}

function featureCountsWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    a: 1, o: 1, T: 1, t: 1, g: 1, s: 1, Q: 1, R: 1, Rpath: 1, F: 1, "minOverlap": 1,
    f: 0, O: 0, M: 0, p: 0, B: 0, P: 0, "countReadPairs": 0, fraction: 0, "donotsort": 0,
  });
  const out = bioNamed(scan, "o").at(-1);
  return out === undefined ? [] : bioTargets([out, `${out}.summary`]);
}

const stringtieWrites = bioNamedOut({
  o: 1, A: 1, G: 1, p: 1, l: 1, m: 1, c: 1, f: 1, j: 1, a: 1, M: 1, C: 1,
  e: 0, B: 0, "rf": 0, "fr": 0, "conservative": 0,
}, "o", "A", "C");

function rsemCalculateWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    p: 1, "num-threads": 1, "paired-end": 0, bowtie2: 0, star: 0, "estimate-rspd": 0,
    "append-names": 0, "output-genome-bam": 0, "sort-bam-by-coordinate": 0,
    "forward-prob": 1, seed: 1, "fragment-length-mean": 1, "fragment-length-sd": 1,
  });
  const sample = scan.operands.at(-1);
  if (scan.operands.length < 2 || sample === undefined) return [];
  const targets = [`${sample}.genes.results`, `${sample}.isoforms.results`];
  if (scan.flags.has("output-genome-bam")) targets.push(`${sample}.genome.bam`);
  return bioTargets(targets);
}

/**
 * GATK and Picard write where `-O`/`O=` names (and `-M`/`M=` their metrics),
 * reading `-I`/`I=` and `-R`/`R=`; their index tools write beside the file
 * they index when no output is named. freebayes streams its VCF unless
 * `-v`/`--vcf` names it; DeepVariant's runner writes its `--output_vcf` and
 * `--output_gvcf`; Snippy and Prokka write their callset and annotation in
 * their `--outdir` under their `--prefix`.
 */
function gatkWrites(args: string[]): string[] {
  const [tool, rest] = bioSub(args, { "java-options": 1 });
  const scan = bioScan(rest, {
    I: 1, input: 1, O: 1, output: 1, M: 1, "metrics-file": 1, R: 1, reference: 1,
    L: 1, intervals: 1, "known-sites": 1, ERC: 1, "emit-ref-confidence": 1,
    "native-pair-hmm-threads": 1, "tmp-dir": 1, "CREATE_INDEX": 1, "create-output-bam-index": 1,
  });
  const targets = [...bioNamed(scan, "O", "output", "M", "metrics-file")];
  if (!targets.length && tool === "IndexFeatureFile") {
    const input = bioNamed(scan, "I", "input").at(-1);
    if (input !== undefined) targets.push(input + (/\.gz$/i.test(input) ? ".tbi" : ".idx"));
  }
  if (!targets.length && tool === "BuildBamIndex") {
    const input = bioNamed(scan, "I", "input").at(-1);
    if (input !== undefined) targets.push(input.replace(/\.(?:bam|cram)$/i, ".bai"));
  }
  return bioTargets(targets);
}

function picardWrites(args: string[]): string[] {
  const [tool, rest] = bioSub(args);
  const targets: string[] = [];
  let input: string | undefined, createIndex = false;
  for (const word of rest) {
    const pair = /^([A-Za-z_]+)=(.+)$/.exec(word);
    if (pair) {
      const [, key, value] = pair as unknown as [string, string, string];
      if (/^(?:O|OUTPUT|M|METRICS_FILE)$/.test(key)) targets.push(value);
      else if (/^(?:I|INPUT)$/.test(key)) input = value;
      else if (key === "CREATE_INDEX" && /^true$/i.test(value)) createIndex = true;
    }
  }
  const scan = bioScan(rest.filter((word) => !/^[A-Za-z_]+=/.test(word)), {
    I: 1, INPUT: 1, O: 1, OUTPUT: 1, M: 1, METRICS_FILE: 1, R: 1, REFERENCE: 1,
    CREATE_INDEX: 1, VALIDATION_STRINGENCY: 1, TMP_DIR: 1, ASSUME_SORT_ORDER: 1,
  });
  targets.push(...bioNamed(scan, "O", "OUTPUT", "M", "METRICS_FILE"));
  input ??= bioNamed(scan, "I", "INPUT").at(-1);
  if (bioNamed(scan, "CREATE_INDEX").some((value) => /^true$/i.test(value))) createIndex = true;
  if (tool === "BuildBamIndex" && !targets.length && input !== undefined) {
    targets.push(input.replace(/\.(?:bam|cram)$/i, ".bai"));
  }
  if (createIndex && targets.length) {
    targets.push(targets[0]!.replace(/\.(?:bam|cram)$/i, ".bai"));
  }
  return bioTargets(targets);
}

const freebayesWrites = bioNamedOut({
  v: 1, vcf: 1, L: 1, trace: 1, f: 1, "fasta-reference": 1, b: 1, bam: 1, t: 1, targets: 1,
  s: 1, samples: 1, A: 1, "cnv-map": 1, "@": 1, "variant-input": 1, r: 1, region: 1,
  gvcf: 0, "gvcf-chunk": 1, "only-use-input-alleles": 0, "strict-vcf": 0, p: 1, ploidy: 1,
}, "v", "vcf", "L", "trace");

const deepVariantWrites = bioNamedOut({
  output_vcf: 1, output_gvcf: 1, reads: 1, ref: 1, model_type: 1, num_shards: 1,
  regions: 1, intermediate_results_dir: 1, sample_name: 1, logging_dir: 1,
  "make_examples_extra_args": 1, "call_variants_extra_args": 1,
}, "output_vcf", "output_gvcf");

function snippyWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    outdir: 1, ref: 1, R1: 1, R2: 1, se: 1, ctgs: 1, prefix: 1, cpus: 1, ram: 1,
    force: 0, cleanup: 0, report: 0,
  });
  const dir = bioNamed(scan, "outdir").at(-1);
  if (dir === undefined) return [];
  const prefix = bioNamed(scan, "prefix").at(-1) ?? "snps";
  return bioTargets([bioPlace(dir, `${prefix}.vcf`), bioPlace(dir, `${prefix}.consensus.fa`)]);
}

function prokkaWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    outdir: 1, prefix: 1, cpus: 1, kingdom: 1, genus: 1, species: 1, strain: 1,
    locustag: 1, product: 1, evalue: 1, force: 0, "addgenes": 0, "compliant": 0, quiet: 0,
  });
  const dir = bioNamed(scan, "outdir").at(-1);
  if (dir === undefined || !scan.operands.length) return [];
  const prefix = bioNamed(scan, "prefix").at(-1) ?? "PROKKA";
  return bioTargets([bioPlace(dir, `${prefix}.gff`), bioPlace(dir, `${prefix}.faa`)]);
}

/**
 * BLAST+ searches stream unless `-out` names the hits (`-outfmt` only names
 * their format, `-query` and `-db` only read); makeblastdb writes its database
 * files under its `-out` prefix, or the input's name. DIAMOND writes its
 * database under `-d` when making one and reads it when searching, where `-o`
 * (or `-a` for the archive) names the hits. MMseqs writes the database or
 * result operand its subcommand names, before the temporary directory.
 */
const blastWrites = bioNamedOut({
  out: 1, query: 1, db: 1, outfmt: 1, evalue: 1, num_threads: 1, max_target_seqs: 1,
  task: 1, subject: 1, taxids: 1, negative_taxids: 1, word_size: 1, gapopen: 1,
  gapextend: 1, penalty: 1, reward: 1, dust: 1, soft_masking: 1, entry: 1, entry_batch: 1,
  lcase_masking: 0, parse_deflines: 0, html: 0, info: 0, remote: 0,
}, "out");

function makeblastdbWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    in: 1, dbtype: 1, out: 1, title: 1, taxid: 1, blastdb_version: 1, max_file_sz: 1,
    parse_seqids: 0, hash_index: 0, input_type: 1,
  });
  const prefix = bioNamed(scan, "out").at(-1) ?? bioNamed(scan, "in").at(-1);
  if (prefix === undefined) return [];
  const prot = bioNamed(scan, "dbtype").at(-1) === "prot";
  return bioTargets((prot ? [".phr", ".pin", ".psq"] : [".nhr", ".nin", ".nsq"])
    .map((ext) => prefix + ext));
}

function diamondWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  const takes = {
    d: 1, db: 1, q: 1, query: 1, o: 1, out: 1, a: 1, daa: 1, f: 1, outfmt: -1, e: 1,
    evalue: 1, p: 1, threads: 1, k: 1, "max-target-seqs": 1, in: 1, taxonmap: 1,
    "ultra-sensitive": 0, sensitive: 0, "more-sensitive": 0, verbose: 0,
  };
  if (sub === "makedb") {
    const prefix = bioNamed(bioScan(rest, takes), "d", "db").at(-1);
    return prefix === undefined ? [] : bioTargets([`${prefix}.dmnd`]);
  }
  if (/^(?:blastp|blastx|view)$/.test(sub)) {
    const scan = bioScan(rest, takes);
    const targets = [...bioNamed(scan, "o", "out")];
    if (sub !== "view") targets.push(...bioNamed(scan, "a", "daa").map((name) => `${name}.daa`));
    return bioTargets(targets);
  }
  return [];
}

function mmseqsWrites(args: string[]): string[] {
  const takes = {
    threads: 1, s: 1, sensitivity: 1, e: 1, "min-seq-id": 1, c: 1, "cov-mode": 1,
    "cluster-mode": 1, "db-load-mode": 1, "format-output": 1, "alignment-mode": 1,
    "max-seqs": 1, "split-memory-limit": 1, v: 1, "search-type": 1, "format-mode": 1,
    split: 1, "split-mode": 1, "seq-id-mode": 1, "cluster-steps": 1, "kmer-per-seq": 1,
    mask: 1, "comp-bias-corr": 1, "max-accept": 1, "max-rejected": 1,
    "min-ungapped-score": 1, "gap-open": 1, "gap-extend": 1, "sub-mat": 1,
    "num-iterations": 1, "prefilter-mode": 1, "spaced-kmer-mode": 1, "createdb-mode": 1,
    gpu: 1, compressed: 1, lookup: 1, "exhaustive-search": 0, "add-self-matches": 0,
    "mask-lower-case": 0, "check-compatible": 0, "remove-tmp-files": 0,
    "write-lookup": 0, "cluster-reassign": 0,
  };
  const [sub, rest] = bioSub(args, takes);
  const at: Record<string, number> = {
    createdb: 1, search: 2, align: 2, cluster: 1, linclust: 1, "easy-search": 2,
    "easy-cluster": 1, "easy-linclust": 1, "easy-taxonomy": 2, databases: 1, taxonomy: 2,
  };
  const scan = bioScan(rest, takes, new Set(), true);
  if (sub === "convertalis" || sub === "createtsv") {
    return scan.operands.length >= 2 ? bioTargets([scan.operands.at(-1)]) : [];
  }
  const index = Object.hasOwn(at, sub) ? at[sub] : undefined;
  return index !== undefined && scan.operands.length > index
    ? bioTargets([scan.operands[index]]) : [];
}

/**
 * bedtools streams most of its interval arithmetic; only getfasta/maskfasta
 * (`-fo`) and bamtofastq (`-fq`/`-fq2`) write a named file. seqkit streams
 * unless `-o` names its output. VSEARCH's command option names the sequences
 * it reads and each `--…out`/`--centroids`/`--uc` option the file it writes.
 * CD-HIT writes its `-o` representatives and their `.clstr`; Mash writes its
 * sketch under `-o` (`.msh`) and its paste operand first; Kraken2 streams
 * unless `--output`/`--report` name files (`--db` only reads, where
 * kraken2-build writes into it); Bracken writes its `-o` abundances.
 */
function bedtoolsWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  if (sub === "getfasta" || sub === "maskfasta") {
    return bioNamedOut({ fi: 1, bed: 1, fo: 1, name: 0, s: 0, tab: 0, fullHeader: 0 }, "fo")(rest);
  }
  if (sub === "bamtofastq") {
    return bioNamedOut({ i: 1, fq: 1, fq2: 1 }, "fq", "fq2")(rest);
  }
  return [];
}

function seqkitWrites(args: string[]): string[] {
  const [, rest] = bioSub(args);
  return bioNamedOut({
    o: 1, "out-file": 1, D: 1, "dup-num-file": 1, j: 1, threads: 1, p: 1, pattern: 1,
    f: 1, "pattern-file": 1, n: 1, "seq-type": 1, r: 1, region: 1, bed: 1, s: 1,
    "rand-seed": 1, proportion: 1, "line-width": 1, w: 1, quiet: 0, "ignore-case": 0,
  }, "o", "out-file", "D", "dup-num-file")(rest);
}

const vsearchWrites = bioNamedOut({
  output: 1, uc: 1, centroids: 1, clusters: 1, alnout: 1, biomout: 1, blast6out: 1,
  mothur_shared_out: 1, msaout: 1, otutabout: 1, profile: 1, samout: 1, userout: 1,
  fastaout: 1, fastqout: 1, fastaout_discarded: 1, fastqout_discarded: 1,
  fastaout_rev: 1, fastqout_rev: 1, fastaout_discarded_rev: 1, fastqout_discarded_rev: 1,
  fastaout_notmerged_fwd: 1, fastaout_notmerged_rev: 1,
  fastqout_notmerged_fwd: 1, fastqout_notmerged_rev: 1,
  chimeras: 1, nonchimeras: 1, uchimeout: 1, matched: 1, notmatched: 1, notmatchedfq: 1,
  tabbedout: 1, log: 1, lcaout: 1,
  cluster_fast: 1, cluster_size: 1, cluster_smallmem: 1, cluster_unoise: 1,
  derep_fulllength: 1, derep_prefix: 1, derep_id: 1, fastq_filter: 1, fastx_filter: 1,
  fastq_mergepairs: 1, fastq_join: 1, fastq_convert: 1, fastx_uniques: 1,
  usearch_global: 1, search_exact: 1, sortbylength: 1, sortbysize: 1, shuffle: 1,
  uchime_ref: 1, uchime_denovo: 1, uchime2_denovo: 1, uchime3_denovo: 1,
  sintax: 1, orient: 1, fastx_getseq: 1, fastx_mask: 1, fastx_revcomp: 1,
  fastx_subsample: 1, sff_convert: 1, allpairs_global: 1, fasta2fastq: 1,
  db: 1, reverse: 1, label: 1, id: 1, threads: 1, minseqlength: 1, maxee: 1,
  sample_pct: 1, sample_size: 1, sizein: 0, sizeout: 0, qmask: 1, strand: 1,
}, "output", "uc", "centroids", "clusters", "alnout", "biomout", "blast6out",
  "mothur_shared_out", "msaout", "otutabout", "profile", "samout", "userout",
  "fastaout", "fastqout", "fastaout_discarded", "fastqout_discarded",
  "fastaout_rev", "fastqout_rev", "fastaout_discarded_rev", "fastqout_discarded_rev",
  "fastaout_notmerged_fwd", "fastaout_notmerged_rev",
  "fastqout_notmerged_fwd", "fastqout_notmerged_rev",
  "chimeras", "nonchimeras", "uchimeout", "matched", "notmatched", "notmatchedfq",
  "tabbedout", "log", "lcaout");

function cdHitWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    i: 1, o: 1, c: 1, n: 1, T: 1, M: 1, d: 1, s: 1, aL: 1, aS: 1, g: 1, r: 1, p: 1, sc: 1, sf: 1,
  });
  const out = bioNamed(scan, "o").at(-1);
  return out === undefined ? [] : bioTargets([out, `${out}.clstr`]);
}

function mashWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  if (sub === "sketch") {
    const prefix = bioNamed(bioScan(rest, {
      o: 1, k: 1, s: 1, p: 1, I: 1, m: 1, r: 0, g: 1, "min-copy": 1,
    }), "o").at(-1);
    return prefix === undefined ? [] : bioTargets([`${prefix}.msh`]);
  }
  if (sub === "paste") {
    const { operands } = bioScan(rest);
    return operands.length >= 2 ? bioTargets([`${operands[0]}.msh`]) : [];
  }
  return [];
}

const kraken2Writes = bioNamedOut({
  db: 1, output: 1, report: 1, "classified-out": 1, "unclassified-out": 1,
  threads: 1, confidence: 1, "minimum-hit-groups": 1, "minimum-base-quality": 1,
  paired: 0, "use-names": 0, "gzip-compressed": 0, "bzip2-compressed": 0, quick: 0,
  "report-zero-counts": 0, "use-mpa-style": 0, "memory-mapping": 0,
}, "output", "report", "classified-out", "unclassified-out");

function kraken2BuildWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    db: 1, threads: 1, "kmer-len": 1, "minimizer-len": 1, "minimizer-spaces": 1,
    "max-db-size": 1, "download-library": 1, "add-to-library": 1, "load-factor": 1,
    build: 0, "download-taxonomy": 0, clean: 0, "skip-maps": 0, "no-masking": 0,
  });
  const writing = scan.flags.has("build") || scan.flags.has("download-taxonomy")
    || scan.options.has("download-library") || scan.options.has("add-to-library");
  return writing ? bioTargets(bioNamed(scan, "db")) : [];
}

const brackenWrites = bioNamedOut({
  d: 1, i: 1, o: 1, w: 1, r: 1, l: 1, t: 1,
}, "o", "w");

/**
 * Assemblers write a directory or a prefix: SPAdes and Unicycler their `-o`
 * directory, MEGAHIT its `-o` (or `megahit_out` where it runs), Flye its
 * `--out-dir`, hifiasm its primary contigs under its `-o` prefix, and Canu
 * its contigs (or corrected/trimmed reads) in its `-d` directory under its
 * `-p` prefix, its `genomeSize=` setting writing nothing.
 */
const spadesWrites = bioNamedOut({
  o: 1, "pe1-1": 1, "pe1-2": 1, "pe1-s": 1, "pe2-1": 1, "pe2-2": 1, "pe2-s": 1,
  1: 1, 2: 1, s: 1, single: 1, 12: 1, k: 1, t: 1, threads: 1, m: 1, memory: 1,
  careful: 0, isolate: 0, meta: 0, rna: 0, "only-assembler": 0, "cov-cutoff": 1,
}, "o");

function megahitWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    o: 1, out: 1, 1: 1, 2: 1, r: 1, read: 1, t: 1, "num-cpu-threads": 1, m: 1,
    "min-count": 1, "k-min": 1, "k-max": 1, "k-step": 1, presets: 1, "min-contig-len": 1,
    force: 0, "continue": 0,
  });
  const named = bioNamed(scan, "o", "out");
  if (named.length) return bioTargets(named);
  return scan.options.has("1") || scan.options.has("r") || scan.options.has("read")
    ? bioTargets(["megahit_out"]) : [];
}

const flyeWrites = bioNamedOut({
  "out-dir": 1, outdir: 1, "genome-size": 1, threads: 1, iterations: 1, "min-overlap": 1,
  "nano-raw": -1, "nano-hq": -1, "nano-corr": -1, "pacbio-raw": -1, "pacbio-hifi": -1,
  "pacbio-corr": -1, subassemblies: -1, "asm-coverage": 1, meta: 0, "keep-haplotypes": 0,
}, "out-dir", "outdir");

const unicyclerWrites = bioNamedOut({
  o: 1, out: 1, 1: 1, short1: 1, 2: 1, short2: 1, s: 1, unpaired: 1, l: 1, long: 1,
  t: 1, threads: 1, mode: 1, min_fasta_length: 1, keep: 1, verbosity: 1,
}, "o", "out");

function hifiasmWrites(args: string[]): string[] {
  const prefix = bioNamed(bioScan(args, {
    o: 1, t: 1, l: 1, f: 1, s: 1, D: 1, N: 1, h1: 1, h2: 1, 1: 1, 2: 1,
    primary: 0, "write-ec": 0, "write-paf": 0,
  }), "o").at(-1);
  return prefix === undefined ? [] : bioTargets([`${prefix}.bp.p_ctg.gfa`]);
}

function canuWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    d: 1, p: 1, pacbio: -1, "pacbio-hifi": -1, nanopore: -1, corrected: -1,
    correct: 0, trim: 0, assemble: 0, "useGrid": 1,
  });
  const dir = bioNamed(scan, "d").at(-1), prefix = bioNamed(scan, "p").at(-1);
  if (dir === undefined || prefix === undefined) return [];
  const name = scan.flags.has("correct") ? `${prefix}.correctedReads.fasta.gz`
    : scan.flags.has("trim") ? `${prefix}.trimmedReads.fasta.gz` : `${prefix}.contigs.fasta`;
  return bioTargets([bioPlace(dir, name)]);
}

/**
 * Alignment and phylogeny: Clustal Omega and MUSCLE stream unless `-o`/`-output`
 * names the alignment, MAFFT and FastTree only stream, IQ-TREE writes its tree
 * and report under its `-pre` prefix (the alignment's name by default) and
 * RAxML-NG under its `--prefix`. EMBOSS writes its `-outseq`/`-outfile`, or
 * the last operand where both sequences are operands.
 */
const clustaloWrites = bioNamedOut({
  i: 1, infile: 1, o: 1, outfile: 1, outfmt: 1, threads: 1, seqtype: 1, "iter": 1,
  force: 0, "full": 0, "full-iter": 0, verbose: 0,
}, "o", "outfile");

const muscleWrites = bioNamedOut({
  align: 1, super5: 1, output: 1, in: 1, out: 1, profile: 1, threads: 1, perm: 1,
  "maxiters": 1, "diags": 0, "stable": 0, "quiet": 0,
}, "output", "out");

function iqtreeWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    s: 1, pre: 1, prefix: 1, m: 1, model: 1, B: 1, "bootstrap": 1, T: 1, threads: 1,
    seed: 1, o: 1, outgroup: 1, g: 1, "constraint-tree": 1, redo: 0, "safe": 0,
  });
  const prefix = bioNamed(scan, "pre", "prefix").at(-1) ?? bioNamed(scan, "s").at(-1);
  return prefix === undefined ? []
    : bioTargets([`${prefix}.treefile`, `${prefix}.iqtree`, `${prefix}.log`]);
}

function raxmlWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    msa: 1, prefix: 1, model: 1, threads: 1, "bs-trees": 1, seed: 1, tree: 1,
    "data-type": 1, search: 0, all: 0, bootstrap: 0, redo: 0, force: 0,
  });
  const prefix = bioNamed(scan, "prefix").at(-1) ?? bioNamed(scan, "msa").at(-1);
  return prefix === undefined ? []
    : bioTargets([`${prefix}.raxml.bestTree`, `${prefix}.raxml.log`]);
}

function embossWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    sequence: 1, asequence: 1, bsequence: 1, outseq: 1, outfile: 1, gapopen: 1,
    gapextend: 1, datafile: 1, frame: 1, table: 1, minsize: 1, maxsize: 1, find: 1,
    sformat: 1, osformat: 1, sformat1: 1, sformat2: 1, sbegin: 1, send: 1,
    sbegin1: 1, send1: 1, sbegin2: 1, send2: 1, endopen: 1, endextend: 1, aformat: 1,
    reverse: 0, auto: 0, sreverse: 0, sask: 0, stdout: 0, filter: 0, options: 0,
    debug: 0, verbose: 0, warning: 0, error: 0, fatal: 0, die: 0, brief: 0,
    nobrief: 0, endweight: 0, circular: 0, methionine: 0, clean: 0, alternative: 0,
    nocomplement: 0, noreverse: 0, tag: 0,
  }, new Set(), true);
  const named = bioNamed(scan, "outseq", "outfile");
  if (named.length) return bioTargets(named);
  return scan.operands.length >= 2 ? bioTargets([scan.operands.at(-1)]) : [];
}

/**
 * Archive and annotation downloads write where they run: fasterq-dump and
 * fastq-dump the FASTQ named for their accession in their `--outdir` (split
 * mates under `--split-files`, or where `--outfile` names), prefetch the
 * `.sra` in a directory named for its accession, CheckM2 its `--output-directory`
 * and GTDB-Tk its `--out_dir`.
 */
function sraDumpWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    O: 1, outdir: 1, o: 1, outfile: 1, e: 1, threads: 1, t: 1, temp: 1, "temp-location": 1,
    "split-files": 0, S: 0, "split-3": 0, 3: 0, "skip-technical": 0, f: 0, force: 0,
    p: 0, progress: 0, gzip: 0, bzip2: 0, "read-filter": 1, X: 1, N: 1,
  });
  const named = bioNamed(scan, "o", "outfile");
  if (named.length) return bioTargets(named);
  const accession = scan.operands.at(-1);
  if (accession === undefined) return [];
  const base = accession.split("/").at(-1)!.replace(/\.sra$/i, "");
  const dir = bioNamed(scan, "O", "outdir").at(-1);
  const split = scan.flags.has("split-files") || scan.flags.has("S");
  return bioTargets(split
    ? [bioPlace(dir, `${base}_1.fastq`), bioPlace(dir, `${base}_2.fastq`)]
    : [bioPlace(dir, `${base}.fastq`)]);
}

function prefetchWrites(args: string[]): string[] {
  const scan = bioScan(args, {
    O: 1, "output-directory": 1, "option-file": 1, "max-size": 1, "progress": 0,
    "verify": 0, "check-all": 0, "force": 0, type: 1, transport: 1,
  });
  const accession = scan.operands.at(-1);
  if (accession === undefined) return [];
  const base = accession.split("/").at(-1)!.replace(/\.sra$/i, "");
  const dir = bioNamed(scan, "O", "output-directory").at(-1);
  return bioTargets([bioPlace(dir, `${base}/${base}.sra`)]);
}

function checkm2Writes(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  if (sub !== "predict") return [];
  return bioNamedOut({
    input: 1, i: 1, "output-directory": 1, o: 1, threads: 1, t: 1,
    database_path: 1, x: 1, extension: 1, force: 0, "remove-intermediates": 0,
  }, "output-directory", "o")(rest);
}

function gtdbtkWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args);
  if (!/^(?:classify_wf|identify|align|classify|infer)$/.test(sub)) return [];
  return bioNamedOut({
    genome_dir: 1, out_dir: 1, extension: 1, x: 1, cpus: 1, pplacer_cpus: 1,
    batchfile: 1, "skip_ani_screen": 0, "full_tree": 0, debug: 0,
  }, "out_dir")(rest);
}

/**
 * The sequencing and genomics tools, in one table: each name's settings that take a value and
 * where its output goes, so a reference, index, reads file or database a command reads is never
 * mistaken for the file it writes.
 */
const BIO_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // Alignment and variant streams: stdout by default, a file only where told
  samtools: samtoolsWrites, bcftools: bcftoolsWrites, tabix: tabixWrites, bgzip: bgzipWrites,
  htsfile: BIO_SILENT,
  bwa: bwaWrites(false), "bwa-mem2": bwaWrites(true),
  bowtie2: bowtieWrites, hisat2: bowtieWrites,
  "bowtie2-build": indexBuildWrites([".1.bt2", ".2.bt2", ".3.bt2", ".4.bt2", ".rev.1.bt2", ".rev.2.bt2"]),
  "hisat2-build": indexBuildWrites([".1.ht2", ".2.ht2", ".3.ht2", ".4.ht2", ".5.ht2", ".6.ht2", ".7.ht2", ".8.ht2"]),
  "bowtie2-inspect": BIO_SILENT, star: starWrites, minimap2: minimap2Writes,
  // Read QC and trimming: reports beside the reads, trimmed reads where named
  fastqc: fastqcWrites, multiqc: multiqcWrites, fastp: fastpWrites, cutadapt: cutadaptWrites,
  trimmomatic: trimmomaticWrites, trim_galore: trimGaloreWrites,
  // Quantification: the index read under quant, written under index
  salmon: salmonWrites, kallisto: kallistoWrites, featurecounts: featureCountsWrites,
  stringtie: stringtieWrites, "rsem-calculate-expression": rsemCalculateWrites,
  "rsem-prepare-reference": bioLastOperand({ gtf: 1, "transcript-to-gene-map": 1, bowtie2: 0, star: 0 }),
  "htseq-count": BIO_SILENT,
  // Variant calling and annotation: -O/O= writes, -I/I= and -R/R= read
  gatk: gatkWrites, "gatk-package": gatkWrites, picard: picardWrites,
  freebayes: freebayesWrites, run_deepvariant: deepVariantWrites,
  snippy: snippyWrites, prokka: prokkaWrites,
  // Sequence search: -out writes, -outfmt only names the format
  blastn: blastWrites, blastp: blastWrites, blastx: blastWrites,
  tblastn: blastWrites, tblastx: blastWrites, blastdbcmd: blastWrites,
  makeblastdb: makeblastdbWrites, diamond: diamondWrites, mmseqs: mmseqsWrites,
  // Intervals, sequences and classification
  bedtools: bedtoolsWrites, seqkit: seqkitWrites, seqtk: BIO_SILENT,
  vsearch: vsearchWrites, "cd-hit": cdHitWrites, "cd-hit-est": cdHitWrites,
  mash: mashWrites, kraken2: kraken2Writes, "kraken2-build": kraken2BuildWrites,
  bracken: brackenWrites,
  // Assembly: a directory or a prefix
  spades: spadesWrites, metaspades: spadesWrites, rnaspades: spadesWrites,
  megahit: megahitWrites, flye: flyeWrites, unicycler: unicyclerWrites,
  hifiasm: hifiasmWrites, canu: canuWrites,
  // Alignment and phylogeny
  clustalo: clustaloWrites, muscle: muscleWrites, mafft: BIO_SILENT,
  iqtree: iqtreeWrites, iqtree2: iqtreeWrites, "raxml-ng": raxmlWrites,
  fasttree: BIO_SILENT, fasttreemp: BIO_SILENT,
  seqret: embossWrites, transeq: embossWrites, revseq: embossWrites,
  getorf: embossWrites, needle: embossWrites, water: embossWrites,
  // Archive downloads and genome annotation
  "fasterq-dump": sraDumpWrites, "fastq-dump": sraDumpWrites, prefetch: prefetchWrites,
  checkm2: checkm2Writes, gtdbtk: gtdbtkWrites,
});

/**
 * The file a sequencing or genomics tool writes in one segment, if it is one: a dry run, help
 * and version write nothing, a delegating runner's own log or error file counts, and a build or
 * version suffix (`samtools.exe`, `spades.py`, `trim_galore.pl`) is the tool itself.
 */
function bioWrites(words: string[]): string[] {
  const { words: command, extra } = bioCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return bioTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|pl|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  const versioned = /^(samtools|bcftools|blastn|blastp|iqtree|kraken2|bowtie2|hisat2|fastqc|multiqc)\d[\d._-]*$/.exec(verb);
  if (versioned) verb = versioned[1]!;
  const tool = Object.hasOwn(BIO_TOOLS, verb) ? BIO_TOOLS[verb] : undefined;
  if (tool === undefined) return bioTargets(extra);
  const consumed = new Set<string>();
  bioOptionValues = consumed;
  let targets: string[];
  try { targets = tool(args); } finally { bioOptionValues = undefined; }
  const flagged = [...bioAsking(args), ...bioDry(args)].some((word) => !consumed.has(word));
  return bioTargets(flagged ? extra : [...extra, ...targets]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a sequencing or genomics tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...bioWrites(words)]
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
