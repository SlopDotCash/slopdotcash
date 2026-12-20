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

/** One 3D tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface CadScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a 3D tool's arguments past its settings' values, so `openscad -o gen/part.stl gen/part.scad`, `povray +Igen/scene.pov +Ogen/scene.png` and
 * `prusa-slicer --export-gcode --output gen/part.gcode gen/part.stl` write only what they name: `--output=gen/x`, `--output gen/x`, `-ogen/x`, a
 * single-dash long option (`gmsh -3 -format msh2 gen/part.geo`, `blender -b gen/scene.blend -o gen/frame_#### -f 1`) and a plus option
 * (`povray +Ogen/scene.png`) all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next option), an option whose value is optional records
 * an empty value when none follows, and `--` ends the options. A letter's meaning is the tool's: OpenSCAD's `-O` passes an export setting where its `-o` names the file, Blender's `-F` names a format
 * where its `-f` renders a frame, and a slicer's `--load` profile is what it reads, never the G-code it writes. Option tables are
 * read with `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting.
 */
function cadScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): CadScan {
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
 * the tool itself: `conda run -n cad openscad …`, `uvx --from meshio meshio …`, `python3 meshio.py …`,
 * `xvfb-run -a blender …` (whose own `-e` error file is a write too) and `timeout 600 prusa-slicer …`. A package
 * script (`pnpm run render`) is not a 3D tool.
 */
function cadCommand(words: string[]): { words: string[]; extra: string[] } {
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
const cadNamed = ({ options }: CadScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a 3D tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve.
 */
function cadLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const cadTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(cadLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `colmap mapper …` runs. */
function cadSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
const cadAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || args.some((word) => /^(?:--help|-help)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const cadDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** A file's stem: `gen/part.stl` is `gen/part`, and a name with no extension is itself. */
const cadStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `openscad -o gen/part.stl gen/part.scad`. */
const cadNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => cadTargets(cadNamed(cadScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `assimp export gen/part.fbx gen/part.glb`. */
const cadLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = cadScan(args, takes);
    return operands.length >= 2 ? cadTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `prusa-slicer --export-gcode gen/part.stl` writes `gen/part.gcode`. */
const cadBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = cadScan(args).operands[0];
    return input === undefined ? [] : cadTargets(extensions.map((ext) => cadStem(input) + ext));
  };


/** OpenSCAD: each `-o` export (several may be named) and the `-d` dependency file; `-o null` and `-o -` write no file. */
function openscadWrites(args: string[]): string[] {
  const takes = {
    o: 1, d: 1, D: 1, O: 1, "export-format": 1, imgsize: 1, camera: 1, projection: 1, colorscheme: 1,
    render: 0, preview: 1, animate: 1, "viewall": 0, autocenter: 0, "csglimit": 1, "backend": 1,
    "summary": 1, "summary-file": 1, "hardwarnings": 0, q: 0, quiet: 0, "check-parameters": 1,
    "check-parameter-ranges": 1, "debug": 1, "trust-python": 0, "python-module": 1,
  };
  const scan = cadScan(args, takes);
  return cadTargets([...cadNamed(scan, "o"), ...cadNamed(scan, "d"), ...cadNamed(scan, "summary-file")]
    .filter((target) => target !== "null"));
}

/** Blender: a background render's `-o` path (`//` is beside the .blend file); a script or the animation player writes nothing here. */
function blenderWrites(args: string[]): string[] {
  const takes = {
    o: 1, "render-output": 1, F: 1, "render-format": 1, f: 1, "render-frame": 1, s: 1, "frame-start": 1,
    e: 1, "frame-end": 1, j: 1, "frame-jump": 1, S: 1, scene: 1, E: 1, engine: 1, t: 1, threads: 1,
    x: 1, "use-extension": 1, P: 1, python: 1, "python-expr": 1, "python-text": 1, "addons": 1,
    "window-geometry": 4, p: 4, "window-border": 0, w: 0, "no-window-border": 0, W: 0, b: 0, background: 0,
    a: 0, "render-anim": 0, "enable-autoexec": 0, y: 0, "disable-autoexec": 0, Y: 0,
    "debug": 0, d: 0, "debug-all": 0, "debug-memory": 0, "debug-events": 0, "factory-startup": 0,
    "noaudio": 0, setaudio: 1, "verbose": 1, "log-level": 1, "log-file": 1, "cycles-device": 1,
    "cycles-print-stats": 0, "cycles-samples": 1,
  };
  const scan = cadScan(args, takes);
  const background = scan.flags.has("b") || scan.flags.has("background");
  const rendering = scan.flags.has("a") || scan.flags.has("render-anim")
    || cadNamed(scan, "f", "render-frame").length > 0;
  if (!background || !rendering) return cadTargets(cadNamed(scan, "log-file"));
  const named = cadNamed(scan, "o", "render-output").at(-1);
  if (named === undefined) return cadTargets(cadNamed(scan, "log-file"));
  const blend = scan.operands.find((word) => /\.blend$/i.test(word));
  const dir = blend !== undefined && blend.includes("/") ? blend.slice(0, blend.lastIndexOf("/")) : "";
  const resolved = named.startsWith("//") ? (dir === "" ? named.slice(2) : `${dir}/${named.slice(2)}`) : named;
  return cadTargets([resolved, ...cadNamed(scan, "log-file")]);
}

/** Gmsh: the `-o` mesh, or the `.msh` beside its geometry when a dimension is meshed with no output named. */
function gmshWrites(args: string[]): string[] {
  const takes = {
    o: 1, format: 1, v: 1, nt: 1, clscale: 1, clmin: 1, clmax: 1, algo: 1, "algo2d": 1, "algo3d": 1,
    optimize: 0, optimize_netgen: 0, bin: 0, "save-all": 0, "save-parametrization": 0, order: 1,
    "0": 0, "1": 0, "2": 0, "3": 0, "setnumber": 2, "setstring": 2, "tol": 1, "match": 0, "recombine": 0, "smooth": 1, "refine": 0,
    "barycentric": 0, "check": 0, "parse": 0, "listen": 0, "socket": 1, "onelab": 1, "log": 1,
  };
  const scan = cadScan(args, takes);
  const named = cadNamed(scan, "o");
  if (named.length) return cadTargets([...named, ...cadNamed(scan, "log")]);
  const meshing = ["0", "1", "2", "3"].some((flag) => scan.flags.has(flag));
  const input = scan.operands.find((word) => /\.(?:geo|brep|step|stp|iges|igs|msh)$/i.test(word));
  if (!meshing || input === undefined || scan.flags.has("check")) return cadTargets(cadNamed(scan, "log"));
  return cadTargets([`${cadStem(input)}.msh`, ...cadNamed(scan, "log")]);
}

/** A Slic3r-family slicer: the `--output` an export action writes, or the file it derives beside the model. */
function slic3rWrites(args: string[]): string[] {
  const takes = {
    o: 1, output: 1, load: 1, datadir: 1, "printer-technology": 1, center: 1, rotate: 1, scale: 1,
    "scale-to-fit": 1, "duplicate": 1, "duplicate-grid": 1, cut: 1, "cut-grid": 1, "split": 0,
    "info": 0, "save": 1, "export-gcode": 0, gcode: 0, g: 0, "export-stl": 0, "export-obj": 0,
    "export-3mf": 0, "export-amf": 0, "export-sla": 0, sla: 0, slice: 0, s: 0, "export-png": 0,
    "layer-height": 1, "fill-density": 1, perimeters: 1, "top-solid-layers": 1, "bottom-solid-layers": 1,
    "filament-diameter": 1, temperature: 1, "bed-temperature": 1, "nozzle-diameter": 1, "bed-shape": 1,
    "print-center": 1, "support-material": 0, "brim-width": 1, "skirt-distance": 1, "skirts": 1,
  };
  const scan = cadScan(args, takes);
  const actions: [string, string][] = [["export-gcode", ".gcode"], ["gcode", ".gcode"], ["g", ".gcode"],
    ["export-stl", ".stl"], ["export-obj", ".obj"], ["export-3mf", ".3mf"], ["export-amf", ".amf"],
    ["export-sla", ".sl1"], ["sla", ".sl1"], ["slice", ".gcode"], ["s", ".gcode"]];
  const action = actions.find(([name]) => scan.flags.has(name));
  const out: (string | undefined)[] = [...cadNamed(scan, "save")];
  if (action === undefined) return cadTargets(out);
  const named = cadNamed(scan, "o", "output");
  if (named.length) return cadTargets([...named, ...out]);
  const model = scan.operands.find((word) => /\.(?:stl|obj|3mf|amf|step|stp)$/i.test(word));
  if (model !== undefined) out.unshift(cadStem(model) + action[1]);
  return cadTargets(out);
}

/** An Orca/Bambu slicer: the exported 3MF (inside `--outputdir` when relative) and a slice's plate G-code there. */
function orcaWrites(args: string[]): string[] {
  const takes = {
    slice: 1, outputdir: 1, "export-3mf": 1, "export-slicedata": 1, "load-settings": 1,
    "load-filaments": 1, "load-custom-gcodes": 1, arrange: 1, orient: 1, "min-save": 0, info: 0,
    "export-stl": 1, "export-obj": 1, "export-amf": 1, "export-gcode": 1, pipe: 1, debug: 1,
    "allow-multicolor-oneplate": 0, "allow-newer-file": 0, "load-slicedata": 1, "skip-load-slicedata": 0,
  };
  const scan = cadScan(args, takes);
  const dir = cadNamed(scan, "outputdir")[0];
  const place = (file: string) => dir !== undefined && !file.startsWith("/") && !file.includes("/")
    ? `${dir.replace(/\/$/, "")}/${file}` : file;
  const out: (string | undefined)[] = cadNamed(scan, "export-3mf", "export-slicedata", "export-stl",
    "export-obj", "export-amf", "export-gcode").map(place);
  if (cadNamed(scan, "slice").length && dir !== undefined) out.push(`${dir.replace(/\/$/, "")}/plate_1.gcode`);
  return cadTargets(out);
}

/** CuraEngine: only `slice` writes, to its `-o` G-code; `-l` loads a model and `-j` a definition. */
function curaWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  if (sub !== "slice") return [];
  const scan = cadScan(rest, { o: 1, l: 1, j: 1, s: 1, e: 1, m: 1, v: 0, p: 0, g: 0, next: 0, connect: 1 });
  return cadTargets(cadNamed(scan, "o"));
}

/** COLMAP: the database a feature/matching step fills, and the output/workspace directory a reconstruction fills. */
function colmapWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  if (/^(?:gui|help|model_analyzer|database_cleaner)$/.test(sub)) return [];
  const takes = {
    database_path: 1, image_path: 1, output_path: 1, workspace_path: 1, input_path: 1, project_path: 1,
    export_path: 1, vocab_tree_path: 1, matching_path: 1, config_path: 1, "database_type": 1,
  };
  const scan = cadScan(rest, takes);
  const out: (string | undefined)[] = [...cadNamed(scan, "output_path", "workspace_path", "export_path")];
  if (/^(?:feature_extractor|feature_importer|exhaustive_matcher|sequential_matcher|vocab_tree_matcher|spatial_matcher|transitive_matcher|matches_importer|database_creator|image_registrator|single_view_calibrator)$/.test(sub)) {
    out.unshift(...cadNamed(scan, "database_path"));
  }
  return cadTargets(out);
}

/** POV-Ray: `+Ofile` (or `Output_File_Name=file`), else the image beside its scene; `+O-` is stdout, `-H` is help. */
function povrayWrites(args: string[]): string[] {
  if (args.includes("-H")) return [];
  let input: string | undefined, output: string | undefined;
  for (const word of args) {
    const plus = /^[+-]([IO])(.+)$/i.exec(word);
    if (/^Output_File_Name=/i.test(word)) output = word.slice(word.indexOf("=") + 1);
    else if (/^Input_File_Name=/i.test(word)) input = word.slice(word.indexOf("=") + 1);
    else if (plus && plus[1]!.toUpperCase() === "O" && plus[2] !== "") output = plus[2];
    else if (plus && plus[1]!.toUpperCase() === "I" && plus[2] !== "") input = plus[2];
    else if (!word.startsWith("+") && !word.startsWith("-") && /\.(?:pov|ini)$/i.test(word)) input ??= word;
  }
  if (output !== undefined) return cadTargets([output]);
  return input !== undefined && /\.pov$/i.test(input) ? cadTargets([`${cadStem(input)}.png`]) : [];
}

/** CloudCompare: the file a `-SAVE_CLOUDS FILE …` / `-SAVE_MESHES FILE …` clause names; `-O` only opens. */
function cloudCompareWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    if (/^-(?:SAVE_CLOUDS|SAVE_MESHES)$/i.test(args[at]!) && /^FILE$/i.test(args[at + 1] ?? "")
      && args[at + 2] !== undefined) out.push(args[at + 2]!);
  }
  return cadTargets(out);
}

/** Godot: the package an export writes; the preset name before it is read, not written. */
function godotWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (/^--export-(?:release|debug)$/.test(word) && args[at + 2] !== undefined) out.push(args[at + 2]!);
    else if (/^--export-(?:pack|patch)$/.test(word) && args[at + 1] !== undefined) out.push(args[at + 1]!);
    else if (/^--export-(?:release|debug)=/.test(word)) { /* a preset alone names no file */ }
  }
  return cadTargets(out);
}

/** Assimp: `export`/`dump` write their second operand, `extract` its `-o` directory; `info` only prints. */
function assimpWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  const scan = cadScan(rest, { f: 1, format: 1, o: 1, "output-dir": 1, pp: 0, "post-processing": 1, v: 0, verbose: 0 });
  if (sub === "extract") return cadTargets(cadNamed(scan, "o", "output-dir"));
  if (/^(?:export|dump)$/.test(sub)) {
    return scan.operands.length >= 2 ? cadTargets([scan.operands[1]]) : [];
  }
  return [];
}

/** glTF-Transform: a transforming subcommand writes its second operand; `inspect`/`validate` only print. */
function gltfTransformWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  if (!/^(?:copy|optimize|dedup|prune|weld|join|flatten|palette|quantize|draco|meshopt|resize|webp|ktx2|uastc|etc1s|simplify|instance|merge|reorder|tangents|unlit|metalrough|specular|transmission|point|line|center|filter|partition|sequence|ktx|png|jpeg|avif)$/.test(sub)) return [];
  const takes = {
    compress: 1, "texture-compress": 1, "texture-size": 1, ratio: 1, error: 1, format: 1, quality: 1,
    slot: 1, slots: 1, pattern: 1, keep: 1, "keep-attributes": 0, "keep-extras": 0, verbose: 0, v: 0,
  };
  const scan = cadScan(rest, takes);
  return scan.operands.length >= 2 ? cadTargets([scan.operands[1]]) : [];
}

/** meshio: `convert` writes its last operand; `ascii`/`binary`/`compress` rewrite the mesh they name. */
function meshioWrites(args: string[]): string[] {
  const [sub, rest] = cadSub(args);
  const scan = cadScan(rest, { "input-format": 1, "output-format": 1, i: 1, o: 1, q: 0, quiet: 0 });
  if (sub === "convert") return scan.operands.length >= 2 ? cadTargets([scan.operands.at(-1)]) : [];
  if (/^(?:ascii|binary|compress|decompress)$/.test(sub)) return cadTargets([scan.operands[0]]);
  return [];
}

/** A mesher that writes beside its input under a numbered stem: `tetgen -p gen/part.poly` writes `gen/part.1.*`. */
const cadNumbered = (extensions: string[], silentFlag?: string) => (args: string[]) => {
  const scan = cadScan(args);
  if (silentFlag !== undefined && scan.flags.has(silentFlag)) return [];
  const input = scan.operands.find((word) => /\.(?:poly|smesh|node|ele|off|stl|ply)$/i.test(word));
  return input === undefined ? [] : cadTargets(extensions.map((ext) => `${cadStem(input)}.1${ext}`));
};

const CAD_NAMED = cadNamedOutput;

/**
 * The CAD, mesh, rendering and 3D-printing tools whose file writes the guard counts, by the name the command
 * runs under: parametric CAD and mesh generation, mesh conversion and repair, glTF/USD/BIM exchange, slicers
 * and CAM, renderers, and photogrammetry. A null-prototype table, so `constructor` is no tool. Script-driven
 * shells (FreeCAD, Houdini, Nuke) count nothing here — what a script file names is the script's — and a GUI,
 * viewer or inspector that only shows a model writes nothing.
 */
const CAD_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // parametric CAD, mesh generation and CAD exchange
  openscad: openscadWrites,
  gmsh: gmshWrites,
  netgen: CAD_NAMED({ batchmode: 0, geofile: 1, meshfile: 1, volfile: 1, "meshfiletype": 1, "fine": 0, "moderate": 0, "coarse": 0 }, ["meshfile"]),
  tetgen: cadNumbered([".node", ".ele", ".face"]),
  triangle: cadNumbered([".node", ".ele", ".poly"], "C"),
  "solvespace-cli": (args: string[]) => {
    const [sub, rest] = cadSub(args);
    if (!/^(?:export-mesh|export-drawing|export-wireframe|export-view|thumbnail)$/.test(sub)) return [];
    const scan = cadScan(rest, { o: 1, output: 1, "chord-tolerance": 1, "max-steps": 1, format: 1, width: 1, height: 1 });
    const named = cadNamed(scan, "o", "output");
    return named.length ? cadTargets(named)
      : scan.operands.length >= 2 ? cadTargets([scan.operands.at(-1)]) : [];
  },
  ifcconvert: (args: string[]) => {
    const scan = cadScan(args, { j: 1, "log-file": 1, "log-format": 1, "use-element-guids": 0, "use-element-names": 0, "include": 1, "exclude": 1, "center-model": 0, "model-offset": 1 });
    const out: (string | undefined)[] = [];
    if (scan.operands.length >= 2) out.push(scan.operands.at(-1));
    out.push(...cadNamed(scan, "log-file"));
    return cadTargets(out);
  },
  "g-stl": CAD_NAMED({ o: 1, a: 1, b: 0, u: 1, x: 1 }, ["o"]),
  "g-step": CAD_NAMED({ o: 1, a: 1, u: 1 }, ["o"]),
  "g-iges": CAD_NAMED({ o: 1, a: 1, u: 1 }, ["o"]),
  "g-dxf": CAD_NAMED({ o: 1, a: 1, u: 1 }, ["o"]),
  "g-obj": CAD_NAMED({ o: 1, a: 1, u: 1 }, ["o"]),
  "g-vrml": CAD_NAMED({ o: 1, a: 1, u: 1 }, ["o"]),
  "stl-g": cadLastOperand(),
  "dxf-g": cadLastOperand(),
  asc2g: cadLastOperand(),
  freecad: () => [],
  freecadcmd: () => [],
  solvespace: () => [],
  qcad: () => [],
  librecad: () => [],
  drawexe: () => [],
  // mesh conversion, repair and point clouds
  meshlabserver: (args: string[]) => {
    const scan = cadScan(args, { i: 1, o: 1, w: 1, d: 1, p: 1, s: 1, m: -1, om: -1, l: 1, x: 0 });
    return cadTargets(cadNamed(scan, "o", "w", "d"));
  },
  meshlab: () => [],
  assimp: assimpWrites,
  admesh: CAD_NAMED({
    a: 1, "ascii-stl": 1, b: 1, "binary-stl": 1, "write-ascii-stl": 1, "write-binary-stl": 1,
    "write-off": 1, "write-dxf": 1, "write-vrml": 1, "write-obj": 1, "write-ply": 1,
    nearby: 1, tolerance: 1, iterations: 1, "remove-unconnected": 1, "fill-holes": 0, "normal-directions": 0,
    "normal-values": 0, "reverse-all": 0, "exact": 0, "fill-volume": 0,
  }, ["a", "ascii-stl", "b", "binary-stl", "write-ascii-stl", "write-binary-stl", "write-off",
    "write-dxf", "write-vrml", "write-obj", "write-ply"]),
  ctmconv: cadLastOperand({ method: 1, "level": 1 }),
  meshio: meshioWrites,
  cloudcompare: cloudCompareWrites,
  pcl_voxel_grid: cadLastOperand(),
  pcl_outlier_removal: cadLastOperand(),
  pcl_normal_estimation: cadLastOperand(),
  pcl_convert_pcd_ascii_binary: cadLastOperand(),
  pcl_pcd2ply: cadLastOperand(),
  pcl_ply2pcd: cadLastOperand(),
  pcl_obj2pcd: cadLastOperand(),
  pcl_pcd2vtk: cadLastOperand(),
  pcl_mesh2pcd: cadLastOperand(),
  // glTF, USD and scene exchange
  gltfpack: CAD_NAMED({ i: 1, o: 1, r: 1, c: 0, cc: 0, tc: 0, tu: 0, si: 1, sl: 1, sa: 0, ts: 1, tb: 1, tq: 1, kn: 0, ke: 0, mm: 0, mi: 0, v: 0, h: 0 }, ["o", "r"]),
  "gltf-transform": gltfTransformWrites,
  "gltf-pipeline": CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, b: 0, binary: 0, d: 0, draco: 0, s: 0, separate: 0, "separateTextures": 0, t: 0, "keepUnusedElements": 0 }, ["o", "output"]),
  obj2gltf: (args: string[]) => {
    const scan = cadScan(args, { i: 1, input: 1, o: 1, output: 1, b: 0, binary: 0, m: 0, materialsCommon: 0, secure: 0 });
    const named = cadNamed(scan, "o", "output");
    if (named.length) return cadTargets(named);
    const input = cadNamed(scan, "i", "input")[0];
    return input === undefined ? [] : cadTargets([`${cadStem(input)}.gltf`]);
  },
  draco_encoder: CAD_NAMED({ i: 1, o: 1, cl: 1, qp: 1, qt: 1, qg: 1, "point_cloud": 0, "preserve_polygons": 0 }, ["o"]),
  draco_decoder: CAD_NAMED({ i: 1, o: 1 }, ["o"]),
  fbx2gltf: CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, b: 0, binary: 0, "fbx-temp-dir": 1, "khr-materials-unlit": 0, "compute-normals": 1, "anim-framerate": 1 }, ["o", "output"]),
  collada2gltf: CAD_NAMED({ f: 1, i: 1, input: 1, o: 1, output: 1, b: 0, binary: 0, s: 0, separate: 0 }, ["o", "output"]),
  usdcat: CAD_NAMED({ o: 1, out: 1, output: 1, flatten: 0, "flattenLayerStack": 0, mask: 1, "loadOnly": 0, "layerMetadata": 0, "resolveRefs": 0 }, ["o", "out", "output"]),
  usdstitch: cadLastOperand(),
  usdchecker: () => [],
  // slicers and CAM
  "prusa-slicer": slic3rWrites,
  prusaslicer: slic3rWrites,
  "prusa-slicer-console": slic3rWrites,
  superslicer: slic3rWrites,
  slic3r: slic3rWrites,
  "orca-slicer": orcaWrites,
  orcaslicer: orcaWrites,
  "bambu-studio": orcaWrites,
  bambustudio: orcaWrites,
  curaengine: curaWrites,
  cura: () => [],
  "prusa-gcodeviewer": () => [],
  // renderers and DCC
  blender: blenderWrites,
  povray: povrayWrites,
  "appleseed.cli": CAD_NAMED({ o: 1, output: 1, c: 1, configuration: 1, s: 1, samples: 1, t: 1, threads: 1, "camera": 1, "frame": 1, "resolution": 1, "window": 1, "interactive": 0, i: 0 }, ["o", "output"]),
  mitsuba: CAD_NAMED({ o: 1, output: 1, D: 1, p: 1, threads: 1, s: 1, seed: 1, a: 0, "append": 0, w: 0, "write-statistics": 0, v: 0, verbose: 0 }, ["o", "output"]),
  pbrt: CAD_NAMED({ outfile: 1, cropwindow: 4, nthreads: 1, logdir: 1, "log-level": 1, "pixel-samples": 1, "display-server": 1, quiet: 0, "gpu": 0, "wavefront": 0 }, ["outfile"]),
  kick: CAD_NAMED({ i: 1, o: 1, r: 2, set: 1, t: 1, threads: 1, "dp": 0, "nd": 1, "sm": 1, "db": 0, "v": 1, "log": 1, "res": 2 }, ["o", "log"]),
  mantra: CAD_NAMED({ f: 1, i: 1, j: 1, V: 1, "output-driver": 1, "pixel-samples": 1, "engine": 1 }, ["f"]),
  vray: CAD_NAMED({ sceneFile: 1, imgFile: 1, display: 1, "showProgress": 1, "progressIncrement": 1, "rtEngine": 1, "distributed": 1, "renderHost": 1 }, ["imgFile"]),
  redshiftcmdline: CAD_NAMED({ file: 1, output: 1, format: 1, width: 1, height: 1, camera: 1, aov: 1, "gpu": 1 }, ["output"]),
  cycles: CAD_NAMED({ output: 1, samples: 1, width: 1, height: 1, device: 1, "denoise": 0, "quiet": 0, "background": 0, "threads": 1, "session": 1 }, ["output"]),
  sunflow: CAD_NAMED({ o: 1, output: 1, ipr: 1, bench: 0, "bench-threads": 1, "nogui": 0, "aa": 1, "resolution": 2 }, ["o", "output"]),
  "yafaray-xml": CAD_NAMED({ o: 1, output: 1, f: 1, format: 1, t: 1, threads: 1, c: 1, camera: 1, s: 1, strategy: 1, z: 0, "zbuffer": 0 }, ["o", "output"]),
  indigo_console: CAD_NAMED({ o: 1, output: 1, "haltspp": 1, "halttime": 1, "threadcount": 1 }, ["o", "output"]),
  luxrender: CAD_NAMED({ o: 1, output: 1, t: 1, threads: 1, s: 1, server: 1, L: 1, "logconsole": 0 }, ["o", "output"]),
  houdini: () => [],
  hython: () => [],
  nuke: () => [],
  godot: godotWrites,
  godot4: godotWrites,
  // photogrammetry and reconstruction
  colmap: colmapWrites,
  glomap: colmapWrites,
  interfacecolmap: CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, w: 1, "working-folder": 1, "export-type": 1, "archive-type": 1, "binary": 0 }, ["o", "output"]),
  densifypointcloud: CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, w: 1, "working-folder": 1, "resolution-level": 1, "number-views": 1, "filter-point-cloud": 1 }, ["o", "output"]),
  reconstructmesh: CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, w: 1, "working-folder": 1, "free-space-support": 0, "thickness-factor": 1, "quality-factor": 1 }, ["o", "output"]),
  refinemesh: CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, w: 1, "working-folder": 1, "resolution-level": 1, "scales": 1, "max-face-area": 1 }, ["o", "output"]),
  texturemesh: CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, w: 1, "working-folder": 1, "export-type": 1, "texture-size": 1, "outlier-threshold": 1 }, ["o", "output"]),
  transformscene: CAD_NAMED({ i: 1, input: 1, o: 1, output: 1, w: 1, "working-folder": 1, "scale": 1, "rotation": 1, "translation": 1 }, ["o", "output"]),
  meshroom_batch: CAD_NAMED({ input: 1, output: 1, cache: 1, pipeline: 1, "overrides": 1, "forceCompute": 0, "forceStatus": 0, "save": 1, "toNode": 1, "fromNode": 1 }, ["output", "save"]),
  "openmvg_main_sfm": CAD_NAMED({ input_file: 1, output_dir: 1, matchdir: 1, sfm_engine: 1, i: 1, m: 1, o: 1 }, ["output_dir", "o"]),
  "openmvg_main_computefeatures": CAD_NAMED({ input_file: 1, outdir: 1, i: 1, o: 1, f: 1, p: 1 }, ["outdir", "o"]),
  "openmvg_main_computematches": CAD_NAMED({ input_file: 1, output_file: 1, i: 1, o: 1, f: 1, n: 1, g: 1 }, ["output_file", "o"]),
  "openmvg_main_incrementalsfm": CAD_NAMED({ input_file: 1, matchdir: 1, outdir: 1, i: 1, m: 1, o: 1, c: 1 }, ["outdir", "o"]),
  "openmvg_main_globalsfm": CAD_NAMED({ input_file: 1, matchdir: 1, outdir: 1, i: 1, m: 1, o: 1 }, ["outdir", "o"]),
  "openmvg_main_convertsfm_dataformat": CAD_NAMED({ input_file: 1, output_file: 1, i: 1, o: 1 }, ["output_file", "o"]),
  "alicevision_camerainit": CAD_NAMED({ input: 1, output: 1, sensorDatabase: 1, defaultFieldOfView: 1, verboseLevel: 1 }, ["output"]),
  "alicevision_featureextraction": CAD_NAMED({ input: 1, output: 1, describerTypes: 1, forceCpuExtraction: 0, verboseLevel: 1 }, ["output"]),
  "alicevision_imagematching": CAD_NAMED({ input: 1, featuresFolders: 1, output: 1, verboseLevel: 1 }, ["output"]),
  "alicevision_featurematching": CAD_NAMED({ input: 1, featuresFolders: 1, imagePairsList: 1, output: 1, verboseLevel: 1 }, ["output"]),
  "alicevision_incrementalsfm": CAD_NAMED({ input: 1, matchesFolders: 1, output: 1, outputViewsAndPoses: 1, verboseLevel: 1 }, ["output", "outputViewsAndPoses"]),
  "alicevision_preparedescene": CAD_NAMED({ input: 1, output: 1, imagesFolders: 1, verboseLevel: 1 }, ["output"]),
  "alicevision_meshing": CAD_NAMED({ input: 1, depthMapsFolder: 1, output: 1, outputMesh: 1, verboseLevel: 1 }, ["output", "outputMesh"]),
  "alicevision_texturing": CAD_NAMED({ input: 1, inputMesh: 1, output: 1, imagesFolder: 1, verboseLevel: 1 }, ["output"]),
});

/**
 * The file a CAD, mesh, rendering or 3D-printing tool writes in one segment, if it is one: a dry run, help and
 * version write nothing, a delegating runner's own error file counts, and a build suffix (`meshio.py`,
 * `blender.exe`) is the tool itself.
 */
function cadWrites(words: string[]): string[] {
  const { words: command, extra } = cadCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return cadTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (cadAsking(args) || cadDry(args)) return cadTargets(extra);
  const tool = Object.hasOwn(CAD_TOOLS, verb) ? CAD_TOOLS[verb] : undefined;
  return cadTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an CAD, mesh, rendering or 3D-printing tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...cadWrites(words)]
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
