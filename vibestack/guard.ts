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

/** One astronomy tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface AstroScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan an astronomy tool's arguments past its settings' values, so `sex -CATALOG_NAME gen/cat.cat gen/in.fits`,
 * `solve-field --new-fits gen/solved.fits gen/in.fits` and `wsclean -name gen/img gen/in.ms` write only what they
 * name: `--output=gen/x`, `--output gen/x`, `-ogen/x` and a single-dash long option (`sex -CATALOG_NAME gen/cat.cat`,
 * `wsclean -name gen/img`) all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next option), an option whose value is optional records
 * an empty value when none follows, and `--` ends the options. A letter's meaning is the tool's: OpenSASTRO's `-O` passes an export setting where its `-o` names the file, Blender's `-F` names a format
 * where its `-f` names a format, and SExtractor's `-PARAMETERS_NAME` file is what it reads, never the catalog it writes. Option tables are
 * read with `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting.
 */
function astroScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): AstroScan {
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
      || (/^-\d/.test(word) && countOf(word[1]!) === undefined)) { operands.push(word); continue; }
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
 * the tool itself: `conda run -n astro sex …`, `uvx --from astromatic sex …`, `python3 solve-field.py …`,
 * `xvfb-run -a ds9 …` (whose own `-e` error file is a write too) and `timeout 600 wsclean …`. A package
 * script (`pnpm run astro`) is not an astronomy tool.
 */
function astroCommand(words: string[]): { words: string[]; extra: string[] } {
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
const astroNamed = ({ options }: AstroScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file an astronomy tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function astroLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const astroTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(astroLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `stilts tcopy …` runs. */
function astroSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const astroAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const astroDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/in.fits` is `gen/in`, and a name with no extension is itself. */
const astroStem = (file: string) => file.replace(/\[[^\]]*\]$/, "").replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `image2xy -o gen/stars.axy gen/in.fits`. */
const astroNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => astroTargets(astroNamed(astroScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `fcopy gen/in.fits gen/out.fits`. */
const astroLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = astroScan(args, takes);
    return operands.length >= 2 ? astroTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `fpack gen/in.fits` writes `gen/in.fits.fz`. */
const astroBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = astroScan(args).operands[0];
    return input === undefined ? [] : astroTargets(extensions.map((ext) => astroStem(input) + ext));
  };


/** Every value an option was given, whatever case its name was spelled in: AstrOmatic parameters are case-insensitive. */
const astroNamedCI = ({ options }: AstroScan, ...names: string[]) => {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return [...options].filter(([name]) => wanted.has(name.toLowerCase())).flatMap(([, values]) => values);
};

/** The values of `key=value` operands under any of these keys: `stilts tcopy in=gen/in.fits out=gen/out.csv`. */
const astroKeyword = (operands: string[], ...keys: string[]) => {
  const wanted = new Set(keys.map((key) => key.toLowerCase()));
  return operands.flatMap((word) => {
    const eq = word.indexOf("=");
    return eq > 0 && wanted.has(word.slice(0, eq).toLowerCase()) ? [word.slice(eq + 1)] : [];
  });
};

/** A comma-separated list of files as one value names them: SExtractor's check images. */
const astroComma = (values: string[]) => values.flatMap((value) => value.split(",").map((part) => part.trim()).filter(Boolean));

/** A file inside a named directory, or the file itself when no directory is named. */
const astroJoin = (dir: string | undefined, file: string) =>
  dir === undefined || dir === "" || file.startsWith("/") ? file : `${dir.replace(/\/+$/, "")}/${file}`;

/**
 * An AstrOmatic tool's arguments: every `-PARAMETER value` is a setting, so a parameter the guard does not name
 * still takes its value with it and the image operand is the image. `-c` names the configuration file it reads.
 */
function astromaticScan(args: string[]): AstroScan {
  const takes: Record<string, number> = { c: 1, d: 0, dd: 0 };
  for (const word of args) {
    const match = /^-([A-Za-z][A-Za-z0-9_]*)(?:=|$)/.exec(word);
    if (match && match[1] !== "d" && match[1] !== "dd") takes[match[1]!] = 1;
  }
  return astroScan(args, takes);
}

/** Whether an AstrOmatic yes/no parameter is set to no, or a type parameter to NONE. */
const astromaticOff = (scan: AstroScan, name: string) =>
  astroNamedCI(scan, name).some((value) => /^(?:n|no|none|false|0)$/i.test(value));

/** SExtractor: the catalog it names (or `test.cat`), its check images and its XML report; `-d` dumps a config to stdout. */
function sextractorWrites(args: string[]): string[] {
  const scan = astromaticScan(args);
  if (scan.flags.has("d") || scan.flags.has("dd") || scan.operands.length === 0) return [];
  const catalog = astromaticOff(scan, "CATALOG_TYPE") ? []
    : astroNamedCI(scan, "CATALOG_NAME").length ? astroNamedCI(scan, "CATALOG_NAME")
    : astroNamedCI(scan, "c").length ? [] : ["test.cat"];
  const check = astromaticOff(scan, "CHECKIMAGE_TYPE") ? [] : astroComma(astroNamedCI(scan, "CHECKIMAGE_NAME"));
  const xml = astromaticOff(scan, "WRITE_XML") ? [] : astroNamedCI(scan, "XML_NAME");
  return astroTargets([...catalog, ...check, ...xml]);
}

/** SWarp: the coadd it names (or `coadd.fits`), its weight map and its XML report. */
function swarpWrites(args: string[]): string[] {
  const scan = astromaticScan(args);
  if (scan.flags.has("d") || scan.flags.has("dd") || scan.operands.length === 0) return [];
  const image = astroNamedCI(scan, "IMAGEOUT_NAME").length ? astroNamedCI(scan, "IMAGEOUT_NAME")
    : astroNamedCI(scan, "c").length ? [] : ["coadd.fits"];
  const weight = astromaticOff(scan, "WEIGHT_TYPE") ? [] : astroNamedCI(scan, "WEIGHTOUT_NAME");
  return astroTargets([...image, ...weight, ...astroNamedCI(scan, "XML_NAME")]);
}

/** SCAMP: a `.head` beside each catalog it calibrates, its merged and full catalogs, check plots and XML report. */
function scampWrites(args: string[]): string[] {
  const scan = astromaticScan(args);
  if (scan.flags.has("d") || scan.flags.has("dd")) return [];
  const suffix = astroNamedCI(scan, "HEADER_SUFFIX").at(-1) ?? ".head";
  const heads = scan.operands.map((catalog) => astroStem(catalog) + suffix);
  const merged = astromaticOff(scan, "MERGEDOUTCAT_TYPE") ? [] : astroNamedCI(scan, "MERGEDOUTCAT_NAME");
  const full = astromaticOff(scan, "FULLOUTCAT_TYPE") ? [] : astroNamedCI(scan, "FULLOUTCAT_NAME");
  const device = (astroNamedCI(scan, "CHECKPLOT_DEV").at(-1) ?? "PNG").toLowerCase();
  const plots = astroComma(astroNamedCI(scan, "CHECKPLOT_NAME"))
    .map((name) => (/\.[^/.]+$/.test(name) ? name : `${name}.${device}`));
  return astroTargets([...heads, ...merged, ...full, ...plots, ...astroNamedCI(scan, "XML_NAME")]);
}

/** PSFEx: a `.psf` beside each catalog (or in `PSF_DIR`), its check images and, by default, `psfex.xml`. */
function psfexWrites(args: string[]): string[] {
  const scan = astromaticScan(args);
  if (scan.flags.has("d") || scan.flags.has("dd")) return [];
  const suffix = astroNamedCI(scan, "PSF_SUFFIX").at(-1) ?? ".psf";
  const dir = astroNamedCI(scan, "PSF_DIR").at(-1);
  const models = scan.operands.map((catalog) => {
    const stem = astroStem(catalog);
    return dir === undefined ? stem + suffix : astroJoin(dir, `${stem.split("/").at(-1)}${suffix}`);
  });
  const check = astromaticOff(scan, "CHECKIMAGE_TYPE") ? [] : astroComma(astroNamedCI(scan, "CHECKIMAGE_NAME"));
  const xml = astromaticOff(scan, "WRITE_XML") ? []
    : astroNamedCI(scan, "XML_NAME").length ? astroNamedCI(scan, "XML_NAME")
    : astroNamedCI(scan, "c").length || scan.operands.length === 0 ? [] : ["psfex.xml"];
  return astroTargets([...models, ...check, ...xml]);
}

/** WeightWatcher: the weight map it names, or the `.weight.fits` beside each image. */
function weightwatcherWrites(args: string[]): string[] {
  const scan = astromaticScan(args);
  if (scan.flags.has("d") || scan.flags.has("dd")) return [];
  const named = astroNamedCI(scan, "OUTWEIGHT_NAME");
  if (named.length) return astroTargets(named);
  const suffix = astroNamedCI(scan, "OUTWEIGHT_SUFFIX").at(-1) ?? ".weight.fits";
  return astroTargets(scan.operands.map((image) => astroStem(image) + suffix));
}

/** STIFF: the TIFF it names, or `stiff.tif`. SkyMaker: the image it names, or `image.fits`. */
const astromaticDefault = (parameter: string, fallback: string) => (args: string[]) => {
  const scan = astromaticScan(args);
  if (scan.flags.has("d") || scan.flags.has("dd") || scan.operands.length === 0) return [];
  const named = astroNamedCI(scan, parameter);
  return astroTargets(named.length ? named : astroNamedCI(scan, "c").length ? [] : [fallback]);
};

/** Stuff: the catalog it names, or `stuff.cat`; it needs no input operand. */
function stuffWrites(args: string[]): string[] {
  const scan = astromaticScan(args);
  if (scan.flags.has("d") || scan.flags.has("dd")) return [];
  const named = astroNamedCI(scan, "CATALOG_NAME");
  return astroTargets(named.length ? named : astroNamedCI(scan, "c").length ? [] : ["stuff.cat"]);
}

/**
 * Astrometry.net's solve-field: the `.axy`, `.wcs`, `.new`, `.solved`, `.match`, `.corr` and `.rdls` beside each
 * image (or under `-o`'s base name in `-D`'s directory) and its three plots, each replaceable by name and
 * suppressible with `none`; `--just-augment` writes only the `.axy`, `--temp-axy` and `--no-plots` drop theirs.
 * The solved file it reads back (`--solved-in`), its config and its index directory are inputs.
 */
function solveFieldWrites(args: string[]): string[] {
  const takes = {
    o: 1, out: 1, D: 1, dir: 1, N: 1, "new-fits": 1, W: 1, wcs: 1, S: 1, solved: 1, M: 1, match: 1,
    B: 1, corr: 1, R: 1, rdls: 1, U: 1, "index-xyls": 1, axy: 1, i: 1, scamp: 1, n: 1, "scamp-config": 1,
    Z: 1, kmz: 1, j: 1, "scamp-ref": 1, I: 1, "solved-in": 1, config: 1, "backend-config": 1, "index-dir": 1,
    L: 1, "scale-low": 1, H: 1, "scale-high": 1, u: 1, "scale-units": 1, "3": 1, ra: 1, "4": 1, dec: 1,
    "5": 1, radius: 1, depth: 1, objs: 1, "sort-column": 1, "x-column": 1, "y-column": 1, extension: 1,
    "image-ext": 1, l: 1, cpulimit: 1, "odds-to-solve": 1, "odds-to-tune-up": 1, "tune-up-order": 1,
    "pixel-error": 1, "quad-size-min": 1, "quad-size-max": 1, parity: 1, "source-extractor-config": 1,
    "source-extractor-path": 1, "plot-scale": 1, "plot-bg": 1, threads: 1, verbose: 0, quiet: 0,
    overwrite: 0, O: 0, "skip-solved": 0, J: 0, continue: 0, cancel: 0, "just-augment": 0, "temp-axy": 0,
    "no-plots": 0, "fits-image": 0, "use-source-extractor": 0, inparallel: 0, "sort-ascending": 0,
  };
  const scan = astroScan(args, takes);
  const named: [string, string[]][] = [
    [".axy", astroNamed(scan, "axy")], [".wcs", astroNamed(scan, "W", "wcs")],
    [".new", astroNamed(scan, "N", "new-fits")], [".solved", astroNamed(scan, "S", "solved")],
    [".match", astroNamed(scan, "M", "match")], [".corr", astroNamed(scan, "B", "corr")],
    [".rdls", astroNamed(scan, "R", "rdls")],
  ];
  const extra = [...astroNamed(scan, "U", "index-xyls"), ...astroNamed(scan, "i", "scamp"),
    ...astroNamed(scan, "n", "scamp-config"), ...astroNamed(scan, "Z", "kmz")]
    .filter((target) => target !== "none");
  const outBase = astroNamed(scan, "o", "out").at(-1);
  const dir = astroNamed(scan, "D", "dir").at(-1);
  const writes: (string | undefined)[] = [];
  for (const input of scan.operands) {
    const stem = astroStem(input);
    const base = outBase === undefined ? stem
      : outBase.includes("%s") ? outBase.replace("%s", stem.split("/").at(-1)!)
      : scan.operands.length === 1 ? outBase : astroJoin(outBase, stem.split("/").at(-1)!);
    const placed = dir === undefined ? base : astroJoin(dir, base.split("/").at(-1)!);
    for (const [suffix, values] of named) {
      if (scan.flags.has("just-augment") && suffix !== ".axy") continue;
      if (scan.flags.has("temp-axy") && suffix === ".axy" && values.length === 0) continue;
      const value = values.at(-1);
      if (value === "none") continue;
      writes.push(value === undefined ? placed + suffix
        : value.includes("%s") ? value.replace("%s", stem.split("/").at(-1)!) : value);
    }
    if (!scan.flags.has("just-augment") && !scan.flags.has("no-plots")) {
      writes.push(`${placed}-objs.png`, `${placed}-indx.png`, `${placed}-ngc.png`);
    }
  }
  return astroTargets([...writes, ...extra]);
}

/** image2xy: the source list it names, or the `.axy` beside its image. */
function image2xyWrites(args: string[]): string[] {
  const scan = astroScan(args, { o: 1, output: 1, e: 1, extension: 1, O: 1, objs: 1, D: 1, dir: 1, i: 1, invert: 0, u: 1, units: 1 });
  const named = astroNamed(scan, "o", "output");
  if (named.length) return astroTargets(named);
  const input = scan.operands[0];
  return input === undefined ? [] : astroTargets([`${astroStem(input)}.axy`]);
}

/** fpack and funpack: the `.fz` beside each file (or the name `-O` gives, or the file itself under `-F`); `-S` is stdout and `-L` only lists. */
const fpackWrites = (unpack: boolean) => (args: string[]) => {
  const scan = astroScan(args, { O: 1, P: 1, E: 1, q: 1, t: 1, s: 1, F: 0, D: 0, S: 0, L: 0, Y: 0, Z: 0, r: 0, h: 0, g: 0, d: 0, v: 0 });
  if (scan.flags.has("S") || scan.flags.has("L")) return [];
  const named = astroNamed(scan, "O");
  if (named.length) return astroTargets(named);
  const prefix = astroNamed(scan, "P").at(-1);
  return astroTargets(scan.operands.map((file) => {
    if (scan.flags.has("F")) return file;
    const derived = unpack ? file.replace(/\.fz$/i, "") : `${file}.fz`;
    if (prefix === undefined) return derived;
    const at = derived.lastIndexOf("/");
    return at === -1 ? prefix + derived : `${derived.slice(0, at + 1)}${prefix}${derived.slice(at + 1)}`;
  }));
};

/** A tool that rewrites its first operand in place: a header editor, a flagger. */
const astroInPlace = (takes: Record<string, number> = {}) => (args: string[]) => {
  const { operands } = astroScan(args, takes);
  return astroTargets([operands[0]]);
};

/** fchecksum: it only verifies, unless `-u` updates the checksum keywords in place. */
function fchecksumWrites(args: string[]): string[] {
  const scan = astroScan(args, { u: 0, update: 0, v: 0, verbose: 0 });
  return scan.flags.has("u") || scan.flags.has("update") ? astroTargets([scan.operands[0]]) : [];
}

/** fitscheck: it only checks, unless `--fix` rewrites the file in place. */
function fitscheckWrites(args: string[]): string[] {
  const scan = astroScan(args, { fix: 0, "check-sums": 0, verbose: 0 });
  return scan.flags.has("fix") ? astroTargets([scan.operands[0]]) : [];
}

/** astfits: reading a keyword prints; `--update` rewrites the file in place. */
function astfitsWrites(args: string[]): string[] {
  const scan = astroScan(args, { update: 1, keyword: 1, hdu: 1, quiet: 0 });
  return astroNamed(scan, "update").length ? astroTargets([scan.operands[0]]) : [];
}

/** A HEASoft or HEALPix task whose `outfile=` names the file it writes. */
const astroOutfileKeyword = (args: string[]) =>
  astroTargets(astroKeyword(astroScan(args).operands, "outfile", "outfilename"));

/** STILTS: any task's `out=` table or plot, or a copy task's second operand; `out=-` is stdout. */
function stiltsWrites(args: string[]): string[] {
  const { operands } = astroScan(args, { prompt: 0, batch: 0, verbose: 0, debug: 0, allowunused: 0 });
  const named = astroKeyword(operands, "out");
  if (named.length) return astroTargets(named);
  const [task, ...rest] = operands.filter((word) => !word.includes("="));
  return /^(?:tcopy|votcopy)$/.test(task ?? "") && rest.length >= 2 ? astroTargets([rest[1]]) : [];
}

/** A Starlink KAPPA-style task: its `out=` dataset; `in=` is what it reads. */
const kappaWrites = (args: string[]) => astroTargets(astroKeyword(astroScan(args).operands, "out"));

/** A MIRIAD task: the datasets its output keywords name, or the visibility dataset a calibration task rewrites. */
const miriadWrites = (keys: string[]) => (args: string[]) =>
  astroTargets(astroKeyword(astroScan(args).operands, ...keys));

/** Montage: a status file under `-s`, and the operand its shape names as the output. */
const montageWrites = (shape: "second" | "last" | "viewer") => (args: string[]) => {
  const scan = astroScan(args, {
    s: 1, d: 1, z: 1, h: 1, x: 1, y: 1, w: 1, W: 1, t: 1, b: 1, p: 1, n: 1, out: 1, gray: 1, red: 1,
    green: 1, blue: 1, ct: 1, "1s": 2, "2s": 2, "3s": 2, png: 0, jpeg: 0, c: 0, e: 0, f: 0, X: 0,
  });
  const status = astroNamed(scan, "s");
  if (shape === "viewer") return astroTargets([...astroNamed(scan, "out"), ...status]);
  const operand = shape === "second" ? scan.operands[1] : scan.operands.length >= 2 ? scan.operands.at(-1) : undefined;
  return astroTargets([operand, ...status]);
};

/**
 * SAOImage DS9: what its save, export and backup options name, in the scripted form
 * `ds9 gen/in.fits -saveimage png gen/out.png -exit`; a bare open, a zoom or a region it loads writes nothing.
 */
function ds9Writes(args: string[]): string[] {
  const formats = new Set(["fits", "rgbimage", "rgbcube", "mecube", "mosaic", "mosaicimage", "eps", "gif",
    "tiff", "jpeg", "png", "array", "nrrd", "envi", "mpeg", "sb", "tsv", "csv", "rdb", "image", "table", "slice"]);
  const writes: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!.toLowerCase();
    if (/^-(?:save|saveimage|export|savempeg)$/.test(word)) {
      let next = at + 1;
      if (formats.has((args[next] ?? "").toLowerCase())) next++;
      if (args[next] !== undefined) writes.push(args[next]!);
      at = next;
    } else if (word === "-backup") {
      if (args[at + 1] !== undefined) writes.push(args[++at]!);
    } else if (/^-(?:region|catalog|header|wcs|colorbar|grid)$/.test(word)) {
      let next = at + 1;
      if (/^(?:save|export)$/.test((args[next] ?? "").toLowerCase())) {
        next++;
        if (formats.has((args[next] ?? "").toLowerCase())) next++;
        if (args[next] !== undefined) writes.push(args[next]!);
        at = next;
      }
    } else if (word === "-print") {
      if ((args[at + 1] ?? "").toLowerCase() === "filename" && args[at + 2] !== undefined) writes.push(args[at + 2]!);
    }
  }
  return astroTargets(writes);
}

/**
 * WSClean: the images under its `-name` prefix (`wsclean` by default) — dirty and restored, plus the PSF,
 * residual and model a clean writes, and the weights, uv planes and source list it is asked to save.
 * `-fits-mask` and the measurement set are inputs.
 */
function wscleanWrites(args: string[]): string[] {
  const takes = {
    name: 1, size: 2, scale: 1, niter: 1, mgain: 1, threshold: 1, "auto-threshold": 1, "auto-mask": 1,
    weight: 1, "weighting-rank-filter-size": 1, "fits-mask": 1, fitsmask: 1, mask: 1, "multiscale-scale-bias": 1,
    "channels-out": 1, "deconvolution-channels": 1, "join-channels": 0, "fit-spectral-pol": 1, pol: 1,
    "data-column": 1, "model-column": 1, interval: 2, "mem": 1, j: 1, "parallel-gridding": 1,
    "taper-gaussian": 1, "taper-inner-tukey": 1, "taper-edge": 1, "minuv-l": 1, "maxuv-l": 1, "no-dirty": 0,
    saveweights: 0, "save-weights": 0, saveuv: 0, "save-uv": 0, "save-source-list": 0, "save-model-required": 0,
    multiscale: 0, "apply-primary-beam": 0, "no-update-model-required": 0, "update-model-required": 0,
    "beam-size": 1, "circular-beam": 0, "elliptical-beam": 0, "squared-channel-joining": 0, "gridder": 1,
    "wgridder-accuracy": 1, "idg-mode": 1, "temp-dir": 1, "local-rms": 0, "local-rms-window": 1,
  };
  const scan = astroScan(args, takes);
  if (!scan.operands.some((word) => /\.ms$/i.test(word))) return [];
  const prefix = astroNamed(scan, "name").at(-1) ?? "wsclean";
  const cleaning = Number(astroNamed(scan, "niter").at(-1) ?? "0") > 0;
  const writes = [
    ...(scan.flags.has("no-dirty") ? [] : [`${prefix}-dirty.fits`]),
    ...(cleaning ? [`${prefix}-psf.fits`, `${prefix}-residual.fits`, `${prefix}-model.fits`] : []),
    `${prefix}-image.fits`,
    ...(scan.flags.has("saveweights") || scan.flags.has("save-weights") ? [`${prefix}-weights.fits`] : []),
    ...(scan.flags.has("saveuv") || scan.flags.has("save-uv")
      ? [`${prefix}-uv-real.fits`, `${prefix}-uv-imag.fits`] : []),
    ...(scan.flags.has("save-source-list") ? [`${prefix}-sources.txt`] : []),
  ];
  return astroTargets(writes);
}

/** DP3: the measurement set `msout=` names, or the input set itself when `msout=` is left empty to update it. */
function dp3Writes(args: string[]): string[] {
  const { operands } = astroScan(args);
  const out = astroKeyword(operands, "msout");
  if (out.some(Boolean)) return astroTargets(out);
  return out.length ? astroTargets(astroKeyword(operands, "msin")) : [];
}

/** Imfit: its best-fit parameters (`bestfit_parameters_imfit.dat` by default) and the model and residual it saves. */
function imfitWrites(args: string[]): string[] {
  const takes = {
    c: 1, config: 1, psf: 1, mask: 1, sigma: 1, sky: 1, gain: 1, "read-noise": 1, ftol: 1,
    "save-params": 1, "save-model": 1, "save-residual": 1, "save-bootstrap": 1, bootstrap: 1,
    solver: 1, "max-iterations": 1, "no-normalize": 0, quiet: 0,
  };
  const scan = astroScan(args, takes);
  if (scan.operands.length === 0) return [];
  const params = astroNamed(scan, "save-params");
  return astroTargets([...(params.length ? params : ["bestfit_parameters_imfit.dat"]),
    ...astroNamed(scan, "save-model", "save-residual", "save-bootstrap")]);
}

/** makeimage: the model image it names with `-o`, or `model.fits`; `--nosave` and `--print-fluxes` write none. */
function makeimageWrites(args: string[]): string[] {
  const takes = {
    o: 1, output: 1, refimage: 1, psf: 1, ncols: 1, nrows: 1, "save-fluxes": 1, nosave: 0,
    "print-fluxes": 0, "output-functions": 0, "no-normalize": 0,
  };
  const scan = astroScan(args, takes);
  const fluxes = astroNamed(scan, "save-fluxes");
  if (scan.flags.has("nosave") || scan.flags.has("print-fluxes")) return astroTargets(fluxes);
  const named = astroNamed(scan, "o", "output");
  return astroTargets([...(named.length ? named : scan.operands.length ? ["model.fits"] : []), ...fluxes]);
}

/** Cloudy: the output file under its `-r` run prefix. ESO Reflex and a bare Cloudy read their input instead. */
const cloudyWrites = (args: string[]) =>
  astroTargets(astroNamed(astroScan(args, { r: 1, p: 1 }), "r").map((prefix) => `${prefix}.out`));

/** esorex: the directory its recipe's products go to, and its log file. */
function esorexWrites(args: string[]): string[] {
  const scan = astroScan(args, {
    "output-dir": 1, "log-file": 1, "log-dir": 1, "recipe-config": 1, "suppress-prefix": 0, "no-checksum": 0,
  });
  return astroTargets([...astroNamed(scan, "output-dir", "log-file")]);
}

const ASTRO_LAST = astroLastOperand();
/** A tool whose second operand is the file it writes, with a setting after it: `fcalc gen/in.fits gen/out.fits expr`. */
const ASTRO_SECOND = (args: string[]) => {
  const { operands } = astroScan(args);
  return operands.length >= 2 ? astroTargets([operands[1]]) : [];
};
const ASTRO_NAMED_O = astroNamedOutput(
  { o: 1, output: 1, i: 1, input: 1, c: 1, config: 1, w: 1, e: 1, extension: 1, v: 0, verbose: 0, q: 0, quiet: 0 },
  ["o", "output"]);
const ASTRO_SILENT = () => [] as string[];

/**
 * The astronomy tools, by the file each writes: AstrOmatic extraction, astrometry and coaddition, Astrometry.net,
 * Montage mosaicking, STILTS tables, CFITSIO and HEASoft FITS utilities, CIAO, MIRIAD, Starlink, DS9, radio
 * interferometry imagers and flaggers, and the viewers and script shells that write nothing the guard can name.
 * The table is null-prototype and read with `Object.hasOwn`, so `constructor` and `toString` are no tool.
 */
const ASTRO_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // AstrOmatic: extraction, astrometry, coaddition and simulation
  sex: sextractorWrites,
  sextractor: sextractorWrites,
  "source-extractor": sextractorWrites,
  swarp: swarpWrites,
  scamp: scampWrites,
  psfex: psfexWrites,
  weightwatcher: weightwatcherWrites,
  stiff: astromaticDefault("OUTFILE_NAME", "stiff.tif"),
  skymaker: astromaticDefault("IMAGE_NAME", "image.fits"),
  stuff: stuffWrites,
  // Astrometry.net
  "solve-field": solveFieldWrites,
  image2xy: image2xyWrites,
  "build-astrometry-index": ASTRO_NAMED_O,
  "fit-wcs": ASTRO_NAMED_O,
  "new-wcs": ASTRO_NAMED_O,
  "wcs-xy2rd": ASTRO_NAMED_O,
  "wcs-rd2xy": ASTRO_NAMED_O,
  "wcs-pv2sip": ASTRO_NAMED_O,
  "plot-constellations": ASTRO_NAMED_O,
  wcsinfo: ASTRO_SILENT,
  tablist: ASTRO_SILENT,
  // Montage mosaicking
  mproject: montageWrites("second"),
  mprojectpp: montageWrites("second"),
  mprojectql: montageWrites("second"),
  mprojectcube: montageWrites("second"),
  mbackground: montageWrites("second"),
  mshrink: montageWrites("second"),
  msubimage: montageWrites("second"),
  mrotate: montageWrites("second"),
  madd: montageWrites("last"),
  mimgtbl: montageWrites("last"),
  mhdrtbl: montageWrites("last"),
  mmakehdr: montageWrites("last"),
  moverlaps: montageWrites("last"),
  mdiff: montageWrites("last"),
  mfitplane: montageWrites("last"),
  mconcatfit: montageWrites("last"),
  mbgmodel: montageWrites("last"),
  mgethdr: montageWrites("last"),
  mputhdr: montageWrites("last"),
  mtanhdr: montageWrites("last"),
  mcoveragecheck: montageWrites("last"),
  mhistogram: montageWrites("last"),
  mmakeimg: montageWrites("last"),
  mviewer: montageWrites("viewer"),
  mjpeg: montageWrites("last"),
  mcoord: ASTRO_SILENT,
  mpix2coord: ASTRO_SILENT,
  mcoord2pix: ASTRO_SILENT,
  // STILTS tables and the TOPCAT viewer
  stilts: stiltsWrites,
  topcat: ASTRO_SILENT,
  // CFITSIO and HEASoft FITS utilities
  fpack: fpackWrites(false),
  funpack: fpackWrites(true),
  fcopy: ASTRO_LAST,
  fitscopy: ASTRO_LAST,
  fextract: ASTRO_LAST,
  fmerge: ASTRO_LAST,
  fimgbin: ASTRO_LAST,
  fimgmerge: ASTRO_LAST,
  fcalc: ASTRO_SECOND,
  fselect: ASTRO_LAST,
  fsort: ASTRO_LAST,
  fsumrows: ASTRO_LAST,
  ftcopy: ASTRO_LAST,
  ftcalc: ASTRO_SECOND,
  ftselect: ASTRO_LAST,
  ftmerge: ASTRO_LAST,
  grppha: ASTRO_LAST,
  addarf: ASTRO_LAST,
  addrmf: ASTRO_LAST,
  mathpha: ASTRO_LAST,
  rbnrmf: ASTRO_LAST,
  rbnpha: ASTRO_LAST,
  fappend: ASTRO_LAST,
  fparkey: astroInPlace({ k: 1, t: 1 }),
  fdelkey: astroInPlace(),
  fmodhead: astroInPlace(),
  fthedit: astroInPlace(),
  fchecksum: fchecksumWrites,
  fitscheck: fitscheckWrites,
  arfgen: astroOutfileKeyword,
  rmfgen: astroOutfileKeyword,
  mkwarf: astroOutfileKeyword,
  expmap: astroOutfileKeyword,
  fverify: ASTRO_SILENT,
  fitsdiff: ASTRO_SILENT,
  fstruct: ASTRO_SILENT,
  fheader: ASTRO_SILENT,
  fkeyprint: ASTRO_SILENT,
  fstat: ASTRO_SILENT,
  fimgstat: ASTRO_SILENT,
  ftlist: ASTRO_SILENT,
  ftstat: ASTRO_SILENT,
  fitsheader: ASTRO_SILENT,
  wcslint: ASTRO_SILENT,
  // CIAO
  dmcopy: ASTRO_LAST,
  dmextract: ASTRO_LAST,
  dmimgfilt: ASTRO_SECOND,
  dmregrid: ASTRO_LAST,
  dmgroup: ASTRO_LAST,
  dmmerge: ASTRO_LAST,
  dmpaste: ASTRO_LAST,
  dmimg2jpg: ASTRO_LAST,
  dmimg2png: ASTRO_LAST,
  dmconvert: ASTRO_LAST,
  dmhedit: astroInPlace(),
  dmlist: ASTRO_SILENT,
  dmstat: ASTRO_SILENT,
  dmkeypar: ASTRO_SILENT,
  sherpa: ASTRO_SILENT,
  chips: ASTRO_SILENT,
  // WCSTools and funtools
  sethead: astroInPlace(),
  edhead: astroInPlace(),
  delwcs: astroInPlace(),
  imwcs: astroInPlace(),
  cphead: ASTRO_LAST,
  imcopy: ASTRO_LAST,
  funimage: ASTRO_LAST,
  funtable: ASTRO_LAST,
  funmerge: ASTRO_LAST,
  gethead: ASTRO_SILENT,
  imhead: ASTRO_SILENT,
  sky2xy: ASTRO_SILENT,
  xy2sky: ASTRO_SILENT,
  funhead: ASTRO_SILENT,
  funcnts: ASTRO_SILENT,
  // Starlink KAPPA and CONVERT
  fits2ndf: kappaWrites,
  ndf2fits: kappaWrites,
  wcsalign: kappaWrites,
  mosaic: kappaWrites,
  makemos: kappaWrites,
  paste: kappaWrites,
  thresh: kappaWrites,
  convolve: kappaWrites,
  gaussmooth: kappaWrites,
  compave: kappaWrites,
  compress: kappaWrites,
  rebin: kappaWrites,
  resample: kappaWrites,
  flip: kappaWrites,
  rotate: kappaWrites,
  histat: ASTRO_SILENT,
  stats: ASTRO_SILENT,
  // MIRIAD
  invert: miriadWrites(["map", "beam"]),
  clean: miriadWrites(["out"]),
  restor: miriadWrites(["out"]),
  fits: miriadWrites(["out"]),
  uvaver: miriadWrites(["out"]),
  uvcat: miriadWrites(["out"]),
  maths: miriadWrites(["out"]),
  imcomb: miriadWrites(["out"]),
  reorder: miriadWrites(["out"]),
  regrid: miriadWrites(["out"]),
  smooth: miriadWrites(["out"]),
  atlod: miriadWrites(["out"]),
  selfcal: miriadWrites(["vis"]),
  mfcal: miriadWrites(["vis"]),
  gpcal: miriadWrites(["vis"]),
  uvflag: miriadWrites(["vis"]),
  imstat: ASTRO_SILENT,
  // radio interferometry
  wsclean: wscleanWrites,
  aoflagger: astroInPlace({ strategy: 1, v: 0, verbose: 0, "direct-read": 0, "direct-write": 0 }),
  dp3: dp3Writes,
  dppp: dp3Writes,
  ndppp: dp3Writes,
  chgcentre: astroInPlace(),
  makesourcedb: (args: string[]) => astroTargets(astroKeyword(astroScan(args).operands, "out")),
  sofia: (args: string[]) => astroTargets(astroKeyword(astroScan(args).operands, "output.directory")),
  casa: ASTRO_SILENT,
  casatools: ASTRO_SILENT,
  selavy: ASTRO_SILENT,
  duchamp: ASTRO_SILENT,
  // galaxy fitting, photoionisation and pipelines
  imfit: imfitWrites,
  "imfit-mcmc": astroNamedOutput(
    { c: 1, config: 1, psf: 1, mask: 1, "chain-output": 1, "save-params": 1, "save-model": 1, nchains: 1 },
    ["chain-output", "save-params", "save-model"]),
  makeimage: makeimageWrites,
  cloudy: cloudyWrites,
  esorex: esorexWrites,
  galfit: ASTRO_SILENT,
  daophot: ASTRO_SILENT,
  allstar: ASTRO_SILENT,
  xspec: ASTRO_SILENT,
  xselect: ASTRO_SILENT,
  // GNU Astronomy Utilities: the output they name
  astcrop: ASTRO_NAMED_O,
  astarithmetic: ASTRO_NAMED_O,
  astnoisechisel: ASTRO_NAMED_O,
  astsegment: ASTRO_NAMED_O,
  astmkcatalog: ASTRO_NAMED_O,
  astconvolve: ASTRO_NAMED_O,
  astwarp: ASTRO_NAMED_O,
  asttable: ASTRO_NAMED_O,
  astmatch: ASTRO_NAMED_O,
  astcosmiccal: ASTRO_NAMED_O,
  astsubtractsky: ASTRO_NAMED_O,
  astfits: astfitsWrites,
  aststatistics: ASTRO_SILENT,
  astheader: ASTRO_SILENT,
  // HEALPix: the outfile they name
  synfast: astroOutfileKeyword,
  anafast: astroOutfileKeyword,
  alm2map: astroOutfileKeyword,
  map2alm: astroOutfileKeyword,
  ud_grade: astroOutfileKeyword,
  smoothing: astroOutfileKeyword,
  alteralm: astroOutfileKeyword,
  // tipsy snapshot converters
  snapadd: ASTRO_LAST,
  snap2gadget: ASTRO_LAST,
  gadget2snap: ASTRO_LAST,
  ascii2snap: ASTRO_LAST,
  // DS9 and the viewers and script shells that write nothing here
  ds9: ds9Writes,
  saods9: ds9Writes,
  gaia: ASTRO_SILENT,
  aladin: ASTRO_SILENT,
  fv: ASTRO_SILENT,
  skycat: ASTRO_SILENT,
  glue: ASTRO_SILENT,
  carta: ASTRO_SILENT,
  cl: ASTRO_SILENT,
  pyraf: ASTRO_SILENT,
  iraf: ASTRO_SILENT,
});

/**
 * The file an astronomy tool writes in one segment, if it is one: a dry run, help and version write nothing, a
 * delegating runner's own error file counts, and a build suffix (`solve-field.py`, `ds9.exe`) is the tool itself.
 */
function astroWrites(words: string[]): string[] {
  const { words: command, extra } = astroCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return astroTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (astroAsking(args) || astroDry(args)) return astroTargets(extra);
  const tool = Object.hasOwn(ASTRO_TOOLS, verb) ? ASTRO_TOOLS[verb] : undefined;
  return astroTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}
/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an astronomy or astrophysics tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...astroWrites(words)]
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
