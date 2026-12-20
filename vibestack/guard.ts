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

/** One medical-imaging tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface MedScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a medical-imaging tool's arguments past its settings' values, so `dcm2niix -o gen/nifti dicom`,
 * `flirt -in gen/in.nii.gz -ref gen/ref.nii.gz -out gen/out.nii.gz` and `3dcalc -a gen/in.nii.gz -expr a -prefix gen/out` write only what they
 * name: `--output=gen/x`, `--output gen/x`, `-ogen/x` and a single-dash long option (`mri_synthseg --i gen/in.nii.gz --o gen/seg.nii.gz`,
 * `recon-all -s subj -sd gen/subjects -all`) all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next option), an option whose value is optional records
 * an empty value when none follows, and `--` ends the options. A letter's meaning is the tool's: dcm2niix's `-f` names a filename pattern where its `-o` names the directory it writes,
 * flirt's `-ref` names the reference it reads where its `-out` names the volume it writes, and recon-all's `-sd`
 * subjects directory is where its `-s` subject is written, never read alone. Option tables are
 * read with `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting.
 */
function medScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): MedScan {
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
 * the tool itself: `conda run -n neuro dcm2niix …`, `uvx --from dicom2nifti dicom2nifti …`, `python3 heudiconv.py …`,
 * `xvfb-run -a fsl_anat …` (whose own `-e` error file is a write too) and `timeout 600 eddy …`. A package
 * script (`pnpm run segment`) is not a medical-imaging tool.
 */
function medCommand(words: string[]): { words: string[]; extra: string[] } {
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
const medNamed = ({ options }: MedScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a medical-imaging tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function medLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const medTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(medLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `dcmtk dcmodify …` runs. */
function medSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const medAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help|--version|-version)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const medDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/in.nii` is `gen/in`, and a name with no extension is itself. */
const medStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `dcm2niix -o gen/nifti dicom`. */
const medNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => medTargets(medNamed(medScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `mrconvert gen/in.nii.gz gen/out.mif`. */
const medLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = medScan(args, takes);
    return operands.length >= 2 ? medTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `fast gen/in.nii.gz` writes `gen/in_seg.nii.gz`. */
const medBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = medScan(args).operands[0];
    return input === undefined ? [] : medTargets(extensions.map((ext) => medStem(input) + ext));
  };


/** Every value an option was given, whatever case its name was spelled in: FreeSurfer and DCMTK spellings vary in case. */
const medNamedCI = ({ options }: MedScan, ...names: string[]) => {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return [...options].filter(([name]) => wanted.has(name.toLowerCase())).flatMap(([, values]) => values);
};

/** The values of `key=value` operands under any of these keys: `plastimatch convert --output-img=gen/out.nii.gz`. */
const medKeyword = (operands: string[], ...keys: string[]) => {
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  return operands.flatMap((word) => {
    const eq = word.indexOf("=");
    return eq > 0 && wanted.has(word.slice(0, eq).toLowerCase()) ? [word.slice(eq + 1)] : [];
  });
};

/** A comma-separated list of files as one value names them: a comma-separated option value. */
const medComma = (values: string[]) => values.flatMap((value) => value.split(",").map((part) => part.trim()).filter(Boolean));

/** A file inside a named directory, or the file itself when no directory is named. */
const medJoin = (dir: string | undefined, file: string) =>
  dir === undefined || dir === "" || file.startsWith("/") ? file : `${dir.replace(/\/+$/, "")}/${file}`;

/** A medical-imaging viewer, print-only dump or script shell: what a project, config or script names is the project's, so nothing here. */
const MED_SILENT = () => [] as string[];

/** A medical-imaging tool whose last operand is the file it writes, once it names an input too: `mrconvert gen/in.nii.gz gen/out.mif`. */
const MED_LAST = medLastOperand();

/** The files inside an ANTs bracket value: `-o [gen/out.nii.gz,gen/bias.nii.gz]` writes both. */
const medBracket = (values: string[]) =>
  values.flatMap((value) => value.replace(/^\[|\]$/g, "").split(",").map((part) => part.trim()).filter(Boolean));

/** An ANTs tool whose named output options are bracketed file lists: `N4BiasFieldCorrection -i gen/in.nii.gz -o [gen/out.nii.gz,gen/bias.nii.gz]`. */
const medAntsOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => medTargets(medBracket(medNamed(medScan(args, takes), ...names)));

/** dcm2niix: the `-o` directory it fills, or the source folder itself when no `-o` is named; `-f` is only a filename pattern. */
function dcm2niixWrites(args: string[]): string[] {
  const scan = medScan(args, { o: 1, f: 1, z: 1, b: 1, ba: 1, c: 1, d: 1, e: 1, g: 1, i: 1, l: 1, m: 1, p: 1, s: 1, t: 1, v: 1, w: 1, x: 1, ignore_deriv: 1, terse: 0 });
  const named = medNamed(scan, "o");
  return medTargets(named.length ? named : [scan.operands.at(-1)]);
}

/** recon-all: the subject directory under `-sd`, or the subject name alone when the subjects directory is the environment's. */
function reconAllWrites(args: string[]): string[] {
  const scan = medScan(args, {
    s: 1, subjid: 1, subject: 1, sd: 1, i: 1, expert: 1, openmp: 1, threads: 1, hemi: 1, "3T": 0, all: 0,
    autorecon1: 0, autorecon2: 0, autorecon3: 0, "autorecon-all": 0, qcache: 0, parallel: 0, make: 1,
  });
  const subject = medNamed(scan, "s", "subjid", "subject").at(-1);
  if (subject === undefined) return [];
  const dir = medNamed(scan, "sd").at(-1);
  return medTargets([dir === undefined ? subject : medJoin(dir, subject)]);
}

/** A BIDS app (fMRIPrep and kin): the output directory is its second operand, between the dataset and the analysis level. */
function bidsAppWrites(args: string[]): string[] {
  const scan = medScan(args, {
    "participant-label": -1, "output-spaces": -1, "fs-license-file": 1, "fs-subjects-dir": 1,
    "work-dir": 1, "output-dir": 1, "bids-filter-file": 1, "derivatives": -1, "template": 1,
    "nprocs": 1, "omp-nthreads": 1, "mem-mb": 1, "random-seed": 1, "config": 1, "skip_bids_validation": 0,
  });
  const named = medNamed(scan, "output-dir");
  if (named.length) return medTargets(named);
  return scan.operands.length >= 2 ? medTargets([scan.operands[1]]) : [];
}

/** An AFNI tool: its `-prefix`/`-bucket` dataset and any motion or matrix files it names; `-a`/`-expr`/`-base` are read. */
const afniWrites = medNamedOutput(
  {
    prefix: 1, bucket: 1, pref_map: 1, pref_dat: 1, dfile: 1, "1Dfile": 1, "1Dmatrix_save": 1,
    out_1D: 1, a: 1, b: 1, c: 1, d: 1, e: 1, expr: 1, base: 1, input: 1, mask: 1, datum: 1,
    nscale: 1, fscale: 0, overwrite: 0, verbose: 0, TR: 1, tpattern: 1, subj_id: 1, out_dir: 1,
    dsets: -1, copy_anat: 1, blocks: -1, tlrc_base: 1, blur_size: 1, regress_stim_times: -1,
    regress_stim_labels: -1, regress_basis: 1, volreg_base_ind: 2, align_opts_aea: -1,
  },
  ["prefix", "bucket", "pref_map", "pref_dat", "dfile", "1Dfile", "1Dmatrix_save", "out_1D", "out_dir"]);

/** An in-place DICOM or dataset editor (dcmodify, 3drefit): every operand file is rewritten where it sits. */
const medInPlace = (takes: Record<string, number>) =>
  (args: string[]) => medTargets(medScan(args, takes).operands);

/** FSL's bet: the brain-extracted volume, its second operand; `-f`/`-g`/`-r` are thresholds and `-c` a centre. */
function betWrites(args: string[]): string[] {
  const scan = medScan(args, { f: 1, g: 1, r: 1, c: 3, m: 0, o: 0, s: 0, n: 0, a: 0, t: 0, e: 0, R: 0, S: 0, B: 0, Z: 0, A: 0 });
  return scan.operands.length >= 2 ? medTargets([scan.operands[1]]) : [];
}

/** FSL's fast: the segmentation beside its input under the `-o` basename, or the input's own stem. */
function fastWrites(args: string[]): string[] {
  const scan = medScan(args, { o: 1, out: 1, t: 1, n: 1, I: 1, l: 1, H: 1, S: 1, a: 1, A: 1, W: 1, p: 0, g: 0, N: 0, b: 0, B: 0, v: 0 });
  const base = medNamed(scan, "o", "out").at(-1)
    ?? scan.operands[0]?.replace(/\.nii(?:\.gz)?$/i, "").replace(/\.[^/.]+$/, "");
  return base === undefined ? [] : medTargets([`${base}_seg.nii.gz`]);
}

/** FSL's fslmerge: the merged volume is its first operand, the volumes after it are read. */
function fslMergeWrites(args: string[]): string[] {
  const scan = medScan(args, { t: 0, x: 0, y: 0, z: 0, a: 0, tr: 1 });
  return scan.operands.length >= 2 ? medTargets([scan.operands[0]]) : [];
}

/** FSL's fslroi: the cropped volume is its second operand, the crop bounds after it are numbers. */
function fslRoiWrites(args: string[]): string[] {
  const scan = medScan(args, {});
  return scan.operands.length >= 2 ? medTargets([scan.operands[1]]) : [];
}

/** bedpostx: the `.bedpostX` directory it fills beside the diffusion directory it reads. */
function bedpostxWrites(args: string[]): string[] {
  const scan = medScan(args, { nfibres: 1, fudge: 1, burnin: 1, njumps: 1, sampleevery: 1, model: 1, rician: 0, noard: 0 });
  const input = scan.operands[0];
  return input === undefined ? [] : medTargets([`${input.replace(/\/+$/, "")}.bedpostX`]);
}

/** Plastimatch: every `--output-*` option names a file or directory it writes; `--input` is read. */
function plastimatchWrites(args: string[]): string[] {
  const scan = medScan(args, {
    input: 1, "input-prefix": 1, "output-img": 1, "output-ss-img": 1, "output-prefix": 1,
    "output-dicom": 1, "output-warp": 1, "output-dose": 1, output: 1, "fixed": 1, "moving": 1,
    "xf": 1, "warp": 1, "algorithm": 1, "spacing": 1, "origin": 1, "direction": 1, "dim": 1,
  });
  return medTargets(medNamed(scan, "output-img", "output-ss-img", "output-prefix", "output-dicom", "output-warp", "output-dose", "output"));
}

/** An MRtrix tool: its last operand is the image, tractogram or table it writes; `-seed_image`/`-mask`/`-grad` are read. */
function mrtrixWrites(args: string[]): string[] {
  const scan = medScan(args, {
    seed_image: 1, seed_sphere: 1, seed_voxel: 1, mask: 1, select: 1, cutoff: 1, grad: 1,
    fslgrad: 2, export_grad_mrtrix: 1, export_grad_fsl: 2, json_import: 1, coord: 2, vox: 1,
    axes: 1, scaling: 1, datatype: 1, stride: 1, nthreads: 1, config: 1, algorithm: 1, step: 1,
    angle: 1, minlength: 1, maxlength: 1, number: 1, lmax: 1, shells: 1, threshold: 1, voxel: 1,
    template: 1, mask_dir: 1, warp: 1, transform: 1, lut: 1, tck_weights_in: 1, tck_weights_out: 1,
  });
  const last = scan.operands.length >= 2 ? [scan.operands.at(-1)] : [];
  return medTargets([...last, ...medNamed(scan, "export_grad_mrtrix", "tck_weights_out")]);
}

/** dwi2response: every operand after the algorithm and the diffusion image is a response file it writes. */
function dwi2responseWrites(args: string[]): string[] {
  const scan = medScan(args, { mask: 1, grad: 1, fslgrad: 2, nthreads: 1, config: 1, erode: 1, sfwm: 1, sfgm: 1, sfcsf: 1 });
  return medTargets(scan.operands.slice(2));
}

/** dwi2fod: the fibre-orientation images interleaved after their response files. */
function dwi2fodWrites(args: string[]): string[] {
  const scan = medScan(args, { mask: 1, grad: 1, fslgrad: 2, nthreads: 1, config: 1, lmax: 1 });
  const rest = scan.operands.slice(2);
  return medTargets(rest.filter((_, at) => at % 2 === 1));
}

/** tensor2metric: the metric images its `-fa`/`-adc`/`-ad`/`-rd` options name; the tensor image is read. */
const tensor2metricWrites = medNamedOutput(
  { fa: 1, adc: 1, ad: 1, rd: 1, cl: 1, cp: 1, cs: 1, mode: 1, vector: 1, value: 1, mask: 1, nthreads: 1, config: 1 },
  ["fa", "adc", "ad", "rd", "cl", "cp", "cs", "vector", "value"]);

/** A DCMTK network receiver (storescp, getscu): the `-od` directory received DICOM files land in; sending and querying write nothing here. */
const dicomReceiveWrites = medNamedOutput(
  { od: 1, "output-directory": 1, aet: 1, aec: 1, port: 1, cf: 1, config: 1, dhl: 1, dr: 1, pm: 1, "call": 1 },
  ["od", "output-directory"]);

/**
 * The medical-imaging tools whose writes the guard counts, by name: DICOM conversion, anonymisation and
 * receivers, BIDS converters and apps, FSL, FreeSurfer, ANTs, AFNI and MRtrix neuroimaging, elastix and
 * Plastimatch registration and radiotherapy, AI segmentation, and pathology/microscopy pipelines. A named
 * output option is the file it writes, a last operand is the file it writes once it names an input, an
 * in-place editor rewrites its operands, and a viewer, print-only dump or script shell writes nothing
 * here — what a project, config or script names is the project's. The table is null-prototype and read
 * with `Object.hasOwn`, so `constructor` and `toString` are no tool.
 */
const MED_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // DICOM conversion, anonymisation and receivers
  dcm2niix: dcm2niixWrites, dcm2nii: dcm2niixWrites,
  dicom2nifti: MED_LAST, "dicom-anonymizer": MED_LAST,
  dcm2bids: medNamedOutput({ d: 1, dicom_dir: 1, p: 1, participant: 1, s: 1, session: 1, c: 1, config: 1, o: 1, output_dir: 1, "output-dir": 1 }, ["o", "output_dir", "output-dir"]),
  heudiconv: medNamedOutput({ d: 1, dicom_dir_template: 1, s: 1, subjects: -1, ss: 1, sessions: -1, f: 1, heuristic: 1, c: 1, converter: 1, o: 1, outdir: 1, b: 0, bids: 0 }, ["o", "outdir"]),
  dcmodify: medInPlace({ i: 1, insert: 1, m: 1, modify: 1, e: 1, erase: 1, ei: 1, "erase-all": 0, ii: 1, "insert-from-file": 1, di: 1, "delete-from-file": 1, iff: 1, "process-if": 1, nb: 0, "no-backup": 0, "create-file": 0 }),
  gdcmanon: MED_LAST, gdcmconv: MED_LAST, gdcmimg: MED_LAST, gdcmtar: MED_LAST, gdcm2vtk: MED_LAST,
  dcmconv: MED_LAST, dcm2pnm: MED_LAST, dcmj2pnm: MED_LAST, dcm2img: MED_LAST, dcmp2pgm: MED_LAST,
  img2dcm: MED_LAST, pdf2dcm: MED_LAST, json2dcm: MED_LAST, dcm2xml: MED_LAST, xml2dcm: MED_LAST,
  dump2dcm: MED_LAST, dcmcrle: MED_LAST, dcmdjpeg: MED_LAST, dcmdrle: MED_LAST, dcmcjpeg: MED_LAST,
  dcmcjpls: MED_LAST, dcmdjpls: MED_LAST, dcmpsmk: MED_LAST, dcmmkdir: (args: string[]) => medTargets([medScan(args, {}).operands[0]]),
  storescp: dicomReceiveWrites, getscu: dicomReceiveWrites,
  // BIDS apps: dataset, output directory, analysis level
  fmriprep: bidsAppWrites, "fmriprep-docker": bidsAppWrites, mriqc: bidsAppWrites, xcp_d: bidsAppWrites,
  qsiprep: bidsAppWrites, aslprep: bidsAppWrites, smriprep: bidsAppWrites, nibabies: bidsAppWrites,
  deepprep: bidsAppWrites, "bids-validator": MED_SILENT,
  // FSL
  bet: betWrites, bet2: betWrites, fast: fastWrites,
  run_first_all: medNamedOutput({ i: 1, o: 1, s: 1, n: 1, m: 1, b: 0, v: 0 }, ["o"]),
  first: medNamedOutput({ i: 1, o: 1, s: 1, n: 1, m: 1 }, ["o"]),
  flirt: medNamedOutput({ in: 1, ref: 1, out: 1, omat: 1, init: 1, schedule: 1, cost: 1, dof: 1, interp: 1, searchrx: 2, searchry: 2, searchrz: 2, bins: 1 }, ["out", "omat"]),
  fnirt: medNamedOutput({ in: 1, ref: 1, cout: 1, iout: 1, jout: 1, config: 1, aff: 1, warpres: 1, subsamp: 1, miter: 1, lambda: 1 }, ["cout", "iout", "jout"]),
  applywarp: medNamedOutput({ in: 1, ref: 1, out: 1, warp: 1, premat: 1, postmat: 1, interp: 1, rel: 0, abs: 0 }, ["out"]),
  convertwarp: medNamedOutput({ out: 1, ref: 1, warp1: 1, warp2: 1, premat: 1, postmat: 1, relout: 0, absout: 0 }, ["out"]),
  invwarp: medNamedOutput({ out: 1, ref: 1, warp: 1, rel: 0, abs: 0 }, ["out"]),
  fugue: medNamedOutput({ i: 1, savefmap: 1, unwarpdir: 1, loadfmap: 1, mask: 1, dwell: 1, asym: 1, "saveshift": 1 }, ["savefmap", "saveshift"]),
  prelude: medNamedOutput({ p: 1, phase: 1, m: 1, magnitude: 1, o: 1, output: 1, u: 1, unwrapped: 1, f: 1, mask: 1 }, ["o", "output", "u", "unwrapped"]),
  eddy: medNamedOutput({ imain: 1, mask: 1, acqp: 1, index: 1, bvecs: 1, bvals: 1, topup: 1, out: 1, json: 1, field: 1, niter: 1, fwhm: 1, flm: 1, mporder: 1, repol: 0, data_is_shelled: 0 }, ["out"]),
  eddy_cuda: medNamedOutput({ imain: 1, mask: 1, acqp: 1, index: 1, bvecs: 1, bvals: 1, topup: 1, out: 1, json: 1, niter: 1, fwhm: 1, repol: 0 }, ["out"]),
  topup: medNamedOutput({ imain: 1, datain: 1, config: 1, out: 1, iout: 1, fout: 1, warpres: 1, subsamp: 1, miter: 1, lambda: 1 }, ["out", "iout", "fout"]),
  applytopup: medNamedOutput({ imain: 1, inindex: 1, datain: 1, topup: 1, method: 1, out: 1, interp: 1 }, ["out"]),
  dtifit: medNamedOutput({ k: 1, data: 1, o: 1, out: 1, m: 1, mask: 1, r: 1, bvecs: 1, b: 1, bvals: 1, sse: 0, save_tensor: 0 }, ["o", "out"]),
  bedpostx: bedpostxWrites, bedpostx_gpu: bedpostxWrites,
  probtrackx: medNamedOutput({ out: 1, dir: 1, samples: 1, seed: 1, mask: 1, x: 1, targetmasks: 1, waypoints: 1, nsamples: 1, nsteps: 1, steplength: 1 }, ["out", "dir"]),
  probtrackx2: medNamedOutput({ out: 1, dir: 1, samples: 1, seed: 1, mask: 1, x: 1, targetmasks: 1, waypoints: 1, nsamples: 1, nsteps: 1, steplength: 1 }, ["out", "dir"]),
  melodic: medNamedOutput({ i: 1, input: 1, o: 1, outdir: 1, mask: 1, dim: 1, report: 0, bgthreshold: 1, tr: 1 }, ["o", "outdir"]),
  randomise: medNamedOutput({ i: 1, input: 1, o: 1, out: 1, d: 1, design: 1, m: 1, mask: 1, t: 1, f: 1, c: 1, n: 1, seed: 1 }, ["o", "out"]),
  palm: medNamedOutput({ i: 1, input: 1, o: 1, out: 1, d: 1, design: 1, m: 1, mask: 1, t: 1, f: 1, n: 1, seed: 1 }, ["o", "out"]),
  cluster: medNamedOutput({ in: 1, thresh: 1, oindex: 1, olmax: 1, othresh: 1, pthresh: 1, volume: 1, mm: 0 }, ["oindex", "olmax", "othresh"]),
  fsl_glm: medNamedOutput({ i: 1, input: 1, o: 1, out: 1, out_cope: 1, out_varcope: 1, out_z: 1, out_p: 1, out_t: 1, out_f: 1, design: 1, contrast: 1, mask: 1, demean: 0 }, ["o", "out", "out_cope", "out_varcope", "out_z", "out_p", "out_t", "out_f"]),
  film_gls: medNamedOutput({ rn: 1, sa: 1, ms: 1, thresh: 1 }, ["rn"]),
  flameo: medNamedOutput({ ld: 1, logdir: 1, co: 1, cope: 1, vc: 1, varcope: 1, dm: 1, design: 1, tc: 1, mask: 1, runmode: 1 }, ["ld", "logdir"]),
  fsl_anat: medNamedOutput({ i: 1, input: 1, o: 1, out: 1, t: 1, type: 1, clobber: 0, nosubcortseg: 0, noreorient: 0, nocrop: 0, nobias: 0, noreg: 0, nononlinreg: 0, noseg: 0 }, ["o", "out"]),
  slicetimer: medNamedOutput({ i: 1, input: 1, o: 1, out: 1, r: 1, repeat: 1, d: 1, direction: 1, odd: 0, even: 0 }, ["o", "out"]),
  mcflirt: medNamedOutput({ in: 1, out: 1, reffile: 1, refvol: 1, cost: 1, dof: 1, plots: 0, mats: 0, report: 0 }, ["out"]),
  susan: medLastOperand({}),
  fslmaths: medLastOperand({ odt: 1 }),
  fslmerge: fslMergeWrites, fslsplit: MED_LAST, fslroi: fslRoiWrites,
  fslswapdim: MED_LAST, fslreorient2std: MED_LAST,
  fslcpgeom: (args: string[]) => medTargets([medScan(args, {}).operands[1]]),
  fslchpixdim: (args: string[]) => medTargets([medScan(args, {}).operands[0]]),
  fslorient: medInPlace({ setorient: 1, setqformcode: 1, setsformcode: 1, deleteorient: 0, getorient: 0, getqform: 0, getsform: 0, swaporient: 0 }),
  fslmeants: medNamedOutput({ i: 1, input: 1, o: 1, out: 1, m: 1, mask: 1, label: 1, c: 1, coordinate: 3, transpose: 0 }, ["o", "out"]),
  slices: MED_LAST, pngappend: MED_LAST, text2vest: MED_LAST, vest2text: MED_LAST,
  design_ttest2: (args: string[]) => medTargets([medScan(args, {}).operands[0]]),
  imcp: MED_LAST, immv: MED_LAST, imln: MED_LAST,
  feat: MED_SILENT, fsleyes: MED_SILENT, fslview: MED_SILENT,
  fslval: MED_SILENT, fslstats: MED_SILENT, fslinfo: MED_SILENT, fslhd: MED_SILENT,
  fslcc: MED_SILENT, imglob: MED_SILENT, imtest: MED_SILENT, remove_ext: MED_SILENT,
  // FreeSurfer
  "recon-all": reconAllWrites,
  "recon-all-clinical": medNamedOutput({ i: 1, input: 1, o: 1, output: 1, outdir: 1 }, ["o", "output", "outdir"]),
  infant_recon_all: reconAllWrites,
  mri_convert: medLastOperand({ in_type: 1, out_type: 1, out_orientation: 1, conform_size: 1, nslices: 1, od: 1, "out-dat": 1, "in-dat": 1, resample_type: 1, scale: 1 }),
  mri_binarize: medNamedOutput({ i: 1, input: 1, o: 1, out: 1, output: 1, min: 1, max: 1, match: -1, mask: 1, erode: 1, dilate: 1, binval: 1, binvalnot: 1 }, ["o", "out", "output"]),
  mri_segstats: medNamedOutput({ seg: 1, i: 1, input: 1, sum: 1, o: 1, out: 1, ctab: 1, excludeid: -1, mask: 1, avgwf: 1, sfavg: 1, snr: 1 }, ["sum", "o", "out"]),
  mri_vol2vol: medNamedOutput({ mov: 1, targ: 1, o: 1, out: 1, reg: 1, lta: 1, interp: 1, fill: 1, "no-save-reg": 0 }, ["o", "out"]),
  mri_surf2surf: medNamedOutput({ srcsubject: 1, trgsubject: 1, hemi: 1, sval: 1, tval: 1, sfmt: 1, tfmt: 1, "srcsurfval": 1 }, ["tval"]),
  mri_annotation2label: medNamedOutput({ subject: 1, hemi: 1, outdir: 1, annotation: 1, surf: 1, "labelbase": 1 }, ["outdir"]),
  mri_aparc2aseg: medNamedOutput({ s: 1, subject: 1, o: 1, out: 1, annot: 1, "rip-unknown": 0, hyp: 0, "labelwm": 0 }, ["o", "out"]),
  mri_mask: MED_LAST, mri_watershed: MED_LAST, mri_normalize: medLastOperand({ g: 1, n: 1, mask: 1 }),
  mri_robust_template: medNamedOutput({ mov: -1, template: 1, lta: 1, average: 1, satit: 1, inittp: 1, subsample: 1, iscale: 0, noit: 0, fixtp: 0 }, ["template", "lta"]),
  mri_robust_register: medNamedOutput({ mov: 1, dst: 1, lta: 1, mapmov: 1, sat: 1, maxit: 1, "no-mapmov": 0 }, ["lta", "mapmov"]),
  mri_em_register: MED_LAST, mri_ca_register: MED_LAST, mri_ca_label: MED_LAST,
  mri_cc: medNamedOutput({ o: 1, out: 1, aseg: 1, "no-aseg": 0 }, ["o", "out"]),
  mri_segment: MED_LAST, mri_pretess: MED_LAST, mri_fill: MED_LAST, mri_tessellate: MED_LAST,
  mri_smooth: MED_LAST, mris_inflate: MED_LAST, mris_sphere: MED_LAST,
  mri_synthseg: medNamedOutput({ i: 1, input: 1, o: 1, output: 1, vol: 1, qc: 1, post: 1, resample: 1, crop: -1, threads: 1, parc: 0, robust: 0, fast: 0, cpu: 0, ct: 0 }, ["o", "output", "vol", "qc", "post", "resample"]),
  mri_synthstrip: medNamedOutput({ i: 1, input: 1, o: 1, output: 1, m: 1, mask: 1, "no-csf": 0, border: 1 }, ["o", "output", "m", "mask"]),
  mri_synthmorph: medNamedOutput({ i: 1, input: 1, o: 1, output: 1, model: 1 }, ["o", "output"]),
  asegstats2table: medNamedOutput({ subjects: -1, tablefile: 1, t: 1, meas: 1, sd: 1, "skip": 0 }, ["tablefile", "t"]),
  aparcstats2table: medNamedOutput({ subjects: -1, tablefile: 1, t: 1, meas: 1, hemi: 1, parc: 1, sd: 1 }, ["tablefile", "t"]),
  mris_anatomical_stats: medNamedOutput({ f: 1, file: 1, ctab: 1, a: 1, annot: 1, b: 0, mgz: 0 }, ["f", "file"]),
  mri_glmfit: medNamedOutput({ y: 1, X: 1, glmdir: 1, mask: 1, fsgd: 1, surf: 2, C: 1, osgm: 0, wls: 1 }, ["glmdir"]),
  mris_preproc: medNamedOutput({ out: 1, fsgd: 1, target: 1, hemi: 1, "cache-in": 1, meas: 1, "cache": 1 }, ["out"]),
  mri_preproc: medNamedOutput({ out: 1, fsgd: 1, target: 1, meas: 1, "cache-in": 1 }, ["out"]),
  freeview: MED_SILENT, tkmedit: MED_SILENT, tksurfer: MED_SILENT, qdec: MED_SILENT,
  // ANTs, elastix and ITK-style tools
  antsregistration: medAntsOutput({ d: 1, dimensionality: 1, o: 1, output: 1, r: 1, "initial-moving-transform": 1, m: 1, metric: 1, t: 1, transform: 1, c: 1, convergence: 1, f: 1, "shrink-factors": 1, s: 1, "smoothing-sigmas": 1, n: 1, interpolation: 1, x: 1, masks: 1, v: 1, verbose: 1 }, ["o", "output"]),
  antsapplytransforms: medAntsOutput({ d: 1, dimensionality: 1, i: 1, input: 1, o: 1, output: 1, r: 1, "reference-image": 1, t: 1, transform: 1, n: 1, interpolation: 1, v: 1, verbose: 1 }, ["o", "output"]),
  antsapplytransformstopoints: medAntsOutput({ d: 1, dimensionality: 1, i: 1, input: 1, o: 1, output: 1, t: 1, transform: 1 }, ["o", "output"]),
  n4biasfieldcorrection: medAntsOutput({ d: 1, "image-dimensionality": 1, i: 1, "input-image": 1, o: 1, output: 1, x: 1, "mask-image": 1, w: 1, "weight-image": 1, s: 1, "shrink-factor": 1, c: 1, convergence: 1, b: 1, "bspline-fitting": 1, t: 1, "histogram-sharpening": 1 }, ["o", "output"]),
  denoiseimage: medAntsOutput({ d: 1, "image-dimensionality": 1, i: 1, "input-image": 1, o: 1, output: 1, x: 1, "mask-image": 1, n: 1, "noise-model": 1, s: 1, "shrink-factor": 1, p: 1, "patch-radius": 1, r: 1, "search-radius": 1 }, ["o", "output"]),
  atropos: medAntsOutput({ d: 1, dimensionality: 1, a: 1, "intensity-image": 1, o: 1, output: 1, i: 1, initialization: 1, x: 1, mask: 1, c: 1, convergence: 1, m: 1, mrf: 1, k: 1, "likelihood-model": 1, p: 1, "posterior-formulation": 1 }, ["o", "output"]),
  kellykapowski: medAntsOutput({ d: 1, dimensionality: 1, s: 1, segmentation: 1, g: 1, "gray-matter-image": 1, w: 1, "white-matter-image": 1, c: 1, "csf-image": 1, o: 1, output: 1, t: 1, "thickness-prior-estimate": 1, r: 1, convergence: 1 }, ["o", "output"]),
  antsmotioncorr: medAntsOutput({ d: 1, dimensionality: 1, a: 1, "fixed-image": 1, o: 1, output: 1, m: 1, metric: 1, t: 1, transform: 1, i: 1, iterations: 1, u: 1, "use-histogram-matching": 1, e: 1, "use-estimate-learning-rate-once": 1 }, ["o", "output"]),
  antsjointfusion: medAntsOutput({ d: 1, dimensionality: 1, t: 1, "target-image": 1, g: 1, "atlas-image": 1, l: 1, "atlas-segmentation": 1, o: 1, output: 1, m: 1, mask: 1, c: 1, "patch-radius": 1, s: 1, "search-radius": 1, b: 1, beta: 1 }, ["o", "output"]),
  antsregistrationsyn: medNamedOutput({ d: 1, f: 1, m: 1, o: 1, t: 1, n: 1, j: 1, p: 1 }, ["o"]),
  antsbrainextraction: medNamedOutput({ d: 1, a: 1, e: 1, m: 1, o: 1, k: 1, c: 1, q: 1 }, ["o"]),
  antscorticalthickness: medNamedOutput({ d: 1, a: 1, e: 1, t: 1, p: 1, m: 1, o: 1, k: 1, c: 1, q: 1, g: 1, w: 1 }, ["o"]),
  antslongitudinalcorticalthickness: medNamedOutput({ d: 1, e: 1, t: 1, p: 1, m: 1, o: 1, k: 1, c: 1 }, ["o"]),
  antsmultivariatetemplateconstruction2: medNamedOutput({ o: 1, d: 1, i: 1, g: 1, j: 1, k: 1, f: 1, m: 1, n: 1, r: 1, s: 1, t: 1, w: 1 }, ["o"]),
  thresholdimage: (args: string[]) => medTargets([medScan(args, {}).operands[2]]),
  imagemath: (args: string[]) => medTargets([medScan(args, {}).operands[1]]),
  convertimage: MED_LAST,
  resampleimage: (args: string[]) => medTargets([medScan(args, {}).operands[2]]),
  warpimagemultitransform: (args: string[]) => medTargets([medScan(args, {}).operands[2]]),
  averageimages: (args: string[]) => medTargets([medScan(args, {}).operands[1]]),
  averageaffinetransform: (args: string[]) => medTargets([medScan(args, {}).operands[1]]),
  composemultitransform: (args: string[]) => medTargets([medScan(args, {}).operands[1]]),
  createjacobiandeterminantimage: MED_LAST, multiplyimages: MED_LAST, smoothimage: MED_LAST,
  unsharpmask: MED_LAST, tileimages: (args: string[]) => medTargets([medScan(args, {}).operands[1]]),
  permuteflipimageorientationaxes: MED_LAST, setdirectionbymatrix: (args: string[]) => medTargets([medScan(args, {}).operands[2]]),
  copyimageheaderinformation: (args: string[]) => medTargets([medScan(args, {}).operands[1]]),
  printheader: MED_SILENT, measureimagesimilarity: MED_SILENT,
  elastix: medNamedOutput({ f: 1, fixed: 1, m: 1, moving: 1, out: 1, p: 1, parameter: 1, fMask: 1, mMask: 1, threads: 1 }, ["out"]),
  transformix: medNamedOutput({ in: 1, input: 1, out: 1, tp: 1, "transform-parameter": 1, threads: 1 }, ["out"]),
  c3d: medNamedOutput({ o: 1, output: 1, type: 1, spacing: 1, origin: 1, orient: 1, threshold: 4, smooth: 1, resample: 1, swapdim: 1, flip: 1, replace: -1, int: 1, info: 0, verbose: 0 }, ["o", "output"]),
  c2d: medNamedOutput({ o: 1, output: 1, type: 1, spacing: 1, origin: 1, threshold: 4, smooth: 1, resample: 1 }, ["o", "output"]),
  c4d: medNamedOutput({ o: 1, output: 1, type: 1, spacing: 1, origin: 1, threshold: 4, smooth: 1, resample: 1 }, ["o", "output"]),
  plastimatch: plastimatchWrites,
  // AFNI
  "3dcalc": afniWrites, "3dtstat": afniWrites, "3dvolreg": afniWrites, "3dallineate": afniWrites,
  "3dskullstrip": afniWrites, "3dresample": afniWrites, "3dmerge": afniWrites, "3dzeropad": afniWrites,
  "3ddeconvolve": afniWrites, "3dremlfit": afniWrites, "3dttest++": afniWrites, "3dmvm": afniWrites,
  "3dclusterize": afniWrites, "3dmasktool": afniWrites, "3dqwarp": afniWrites, "3dnwarpapply": afniWrites,
  "3dnwarpcat": afniWrites, "3dwarpdrive": afniWrites, "3dwarp": afniWrites, "3drotate": afniWrites,
  "3dfourier": afniWrites, "3ddetrend": afniWrites, "3dbandpass": afniWrites, "3dtproject": afniWrites,
  "3dlme": afniWrites, "3dlmer": afniWrites, "3danova": afniWrites, "3dtcat": afniWrites,
  "3dtshift": afniWrites, "3dmean": afniWrites, "3dautomask": afniWrites, "3dunifize": afniWrites,
  "3ddespike": afniWrites, "3dretroicor": afniWrites, "3dvol2surf": afniWrites, "3dsurf2vol": afniWrites,
  surfsmooth: medNamedOutput({ input: 1, out: 1, surf_A: 1, surf_B: 1, met: 1, fwhm: 1, Niter: 1 }, ["out"]),
  convertsurface: medNamedOutput({ i: 1, input: 1, o: 1, output: 1, o_ply: 1, o_gii: 1 }, ["o", "output", "o_ply", "o_gii"]),
  isosurface: medNamedOutput({ o: 1, output: 1, input: 1, isoval: 1, Tsmooth: 1 }, ["o", "output"]),
  afni_proc: afniWrites, "afni_proc.py": afniWrites,
  "@sswarper": medNamedOutput({ input: 1, subid: 1, odir: 1, base: 1, skullstrip_opts: -1 }, ["odir"]),
  sswarper2: medNamedOutput({ input: 1, subid: 1, odir: 1, base: 1 }, ["odir"]),
  "3dcopy": MED_LAST,
  "3drefit": medInPlace({ atrcopy: 2, atrfloat: 2, atrint: 2, atrstring: 2, duporigin: 1, xyzscale: 1, xorigin: 1, yorigin: 1, zorigin: 1, xdel: 1, ydel: 1, zdel: 1, view: 1, space: 1 }),
  "3dinfo": MED_SILENT, "3dbrickstat": MED_SILENT, "3dmaskave": MED_SILENT, "3droistats": MED_SILENT,
  afni: MED_SILENT, suma: MED_SILENT,
  // MRtrix diffusion
  mrconvert: mrtrixWrites, mrmath: mrtrixWrites, mrcat: mrtrixWrites, mrgrid: mrtrixWrites,
  mrresize: mrtrixWrites, mrthreshold: mrtrixWrites, mrcalc: mrtrixWrites, mrregister: mrtrixWrites,
  mrtransform: mrtrixWrites, warpconvert: mrtrixWrites, warpinvert: mrtrixWrites, warpinit: mrtrixWrites,
  dwidenoise: mrtrixWrites, dwibiascorrect: mrtrixWrites, dwifslpreproc: mrtrixWrites,
  dwi2mask: mrtrixWrites, dwi2tensor: mrtrixWrites, dwigradcheck: mrtrixWrites,
  mrdegibbs: mrtrixWrites, dwinormalise: mrtrixWrites, population_template: mrtrixWrites,
  dwi2response: dwi2responseWrites, dwi2fod: dwi2fodWrites, tensor2metric: tensor2metricWrites,
  tckgen: mrtrixWrites, tckedit: mrtrixWrites, tckconvert: mrtrixWrites, tckmap: mrtrixWrites,
  tcksift: mrtrixWrites, tcksift2: mrtrixWrites, tck2connectome: mrtrixWrites,
  connectome2tck: mrtrixWrites, labelconvert: mrtrixWrites, labelsgmfix: mrtrixWrites,
  "5ttgen": mrtrixWrites, "5tt2vis": mrtrixWrites, maskfilter: mrtrixWrites, meshconvert: mrtrixWrites,
  mrinfo: MED_SILENT, mrstats: MED_SILENT, mrdump: MED_SILENT, mrhistogram: MED_SILENT,
  maskdump: MED_SILENT, mrview: MED_SILENT, shview: MED_SILENT,
  // AI segmentation and radiomics
  nnunetv2_predict: medNamedOutput({ i: 1, input_folder: 1, o: 1, output_folder: 1, d: 1, dataset: 1, c: 1, configuration: 1, f: -1, folds: -1, tr: 1, trainer: 1, p: 1, plans: 1, device: 1, "save_probabilities": 0, "disable_tta": 0 }, ["o", "output_folder"]),
  nnunet_predict: medNamedOutput({ i: 1, input_folder: 1, o: 1, output_folder: 1, t: 1, task: 1, m: 1, model: 1, f: -1, folds: -1 }, ["o", "output_folder"]),
  totalsegmentator: medNamedOutput({ i: 1, input: 1, o: 1, output: 1, task: 1, device: 1, fast: 0, "ml": 0, "nr_thr_resamp": 1, "nr_thr_saving": 1 }, ["o", "output"]),
  "hd-bet": medNamedOutput({ i: 1, input: 1, o: 1, output: 1, device: 1, mode: 1, tta: 1, pp: 1 }, ["o", "output"]),
  deepbet: medNamedOutput({ i: 1, input: 1, o: 1, output: 1, device: 1 }, ["o", "output"]),
  pyradiomics: medNamedOutput({ o: 1, out: 1, output: 1, param: 1, format: 1, verbosity: 1 }, ["o", "out", "output"]),
  // pathology and microscopy
  bfconvert: medLastOperand({ series: 1, tilex: 1, tiley: 1, compression: 1, quality: 1, pyramid_resolutions: 1, pyramid_scale: 1, crop: 1, channel: 1, z: 1, t: 1, timepoint: 1, plane: 1 }),
  cellprofiler: medNamedOutput({ p: 1, pipeline: 1, o: 1, output: 1, "output-directory": 1, i: 1, input: 1, "input-directory": 1, c: 0, r: 0, d: 1, data_file: 1 }, ["o", "output", "output-directory"]),
  ilastik: medNamedOutput({ headless: 0, project: 1, output_filename_format: 1, export_source: 1, output_format: 1, output_internal_path: 1, table_filename: 1, "readonly": 0 }, ["output_filename_format", "table_filename"]),
  cellpose: medNamedOutput({ dir: 1, image_path: 1, savedir: 1, pretrained_model: 1, diameter: 1, chan: 1, chan2: 1, flow_threshold: 1, cellprob_threshold: 1, use_gpu: 0, save_tif: 0, save_png: 0, no_npy: 0 }, ["savedir"]),
  "run_infer": medNamedOutput({ input_dir: 1, output_dir: 1, model_path: 1, model_mode: 1, nr_types: 1, batch_size: 1 }, ["output_dir"]),
  showinf: MED_SILENT, "openslide-show-properties": MED_SILENT, "openslide-quickhash1sum": MED_SILENT,
  qupath: MED_SILENT, napari: MED_SILENT, imagej: MED_SILENT, fiji: MED_SILENT,
  // viewers, print-only dumps, remote senders and script shells that write nothing here
  dcmdump: MED_SILENT, dcm_dump: MED_SILENT, gdcmdump: MED_SILENT, dicom_hdr: MED_SILENT,
  storescu: MED_SILENT, findscu: MED_SILENT, echoscu: MED_SILENT, movescu: MED_SILENT,
  termscu: MED_SILENT, dcmsend: MED_SILENT, orthanc: MED_SILENT, weasis: MED_SILENT,
  horos: MED_SILENT, osirix: MED_SILENT, microdicom: MED_SILENT, "itk-snap": MED_SILENT,
  mricrogl: MED_SILENT, mricron: MED_SILENT, slicer: MED_SILENT, "3dslicer": MED_SILENT,
  spm12: MED_SILENT, cat12: MED_SILENT,
});

/**
 * The file a medical-imaging tool writes in one segment, if it is one: a dry run, help and version write
 * nothing, a delegating runner's own error file counts, the `dcmtk` proxy runs the tool it names, and a
 * build suffix (`afni_proc.py`, `antsRegistrationSyN.sh`, `dcm2niix.exe`) is the tool itself.
 */
function medWrites(words: string[]): string[] {
  const { words: command, extra } = medCommand(words);
  let [rawVerb, ...args] = command;
  if (rawVerb === undefined) return medTargets(extra);
  if (rawVerb.toLowerCase() === "dcmtk" && args[0] !== undefined && !args[0].startsWith("-")) {
    rawVerb = args[0];
    args = args.slice(1);
  }
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd|jar|cli)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (medAsking(args) || medDry(args)) return medTargets(extra);
  const tool = Object.hasOwn(MED_TOOLS, verb) ? MED_TOOLS[verb] : undefined;
  return medTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}
/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a medical-imaging tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...medWrites(words)]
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
