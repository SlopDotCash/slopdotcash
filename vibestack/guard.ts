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

/** One diagnostic tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface DiagScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** How one diagnostic tool spells the options that take a value, so a setting is never mistaken for a file it writes. */
interface DiagSpec {
  /** Long option names (without dashes) that take the next word, or `=value`, as their value. */
  values?: string[];
  /** Short option letters that take the rest of their word, or the next word, as their value. */
  short?: string;
  /** The tool spells long options with one dash too: `vegeta attack -output gen/results.bin`, `vtune -result-dir gen/r`. */
  singleDash?: boolean;
  /** The tool wraps a command: once its first operand starts that command, the rest are the command's own arguments. */
  stopAtOperand?: boolean;
  /** Where the tool writes, from its scan; empty when it only reads, prints, or writes somewhere unnameable. */
  writes: (scan: DiagScan, args: string[]) => string[];
}

/**
 * Scan a diagnostic tool's arguments past its settings' values, so `strace -e trace=openat -o gen/trace.log ./app`,
 * `perf record -o gen/perf.data -- ./app` and `hyperfine --export-json gen/bench.json ./app` write only what they
 * name: `--output=gen/x`, `--output gen/x` and `-ogen/x` all name the same setting, and `--` ends the options.
 */
function diagScan(args: string[], spec: DiagSpec): DiagScan {
  const values = new Set(spec.values ?? []), short = spec.short ?? "";
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) {
      operands.push(word);
      if (spec.stopAtOperand) optionsEnded = true;
      continue;
    }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || spec.singleDash) {
      const body = word.slice(word.startsWith("--") ? 2 : 1);
      const eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const takes = values.has(name) || (name.length === 1 && short.includes(name));
      if (eq !== -1) record(name, body.slice(eq + 1));
      else if (takes && args[at + 1] !== undefined) record(name, args[++at]!);
      else if (takes) record(name, "");
      else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if (!short.includes(letter)) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else if (args[at + 1] !== undefined) record(letter, args[++at]!);
      else record(letter, "");
      break;
    }
  }
  return { operands, options, flags };
}

/**
 * A segment's command with a delegating runner taken off its front, and the profiler spellings that hide behind
 * another tool read as the profiler itself: `pnpm exec hyperfine`, `uv run py-spy`, `python -m cProfile`,
 * `cargo flamegraph`, `go tool pprof`. A package script (`pnpm run bench`) is not a diagnostic tool.
 */
function diagCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bunx)$/.test(verb)) {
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
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (/^python[0-9.]*$/.test(rest[0] ?? "") && rest[1] === "-m" && /^(?:cProfile|pyinstrument|scalene)$/.test(rest[2] ?? "")) {
    return [rest[2]!, ...rest.slice(3)];
  }
  if (rest[0] === "cargo" && rest[1] === "flamegraph") return ["cargo-flamegraph", ...rest.slice(2)];
  if (rest[0] === "go" && rest[1] === "tool" && rest[2] === "pprof") return ["pprof", ...rest.slice(3)];
  return rest;
}

/** The last value an option was given, under any of its spellings. */
const diagOption = ({ options }: DiagScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean).at(-1);

/** Every value an option was given, under any of its spellings. */
const diagOptions = ({ options }: DiagScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/** Whether the scan carries any of these flags or valued options. */
const diagHas = ({ options, flags }: DiagScan, ...names: string[]) => names.some((name) => flags.has(name) || options.has(name));

/** A file name a diagnostic tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
const diagTarget = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && target !== "stdout" && target !== "/dev/null" && target !== "/dev/stdout"
  && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

/** The usable targets among these, in order, each once. */
const diagTargets = (targets: (string | undefined)[]) => [...new Set(targets.filter(diagTarget))];

/** The named output option, under any of its spellings: `-o`, `--output`, `-output`. */
const diagNamed = (scan: DiagScan, ...names: string[]) => [diagOption(scan, ...names)];

/**
 * The diagnostic tools — profilers, tracers, packet capture and load/benchmark reporters: each tool's settings
 * that take a value, and where it writes — its named output, the report it derives, or the default file in the
 * directory it runs in. A form that only reads a recording back (perf report, tshark -r, py-spy dump), prints to
 * stdout, or names its output after a pid, host or timestamp the command does not give writes nothing nameable.
 */
const DIAG_TOOLS: Record<string, DiagSpec> = {
  // System tracers: the trace goes to the named file, the traced program's own output stays its own.
  strace: {
    stopAtOperand: true,
    values: ["output", "attach", "trace", "string-limit", "user", "env", "column", "interruptible", "path", "sortby", "decode-fds", "trace-path", "fault", "inject", "status", "syscall-times", "seccomp-bpf", "kill-on-exit"],
    short: "oepstuEa bIPSX".replace(/ /g, ""),
    writes: (scan) => diagNamed(scan, "o", "output"),
  },
  ltrace: {
    stopAtOperand: true,
    values: ["output", "attach", "library", "config", "debug", "align", "indent", "string-limit", "user", "expr", "where"],
    short: "oplDsuxFeia",
    writes: (scan) => diagNamed(scan, "o", "output"),
  },
  dtrace: {
    values: [],
    short: "osnpcxDUI L X".replace(/ /g, ""),
    writes: (scan) => diagNamed(scan, "o"),
  },
  bpftrace: {
    stopAtOperand: true,
    values: ["output", "pid", "command", "include", "probe-filter", "max-probes", "output-format"],
    short: "opceI",
    writes: (scan) => diagNamed(scan, "o", "output"),
  },
  sysdig: {
    values: [],
    short: "wrpcMnsF",
    writes: (scan) => diagNamed(scan, "w"),
  },
  // perf: recording writes perf.data unless -o names it; stat only writes when -o names a file; reading a
  // recording back (report/script/annotate/top) writes nothing, converting one writes what it names.
  perf: {
    values: ["output", "input", "event", "pid", "tid", "cpu", "delay", "freq", "call-graph", "to-ctf", "to-json", "output-dir", "sort", "field-separator", "percentage", "branch-filter", "filter", "max-stack", "count", "period", "realtime", "switch-output", "switch-output-size", "switch-max-files", "buildid-dir", "mmap-pages", "user", "cgroup", "affinity", "snapshot", "overwrite", "clockid", "timestamp", "threads", "symbol-filter", "dsos", "comms", "threads-filter"],
    short: "oieptcFdCbs",
    writes: (scan) => {
      const sub = scan.operands[0];
      if (sub === "record") return [diagOption(scan, "o", "output") ?? "perf.data"];
      if (sub === "stat") return diagNamed(scan, "o", "output");
      if (sub === "data") return diagOptions(scan, "to-ctf", "to-json");
      if (sub === "archive") return ["perf.data.tar.bz2"];
      return [];
    },
  },
  // trace-cmd: recording and extracting write trace.dat unless -o names it; reporting reads it back.
  "trace-cmd": {
    values: ["output", "input", "plugin", "event", "pid", "buffer-size", "file"],
    short: "oipbe",
    writes: (scan) => {
      const sub = scan.operands[0];
      if (sub === "record" || sub === "extract") return [diagOption(scan, "o", "output") ?? "trace.dat"];
      return [];
    },
  },
  // Valgrind: its log/xml reports are named; the profiling tools drop <tool>.out.<pid> in the directory unless
  // their out-file names it, so the stem is what the guard can name.
  valgrind: {
    stopAtOperand: true,
    values: ["log-file", "xml-file", "callgrind-out-file", "cachegrind-out-file", "massif-out-file", "dhat-out-file", "xtree-memory-file", "tool", "suppressions", "error-limit", "trace-children", "child-silent-after-fork", "vgdb", "vgdb-error", "read-var-info", "track-origins", "leak-check", "show-leak-kinds", "undef-value-errors", "max-stackframe", "main-stacksize", "num-callers", "error-exitcode", "exit-on-first-error", "expensive-definedness-checks", "keep-debuginfo", "show-below-main", "fullpath-after", "ignore-ranges", "free-fill", "malloc-fill", "redzone-size", "alignment", "demangle", "sim-hints", "fair-sched", "kernel-variant", "soname-synonyms", "require-text-symbol", "workaround-gcc296-bugs", "ignore-calloc-zero", "show-mismatched-frees", "ignore-fn", "ignore-object", "partial-loads-ok", "expensive-definedness-checks", "cache-sim", "branch-sim", "cacheuse", "collect-atstart", "compress-strings", "compress-pos", "dump-line", "dump-instr", "dump-bb", "collect-bus", "collect-systime", "collect-jumps", "collect-loads", "collect-stores", "collect-allocs", "separate-callers", "separate-threads", "separate-recs", "skip-plt", "instr-atstart", "zero-before", "time-unit", "pages-as-heap", "depth", "alloc-fn", "mode", "show-top-n", "show", "min-snapshot", "detailed-freq", "max-snapshots", "peak-inaccuracy", "massif-out-file", "threshold", "log-fd", "xml-fd", "input-fd", "trace-fds", "time-stamp", "log-socket", "xml-socket", "trace-socket"],
    writes: (scan) => {
      const tool = diagOption(scan, "tool");
      const named = diagOptions(scan, "log-file", "xml-file", "callgrind-out-file", "cachegrind-out-file", "massif-out-file", "dhat-out-file", "xtree-memory-file");
      const stem = tool !== undefined && /^(?:callgrind|cachegrind|massif|dhat)$/.test(tool)
        && diagOption(scan, `${tool}-out-file`) === undefined ? `${tool}.out` : undefined;
      return [...named, stem];
    },
  },
  // async-profiler: -f names the profile, -o only its format.
  ...Object.fromEntries(["asprof", "profiler.sh"].map((name): [string, DiagSpec] => [name, {
    values: ["file", "format", "event", "duration", "interval", "threads", "all-user", "clock", "signal", "alloc", "lock", "jstackdepth", "cstack", "features", "title", "minwidth", "reverse", "total", "norm", "dot", "from", "to", "include", "exclude", "log", "loglevel", "fdtransfer", "timeout", "chunksize", "chunktime", "loop", "begin", "end", "ttsp", "sched"],
    short: "foedilt",
    writes: (scan) => diagNamed(scan, "f", "file"),
  }])),
  // A heap dump names its file inside the -dump: setting; -histo and -heap only print.
  jmap: {
    short: "F",
    writes: (_scan, args) => args.flatMap((arg) => {
      const match = /^-dump:[^ ]*file=([^,]+)/.exec(arg);
      return match ? [match[1]!] : [];
    }),
  },
  // Flight Recorder through jcmd names its recording filename=…; thread and memory dumps print.
  jcmd: {
    writes: (_scan, args) => {
      if (!args.some((arg) => /^JFR\.(?:start|dump)$/.test(arg))) return [];
      return args.flatMap((arg) => {
        const match = /^filename=(.+)$/.exec(arg);
        return match ? [match[1]!] : [];
      });
    },
  },
  // .NET diagnostics: collect writes the named output; monitor and analyze only read or print. Converting a
  // trace derives the speedscope/chromium name beside it unless --output names it.
  ...Object.fromEntries(["dotnet-trace", "dotnet-dump", "dotnet-gcdump", "dotnet-counters"].map((name): [string, DiagSpec] => [name, {
    values: ["output", "format", "process-id", "name", "providers", "buffersize", "duration", "refresh-interval", "counters", "diagnostic-port", "type", "clrexceptionmessage"],
    short: "opn",
    writes: (scan) => {
      const sub = scan.operands[0];
      if (sub === "collect") return diagNamed(scan, "o", "output");
      if (sub === "convert") {
        const named = diagOption(scan, "o", "output");
        if (named) return [named];
        const input = scan.operands[1];
        const format = diagOption(scan, "format") ?? "speedscope";
        return input !== undefined && diagTarget(input)
          ? [input.replace(/\.[^.]+$/, "") + (format === "chromium" ? ".chromium.json" : ".speedscope.json")]
          : [];
      }
      return [];
    },
  }])),
  // Instruments: recording and exporting write the named trace/report; listing devices writes nothing.
  xctrace: {
    values: ["output", "input", "template", "device", "time-limit", "package", "target-stdin", "target-stdout", "run-name", "instrument", "xpath", "toc", "version"],
    writes: (scan) => {
      const sub = scan.operands[0];
      if (sub === "record" || sub === "export") return diagNamed(scan, "output");
      return [];
    },
  },
  // Nsight: profiling appends its report suffix to the named stem; exporting and stats read a report back,
  // export writing only the file it names.
  nsys: {
    values: ["output", "format", "duration", "delay", "trace", "sample", "cpuctxsw", "backtrace", "export", "stats", "report", "filter", "force-overwrite", "cuda-memory-usage", "gpu-metrics-device", "osrt-threshold", "python-sampling", "wait", "kill", "session", "start-later", "injection-trace"],
    short: "ody",
    writes: (scan) => {
      const sub = scan.operands[0];
      const named = diagOption(scan, "o", "output");
      if (sub === "profile") return named === undefined ? [] : [named.endsWith(".nsys-rep") ? named : `${named}.nsys-rep`];
      if (sub === "export") return diagNamed(scan, "o", "output");
      return [];
    },
  },
  ncu: {
    values: ["output", "export", "set", "section", "metrics", "kernel-name", "launch-count", "launch-skip", "target-processes", "replay-mode", "clock-control", "cache-control", "devices", "page", "csv", "log-file", "config-file", "import", "mode", "profile-from-start"],
    short: "of",
    writes: (scan) => {
      const exported = diagOption(scan, "export");
      if (exported) return [exported];
      const named = diagOption(scan, "o", "output");
      return named === undefined ? [] : [named.endsWith(".ncu-rep") ? named : `${named}.ncu-rep`];
    },
  },
  // VTune spells its long options with one dash: the result directory, and a report file when one is named.
  ...Object.fromEntries(["vtune", "amplxe-cl"].map((name): [string, DiagSpec] => [name, {
    values: ["result-dir", "report-output", "collect", "app-working-dir", "target-pid", "target-process", "duration", "data-limit", "discard-raw-data", "report", "format", "group-by", "filter", "column", "sort-asc", "sort-desc", "limit", "show-as", "search-dir", "source-search-dir", "symbol-search-dir", "knob", "strategy", "user-data-dir", "context-value-list", "custom-collector", "target-duration-type", "resume-after", "pause-after", "start-paused", "mrte-mode", "quiet", "verbose"],
    singleDash: true,
    writes: (scan) => diagOptions(scan, "result-dir", "report-output"),
  }])),
  rocprof: {
    values: ["output-directory", "output-file", "stats", "timestamp", "basenames", "hip-trace", "hsa-trace", "roctx-trace", "sys-trace", "kernel-trace", "obj-tracking", "plugin", "plugin-name", "plugin-version", "plugin-args", "heartbeat", "heartbeat-iterations"],
    short: "od",
    writes: (scan) => diagOptions(scan, "o", "d", "output-directory", "output-file"),
  },
  rocprofv3: {
    values: ["output-directory", "output-file", "output-format", "runtime-trace", "kernel-trace", "memory-copy-trace", "marker-trace", "rccl-trace", "hip-trace", "hsa-trace", "sys-trace", "pmc", "kernel-include-regex", "kernel-exclude-regex", "kernel-iteration-range", "truncate-kernels", "att", "att-target-cu", "att-shader-engine-mask", "att-buffer-size", "att-simd-select", "att-consecutive-kernels", "log-level", "collection-period", "collection-period-unit", "collection-delay", "collection-delay-unit", "collection-interval", "collection-interval-unit"],
    short: "d",
    writes: (scan) => diagOptions(scan, "d", "output-directory", "output-file"),
  },
  "tracy-capture": {
    values: ["address", "port", "output"],
    short: "apo",
    writes: (scan) => diagNamed(scan, "o", "output"),
  },
  // Android and Chrome tracing: recording writes the named trace (simpleperf's perf.data by default).
  simpleperf: {
    values: ["output", "event", "pid", "tid", "duration", "freq", "call-graph", "symfs", "log", "app", "cpu", "group", "exclude-perf", "exclude-pid", "in-app", "trace-offcpu", "clockid", "mmap-pages", "user-buffer-size", "kernel-buffer-size"],
    short: "oep",
    writes: (scan) => scan.operands[0] === "record" ? [diagOption(scan, "o", "output") ?? "perf.data"] : [],
  },
  perfetto: {
    values: ["config", "out", "output", "upload", "query", "query-raw"],
    short: "co",
    writes: (scan) => diagNamed(scan, "o", "out", "output"),
  },
  systrace: {
    values: ["output", "time", "buf-size", "categories", "serial", "cpu-freq", "cpu-load", "disk", "network", "memory", "app", "from-file", "link-assets"],
    short: "otb",
    writes: (scan) => diagNamed(scan, "o", "output"),
  },
  // Sampling profilers for a program: the profile is named, or dropped in the directory under its usual name.
  samply: {
    values: ["output", "rate", "pid", "presymbolicate", "save-only", "unstable-presymbolicate", "address", "port"],
    short: "op",
    writes: (scan) => scan.operands[0] === "record" ? [diagOption(scan, "o", "output") ?? "profile.json.gz"] : [],
  },
  "py-spy": {
    values: ["output", "pid", "format", "duration", "rate", "subprocesses", "gil", "native", "idle", "threads", "full-filenames", "delay"],
    short: "opdfr",
    writes: (scan) => scan.operands[0] === "record" ? [diagOption(scan, "o", "output") ?? "flamegraph.svg"] : [],
  },
  austin: {
    stopAtOperand: true,
    values: ["output", "interval", "pid", "exposure", "timeout", "format"],
    short: "oip",
    writes: (scan) => diagNamed(scan, "o", "output"),
  },
  memray: {
    values: ["output", "format", "split-threshold", "leak", "native", "trace-python-allocators", "follow-fork", "aggregate", "max-memory", "min-memory", "max-allocations", "show-allocations", "duration", "interval"],
    short: "o",
    writes: (scan) => {
      const sub = scan.operands[0];
      if (sub === "run" || sub === "flamegraph" || sub === "table" || sub === "tree") return diagNamed(scan, "o", "output");
      return [];
    },
  },
  pyinstrument: {
    stopAtOperand: true,
    values: ["outfile", "renderer", "interval", "module", "load-prev", "timeline"],
    short: "om",
    writes: (scan) => diagNamed(scan, "o", "outfile"),
  },
  scalene: {
    stopAtOperand: true,
    values: ["outfile", "profile-interval", "cpu-sampling-rate", "allocation-sampling-window", "profile-only", "profile-exclude", "use-virtual-time", "program-path"],
    writes: (scan) => diagNamed(scan, "outfile"),
  },
  cProfile: {
    stopAtOperand: true,
    values: ["sort"],
    short: "os",
    writes: (scan) => diagNamed(scan, "o"),
  },
  // cargo flamegraph drops flamegraph.svg in the directory unless --output names it.
  "cargo-flamegraph": {
    values: ["output", "freq", "min-width", "image-width", "palette", "title", "subtitle", "notes", "deterministic", "encoding", "nameattr", "factor", "countname", "nametype", "colors", "bgcolors", "hash", "reverse", "inverted", "flame-chart", "skip-after", "target", "package", "bin", "example", "test", "bench", "features", "manifest-path", "target-dir", "timings", "message-format", "perfdata", "post-process", "open"],
    short: "oFp",
    writes: (scan) => [diagOption(scan, "o", "output") ?? "flamegraph.svg"],
  },
  // pprof renders only where -output names; -top, -list and the web UI print or serve.
  pprof: {
    values: ["output", "http", "seconds", "nodecount", "nodefraction", "edgefraction", "trim", "drop_negative", "relative_percentages", "unit", "tagroot", "tagignore", "tagshow", "taghide", "focus", "ignore", "hide", "show", "show_from", "symbolize", "buildid", "tools", "call_tree", "source_path", "search_path", "base", "diff_base", "normalize", "mean", "total_delay", "contention", "sample_index", "add_comment", "alloc_space", "alloc_objects", "inuse_space", "inuse_objects", "lines", "functions", "files", "addresses", "source", "disasm", "weblist", "raw", "peek", "text", "top", "traces", "tree", "dot", "pdf", "svg", "png", "gif", "jpg", "proto", "collapsed", "callgrind", "comment", "granularity", "output-format"],
    singleDash: true,
    writes: (scan) => diagNamed(scan, "output"),
  },
  // Packet capture: -w/-O names the capture file; -r/-I reads one back and prints.
  tcpdump: {
    values: [],
    short: "wrisCWGzFyQMEbB",
    writes: (scan) => diagNamed(scan, "w"),
  },
  tshark: {
    values: ["read-file", "write-file", "interface", "capture-filter", "display-filter", "format", "field", "option", "count", "autostop", "ring-buffer", "export-objects", "color-filter", "decode-as", "enable-protocol", "disable-protocol", "enable-heuristic", "disable-heuristic", "read-filter", "separator", "occurrence", "aggregation"],
    short: "wrifYTeoacbCdG",
    writes: (scan) => diagNamed(scan, "w", "write-file"),
  },
  dumpcap: {
    values: ["interface", "write-file", "capture-filter", "count", "autostop", "ring-buffer", "snapshot-length", "linktype", "buffer-size", "monitor-mode", "promiscuous-mode", "update-interval", "capture-comment", "name-resolution"],
    short: "iwfcab syB".replace(/ /g, ""),
    writes: (scan) => diagNamed(scan, "w", "write-file"),
  },
  wireshark: {
    values: ["read-file", "write-file", "interface", "capture-filter", "display-filter", "option", "geometry", "config-profile"],
    short: "wrifYo",
    writes: (scan) => diagNamed(scan, "w", "write-file"),
  },
  ngrep: {
    values: [],
    short: "OIdnW",
    writes: (scan) => diagNamed(scan, "O"),
  },
  // tcpflow writes a file per flow into its output directory, the directory it runs in by default; -c prints instead.
  tcpflow: {
    values: [],
    short: "oribT",
    writes: (scan) => diagHas(scan, "c") ? [] : [diagOption(scan, "o") ?? "."],
  },
  ...Object.fromEntries(["mitmdump", "mitmproxy", "mitmweb"].map((name): [string, DiagSpec] => [name, {
    values: ["save-stream-file", "read-file", "listen-host", "listen-port", "mode", "set", "scripts", "flow-detail", "anticache", "anticomp", "certs", "client-certs", "confdir", "ignore-hosts", "allow-hosts", "tcp-hosts", "upstream-auth", "proxyauth", "showhost", "ssl-insecure", "ssl-version-client", "ssl-version-server", "ciphers-client", "ciphers-server", "key-size", "no-http2", "http2-priority", "websocket", "rawtcp", "add-header", "modify-body", "modify-headers", "map-local", "map-remote", "stickycookie", "stickyauth", "view-filter", "view-order", "console-layout", "console-layout-headers", "web-host", "web-port", "web-open-browser", "save-stream-filter", "server-replay", "server-replay-nopop", "server-replay-use_headers", "server-replay-extra", "client-replay", "rfile", "wfile"],
    short: "wrpsm",
    writes: (scan) => diagNamed(scan, "w", "save-stream-file"),
  }])),
  // LTTng: creating a session with --output names its trace directory; the rest drives a session already made.
  lttng: {
    values: ["output", "group", "name", "session", "channel", "event", "type", "filter", "exclude", "loglevel", "loglevel-only", "probe", "function", "syscall", "userspace-probe", "snapshot", "max-size", "max-files", "subbuf-size", "num-subbuf", "switch-timer", "read-timer", "output-format", "list-options", "enable-channel", "disable-channel", "enable-event", "disable-event", "add-context", "track-pid", "track-vpid", "track-vtid", "track-vuid", "track-vgid", "track-uid", "track-gid", "track-tid"],
    short: "og",
    writes: (scan) => scan.operands[0] === "create" ? diagNamed(scan, "o", "output") : [],
  },
  // Benchmark and load reporters: every export/report file the command names, and no other.
  hyperfine: {
    values: ["export-json", "export-markdown", "export-csv", "export-asciidoc", "warmup", "runs", "min-runs", "max-runs", "prepare", "setup", "cleanup", "parameter-scan", "parameter-step-size", "parameter-list", "style", "shell", "time-unit", "reference", "reference-name", "sort", "output", "input", "conclude", "command-name", "show-all"],
    short: "wrS",
    writes: (scan) => [...diagOptions(scan, "export-json", "export-markdown", "export-csv", "export-asciidoc"),
      ...diagOptions(scan, "output").filter((value) => !/^(?:null|pipe|inherit)$/.test(value))],
  },
  k6: {
    values: ["summary-export", "console-output", "out", "archive-out", "vus", "duration", "iterations", "stage", "env", "tag", "system-tags", "summary-trend-stats", "summary-time-unit", "log-output", "log-format", "address", "batch", "batch-per-host", "rps", "max-redirects", "user-agent", "http-debug", "compatibility-mode", "setup-timeout", "teardown-timeout", "graceful-stop", "graceful-ramp-down", "execution-segment", "execution-segment-sequence", "config", "type", "upload-only", "project-id", "name", "token", "cloud", "local-ips", "blacklist-ip", "block-hostnames", "hosts", "dns", "tls-auth", "tls-cipher-suites", "tls-version", "tls-keylog", "min-iteration-duration"],
    short: "oOudv",
    writes: (scan) => {
      const sub = scan.operands[0];
      if (sub === "inspect" || sub === "version" || sub === "help") return [];
      const streamed = diagOptions(scan, "o", "out")
        .flatMap((value) => {
          const match = /^(?:json|csv)=(.+)$/.exec(value);
          return match ? [match[1]!] : [];
        });
      return [...diagOptions(scan, "summary-export", "console-output", "O", "archive-out"), ...streamed];
    },
  },
  locust: {
    values: ["csv", "html", "logfile", "host", "users", "spawn-rate", "run-time", "locustfile", "config", "tags", "exclude-tags", "master-host", "master-port", "master-bind-host", "master-bind-port", "expect-workers", "expect-workers-max-wait", "web-host", "web-port", "web-login", "tls-cert", "tls-key", "class-picker", "step-users", "step-time", "loglevel", "autoquit", "stop-timeout", "processes", "show-task-ratio-json", "exit-code-on-error", "s3-bucket", "s3-region", "s3-prefix"],
    short: "Hurtf",
    writes: (scan) => diagOptions(scan, "csv", "html", "logfile"),
  },
  // vegeta spells its long options with one dash; attack, report and encode write the named output, plot prints.
  vegeta: {
    values: ["output", "targets", "rate", "duration", "format", "name", "body", "header", "cert", "key", "root-certs", "timeout", "workers", "max-workers", "connections", "keepalive", "insecure", "http2", "redirects", "chunked", "laddr", "every", "type", "buckets", "title", "threshold", "width", "height"],
    singleDash: true,
    writes: (scan) => {
      const sub = scan.operands[0];
      if (sub === "attack" || sub === "report" || sub === "encode") return diagNamed(scan, "output");
      return [];
    },
  },
  artillery: {
    values: ["output", "environment", "config", "payload", "variables", "overrides", "count", "period", "target", "insecure", "quiet", "dotenv", "solo", "tags", "platform", "key", "record", "name", "note", "tags", "with-node-options"],
    short: "oecp",
    writes: (scan) => scan.operands[0] === "run" ? diagNamed(scan, "o", "output") : [],
  },
  lighthouse: {
    values: ["output-path", "output", "chrome-flags", "preset", "only-categories", "only-audits", "skip-audits", "form-factor", "screen-emulation", "emulated-form-factor", "throttling-method", "throttling", "extra-headers", "precomputed-lantern-data", "lantern-data-output-path", "gather-mode", "audit-mode", "config-path", "plugins", "budget-path", "locale", "blocked-url-patterns", "disable-storage-reset", "max-wait-for-load", "port", "hostname", "channel", "log-level", "collect", "audit"],
    writes: (scan) => diagOptions(scan, "output-path", "lantern-data-output-path"),
  },
  // JMeter: -l names the results, -e -o the dashboard directory, -j its log; the plan itself is only read.
  jmeter: {
    values: [],
    short: "l o j t q p J G L S R h E".replace(/ /g, ""),
    writes: (scan) => diagOptions(scan, "l", "o", "j"),
  },
  gatling: {
    values: ["results-folder", "simulation", "binaries-folder", "simulations-folder", "resources-folder", "reports-only", "run-description", "mute", "launcher", "build-tool-version", "fail-on-error", "no-reports", "write-only", "keep-only"],
    short: "s",
    writes: (scan, args) => {
      const named = diagOptions(scan, "results-folder", "reports-only");
      for (let at = 0; at < args.length; at++) {
        if (/^-(?:rf|ro)$/.test(args[at]!) && args[at + 1] !== undefined) named.push(args[at + 1]!);
        const attached = /^-(?:rf|ro)=(.+)$/.exec(args[at]!);
        if (attached) named.push(attached[1]!);
      }
      return named;
    },
  },
  // sitespeed.io drops its result tree in sitespeed-result unless --outputFolder names it.
  ...Object.fromEntries(["sitespeed.io", "sitespeed"].map((name): [string, DiagSpec] => [name, {
    values: ["outputFolder", "resultBaseURL", "browsertime.browser", "browsertime.iterations", "browsertime.connectivity.profile", "browsertime.viewPort", "browsertime.spa", "browsertime.screenshot", "browsertime.screenshotType", "browsertime.video", "browsertime.visualMetrics", "browsertime.chrome.args", "browsertime.firefox.args", "browsertime.pageLoadStrategy", "browsertime.script", "browsertime.preScript", "browsertime.postScript", "browsertime.userAgent", "browsertime.block", "browsertime.cookie", "browsertime.requestheader", "browsertime.basicAuth", "browsertime.cacheClearRaw", "browsertime.debug", "browsertime.headless", "browsertime.xvfb", "browsertime.docker", "browsertime.connectivity.engine", "browsertime.connectivity.down", "browsertime.connectivity.up", "browsertime.connectivity.rtt", "browsertime.connectivity.hop", "browsertime.timeouts.pageLoad", "browsertime.timeouts.script", "browsertime.timeouts.pageCompleteCheck", "metrics.list", "metrics.filter", "metrics.filterList", "html.showAllWaterfallSummary", "html.pageSummaryBoxes", "html.logDownloadLink", "summary", "summary-detail", "budget", "budget.configPath", "budget.output", "influxdb.host", "influxdb.port", "influxdb.database", "influxdb.username", "influxdb.password", "graphite.host", "graphite.port", "graphite.namespace", "graphite.httpPort", "s3.key", "s3.secret", "s3.bucketname", "s3.region", "s3.path", "gcs.key", "gcs.bucket", "gcs.path", "azure.key", "azure.container", "azure.path", "scp.host", "scp.username", "scp.password", "scp.port", "scp.path", "rsync.host", "rsync.username", "rsync.port", "rsync.path", "config", "plugins.load", "plugins.list", "plugins.remove", "mobile", "firstParty", "thirdParty", "utc", "gzipHAR", "storeHAR", "html", "open", "verbose", "debug", "silent", "help"],
    short: "n",
    writes: (scan) => [diagOption(scan, "outputFolder") ?? "sitespeed-result"],
  }])),
  // ApacheBench: the gnuplot and CSV reports are named; the summary itself prints.
  ab: {
    values: [],
    short: "genc tpTHACXyZ".replace(/ /g, ""),
    writes: (scan) => diagOptions(scan, "g", "e"),
  },
};

/** The files a diagnostic tool in this segment writes, if it is one: help and version forms write nothing. */
function diagWrites(words: string[]): (string | undefined)[] {
  const [verb, ...args] = diagCommand(words);
  const spec = verb !== undefined && Object.hasOwn(DIAG_TOOLS, verb) ? DIAG_TOOLS[verb]! : undefined;
  if (!spec) return [];
  const scan = diagScan(args, spec);
  if (diagHas(scan, "help", "version")) return [];
  return diagTargets(spec.writes(scan, args));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a profiler, tracer, packet capture or benchmark reporter writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...diagWrites(words)]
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
