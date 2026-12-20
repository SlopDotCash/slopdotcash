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

/** One localization or translation tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface LocScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
  /** Help, version or a dry run parsed as the tool's own flag, so it writes nothing. */
  quiet: boolean;
}

/**
 * Scan a localization or translation tool's arguments past its settings' values, so
 * `msgfmt -o gen/fr.mo po/fr.po`, `xgettext -o gen/messages.pot src/app.c` and
 * `pybabel compile -d gen/locale -l fr` write only what they name: `--output-file=gen/fr.mo`,
 * `--output-file gen/fr.mo`, `-ogen/fr.mo` and a single-dash long option (`lrelease
 * -qm gen/app_fr.qm app_fr.ts`) all name the same setting, an option that takes several values takes them all (a count
 * of -1 takes every word up to the next option), an option whose value is optional records an empty value
 * when none follows, and `--` ends the options. A letter's meaning is the tool's: msgmerge's `-U` rewrites
 * its first operand where msggrep's `-i` only ignores case, and po4a-translate's `-o` passes a plugin
 * option where msgfmt's `-o` names the file. Option tables are read with `Object.hasOwn`, so
 * `--constructor` is an unknown flag, never a setting. Help, version and `--dry-run`
 * count only where the tool itself parses them as its own flag: a `--help` an option
 * takes as its value (`msggrep -e --help -o gen/hits.po`), one after `--`, or one
 * belonging to a trailing command the tool runs (`msgfilter -o gen/fr.po sed --help`,
 * where the first operand starts that command and ends the tool's own options) is
 * not the tool asking, and the file it writes still counts.
 */
function locScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set(), trailingCommand = false): LocScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  let quiet = false;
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
  let optionsEnded = false, trailing = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (trailing) { operands.push(word); continue; }
    if (optionsEnded || word === "-" || !word.startsWith("-") && !word.startsWith("+")
      || (/^-\d/.test(word) && countOf(word[1]!) === undefined && countOf(word.slice(1).split("=")[0]!) === undefined)) {
      operands.push(word);
      if (trailingCommand) trailing = true;
      continue;
    }
    if (word === "--") { optionsEnded = true; continue; }
    const asking = /^-{1,2}(help|version|dry-run)$/.exec(word);
    if (asking && (countOf(asking[1]!) ?? 0) === 0) { quiet = true; flags.add(asking[1]!); continue; }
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
  return { operands, options, flags, quiet };
}

/**
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `uv run pybabel compile -d gen/locale -l fr`,
 * `python3 manage.py makemessages -l fr`, `xvfb-run -a -e gen/xvfb.err lupdate app.pro`
 * (whose own `-e` error file is a write too) and `timeout 60 msgfmt -o gen/fr.mo po/fr.po`.
 * A package script (`pnpm run translate`) is not a localization or translation tool.
 */
function locCommand(words: string[]): { words: string[]; extra: string[] } {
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
  if (/^python[0-9.]*$/.test(rest[0] ?? "") && rest[1] === "-m" && rest[2] === "django") {
    return { words: ["django-admin", ...rest.slice(3)], extra };
  }
  if (/^(?:python[0-9.]*|perl|ruby|node)$/.test(rest[0] ?? "") && rest[1] !== undefined && !rest[1].startsWith("-")) {
    return { words: [path.basename(rest[1]), ...rest.slice(2)], extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const locNamed = ({ options }: LocScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a localization or translation tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function locLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout" || target === "NULL"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const locTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(locLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, the arguments after it, and whether a global help, version or dry-run flag came first: a subcommand form runs. */
function locSub(args: string[], takes: Record<string, number> = {}): [string, string[], boolean] {
  let quiet = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1), quiet];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2), quiet];
    if (/^-{1,2}(?:help|version|dry-run)$/.test(word)) quiet = true;
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += (Object.hasOwn(takes, body) ? takes[body]! : 0);
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === letters.length - 1) at += takes[letters[first]!]!;
  }
  return ["", [], quiet];
}

/** Whether a command opens by asking for help or a version as a bare subcommand (`pybabel help`, `formatjs version`); a dashed flag counts only where the tool's own scan parses it, never as an option's value or a trailing command's argument. */
const locAsking = (args: string[]) => /^(?:help|version)$/.test(args[0] ?? "");

/** A file's stem: `gen/fr.po` is `gen/fr`, and a name with no extension is itself. */
const locStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");
/** A print-only catalog reader or message printer: what a pipeline names is the pipeline's, so nothing here. */
const LOC_SILENT = () => [] as string[];

/** The values of a tool's named output options: `msgfmt -o gen/fr.mo po/fr.po` writes `gen/fr.mo`, and the catalog is only read. */
const locNamedOut = (takes: Record<string, number>, ...names: string[]) =>
  (args: string[]) => {
    const scan = locScan(args, takes);
    return scan.quiet ? [] : locTargets(locNamed(scan, ...names));
  };

/** Place `name` in `dir` unless it already carries a path there. */
const locPlace = (dir: string | undefined, name: string) =>
  dir === undefined || name.startsWith("/") || name.startsWith(`${dir}/`) ? name : `${dir.replace(/\/$/, "")}/${name}`;

/** The literal directory before a template or glob segment: `gen/locales/$LOCALE/$NAMESPACE.json` is `gen/locales`, and a plain file is itself. */
const locTemplateDir = (target: string) => {
  const parts = target.split("/");
  const at = parts.findIndex((part) => /[$*]/.test(part));
  if (at === -1) return target;
  return at === 0 ? "." : parts.slice(0, at).join("/");
};

/**
 * xgettext writes the catalog its `-o` names, else `<domain>.po` (default domain
 * `messages`) in its `-p` directory or the working directory: a bare
 * `xgettext src/app.c` still writes `messages.po`. `-o -` streams, `-k` names a
 * keyword and `-c` an optional comment tag, never a file.
 */
function xgettextWrites(args: string[]): string[] {
  const scan = locScan(args, {
    o: 1, output: 1, d: 1, "default-domain": 1, p: 1, "output-dir": 1, D: 1, directory: 1,
    f: 1, "files-from": 1, L: 1, language: 1, k: 1, keyword: 0, "from-code": 1,
    "copyright-holder": 1, "package-name": 1, "package-version": 1, "msgid-bugs-address": 1,
    x: 1, "exclude-file": 1, flag: 1, w: 1, width: 1, c: 0, "add-comments": 0,
    "add-location": 0, n: 0, "no-location": 0, a: 0, "extract-all": 0, j: 0, "join-existing": 0,
    s: 0, "sort-output": 0, F: 0, "sort-by-file": 0, "omit-header": 0, i: 0, indent: 0,
    "no-wrap": 0, strict: 0, "properties-output": 0, "stringtable-output": 0, qt: 0, kde: 0, boost: 0,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "o", "output");
  if (named.length) return locTargets(named);
  const domain = locNamed(scan, "d", "default-domain").at(-1) ?? "messages";
  return locTargets([locPlace(locNamed(scan, "p", "output-dir").at(-1), `${domain}.po`)]);
}

/**
 * msginit writes the catalog its `-o` names, else `<language>.po` in the working
 * directory for its `-l` locale (`-l ja_JP.UTF-8` writes `ja.po`); with neither,
 * the locale is the environment's and no file can be named.
 */
function msginitWrites(args: string[]): string[] {
  const scan = locScan(args, {
    i: 1, input: 1, o: 1, "output-file": 1, l: 1, locale: 1, w: 1, width: 1,
    "no-translator": 0, "properties-input": 0, "stringtable-input": 0,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "o", "output-file");
  if (named.length) return locTargets(named);
  const locale = locNamed(scan, "l", "locale").at(-1);
  if (locale === undefined) return [];
  return locTargets([`${locale.split(/[_@.]/)[0]}.po`]);
}

/**
 * msgmerge streams to stdout by default; `-o` names the merged catalog and
 * `-U`/`--update` rewrites the definition catalog (its first operand) in place,
 * with a `~` backup beside it under `--backup`. The reference template and any
 * `--compendium` are only read.
 */
function msgmergeWrites(args: string[]): string[] {
  const scan = locScan(args, {
    o: 1, "output-file": 1, U: 0, update: 0, N: 0, "no-fuzzy-matching": 0, previous: 0,
    C: 1, compendium: 1, w: 1, width: 1, "no-wrap": 0, s: 0, "sort-output": 0,
    F: 0, "sort-by-file": 0, "multi-domain": 0, lang: 1, "for-msgfmt": 0,
    q: 0, quiet: 0, v: 0, verbose: 0, backup: 0,
  });
  if (scan.quiet) return [];
  const targets = [...locNamed(scan, "o", "output-file")];
  const definition = scan.operands[0];
  if ((scan.flags.has("U") || scan.flags.has("update")) && definition !== undefined) {
    targets.push(definition);
    if (scan.flags.has("backup")) targets.push(`${definition}~`);
  }
  return locTargets(targets);
}

/**
 * msgfmt compiles the catalog its `-o` names — under `--strict` a name without
 * `.mo`/`.gmo` gains `.mo` — and without `-o` still writes `messages.mo` in the
 * working directory, so even a checking run (`-c --statistics`) writes unless it
 * is pointed at `/dev/null`. Its Java, C# and Tcl modes write under the `-d`
 * directory (the working directory when none is named); its desktop and XML
 * modes stream unless `-o` names the localized file, and their `-d` only names
 * where the translations are read from.
 */
function msgfmtWrites(args: string[]): string[] {
  const scan = locScan(args, {
    o: 1, "output-file": 1, r: 1, resource: 1, d: 1, directory: 1, l: 1, locale: 1,
    D: 1, template: 1, a: 1, alignment: 1, endianness: 1, strict: 0, c: 0, check: 0,
    statistics: 0, f: 0, "use-fuzzy": 0, java: 0, java2: 0, csharp: 0, tcl: 0,
    desktop: 0, xml: 0, "check-format": 0, "check-header": 0, "check-domain": 0,
    v: 0, verbose: 0, q: 0, quiet: 0,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "o", "output-file");
  if (named.length) {
    return locTargets(named.map((name) =>
      scan.flags.has("strict") && name !== "-" && !/\.g?mo$/i.test(name) ? `${name}.mo` : name));
  }
  if (scan.flags.has("desktop") || scan.flags.has("xml")) return [];
  if (scan.flags.has("java") || scan.flags.has("java2") || scan.flags.has("csharp") || scan.flags.has("tcl")) {
    return locTargets([locNamed(scan, "d", "directory").at(-1) ?? "."]);
  }
  return locTargets(["messages.mo"]);
}

/**
 * The gettext filters stream to stdout by default and write only the catalog
 * their `-o` names: msgunfmt decompiling a `.mo`, msgcat, msgattrib, msgcomm,
 * msgconv, msgen, msggrep (whose `-i` ignores case and `-e` names the pattern)
 * and msguniq. A `--lang`, `--to-code` or pattern value is never the file.
 */
const gettextFilter = (extra: Record<string, number> = {}) => locNamedOut({
  o: 1, "output-file": 1, w: 1, width: 1, "no-wrap": 0, s: 0, "sort-output": 0,
  F: 0, "sort-by-file": 0, lang: 1, ...extra,
}, "o", "output-file");

/**
 * msgfilter runs its filter command over a catalog: `-o` names the file it
 * writes and `-i` the one it reads, while the operands are the filter itself
 * (`msgfilter -i po/fr.po -o gen/fr.po sed -e s/a/b/`), never a catalog.
 */
const msgfilterWrites = (args: string[]) => {
  const scan = locScan(args, {
    i: 1, input: 1, o: 1, "output-file": 1, w: 1, width: 1, "no-wrap": 0, lang: 1, "keep-header": 0,
  }, new Set(), true);
  return scan.quiet ? [] : locTargets(locNamed(scan, "o", "output-file"));
};

/** gettextize installs the gettext infrastructure: the `po/` directory, and `intl/` too under `--intl`. */
function gettextizeWrites(args: string[]): string[] {
  const scan = locScan(args, { copy: 0, intl: 0, f: 0, force: 0 });
  if (scan.quiet) return [];
  return locTargets(["po", ...(scan.flags.has("intl") ? ["intl"] : [])]);
}

/**
 * A Translate Toolkit converter (`po2xliff`, `csv2po`, `pot2po`, `pocompile`,
 * `pofilter`, `pogrep`, `pomerge` and their kin) writes the file its `-o` names,
 * else its second operand, reading the first: `po2xliff po/fr.po gen/fr.xlf`.
 * A lone input streams to stdout, and a `-t` template is only read.
 */
function translatePairWrites(args: string[]): string[] {
  const scan = locScan(args, {
    i: 1, input: 1, o: 1, output: 1, t: 1, template: 1, x: 1, exclude: 1,
    progress: 1, errorlevel: 1, manpage: 0, P: 0, pot: 0, S: 0, timestamp: 0,
    duplicates: 1, l: 1, language: 1, charset: 1, columnorder: 1, threshold: 1,
    filteraction: 1, test: 1, excludefilter: 1, invert: 0, search: 1, header: 0,
    "invert-match": 0, "ignore-case": 0, regexp: 0, accel: 1, rewrite: 1,
    usefuzzy: 0, "use-fuzzy": 0, var: 1, format: 1, style: 1,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "o", "output");
  if (named.length) return locTargets(named);
  return scan.operands.length >= 2 ? locTargets([scan.operands[1]]) : [];
}

/**
 * pybabel's catalog commands: `extract` writes only its `-o` template (else it
 * streams); `init`, `update` and `compile` write their `-o` file, else
 * `<dir>/<locale>/LC_MESSAGES/<domain>.po` (`.mo` when compiling) for the `-d`
 * directory, `-l` locale and `-D` domain they name — every locale under `-d`
 * when no `-l` is given, so the directory itself is the write, and a compiling
 * `-i` catalog without `-o` or `-d` gains a `.mo` beside it. `concat` and
 * `merge` write only their `-o`. An `update --check` writes nothing.
 */
function pybabelWrites(args: string[]): string[] {
  const [sub, rest, quiet] = locSub(args);
  if (quiet) return [];
  const takes = {
    o: 1, "output-file": 1, i: 1, "input-file": 1, d: 1, directory: 1, "output-dir": 1,
    l: 1, locale: 1, D: 1, domain: 1, F: 1, "mapping-file": 1, k: 1, keywords: 1,
    c: 1, "comment-tags": 1, "input-dirs": 1, "project": 1, "version": 1,
    "copyright-holder": 1, "msgid-bugs-address": 1, width: 1, w: 1, "no-wrap": 0,
    "omit-header": 0, "sort-by-file": 0, "sort-output": 0, "strip-comments": 0,
    "add-location": 0, "no-location": 0, "previous": 0, "ignore-obsolete": 0,
    "no-fuzzy-matching": 0, check: 0, f: 0, fuzzy: 0, statistics: 0, "use-fuzzy": 0,
    header: 1, "header-comment": 1, "creation-date": 1, "revision-date": 1,
  };
  const scan = locScan(rest, takes);
  if (scan.quiet) return [];
  const named = locNamed(scan, "o", "output-file");
  if (sub === "extract" || sub === "concat" || sub === "merge") return locTargets(named);
  if (sub !== "init" && sub !== "update" && sub !== "compile") return [];
  if (sub === "update" && scan.flags.has("check")) return [];
  if (named.length) return locTargets(named);
  const dir = locNamed(scan, "d", "directory", "output-dir").at(-1);
  const locale = locNamed(scan, "l", "locale").at(-1);
  const domains = (locNamed(scan, "D", "domain").at(-1) ?? "messages").split(/\s+/).filter(Boolean);
  const ext = sub === "compile" ? "mo" : "po";
  if (dir !== undefined && locale !== undefined) {
    return locTargets(domains.map((domain) => `${dir.replace(/\/$/, "")}/${locale}/LC_MESSAGES/${domain}.${ext}`));
  }
  if (dir !== undefined) return locTargets([dir]);
  const input = locNamed(scan, "i", "input-file").at(-1);
  if (sub === "compile" && input !== undefined) return locTargets([`${locStem(input)}.mo`]);
  return [];
}

/**
 * Django's catalog commands, as `django-admin` or through `manage.py`:
 * `makemessages` writes `locale/<language>/LC_MESSAGES/<domain>.po` for each
 * `-l` language (the `locale/` directory itself under `-a`, plus
 * `locale/<domain>.pot` under `--keep-pot`), and `compilemessages` writes a
 * `.mo` beside each `.po`, so the language's `LC_MESSAGES` directory — or
 * `locale/` for every language — is the write. Other management commands are
 * not catalog tools here.
 */
function djangoWrites(args: string[]): string[] {
  const [sub, rest, quiet] = locSub(args, { settings: 1, pythonpath: 1 });
  if (quiet) return [];
  if (sub !== "makemessages" && sub !== "compilemessages") return [];
  const scan = locScan(rest, {
    l: 1, locale: 1, d: 1, domain: 1, e: 1, extension: 1, i: 1, ignore: 1,
    a: 0, all: 0, "keep-pot": 0, "no-wrap": 0, "no-location": 0, "no-obsolete": 0,
    "use-fuzzy": 0, f: 0, symlink: 0, s: 0, v: 1, verbosity: 1, settings: 1, pythonpath: 1,
    "no-color": 0, "force-color": 0, traceback: 0, skip: 0,
  });
  if (scan.quiet) return [];
  const locales = locNamed(scan, "l", "locale");
  const domain = locNamed(scan, "d", "domain").at(-1) ?? "django";
  if (sub === "makemessages") {
    const targets = locales.map((locale) => `locale/${locale}/LC_MESSAGES/${domain}.po`);
    if (scan.flags.has("a") || scan.flags.has("all")) targets.push("locale");
    if (scan.flags.has("keep-pot")) targets.push(`locale/${domain}.pot`);
    return locTargets(targets);
  }
  if (locales.length) return locTargets(locales.map((locale) => `locale/${locale}/LC_MESSAGES`));
  return locTargets(["locale"]);
}

/**
 * FormatJS: `extract` writes its `--out-file` catalog or a file per component
 * under `--messages-dir`, `compile` writes only its `--out-file` (else it
 * streams the compiled messages), and `compile-folder` writes its second
 * operand folder. `verify` and `lint` only report.
 */
function formatjsWrites(args: string[]): string[] {
  const [sub, rest, quiet] = locSub(args);
  if (quiet) return [];
  const scan = locScan(rest, {
    "out-file": 1, "messages-dir": 1, format: 1, "id-interpolation-pattern": 1,
    "pseudo-locale": 1, "additional-component-names": 1, "additional-function-names": 1,
    "pragma": 1, ast: 0, flatten: 0, "extract-source-location": 0, "skip-errors": 0,
    "preserve-whitespace": 0, "throws": 0,
  });
  if (scan.quiet) return [];
  if (sub === "extract") return locTargets([...locNamed(scan, "out-file"), ...locNamed(scan, "messages-dir")]);
  if (sub === "compile") return locTargets(locNamed(scan, "out-file"));
  if (sub === "compile-folder") return scan.operands.length >= 2 ? locTargets([scan.operands[1]]) : [];
  return [];
}

/**
 * i18next-parser writes the catalog its `-o` template names for every locale
 * and namespace, so the literal directory before `$LOCALE`/`$NAMESPACE` is the
 * write; a template with no variable is the file itself.
 */
function i18nextParserWrites(args: string[]): string[] {
  const scan = locScan(args, {
    o: 1, output: 1, c: 1, config: 1, l: 1, locales: 1, silent: 0, verbose: 0,
    "fail-on-warnings": 0, "fail-on-update": 0, "create-old-catalogs": 0, "keep-removed": 0,
  });
  if (scan.quiet) return [];
  return locTargets(locNamed(scan, "o", "output").map(locTemplateDir));
}

/**
 * vue-i18n-extract's `report` writes its `--output` report; `add` and `remove`
 * rewrite the language files its `--languageFiles` glob names, so the glob's
 * literal directory is the write.
 */
function vueI18nExtractWrites(args: string[]): string[] {
  const [sub, rest, quiet] = locSub(args);
  if (quiet) return [];
  const scan = locScan(rest, { vueFiles: 1, languageFiles: 1, output: 1, add: 0, remove: 0 });
  if (scan.quiet) return [];
  const targets = [...locNamed(scan, "output")];
  if (sub === "add" || sub === "remove" || scan.flags.has("add") || scan.flags.has("remove")) {
    targets.push(...locNamed(scan, "languageFiles").map(locTemplateDir));
  }
  return locTargets(targets);
}

/**
 * i18n-tasks' rewriting commands (`normalize`, `add-missing`, `remove-unused`,
 * `translate-missing`) rewrite the locale files under `config/locales` by
 * default; its reporting commands (`health`, `missing`, `unused`) only print.
 */
function i18nTasksWrites(args: string[]): string[] {
  const [sub, rest, quiet] = locSub(args, { c: 1, config: 1 });
  if (quiet || locScan(rest).quiet) return [];
  return /^(?:normalize|add-missing|remove-unused|translate-missing)$/.test(sub)
    ? locTargets(["config/locales"]) : [];
}

/** Paraglide's compiler writes the generated messages under its `--outdir`, `src/paraglide` by default. */
function paraglideWrites(args: string[]): string[] {
  const [sub, rest, quiet] = locSub(args);
  if (quiet) return [];
  if (sub !== "compile") return [];
  const scan = locScan(rest, { outdir: 1, project: 1, strategy: 1, "emit-gitignore": 0, silent: 0 });
  if (scan.quiet) return [];
  return locTargets([locNamed(scan, "outdir").at(-1) ?? "src/paraglide"]);
}

/**
 * intltool-merge merges translations into a template: its operands are the
 * `po` directory it reads, the template it reads and the localized file it
 * writes, and a `-c` cache file is written too. Its style letters (`-d`
 * desktop, `-x` XML, `-k` keys) name no file.
 */
function intltoolMergeWrites(args: string[]): string[] {
  const scan = locScan(args, {
    c: 1, cache: 1, b: 0, "ba-style": 0, d: 0, "desktop-style": 0, k: 0, "keys-style": 0,
    r: 0, "rfc822deb-style": 0, s: 0, "schemas-style": 0, u: 0, "quoted-style": 0,
    x: 0, "xml-style": 0, m: 0, "multiple-output": 0, p: 0, "pass-through": 0,
  });
  if (scan.quiet) return [];
  const targets = [...locNamed(scan, "c", "cache")];
  if (scan.operands.length >= 3) targets.push(scan.operands[2]!);
  return locTargets(targets);
}

/**
 * intltool-extract writes the header beside its operand (`app.desktop.in`
 * gains `app.desktop.in.h`), or in its `--srcdir` when one is named.
 */
function intltoolExtractWrites(args: string[]): string[] {
  const scan = locScan(args, { type: 1, srcdir: 1, local: 0, update: 0 });
  if (scan.quiet) return [];
  const input = scan.operands[0];
  if (input === undefined) return [];
  const dir = locNamed(scan, "srcdir").at(-1);
  const name = `${input.split("/").at(-1)}.h`;
  return locTargets([dir === undefined ? `${input}.h` : locPlace(dir, name)]);
}

/**
 * intltool-update rewrites `<language>.po` in the `po` directory it runs in;
 * its `--pot` form writes a template in the working directory, whose name the
 * project's configuration chooses, so the directory itself is the write.
 */
function intltoolUpdateWrites(args: string[]): string[] {
  const scan = locScan(args, {
    p: 0, pot: 0, m: 0, "maintain": 0, r: 0, remove: 0, g: 1, "gettext-package": 1,
    d: 0, dist: 0, "no-backup": 0, verbose: 0,
  });
  if (scan.quiet) return [];
  if (scan.flags.has("p") || scan.flags.has("pot")) return locTargets(["."]);
  const language = scan.operands[0];
  return language === undefined ? [] : locTargets([`${language}.po`]);
}

/**
 * po4a's own commands: the driver rewrites the catalogs and localized
 * documents its configuration names, so the working directory is the write
 * unless both `--no-update` and `--no-translations` leave it nothing to do;
 * `po4a-gettextize` writes the `-p` catalog it creates, `po4a-translate` the
 * `-l` localized document (its `-o` only passes a plugin option),
 * `po4a-updatepo` rewrites its `-p` catalog in place, and `po4a-normalize`
 * writes the `-p` and `-l` files it is given. The `-m` master is only read.
 */
const po4aTakes = {
  f: 1, format: 1, m: 1, master: 1, p: 1, po: 1, l: 1, localized: 1, o: 1, option: 1,
  a: 1, addendum: 1, A: 1, "addendum-charset": 1, M: 1, "master-charset": 1,
  L: 1, "localized-charset": 1, k: 1, keep: 1, w: 1, width: 1, v: 0, verbose: 0,
  "no-backups": 0, "rm-backups": 0, "no-update": 0, "no-translations": 0, force: 0,
  "translate-only": 1, "variable": 1, "po-file": 1, "master-file": 1,
};
function po4aWrites(args: string[]): string[] {
  const scan = locScan(args, po4aTakes);
  if (scan.quiet) return [];
  if (scan.operands.length === 0) return [];
  if (scan.flags.has("no-update") && scan.flags.has("no-translations")) return [];
  return locTargets(["."]);
}
const po4aNamed = (...names: string[]) => (args: string[]) => {
  const scan = locScan(args, po4aTakes);
  return scan.quiet ? [] : locTargets(locNamed(scan, ...names));
};

/**
 * Qt's catalog tools: lupdate writes every `.ts` its `-ts` options name, and
 * with a project operand and no `-ts` the `.ts` files the project lists, so
 * the working directory is the write; lrelease writes its `-qm` file, else a
 * `.qm` beside each `.ts`; lconvert writes its `-o` file, else its second
 * operand, reading the first.
 */
function lupdateWrites(args: string[]): string[] {
  const scan = locScan(args, {
    ts: 1, locations: 1, "target-language": 1, "source-language": 1, extensions: 1,
    I: 1, "include-path": 1, "no-obsolete": 0, "no-sort": 0, "no-recursive": 0,
    recursive: 0, silent: 0, verbose: 0, "pro-debug": 0, "disable-heuristic": 1,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "ts");
  if (named.length) return locTargets(named);
  return scan.operands.some((operand) => operand.endsWith(".pro")) ? locTargets(["."]) : [];
}
function lreleaseWrites(args: string[]): string[] {
  const scan = locScan(args, {
    qm: 1, compress: 0, nounfinished: 0, removeidentical: 0, silent: 0, idbased: 0, verbose: 0,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "qm");
  if (named.length) return locTargets(named);
  return locTargets(scan.operands.map((operand) => `${locStem(operand)}.qm`));
}
function lconvertWrites(args: string[]): string[] {
  const scan = locScan(args, {
    i: 1, input: 1, o: 1, output: 1, if: 1, of: 1, "target-language": 1,
    "source-language": 1, "no-obsolete": 0, "sort-contexts": 0, "drop-translations": 0,
    locations: 1, "no-sort": 0,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "o", "output");
  if (named.length) return locTargets(named);
  return scan.operands.length >= 2 ? locTargets([scan.operands[1]]) : [];
}

/**
 * genstrings writes `Localizable.strings` in its `-o` directory, the working
 * directory by default; the sources it scans are only read.
 */
function genstringsWrites(args: string[]): string[] {
  const scan = locScan(args, { o: 1, s: 1, a: 0, u: 0, q: 0 });
  if (scan.quiet) return [];
  return locTargets([locPlace(locNamed(scan, "o").at(-1), "Localizable.strings")]);
}

/**
 * ibtool writes the interface its `--write` names and the strings file its
 * `--export-strings-file` (or `--generate-strings-file`) names; an
 * `--import-strings-file` is only read.
 */
const ibtoolWrites = locNamedOut({
  write: 1, "export-strings-file": 1, "generate-strings-file": 1, "import-strings-file": 1,
  "output-format": 1, plugin: 1, "minimum-deployment-target": 1, "target-device": 1,
  flatten: 0, "strip-cocoa-touch": 0,
}, "write", "export-strings-file", "generate-strings-file");

/**
 * plutil converts or edits a property list: `-o` names the file it writes,
 * and without one a `-convert`, `-replace`, `-insert` or `-remove` rewrites
 * its operand in place. `-p` printing and `-lint` checking write nothing.
 */
function plutilWrites(args: string[]): string[] {
  const scan = locScan(args, {
    o: 1, convert: 1, replace: 1, insert: 1, remove: 1, extract: 2, string: 1,
    integer: 1, float: 1, bool: 1, data: 1, date: 1, xml: 1, json: 1, p: 0, lint: 0,
    s: 0, "use-key-names": 0,
  });
  if (scan.quiet) return [];
  const named = locNamed(scan, "o");
  if (named.length) return locTargets(named);
  const editing = ["convert", "replace", "insert", "remove"].some((name) => scan.options.has(name));
  return editing ? locTargets(scan.operands) : [];
}

/**
 * native2ascii writes its second operand, reading the first, and streams with
 * only one; resgen writes its second operand, else a `.resources` file named
 * for its lone operand in the working directory, with `/compile` naming the
 * pair as one comma-joined word.
 */
function native2asciiWrites(args: string[]): string[] {
  const scan = locScan(args, { encoding: 1, reverse: 0 });
  if (scan.quiet) return [];
  return scan.operands.length >= 2 ? locTargets([scan.operands[1]]) : [];
}
function resgenWrites(args: string[]): string[] {
  if (args.some((word) => /^-{1,2}(?:help|version|dry-run)$/.test(word))) return [];
  const operands = args.filter((word) => !word.startsWith("/") && !word.startsWith("-"));
  const compile = args.findIndex((word) => /^\/compile:/i.test(word));
  if (compile !== -1) {
    const pairs = [args[compile]!.slice("/compile:".length), ...args.slice(compile + 1).filter((word) => word.includes(","))];
    return locTargets(pairs.map((pair) => pair.split(",")[1]).filter(Boolean));
  }
  if (operands.length >= 2) return locTargets([operands[1]]);
  const input = operands[0];
  return input === undefined ? [] : locTargets([`${locStem(input.split("/").at(-1)!)}.resources`]);
}

/**
 * The encoding converters: iconv streams unless `-o` names its output (its
 * `-l` only lists encodings); recode rewrites each file operand in place
 * under its charset request, streaming when no file follows; enca rewrites
 * its operands only under `-x`, else it only detects; convmv renames its
 * operands only under `--notest`, else it only reports what it would do.
 */
const iconvWrites = locNamedOut({
  f: 1, "from-code": 1, t: 1, "to-code": 1, o: 1, output: 1, l: 0, list: 0,
  c: 0, s: 0, silent: 0, verbose: 0,
}, "o", "output");
function recodeWrites(args: string[]): string[] {
  const scan = locScan(args, {
    l: 0, list: 0, f: 0, force: 0, v: 0, verbose: 0, q: 0, quiet: 0, p: 0,
    s: 0, silent: 0, t: 0, touch: 0, strict: 0, diacritics: 0, sequence: 0,
  });
  if (scan.quiet) return [];
  return scan.operands.length >= 2 ? locTargets(scan.operands.slice(1)) : [];
}
function encaWrites(args: string[]): string[] {
  const scan = locScan(args, {
    x: 1, L: 1, g: 0, guess: 0, d: 0, details: 0, i: 0, interpret: 0, p: 0,
    r: 0, "human-readable": 0, t: 0, e: 0, c: 0, list: 1, languages: 0, version: 0,
  });
  if (scan.quiet) return [];
  return scan.options.has("x") ? locTargets(scan.operands) : [];
}
function convmvWrites(args: string[]): string[] {
  const scan = locScan(args, {
    f: 1, from: 1, t: 1, to: 1, exec: 1, notest: 0, list: 0, r: 0, recursive: 0,
    i: 0, interactive: 0, lower: 0, upper: 0, replace: 0, "unescape": 0, "nosmart": 0,
  });
  if (scan.quiet) return [];
  return scan.flags.has("notest") ? locTargets(scan.operands) : [];
}

/**
 * ICU's data compilers: genrb writes a `.res` (a `.java` under `--write-java`)
 * for each source in its `-d` destination or beside it, makeconv a `.cnv`
 * likewise, derb writes a `.txt` per bundle only into a named `-d` (else it
 * streams), genbrk writes its `-o` break-rules file, and pkgdata writes its
 * package into its `-d` destination, the working directory by default.
 */
const icuDerived = (ext: string, javaExt?: string) => (args: string[]) => {
  const scan = locScan(args, {
    d: 1, destdir: 1, s: 1, sourcedir: 1, e: 1, encoding: 1, i: 1, icudatadir: 1,
    c: 1, copyright: 1, "java-package": 1, "bundle-name": 1, k: 0, strict: 0,
    "write-java": 0, j: 0, v: 0, verbose: 0, q: 0, quiet: 0,
  });
  if (scan.quiet) return [];
  const dir = locNamed(scan, "d", "destdir").at(-1);
  const suffix = javaExt !== undefined && (scan.flags.has("write-java") || scan.flags.has("j")) ? javaExt : ext;
  return locTargets(scan.operands.map((operand) =>
    dir === undefined ? `${locStem(operand)}${suffix}` : locPlace(dir, `${locStem(operand.split("/").at(-1)!)}${suffix}`)));
};
function derbWrites(args: string[]): string[] {
  const scan = locScan(args, {
    d: 1, destdir: 1, s: 1, sourcedir: 1, e: 1, encoding: 1, k: 0, "to-stdout": 0,
  });
  if (scan.quiet) return [];
  const dir = locNamed(scan, "d", "destdir").at(-1);
  if (dir === undefined || scan.flags.has("to-stdout")) return [];
  return locTargets(scan.operands.map((operand) => locPlace(dir, `${locStem(operand.split("/").at(-1)!)}.txt`)));
}
const genbrkWrites = locNamedOut({
  r: 1, o: 1, c: 1, copyright: 1, i: 1, icudatadir: 1, v: 0, verbose: 0, q: 0, quiet: 0,
}, "o");
function pkgdataWrites(args: string[]): string[] {
  const scan = locScan(args, {
    d: 1, destdir: 1, p: 1, name: 1, O: 1, options: 1, m: 1, mode: 1, e: 1,
    entrypoint: 1, r: 1, version: 1, T: 1, tempdir: 1, c: 1, copyright: 1,
    L: 1, library: 1, s: 1, sourcedir: 1, I: 1, install: 1, f: 0, force: 0,
    v: 0, verbose: 0, q: 0, quiet: 0,
  });
  if (scan.quiet) return [];
  return locTargets([locNamed(scan, "d", "destdir").at(-1) ?? "."]);
}

const LOC_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // GNU gettext: extraction, creation and compilation write a catalog even unnamed
  xgettext: xgettextWrites, msginit: msginitWrites, msgmerge: msgmergeWrites, msgfmt: msgfmtWrites,
  // GNU gettext filters: stdout by default, a file only where -o names it
  msgunfmt: gettextFilter({ strict: 0, properties: 0, stringtable: 0, "for-msgfmt": 0 }),
  msgcat: gettextFilter({ t: 1, "to-code": 1, "use-first": 0, "less-than": 1, "more-than": 1, u: 0, unique: 0, properties: 0, "properties-input": 0, "stringtable-input": 0 }),
  msgattrib: gettextFilter({ "only-file": 1, "set-fuzzy": 0, "clear-fuzzy": 0, "set-obsolete": 0, "clear-obsolete": 0, "only-fuzzy": 0, "no-fuzzy": 0, "only-obsolete": 0, "no-obsolete": 0, "only-untranslated": 0, untranslated: 0, "only-translated": 0, translated: 0, fuzzy: 0, obsolete: 0, empty: 0, "no-empty": 0, "remove-header-field": 1, location: 0, "no-location": 0 }),
  msgcomm: gettextFilter({ "more-than": 1, "less-than": 1, u: 0, unique: 0 }),
  msgconv: gettextFilter({ t: 1, "to-code": 1 }),
  msgfilter: msgfilterWrites,
  msgen: gettextFilter(),
  msggrep: gettextFilter({ e: 1, E: 0, F: 0, i: 0, "ignore-case": 0, K: 0, msgid: 0, T: 0, msgstr: 0, C: 0, comment: 0, msgctxt: 0, "msgid-plural": 0, "extracted-comment": 0, location: 0, header: 0 }),
  msguniq: gettextFilter({ t: 1, "to-code": 1, repeated: 0, u: 0, unique: 0 }),
  // Print-only: a check, a message printer, a per-message command runner
  msgcmp: LOC_SILENT, gettext: LOC_SILENT, ngettext: LOC_SILENT, envsubst: LOC_SILENT, msgexec: LOC_SILENT,
  gettextize: gettextizeWrites,
  // Translate Toolkit converters: the second operand, or -o, is the file written
  csv2po: translatePairWrites, po2csv: translatePairWrites,
  xliff2po: translatePairWrites, po2xliff: translatePairWrites,
  oo2po: translatePairWrites, po2oo: translatePairWrites,
  oo2xliff: translatePairWrites, xliff2oo: translatePairWrites,
  moz2po: translatePairWrites, po2moz: translatePairWrites,
  prop2po: translatePairWrites, po2prop: translatePairWrites,
  dtd2po: translatePairWrites, po2dtd: translatePairWrites,
  ini2po: translatePairWrites, po2ini: translatePairWrites,
  php2po: translatePairWrites, po2php: translatePairWrites,
  rc2po: translatePairWrites, po2rc: translatePairWrites,
  ts2po: translatePairWrites, po2ts: translatePairWrites,
  tmx2po: translatePairWrites, po2tmx: translatePairWrites,
  txt2po: translatePairWrites, po2txt: translatePairWrites,
  html2po: translatePairWrites, po2html: translatePairWrites,
  json2po: translatePairWrites, po2json: translatePairWrites,
  ical2po: translatePairWrites, po2ical: translatePairWrites,
  sub2po: translatePairWrites, po2sub: translatePairWrites,
  strings2po: translatePairWrites, po2strings: translatePairWrites,
  pot2po: translatePairWrites, pocompile: translatePairWrites,
  podebug: translatePairWrites, pofilter: translatePairWrites,
  pogrep: translatePairWrites, pomerge: translatePairWrites,
  csv2tbx: translatePairWrites, pocount: LOC_SILENT,
  // Framework catalog commands: a conventional locale tree
  pybabel: pybabelWrites, "django-admin": djangoWrites, manage: djangoWrites,
  formatjs: formatjsWrites, i18next: i18nextParserWrites, "i18next-parser": i18nextParserWrites,
  "vue-i18n-extract": vueI18nExtractWrites, "i18n-tasks": i18nTasksWrites,
  "paraglide-js": paraglideWrites,
  // Documentation translation: intltool and po4a
  "intltool-merge": intltoolMergeWrites, "intltool-extract": intltoolExtractWrites,
  "intltool-update": intltoolUpdateWrites,
  po4a: po4aWrites, "po4a-gettextize": po4aNamed("p", "po"),
  "po4a-translate": po4aNamed("l", "localized"), "po4a-updatepo": po4aNamed("p", "po"),
  "po4a-normalize": po4aNamed("p", "po", "l", "localized"),
  // Qt catalogs
  lupdate: lupdateWrites, lrelease: lreleaseWrites, lconvert: lconvertWrites,
  // Platform catalogs and resource compilers
  genstrings: genstringsWrites, ibtool: ibtoolWrites, plutil: plutilWrites,
  native2ascii: native2asciiWrites, resgen: resgenWrites,
  // Encoding conversion: named, in place, or only under an explicit switch
  iconv: iconvWrites, recode: recodeWrites, enca: encaWrites, convmv: convmvWrites,
  // ICU data compilers
  genrb: icuDerived(".res", ".java"), makeconv: icuDerived(".cnv"),
  derb: derbWrites, genbrk: genbrkWrites, pkgdata: pkgdataWrites,
});

/**
 * The file a localization or translation tool writes in one segment, if it is one: a dry run, help
 * and version write nothing, a delegating runner's own log or error file counts, and a build or
 * version suffix (`msgfmt.exe`, `manage.py`, `pybabel3`) is the tool itself.
 */
function locWrites(words: string[]): string[] {
  const { words: command, extra } = locCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return locTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|pl|sh|bat|cmd|jar|cli|x)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  const versioned = /^(msgfmt|xgettext|msgmerge|pybabel|formatjs|lupdate|lrelease)\d[\d._-]*$/.exec(verb);
  if (versioned) verb = versioned[1]!;
  if (locAsking(args)) return locTargets(extra);
  const tool = Object.hasOwn(LOC_TOOLS, verb) ? LOC_TOOLS[verb] : undefined;
  return locTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a localization or translation tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...locWrites(words)]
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
