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

/** One electronics tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface EdaScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan an electronics tool's arguments past its settings' values, so `ngspice -b -o gen/run.log -r gen/run.raw
 * gen/in.cir`, `spectre gen/in.scs +log gen/spectre.out -raw gen/psf` and `nextpnr-ecp5 --json gen/in.json
 * --textcfg gen/out.config` write only what they name: `--output=gen/x`, `--output gen/x`, `-ogen/x`, a
 * single-dash long option (`vivado -mode batch -source gen/run.tcl`, `vsim -wlf gen/wave.wlf`) and a plus option
 * (`spectre +log gen/out`, `vcs +incdir+gen/inc`) all name the same setting, an option that takes several values
 * takes them all (a count of -1 takes every word up to the next option), an option whose value is optional records
 * an empty value when none follows, and `--` ends the options. A letter's meaning is the tool's: sigrok-cli's `-O`
 * names a format where its `-o` names the file, Verilator's `-O3` optimises where iverilog's `-o` names the
 * simulation, and nextpnr's `--json` is the netlist it reads, never the configuration it writes. Option tables are
 * read with `Object.hasOwn`, so `--constructor` is an unknown flag, never a setting.
 */
function edaScan(args: string[], takes: Record<string, number> = {}, optional: Set<string> = new Set()): EdaScan {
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
 * The index of the first word after a runner's own options, read as getopt reads them: a long option that takes
 * a value takes the next word or an attached `=value`, a short one takes the rest of its cluster (`-egen/err.log`,
 * `-sKILL`, `-k5s`, `-ae gen/err.log`) or the next word, and `--` ends the options. Each value an option is
 * given is reported to `onValue`, so a runner's own error file counts as its write.
 */
function edaRunnerOptions(
  words: string[], at: number, values: Set<string>, letters: string,
  onValue?: (name: string, value: string) => void,
): number {
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") return at + 1;
    if (!word.startsWith("-") || word === "-") return at;
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (eq !== -1) onValue?.(name, word.slice(eq + 1));
      else if (values.has(name)) { onValue?.(name, words[at + 1] ?? ""); at++; }
      continue;
    }
    const cluster = word.slice(1);
    for (let i = 0; i < cluster.length; i++) {
      const letter = cluster[i]!;
      if (!letters.includes(letter)) continue;
      const attached = cluster.slice(i + 1).replace(/^=/, "");
      if (attached) onValue?.(`-${letter}`, attached);
      else { onValue?.(`-${letter}`, words[at + 1] ?? ""); at++; }
      break;
    }
  }
  return at;
}

/**
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `conda run -n eda yosys …`, `uvx --from esptool esptool …`, `python3 -m esptool …`,
 * `java -cp gen/eda.jar com.example.Icepack …`, `xvfb-run -egen/err.log kicad-cli …` (whose own error file is
 * a write too) and `timeout -sKILL 600 vivado …`. A package script (`pnpm run synth`) is not an electronics tool.
 */
function edaCommand(words: string[]): { words: string[]; extra: string[] } {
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
      at = edaRunnerOptions(words, at + 2,
        new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]), "");
      continue;
    }
    if (verb === "uvx") {
      at = edaRunnerOptions(words, at + 1, new Set(["--from", "--with", "--python", "--package"]), "");
      continue;
    }
    if (/^(?:conda|micromamba|mamba)$/.test(verb) && words[at + 1] === "run") {
      at = edaRunnerOptions(words, at + 2, new Set(["--name", "--prefix", "--cwd"]), "np");
      continue;
    }
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    if (verb === "xvfb-run") {
      at = edaRunnerOptions(words, at + 1,
        new Set(["--server-num", "--server-args", "--error-file", "--auth-file", "--wait"]), "nsefw",
        (name, value) => { if (name === "-e" || name === "--error-file") extra.push(value); });
      continue;
    }
    if (verb === "timeout") {
      at = edaRunnerOptions(words, at + 1, new Set(["--kill-after", "--signal"]), "ks");
      if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
      continue;
    }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (rest[0] === "java") {
    // `java -jar gen/icepack.jar …` runs the tool the jar is named for; `java -cp gen/eda.jar com.example.Icepack …`
    // and `java -m gen.eda/com.example.Icepack …` run the class they name, by its simple name.
    const values = new Set(["--class-path", "--classpath", "--module-path", "--upgrade-module-path",
      "--add-modules", "--add-exports", "--add-opens", "--add-reads", "--patch-module", "--limit-modules"]);
    for (let i = 1; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "-jar" && rest[i + 1] !== undefined) {
        const name = path.basename(rest[i + 1]!).replace(/\.jar$/i, "").replace(/[-_]?\d.*$/, "");
        return { words: [name, ...rest.slice(i + 2)], extra };
      }
      if (word === "-m" || word === "--module" || word.startsWith("--module=") || /^-m./.test(word)) {
        const named = word === "-m" || word === "--module" ? rest[i + 1] ?? ""
          : word.startsWith("--module=") ? word.slice("--module=".length) : word.slice(2);
        const after = word === "-m" || word === "--module" ? i + 2 : i + 1;
        const klass = named.split("/").at(-1)!.split(".").at(-1)!;
        return { words: [klass, ...rest.slice(after)], extra };
      }
      if (word === "-cp" || word === "-classpath" || values.has(word)) { i++; continue; }
      if (word.startsWith("-")) continue;
      return { words: [word.split(".").at(-1)!, ...rest.slice(i + 1)], extra };
    }
    return { words: rest, extra };
  }
  if (/^python[0-9.]*$/.test(rest[0] ?? "")) {
    // `python3 -m esptool …` runs the module it names, `python3 -u esptool.py …` the script; `-c` code and
    // standard input name no tool. `-W`/`-X` take a value, attached or as the next word.
    for (let i = 1; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "-m" || /^-m./.test(word)) {
        const named = word === "-m" ? rest[i + 1] ?? "" : word.slice(2);
        return { words: [named.split(".").at(-1)!, ...rest.slice(word === "-m" ? i + 2 : i + 1)], extra };
      }
      if (word === "-c" || word.startsWith("-c") || word === "-") return { words: rest, extra };
      if (/^-[WXQ]$/.test(word) || word === "--check-hash-based-pycs") { i++; continue; }
      if (word.startsWith("-")) continue;
      return { words: [path.basename(word), ...rest.slice(i + 1)], extra };
    }
    return { words: rest, extra };
  }
  if (/^(?:perl|ruby)$/.test(rest[0] ?? "")) {
    for (let i = 1; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "-e" || word.startsWith("-e")) return { words: rest, extra };
      if (word === "-I") { i++; continue; }
      if (word.startsWith("-")) continue;
      return { words: [path.basename(word), ...rest.slice(i + 1)], extra };
    }
    return { words: rest, extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const edaNamed = ({ options }: EdaScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file an electronics tool can be said to write: not stdout, a device stream, a URL or remote object store, or
 * a name only the shell can resolve. A `$` or backtick name is dropped even when quoted (`-o 'gen/$top.log'`):
 * the tokenizer keeps no record of the quoting, so a literal `$` cannot be told from an expansion, and the guard
 * stays silent on a name it cannot resolve rather than refusing a write to a file that may not be the one named.
 */
function edaLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "/dev/null"
    || target === "/dev/stdout" || target === "/dev/stderr" || target.toLowerCase() === "stdout"
    || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  return target;
}

/** The usable targets among these, in order, each once. */
const edaTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(edaLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `kicad-cli pcb export …` runs. */
function edaSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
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
 * Settings that take the next word as their value across the electronics family, so a `--help` or `--dry-run`
 * spelled as that value (`ngspice -o --help`, `nextpnr-ecp5 --json --dry-run --textcfg gen/out.config`) is the
 * file or netlist it names, never a request. A letter whose meaning flips between tools (`-b` is ngspice's batch
 * flag and esptool's baud rate) is left out: an unknown setting's `--help` still reads as asking, so the guard
 * stays silent rather than inventing a write.
 */
const EDA_VALUE_OPTIONS = new Set([
  "o", "output", "output-file", "outfile", "r", "raw", "rawfile", "l", "log", "logfile", "w", "work", "workdir",
  "i", "input", "f", "file", "c", "config", "p", "mode", "source", "script", "tcl", "tcl-script", "json",
  "textcfg", "asc", "bit", "fasm", "write", "report", "case", "project", "proj", "format", "units", "side",
  "fields", "labels", "layers", "theme", "variant", "precision", "define-var", "D", "define", "I", "incdir",
  "top", "top-module", "timescale", "chip", "port", "Mdir", "dir", "directory", "output-dir", "journal",
  "ast-json", "cst-json", "time-trace", "metrics", "snapshot", "access", "xmlibdirname", "wave", "vcd", "fst",
  "std", "package", "freq", "seed", "placer", "router", "device", "type", "family", "revision", "part",
]);

/**
 * Whether a word stands where the tool reads a flag: not as the value of a setting that takes one, and not after
 * `--`, which ends the options (`iverilog -- --help` reads a file of that name and still writes `a.out`).
 */
function edaInFlagPosition(args: string[], wanted: RegExp): boolean {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") return false;
    if (wanted.test(word)) return true;
    if (!/^[-+]/.test(word) || word.includes("=")) continue;
    const name = word.replace(/^[-+]+/, "");
    if (EDA_VALUE_OPTIONS.has(name)) { at++; continue; }
    // A short cluster ending in a letter that takes a value takes the next word too: `ngspice -bo --help`
    // logs to `--help`. Only flag letters may precede it, so a single-dash long flag (`verilator -cc --help`,
    // `-gui --help`) is never read as a cluster.
    if (/^-[bqv]+[orlwifcp]$/.test(word)) at++;
  }
  return false;
}

/** Whether a command only asks for help or a version, so it writes nothing however it is spelled. */
const edaAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version)$/.test(args[0] ?? "")
  || edaInFlagPosition(args, /^(?:--help|-help)$/);

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const edaDry = (args: string[]) => edaInFlagPosition(args, /^-{1,2}dry-run$/);

/** A file's stem: `gen/top.qpf` is `gen/top`, and a name with no extension is itself. */
const edaStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `ngspice -b -o gen/run.log gen/in.cir`. */
const edaNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => edaTargets(edaNamed(edaScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `icepack gen/in.asc gen/out.bin`. */
const edaLastOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = edaScan(args, takes);
    return operands.length >= 2 ? edaTargets([operands.at(-1)]) : [];
  };

/** A tool that writes beside its input under the input's stem: `ltspice -b gen/amp.asc` writes `gen/amp.raw`. */
const edaBeside = (...extensions: string[]) =>
  (args: string[]) => {
    const input = edaScan(args).operands[0];
    return input === undefined ? [] : edaTargets(extensions.map((ext) => edaStem(input) + ext));
  };

/** KiCad's CLI: an export, DRC or ERC report under `-o`/`--output`, or the directory a fabrication export fills. */
function kicadWrites(args: string[]): string[] {
  const [group, rest] = edaSub(args);
  if (!/^(?:pcb|sch|fp|sym)$/.test(group)) return [];
  const takes = {
    o: 1, output: 1, layers: 1, theme: 1, format: 1, units: 1, side: 1, fields: 1, labels: 1, "group-by": 1,
    "define-var": 1, D: 1, precision: 1, "common-layers": 1, "excellon-units": 1, "map-format": 1, variant: 1,
    "drawing-sheet": 1, "subst-models": 0, "exclude-dnp": 0, "exclude-refdes": 0, "exclude-value": 0,
    "include-border-title": 0, "no-x2": 0, "no-netlist": 0, "subtract-soldermask": 0, "generate-map": 0,
    "generate-drc": 0, "exit-code-violations": 0, "severity-all": 0, "severity-error": 0, "severity-warning": 0,
    "schematic-parity": 0, "all-track-errors": 0, "refill-zones": 0, "save-board": 0, "black-and-white": 0,
    "background-color": 1, "page-size-mode": 1, "drill-origin": 1, "gerber-precision": 1, "min-drill": 1,
  };
  const scan = edaScan(rest, takes);
  const named = edaNamed(scan, "o", "output");
  if (named.length) return edaTargets(named);
  // A gerber, drill or svg export with no output named fills the directory it runs in, one file per layer.
  if (scan.operands.some((word) => /^(?:gerbers|drill|svg)$/.test(word))) return edaTargets(["."]);
  return [];
}

/** Vivado: its log and journal, `vivado.log` and `vivado.jou` where it runs unless `-nolog`/`-nojournal` say not. */
function vivadoWrites(args: string[]): string[] {
  const takes = {
    mode: 1, source: 1, script: 1, log: 1, journal: 1, init: 0, nolog: 0, nojournal: 0, applog: 0,
    appjournal: 0, notrace: 0, "temp-dir": 1, "tclargs": -1,
  };
  const scan = edaScan(args, takes);
  const out: (string | undefined)[] = [];
  if (!scan.flags.has("nolog")) out.push(edaNamed(scan, "log")[0] ?? "vivado.log");
  if (!scan.flags.has("nojournal")) out.push(edaNamed(scan, "journal")[0] ?? "vivado.jou");
  return edaTargets(out);
}

/** A Quartus stage: the report it writes into the project's `output_files`, and the assembler's `.sof`. */
const quartusWrites = (stage: string) => (args: string[]) => {
  const takes = {
    c: 1, revision: 1, family: 1, part: 1, source: 1, optimize: 1, set: 1, "read-settings-files": 1,
    "write-settings-files": 1, "parallel": 1, "seed": 1, "flow": 1, t: 1, "tcl-script": 1, s: 1,
    "sdc": 1, "effort": 1, "fmax": 1, "model": 1, "speed": 1, "temperature": 1, "voltage": 1,
  };
  const scan = edaScan(args, takes);
  const project = scan.operands.at(-1);
  if (project === undefined) return [];
  const dir = project.includes("/") ? project.slice(0, project.lastIndexOf("/")) + "/output_files/" : "output_files/";
  const stem = edaStem(path.basename(project));
  const revision = edaNamed(scan, "c", "revision")[0] ?? stem;
  const out = [`${dir}${revision}.${stage}.rpt`];
  if (stage === "asm") out.push(`${dir}${revision}.sof`);
  return edaTargets(out);
};

/** Verilator: the `--Mdir` it fills (`obj_dir` by default) and the executable `-o` names inside it; lint prints. */
function verilatorWrites(args: string[]): string[] {
  const takes = {
    Mdir: 1, o: 1, prefix: 1, "top-module": 1, f: 1, F: 1, y: 1, I: 1, D: 1, G: 1, j: 1, CFLAGS: 1,
    LDFLAGS: 1, LDLIBS: 1, "output-split": 1, "output-split-cfuncs": 1, "error-limit": 1, compiler: 1,
    "default-language": 1, language: 1, "timescale": 1, "timescale-override": 1, "trace-depth": 1,
    "trace-max-array": 1, "trace-max-width": 1, "unroll-count": 1, "unroll-stmts": 1, "inline-mult": 1,
    "bbox-sys": 0, "bbox-unsup": 0, cc: 0, sc: 0, binary: 0, exe: 0, build: 0, main: 0, "lint-only": 0,
    "json-only": 0, E: 0, assert: 0, coverage: 0, trace: 0, "trace-fst": 0, "trace-vcd": 0, wall: 0,
    "timing": 0, "threads": 1, "work": 1, "lib-create": 1, "mod-prefix": 1, "make": 1, bin: 1, gdbbt: 0,
  };
  const scan = edaScan(args, takes);
  if (scan.flags.has("lint-only") || scan.flags.has("E")) return [];
  if (![...scan.flags].some((flag) => /^(?:cc|sc|binary|exe|build|main|json-only)$/.test(flag))) return [];
  const mdir = edaNamed(scan, "Mdir")[0] ?? "obj_dir";
  const exe = edaNamed(scan, "o")[0];
  return edaTargets([mdir, exe === undefined ? undefined : exe.includes("/") ? exe : `${mdir}/${exe}`]);
}

/** Icarus Verilog: the simulation `-o` names, or `a.out` where it runs; `-tnull` only checks, `-E` prints. */
function iverilogWrites(args: string[]): string[] {
  const takes = {
    o: 1, t: 1, s: 1, I: 1, y: 1, D: 1, P: 1, g: 1, W: 1, c: 1, f: 1, L: 1, T: 1, G: 1, i: 0, u: 0,
    E: 0, v: 0, "o-": 0, "Wall": 0, "Wno-timescale": 0,
  };
  const scan = edaScan(args, takes);
  const named = edaNamed(scan, "o");
  if (named.length) return edaTargets(named);
  if (edaNamed(scan, "t")[0] === "null" || scan.flags.has("E")) return [];
  return scan.operands.length ? edaTargets(["a.out"]) : [];
}

/** GHDL: the library an analysis fills, the executable an elaboration writes, and a run's waveform files. */
function ghdlWrites(args: string[]): string[] {
  const takes = {
    workdir: 1, work: 1, o: 1, std: 1, P: 1, "ieee": 1, "vcd": 1, "vcdgz": 1, "wave": 1, "fst": 1,
    "stop-time": 1, "assert-level": 1, "disp-time": 0, "elab-run": 0, "synth": 0, "gen-makefile": 0,
    "out": 1, "format": 1, a: 0, e: 0, r: 0, i: 0, m: 0, s: 0, c: 0, "import": 0, "analyze": 0,
    "elaborate": 0, "run": 0, "make": 0, "check-syntax": 0, "elab": 0, "bind": 0, "list": 0,
  };
  const scan = edaScan(args, takes);
  const out: (string | undefined)[] = [...edaNamed(scan, "vcd", "vcdgz", "wave", "fst")];
  const mode = ["a", "i", "analyze", "import", "e", "m", "elaborate", "make", "elab-run", "r", "run"]
    .find((name) => scan.flags.has(name));
  if (mode !== undefined && /^(?:a|i|analyze|import)$/.test(mode)) {
    out.push(edaNamed(scan, "workdir")[0] ?? ".");
  } else if (mode !== undefined && /^(?:e|m|elaborate|make|elab-run)$/.test(mode)) {
    out.push(edaNamed(scan, "o")[0] ?? scan.operands[0]);
  } else if (edaNamed(scan, "o").length) {
    out.push(...edaNamed(scan, "o"));
  }
  return edaTargets(out);
}

/** A Cadence or Synopsys shell: the log it writes, named or by its default, beside the script it only reads. */
const shellLogWrites = (defaultLog: string, names: string[], takes: Record<string, number>) =>
  (args: string[]) => {
    const scan = edaScan(args, takes);
    return edaTargets([edaNamed(scan, ...names)[0] ?? defaultLog]);
  };

/** Genus and Innovus: `-log gen/run` writes `gen/run.log` and `gen/run.cmd`; bare, `genus.log`/`innovus.log`. */
const cadenceShellWrites = (stem: string) => (args: string[]) => {
  const takes = {
    log: 1, files: 1, init: 1, "no_gui": 0, "no-gui": 0, gui: 0, batch: 0, "legacy-ui": 0, stylus: 0,
    "overwrite": 0, "threads": 1, "cpus": 1, "abort_on_error": 0, "common_ui": 0, "version": 0,
  };
  const scan = edaScan(args, takes);
  const named = edaNamed(scan, "log")[0];
  if (named === undefined) return edaTargets([`${stem}.log`, `${stem}.cmd`]);
  return edaTargets([named.endsWith(".log") ? named : `${named}.log`, `${edaStem(named)}.cmd`]);
};

/** Yosys: `-o`/`-l`, and the file an inline `-p` script writes (`synth_ice40 -json gen/blink.json`). */
function yosysWrites(args: string[]): string[] {
  const takes = { o: 1, l: 1, p: 1, s: 1, f: 1, b: 1, m: 1, q: 0, t: 0, T: 0, H: 0, d: 0, v: 1, "q": 0 };
  const scan = edaScan(args, takes);
  const out: (string | undefined)[] = [...edaNamed(scan, "o", "l")];
  for (const script of edaNamed(scan, "p")) {
    for (const match of script.matchAll(/\bwrite_(?:json|verilog|blif|rtlil|ilang|aiger|btor|smt2|spice|firrtl|edif|liberty|mem|mem_v2|chformal|firrtl|ilang)\s+(?:-\w+\s+)*([^\s;]+)/g)) out.push(match[1]);
    for (const match of script.matchAll(/\bsynth_\w+\b[^;]*?-(?:json|blif|edif)\s+([^\s;]+)/g)) out.push(match[1]);
  }
  return edaTargets(out);
}

/** Berkeley ABC: the file an inline `-c` script writes (`read gen/in.blif; write gen/out.blif`). */
function abcWrites(args: string[]): string[] {
  const scan = edaScan(args, { c: 1, f: 1, q: 0, s: 0, v: 0, o: 1 });
  const out: (string | undefined)[] = [...edaNamed(scan, "o")];
  for (const script of edaNamed(scan, "c")) {
    for (const match of script.matchAll(/(?:^|;)\s*&?write\s+(?:-\w+\s+)*([^\s;]+)/g)) out.push(match[1]);
  }
  return edaTargets(out);
}

/** nextpnr: the configuration it writes; `--json` and the constraint files are what it reads. */
function nextpnrWrites(args: string[]): string[] {
  const takes = {
    json: 1, asc: 1, textcfg: 1, bit: 1, fasm: 1, write: 1, report: 1, "detailed-timing-report": 1,
    log: 1, "placed-svg": 1, "routed-svg": 1, pcf: 1, lpf: 1, xdc: 1, cst: 1, package: 1, freq: 1,
    seed: 1, placer: 1, router: 1, "timing-allow-fail": 0, gui: 0, "ignore-loops": 0, "pre-pack": 1,
    "pre-place": 1, "pre-route": 1, "post-route": 1, "sdf": 1, "write-sdf": 1, "sdf-file": 1,
    "chipdb": 1, device: 1, type: 1, family: 1, "vopt": 1, "threads": 1, "parallel-refine": 0,
  };
  const scan = edaScan(args, takes);
  return edaTargets(edaNamed(scan, "asc", "textcfg", "bit", "fasm", "write", "report",
    "detailed-timing-report", "log", "placed-svg", "routed-svg", "write-sdf", "sdf-file"));
}

/** esptool: reading a device or converting an image writes; writing a device only reads the file it is given. */
function esptoolWrites(args: string[]): string[] {
  const [sub, rest] = edaSub(args, { chip: 1, port: 1, baud: 1, p: 1, b: 1, "before": 1, "after": 1, trace: 0, "no-stub": 0 });
  const takes = {
    o: 1, output: 1, "flash_mode": 1, "flash_size": 1, "flash_freq": 1, "flash-mode": 1, "flash-size": 1,
    "flash-freq": 1, version: 1, "min-rev": 1, "max-rev": 1, "secure-pad-v2": 0, "pad-to-size": 1,
    "format": 1, diff: 1, u: 0, "no-compress": 0, e: 0, "erase-all": 0, "encrypt": 0, "encrypt-files": 0,
  };
  const scan = edaScan(rest, takes);
  if (/^(?:read_flash|dump_mem|read-flash|dump-mem)$/.test(sub)) {
    return scan.operands.length >= 3 ? edaTargets([scan.operands.at(-1)]) : [];
  }
  if (/^(?:merge_bin|merge-bin)$/.test(sub)) return edaTargets(edaNamed(scan, "o", "output"));
  if (sub === "elf2image") {
    const named = edaNamed(scan, "o", "output");
    if (named.length) return edaTargets(named);
    const input = scan.operands[0];
    return input === undefined ? [] : edaTargets([`${input}-0x00000.bin`, `${input}-0x40000.bin`]);
  }
  if (sub === "make_image") {
    return scan.operands.length ? edaTargets([scan.operands.at(-1)]) : [];
  }
  return [];
}

/** avrdude: `-U flash:r:gen/dump.hex:i` reads the device into a file; `w` and `v` only read the file given. */
function avrdudeWrites(args: string[]): string[] {
  const takes = {
    U: 1, l: 1, p: 1, c: 1, P: 1, b: 1, C: 1, B: 1, i: 1, x: 1, e: 0, F: 0, V: 0, n: 0, D: 0, u: 0,
    q: 0, v: 0, t: 0, E: 1, "s": 0, O: 0, "c-": 0,
  };
  const scan = edaScan(args, takes);
  const out: (string | undefined)[] = [...edaNamed(scan, "l")];
  for (const spec of edaNamed(scan, "U")) {
    const parts = spec.split(":");
    if (parts[1] === "r" && parts[2] !== undefined) out.push(parts[2]);
  }
  return edaTargets(out);
}

/** flashrom: `-r` reads the chip into a file and `-o` logs; `-w` and `-v` only read the file given. */
function flashromWrites(args: string[]): string[] {
  const takes = {
    r: 1, w: 1, v: 1, o: 1, p: 1, c: 1, l: 1, i: 1, "flash-name": 0, "flash-size": 0, E: 0, erase: 0,
    "noverify": 0, "verify": 1, read: 1, write: 1, log: 1, programmer: 1, chip: 1, layout: 1, image: 1,
    "fmap": 0, "fmap-file": 1, "fmap-regions": 1, "wp-range": 1, "wp-region": 1, "wp-status": 1,
  };
  const scan = edaScan(args, takes);
  return edaTargets(edaNamed(scan, "r", "read", "o", "log"));
}

/** A programmer that reads a device into the file it names, and only reads the file it writes to the device. */
const deviceReadWrites = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => edaTargets(edaNamed(edaScan(args, takes), ...names));

/** KiKit: a panelised board as its last operand, or the directory a fabrication package fills. */
function kikitWrites(args: string[]): string[] {
  const [sub, rest] = edaSub(args);
  const takes = {
    o: 1, output: 1, layout: 1, source: 1, tabs: 1, cuts: 1, framing: 1, tooling: 1, fiducials: 1,
    text: 1, post: 1, copperfill: 1, "page-size": 1, "page-size-tolerance": 1, "drc": 0, "no-drc": 0,
    "ignore": 1, "nametemplate": 1, "description": 1, "name": 1, "author": 1, "board": 1,
  };
  const scan = edaScan(rest, takes);
  const named = edaNamed(scan, "o", "output");
  if (named.length) return edaTargets(named);
  if (sub === "panelize" || sub === "separate") {
    return scan.operands.length >= 2 ? edaTargets([scan.operands.at(-1)]) : [];
  }
  return [];
}

const EDA_NAMED = edaNamedOutput;

/**
 * The electronics tools whose file writes the guard counts, by the name the command runs under: circuit
 * simulation, HDL simulation and synthesis, place-and-route and timing, FPGA implementation and bitstream
 * packing, PCB fabrication export, layout conversion, and the programmers and analysers that read a device
 * into a file. A null-prototype table, so `constructor` is no tool. Script-driven shells count the log they
 * write; what a script file itself names is the script's, and a GUI or viewer that only shows a design, a
 * programmer writing a device from a file, and a stdout printer write nothing here.
 */
const EDA_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // circuit and antenna simulation
  ngspice: EDA_NAMED({ o: 1, output: 1, r: 1, rawfile: 1, b: 0, batch: 0, i: 0, interactive: 0, s: 0, server: 0, n: 0, t: 1, term: 1, a: 1, c: 1, "d": 1 }, ["o", "output", "r", "rawfile"]),
  xyce: (args: string[]) => {
    const scan = edaScan(args, { l: 1, log: 1, o: 1, r: 1, "capabilities": 0, "syntax": 0, "quiet": 0, "jacobian_test": 0, "netlist-print": 0, "param": 1, "redefined_params": 1 });
    const named = edaNamed(scan, "l", "log", "o", "r");
    if (named.length) return edaTargets(named);
    const input = scan.operands[0];
    return input === undefined ? [] : edaTargets([edaStem(input) + ".prn"]);
  },
  gnucap: () => [],
  hspice: EDA_NAMED({ i: 1, o: 1, "mt": 1, "hpp": 0, "case": 1, "rhost": 1, "remote": 0 }, ["o"]),
  spectre: (args: string[]) => {
    const takes = {
      log: 1, raw: 1, r: 1, format: 1, f: 1, env: 1, maxw: 1, maxn: 1, lqtimeout: 1, param: 1,
      escchars: 0, aps: 0, turbo: 0, mt: 1, "64": 0, "aps-": 0, inter: 1, mpssession: 1, check: 1,
    };
    const scan = edaScan(args, takes);
    const named = edaNamed(scan, "log", "raw", "r");
    if (named.length) return edaTargets(named);
    const input = scan.operands[0];
    return input === undefined ? [] : edaTargets([edaStem(input) + ".raw"]);
  },
  eldo: EDA_NAMED({ o: 1, i: 1, "aex": 0, "case": 1 }, ["o"]),
  smartspice: EDA_NAMED({ o: 1, b: 0, batch: 0, i: 1, "r": 1 }, ["o", "r"]),
  ltspice: (args: string[]) => (args.some((word) => /^-b$|^--batch$|^-Run$/i.test(word)) ? edaBeside(".raw", ".log")(args.filter((word) => !word.startsWith("-"))) : []),
  xvii: (args: string[]) => (args.some((word) => /^-b$|^--batch$|^-Run$/i.test(word)) ? edaBeside(".raw", ".log")(args.filter((word) => !word.startsWith("-"))) : []),
  nec2c: EDA_NAMED({ i: 1, o: 1, "s": 0, "c": 0 }, ["o"]),
  ansysedt: (args: string[]) => {
    const scan = edaScan(args, { ng: 0, BatchSolve: 0, batchsolve: 0, BatchExtract: 0, "distributed": 1, "machinelist": 1, "log": 1 });
    const input = scan.operands.find((word) => /\.aedt$/i.test(word));
    return input === undefined ? [] : edaTargets([edaStem(input) + ".aedtresults"]);
  },
  hfss: (args: string[]) => {
    const input = edaScan(args).operands.find((word) => /\.aedt$/i.test(word));
    return input === undefined ? [] : edaTargets([edaStem(input) + ".aedtresults"]);
  },
  // HDL simulation
  iverilog: iverilogWrites,
  vvp: EDA_NAMED({ l: 1, v: 0, N: 0, n: 0, s: 0, M: 1, m: 1, "fst-speed": 0 }, ["l"]),
  verilator: verilatorWrites,
  ghdl: ghdlWrites,
  nvc: (args: string[]) => {
    const scan = edaScan(args, { work: 1, L: 1, std: 1, wave: 1, vcd: 1, fst: 1, o: 1, a: 0, e: 0, r: 0, "relaxed": 0, "ieee-warnings": 1 });
    const out: (string | undefined)[] = [...edaNamed(scan, "wave", "vcd", "fst", "o")];
    if (scan.flags.has("a")) out.push(edaNamed(scan, "work")[0] ?? "work");
    return edaTargets(out);
  },
  xrun: shellLogWrites("xrun.log", ["logfile", "log"], { logfile: 1, log: 1, xmlibdirname: 1, snapshot: 1, top: 1, access: 1, f: 1, F: 1, v: 1, y: 1, timescale: 1, gui: 0, batch: 0, "64bit": 0, sv: 0, sverilog: 0, define: 1, incdir: 1, libext: 1, "work": 1, "input": 1, "licqueue": 0, "elaborate": 0, "compile": 0, "run": 0 }),
  irun: shellLogWrites("irun.log", ["logfile", "log"], { logfile: 1, log: 1, xmlibdirname: 1, snapshot: 1, top: 1, access: 1, f: 1, v: 1, y: 1, timescale: 1, gui: 0, "64bit": 0, sv: 0, define: 1, incdir: 1 }),
  ncverilog: shellLogWrites("ncverilog.log", ["logfile", "log"], { logfile: 1, log: 1, f: 1, v: 1, y: 1, timescale: 1, gui: 0, "64bit": 0, sv: 0, define: 1, incdir: 1, "access": 1 }),
  ncvlog: (args: string[]) => {
    const scan = edaScan(args, { logfile: 1, log: 1, work: 1, f: 1, v: 1, y: 1, timescale: 1, sv: 0, define: 1, incdir: 1, "64bit": 0 });
    return edaTargets([edaNamed(scan, "logfile", "log")[0] ?? "ncvlog.log", edaNamed(scan, "work")[0] ?? "INCA_libs"]);
  },
  ncelab: shellLogWrites("ncelab.log", ["logfile", "log"], { logfile: 1, log: 1, snapshot: 1, access: 1, timescale: 1, "64bit": 0, "work": 1 }),
  ncsim: shellLogWrites("ncsim.log", ["logfile", "log"], { logfile: 1, log: 1, input: 1, gui: 0, "64bit": 0, "work": 1 }),
  vcs: (args: string[]) => {
    const takes = {
      o: 1, l: 1, f: 1, F: 1, y: 1, timescale: 1, sverilog: 0, full64: 0, debug_access: 1, cm: 1,
      "cm_dir": 1, "cm_name": 1, Mdir: 1, "Mupdate": 0, "Mlib": 1, ntb_opts: 1, "timescale": 1,
      "licqueue": 0, "parallel": 1, "j": 1, "v2k": 0, "override_timescale": 1, "error": 1, "warn": 1,
    };
    const scan = edaScan(args, takes);
    return edaTargets([edaNamed(scan, "o")[0] ?? "simv", ...edaNamed(scan, "l")]);
  },
  vsim: (args: string[]) => {
    const takes = {
      log: 1, wlf: 1, c: 0, do: 1, lib: 1, t: 1, novopt: 0, gui: 0, batch: 0, "voptargs": 1,
      "suppress": 1, "warning": 1, "error": 1, "onfinish": 1, "64": 0, "32": 0, "msgmode": 1,
    };
    const scan = edaScan(args, takes);
    return edaTargets([edaNamed(scan, "log")[0] ?? "transcript", edaNamed(scan, "wlf")[0] ?? "vsim.wlf"]);
  },
  vlog: (args: string[]) => {
    const scan = edaScan(args, { work: 1, logfile: 1, f: 1, v: 1, y: 1, timescale: 1, sv: 0, define: 1, incdir: 1, "64": 0, "quiet": 0, "incr": 0, "lint": 1 });
    return edaTargets([edaNamed(scan, "work")[0] ?? "work", ...edaNamed(scan, "logfile")]);
  },
  vcom: (args: string[]) => {
    const scan = edaScan(args, { work: 1, logfile: 1, f: 1, "2008": 0, "93": 0, "quiet": 0, "incr": 0, "explicit": 0 });
    return edaTargets([edaNamed(scan, "work")[0] ?? "work", ...edaNamed(scan, "logfile")]);
  },
  vlib: (args: string[]) => edaTargets([edaScan(args).operands[0]]),
  slang: EDA_NAMED({ "ast-json": 1, "cst-json": 1, "time-trace": 1, top: 1, "lint-only": 0, I: 1, D: 1, f: 1, "timescale": 1, "max-errors": 1, "color-diagnostics": 0 }, ["ast-json", "cst-json", "time-trace"]),
  sv2v: EDA_NAMED({ w: 1, write: 1, i: 1, include: 1, D: 1, define: 1, "siloed": 0, "verbose": 0 }, ["w", "write"]),
  surelog: EDA_NAMED({ o: 1, l: 1, parse: 0, sverilog: 0, top: 1, I: 1, D: 1, f: 1, "timescale": 1, "nobuiltin": 0, "write-uhdm": 0 }, ["o", "l"]),
  // synthesis, place-and-route, timing and formal shells
  yosys: yosysWrites,
  abc: abcWrites,
  "yosys-abc": abcWrites,
  "berkeley-abc": abcWrites,
  genus: cadenceShellWrites("genus"),
  innovus: cadenceShellWrites("innovus"),
  tempus: cadenceShellWrites("tempus"),
  voltus: cadenceShellWrites("voltus"),
  dc_shell: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, t: 0, topo: 0, "64bit": 0, "no_init": 0, "no_home_init": 0, "no_splash": 0, "gui": 0 }),
  design_vision: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, topo: 0, "64bit": 0 }),
  pt_shell: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, "64bit": 0, "no_init": 0, "no_splash": 0 }),
  primetime: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, "64bit": 0 }),
  fm_shell: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, "64bit": 0, "no_init": 0 }),
  formality: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, "64bit": 0 }),
  icc2_shell: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, "64bit": 0, "no_init": 0 }),
  icc_shell: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, "64bit": 0 }),
  fusion_compiler: shellLogWrites("command.log", ["output_log_file"], { output_log_file: 1, f: 1, x: 1, "64bit": 0, "no_init": 0 }),
  lec: shellLogWrites("lec.log", ["log", "logfile"], { log: 1, logfile: 1, dofile: 1, gui: 0, nogui: 0, "64bit": 0, "xl": 0 }),
  conformal: shellLogWrites("lec.log", ["log", "logfile"], { log: 1, logfile: 1, dofile: 1, gui: 0, nogui: 0, "64bit": 0 }),
  jg: (args: string[]) => {
    const scan = edaScan(args, { batch: 1, log: 1, proj: 1, project: 1, "no_gui": 0, gui: 0, "tcl": 1 });
    return edaTargets([edaNamed(scan, "proj", "project")[0] ?? "jgproject", ...edaNamed(scan, "log")]);
  },
  jaspergold: (args: string[]) => {
    const scan = edaScan(args, { batch: 1, log: 1, proj: 1, project: 1, "no_gui": 0, gui: 0, "tcl": 1 });
    return edaTargets([edaNamed(scan, "proj", "project")[0] ?? "jgproject", ...edaNamed(scan, "log")]);
  },
  spyglass: (args: string[]) => {
    const scan = edaScan(args, { project: 1, batch: 0, gui: 0, "tcl": 1, "goals": 1, "design": 1, "log": 1, "wdir": 1 });
    return edaTargets([...edaNamed(scan, "project", "log", "wdir")]);
  },
  openroad: EDA_NAMED({ log: 1, metrics: 1, exit: 0, no_init: 0, gui: 0, threads: 1, version: 0 }, ["log", "metrics"]),
  sta: () => [],
  opensta: () => [],
  // FPGA implementation and bitstream packing
  vivado: vivadoWrites,
  xvlog: shellLogWrites("xvlog.log", ["log"], { log: 1, work: 1, i: 1, "prj": 1, "nolog": 0, "sv": 0, "define": 1, "include": 1 }),
  xvhdl: shellLogWrites("xvhdl.log", ["log"], { log: 1, work: 1, i: 1, "prj": 1, "nolog": 0, "2008": 0 }),
  xelab: (args: string[]) => {
    const scan = edaScan(args, { s: 1, log: 1, "nolog": 0, debug: 1, "timescale": 1, "prj": 1, L: 1, "snapshot": 1 });
    const out: (string | undefined)[] = [];
    if (!scan.flags.has("nolog")) out.push(edaNamed(scan, "log")[0] ?? "xelab.log");
    const snapshot = edaNamed(scan, "s", "snapshot")[0];
    if (snapshot !== undefined) out.push(`xsim.dir/${snapshot}`);
    return edaTargets(out);
  },
  xsim: (args: string[]) => {
    const scan = edaScan(args, { log: 1, "nolog": 0, "tclbatch": 1, "wdb": 1, "gui": 0, "R": 0, "stats": 0, "onerror": 1 });
    const out: (string | undefined)[] = [...edaNamed(scan, "wdb")];
    if (!scan.flags.has("nolog")) out.push(edaNamed(scan, "log")[0] ?? "xsim.log");
    return edaTargets(out);
  },
  quartus_map: quartusWrites("map"),
  quartus_syn: quartusWrites("syn"),
  quartus_fit: quartusWrites("fit"),
  quartus_asm: quartusWrites("asm"),
  quartus_sta: quartusWrites("sta"),
  quartus_sh: (args: string[]) => {
    const scan = edaScan(args, { flow: 1, t: 1, "tcl-script": 1, s: 1, c: 1, revision: 1, "parallel": 1, "set": 1 });
    if (edaNamed(scan, "flow")[0] !== "compile") return [];
    const project = scan.operands.at(-1);
    if (project === undefined) return [];
    const dir = project.includes("/") ? project.slice(0, project.lastIndexOf("/")) + "/output_files/" : "output_files/";
    const revision = edaNamed(scan, "c", "revision")[0] ?? edaStem(path.basename(project));
    return edaTargets([`${dir}${revision}.flow.rpt`, `${dir}${revision}.sof`]);
  },
  quartus_pgm: () => [],
  "nextpnr-ice40": nextpnrWrites,
  "nextpnr-ecp5": nextpnrWrites,
  "nextpnr-gowin": nextpnrWrites,
  "nextpnr-nexus": nextpnrWrites,
  "nextpnr-himbaechel": nextpnrWrites,
  "nextpnr-generic": nextpnrWrites,
  "arachne-pnr": EDA_NAMED({ o: 1, p: 1, d: 1, P: 1, "seed": 1, "timing-allow-fail": 0, "max-passes": 1 }, ["o"]),
  icepack: edaLastOperand(),
  ecppack: (args: string[]) => {
    const scan = edaScan(args, { svf: 1, bit: 1, compress: 0, freq: 1, idcode: 1, "input": 1, "output": 1, "spimode": 1, "background": 0, "bootaddr": 1 });
    const named = edaNamed(scan, "svf", "bit", "output");
    const out: (string | undefined)[] = [...named];
    if (scan.operands.length >= 2) out.push(scan.operands.at(-1));
    return edaTargets(out);
  },
  ecpbram: EDA_NAMED({ input: 1, output: 1, from: 1, to: 1, "generate": 1 }, ["output"]),
  gowin_pack: EDA_NAMED({ o: 1, d: 1, "compress": 0, "idcode": 1 }, ["o"]),
  diamondc: () => [],
  radiantc: () => [],
  gw_sh: () => [],
  gowin_sh: () => [],
  // PCB fabrication export and layout conversion
  "kicad-cli": kicadWrites,
  kikit: kikitWrites,
  gerbv: EDA_NAMED({ x: 1, export: 1, o: 1, output: 1, a: 1, f: 1, b: 1, D: 1, dpi: 1, T: 1, border: 1, W: 1, width: 1, H: 1, height: 1, "background": 1, "foreground": 1 }, ["o", "output"]),
  eagle: (args: string[]) => {
    const takes = { X: 0, d: 1, o: 1, C: 1, N: 0, "A": 1, "l": 1, "U": 1 };
    const scan = edaScan(args, takes);
    if (!scan.flags.has("X") && edaNamed(scan, "d").length === 0) return [];
    return edaTargets(edaNamed(scan, "o"));
  },
  gnetlist: EDA_NAMED({ g: 1, o: 1, L: 1, m: 1, "v": 0, "q": 0 }, ["o"]),
  pcb: EDA_NAMED({ x: 1, outfile: 1, gerberfile: 1, psfile: 1, "eps-file": 1, "png-file": 1, "bomfile": 1, "xyfile": 1, "metric": 0, "dpi": 1, "as-shown": 0 }, ["outfile", "gerberfile", "psfile", "eps-file", "png-file", "bomfile", "xyfile"]),
  "pcb-rnd": EDA_NAMED({ x: 1, outfile: 1, gerberfile: 1, "png-file": 1, "bomfile": 1, "xyfile": 1, c: 1, "gui": 1 }, ["outfile", "gerberfile", "png-file", "bomfile", "xyfile"]),
  fritzing: (args: string[]) => {
    const takes = { gerber: 1, svg: 1, pdf: 1, bom: 1, kicad: 1, "gerber-zip": 1, "parts": 1, "folder": 1 };
    const scan = edaScan(args, takes);
    return edaTargets(edaNamed(scan, "gerber", "svg", "pdf", "bom", "kicad", "gerber-zip"));
  },
  pcb2gcode: EDA_NAMED({ "output-dir": 1, front: 1, back: 1, outline: 1, drill: 1, "mill-feed": 1, "mill-speed": 1, "zwork": 1, "zsafe": 1, "offset": 1, "metric": 0, "metricoutput": 0 }, ["output-dir"]),
  strm2gds: edaLastOperand({ u: 1, s: 1, "zz": 0 }),
  strm2oas: edaLastOperand({ u: 1, s: 1, "zz": 0 }),
  strm2cif: edaLastOperand({ u: 1, s: 1, "zz": 0 }),
  strm2dxf: edaLastOperand({ u: 1, s: 1, "zz": 0 }),
  strm2txt: edaLastOperand({ u: 1, s: 1, "zz": 0 }),
  strmclip: edaLastOperand({ u: 1, s: 1, "zz": 0, "clip": 1 }),
  strmxor: edaLastOperand({ u: 1, s: 1, "zz": 0 }),
  netgen: (args: string[]) => {
    const scan = edaScan(args, { batch: 1, "setup": 1, "blackbox": 0, "noflatten": 0 });
    return scan.operands.length >= 3 ? edaTargets([scan.operands.at(-1)]) : [];
  },
  // programmers, analysers and device readback
  esptool: esptoolWrites,
  avrdude: avrdudeWrites,
  flashrom: flashromWrites,
  stm32flash: deviceReadWrites({ r: 1, w: 1, v: 1, b: 1, g: 1, a: 1, S: 1, e: 0, f: 0, n: 0, "k": 0 }, ["r"]),
  bossac: deviceReadWrites({ read: 1, r: 1, p: 1, port: 1, e: 0, erase: 0, w: 0, write: 0, v: 0, verify: 0, b: 0, boot: 0, o: 1, offset: 1, i: 0, info: 0 }, ["read", "r"]),
  picotool: (args: string[]) => {
    const [sub, rest] = edaSub(args, { bus: 1, address: 1, force: 0, f: 0 });
    if (sub !== "save") return [];
    const scan = edaScan(rest, { a: 0, all: 0, p: 0, program: 0, "range": 2 });
    return edaTargets([scan.operands.at(-1)]);
  },
  "dfu-util": deviceReadWrites({ U: 1, upload: 1, D: 1, download: 1, a: 1, alt: 1, d: 1, device: 1, s: 1, dfuse_address: 1, t: 1, transfer_size: 1, R: 0, reset: 0, l: 0, list: 0 }, ["U", "upload"]),
  openfpgaloader: EDA_NAMED({ "dump-flash": 1, "flash-size": 1, b: 1, board: 1, c: 1, cable: 1, f: 1, freq: 1, "write-flash": 0, "write-sram": 0, "detect": 0, "scan-usb": 0, "bitstream": 1 }, ["dump-flash"]),
  openocd: EDA_NAMED({ l: 1, log: 1, f: 1, file: 1, c: 1, command: 1, s: 1, search: 1, d: 1, debug: 1 }, ["l", "log"]),
  "sigrok-cli": EDA_NAMED({ o: 1, "output-file": 1, O: 1, "output-format": 1, i: 1, "input-file": 1, I: 1, "input-format": 1, d: 1, driver: 1, c: 1, config: 1, P: 1, "protocol-decoders": 1, A: 1, "protocol-decoder-annotations": 1, samples: 1, time: 1, g: 1, "channel-group": 1, l: 1, loglevel: 1, "continuous": 0, "wait-trigger": 0, w: 0 }, ["o", "output-file"]),
  iceprog: () => [],
  ecpprog: () => [],
  gtkwave: () => [],
  surfer: () => [],
});

/**
 * The file an electronics design tool writes in one segment, if it is one: a dry run, help and version write
 * nothing, a delegating runner's own error file counts, and a build suffix (`esptool.py`, `vivado.exe`) is the
 * tool itself.
 */
function edaWrites(words: string[]): string[] {
  const { words: command, extra } = edaCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return edaTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (edaAsking(args) || edaDry(args)) return edaTargets(extra);
  const tool = Object.hasOwn(EDA_TOOLS, verb) ? EDA_TOOLS[verb] : undefined;
  return edaTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an electronics design tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...edaWrites(words)]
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
