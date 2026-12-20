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

/** One bioinformatics tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface BioScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a bioinformatics tool's arguments past its settings' values, so `samtools sort -@ 8 -o gen/out.bam
 * gen/in.bam`, `blastn -query gen/q.fa -db gen/db -out gen/hits.tsv` and `STAR --outFileNamePrefix gen/run_
 * --readFilesIn gen/r1.fq gen/r2.fq` write only what they name: `--output=gen/x`, `--output gen/x` and
 * `-ogen/x` all name the same setting, single-dash long options (`blastn -out gen/x`, `angsd -out gen/pre`)
 * read that way too where a tool spells them so, an option that takes several values takes them all, and
 * `--` ends the options. A numbered option (`spades.py -1 gen/r1.fq`) is an option, not a level.
 */
/** How many values a setting takes, if the tool names it: a prototype word (`--constructor`) names nothing. */
const bioArity = (takes: Record<string, number>, name: string) =>
  Object.hasOwn(takes, name) ? takes[name] : undefined;

function bioScan(args: string[], takes: Record<string, number> = {}, singleDash = false): BioScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")
      || (/^-\d/.test(word) && bioArity(takes, word[1]!) === undefined)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || (singleDash && word.length > 2)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = bioArity(takes, name);
      if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (count !== undefined) {
        if (args[at + 1] === undefined) record(name, "");
        for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(name, args[++at]!);
      } else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = bioArity(takes, letter);
      if (count === undefined || count === 0) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else if (args[at + 1] !== undefined) {
        for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(letter, args[++at]!);
      } else record(letter, "");
      break;
    }
  }
  return { operands, options, flags };
}

/**
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `conda run -n bio samtools …`, `uvx --from cutadapt cutadapt …`, `python3 spades.py …`,
 * `perl table_annovar.pl …`, `java -jar picard.jar MarkDuplicates …`. A package script (`pnpm run bio`) is
 * not a bioinformatics tool.
 */
function bioCommand(words: string[]): string[] {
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
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (rest[0] === "java") {
    const jar = rest.indexOf("-jar");
    if (jar !== -1 && rest[jar + 1] !== undefined) {
      const name = path.basename(rest[jar + 1]!).replace(/\.jar$/i, "").replace(/[-_]\d.*$/, "");
      return [name, ...rest.slice(jar + 2)];
    }
    return rest;
  }
  if (/^(?:python[0-9.]*|perl|ruby)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return [path.basename(rest[1]), ...rest.slice(2)];
  }
  return rest;
}

/** Every value an option was given, under any of its spellings. */
const bioNamed = ({ options }: BioScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/**
 * A file a bioinformatics tool can be said to write: not stdout, a device stream, a URL or remote object
 * store, or a name only the shell can resolve.
 */
function bioLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const bioTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(bioLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `samtools sort …` sorts. */
function bioSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += bioArity(takes, body) ?? 0;
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => bioArity(takes, letter) !== undefined);
    if (first !== -1 && first === letters.length - 1) at += bioArity(takes, letters[first]!)!;
  }
  return ["", []];
}

/** Whether a command only asks for help or a version, so it writes nothing however it is spelled. */
const bioAsking = (args: string[]) => /^(?:--help|--version|-help|-version|help)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const bioDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A tool whose named output option is the file it writes: `cutadapt -o gen/out.fq gen/in.fq`. */
const bioNamedOutput = (takes: Record<string, number>, names: string[], singleDash = false) =>
  (args: string[]) => bioTargets(bioNamed(bioScan(args, takes, singleDash), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `bedToBigBed gen/in.bed gen/chrom.sizes gen/out.bb`. */
const bioLastOperand = (takes: Record<string, number> = {}, singleDash = false) =>
  (args: string[]) => {
    const { operands } = bioScan(args, takes, singleDash);
    return operands.length >= 2 ? bioTargets([operands.at(-1)]) : [];
  };

/** A tool whose operand at a fixed place is the file or prefix it writes: `mmseqs easy-search gen/q gen/t gen/out gen/tmp`. */
const bioOperandAt = (index: number, takes: Record<string, number> = {}) =>
  (args: string[]) => bioTargets([bioScan(args, takes).operands[index]]);

/** The values of `key=value` settings a tool is given: Picard's `O=gen/out.bam`, BBTools' `out=gen/out.fq`. */
const bioKeyValues = (args: string[], keys: string[]) => bioTargets(args.flatMap((word) => {
  const match = /^([A-Za-z][\w-]*)=(.+)$/.exec(word);
  return match && keys.includes(match[1]!) ? [match[2]!] : [];
}));

/** A prefix or directory joined with the file a tool writes under it. */
const bioUnder = (dir: string | undefined, file: string) =>
  dir === undefined || dir === "" || dir === "." ? file : `${dir.replace(/\/$/, "")}/${file}`;

/**
 * Samtools: the output a view, sort, merge or their kin name, the paired files a fastq conversion names, the
 * second operand a fixmate or markdup writes, and the index written beside an alignment or reference. A view
 * with no `-o`, flagstat, idxstats and stats print; `-O` names a format, never a file.
 */
function samtoolsWrites(args: string[]): string[] {
  const takes = {
    o: 1, output: 1, U: 1, O: 1, "output-fmt": 1, T: 1, reference: 1, t: 1, L: 1, r: 1, R: 1, q: 1, Q: 1,
    f: 1, F: 1, l: 1, m: 1, s: 1, "@": 1, threads: 1, b: 0, h: 0, c: 0, n: 0, p: 0,
    "1": 1, "2": 1, "0": 1, g: 1, G: 1, x: 1, d: 1, D: 1, w: 1, a: 1, e: 1, k: 1, j: 1, v: 1, y: 1, z: 1,
    species: 1, "min-shift": 1, u: 1, "split-prefix": 1, "output-fmt-option": 1, "input-fmt": 1, "input-fmt-option": 1,
  };
  const [sub, rest] = bioSub(args, takes);
  // A letter's meaning is the subcommand's: merge's `-f` forces, markdup's names a stats file, fixmate's
  // `-m` adds mate tags where sort's `-m` is memory.
  const own: Record<string, number> = sub === "merge" ? { ...takes, f: 0, b: 1, h: 1 }
    : sub === "fixmate" ? { ...takes, r: 0, p: 0, c: 0, m: 0 }
    : sub === "markdup" || sub === "rmdup" ? { ...takes, r: 0, s: 0, S: 0, c: 0, u: 0, d: 1 }
    : sub === "index" ? { ...takes, b: 0, c: 0 }
    : takes;
  const scan = bioScan(rest, own);
  if (sub === "index") {
    const input = scan.operands[0];
    if (input === undefined) return [];
    const named = scan.operands[1];
    return bioTargets([named ?? `${input}.${scan.flags.has("c") ? "csi" : "bai"}`]);
  }
  if (sub === "faidx" || sub === "fqidx") {
    const input = scan.operands[0];
    if (input === undefined || scan.operands.length > 1) return [];
    return bioTargets([`${input}.fai`]);
  }
  if (sub === "fastq" || sub === "fasta") return bioTargets(bioNamed(scan, "1", "2", "0", "s"));
  if (/^(?:fixmate|markdup|rmdup)$/.test(sub)) {
    return bioTargets([scan.operands[1], ...(sub === "markdup" ? bioNamed(scan, "f") : [])]);
  }
  if (sub === "merge") {
    const named = bioNamed(scan, "o", "output");
    return bioTargets(named.length ? named : [scan.operands[0]]);
  }
  if (sub === "split") return bioTargets(bioNamed(scan, "u"));
  if (/^(?:view|sort|collate|cat|import|addreplacerg|ampliconclip|ampliconstats|consensus|depth|coverage|dict|mpileup|reheader)$/.test(sub)) {
    return bioTargets(bioNamed(scan, "o", "output", "U"));
  }
  return [];
}

/**
 * Bcftools: the output a view, norm, call or their kin name, the directory an isec subsets into, and the
 * index written beside a variant file. Stats, head and a query with no `-o` print; `-O` names a type.
 */
function bcftoolsWrites(args: string[]): string[] {
  const takes = {
    o: 1, output: 1, O: 1, "output-type": 1, f: 1, "fasta-ref": 1, a: 1, annotations: 1, c: 1, columns: 1,
    x: 1, exclude: 1, i: 1, include: 1, t: 1, targets: 1, T: 1, "targets-file": 1, r: 1, regions: 1,
    R: 1, "regions-file": 1, s: 1, samples: 1, S: 1, "samples-file": 1, m: 1, M: 1, g: 1, G: 1,
    p: 1, prefix: 1, w: 1, write: 1, n: 1, e: 1, "min-shift": 1, threads: 1, "format": 1,
    "collapse": 1, "apply-filters": 1, "hapsample2vcf": 1, "vcf2hapsample": 1, "haplegendsample2vcf": 1,
  };
  const [sub, rest] = bioSub(args, takes);
  // Index's `-t` asks for a TBI where other subcommands' `-t` names targets.
  const own: Record<string, number> = sub === "index" ? { ...takes, t: 0, c: 0, f: 0 } : takes;
  const scan = bioScan(rest, own);
  if (sub === "index") {
    const named = bioNamed(scan, "o", "output");
    if (named.length) return bioTargets(named);
    const input = scan.operands[0];
    return input === undefined ? [] : bioTargets([`${input}.${scan.flags.has("t") || scan.flags.has("tbi") ? "tbi" : "csi"}`]);
  }
  if (sub === "isec") return bioTargets([...bioNamed(scan, "p", "prefix"), ...bioNamed(scan, "o", "output")]);
  if (sub === "convert") {
    return bioTargets([...bioNamed(scan, "o", "output"),
      ...bioNamed(scan, "hapsample2vcf", "vcf2hapsample", "haplegendsample2vcf").map((value) => value.split(",")[0])]);
  }
  if (/^(?:view|norm|filter|annotate|merge|concat|sort|call|mpileup|consensus|reheader|query|gtcheck|roh|cnv|polysomy|mendelian|plugin)$/.test(sub)) {
    return bioTargets(bioNamed(scan, "o", "output"));
  }
  return [];
}

/**
 * Bedtools: most forms print and a redirect already counts them; the named exceptions are a getfasta or
 * maskfasta `-fo`, a bamtofastq `-fq`/`-fq2`, and the prefix a split writes its pieces under.
 */
function bedtoolsWrites(args: string[]): string[] {
  const takes = { i: 1, fi: 1, bed: 1, fo: 1, fq: 1, fq2: 1, p: 1, prefix: 1, n: 1, b: 1, g: 1, a: 1, s: 1 };
  const [sub, rest] = bioSub(args, takes);
  const scan = bioScan(rest, takes, true);
  if (sub === "getfasta" || sub === "maskfasta") return bioTargets(bioNamed(scan, "fo"));
  if (sub === "bamtofastq") return bioTargets(bioNamed(scan, "fq", "fq2"));
  if (sub === "split") return bioTargets(bioNamed(scan, "p", "prefix"));
  return [];
}

/** GATK: the `-O` a tool writes and a MarkDuplicates metrics file; an IndexFeatureFile index beside its input. */
function gatkWrites(args: string[]): string[] {
  const takes = {
    O: 1, output: 1, I: 1, input: 1, R: 1, reference: 1, L: 1, intervals: 1, M: 1, "metrics-file": 1,
    "java-options": 1, "tmp-dir": 1, "read-filter": 1, "annotation": 1, A: 1, "dbsnp": 1, D: 1,
    "known-sites": 1, "panel-of-normals": 1, "germline-resource": 1, "alleles": 1, "arguments_file": 1,
  };
  const [sub, rest] = bioSub(args, takes);
  const scan = bioScan(rest, takes);
  if (sub === "IndexFeatureFile") {
    const input = bioNamed(scan, "I", "input")[0];
    return input === undefined ? [] : bioTargets([input + (input.endsWith(".gz") ? ".tbi" : ".idx")]);
  }
  return bioTargets([...bioNamed(scan, "O", "output", "M", "metrics-file")]);
}

/**
 * Picard: the `O=`/`OUTPUT=` a tool writes, its metrics and histogram files, and the FASTQ files a
 * SamToFastq names. A BuildBamIndex with no `O=` writes the `.bai` beside its input.
 */
function picardWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args, { INPUT: 1, OUTPUT: 1, METRICS_FILE: 1, HISTOGRAM_FILE: 1 });
  const keyed = bioKeyValues(rest, ["O", "OUTPUT", "M", "METRICS_FILE", "H", "HISTOGRAM_FILE",
    "FASTQ", "SECOND_END_FASTQ", "UNPAIRED_FASTQ", "OUTPUT_PER_RG_DIR"]);
  const named = bioNamed(bioScan(rest, { OUTPUT: 1, METRICS_FILE: 1, HISTOGRAM_FILE: 1 }),
    "OUTPUT", "METRICS_FILE", "HISTOGRAM_FILE");
  if (sub === "BuildBamIndex" && keyed.length === 0 && named.length === 0) {
    const input = bioKeyValues(rest, ["I", "INPUT"])[0]
      ?? bioNamed(bioScan(rest, { INPUT: 1 }), "INPUT")[0];
    return input === undefined ? [] : bioTargets([`${input}.bai`]);
  }
  return bioTargets([...keyed, ...named]);
}

/** QIIME 2: every `--o-…` output an action names, and an import or export `--output-path`/`--output-dir`. */
function qiimeWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    const match = /^--(o-[\w-]+|output-path|output-dir)(?:=(.+))?$/.exec(word);
    if (match) out.push(match[2] ?? args[at + 1] ?? "");
  }
  return bioTargets(out);
}

/** STAR: a genome directory it generates, or the prefix its alignments and logs are written under. */
function starWrites(args: string[]): string[] {
  const takes = {
    runMode: 1, genomeDir: 1, genomeFastaFiles: 1, sjdbGTFfile: 1, sjdbOverhang: 1, readFilesIn: 1,
    readFilesCommand: 1, outFileNamePrefix: 1, outSAMtype: 2, outSAMattributes: 1, quantMode: 1,
    runThreadN: 1, twopassMode: 1, genomeSAindexNbases: 1, limitGenomeGenerateRAM: 1, outTmpDir: 1,
    soloType: 1, soloCBwhitelist: 1, soloUMIlen: 1, outFilterMultimapNmax: 1, alignSJoverhangMin: 1,
  };
  const scan = bioScan(args, takes);
  if (bioNamed(scan, "runMode")[0] === "genomeGenerate") return bioTargets(bioNamed(scan, "genomeDir"));
  const prefix = bioNamed(scan, "outFileNamePrefix")[0];
  return bioTargets([prefix ?? "Log.out"]);
}

/** FastQC: the output directory it is given, or the report written beside each input. */
function fastqcWrites(args: string[]): string[] {
  const takes = { o: 1, outdir: 1, t: 1, threads: 1, f: 1, format: 1, c: 1, contaminants: 1, a: 1, adapters: 1, l: 1, limits: 1, k: 1, kmers: 1, min_length: 1 };
  const scan = bioScan(args, takes);
  const dir = bioNamed(scan, "o", "outdir")[0];
  if (dir !== undefined) return bioTargets([dir]);
  return bioTargets(scan.operands.map((input) =>
    `${input.replace(/\.(?:gz|bz2|zip)$/i, "").replace(/\.[^.]+$/, "")}_fastqc.html`));
}

/** MultiQC: the report in its output directory, named or `multiqc_report.html` where it runs. */
function multiqcWrites(args: string[]): string[] {
  const takes = { o: 1, outdir: 1, n: 1, filename: 1, c: 1, config: 1, title: 1, b: 1, comment: 1, d: 1, dirs: 1, dd: 1, "dirs-depth": 1, x: 1, exclude: 1, i: 1, ignore: 1, m: 1, module: 1, p: 1, "export-plots": 0 };
  const scan = bioScan(args, takes);
  const name = bioNamed(scan, "n", "filename")[0] ?? "multiqc_report.html";
  return bioTargets([bioUnder(bioNamed(scan, "o", "outdir")[0], name)]);
}

/** fastp: the trimmed reads it names and its HTML and JSON reports, `fastp.html`/`fastp.json` where it runs. */
function fastpWrites(args: string[]): string[] {
  const takes = {
    i: 1, in1: 1, I: 1, in2: 1, o: 1, out1: 1, O: 1, out2: 1, h: 1, html: 1, j: 1, json: 1, w: 1, thread: 1,
    q: 1, u: 1, n: 1, l: 1, a: 1, adapter_sequence: 1, adapter_sequence_r2: 1, R: 1, report_title: 1,
    merged_out: 1, unpaired1: 1, unpaired2: 1, failed_out: 1, overrepresentation_sampling: 1,
  };
  const scan = bioScan(args, takes);
  return bioTargets([...bioNamed(scan, "o", "out1", "O", "out2", "merged_out", "unpaired1", "unpaired2", "failed_out"),
    bioNamed(scan, "h", "html")[0] ?? "fastp.html",
    bioNamed(scan, "j", "json")[0] ?? "fastp.json"]);
}

/** Trimmomatic: the paired-end or single-end files after its inputs, or the prefix a `-baseout` writes under. */
function trimmomaticWrites(args: string[]): string[] {
  const takes = { threads: 1, trimlog: 1, summary: 1, basein: 1, baseout: 1 };
  const [mode, rest] = bioSub(args, takes);
  const scan = bioScan(rest, takes, true);
  const baseout = bioNamed(scan, "baseout");
  if (baseout.length) return bioTargets([...baseout, ...bioNamed(scan, "trimlog", "summary")]);
  const files = scan.operands.filter((word) => !/^[A-Z][A-Z_]*:/.test(word));
  const named = mode === "PE" ? files.slice(2, 6) : mode === "SE" ? files.slice(1, 2) : [];
  return bioTargets([...named, ...bioNamed(scan, "trimlog", "summary")]);
}

/** DIAMOND: the output a search or view names, and the database prefix a makedb writes. */
function diamondWrites(args: string[]): string[] {
  const takes = { d: 1, db: 1, q: 1, query: 1, o: 1, out: 1, f: 1, "outfmt": 1, p: 1, threads: 1, e: 1, "evalue": 1, a: 1, daa: 1, "in": 1, "taxonmap": 1, "taxonnodes": 1, "taxonnames": 1, k: 1, "max-target-seqs": 1, b: 1, c: 1 };
  const [sub, rest] = bioSub(args, takes);
  const scan = bioScan(rest, takes);
  if (sub === "makedb") return bioTargets(bioNamed(scan, "d", "db"));
  if (/^(?:blastp|blastx|blastn|view)$/.test(sub)) return bioTargets(bioNamed(scan, "o", "out"));
  return [];
}

/** MMseqs2 and Foldseek: the database, result or file at a fixed place in each subcommand. */
function mmseqsWrites(args: string[]): string[] {
  const takes = { threads: 1, s: 1, sensitivity: 1, e: 1, "min-seq-id": 1, c: 1, coverage: 1, "cov-mode": 1, "cluster-mode": 1, "alignment-mode": 1, "search-type": 1, "kmer-per-seq": 1, "format-output": 1, "format-mode": 1, v: 1, "gpu": 1 };
  const [sub, rest] = bioSub(args, takes);
  const { operands } = bioScan(rest, takes);
  const at = /^(?:easy-search|easy-taxonomy|search|taxonomy|easy-multimer-search)$/.test(sub) ? 2
    : /^(?:convertalis|result2flat)$/.test(sub) ? 3
    : /^(?:easy-cluster|easy-linclust|createdb|cluster|linclust|createtsv|result2repseq|databases|createindex)$/.test(sub)
      ? (sub === "createtsv" || sub === "result2repseq" ? 2 : 1)
    : -1;
  return at === -1 ? [] : bioTargets([operands[at]]);
}

/** bgzip: the compressed or decompressed file beside its input; `-c` prints and a reindex writes `.gzi`. */
function bgzipWrites(args: string[]): string[] {
  const takes = { l: 1, "@": 1, threads: 1, I: 1, index: 1, "index-name": 1 };
  const scan = bioScan(args, takes);
  if (scan.flags.has("c") || scan.flags.has("stdout") || scan.flags.has("test") || scan.flags.has("t")) return [];
  const named = bioNamed(scan, "I", "index", "index-name");
  const input = scan.operands[0];
  if (input === undefined) return bioTargets(named);
  if (scan.flags.has("r") || scan.flags.has("reindex")) return bioTargets([...named, `${input}.gzi`]);
  const output = scan.flags.has("d") || scan.flags.has("decompress")
    ? input.replace(/\.gz$/i, "") : `${input}.gz`;
  return bioTargets([...named, output]);
}

/** tabix: the index beside a file it indexes; a region or a list request prints instead. */
function tabixWrites(args: string[]): string[] {
  const takes = { p: 1, preset: 1, s: 1, seq: 1, b: 1, begin: 1, e: 1, end: 1, S: 1, skip: 1, c: 1, comment: 1, r: 1, region: 1 };
  const scan = bioScan(args, takes);
  if (scan.flags.has("l") || scan.flags.has("list-chroms") || scan.flags.has("H") || scan.flags.has("only-header")) return [];
  const input = scan.operands[0];
  if (input === undefined || scan.operands.length > 1) return [];
  return bioTargets([`${input}.${scan.flags.has("C") || scan.flags.has("csi") ? "csi" : "tbi"}`]);
}

/** MACS2: the peaks file under a callpeak name and output directory, or the output its other forms name. */
function macs2Writes(args: string[]): string[] {
  const takes = { t: 1, treatment: 1, c: 1, control: 1, n: 1, name: 1, outdir: 1, g: 1, q: 1, p: 1, f: 1, format: 1, s: 1, bw: 1, o: 1, ofile: 1, i: 1, ifile: 1, m: 1, method: 1, rfile: 1, "keep-dup": 1, "buffer-size": 1 };
  const [sub, rest] = bioSub(args, takes);
  const scan = bioScan(rest, takes);
  if (sub === "callpeak") {
    const name = bioNamed(scan, "n", "name")[0] ?? "NA";
    return bioTargets([bioUnder(bioNamed(scan, "outdir")[0], `${name}_peaks.xls`)]);
  }
  return bioTargets(bioNamed(scan, "o", "ofile", "rfile"));
}

/** BUSCO: the run directory under its output path, named by `-o`. */
function buscoWrites(args: string[]): string[] {
  const takes = { i: 1, "in": 1, o: 1, out: 1, l: 1, lineage_dataset: 1, m: 1, mode: 1, c: 1, cpu: 1, out_path: 1, download_path: 1, config: 1, e: 1, evalue: 1 };
  const scan = bioScan(args, takes);
  const name = bioNamed(scan, "o", "out")[0];
  return name === undefined ? [] : bioTargets([bioUnder(bioNamed(scan, "out_path")[0], name)]);
}

/** CheckM: the output folder a lineage workflow fills, or the file a qa report names. */
function checkmWrites(args: string[]): string[] {
  const takes = { f: 1, file: 1, t: 1, threads: 1, x: 1, extension: 1, "tab_table": 0 };
  const [sub, rest] = bioSub(args, takes);
  const scan = bioScan(rest, takes);
  const named = bioNamed(scan, "f", "file");
  if (named.length) return bioTargets(named);
  if (/^(?:lineage_wf|taxonomy_wf|tree|analyze)$/.test(sub)) return bioTargets([scan.operands[1]]);
  return [];
}

/** Salmon and kallisto: an index directory, or the quantification directory a run fills. */
function quantWrites(verb: string, args: string[]): string[] {
  const takes = { i: 1, index: 1, o: 1, output: 1, t: 1, transcripts: 1, l: 1, libType: 1, "1": 1, "2": 1, p: 1, threads: 1, b: 1, bootstrap: 1, k: 1, x: 1, technology: 1, tgMap: 1, g: 1, geneMap: 1, a: 1, targets: 1 };
  const [sub, rest] = bioSub(args, takes);
  const scan = bioScan(rest, takes);
  if (sub === "index") return bioTargets(bioNamed(scan, "i", "index"));
  if (/^(?:quant|alevin|bus|pseudo)$/.test(sub)) return bioTargets(bioNamed(scan, "o", "output"));
  void verb;
  return [];
}

/** A BBTools script: the `out=`/`out1=`/`out2=` reads and the stats files it names. */
const bbtoolsWrites = (args: string[]) =>
  bioKeyValues(args, ["out", "out1", "out2", "stats", "covstats", "hist", "outhist", "bhist", "qhist"]);

/** VSEARCH: each output file its many `--…out` settings name. */
const vsearchWrites = bioNamedOutput(
  { db: 1, id: 1, threads: 1, "usearch-global": 1, derep_fulllength: 1, cluster_fast: 1, cluster_size: 1, uchime_ref: 1, uchime_denovo: 1, fastq_mergepairs: 1, fastq_filter: 1, sortbysize: 1, reverse: 1, output: 1, blast6out: 1, alnout: 1, samout: 1, uc: 1, centroids: 1, consensus: 1, nonchimeras: 1, chimeras: 1, fastqout: 1, fastaout: 1, otutabout: 1, biomout: 1, mothur_shared_out: 1, matched: 1, notmatched: 1, dbmatched: 1, dbnotmatched: 1, userout: 1, log: 1, "sizeout": 0 },
  ["output", "blast6out", "alnout", "samout", "uc", "centroids", "consensus", "nonchimeras", "chimeras",
    "fastqout", "fastaout", "otutabout", "biomout", "mothur_shared_out", "matched", "notmatched",
    "dbmatched", "dbnotmatched", "userout", "log"]);

/** EMBOSS: an `-outfile`, or the second operand a seqret-like conversion writes. */
function embossWrites(verb: string, args: string[]): string[] {
  const takes = { outfile: 1, asequence: 1, bsequence: 1, sequence: 1, gapopen: 1, gapextend: 1, datafile: 1, sbegin1: 1, send1: 1, sbegin2: 1, send2: 1, osformat: 1, oformat: 1, table: 1, frame: 1, minsize: 1, maxsize: 1, enzyme: 1, primers: 1, product: 1 };
  const scan = bioScan(args, takes, true);
  const named = bioNamed(scan, "outfile");
  if (named.length) return bioTargets(named);
  if (/^(?:seqret|transeq|revseq|getorf|revseq|extractseq|degapseq)$/.test(verb)) {
    return scan.operands.length >= 2 ? bioTargets([scan.operands[1]]) : [];
  }
  return [];
}

/** liftOver: the converted file and the unmapped file after its input and chain. */
function liftoverWrites(args: string[]): string[] {
  const scan = bioScan(args, { minMatch: 1, minBlocks: 1, minSizeT: 1, minSizeQ: 1, fudgeThick: 1 }, true);
  return bioTargets([scan.operands[2], scan.operands[3]]);
}

/** CrossMap: the converted file after its chain and input, past a reference for VCF. */
function crossmapWrites(args: string[]): string[] {
  const [sub, rest] = bioSub(args, { chromid: 1, "no-comp-alleles": 0 });
  const { operands } = bioScan(rest, { chromid: 1 });
  return bioTargets([operands[sub === "vcf" ? 3 : 2]]);
}

/**
 * The bioinformatics tools, each with where its output goes: the alignment, variant, count, assembly,
 * index, report or prefix it writes. One table, so a source a command reads is never mistaken for the
 * file it writes, and a form that prints to stdout names nothing.
 */
const BIO_TOOLS: Record<string, (args: string[]) => string[]> = {
  samtools: samtoolsWrites,
  bcftools: bcftoolsWrites,
  bedtools: bedtoolsWrites,
  gatk: gatkWrites,
  picard: picardWrites,
  qiime: qiimeWrites,
  STAR: starWrites,
  fastqc: fastqcWrites,
  multiqc: multiqcWrites,
  fastp: fastpWrites,
  trimmomatic: trimmomaticWrites,
  diamond: diamondWrites,
  mmseqs: mmseqsWrites,
  foldseek: mmseqsWrites,
  bgzip: bgzipWrites,
  tabix: tabixWrites,
  macs2: macs2Writes,
  busco: buscoWrites,
  checkm: checkmWrites,
  salmon: (args) => quantWrites("salmon", args),
  kallisto: (args) => quantWrites("kallisto", args),
  vsearch: vsearchWrites,
  liftOver: liftoverWrites,
  "CrossMap.py": crossmapWrites,
  CrossMap: crossmapWrites,
  // BLAST and its databases: a search, database build or formatter names its output with `-out`.
  blastn: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1, max_target_seqs: 1, task: 1, word_size: 1, perc_identity: 1, qcov_hsp_perc: 1 }, ["out"], true),
  blastp: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1, max_target_seqs: 1, task: 1 }, ["out"], true),
  blastx: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1, max_target_seqs: 1 }, ["out"], true),
  tblastn: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1, max_target_seqs: 1 }, ["out"], true),
  tblastx: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1, max_target_seqs: 1 }, ["out"], true),
  psiblast: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1, num_iterations: 1, out_pssm: 1, out_ascii_pssm: 1, save_pssm_after_last_round: 0 }, ["out", "out_pssm", "out_ascii_pssm"], true),
  rpsblast: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1 }, ["out"], true),
  deltablast: bioNamedOutput({ query: 1, db: 1, out: 1, evalue: 1, outfmt: 1, num_threads: 1, rpsdb: 1 }, ["out"], true),
  makeblastdb: bioNamedOutput({ "in": 1, out: 1, dbtype: 1, title: 1, taxid: 1, taxid_map: 1, blastdb_version: 1 }, ["out"], true),
  blastdbcmd: bioNamedOutput({ db: 1, entry: 1, entry_batch: 1, out: 1, outfmt: 1, range: 1, strand: 1 }, ["out"], true),
  blastdb_aliastool: bioNamedOutput({ dblist: 1, dbtype: 1, out: 1, title: 1, gilist: 1, seqidlist: 1, taxidlist: 1 }, ["out"], true),
  blast_formatter: bioNamedOutput({ archive: 1, out: 1, outfmt: 1, max_target_seqs: 1 }, ["out"], true),
  windowmasker: bioNamedOutput({ "in": 1, out: 1, ustat: 1, informat: 1, outfmt: 1, mem: 1, smem: 1, window: 1 }, ["out"], true),
  // Aligners and their indexes. A stdout aligner (bwa mem, lastal) names nothing until a redirect counts it.
  bwa: (args) => {
    const takes = { p: 1, a: 1, t: 1, k: 1, w: 1, d: 1, r: 1, c: 1, A: 1, B: 1, O: 1, E: 1, L: 1, U: 1, R: 1, I: 1, v: 1 };
    const [sub, rest] = bioSub(args, takes);
    if (sub !== "index") return [];
    const scan = bioScan(rest, takes);
    return bioTargets([bioNamed(scan, "p")[0] ?? scan.operands[0]]);
  },
  "bwa-mem2": (args) => {
    const takes = { p: 1, t: 1, k: 1, R: 1, v: 1 };
    const [sub, rest] = bioSub(args, takes);
    if (sub !== "index") return [];
    const scan = bioScan(rest, takes);
    return bioTargets([bioNamed(scan, "p")[0] ?? scan.operands[0]]);
  },
  bowtie2: bioNamedOutput(
    { x: 1, "1": 1, "2": 1, U: 1, S: 1, p: 1, threads: 1, un: 1, al: 1, "un-conc": 1, "al-conc": 1, "met-file": 1, "rg-id": 1, rg: 1, "maxins": 1, "minins": 1, seed: 1 },
    ["S", "un", "al", "un-conc", "al-conc", "met-file"]),
  hisat2: bioNamedOutput(
    { x: 1, "1": 1, "2": 1, U: 1, S: 1, p: 1, threads: 1, un: 1, al: 1, "un-conc": 1, "al-conc": 1, "met-file": 1, "rg-id": 1, rg: 1, "known-splicesite-infile": 1, "novel-splicesite-outfile": 1, "novel-splicesite-infile": 1, "summary-file": 1, "new-summary": 0 },
    ["S", "un", "al", "un-conc", "al-conc", "met-file", "novel-splicesite-outfile", "summary-file"]),
  "bowtie2-build": bioOperandAt(1, { p: 1, threads: 1, seed: 1, "bmax": 1, "dcv": 1, "nodc": 0, "large-index": 0 }),
  "hisat2-build": bioOperandAt(1, { p: 1, snp: 1, haplotype: 1, ss: 1, exon: 1, seed: 1, "large-index": 0 }),
  bowtie: (args) => {
    const takes = { p: 1, threads: 1, m: 1, k: 1, v: 1, e: 1, seed: 1, un: 1, al: 1, "maxins": 1, "minins": 1 };
    const scan = bioScan(args, takes);
    return bioTargets([scan.operands[2], ...bioNamed(scan, "un", "al")]);
  },
  "bowtie-build": bioOperandAt(1, { p: 1, threads: 1, seed: 1 }),
  minimap2: bioNamedOutput(
    { o: 1, d: 1, t: 1, x: 1, k: 1, w: 1, m: 1, n: 1, s: 1, K: 1, I: 1, "split-prefix": 1, "junc-bed": 1, "junc-bonus": 1, R: 1, "secondary": 1 },
    ["o", "d", "split-prefix"]),
  lastdb: bioOperandAt(0, { P: 1, u: 1, R: 1, c: 0, w: 1, m: 1, Q: 1 }),
  "subread-align": bioNamedOutput({ i: 1, r: 1, R: 1, o: 1, T: 1, t: 1, d: 1, D: 1, M: 1, I: 1, n: 1, m: 1, p: 1, P: 1 }, ["o"]),
  "subread-buildindex": bioNamedOutput({ o: 1, g: 1, M: 1, "indexSplit": 0 }, ["o"]),
  featureCounts: bioNamedOutput(
    { a: 1, o: 1, T: 1, t: 1, g: 1, F: 1, s: 1, d: 1, D: 1, "extraAttributes": 1, "tmpDir": 1, "largestOverlap": 0 },
    ["o"]),
  pbmm2: (args) => {
    const takes = { preset: 1, j: 1, threads: 1, rg: 1, sample: 1, "sort-memory": 1, "unmapped": 0, sort: 0 };
    const [sub, rest] = bioSub(args, takes);
    const { operands } = bioScan(rest, takes);
    if (sub === "align") return bioTargets([operands[2]]);
    if (sub === "index") return bioTargets([operands[1]]);
    return [];
  },
  // Trimming, QC and read filtering.
  cutadapt: bioNamedOutput(
    { o: 1, output: 1, p: 1, "paired-output": 1, a: 1, adapter: 1, g: 1, A: 1, G: 1, j: 1, cores: 1, m: 1, "minimum-length": 1, M: 1, "maximum-length": 1, q: 1, "quality-cutoff": 1, e: 1, "error-rate": 1, O: 1, overlap: 1, "info-file": 1, "rest-file": 1, "too-short-output": 1, "too-long-output": 1, "untrimmed-output": 1, "untrimmed-paired-output": 1, "wildcard-file": 1, "discard-trimmed": 0, "discard-untrimmed": 0 },
    ["o", "output", "p", "paired-output", "info-file", "rest-file", "too-short-output", "too-long-output", "untrimmed-output", "untrimmed-paired-output"]),
  "trim_galore": bioNamedOutput(
    { o: 1, output_dir: 1, a: 1, adapter: 1, a2: 1, adapter2: 1, q: 1, quality: 1, length: 1, e: 1, error_rate: 1, j: 1, cores: 1, basename: 1, clip_R1: 1, clip_R2: 1, "three_prime_clip_R1": 1, "three_prime_clip_R2": 1 },
    ["o", "output_dir"]),
  sickle: (args) => {
    const takes = { f: 1, r: 1, t: 1, o: 1, p: 1, s: 1, q: 1, l: 1, x: 1, n: 1, g: 0 };
    const [sub, rest] = bioSub(args, takes);
    if (sub !== "pe" && sub !== "se") return [];
    return bioTargets(bioNamed(bioScan(rest, takes), "o", "p", "s"));
  },
  "seqkit": bioNamedOutput(
    { o: 1, "out-file": 1, O: 1, "out-dir": 1, j: 1, threads: 1, p: 1, pattern: 1, s: 1, seed: 1, n: 1, number: 1, w: 1, "line-width": 1, "seq-type": 1, "id-regexp": 1, "by-size": 1, "by-part": 1 },
    ["o", "out-file", "O", "out-dir"]),
  // FASTX-Toolkit and prinseq name an output file or prefix.
  fastq_quality_trimmer: bioNamedOutput({ i: 1, o: 1, t: 1, l: 1, Q: 1 }, ["o"]),
  fastq_quality_filter: bioNamedOutput({ i: 1, o: 1, q: 1, p: 1, Q: 1 }, ["o"]),
  fastx_clipper: bioNamedOutput({ i: 1, o: 1, a: 1, l: 1, Q: 1, M: 1 }, ["o"]),
  fastx_collapser: bioNamedOutput({ i: 1, o: 1, Q: 1 }, ["o"]),
  fastx_renamer: bioNamedOutput({ i: 1, o: 1, n: 1, Q: 1 }, ["o"]),
  fastx_reverse_complement: bioNamedOutput({ i: 1, o: 1, Q: 1 }, ["o"]),
  fasta_formatter: bioNamedOutput({ i: 1, o: 1, w: 1 }, ["o"]),
  fasta_nucleotide_changer: bioNamedOutput({ i: 1, o: 1, d: 1 }, ["o"]),
  fastq_to_fasta: bioNamedOutput({ i: 1, o: 1, Q: 1, n: 0 }, ["o"]),
  "prinseq-lite.pl": bioNamedOutput(
    { fastq: 1, fasta: 1, out_good: 1, out_bad: 1, out_bad2: 1, graph_data: 1, min_len: 1, min_qual_mean: 1, trim_qual_right: 1, trim_qual_window: 1, lc_method: 1, lc_threshold: 1, seq_id: 1 },
    ["out_good", "out_bad", "out_bad2", "graph_data"], true),
  // BBTools scripts take key=value settings.
  "bbduk.sh": bbtoolsWrites, "bbduk2.sh": bbtoolsWrites, "bbmap.sh": bbtoolsWrites,
  "bbmerge.sh": bbtoolsWrites, "reformat.sh": bbtoolsWrites, "clumpify.sh": bbtoolsWrites,
  "tadpole.sh": bbtoolsWrites, "bbnorm.sh": bbtoolsWrites, "dedupe.sh": bbtoolsWrites,
  "filterbyname.sh": bbtoolsWrites, "rename.sh": bbtoolsWrites, "sortbyname.sh": bbtoolsWrites,
  "repair.sh": bbtoolsWrites, "shuffle.sh": bbtoolsWrites, "bbwrap.sh": bbtoolsWrites,
  // Assembly and annotation.
  "spades.py": bioNamedOutput({ o: 1, "output-dir": 1, "1": 1, "2": 1, s: 1, k: 1, t: 1, threads: 1, m: 1, memory: 1, "pe1-1": 1, "pe1-2": 1, "pe1-s": 1, "sanger": 1, "pacbio": 1, "nanopore": 1, "trusted-contigs": 1, "untrusted-contigs": 1, "only-assembler": 0, "careful": 0, "meta": 0, "rna": 0, "plasmid": 0 }, ["o", "output-dir"]),
  "metaspades.py": bioNamedOutput({ o: 1, "1": 1, "2": 1, s: 1, k: 1, t: 1, threads: 1, m: 1, memory: 1 }, ["o"]),
  "rnaspades.py": bioNamedOutput({ o: 1, "1": 1, "2": 1, s: 1, k: 1, t: 1, threads: 1, m: 1, memory: 1 }, ["o"]),
  "plasmidspades.py": bioNamedOutput({ o: 1, "1": 1, "2": 1, s: 1, k: 1, t: 1, threads: 1, m: 1, memory: 1 }, ["o"]),
  megahit: (args) => {
    const takes = { o: 1, "out-dir": 1, "out-prefix": 1, "1": 1, "2": 1, r: 1, read: 1, t: 1, num_cpu_threads: 1, m: 1, memory: 1, "k-list": 1, "min-count": 1, "presets": 1 };
    const scan = bioScan(args, takes);
    const named = bioNamed(scan, "o", "out-dir");
    return bioTargets(named.length ? named : ["megahit_out"]);
  },
  flye: bioNamedOutput({ o: 1, "out-dir": 1, "pacbio-raw": 1, "pacbio-corr": 1, "pacbio-hifi": 1, "nano-raw": 1, "nano-corr": 1, "nano-hq": 1, "genome-size": 1, threads: 1, iterations: 1, "min-overlap": 1, "meta": 0, "plasmids": 0 }, ["o", "out-dir"]),
  canu: bioNamedOutput({ d: 1, p: 1, "genomeSize": 1, "pacbio": 1, "pacbio-hifi": 1, "nanopore": 1, "maxThreads": 1, "maxMemory": 1, "useGrid": 1 }, ["d"]),
  hifiasm: bioNamedOutput({ o: 1, t: 1, "primary": 0, "n-hap": 1, "hg-size": 1, "telo-m": 1 }, ["o"]),
  unicycler: bioNamedOutput({ o: 1, out: 1, "1": 1, "2": 1, s: 1, l: 1, t: 1, threads: 1, mode: 1, kmers: 1, "min_fasta_length": 1, "keep": 1 }, ["o", "out"]),
  skesa: bioNamedOutput({ reads: 1, contigs_out: 1, cores: 1, memory: 1, kmer: 1, "min_kmer": 1, "max_kmer": 1, "steps": 1, "use_paired_ends": 0 }, ["contigs_out"]),
  shovill: bioNamedOutput({ outdir: 1, R1: 1, R2: 1, cpus: 1, ram: 1, assembler: 1, depth: 1, minlen: 1, mincov: 1, namefmt: 1, force: 0 }, ["outdir"]),
  velveth: bioOperandAt(0, { "shortPaired": 0, "short": 0, "long": 0, "fastq": 0, "fasta": 0, "create_binary": 0, "strand_specific": 0 }),
  velvetg: bioOperandAt(0, { cov_cutoff: 1, exp_cov: 1, min_contig_lgth: 1, ins_length: 1, read_trkg: 1, amos_file: 1, unused_reads: 1 }),
  ABYSS: bioNamedOutput({ o: 1, k: 1, j: 1, q: 1, c: 1, e: 1, t: 1, s: 1, n: 1, b: 1 }, ["o"]),
  wtdbg2: bioNamedOutput({ i: 1, o: 1, t: 1, x: 1, g: 1, L: 1, e: 1, S: 1 }, ["o"]),
  prokka: bioNamedOutput({ outdir: 1, prefix: 1, cpus: 1, kingdom: 1, genus: 1, species: 1, strain: 1, locustag: 1, evalue: 1, "proteins": 1, "hmms": 1, "force": 0, "metagenome": 0 }, ["outdir"]),
  bakta: bioNamedOutput({ o: 1, output: 1, db: 1, prefix: 1, threads: 1, genus: 1, species: 1, strain: 1, plasmid: 1, "force": 0 }, ["o", "output"]),
  "quast.py": bioNamedOutput({ o: 1, "output-dir": 1, r: 1, reference: 1, g: 1, genes: 1, t: 1, threads: 1, "min-contig": 1, "min-alignment": 1, labels: 1, "est-ref-size": 1 }, ["o", "output-dir"]),
  "metaquast.py": bioNamedOutput({ o: 1, "output-dir": 1, r: 1, reference: 1, t: 1, threads: 1, "max-ref-number": 1 }, ["o", "output-dir"]),
  gtdbtk: (args) => bioTargets(bioNamed(bioScan(args, { genome_dir: 1, out_dir: 1, cpus: 1, x: 1, extension: 1, batchfile: 1, "prefix": 1, "mash_db": 1 }), "out_dir")),
  // Transcript assembly and quantification.
  stringtie: bioNamedOutput({ o: 1, A: 1, C: 1, b: 1, p: 1, G: 1, L: 1, m: 1, a: 1, j: 1, f: 1, c: 1, s: 1, x: 1, "merge": 0, e: 0, B: 0 }, ["o", "A", "C", "b"]),
  gffread: bioNamedOutput({ o: 1, w: 1, y: 1, x: 1, g: 1, "genome": 1, "tlf": 0, T: 0, "merge": 0, "cluster-only": 0, "keep-exon-attrs": 0 }, ["o", "w", "y", "x"]),
  gffcompare: bioNamedOutput({ o: 1, r: 1, s: 1, e: 1, d: 1, p: 1, "strict-match": 0, "chr-stats": 0 }, ["o"]),
  cuffcompare: bioNamedOutput({ o: 1, r: 1, s: 1, e: 1, d: 1, p: 1 }, ["o"]),
  "rsem-prepare-reference": bioLastOperand({ gtf: 1, "transcript-to-gene-map": 1, "bowtie2": 0, "star": 0, "bowtie": 0, p: 1, "num-threads": 1 }),
  "rsem-calculate-expression": bioLastOperand({ p: 1, "num-threads": 1, "paired-end": 0, "bowtie2": 0, "star": 0, "append-names": 0, "estimate-rspd": 0, "no-bam-output": 0, "seed": 1, "fragment-length-mean": 1, "fragment-length-sd": 1 }),
  "rsem-plot-model": bioLastOperand({}),
  // Variant calling and annotation beyond GATK, Picard and bcftools.
  freebayes: bioNamedOutput({ f: 1, "fasta-reference": 1, b: 1, bam: 1, L: 1, "bam-list": 1, v: 1, vcf: 1, t: 1, targets: 1, r: 1, region: 1, p: 1, ploidy: 1, "min-alternate-count": 1, "min-alternate-fraction": 1, "haplotype-length": 1 }, ["v", "vcf"]),
  octopus: bioNamedOutput({ R: 1, reference: 1, I: 1, reads: 1, o: 1, output: 1, threads: 1, "forest": 1, "regions-file": 1, L: 1 }, ["o", "output"]),
  Platypus: (args) => bioTargets(bioNamed(bioScan(args, { output: 1, bamFiles: 1, refFile: 1, regions: 1, nCPU: 1, minReads: 1 }), "output")),
  lofreq: (args) => {
    const takes = { f: 1, o: 1, i: 1, d: 1, "call-indels": 0, "pp-threads": 1, q: 1, Q: 1, m: 1, "min-cov": 1 };
    const [sub, rest] = bioSub(args, takes);
    return /^(?:call|filter|indelqual|viterbi|alnqual|somatic)$/.test(sub)
      ? bioTargets(bioNamed(bioScan(rest, takes), "o")) : [];
  },
  run_deepvariant: bioNamedOutput({ output_vcf: 1, output_gvcf: 1, reads: 1, ref: 1, model_type: 1, num_shards: 1, regions: 1, sample_name: 1, "intermediate_results_dir": 1, "logging_dir": 1 }, ["output_vcf", "output_gvcf", "intermediate_results_dir"]),
  "configureStrelkaGermlineWorkflow.py": bioNamedOutput({ bam: 1, referenceFasta: 1, runDir: 1, callRegions: 1, exome: 0 }, ["runDir"]),
  "configureStrelkaSomaticWorkflow.py": bioNamedOutput({ normalBam: 1, tumorBam: 1, referenceFasta: 1, runDir: 1, callRegions: 1, exome: 0 }, ["runDir"]),
  "configManta.py": bioNamedOutput({ bam: 1, normalBam: 1, tumorBam: 1, referenceFasta: 1, runDir: 1, callRegions: 1, exome: 0 }, ["runDir"]),
  "run_clair3.sh": bioNamedOutput({ output: 1, bam_fn: 1, ref_fn: 1, threads: 1, platform: 1, model_path: 1, bed_fn: 1, sample_name: 1, "include_all_ctgs": 0 }, ["output"]),
  vep: bioNamedOutput({ i: 1, input_file: 1, o: 1, output_file: 1, stats_file: 1, dir_cache: 1, dir: 1, species: 1, assembly: 1, format: 1, buffer_size: 1, fork: 1, cache: 0, offline: 0, vcf: 0, force_overwrite: 0, everything: 0 }, ["o", "output_file", "stats_file"]),
  "table_annovar.pl": bioNamedOutput({ out: 1, buildver: 1, protocol: 1, operation: 1, nastring: 1, otherinfo: 0, csvout: 0, remove: 0, "polish": 0, "xref": 1 }, ["out"], true),
  "annotate_variation.pl": bioNamedOutput({ out: 1, buildver: 1, dbtype: 1, "geneanno": 0, "filter": 0, "regionanno": 0, "splicing_threshold": 1 }, ["out"], true),
  snpEff: bioNamedOutput({ stats: 1, csvStats: 1, c: 1, config: 1, v: 0, "noStats": 0, "canon": 0, "lof": 0, "ud": 1, "o": 1 }, ["stats", "csvStats"], true),
  GenomeAnalysisTK: bioNamedOutput({ T: 1, R: 1, I: 1, o: 1, out: 1, L: 1, D: 1, nt: 1, nct: 1, "knownSites": 1 }, ["o", "out"], true),
  // Profile, motif and sequence search.
  hmmsearch: bioNamedOutput({ o: 1, tblout: 1, domtblout: 1, pfamtblout: 1, A: 1, E: 1, T: 1, cpu: 1, "domE": 1, "domT": 1, Z: 1, "seed": 1 }, ["o", "tblout", "domtblout", "pfamtblout", "A"]),
  hmmscan: bioNamedOutput({ o: 1, tblout: 1, domtblout: 1, pfamtblout: 1, A: 1, E: 1, T: 1, cpu: 1, "domE": 1, "domT": 1, Z: 1 }, ["o", "tblout", "domtblout", "pfamtblout", "A"]),
  phmmer: bioNamedOutput({ o: 1, tblout: 1, domtblout: 1, A: 1, E: 1, T: 1, cpu: 1 }, ["o", "tblout", "domtblout", "A"]),
  jackhmmer: bioNamedOutput({ o: 1, tblout: 1, domtblout: 1, A: 1, E: 1, T: 1, cpu: 1, N: 1, "chkhmm": 1, "chkali": 1 }, ["o", "tblout", "domtblout", "A", "chkhmm", "chkali"]),
  nhmmer: bioNamedOutput({ o: 1, tblout: 1, A: 1, E: 1, T: 1, cpu: 1 }, ["o", "tblout", "A"]),
  hmmbuild: bioOperandAt(0, { cpu: 1, n: 1, symfrac: 1, fragthresh: 1, "seed": 1, "wnone": 0, "wgiven": 0, "wblosum": 0, "wpb": 0, "wgsc": 0, "enone": 0, "elimit": 0, "eclust": 0 }),
  hmmpress: (args) => {
    const input = bioScan(args, {}).operands[0];
    return input === undefined ? [] : bioTargets([`${input}.h3f`]);
  },
  hmmalign: bioNamedOutput({ o: 1, "outformat": 1, "trim": 0, "amino": 0, "dna": 0, "rna": 0 }, ["o"]),
  hmmemit: bioNamedOutput({ o: 1, N: 1, "seed": 1, "consensus": 0, "popen": 1, "pextend": 1 }, ["o"]),
  hmmconvert: bioNamedOutput({ o: 1, "binary": 0, "ascii": 0 }, ["o"]),
  hmmfetch: bioNamedOutput({ o: 1, f: 1, "index": 0 }, ["o"]),
  cmsearch: bioNamedOutput({ o: 1, tblout: 1, A: 1, E: 1, T: 1, cpu: 1, Z: 1, "toponly": 0, "bottomonly": 0 }, ["o", "tblout", "A"]),
  cmscan: bioNamedOutput({ o: 1, tblout: 1, A: 1, E: 1, T: 1, cpu: 1, Z: 1, "clanin": 1 }, ["o", "tblout", "A"]),
  cmbuild: bioOperandAt(0, { cpu: 1, n: 1, F: 0, "refine": 1, "enone": 0, "ere": 1, "eset": 1 }),
  cmpress: (args) => {
    const input = bioScan(args, {}).operands[0];
    return input === undefined ? [] : bioTargets([`${input}.i1f`]);
  },
  cmalign: bioNamedOutput({ o: 1, "outformat": 1, "sfile": 1, "tfile": 1, "ifile": 1, "elfile": 1, "small": 0 }, ["o", "sfile", "tfile", "ifile", "elfile"]),
  cmemit: bioNamedOutput({ o: 1, N: 1, "seed": 1, "consensus": 0, "aligned": 0 }, ["o"]),
  cmconvert: bioNamedOutput({ o: 1, "binary": 0, "ascii": 0 }, ["o"]),
  // Clustering and dereplication.
  "cd-hit": bioNamedOutput({ i: 1, o: 1, c: 1, n: 1, T: 1, M: 1, d: 1, s: 1, aL: 1, aS: 1, g: 1, r: 1, p: 1 }, ["o"]),
  "cd-hit-est": bioNamedOutput({ i: 1, o: 1, c: 1, n: 1, T: 1, M: 1, d: 1, s: 1, r: 1, p: 1 }, ["o"]),
  "cd-hit-2d": bioNamedOutput({ i: 1, i2: 1, o: 1, c: 1, n: 1, T: 1, M: 1, s: 1, s2: 1 }, ["o"]),
  "psi-cd-hit": bioNamedOutput({ i: 1, o: 1, c: 1, T: 1, exec: 1, "blp": 1, "para": 1 }, ["o"], true),
  // Alignment and phylogenetics. MAFFT and a bare FastTree print.
  muscle: bioNamedOutput({ align: 1, output: 1, "in": 1, out: 1, super5: 1, profile: 0, "maxiters": 1, "threads": 1, "perm": 1, "stratified": 0 }, ["output", "out"], true),
  clustalo: bioNamedOutput({ i: 1, infile: 1, o: 1, outfile: 1, outfmt: 1, threads: 1, iter: 1, "guidetree-out": 1, "distmat-out": 1, "clustering-out": 1, force: 0, auto: 0 }, ["o", "outfile", "guidetree-out", "distmat-out", "clustering-out"]),
  clustalw: bioNamedOutput({ INFILE: 1, OUTFILE: 1, OUTPUT: 1, TYPE: 1, ALIGN: 0, TREE: 0, BOOTSTRAP: 1, NEWTREE: 1, USETREE: 1 }, ["OUTFILE", "NEWTREE"], true),
  kalign: bioNamedOutput({ i: 1, input: 1, o: 1, output: 1, f: 1, format: 1, t: 1, threads: 1, gpo: 1, gpe: 1, tgpe: 1 }, ["o", "output"]),
  famsa: bioLastOperand({ t: 1, threads: 1, gt: 0, "refine_mode": 1, "medoid_threshold": 1, "cluster_threshold": 1 }),
  prank: bioNamedOutput({ d: 1, o: 1, t: 1, f: 1, "support": 0, "codon": 0, "F": 0, "showtree": 0, "showanc": 0 }, ["o"], true),
  "t_coffee": bioNamedOutput({ output: 1, outfile: 1, outorder: 1, mode: 1, method: 1, seq: 1, in: 1, "n_core": 1 }, ["outfile"], true),
  FastTree: bioNamedOutput({ out: 1, log: 1, nt: 0, gtr: 0, wag: 0, lg: 0, gamma: 0, seed: 1, n: 1, "spr": 1, "mlacc": 1, "slownni": 0 }, ["out", "log"], true),
  VeryFastTree: bioNamedOutput({ out: 1, log: 1, nt: 0, gtr: 0, gamma: 0, seed: 1, threads: 1 }, ["out", "log"], true),
  FastTreeMP: bioNamedOutput({ out: 1, log: 1, nt: 0, gtr: 0, gamma: 0, seed: 1 }, ["out", "log"], true),
  iqtree2: (args) => {
    const takes = { s: 1, m: 1, prefix: 1, pre: 1, B: 1, bb: 1, T: 1, nt: 1, seed: 1, o: 1, outgroup: 1, "redo": 0, "safe": 0, "alrt": 1, "abayes": 0, "asr": 0 };
    const scan = bioScan(args, takes, true);
    const prefix = bioNamed(scan, "prefix", "pre")[0] ?? bioNamed(scan, "s")[0];
    return prefix === undefined ? [] : bioTargets([`${prefix}.treefile`]);
  },
  iqtree: (args) => {
    const takes = { s: 1, m: 1, prefix: 1, pre: 1, b: 1, bb: 1, nt: 1, seed: 1, o: 1, redo: 0, alrt: 1 };
    const scan = bioScan(args, takes, true);
    const prefix = bioNamed(scan, "prefix", "pre")[0] ?? bioNamed(scan, "s")[0];
    return prefix === undefined ? [] : bioTargets([`${prefix}.treefile`]);
  },
  raxmlHPC: (args) => {
    const takes = { s: 1, n: 1, m: 1, w: 1, p: 1, b: 1, x: 1, N: 1, T: 1, o: 1, q: 1, t: 1, f: 1, a: 1, e: 1, c: 1 };
    const scan = bioScan(args, takes);
    const name = bioNamed(scan, "n")[0];
    return name === undefined ? [] : bioTargets([bioUnder(bioNamed(scan, "w")[0], `RAxML_bestTree.${name}`)]);
  },
  "raxml-ng": (args) => {
    const takes = { msa: 1, model: 1, prefix: 1, threads: 1, seed: 1, bs_trees: 1, tree: 1, "redo": 0, "force": 0, "parse": 0, "check": 0, "evaluate": 0, "search": 0, "all": 0, "bootstrap": 0 };
    const scan = bioScan(args, takes);
    const prefix = bioNamed(scan, "prefix")[0] ?? bioNamed(scan, "msa")[0];
    return prefix === undefined ? [] : bioTargets([`${prefix}.raxml.bestTree`]);
  },
  phyml: (args) => {
    const takes = { i: 1, input: 1, d: 1, datatype: 1, m: 1, model: 1, b: 1, bootstrap: 1, run_id: 1, "no_memory_check": 0, "quiet": 0 };
    const scan = bioScan(args, takes);
    const input = bioNamed(scan, "i", "input")[0];
    return input === undefined ? [] : bioTargets([`${input}_phyml_tree.txt`]);
  },
  // Population genetics and GWAS: a named prefix, and ADMIXTURE's files where it runs.
  plink: bioNamedOutput({ out: 1, bfile: 1, file: 1, vcf: 1, ped: 1, map: 1, bed: 1, bim: 1, fam: 1, "make-bed": 0, recode: 0, freq: 0, assoc: 0, logistic: 0, linear: 0, pca: 0, mds: 0, genome: 0, hardy: 0, missing: 0, "extract": 1, "exclude": 1, "keep": 1, "remove": 1, "pheno": 1, "covar": 1, "maf": 1, "geno": 1, "mind": 1, "hwe": 1, "threads": 1 }, ["out"]),
  plink2: bioNamedOutput({ out: 1, bfile: 1, pfile: 1, vcf: 1, "make-bed": 0, "make-pgen": 0, freq: 0, glm: 0, pca: 0, king: 0, "export": 1, "extract": 1, "exclude": 1, "keep": 1, "remove": 1, "pheno": 1, "covar": 1, "maf": 1, "geno": 1, "mind": 1, "hwe": 1, "threads": 1 }, ["out"]),
  vcftools: bioNamedOutput({ out: 1, vcf: 1, gzvcf: 1, bcf: 1, freq: 0, recode: 0, "recode-INFO-all": 0, counts: 0, depth: 0, "site-depth": 0, "window-pi": 1, TajimaD: 1, "weir-fst-pop": 1, "keep": 1, "remove": 1, "chr": 1, "from-bp": 1, "to-bp": 1, "maf": 1, "max-missing": 1, "minDP": 1 }, ["out"]),
  angsd: bioNamedOutput({ out: 1, bam: 1, b: 1, doGlf: 1, GL: 1, P: 1, "doMajorMinor": 1, "doMaf": 1, "doCounts": 1, "minMapQ": 1, "minQ": 1, "SNP_pval": 1, "doGeno": 1, "doPost": 1, "ref": 1, "anc": 1, "sites": 1, "rf": 1 }, ["out"], true),
  gcta64: bioNamedOutput({ out: 1, bfile: 1, grm: 1, "make-grm": 0, "thread-num": 1, pheno: 1, qcovar: 1, covar: 1, reml: 0, mlma: 0, "grm-cutoff": 1 }, ["out"]),
  gcta: bioNamedOutput({ out: 1, bfile: 1, grm: 1, "make-grm": 0, "thread-num": 1, pheno: 1, qcovar: 1, covar: 1, reml: 0, mlma: 0 }, ["out"]),
  regenie: bioNamedOutput({ out: 1, step: 1, bed: 1, pgen: 1, bgen: 1, phenoFile: 1, covarFile: 1, "bsize": 1, "lowmem-prefix": 1, threads: 1, "pred": 1, "extract": 1 }, ["out"]),
  treemix: bioNamedOutput({ i: 1, o: 1, k: 1, m: 1, root: 1, seed: 1, bootstrap: 1, "global": 0, "noss": 0, "cor_mig": 1 }, ["o"]),
  admixture: (args) => {
    const takes = { j: 1, s: 1, C: 1, cv: 1 };
    const scan = bioScan(args, takes);
    const [input, k] = scan.operands;
    if (input === undefined || k === undefined || !/^\d+$/.test(k)) return [];
    const base = path.basename(input).replace(/\.bed$/i, "");
    return bioTargets([`${base}.${k}.Q`]);
  },
  // Metagenomics and microbiome.
  kraken2: bioNamedOutput({ db: 1, threads: 1, output: 1, report: 1, "classified-out": 1, "unclassified-out": 1, "report-minimizer-data": 0, "use-names": 0, "gzip-compressed": 0, paired: 0, confidence: 1, "minimum-base-quality": 1 }, ["output", "report", "classified-out", "unclassified-out"]),
  "kraken2-build": bioNamedOutput({ db: 1, threads: 1, "add-to-library": 1, "download-library": 1, "download-taxonomy": 0, build: 0, clean: 0, "max-db-size": 1, "kmer-len": 1, "minimizer-len": 1, "minimizer-spaces": 1 }, ["db"]),
  bracken: bioNamedOutput({ d: 1, i: 1, o: 1, w: 1, r: 1, l: 1, t: 1 }, ["o", "w"]),
  centrifuge: bioNamedOutput({ x: 1, U: 1, "1": 1, "2": 1, S: 1, "report-file": 1, p: 1, threads: 1, k: 1, "min-hitlen": 1, "host-genomes": 1 }, ["S", "report-file"]),
  "centrifuge-build": bioLastOperand({ p: 1, threads: 1, conversion_table: 1, taxonomy_tree: 1, name_table: 1, "bmax": 1, "dcv": 1 }),
  kaiju: bioNamedOutput({ t: 1, f: 1, i: 1, j: 1, o: 1, z: 1, a: 1, e: 1, m: 1, s: 1, E: 1, x: 0, p: 0, v: 0 }, ["o"]),
  kaiju2table: bioNamedOutput({ t: 1, n: 1, r: 1, o: 1, u: 0, e: 0, p: 0, l: 1, m: 1 }, ["o"]),
  metaphlan: bioNamedOutput({ input_type: 1, o: 1, output_file: 1, bowtie2out: 1, samout: 1, bowtie2db: 1, index: 1, nproc: 1, "read_min_len": 1, "tax_lev": 1, "stat": 1 }, ["o", "output_file", "bowtie2out", "samout"]),
  humann: bioNamedOutput({ input: 1, output: 1, threads: 1, "nucleotide-database": 1, "protein-database": 1, "output-basename": 1, "metaphlan-options": 1, "prescreen-threshold": 1 }, ["output"]),
  sourmash: (args) => {
    const takes = { o: 1, output: 1, k: 1, ksize: 1, scaled: 1, num: 1, name: 1, seed: 1, "output-dir": 1, "save-json": 1, "threshold-bp": 1, "ani": 0 };
    const [sub, rest] = bioSub(args, takes);
    const scan = bioScan(rest, takes);
    if (sub === "index") return bioTargets([scan.operands[0]]);
    if (/^(?:compute|sketch|search|gather|compare|plot|tax|sig)$/.test(sub)) {
      return bioTargets([...bioNamed(scan, "o", "output", "output-dir", "save-json")]);
    }
    return [];
  },
  // ChIP, methylation and tracks.
  "makeTagDirectory": bioOperandAt(0, { format: 1, genome: 1, tss: 1, s: 1, "checkGC": 0, "single": 0, "illuminaPE": 0 }),
  findPeaks: bioNamedOutput({ o: 1, style: 1, i: 1, input: 1, L: 1, F: 1, f: 1, size: 1, minDist: 1, tagThreshold: 1, "region": 0 }, ["o"]),
  "annotatePeaks.pl": bioNamedOutput({ annStats: 1, go: 1, genomeOntology: 1, gene: 1, cpu: 1, size: 1, hist: 1, nogene: 0, CpG: 0, motif: 1 }, ["annStats", "go", "genomeOntology"], true),
  bamCoverage: bioNamedOutput({ b: 1, bam: 1, o: 1, outFileName: 1, of: 1, outFileFormat: 1, bs: 1, binSize: 1, p: 1, numberOfProcessors: 1, "normalizeUsing": 1, "effectiveGenomeSize": 1, "extendReads": 1, "ignoreDuplicates": 0 }, ["o", "outFileName"]),
  bamCompare: bioNamedOutput({ b1: 1, bamfile1: 1, b2: 1, bamfile2: 1, o: 1, outFileName: 1, of: 1, outFileFormat: 1, bs: 1, binSize: 1, p: 1, numberOfProcessors: 1, operation: 1, "scaleFactorsMethod": 1 }, ["o", "outFileName"]),
  computeMatrix: (args) => bioTargets(bioNamed(bioScan(args, { S: 1, scoreFileName: 1, R: 1, regionsFileName: 1, o: 1, outFileName: 1, p: 1, numberOfProcessors: 1, b: 1, beforeRegionStartLength: 1, a: 1, afterRegionStartLength: 1, bs: 1, binSize: 1, "referencePoint": 1, "outFileSortedRegions": 1, "outFileNameMatrix": 1 }), "o", "outFileName", "outFileSortedRegions", "outFileNameMatrix")),
  plotHeatmap: bioNamedOutput({ m: 1, matrixFile: 1, o: 1, outFileName: 1, "outFileSortedRegions": 1, "plotTitle": 1, "colorMap": 1, "heatmapHeight": 1, "heatmapWidth": 1 }, ["o", "outFileName", "outFileSortedRegions"]),
  plotProfile: bioNamedOutput({ m: 1, matrixFile: 1, o: 1, outFileName: 1, "outFileSortedRegions": 1, "plotTitle": 1, "perGroup": 0 }, ["o", "outFileName", "outFileSortedRegions"]),
  plotFingerprint: bioNamedOutput({ b: 1, bamfiles: 1, o: 1, plotFile: 1, "outRawCounts": 1, labels: 1, p: 1, numberOfProcessors: 1, "binSize": 1, "numberOfSamples": 1 }, ["o", "plotFile", "outRawCounts"]),
  multiBamSummary: (args) => bioTargets(bioNamed(bioScan(args, { b: 1, bamfiles: 1, o: 1, outFileName: 1, "outRawCounts": 1, labels: 1, p: 1, numberOfProcessors: 1, bs: 1, binSize: 1, "BED": 1 }), "o", "outFileName", "outRawCounts")),
  multiBigwigSummary: (args) => bioTargets(bioNamed(bioScan(args, { b: 1, bwfiles: 1, o: 1, outFileName: 1, "outRawCounts": 1, labels: 1, p: 1, numberOfProcessors: 1, bs: 1, binSize: 1, "BED": 1 }), "o", "outFileName", "outRawCounts")),
  correctGCBias: bioNamedOutput({ b: 1, bamfile: 1, o: 1, outFileName: 1, g: 1, genome: 1, freq: 1, p: 1, numberOfProcessors: 1, "effectiveGenomeSize": 1 }, ["o", "outFileName"]),
  alignmentSieve: bioNamedOutput({ b: 1, bam: 1, o: 1, outFile: 1, p: 1, numberOfProcessors: 1, "minMappingQuality": 1, "samFlagInclude": 1, "samFlagExclude": 1, "BED": 1, "filterMetrics": 1 }, ["o", "outFile", "filterMetrics"]),
  bamPEFragmentSize: bioNamedOutput({ b: 1, bamfiles: 1, o: 1, outFile: 1, histogram: 1, labels: 1, p: 1, numberOfProcessors: 1, "binSize": 1, "distanceBetweenBins": 1, "maxFragmentLength": 1 }, ["o", "outFile", "histogram"]),
  plotCoverage: bioNamedOutput({ b: 1, bamfiles: 1, o: 1, plotFile: 1, "outRawCounts": 1, labels: 1, p: 1, numberOfProcessors: 1, "skipZeros": 0 }, ["o", "plotFile", "outRawCounts"]),
  plotPCA: bioNamedOutput({ corData: 1, o: 1, plotFile: 1, "outFileNameData": 1, labels: 1, "plotTitle": 1, NTOP: 1 }, ["o", "plotFile", "outFileNameData"]),
  plotCorrelation: bioNamedOutput({ corData: 1, o: 1, plotFile: 1, "outFileCorMatrix": 1, "corMethod": 1, "whatToPlot": 1, labels: 1, "plotTitle": 1 }, ["o", "plotFile", "outFileCorMatrix"]),
  bismark: bioNamedOutput({ genome: 1, genome_folder: 1, "1": 1, "2": 1, o: 1, output_dir: 1, basename: 1, p: 1, parallel: 1, multicore: 1, temp_dir: 1, "bowtie2": 0, "hisat2": 0, "bam": 0, "sam": 0, "gzip": 0 }, ["o", "output_dir"]),
  "bismark_methylation_extractor": bioNamedOutput({ o: 1, output_dir: 1, "gzip": 0, "bedGraph": 0, "counts": 0, "cytosine_report": 0, "genome_folder": 1, parallel: 1, multicore: 1, "buffer_size": 1 }, ["o", "output_dir"]),
  coverage2cytosine: bioNamedOutput({ o: 1, output: 1, genome_folder: 1, dir: 1, "gzip": 0, "CX": 0, "merge_CpG": 0, "split_by_chromosome": 0 }, ["o", "output"]),
  MethylDackel: (args) => {
    const takes = { o: 1, "mergeContext": 0, "minDepth": 1, "maxVariantFrac": 1, "OT": 1, "OB": 1, "nOT": 1, "nOB": 1, j: 1, threads: 1 };
    const [sub, rest] = bioSub(args, takes);
    const scan = bioScan(rest, takes);
    if (sub === "extract") return bioTargets(bioNamed(scan, "o"));
    if (sub === "mbias") return bioTargets([scan.operands.at(-1)]);
    return [];
  },
  // UCSC Kent tools write their last operand.
  bedGraphToBigWig: bioLastOperand({ blockSize: 1, itemsPerSlot: 1, unc: 0 }, true),
  bigWigToBedGraph: bioLastOperand({ chrom: 1, start: 1, end: 1 }, true),
  bedToBigBed: bioLastOperand({ blockSize: 1, itemsPerSlot: 1, as: 1, type: 1, tab: 0, extraIndex: 1, unc: 0 }, true),
  bigBedToBed: bioLastOperand({ chrom: 1, start: 1, end: 1, header: 0 }, true),
  wigToBigWig: bioLastOperand({ blockSize: 1, itemsPerSlot: 1, unc: 0, clip: 0 }, true),
  bigWigToWig: bioLastOperand({ chrom: 1, start: 1, end: 1 }, true),
  twoBitToFa: bioLastOperand({ seq: 1, seqList: 1, start: 1, end: 1, noMask: 0 }, true),
  faToTwoBit: bioLastOperand({ noMask: 0, stripVersion: 0, ignoreDups: 0, useLong: 0 }, true),
  bedClip: bioLastOperand({ verbose: 1 }, true),
  bedSort: bioLastOperand({}, true),
  faSplit: (args) => bioTargets([bioScan(args, { extra: 1, lift: 1, oneFile: 0, outDir: 1 }, true).operands.at(-1)]),
  // Long-read, single-cell and structure tools.
  dorado: (args) => {
    const takes = { "output-dir": 1, "emit-fastq": 0, "emit-sam": 0, "emit-moves": 0, device: 1, batchsize: 1, "kit-name": 1, "sample-name": 1, "reference": 1, "modified-bases": 1, "recursive": 0 };
    const [sub, rest] = bioSub(args, takes);
    if (!/^(?:basecaller|demux|trim|correct)$/.test(sub)) return [];
    return bioTargets(bioNamed(bioScan(rest, takes), "output-dir"));
  },
  guppy_basecaller: bioNamedOutput({ i: 1, input_path: 1, s: 1, save_path: 1, c: 1, config: 1, flowcell: 1, kit: 1, device: 1, "num_callers": 1, "cpu_threads_per_caller": 1, "barcode_kits": 1, "trim_barcodes": 0 }, ["s", "save_path"]),
  guppy_barcoder: bioNamedOutput({ i: 1, input_path: 1, s: 1, save_path: 1, c: 1, config: 1, "barcode_kits": 1, t: 1, worker_threads: 1, "trim_barcodes": 0 }, ["s", "save_path"]),
  medaka_consensus: bioNamedOutput({ i: 1, input: 1, d: 1, draft: 1, o: 1, output: 1, t: 1, threads: 1, m: 1, model: 1, b: 1, batch_size: 1 }, ["o", "output"]),
  medaka_variant: bioNamedOutput({ i: 1, input: 1, f: 1, reference: 1, o: 1, output: 1, t: 1, threads: 1, m: 1, model: 1, s: 1, "snp": 0, "batch_size": 1 }, ["o", "output"]),
  medaka_haploid_variant: bioNamedOutput({ i: 1, input: 1, f: 1, reference: 1, o: 1, output: 1, t: 1, threads: 1, m: 1, model: 1 }, ["o", "output"]),
  nanopolish: (args) => {
    const takes = { d: 1, directory: 1, o: 1, output: 1, reads: 1, bam: 1, genome: 1, w: 1, window: 1, t: 1, threads: 1, ploidy: 1, "min-candidate-frequency": 1 };
    const [sub, rest] = bioSub(args, takes);
    const scan = bioScan(rest, takes);
    if (sub === "index") {
      const input = scan.operands.at(-1);
      return input === undefined ? [] : bioTargets([`${input}.index`]);
    }
    if (sub === "variants") return bioTargets(bioNamed(scan, "o", "output"));
    return [];
  },
  whatshap: (args) => {
    const takes = { o: 1, output: 1, reference: 1, "output-haplotag-list": 1, tsv: 1, gtf: 1, "ignore-read-groups": 0, "sample": 1, "chromosome": 1, "ped": 1, "tag-supplementary": 0 };
    const [sub, rest] = bioSub(args, takes);
    if (!/^(?:phase|haplotag|polyphase|stats|genotype)$/.test(sub)) return [];
    return bioTargets(bioNamed(bioScan(rest, takes), "o", "output", "output-haplotag-list", "tsv", "gtf"));
  },
  cellranger: (args) => {
    const takes = { id: 1, transcriptome: 1, fastqs: 1, sample: 1, localcores: 1, localmem: 1, csv: 1, reference: 1, libraries: 1, feature_ref: 1, "expect-cells": 1, "force-cells": 1, chemistry: 1, "jobmode": 1 };
    const [sub, rest] = bioSub(args, takes);
    if (!/^(?:count|vdj|multi|arc|aggr)$/.test(sub)) return [];
    return bioTargets(bioNamed(bioScan(rest, takes), "id"));
  },
  kb: (args) => {
    const takes = { i: 1, index: 1, g: 1, "t2g": 1, x: 1, technology: 1, o: 1, output: 1, t: 1, threads: 1, f1: 1, f2: 1, "workflow": 1, "h5ad": 0, "loom": 0, "report": 0 };
    const [sub, rest] = bioSub(args, takes);
    const scan = bioScan(rest, takes);
    if (sub === "ref") return bioTargets(bioNamed(scan, "i", "index", "g", "t2g", "f1", "f2"));
    if (sub === "count") return bioTargets(bioNamed(scan, "o", "output"));
    return [];
  },
  colabfold_batch: bioOperandAt(1, { "num-recycle": 1, "model-type": 1, "num-models": 1, "rank": 1, "data": 1, "host-url": 1, "msa-mode": 1, "pair-mode": 1, "amber": 0, "templates": 0 }),
  "run_alphafold.py": bioNamedOutput({ output_dir: 1, fasta_paths: 1, data_dir: 1, model_preset: 1, db_preset: 1, max_template_date: 1, "use_gpu_relax": 1, "models_to_relax": 1 }, ["output_dir"]),
  mkdssp: (args) => {
    const takes = { i: 1, o: 1, "output-format": 1, v: 0 };
    const scan = bioScan(args, takes);
    const named = bioNamed(scan, "o");
    return named.length ? bioTargets(named) : bioTargets([scan.operands[1]]);
  },
  // Archive retrieval and primer design.
  "fasterq-dump": bioNamedOutput({ O: 1, outdir: 1, t: 1, temp: 1, e: 1, threads: 1, "split-files": 0, "split-3": 0, "include-technical": 0, "skip-technical": 0, f: 0, force: 0, p: 0, progress: 0 }, ["O", "outdir"]),
  "fastq-dump": bioNamedOutput({ O: 1, outdir: 1, A: 1, accession: 1, "split-files": 0, "split-3": 0, gzip: 0, bzip2: 0, "readids": 0, "dumpbase": 0 }, ["O", "outdir"]),
  prefetch: bioNamedOutput({ O: 1, "output-directory": 1, "max-size": 1, "type": 1, "transport": 1, "progress": 1, "force": 1 }, ["O", "output-directory"]),
  primer3_core: bioNamedOutput({ output: 1, "format_output": 0, "strict_tags": 0, "default_version": 1, "echo_settings_file": 1, "p3_settings_file": 1 }, ["output"], true),
};

/** The EMBOSS programs, read through the same outfile-or-operand rule. */
const EMBOSS_TOOLS = new Set([
  "seqret", "needle", "water", "transeq", "revseq", "getorf", "restrict", "remap", "primersearch",
  "eprimer3", "pepstats", "charge", "pepwheel", "extractseq", "degapseq", "cpgplot", "freak",
  "wordcount", "banana", "btwisted", "density", "dotmatcher", "dotpath", "dottup", "equicktandem",
  "etandem", "fuzzpro", "fuzznuc", "fuzztran", "garnier", "helixturnhelix", "iep", "marscan",
  "megamerger", "merger", "mwcontam", "mwfilter", "newcpgreport", "newcpgseek", "nthseq", "octanol",
  "palindrome", "patmatdb", "patmatmotifs", "pepcoil", "pepinfo", "pepnet", "pepwindow", "pepwindowall",
  "plotcon", "polydot", "preg", "prettyplot", "prettyseq", "prophecy", "prophet", "pscan", "recoder",
  "redata", "restover", "seqmatchall", "seqretset", "showfeat", "showorf", "showseq", "shuffleseq",
  "sigcleave", "silent", "sirna", "sixpack", "skipseq", "splitter", "stssearch", "syco", "tcode",
  "tmap", "tranalign", "trimseq", "trimspace", "twofeat", "union", "vectorstrip", "wobble", "wordmatch",
]);

/**
 * The file a bioinformatics tool writes in one segment, if it is one: a dry run, help and version write
 * nothing, and an EMBOSS program writes its `-outfile` or its second operand.
 */
function bioWrites(words: string[]): string[] {
  const [verb, ...args] = bioCommand(words);
  if (verb === undefined || bioAsking(args) || bioDry(args)) return [];
  if (EMBOSS_TOOLS.has(verb)) return embossWrites(verb, args);
  const tool = Object.hasOwn(BIO_TOOLS, verb) ? BIO_TOOLS[verb] : undefined;
  return tool === undefined ? [] : bioTargets(tool(args));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a bioinformatics tool writes, each resolved where it runs. */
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
