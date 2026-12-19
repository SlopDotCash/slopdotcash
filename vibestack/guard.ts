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
 * Words that run the command after them: each wrapper's options that take the next word as their value, whether it
 * takes options at all, and how many plain operands stand between its options and the command (`timeout 5 rm …`,
 * `taskset 0x3 rm …` — unless an option such as `taskset -c` already named that operand). Keywords such as `then`
 * take none; `--` ends any wrapper's options. A wrapper whose command is a quoted string or is picked from its
 * operands (`bash -c`, `xargs`, `flock`, `su -c` …) is a delegator instead, expanded in `segments` below.
 */
interface Wrapper { options: boolean; values: Set<string>; letters: string; operands?: number; operandsUnless?: string[] }
const WRAPPERS: Record<string, Wrapper> = {
  env: { options: true, values: new Set(["--unset", "--chdir", "--split-string"]), letters: "uCS" },
  sudo: { options: true, values: new Set(["--user", "--group", "--prompt", "--host", "--chdir", "--other-user", "--role", "--type"]), letters: "ugphCUrtD" },
  nice: { options: true, values: new Set(["--adjustment"]), letters: "n" },
  exec: { options: true, values: new Set(), letters: "a" },
  timeout: { options: true, values: new Set(["--kill-after", "--signal"]), letters: "ks", operands: 1 },
  stdbuf: { options: true, values: new Set(["--input", "--output", "--error"]), letters: "ioe" },
  ionice: { options: true, values: new Set(["--class", "--classdata", "--pid"]), letters: "cnp" },
  chrt: { options: true, values: new Set(["--sched-runtime", "--sched-period", "--sched-deadline", "--pid"]), letters: "TPDp", operands: 1 },
  taskset: { options: true, values: new Set(["--cpu-list", "--pid"]), letters: "cp", operands: 1, operandsUnless: ["-c", "--cpu-list"] },
  doas: { options: true, values: new Set(), letters: "uC" },
  pkexec: { options: true, values: new Set(["--user"]), letters: "" },
  nsenter: { options: true, values: new Set(["--target", "--setuid", "--setgid"]), letters: "tSG" },
  unshare: { options: true, values: new Set(["--map-user", "--map-group", "--map-users", "--map-groups", "--setuid", "--setgid", "--propagation"]), letters: "" },
  "systemd-run": { options: true, values: new Set(["--unit", "--description", "--slice", "--service-type", "--property", "--setenv", "--uid", "--gid", "--working-directory", "--timer-property", "--on-calendar", "--on-active", "--on-boot", "--on-startup", "--on-unit-active", "--on-unit-inactive"]), letters: "pE" },
  ...Object.fromEntries(["command", "time", "nohup", "setsid", "builtin"].map((name) => [name, { options: true, values: new Set<string>(), letters: "" }])),
  ...Object.fromEntries(["!", "then", "do", "else", "elif", "if", "while", "until", "{", "coproc", "noglob", "nocorrect"].map((name) => [name, { options: false, values: new Set<string>(), letters: "" }])),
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
    const name = path.basename(words[at] ?? "");
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name]! : undefined;
    if (!wrapper) break;
    // `command -v rm` only asks where rm is, and `env -S 'rm …'` carries its command as a string: neither is
    // stripped here, so the first stays an unknown verb and the second reaches the delegator expansion whole.
    const ahead: string[] = [];
    for (let i = at + 1; i < words.length && (words[i]!.startsWith("-") || /^[A-Za-z_]\w*=/.test(words[i]!)); i++) ahead.push(words[i]!);
    if (name === "command" && ahead.some((word) => /^-[a-zA-Z]*[vV]/.test(word) && !word.startsWith("--"))) break;
    if (name === "env" && ahead.some((word) => /^-[a-zA-Z]*S/.test(word) || word.startsWith("--split-string"))) break;
    const seen: string[] = [];
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      seen.push(word);
      if (takesValue(word, wrapper)) at++;
    }
    const operands = wrapper.operandsUnless?.some((option) => seen.some((word) => word === option || word.startsWith(`${option}=`) || (option.length === 2 && word.startsWith(option)))) ? 0 : wrapper.operands ?? 0;
    at = Math.min(words.length, at + operands);
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** Shells whose `-c` string is a command line of its own. */
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ash", "ksh", "mksh", "fish", "pwsh", "powershell"]);

/** A word as one shell word, for putting a known operand back into a payload being re-read: bare when it is plain, single-quoted otherwise. */
const quoted = (word: string) => /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`;

/**
 * A `-c` payload with its positional parameters filled in from the words after it (`bash -c 'rm "$1"' _ file`):
 * `$0` is the first, `$1`… the rest, `$@`/`$*` all of them. Without words after it they are empty, as they run.
 */
function fillPositional(payload: string, rest: string[]): string {
  const [zero = "", ...args] = rest;
  return payload.replace(/\$(?:\{(\d+)\}|(\d)|([@*]))/g, (_all, braced: string | undefined, digit: string | undefined, star: string | undefined) => {
    if (star) return args.map(quoted).join(" ");
    const at = Number(braced ?? digit);
    return quoted(at === 0 ? zero : args[at - 1] ?? "");
  });
}

/**
 * The command lines and rewritten commands a delegator segment runs: a shell's `-c` string, `eval`, `env -S`,
 * `su`/`runuser`/`flock`/`script`/`tmux run-shell` command strings, and the command `xargs`, `parallel`, `watch`,
 * `flock file …`, a multicall binary (`busybox rm …`) or `pnpm exec` puts in front of its own operands. Operands
 * only known from stdin (`printf … | xargs rm`) stay unknown; the literal words are what is read. Each result is
 * either a payload to parse as a shell line or words to read as one simple command.
 */
function delegated(words: string[]): { payload?: string; words?: string[] }[] {
  const [verb = "", ...args] = words;
  const out: { payload?: string; words?: string[] }[] = [];
  /** Scan options: value letters/long names consume the next word; returns the first plain operand's index. */
  const scan = (letters: string, longs: Set<string>, stopAtOperand = true) => {
    let at = 0;
    for (; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") return at + 1;
      if (!word.startsWith("-") || word === "-") { if (stopAtOperand) break; else continue; }
      if (word.startsWith("--")) { if (longs.has(word) && !word.includes("=")) at++; continue; }
      const cluster = word.slice(1);
      const valued = [...cluster].findIndex((letter) => letters.includes(letter));
      if (valued !== -1 && valued === cluster.length - 1) at++;
    }
    return at;
  };
  const commandString = (letters: string, longs: Set<string>) => {
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word.startsWith("--")) {
        const [name, attached] = word.split(/=(.*)/s) as [string, string | undefined];
        if (longs.has(name)) return attached ?? args[at + 1];
        continue;
      }
      if (/^-[a-zA-Z]+$/.test(word) && [...word.slice(1)].some((letter) => letters.includes(letter))) return args[at + 1];
      if (!word.startsWith("-")) continue;
    }
    return undefined;
  };
  if (SHELLS.has(verb)) {
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") break;
      if (word.startsWith("--")) { if (/^--(rcfile|init-file)$/.test(word)) at++; continue; }
      if (!/^-[a-zA-Z]+$/.test(word)) break;
      if (word.includes("c") || (verb.startsWith("p") && /^-[cC]/.test(word))) {
        const payload = args[at + 1];
        if (payload !== undefined) out.push({ payload: fillPositional(payload, args.slice(at + 2)) });
        break;
      }
      if (/[oO]$/.test(word)) at++;
    }
  } else if (verb === "eval") {
    if (args.length) out.push({ payload: args.join(" ") });
  } else if (verb === "env") {
    let payload: string | undefined;
    let at = 0;
    for (; at < args.length; at++) {
      const word = args[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      const split = /^--split-string(?:=(.*))?$/s.exec(word) ?? /^-[a-zA-Z]*S(.*)$/s.exec(word);
      if (split) { payload = split[1] ? split[1] : args[++at]; continue; }
      if (word === "--") { at++; break; }
      if (!word.startsWith("-")) break;
      if (takesValue(word, WRAPPERS.env!)) at++;
    }
    if (payload !== undefined) out.push({ payload: [payload, ...args.slice(at).map(quoted)].join(" ") });
  } else if (verb === "xargs") {
    const at = scan("ILnPs dEaJ".replace(" ", ""), new Set(["--replace", "--max-lines", "--max-args", "--max-procs", "--max-chars", "--delimiter", "--eof", "--arg-file", "--process-slot-var"]));
    out.push({ words: at < args.length ? args.slice(at) : ["echo"] });
  } else if (verb === "parallel") {
    if (!args.includes("--dry-run")) {
      const at = scan("jSPdnL", new Set(["--jobs", "--sshlogin", "--colsep", "--delay", "--timeout", "--delimiter", "--max-args", "--max-lines", "--halt", "--results", "--joblog"]));
      const rest = args.slice(at);
      const split = rest.findIndex((word) => word === ":::" || word === "::::");
      const template = split === -1 ? rest : rest.slice(0, split);
      const inputs = split === -1 || rest[split] === "::::" ? [] : rest.slice(split + 1).filter((word) => word !== ":::" && word !== "::::").slice(0, 50);
      if (template.length && !inputs.length) out.push({ words: template });
      for (const input of inputs) {
        if (template.length === 1 && /[\s{}]/.test(template[0]!)) out.push({ payload: template[0]!.replaceAll("{}", quoted(input)) });
        else out.push({ words: template.some((word) => word.includes("{}")) ? template.map((word) => word.replaceAll("{}", input)) : [...template, input] });
      }
    }
  } else if (verb === "flock") {
    const payload = commandString("c", new Set(["--command"]));
    if (payload !== undefined) out.push({ payload });
    else {
      const at = scan("wE", new Set(["--timeout", "--conflict-exit-code"]));
      if (args.length > at + 1) out.push({ words: args.slice(at + 1) });
    }
  } else if (verb === "su" || verb === "runuser") {
    const payload = commandString("c", new Set(["--command", "--session-command"]));
    if (payload !== undefined) out.push({ payload });
    else if (verb === "runuser") {
      const at = scan("ugGs", new Set(["--user", "--group", "--supp-group", "--shell"]));
      if (at < args.length) out.push({ words: args.slice(at) });
    }
  } else if (verb === "watch") {
    const at = scan("n", new Set(["--interval"]));
    const rest = args.slice(at);
    if (rest.length === 1) out.push({ payload: rest[0] });
    else if (rest.length) out.push({ words: rest });
  } else if (verb === "script") {
    const payload = commandString("c", new Set(["--command"]));
    if (payload !== undefined) out.push({ payload });
  } else if (verb === "tmux") {
    const [sub = "", ...rest] = args;
    if (/^(run-shell|run|new-session|new|split-window|splitw)$/.test(sub)) {
      // Each subcommand's options that take the next word as their value
      // (`split-window -p 30`, `-l 10`, `-e NAME=value`, attached or not);
      // a value left unconsumed would be read as the command verb.
      const values = /^(run-shell|run)$/.test(sub) ? "cdt" : /^(new-session|new)$/.test(sub) ? "ceFnstxy" : "ceFlpt";
      let at = 0;
      for (; at < rest.length; at++) {
        const word = rest[at]!;
        if (!word.startsWith("-") || word === "-") break;
        for (let k = 1; k < word.length; k++) {
          if (!values.includes(word[k]!)) continue;
          if (k === word.length - 1) at++;
          break;
        }
      }
      const command = rest.slice(at);
      if (command.length === 1 && /\s/.test(command[0]!)) out.push({ payload: command[0] });
      else if (command.length) out.push({ words: command });
    }
  } else if (verb === "screen") {
    if (!args.includes("-X")) {
      const at = scan("Sstch", new Set());
      if (at < args.length) out.push({ words: args.slice(at) });
    }
  } else if (verb === "busybox" || verb === "toybox" || verb === "coreutils") {
    if (args.length && !args[0]!.startsWith("-")) out.push({ words: args });
  } else if (verb === "pnpm" || verb === "yarn") {
    let at = 0;
    for (; at < args.length && args[at]!.startsWith("-"); at++) if (RUNNER_VALUES.has(args[at]!)) at++;
    if (args[at] === "exec" && at + 1 < args.length) out.push({ words: args.slice(at + 1) });
  }
  return out;
}

/** The `$(…)` and backtick command lines inside a double-quoted body or an unquoted heredoc body, where they run. */
function substitutions(body: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "\\") { i++; continue; }
    if (body[i] === "`") { const close = endOfBackticks(body, i); out.push(body.slice(i + 1, close)); i = close; }
    else if (body[i] === "$" && body[i + 1] === "(" && body[i + 2] === "(") {
      // Arithmetic runs its substitutions too: `$(( $(rm x) + 1 ))`.
      const close = endOfSubstitution(body, i + 1);
      out.push(...substitutions(body.slice(i + 3, Math.max(i + 3, close - 1))));
      i = close;
    } else if (body[i] === "$" && body[i + 1] === "(") {
      const close = endOfSubstitution(body, i + 1);
      out.push(body.slice(i + 2, close));
      i = close;
    }
  }
  return out;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
export interface Segment { words: string[]; dir: string; writes: string[] }

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept
 * inside it. Commands that run other commands are read through: a delegator's payload (`bash -c '…'`, `eval …`,
 * `xargs rm …`, `flock lock rm …`) and every substitution that runs (`$(…)`, backticks, `<(…)`, `>(…)`, and those in
 * double quotes and unquoted heredoc bodies; single-quoted and quoted-heredoc ones are literal text) contribute their
 * own segments, in the directory the outer command runs in.
 */
export function segments(command: string, cwd: string, depth = 0): Segment[] {
  const records: { segment: Segment; nested: string[] }[] = [];
  let dir: string = cwd, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false;
  let heredocs: { tag: string; quoted: boolean }[] = [], nested: string[] = [];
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
    if (words.length || writes.length || nested.length) records.push({ segment: { words, dir, writes }, nested });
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
    words = []; writes = []; nested = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (c === "\\" && i + 1 < command.length) { word += command[++i]; continue; }
    if (c === "'" || c === '"') {
      const close = c === "'" ? endOfSingle(command, i) : endOfDouble(command, i);
      const body = command.slice(i + 1, close);
      if (c === '"') nested.push(...substitutions(body));
      word += c === '"' ? body.replace(/\\(["\\$`])/g, "$1") : body;
      quoted = true;
      i = close;
      continue;
    }
    if ((c === "<" || c === ">") && command[i + 1] === "(") {
      const close = endOfSubstitution(command, i + 1);
      nested.push(command.slice(i + 2, close));
      if (word === "" && !quoted) word = "/dev/fd/63";
      i = close;
      continue;
    }
    if (c === "`" || (c === "$" && command[i + 1] === "(")) {
      const close = c === "`" ? endOfBackticks(command, i) : endOfSubstitution(command, i + 1);
      if (c === "`") nested.push(command.slice(i + 1, close));
      else if (command[i + 2] === "(") nested.push(...substitutions(command.slice(i + 3, Math.max(i + 3, close - 1))));
      else nested.push(command.slice(i + 2, close));
      word += command.slice(i, close + 1);
      i = close;
      continue;
    }
    if (c === "<" && command[i + 1] === "<" && command[i + 2] !== "<") {
      endWord();
      const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(command.slice(i));
      if (tag) { heredocs.push({ tag: tag[2]!, quoted: tag[1] !== "" }); i += tag[0].length - 1; }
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
        for (const heredoc of heredocs) {
          const bodyEnd = endOfHeredoc(command, i + 1, heredoc.tag);
          if (!heredoc.quoted && records.length) records.at(-1)!.nested.push(...substitutions(command.slice(i + 1, bodyEnd)));
          i = bodyEnd;
        }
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
  if (depth >= 6) return records.map(({ segment }) => segment);
  return records.flatMap(({ segment, nested: payloads }) => [
    segment,
    ...payloads.flatMap((payload) => segments(payload, segment.dir, depth + 1)),
    ...delegated(segment.words).flatMap(({ payload, words: inner }) => payload !== undefined
      ? segments(payload, segment.dir, depth + 1)
      : expandWords(inner!, segment.dir, depth + 1)),
  ]);
}

/** One rewritten command (`xargs rm file` read as `rm file`) as segments, wrappers and delegators read through again. */
function expandWords(words: string[], dir: string, depth: number): Segment[] {
  const segment: Segment = { words: simple(words), dir, writes: [] };
  if (depth >= 6 || !segment.words.length) return [segment];
  return [segment, ...delegated(segment.words).flatMap(({ payload, words: inner }) => payload !== undefined
    ? segments(payload, dir, depth + 1)
    : expandWords(inner!, dir, depth + 1))];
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

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean).map((target) => path.resolve(dir, target));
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
