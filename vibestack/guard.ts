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

/** One chemistry tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface ChemScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a chemistry tool's arguments past its settings' values, so `obabel gen/in.sdf -osmi -O gen/out.smi`,
 * `sander -O -i gen/md.in -o gen/md.out -r gen/md.rst` and `vina --center_x -10 --out gen/poses.pdbqt` write
 * only what they name: `--output=gen/x`, `--output gen/x`, `-ogen/x` and a single-dash long option
 * (`gmx mdrun -deffnm gen/run`, `sander -inf gen/md.info`, `ligprep -omae gen/out.mae`) all name the same
 * setting, an option that takes several values takes them all (a count of -1 takes every word up to the next
 * option), an option whose value is optional (`gmx grompp -pp`) records an empty value when none follows, and
 * `--` ends the options. A letter's meaning is the tool's: obabel's `-o` names a format where molconvert's
 * names the file, and sander's `-O` only overwrites.
 */
/**
 * How many values a named setting takes, read only from the table itself: an option spelled `--constructor`
 * or `--toString` is a flag the tool does not name, never a member inherited through the prototype.
 */
const chemTakes = (takes: Record<string, number>, name: string): number | undefined =>
  Object.hasOwn(takes, name) ? takes[name] : undefined;

function chemScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): ChemScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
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
    if (optionsEnded || word === "-" || word.startsWith("-:") || !word.startsWith("-")
      || (/^-\d/.test(word) && chemTakes(takes, word[1]!) === undefined)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || (word.length > 2 && chemTakes(takes, word.slice(1).split("=")[0]!) !== undefined)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = chemTakes(takes, name);
      if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = chemTakes(takes, letter);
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
 * the tool itself: `conda run -n chem obabel …`, `uvx --from acpype acpype …`, `python3 prepare_ligand4.py …`,
 * `java -jar opsin.jar …`, and the HPC launchers these codes are usually run under (`mpirun -np 4 vasp_std`,
 * `srun -n 8 pmemd.cuda …`, whose own `-o` log is a write too). A package script (`pnpm run chem`) is not a
 * chemistry tool.
 */
function chemCommand(words: string[]): { words: string[]; extra: string[] } {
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
    if (/^(?:mpirun|mpiexec|srun|jsrun|aprun|ibrun)$/.test(verb)) {
      const values: Record<string, number> = {
        np: 1, n: 1, N: 1, c: 1, host: 1, hostfile: 1, "map-by": 1, "bind-to": 1, mca: 2, x: 1, env: 2,
        wdir: 1, cwd: 1, "output-filename": 1, t: 1, time: 1, p: 1, partition: 1, A: 1, account: 1,
        J: 1, "job-name": 1, gres: 1, mem: 1, "cpus-per-task": 1, ntasks: 1, nodes: 1, o: 1, output: 1,
        e: 1, error: 1, i: 1, input: 1, a: 1, g: 1, d: 1, cpu_bind: 1, distribution: 1, hint: 1,
        "ntasks-per-node": 1, "gpus-per-task": 1, "gres-flags": 1, qos: 1, reservation: 1, constraint: 1,
      };
      at++;
      for (; at < words.length; at++) {
        const word = words[at]!;
        if (!word.startsWith("-") || word === "-") break;
        if (word === "--") { at++; break; }
        const body = word.replace(/^--?/, ""), eq = body.indexOf("=");
        const name = eq === -1 ? body : body.slice(0, eq);
        const count = chemTakes(values, name);
        if (count === undefined) continue;
        const value = eq === -1 ? words[at + 1] : body.slice(eq + 1);
        if (verb === "srun" && /^(?:o|output|e|error)$/.test(name) && value !== undefined) extra.push(value);
        if (name === "output-filename" && value !== undefined) extra.push(value);
        if (eq === -1) at += count;
      }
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
const chemNamed = ({ options }: ChemScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a chemistry tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function chemLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const chemTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(chemLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `gmx mdrun …` runs. */
function chemSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += chemTakes(takes, body) ?? 0;
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => chemTakes(takes, letter) !== undefined);
    if (first !== -1 && first === letters.length - 1) at += chemTakes(takes, letters[first]!)!;
  }
  return ["", []];
}

/** Whether a command only asks for help or a version, so it writes nothing however it is spelled. */
const chemAsking = (verb: string, args: string[]) => /^(?:--help|-help|help|--version|-version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help)$/.test(word))
  || ((verb === "gmx" || verb === "lmp" || verb === "lammps") && args.some((word) => word === "-h"));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const chemDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/run.inp` is `gen/run`, and a name with no extension is itself. */
const chemStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `antechamber -i gen/in.mol2 -o gen/out.mol2`. */
const chemNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => chemTargets(chemNamed(chemScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `structconvert gen/in.mae gen/out.pdb`. */
const chemLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = chemScan(args, takes);
    return operands.length >= 2 ? chemTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `g16 gen/run.gjf` writes `gen/run.log`. */
const chemBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = chemScan(args).operands[0];
    return input === undefined ? [] : chemTargets(extensions.map((ext) => chemStem(input) + ext));
  };

/**
 * Open Babel: the `-O` file it converts into, or the second file a bare `babel` names. `-o` names the output
 * format and `-i` the input one, so `obabel gen/in.sdf -osmi` prints and writes nothing.
 */
function obabelWrites(args: string[]): string[] {
  const takes = { i: 1, o: 1, O: 1, f: 1, l: 1, s: 1, H: 1, L: 1, a: 1, x: 1, p: 1, title: 1, append: 1, format: 1 };
  const scan = chemScan(args, takes, new Set(["p", "H"]));
  const named = chemNamed(scan, "O");
  if (named.length) return chemTargets(named);
  return scan.operands.length >= 2 ? chemTargets([scan.operands.at(-1)]) : [];
}

/** ACPYPE: the `<basename>.acpype` directory it builds, where `-o` names a topology type, never a file. */
function acpypeWrites(args: string[]): string[] {
  const takes = {
    i: 1, input: 1, b: 1, basename: 1, o: 1, outtop: 1, n: 1, net_charge: 1, m: 1, multiplicity: 1,
    a: 1, atom_type: 1, c: 1, charge_method: 1, p: 1, x: 1, di: 1, dep: 1, gn: 1, q: 1, k: 1,
  };
  const scan = chemScan(args, takes);
  const base = chemNamed(scan, "b", "basename")[0]
    ?? chemStem(path.basename(chemNamed(scan, "i", "input", "p")[0] ?? ""));
  return base === "" ? [] : chemTargets([`${base}.acpype`]);
}

/** LigParGen: the files under its `-n` name, where `-o` is an optimisation level, never a file. */
function ligpargenWrites(args: string[]): string[] {
  const scan = chemScan(args, { i: 1, n: 1, o: 1, c: 1, r: 1, s: 1, l: 1, p: 1, lbcc: 0 });
  const name = chemNamed(scan, "n")[0] ?? chemStem(path.basename(chemNamed(scan, "i")[0] ?? ""));
  return name === "" ? [] : chemTargets([name]);
}

/** Atomsk: the structure it writes, its last operand — or its only one after a `--create` it was told. */
function atomskWrites(args: string[]): string[] {
  const takes = {
    create: 2, polycrystal: 2, duplicate: 3, orient: 3, box: 3, shift: 3, scale: 3, cut: 1, select: 1,
    properties: 1, "add-atom": 1, "remove-atoms": 1, substitute: 2, "set": 2, sort: 1, "wrap": 0, orthogonal: 0,
  };
  const scan = chemScan(args, takes);
  if (scan.options.has("create") || scan.options.has("polycrystal")) {
    return chemTargets([scan.operands.at(-1)]);
  }
  return scan.operands.length >= 2 ? chemTargets([scan.operands.at(-1)]) : [];
}

/** ASE: the file a convert or a build writes; info, view and gui only show. */
function aseWrites(args: string[]): string[] {
  const [sub, rest] = chemSub(args);
  if (sub === "convert") {
    const scan = chemScan(rest, { i: 1, n: 1, f: 0 });
    return scan.operands.length >= 2 ? chemTargets([scan.operands.at(-1)]) : [];
  }
  if (sub === "build") {
    const takes = { x: 1, "crystal-structure": 1, a: 1, "lattice-constant": 1, vacuum: 1, M: 1, "magnetic-moment": 1, g: 1, gui: 0 };
    const scan = chemScan(rest, takes);
    return scan.operands.length >= 2 ? chemTargets([scan.operands.at(-1)]) : [];
  }
  return [];
}

/** Phonopy and phono3py: the supercell a displacement run writes, and the yaml a `--save` keeps. */
function phonopyWrites(args: string[]): string[] {
  const takes = {
    dim: 1, c: 1, cell: 1, band: 1, mesh: 1, save: 0, p: 0, plot: 0, fc: 0, hdf5: 0, primitive: 1,
    "primitive-axis": 1, nac: 0, qpoints: 1, dos: 0, pdos: 1, thermal: 0, tmin: 1, tmax: 1, tstep: 1,
    isotope: 0, cutoff: 1, tolerance: 1, symprec: 1, loglevel: 1, config: 1, conf: 1,
  };
  const scan = chemScan(args, takes);
  const out: string[] = [];
  if (scan.options.has("dim") && (scan.options.has("c") || scan.options.has("cell"))) out.push("SPOSCAR");
  if (scan.flags.has("fc")) out.push("force_constants.hdf5");
  if (scan.flags.has("save")) out.push("phonopy.yaml");
  return chemTargets(out);
}

/** Wannier90: the `.wout` beside its seed, or the `.nnkp` a `-pp` preprocessing run writes. */
function wannierWrites(args: string[], ext: string): string[] {
  const scan = chemScan(args, { pp: 0 });
  const seed = scan.operands[0];
  if (seed === undefined) return [];
  return chemTargets([chemStem(seed) + (scan.flags.has("pp") ? ".nnkp" : ext)]);
}

/** Gaussian's formchk and unfchk: the converted checkpoint, named or beside its input. */
function formchkWrites(args: string[], ext: string): string[] {
  const { operands } = chemScan(args);
  if (operands.length >= 2) return chemTargets([operands[1]]);
  return operands[0] === undefined ? [] : chemTargets([chemStem(operands[0]) + ext]);
}

/** ORCA's orca_2mkl: the Molden file it makes from a wavefunction, or the wavefunction it makes back. */
function orca2mklWrites(args: string[]): string[] {
  const scan = chemScan(args, { molden: 0, gbw: 0 });
  const base = scan.operands[0];
  if (base === undefined) return [];
  return chemTargets([base + (scan.flags.has("gbw") ? ".gbw" : ".molden.input")]);
}

/** Q-Chem: the output its second operand names, and the scratch directory a third one does. */
function qchemWrites(args: string[]): string[] {
  const { operands } = chemScan(args, { p: 1, np: 1, nt: 1, save: 0 });
  return chemTargets([operands[1], operands[2]]);
}

/** Psi4: the `-o` output, the second operand, or the `output.dat` it writes where it runs. */
function psi4Writes(args: string[]): string[] {
  const scan = chemScan(args, { i: 1, input: 1, o: 1, output: 1, n: 1, nt: 1, memory: 1, m: 1 });
  const named = chemNamed(scan, "o", "output");
  if (named.length) return chemTargets(named);
  if (scan.operands.length >= 2) return chemTargets([scan.operands[1]]);
  return scan.operands.length === 1 || scan.options.has("i") ? chemTargets(["output.dat"]) : [];
}

/** Molpro: the `.out` beside its input, and the scratch directory a `-d` names. */
function molproWrites(args: string[]): string[] {
  const scan = chemScan(args, { d: 1, n: 1, m: 1, G: 1, L: 1 });
  const input = scan.operands[0];
  return chemTargets([...(input === undefined ? [] : [chemStem(input) + ".out"]), ...chemNamed(scan, "d")]);
}

/** Dalton: the `-o` output, or the `.out` beside the `.dal` it was given. */
function daltonWrites(args: string[]): string[] {
  const scan = chemScan(args, { o: 1, t: 1, mb: 1, dal: 1, mol: 1, N: 1 });
  const named = chemNamed(scan, "o");
  if (named.length) return chemTargets(named);
  const input = chemNamed(scan, "dal")[0] ?? scan.operands[0];
  return input === undefined ? [] : chemTargets([chemStem(input) + ".out"]);
}

/**
 * xTB: the optimised structure, Hessian or trajectory it leaves where it runs, and the restart file a single
 * point leaves. Its main report is printed, so a redirect already counts that.
 */
function xtbWrites(args: string[]): string[] {
  const takes = {
    chrg: 1, uhf: 1, gfn: 1, alpb: 1, gbsa: 1, solvent: 1, input: 1, namespace: 1, acc: 1, etemp: 1,
    opt: 0, ohess: 0, hess: 0, md: 0, sp: 0, freq: 0, vipea: 0, vfukui: 0, dipol: 0, ipea: 0,
  };
  const scan = chemScan(args, takes);
  if (scan.operands.length === 0) return [];
  const ns = chemNamed(scan, "namespace")[0];
  const base = ns === undefined ? "" : `${ns}.`;
  if (scan.flags.has("opt") || scan.flags.has("ohess")) return chemTargets([`${base}xtbopt.xyz`]);
  if (scan.flags.has("hess")) return chemTargets([`${base}hessian`]);
  if (scan.flags.has("md")) return chemTargets([`${base}xtb.trj`]);
  return chemTargets([`${base}xtbrestart`]);
}

/** CREST: the best conformer a search leaves where it runs, and the ensemble a `--cregen` sorts. */
function crestWrites(args: string[]): string[] {
  const takes = {
    gfn2: 0, gfn1: 0, gfnff: 0, alpb: 1, gbsa: 1, chrg: 1, uhf: 1, T: 1, ewin: 1, rthr: 1, ethr: 1,
    optlev: 1, cregen: 1, protonate: 0, deprotonate: 0, tautomerize: 0, opt: 0, constra: 1, cinp: 1,
    mdlen: 1, mddump: 1, vbdump: 1, scratch: 1, gfn: 1,
  };
  const scan = chemScan(args, takes);
  if (scan.operands.length === 0 && !scan.options.has("cregen")) return [];
  if (scan.options.has("cregen")) return chemTargets(["crest_ensemble.xyz"]);
  if (scan.flags.has("protonate")) return chemTargets(["protonated.xyz"]);
  if (scan.flags.has("deprotonate")) return chemTargets(["deprotonated.xyz"]);
  return chemTargets(["crest_best.xyz"]);
}

/** Yambo: the input a `-i` run generates, and the job directory a `-J` run writes into. */
function yamboWrites(args: string[]): string[] {
  const scan = chemScan(args, { F: 1, J: 1, i: 0, setup: 0, o: 1, c: 1, Q: 1, V: 1, K: 1, D: 1 });
  if (scan.flags.has("i")) return chemTargets([chemNamed(scan, "F")[0] ?? "yambo.in"]);
  return chemTargets(chemNamed(scan, "J"));
}

/**
 * One GROMACS subcommand's settings and outputs: which options name a file it writes, what it writes when
 * they are left out, and which options may be given with no value at all.
 */
interface GmxSub {
  takes: Record<string, number>;
  outputs: string[];
  defaults?: Record<string, string>;
  optional?: string[];
  always?: string[];
}

const GMX_COMMON = { h: 0, help: 0, quiet: 0, nice: 1, backup: 0, nobackup: 0, b: 1, e: 1, dt: 1, skip: 1 };
const gmxSub = (outputs: string[], takes: Record<string, number>, defaults?: Record<string, string>, optional?: string[], always?: string[]): GmxSub =>
  ({ takes: { ...GMX_COMMON, ...takes }, outputs, defaults, optional, always });

const GMX_SUBS: Record<string, GmxSub> = {
  grompp: gmxSub(["o", "po", "pp", "imd"],
    { f: 1, c: 1, r: 1, rb: 1, n: 1, p: 1, t: 1, e: 1, ref: 1, po: 1, pp: 1, o: 1, imd: 1, maxwarn: 1, v: 0, qmi: 1 },
    { o: "topol.tpr", po: "mdout.mdp", pp: "processed.top", imd: "imdgroup.gro" }, ["o", "po", "pp", "imd"], ["o", "po"]),
  pdb2gmx: gmxSub(["o", "p", "i"],
    { f: 1, o: 1, p: 1, i: 1, ff: 1, water: 1, ignh: 0, missing: 0, merge: 0, chainsep: 1, asp: 0, glu: 0, his: 0, lys: 0, arg: 0, ter: 0, ss: 0, angle: 1, dihedral: 1, renum: 0, v: 0 },
    { o: "conf.gro", p: "topol.top", i: "posre.itp" }, ["o", "p", "i"], ["o", "p", "i"]),
  editconf: gmxSub(["o"],
    { f: 1, o: 1, bt: 1, d: 1, c: 0, center: 3, box: 3, angles: 3, rotate: 3, translate: 3, scale: 3, princ: 0, density: 1, n: 1 }),
  solvate: gmxSub(["o", "p"],
    { cp: 1, cs: 1, o: 1, p: 1, maxsol: 1, box: 3, radius: 1, scale: 1, shell: 1 }),
  genion: gmxSub(["o", "p"],
    { s: 1, o: 1, p: 1, n: 1, np: 1, nn: 1, pname: 1, nname: 1, pq: 1, nq: 1, seed: 1, conc: 1, neutral: 0, rmin: 1, rmax: 1, scale: 1 }),
  "insert-molecules": gmxSub(["o"],
    { ci: 1, cp: 1, o: 1, nmol: 1, box: 3, radius: 1, try: 1, seed: 1, scale: 3, allow: 0 }),
  genconf: gmxSub(["o"], { f: 1, o: 1, nbox: 3, dist: 3, rot: 3, scale: 3, maxrot: 3, seed: 1 }),
  genrestr: gmxSub(["o"], { f: 1, n: 1, o: 1, fc: 3 }),
  x2top: gmxSub(["o", "p"], { f: 1, o: 1, p: 1, ff: 1, kb: 1, param: 1, v: 0, noparam: 0, heavyh: 0, excl: 1 }),
  "convert-tpr": gmxSub(["o"], { s: 1, o: 1, extend: 1, until: 1, nsteps: 1 }),
  make_ndx: gmxSub(["o"], { f: 1, n: 1, o: 1 }, { o: "index.ndx" }, ["o"], ["o"]),
  trjconv: gmxSub(["o"],
    { f: 1, s: 1, n: 1, o: 1, tu: 1, pbc: 1, ur: 1, center: 0, fit: 1, dump: 1, sep: 0, vel: 0, force: 0, boxcenter: 1, trestart: 1 },
    { o: "trajout.xtc" }, ["o"], ["o"]),
  trjcat: gmxSub(["o"], { f: -1, o: 1, tu: 1, cat: 0, keeplast: 0, settime: 0, demux: 1 }),
  eneconv: gmxSub(["o"], { f: -1, o: 1, settime: 0 }),
  energy: gmxSub(["o"], { f: 1, o: 1, sum: 0, dp: 1, nmol: 1, fluct_props: 0, aver: 0, corr: 1 },
    { o: "energy.xvg" }, ["o"], ["o"]),
  rms: gmxSub(["o", "oa"], { f: 1, s: 1, n: 1, o: 1, oa: 1, tu: 1, fit: 1, mw: 0, nm: 0, bif: 0, xvg: 1 },
    { o: "rmsd.xvg" }, ["o"], ["o"]),
  gyrate: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, tu: 1 }),
  sasa: gmxSub(["o", "oa", "od", "or"],
    { f: 1, s: 1, n: 1, o: 1, oa: 1, od: 1, or: 1, ndots: 1, surface: 1, probe: 1, tu: 1 }),
  hbond: gmxSub(["num", "dist", "ang", "life", "ac", "don", "hx"],
    { f: 1, s: 1, n: 1, num: 1, dist: 1, ang: 1, life: 1, ac: 1, don: 1, hx: 1, a: 1, r: 1, acut: 1, hcut: 1, tu: 1, nomerge: 0 }),
  mindist: gmxSub(["od", "oa", "on"], { f: 1, s: 1, n: 1, od: 1, oa: 1, on: 1, pi: 0, group: 0, tu: 1 }),
  distance: gmxSub(["o", "oh"], { f: 1, s: 1, n: 1, o: 1, oh: 1, select: 1, sf: 1, tu: 1, rmpbc: 0 }),
  angle: gmxSub(["ov", "od"], { f: 1, n: 1, ov: 1, od: 1, type: 1, periodic: 0, tu: 1 }),
  dihedral: gmxSub(["ov", "od"], { f: 1, s: 1, n: 1, ov: 1, od: 1, type: 1, tu: 1 }),
  cluster: gmxSub(["o", "g", "dist", "sz", "tr", "ev", "clid", "cln"],
    { f: 1, s: 1, n: 1, o: 1, g: 1, dist: 1, sz: 1, tr: 1, ev: 1, clid: 1, cln: 1, method: 1, cutoff: 1, tu: 1, minstruct: 1, write: 0, fit: 0, rmsmin: 1, rmsmax: 1 }),
  covar: gmxSub(["o", "v", "av", "l"],
    { f: 1, s: 1, n: 1, o: 1, v: 1, av: 1, l: 1, ascii: 0, xpma: 0, last: 1, tu: 1 }),
  anaeig: gmxSub(["proj", "2d", "3d", "extr", "over", "o"],
    { f: 1, s: 1, v: 1, n: 1, proj: 1, "2d": 1, "3d": 1, extr: 1, over: 1, o: 1, first: 1, last: 1, nframes: 1, amplitude: 1, tu: 1 }),
  sham: gmxSub(["o", "ls", "lsh"],
    { f: 1, o: 1, ls: 1, lsh: 1, bin: 1, ng: 1, g: 1, temp: 1, emin: 1, emax: 1, notime: 0, noref: 0, tol: 1, maxiter: 1 }),
  wham: gmxSub(["o", "hist", "ac", "bsres", "bsprof", "bshist"],
    { f: -1, it: 1, is: 1, o: 1, hist: 1, ac: 1, bsres: 1, bsprof: 1, bshist: 1, unit: 1, bins: 1, temp: 1, tol: 1, v: 0, nBootstrap: 1, bsSeed: 1, min: 1, max: 1, cycl: 0, histOnly: 0 }),
  bar: gmxSub(["o", "oi"], { f: -1, o: 1, oi: 1, temp: 1, nb: 1, prec: 1, begin: 1, end: 1 }),
  dos: gmxSub(["o", "vacf", "mvacf"],
    { f: 1, s: 1, n: 1, o: 1, vacf: 1, mvacf: 1, a: 1, temp: 1, nvacf: 1, recalc: 0, tu: 1 }),
  dipoles: gmxSub(["o", "p"], { f: 1, s: 1, n: 1, o: 1, p: 1, tu: 1, mol: 0, temp: 1 }),
  density: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, dens: 1, sl: 1, center: 0, tu: 1, nr: 1 }),
  densmap: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, aver: 0, cmap: 1, bin: 1, tu: 1 }),
  densorder: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, axis: 1, bin: 1, tu: 1 }),
  rdf: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, ref: 1, sel: 1, bin: 1, rmax: 1, norm: 1, xy: 0, tu: 1, cn: 1 }),
  msd: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, mol: 0, type: 1, beginfit: 1, endfit: 1, trestart: 1, tu: 1, lateral: 1, pbc: 0 }),
  pairdist: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, ref: 1, sel: 1, cutoff: 1, tu: 1 }),
  freevolume: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, ndots: 1, dens: 1, tu: 1 }),
  polystat: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, i2p: 0, tu: 1 }),
  rama: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, phi: 1, psi: 1, nice: 0, tu: 1 }),
  saltbr: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, t: 1, tu: 1 }),
  sigeps: gmxSub(["o"], { f: 1, o: 1, er: 1, ei: 1, tu: 1 }),
  sorient: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, rmpbc: 0, tu: 1 }),
  spatial: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, bin: 1, nab: 1, cutoff: 1, tu: 1 }),
  spol: gmxSub(["o", "oa", "od", "op"], { f: 1, s: 1, n: 1, o: 1, oa: 1, od: 1, op: 1, tu: 1 }),
  rotmat: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, tu: 1 }),
  tcaf: gmxSub(["o"], { f: 1, o: 1, mol: 1, tc: 1, fc: 1, tu: 1 }),
  traj: gmxSub(["ox", "ov", "ot", "ola"],
    { f: 1, s: 1, n: 1, ox: 1, ov: 1, ot: 1, ola: 1, com: 0, tu: 1, xvg: 1 }),
  velacc: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, mol: 0, tu: 1 }),
  xpm2ps: gmxSub(["o"], { f: 1, o: 1, di: 0, do: 0, rainbow: 1, size: 1, frame: 0 }),
  confrms: gmxSub(["o1", "o2"], { f1: 1, f2: 1, o1: 1, o2: 1, n1: 1, n2: 1, fit: 0, mw: 0 }),
  select: gmxSub(["on", "os"], { f: 1, s: 1, n: 1, sf: 1, on: 1, os: 1, select: 1, tu: 1, rmpbc: 0 }),
  mk_angndx: gmxSub(["o"], { s: 1, o: 1, type: 1 }),
  h2order: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, na: 1, tu: 1 }),
  hydorder: gmxSub(["o"], { f: 1, s: 1, n: 1, o: 1, na: 1, tu: 1 }),
  lie: gmxSub(["o"], { f: 1, o: 1, Elj: 1, Eqq: 1 }),
  nmeig: gmxSub(["o", "v"], { f: 1, s: 1, o: 1, v: 1, last: 1 }),
  nmtraj: gmxSub(["o"], { f: 1, v: 1, s: 1, o: 1, amplitude: 1, phase: 1, nframes: 1 }),
  trjorder: gmxSub(["o", "oa"], { f: 1, s: 1, n: 1, o: 1, oa: 1, nshell: 1, rcut: 1 }),
  dump: gmxSub(["om"], { f: 1, s: 1, e: 1, om: 1, nr: 1, sys: 0, cpt: 0 }),
  check: gmxSub([], { f: 1, s: 1, e: 1, n: 1, c: 1, ab: 1, tol: 1, vdwradii: 1, conect: 0 }),
  "report-methods": gmxSub([], { s: 1, tex: 0 }),
};

/**
 * GROMACS: the output a subcommand names, what it writes when the option is left out (`grompp`'s
 * `topol.tpr` and `mdout.mdp`, `pdb2gmx`'s topology), and for `mdrun` the `-deffnm` prefix its log, energy,
 * trajectory and checkpoint are written under (`md` where it runs when unnamed). A topology a solvate or
 * genion updates is written too; check and dump print.
 */
function gmxWrites(args: string[]): string[] {
  const [sub, rest] = chemSub(args, { quiet: 0, version: 0, copyright: 0, backup: 0, nobackup: 0 });
  if (sub === "mdrun") {
    const takes = {
      ...GMX_COMMON, s: 1, cpi: 1, rerun: 1, multidir: -1, deffnm: 1, c: 1, e: 1, g: 1, o: 1, x: 1,
      cpo: 1, dhdl: 1, eo: 1, nt: 1, ntomp: 1, ntmpi: 1, npme: 1, pin: 0, v: 0, append: 0, noappend: 0,
      reprod: 0, dd: 3, ddb: 3, nsteps: 1, maxh: 1, cpt: 1, tunepme: 0, pme: 1, nb: 1, bonded: 1,
      update: 1, dlb: 1, gpu_id: 1, pmefft: 1, ntomp_pme: 1, ntomp_pp: 1, pp: 0,
    };
    const scan = chemScan(rest, takes);
    const explicit = chemNamed(scan, "c", "e", "g", "o", "x", "cpo", "dhdl", "eo");
    const prefix = chemNamed(scan, "deffnm")[0] ?? "md";
    return chemTargets([...explicit, prefix]);
  }
  const entry = Object.hasOwn(GMX_SUBS, sub) ? GMX_SUBS[sub] : undefined;
  if (entry === undefined) return [];
  const scan = chemScan(rest, entry.takes, new Set(entry.optional ?? []));
  const out: string[] = [];
  for (const name of entry.outputs) {
    const named = chemNamed(scan, name);
    if (named.length) out.push(...named.map((value) => value === "" ? entry.defaults?.[name] ?? "" : value));
    else if (entry.defaults?.[name] !== undefined && entry.always?.includes(name)) out.push(entry.defaults[name]!);
  }
  return chemTargets(out);
}

/** LAMMPS: the log it writes where it runs unless `-log` names one, and nothing when `-log none`. */
function lammpsWrites(args: string[]): string[] {
  const takes = {
    in: 1, log: 1, screen: 1, var: 2, echo: 1, suffix: 1, cite: 0, partition: 1, restart: 1, read_restart: 1,
  };
  const scan = chemScan(args, takes);
  const log = chemNamed(scan, "log")[0];
  const screen = chemNamed(scan, "screen")[0];
  const out: string[] = [];
  if (log === undefined) out.push("log.lammps");
  else if (log !== "none") out.push(log);
  if (screen !== undefined && screen !== "none" && screen !== "screen") out.push(screen);
  return chemTargets(out);
}

/**
 * Amber's sander and pmemd: the output, restart and info files, named or under their default names where the
 * run is, plus a named trajectory, velocities and energies. `-O` only overwrites; `-p`, `-c`, `-i`, `-ref`
 * and `-y` are read.
 */
function sanderWrites(args: string[]): string[] {
  const takes = {
    O: 0, i: 1, o: 1, p: 1, c: 1, r: 1, x: 1, v: 1, e: 1, inf: 1, ref: 1, y: 1, cpin: 1, cpout: 1,
    cprestrt: 1, groupfile: 1, ng: 1, np: 1, rem: 1, A: 0, suffix: 1, mden: 1,
  };
  const scan = chemScan(args, takes);
  return chemTargets([
    chemNamed(scan, "o")[0] ?? "mdout",
    chemNamed(scan, "r")[0] ?? "restrt",
    chemNamed(scan, "inf")[0] ?? "mdinfo",
    ...chemNamed(scan, "x", "v", "e", "cpout", "cprestrt"),
  ]);
}

/** PLUMED: the free-energy file a sum_hills writes, named or `fes.dat`; a driver's outputs are in its input. */
function plumedWrites(args: string[]): string[] {
  const [sub, rest] = chemSub(args);
  if (sub !== "sum_hills") return [];
  const takes = {
    hills: 1, outfile: 1, mintozero: 0, bin: 1, min: 1, max: 1, kt: 1, sigma: 1, ndw: 1, deltaFat: 1,
    periodic: 1, stride: 1, nohistory: 0, nomult: 0, set_zero: 0,
  };
  const scan = chemScan(rest, takes);
  return chemTargets([chemNamed(scan, "outfile")[0] ?? "fes.dat"]);
}

/** pmx: the mutated structure, topology or work files a subcommand names. */
function pmxWrites(args: string[]): string[] {
  const [sub, rest] = chemSub(args);
  const takes = {
    f: 1, o: 1, p: 1, iA: 1, iB: 1, oA: 1, oB: 1, w: 1, t: 1, b: 1, resid: 1, mutation: 1, scale: 1,
    i1: 1, i2: 1, o1: 1, o2: 1, box: 1, pairs: 1, ff: 1, split: 0, verbose: 0,
  };
  const scan = chemScan(rest, takes);
  if (sub === "mutate" || sub === "gentop" || sub === "doublebox") return chemTargets(chemNamed(scan, "o"));
  if (sub === "analyse") return chemTargets(chemNamed(scan, "o", "oA", "oB", "w"));
  if (sub === "atomMapping") return chemTargets(chemNamed(scan, "o1", "o2"));
  return [];
}

/** PDB2PQR: the PQR its last operand names, a named PDB, and the APBS input a `--apbs-input` derives. */
function pdb2pqrWrites(args: string[]): string[] {
  const takes = {
    ff: 1, ffout: 1, ph: 1, ligand: 1, typemap: 1, usernames: 1, "pdb-output": 1, "apbs-input": 0,
    nodebump: 0, noopt: 0, chain: 0, whitespace: 0, "assign-only": 0, "include-header": 0,
    "drop-water": 0, "keep-chain": 0, neutraln: 0, neutralc: 0, debump: 0, opt: 0, "with-ph": 1,
  };
  const scan = chemScan(args, takes);
  if (scan.operands.length < 2) return [];
  const out = scan.operands.at(-1)!;
  return chemTargets([out, ...chemNamed(scan, "pdb-output"),
    ...(scan.flags.has("apbs-input") ? [chemStem(out) + ".in"] : [])]);
}

/**
 * Vina, QuickVina, Smina and Gnina: the poses and log they name, a flexible-residue output, and the
 * `<ligand>_out.pdbqt` a run with no `--out` writes beside its ligand. A `--score_only` run writes no poses.
 */
function vinaWrites(args: string[]): string[] {
  const takes = {
    receptor: 1, ligand: 1, flex: 1, config: 1, out: 1, log: 1, center_x: 1, center_y: 1, center_z: 1,
    size_x: 1, size_y: 1, size_z: 1, exhaustiveness: 1, num_modes: 1, energy_range: 1, seed: 1, cpu: 1,
    verbosity: 1, scoring: 1, local_only: 0, score_only: 0, randomize_only: 0, out_flex: 1,
    flexdist: 1, flexdist_ligand: 1, atom_term_data: 1, custom_scoring: 1, minimize: 0,
    minimize_iters: 1, accurate_line: 0, minimize_early_term: 0, num_steps: 1, min_rmsd_filter: 1,
    cnn_scoring: 1, cnn: 1, pose_sort_order: 1, cnn_rotation: 1, cnn_empirical: 0, atom_terms: 1,
    autobox_ligand: 1, autobox_add: 1, docking: 0,
  };
  const scan = chemScan(args, takes);
  const out: string[] = [];
  const named = chemNamed(scan, "out")[0];
  if (!scan.flags.has("score_only")) {
    if (named !== undefined) out.push(named);
    else {
      const ligand = chemNamed(scan, "ligand")[0];
      if (ligand !== undefined) out.push(chemStem(ligand) + "_out.pdbqt");
    }
  }
  out.push(...chemNamed(scan, "log", "out_flex", "atom_terms"));
  return chemTargets(out);
}

/** Rosetta: the output directory, silent file and score file its colon options name. */
function rosettaWrites(args: string[]): string[] {
  const takes = {
    "in:file:s": 1, "in:file:native": 1, "in:file:fullatom": 0, "out:path:all": 1, "out:file:silent": 1,
    "out:file:scorefile": 1, "out:pdb": 0, "out:suffix": 1, "parser:protocol": 1, database: 1,
    nstruct: 1, "run:constant_seed": 0, "run:jran": 1, overwrite: 0, "loops:loop_file": 1,
    "in:file:extra_res_fa": 1, "packing:resfile": 1, "enzdes:cstfile": 1, "ddg:weight_file": 1,
  };
  const scan = chemScan(args, takes);
  return chemTargets(chemNamed(scan, "out:path:all", "out:file:silent", "out:file:scorefile"));
}

/** DeepMD-kit: the checkpoint a train leaves, the model a freeze writes, and a test's detail prefix. */
function deepmdWrites(args: string[]): string[] {
  const [sub, rest] = chemSub(args);
  if (sub === "train") {
    chemScan(rest, { "init-model": 1, "init-frz-model": 1, restart: 1, output: 1, "skip-neighbor-stat": 0 });
    return chemTargets(["model.ckpt", "lcurve.out"]);
  }
  if (sub === "freeze") {
    const scan = chemScan(rest, { o: 1, output: 1, c: 1, checkpoint: 1, "node-names": 1 });
    return chemTargets([chemNamed(scan, "o", "output")[0] ?? "frozen_model.pb"]);
  }
  if (sub === "test") {
    const scan = chemScan(rest, { m: 1, model: 1, s: 1, system: 1, d: 1, detail: 1, n: 1, number: 1, "batch-size": 1, "shuffle-test": 0 });
    return chemTargets(chemNamed(scan, "d", "detail"));
  }
  if (sub === "compress") {
    const scan = chemScan(rest, { i: 1, input: 1, o: 1, output: 1, s: 1, step: 1, e: 1, extrapolate: 1 });
    return chemTargets(chemNamed(scan, "o", "output"));
  }
  return [];
}

/** MACE training: the model under its `--name`, and any output directories it names. */
function maceTrainWrites(args: string[]): string[] {
  const takes = {
    name: 1, train_file: 1, valid_file: 1, test_file: 1, model: 1, device: 1, seed: 1, lr: 1,
    weight_decay: 1, ema: 0, ema_decay: 1, max_num_epochs: 1, batch_size: 1, valid_batch_size: 1,
    patience: 1, energy_weight: 1, forces_weight: 1, r_max: 1, num_channels: 1, max_L: 1, correlation: 1,
    model_dir: 1, log_dir: 1, checkpoints_dir: 1, results_dir: 1, config_type_weights: 1,
    foundation_model: 1, restart_latest: 0, allow_random_seed: 0, compute_stress: 0, loss: 1,
    amsgrad: 0, scheduler: 1, default_dtype: 1, scaling: 1, avg_num_neighbors: 1, atomic_energies: 1,
    energy_key: 1, forces_key: 1, stress_key: 1, config_type_key: 1, wandb: 0, distributed: 0,
    launcher: 1, clip_grad: 1, keep_checkpoints: 0, save_cpu: 0, stage_two: 0, start_stage_two: 1,
  };
  const scan = chemScan(args, takes);
  const name = chemNamed(scan, "name")[0];
  return chemTargets([...(name === undefined ? [] : [`${name}.model`]),
    ...chemNamed(scan, "model_dir", "log_dir", "checkpoints_dir", "results_dir")]);
}

/** ChemProp: the directory a train saves into, and the predictions a predict or fingerprint writes. */
function chempropWrites(args: string[]): string[] {
  const [sub, rest] = chemSub(args);
  const takes = {
    "data-path": 1, "save-dir": 1, "task-type": 1, "test-path": 1, "checkpoint-dir": 1,
    "preds-path": 1, "checkpoint-path": 1, "features-path": 1, "smiles-columns": -1,
    "target-columns": -1, "split-type": 1, epochs: 1, "batch-size": 1, "hidden-size": 1, depth: 1,
    dropout: 1, activation: 1, "ffn-num-layers": 1, aggregation: 1, quiet: 0, "logfile": 1,
  };
  const scan = chemScan(rest, takes);
  if (sub === "train") return chemTargets(chemNamed(scan, "save-dir"));
  if (sub === "predict" || sub === "fingerprint") return chemTargets(chemNamed(scan, "preds-path"));
  return [];
}

const CHEM_NAMED = (names: string[], takes: Record<string, number>) => chemNamedOutput(takes, names);

/**
 * The chemistry and molecular-simulation tools, one row each: converters and preparation, quantum-chemistry
 * and electronic-structure engines, molecular-dynamics engines and analysis, docking, and machine-learned
 * potentials. A tool that only prints (pw.x, abinit, namd2, a score-only docking) has no row, so it stays
 * silent; a redirect already counts what it prints.
 */
const CHEM_TOOLS: Record<string, (args: string[]) => string[]> = {
  obabel: obabelWrites,
  babel: obabelWrites,
  molconvert: CHEM_NAMED(["o"], { o: 1, c: 1 }),
  standardize: CHEM_NAMED(["o"], { o: 1, c: 1 }),
  "indigo-depict": chemLastOperand({ width: 1, height: 1, query: 0 }),
  antechamber: CHEM_NAMED(["o"], { i: 1, o: 1, fi: 1, fo: 1, c: 1, nc: 1, s: 1, at: 1, j: 1, dr: 1, pf: 1, ek: 1, rn: 1, bk: 1, bt: 1 }),
  parmchk2: CHEM_NAMED(["o"], { i: 1, o: 1, f: 1, s: 1, a: 1 }),
  parmchk: CHEM_NAMED(["o"], { i: 1, o: 1, f: 1, s: 1, a: 1 }),
  pdb4amber: CHEM_NAMED(["o"], { i: 1, o: 1, reduce: 0, dry: 0, strip: 0, constantph: 0, noter: 0, logfile: 1 }),
  mk_prepare_ligand: CHEM_NAMED(["o"], { i: 1, o: 1, merge: 0, p: 1 }),
  mk_prepare_receptor: CHEM_NAMED(["o"], { read_pdb: 1, o: 1, p: 0, g: 0, v: 0, j: 0, allow_bad_res: 0 }),
  prepare_ligand4: CHEM_NAMED(["o"], { l: 1, o: 1, A: 1, U: 1, v: 0, d: 1, R: 1, B: 1, C: 0 }),
  prepare_receptor4: CHEM_NAMED(["o"], { r: 1, o: 1, A: 1, U: 1, v: 0, e: 0, d: 1 }),
  prepare_gpf4: CHEM_NAMED(["o"], { l: 1, r: 1, o: 1, i: 1, p: 1, v: 0, d: 1 }),
  prepare_dpf4: CHEM_NAMED(["o"], { l: 1, r: 1, o: 1, i: 1, p: 1, v: 0, d: 1 }),
  ligprep: CHEM_NAMED(["omae", "osd", "ocsv"],
    { imae: 1, omae: 1, isd: 1, osd: 1, icsv: 1, ocsv: 1, epik: 0, ph: 1, pht: 1, s: 1, nt: 1, bff: 1, g: 0, i: 1, jobname: 1 }),
  epik: CHEM_NAMED(["omae", "osd"],
    { imae: 1, omae: 1, isd: 1, osd: 1, ph: 1, pht: 1, ms: 1, nt: 1, jobname: 1, host: 1 }),
  structconvert: chemLastOperand(),
  jaguar: (args) => {
    const [sub, rest] = chemSub(args);
    if (sub !== "run") return [];
    const input = chemScan(rest, { TPP: 1, HOST: 1, JOBNAME: 1 }).operands.at(-1);
    return input === undefined ? [] : chemTargets([chemStem(input) + ".out"]);
  },
  acpype: acpypeWrites,
  ligpargen: ligpargenWrites,
  moltemplate: (args) => {
    const input = chemScan(args, { atomstyle: 1, "overlay-bonds": 0, check: 0, nocheck: 0 }).operands[0];
    return input === undefined ? [] : chemTargets([chemStem(input) + ".data"]);
  },
  atomsk: atomskWrites,
  ase: aseWrites,
  phonopy: phonopyWrites,
  phono3py: phonopyWrites,
  wannier90: (args) => wannierWrites(args, ".wout"),
  postw90: (args) => wannierWrites(args, ".wpout"),
  cubegen: (args) => chemTargets([chemScan(args).operands[3]]),
  formchk: (args) => formchkWrites(args, ".fchk"),
  unfchk: (args) => formchkWrites(args, ".chk"),
  orca_2mkl: orca2mklWrites,
  g16: chemBeside(".log"),
  g09: chemBeside(".log"),
  g03: chemBeside(".log"),
  orca: chemBeside(".gbw"),
  qchem: qchemWrites,
  psi4: psi4Writes,
  molpro: molproWrites,
  dalton: daltonWrites,
  lsdalton: daltonWrites,
  mopac: chemBeside(".out", ".arc"),
  xtb: xtbWrites,
  crest: crestWrites,
  cp2k: CHEM_NAMED(["o", "output"], { i: 1, input: 1, o: 1, output: 1, e: 1, r: 1, restart: 1, run: 0 }),
  vasp_std: () => chemTargets(["OUTCAR", "CONTCAR", "vasprun.xml"]),
  vasp_gam: () => chemTargets(["OUTCAR", "CONTCAR", "vasprun.xml"]),
  vasp_ncl: () => chemTargets(["OUTCAR", "CONTCAR", "vasprun.xml"]),
  vasp: () => chemTargets(["OUTCAR", "CONTCAR", "vasprun.xml"]),
  castep: (args) => {
    const seed = chemScan(args, { dryrun: 0 }).operands[0];
    return seed === undefined ? [] : chemTargets([seed + ".castep"]);
  },
  "dftb+": () => chemTargets(["detailed.out"]),
  elk: () => chemTargets(["INFO.OUT"]),
  crystal23: chemBeside(".out"),
  yambo: yamboWrites,
  p2y: () => chemTargets(["SAVE"]),
  a2y: () => chemTargets(["SAVE"]),
  dlpoly: () => chemTargets(["OUTPUT"]),
  gmx: gmxWrites,
  grompp: (args) => gmxWrites(["grompp", ...args]),
  mdrun: (args) => gmxWrites(["mdrun", ...args]),
  lmp: lammpsWrites,
  lammps: lammpsWrites,
  sander: sanderWrites,
  pmemd: sanderWrites,
  cpptraj: CHEM_NAMED(["o"], { p: 1, y: 1, i: 1, o: 1, c: 1 }),
  tleap: () => chemTargets(["leap.log"]),
  xleap: () => chemTargets(["leap.log"]),
  charmm: CHEM_NAMED(["o"], { i: 1, o: 1, dim: 1, chsize: 1 }),
  plumed: plumedWrites,
  pmx: pmxWrites,
  catdcd: CHEM_NAMED(["o"], { o: 1, otype: 1, first: 1, last: 1, stride: 1, s: 1, stype: 1, i: 1, precision: 1 }),
  mdconvert: CHEM_NAMED(["o", "output"], { o: 1, output: 1, t: 1, top: 1, chunk: 1, stride: 1, force: 0 }),
  pdb2pqr: pdb2pqrWrites,
  pdb2pqr30: pdb2pqrWrites,
  propka3: (args) => {
    const input = chemScan(args, { pH: 1, ph: 1, reference: 1, chain: 1, mutate: 1, window: 1, grid: 1 }).operands[0];
    return input === undefined ? [] : chemTargets([chemStem(input) + ".pka"]);
  },
  propka: (args) => {
    const input = chemScan(args, { pH: 1, ph: 1, reference: 1, chain: 1, mutate: 1, window: 1, grid: 1 }).operands[0];
    return input === undefined ? [] : chemTargets([chemStem(input) + ".pka"]);
  },
  mkdssp: CHEM_NAMED(["o"], { i: 1, o: 1, verbose: 0 }),
  dssp: chemLastOperand({ "output-format": 1, verbose: 0 }),
  naccess: (args) => {
    const input = chemScan(args, { p: 1, r: 1, s: 1, z: 0, h: 0, q: 0, y: 0 }).operands[0];
    return input === undefined ? [] : chemTargets([chemStem(input) + ".rsa"]);
  },
  hbplus: (args) => {
    const input = chemScan(args, { h: 1, d: 1, a: 1 }).operands[0];
    return input === undefined ? [] : chemTargets([chemStem(input) + ".hb2"]);
  },
  vina: vinaWrites,
  qvina: vinaWrites,
  qvina2: vinaWrites,
  smina: vinaWrites,
  gnina: vinaWrites,
  autodock_gpu: CHEM_NAMED(["resnam"],
    { ffile: 1, lfile: 1, resnam: 1, nrun: 1, nev: 1, ngen: 1, lsmet: 1, asp: 1, handle: 1 }),
  autogrid4: CHEM_NAMED(["l"], { p: 1, l: 1, k: 0 }),
  autodock4: CHEM_NAMED(["l"], { p: 1, l: 1, k: 0 }),
  dock6: CHEM_NAMED(["o"], { i: 1, o: 1, v: 0 }),
  rbdock: CHEM_NAMED(["o"], { r: 1, p: 1, n: 1, i: 1, o: 1, s: 1, allH: 0 }),
  zdock: CHEM_NAMED(["o"], { R: 1, L: 1, o: 1, N: 1, S: 1 }),
  mark_sur: chemLastOperand(),
  create_lig: chemLastOperand(),
  rosetta_scripts: rosettaWrites,
  relax: rosettaWrites,
  docking_protocol: rosettaWrites,
  abinitiorelax: rosettaWrites,
  colabfold_batch: chemLastOperand({
    "num-recycle": 1, "model-type": 1, amber: 0, templates: 0, "msa-mode": 1, rank: 1, "num-seeds": 1,
    "random-seed": 1, "stop-at-score": 1, "num-models": 1, "host-url": 1, data: 1, "pair-mode": 1,
    "max-msa": 1, "save-all": 0, "overwrite-existing-results": 0,
  }),
  run_alphafold: CHEM_NAMED(["output_dir"], {
    fasta_paths: 1, output_dir: 1, model_preset: 1, db_preset: 1, max_template_date: 1, data_dir: 1,
    uniref90_database_path: 1, mgnify_database_path: 1, pdb70_database_path: 1,
    small_bfd_database_path: 1, uniref30_database_path: 1, pdb_seqres_database_path: 1,
    uniprot_database_path: 1, template_mmcif_dir: 1, obsolete_pdbs_path: 1, random_seed: 1,
    num_multimer_predictions_per_model: 1, models_to_relax: 1, benchmark: 0,
  }),
  dp: deepmdWrites,
  mace_run_train: maceTrainWrites,
  mace_eval_configs: CHEM_NAMED(["output"],
    { configs: 1, model: 1, output: 1, device: 1, batch_size: 1, default_dtype: 1, head: 1, info_prefix: 1 }),
  chemprop: chempropWrites,
  chemprop_train: CHEM_NAMED(["save_dir", "save-dir"],
    { data_path: 1, "data-path": 1, save_dir: 1, "save-dir": 1, dataset_type: 1, epochs: 1, batch_size: 1 }),
  chemprop_predict: CHEM_NAMED(["preds_path", "preds-path"],
    { test_path: 1, "test-path": 1, checkpoint_dir: 1, "checkpoint-dir": 1, preds_path: 1, "preds-path": 1 }),
};

/**
 * The file a chemistry or molecular-simulation tool writes in one segment, if it is one: a dry run, help and
 * version write nothing, an HPC launcher's own log counts, and a parallel or CUDA build of a code
 * (`pmemd.cuda`, `gmx_mpi`, `cp2k.psmp`, `pw.x`) is the code itself.
 */
function chemWrites(words: string[]): string[] {
  const { words: command, extra } = chemCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return chemTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|x|mpi|cuda|psmp|popt|ssmp|sopt|z|sh|py)$/, "").replace(/[-_]mpi$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (chemAsking(verb, args) || chemDry(args)) return chemTargets(extra);
  const tool = Object.hasOwn(CHEM_TOOLS, verb) ? CHEM_TOOLS[verb] : undefined;
  return chemTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a chemistry or molecular-simulation tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...chemWrites(words)]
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
