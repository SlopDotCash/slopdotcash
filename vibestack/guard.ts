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

/** One simple command of a shell line: its words with quotes taken off, where it runs, the files its redirections write, and any heredoc or here-string bodies fed to it on stdin. */
export interface Segment { words: string[]; dir: string; writes: string[]; stdin?: string[] }

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, words: string[] = [], writes: string[] = [], stdin: string[] = [], word = "", quoted = false, redirect = false, stdinNext = false;
  const heredocs: { tag: string; segment: number }[] = [];
  const subshells: string[] = [];
  const endWord = () => {
    if (word !== "" || quoted) {
      if (stdinNext) { stdin.push(word); stdinNext = false; }
      else if (redirect) { writes.push(word); redirect = false; } else words.push(word);
    }
    word = ""; quoted = false;
  };
  const endSegment = () => {
    endWord();
    words = simple(words);
    if (words.length || writes.length || stdin.length) out.push({ words, dir, writes, ...(stdin.length ? { stdin } : {}) });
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
    words = []; writes = []; stdin = []; stdinNext = false;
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
    if (c === "<" && command[i + 1] === "<" && command[i + 2] === "<") {
      endWord();
      stdinNext = true;
      i += 2;
      continue;
    }
    if (c === "<" && command[i + 1] === "<" && command[i + 2] !== "<") {
      endWord();
      const tag = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(command.slice(i));
      if (tag) { heredocs.push({ tag: tag[2]!, segment: out.length }); i += tag[0].length - 1; }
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
        for (const { tag, segment } of heredocs.splice(0)) {
          const end = endOfHeredoc(command, i + 1, tag);
          const raw = command.slice(i + 1, end);
          const lastLine = raw.lastIndexOf("\n");
          const body = (lastLine === -1 ? raw : raw.slice(lastLine + 1)).replace(/^\t+/, "") === tag
            ? raw.slice(0, lastLine === -1 ? 0 : lastLine) : raw;
          if (out[segment]) (out[segment].stdin ??= []).push(body);
          i = end;
        }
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

/**
 * Interpreter code-string payloads: `python3 -c "open('spec/lock.json','w')"`, `node -e "fs.writeFileSync('gen/f','')"`,
 * a heredoc or here-string fed to an interpreter with no script, and the same shape in ruby, perl, php, lua, R, julia,
 * awk, groovy, scala, tcl and powershell. The shell reader sees one quoted word, so without this the files such a payload
 * writes or deletes are invisible to the owned/evidence/test checks that redirects, `tee`, `sed -i` and `rm` go through.
 * One table names each interpreter, the flags that carry its code and the flags whose value is not code; one literal-path
 * reader then judges every payload: only paths the code itself names (a literal, a variable bound to one earlier in the
 * payload, a join/concatenation/interpolation of those, or an element of a literal list it iterates) count. A path built
 * from input, the environment (other than HOME) or an unknown call is left alone, a read mode is not a write, and a
 * payload that delegates to a shell (`os.system`, `execSync`, `bash -c`) is not unfolded here.
 */
type Lang = "python" | "js" | "ruby" | "perl" | "php" | "lua" | "r" | "julia" | "awk" | "jvm" | "tcl" | "powershell";

interface Interpreter {
  names: RegExp;
  lang: Lang;
  /** Flags whose next word (or `=value`, or attached rest) is code. */
  code: string[];
  /** Short letters that may cluster before a code flag: `python3 -Ic`, `perl -we`. */
  cluster: string;
  /** Flags whose next word is a value, never code or a script. */
  values: Set<string>;
  /** How repeated code flags combine. */
  repeat: "concat" | "last" | "first";
  /** Whether a heredoc/here-string with no script operand is code (awk's stdin is its input, so not there). */
  stdin: boolean;
  /** The first operand is the program itself (awk), not a script file. */
  operandProgram?: boolean;
}

const INTERPRETERS: Interpreter[] = [
  { names: /^(?:python\d*(?:\.\d+)?|pypy\d*|micropython|ipython)$/, lang: "python", code: ["-c"], cluster: "bBdEiIOqsSuvx", values: new Set(["-W", "-X", "--check-hash-based-pycs"]), repeat: "first", stdin: true },
  { names: /^(?:node|nodejs|bun)$/, lang: "js", code: ["-e", "--eval", "-p", "--print"], cluster: "", values: new Set(["-r", "--require", "--import", "--loader", "--experimental-loader", "--input-type", "-C", "--conditions", "--max-old-space-size", "--stack-size", "--title", "--env-file", "--preload"]), repeat: "last", stdin: true },
  { names: /^deno$/, lang: "js", code: [], cluster: "", values: new Set(["--ext", "--config", "-c", "--import-map", "--lock"]), repeat: "first", stdin: false },
  { names: /^(?:ruby|jruby|rbx|mruby)$/, lang: "ruby", code: ["-e"], cluster: "abclnpswW", values: new Set(["-I", "-r", "-C", "-E", "--encoding", "--disable", "--enable", "-x", "--external-encoding", "--internal-encoding"]), repeat: "concat", stdin: true },
  { names: /^perl\d*(?:\.\d+)?$/, lang: "perl", code: ["-e", "-E"], cluster: "abclnpswW", values: new Set(["-M", "-m", "-I", "-F", "-x", "-D"]), repeat: "concat", stdin: true },
  { names: /^php\d*(?:\.\d+)?$/, lang: "php", code: ["-r", "-R", "-B", "-F", "--run"], cluster: "", values: new Set(["-d", "-c", "-z", "--define", "--php-ini"]), repeat: "first", stdin: true },
  { names: /^(?:lua\d*(?:\.\d+)?|luajit)$/, lang: "lua", code: ["-e"], cluster: "iv", values: new Set(["-l"]), repeat: "concat", stdin: true },
  { names: /^Rscript$/, lang: "r", code: ["-e"], cluster: "", values: new Set(["-f", "--file", "--default-packages", "--encoding"]), repeat: "concat", stdin: false },
  { names: /^julia$/, lang: "julia", code: ["-e", "--eval"], cluster: "", values: new Set(["-L", "--load", "-J", "--sysimage", "--project", "-t", "--threads", "-p", "--procs", "--startup-file", "--compiled-modules", "--depwarn", "--check-bounds", "--color", "--history-file"]), repeat: "concat", stdin: true },
  { names: /^(?:awk|gawk|mawk|nawk|busybox-awk)$/, lang: "awk", code: ["-e", "--source"], cluster: "", values: new Set(["-F", "-v", "-f", "--file", "--field-separator", "--assign", "--exec", "-W"]), repeat: "concat", stdin: false, operandProgram: true },
  { names: /^(?:groovy|scala|kotlin|kscript)$/, lang: "jvm", code: ["-e", "--eval"], cluster: "", values: new Set(["-cp", "-classpath", "--classpath", "-D", "--script", "-I"]), repeat: "concat", stdin: false },
  { names: /^(?:tclsh|expect|wish)$/, lang: "tcl", code: ["-c"], cluster: "", values: new Set(["-f"]), repeat: "concat", stdin: true },
  { names: /^(?:pwsh|powershell)$/, lang: "powershell", code: ["-Command", "-c", "-EncodedCommand", "-enc", "-e"], cluster: "", values: new Set(["-File", "-f", "-ExecutionPolicy", "-WorkingDirectory", "-WindowStyle", "-OutputFormat", "-InputFormat"]), repeat: "first", stdin: false },
];

/** The code an interpreter segment runs, if it runs code named on the command line or fed on stdin. */
function payloadCode(words: string[], stdin: string[]): { lang: Lang; code: string } | undefined {
  const verb = (words[0] ?? "").replace(/\.(?:exe|bat|cmd)$/i, "");
  const entry = INTERPRETERS.find(({ names }) => names.test(verb));
  if (!entry) return undefined;
  const args = words.slice(1);
  // `deno eval [flags] code` and `deno run -` (stdin) are deno's two code-string forms.
  if (verb === "deno") {
    if (args[0] === "eval") {
      for (let at = 1; at < args.length; at++) {
        if (args[at] === "--") return args[at + 1] === undefined ? undefined : { lang: "js", code: args[at + 1]! };
        if (args[at]!.startsWith("-")) { if (!args[at]!.includes("=") && entry.values.has(args[at]!)) at++; continue; }
        return { lang: "js", code: args[at]! };
      }
      return undefined;
    }
    if ((args[0] === "run" || args[0] === "repl") && stdin.length && !args.some((arg) => !arg.startsWith("-") && arg !== "run" && arg !== "repl" && arg !== "-")) return { lang: "js", code: stdin.join("\n") };
    return undefined;
  }
  const codes: string[] = [];
  let script = false, programFile = false, encoded = false;
  for (let at = 0; at < args.length; at++) {
    const arg = args[at]!;
    if (arg === "--") {
      const next = args[at + 1];
      if (entry.operandProgram && next !== undefined && !codes.length && !programFile) codes.push(next);
      else if (next !== undefined && next !== "-") script = true;
      break;
    }
    if (arg === "-") { script = false; continue; }
    if (!arg.startsWith("-") || arg === "-") {
      if (entry.operandProgram && !codes.length && !programFile) { codes.push(arg); continue; }
      script = true;
      break;
    }
    const eq = arg.indexOf("=");
    const flag = eq === -1 ? arg : arg.slice(0, eq);
    // PowerShell flag names are case-insensitive, and -Command/-c takes every remaining word as
    // the command. Read both that and -EncodedCommand before the generic and clustered branches,
    // which would otherwise capture one word ("Remove-Item") or the flag's tail ("ommand").
    if (entry.lang === "powershell" && /^-(?:command|c)$/i.test(flag)) {
      codes.push([eq === -1 ? undefined : arg.slice(eq + 1), ...args.slice(at + 1)].filter((word) => word !== undefined).join(" "));
      break;
    }
    if (entry.lang === "powershell" && /^-(?:encodedcommand|enc|e)$/i.test(flag)) {
      const code = eq === -1 ? args[++at] : arg.slice(eq + 1);
      if (code !== undefined) { codes.push(code); encoded = true; }
      break;
    }
    if (entry.code.includes(flag)) {
      const code = eq === -1 ? args[++at] : arg.slice(eq + 1);
      if (code !== undefined) codes.push(code);
      if (entry.repeat === "first") break;
      continue;
    }
    // A short code flag with its code attached (`python3 -cprint(1)`, `perl -e'...'`) or clustered (`perl -we '...'`).
    const short = entry.code.filter((candidate) => /^-[A-Za-z]$/.test(candidate));
    const clustered = short.length && /^-[A-Za-z]+/.test(arg)
      ? new RegExp(`^-([${entry.cluster}]*)([${short.map((candidate) => candidate[1]).join("")}])(.*)$`).exec(arg)
      : undefined;
    if (clustered && (clustered[3] !== "" || entry.cluster.includes(clustered[1]!.at(-1) ?? " ") || clustered[1] === "")) {
      const code = clustered[3] !== "" ? clustered[3]! : args[++at];
      if (code !== undefined) codes.push(code);
      if (entry.repeat === "first") break;
      continue;
    }
    if (entry.values.has(flag)) {
      if (flag === "-f" || flag === "--file" || flag === "--exec") programFile = true;
      if (eq === -1) at++;
      continue;
    }
    if (entry.lang === "python") {
      if (arg === "-m" || arg.startsWith("-m")) { script = true; break; }
    }
    // Any other flag: `--flag=value` carries its value; a bare flag is taken to carry none, so a following
    // operand is still read as the script/program rather than swallowed.
  }
  if (codes.length) {
    const code = entry.repeat === "last" ? codes.at(-1)! : codes.join("\n");
    // PowerShell's -EncodedCommand is base64 UTF-16LE code, named on the command line like any other payload.
    if (entry.lang === "powershell" && encoded) {
      try { return { lang: entry.lang, code: Buffer.from(code, "base64").toString("utf16le") }; } catch { return undefined; }
    }
    return { lang: entry.lang, code };
  }
  if (!script && !programFile && entry.stdin && stdin.length) return { lang: entry.lang, code: stdin.join("\n") };
  // `Rscript -` reads its script from stdin; bare `Rscript` with a heredoc does not run it as a script file here.
  if (entry.lang === "r" && args.includes("-") && stdin.length) return { lang: entry.lang, code: stdin.join("\n") };
  return undefined;
}

/** A value the payload names: one or more literal paths, or a literal list of them. */
interface Named { values: string[]; list?: boolean; end: number }
type Env = Map<string, { values: string[]; list?: boolean }>;

const cap = (values: string[]) => [...new Set(values)].slice(0, 64);
const cross = (left: string[], right: string[], join: (a: string, b: string) => string) => cap(left.flatMap((a) => right.map((b) => join(a, b))));

/** Where strings and comments sit in a payload, so a call named inside one is not read as a call. */
function maskedCode(code: string, lang: Lang): string {
  const chars = [...code];
  const blank = (from: number, to: number) => { for (let i = from; i < Math.min(to, chars.length); i++) if (chars[i] !== "\n") chars[i] = " "; };
  for (let i = 0; i < code.length; i++) {
    const rest = code.slice(i);
    // Heredocs inside ruby/perl/php payloads: the body is a string, not code.
    if ((lang === "ruby" || lang === "perl" || lang === "php") && rest.startsWith("<<")) {
      const tag = /^<<[-~]?\s*(['"]?)([A-Za-z_]\w*)\1/.exec(rest);
      if (tag && (lang === "php" || tag[1] !== "" || /^<<[-~]/.test(rest))) {
        const bodyAt = code.indexOf("\n", i);
        if (bodyAt !== -1) { const end = endOfHeredoc(code, bodyAt + 1, tag[2]!); blank(i, end); i = end; continue; }
      }
    }
    if ((lang === "python" || lang === "ruby" || lang === "perl" || lang === "r" || lang === "julia" || lang === "awk" || lang === "tcl" || lang === "powershell" || lang === "php") && code[i] === "#") {
      const eol = code.indexOf("\n", i); blank(i, eol === -1 ? code.length : eol); i = eol === -1 ? code.length : eol; continue;
    }
    if (lang === "ruby" && /^=begin\b/.test(rest) && (i === 0 || code[i - 1] === "\n")) {
      const end = code.indexOf("\n=end", i); const stop = end === -1 ? code.length : code.indexOf("\n", end + 1); blank(i, stop === -1 ? code.length : stop); i = stop === -1 ? code.length : stop; continue;
    }
    if (lang === "lua" && rest.startsWith("--")) {
      const long = /^--\[(=*)\[/.exec(rest);
      if (long) { const close = code.indexOf(`]${long[1]}]`, i + long[0].length); const stop = close === -1 ? code.length : close + long[1]!.length + 2; blank(i, stop); i = stop - 1; continue; }
      const eol = code.indexOf("\n", i); blank(i, eol === -1 ? code.length : eol); i = eol === -1 ? code.length : eol; continue;
    }
    if ((lang === "js" || lang === "php" || lang === "jvm") && rest.startsWith("//")) {
      const eol = code.indexOf("\n", i); blank(i, eol === -1 ? code.length : eol); i = eol === -1 ? code.length : eol; continue;
    }
    if ((lang === "js" || lang === "php" || lang === "jvm" || lang === "julia") && rest.startsWith("/*")) {
      const close = code.indexOf("*/", i + 2); const stop = close === -1 ? code.length : close + 2; blank(i, stop); i = stop - 1; continue;
    }
    if (lang === "julia" && rest.startsWith("#=")) {
      const close = code.indexOf("=#", i + 2); const stop = close === -1 ? code.length : close + 2; blank(i, stop); i = stop - 1; continue;
    }
    const string = stringSpan(code, i, lang);
    if (string) { blank(i, string); i = string - 1; continue; }
    // A regex literal where a value is expected, so a call named in its pattern is not a call.
    if ((lang === "js" || lang === "ruby" || lang === "jvm") && code[i] === "/" && /[(,=:[!&|?{};+\-*%<>~^]|\breturn\s*$/.test(code.slice(Math.max(0, i - 12), i).trimEnd() || "(")) {
      let j = i + 1, inClass = false;
      for (; j < code.length && code[j] !== "\n"; j++) {
        if (code[j] === "\\") j++;
        else if (code[j] === "[") inClass = true;
        else if (code[j] === "]") inClass = false;
        else if (code[j] === "/" && !inClass) break;
      }
      if (code[j] === "/") { blank(i, j + 1); i = j; continue; }
    }
  }
  return chars.join("");
}

/** The end of the string literal starting at `i`, or undefined when none starts there. */
function stringSpan(code: string, i: number, lang: Lang): number | undefined {
  const rest = code.slice(i);
  const quoted = (quote: string, from: number) => {
    for (let j = from; j < code.length; j++) {
      if (code[j] === "\\") { j++; continue; }
      if (quote === "`" && code[j] === "$" && code[j + 1] === "{") { j = matching(code, j + 1, "{", "}"); continue; }
      if (code.startsWith(quote, j)) return j + quote.length;
      if (quote.length === 1 && code[j] === "\n" && lang !== "tcl") return j;
    }
    return code.length;
  };
  // Prefixed strings: python r''/f''/rb'', julia raw"", scala s""/f"", R raw"( )".
  const prefix = /^(?:[rbfuRBFU]{1,2}|raw|s|f)(?=['"])/.exec(rest);
  if (prefix && (lang === "python" || lang === "julia" || lang === "jvm" || lang === "r")) {
    const at = i + prefix[0].length;
    if (lang === "r" && prefix[0] === "raw") {
      const open = /^["']([(\[{<])/.exec(code.slice(at));
      if (open) { const close = { "(": ")", "[": "]", "{": "}", "<": ">" }[open[1]!]!; const end = code.indexOf(`${close}${code[at]}`, at + 2); return end === -1 ? code.length : end + 2; }
    }
    const triple = code.startsWith(code[at]!.repeat(3), at) ? code[at]!.repeat(3) : code[at]!;
    return quoted(triple, at + triple.length);
  }
  // ruby/perl %q, %Q, %w, %W and perl q/qq/qw with a bracket or punctuation delimiter.
  const percent = /^(?:%[qQwW]|q[qw]?)(?=[(\[{<|!#\/])/.exec(rest);
  if (percent && (lang === "ruby" || lang === "perl")) {
    const open = rest[percent[0].length]!;
    const close = ({ "(": ")", "[": "]", "{": "}", "<": ">" } as Record<string, string>)[open] ?? open;
    let depth = 0;
    for (let j = i + percent[0].length; j < code.length; j++) {
      if (code[j] === "\\") { j++; continue; }
      if (code[j] === open && open !== close) depth++;
      else if (code[j] === close && --depth === 0) return j + 1;
    }
    return code.length;
  }
  if (lang === "lua") {
    const long = /^\[(=*)\[/.exec(rest);
    if (long) { const close = code.indexOf(`]${long[1]}]`, i + long[0].length); return close === -1 ? code.length : close + long[1]!.length + 2; }
  }
  const c = code[i]!;
  if (c === "'" || c === '"' || (c === "`" && (lang === "js" || lang === "ruby" || lang === "perl" || lang === "php" || lang === "jvm"))) {
    if (lang === "awk" && c === "'") return undefined;
    if (lang === "julia" && c === "'") return quoted(c, i + 1);
    const triple = (lang === "python" || lang === "julia" || lang === "jvm") && code.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
    return quoted(triple, i + triple.length);
  }
  return undefined;
}

/** Where the bracket opening at `i` closes in masked code (strings and comments already blank). */
function matching(code: string, i: number, open: string, close: string): number {
  let depth = 0;
  for (let j = i; j < code.length; j++) {
    if (code[j] === open) depth++;
    else if (code[j] === close && --depth === 0) return j;
  }
  return code.length - 1;
}

/** The top-level comma-separated arguments of the call whose `(` is at `open`, read on masked code. */
function callArgs(masked: string, open: number, original: string = masked): { args: { start: number; end: number }[]; end: number } {
  const args: { start: number; end: number }[] = [];
  let depth = 0, start = open + 1;
  for (let j = open; j < masked.length; j++) {
    const c = masked[j]!;
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) {
      if (--depth === 0) { if (original.slice(start, j).trim() !== "" || args.length) args.push({ start, end: j }); return { args, end: j }; }
    } else if (c === "," && depth === 1) { args.push({ start, end: j }); start = j + 1; }
  }
  return { args, end: masked.length };
}

const skipSpace = (code: string, at: number) => { while (at < code.length && /\s/.test(code[at]!)) at++; return at; };

/** A string literal's named values, with interpolation of variables the payload itself bound. */
function stringValues(code: string, at: number, lang: Lang, env: Env): Named | undefined {
  const end = stringSpan(code, at, lang);
  if (end === undefined) return undefined;
  let body = code.slice(at, end);
  let interpolate = false, raw = false, wordList = false;
  const prefix = /^(?:([rbfuRBFU]{1,2}|raw|s|f)(?=['"]))/.exec(body);
  if (prefix && (lang === "python" || lang === "julia" || lang === "jvm" || lang === "r")) {
    raw = /r/i.test(prefix[1]!);
    interpolate = /f/i.test(prefix[1]!) || prefix[1] === "s";
    body = body.slice(prefix[0].length);
    if (lang === "r" && prefix[1] === "raw") return { values: [body.slice(2, -2)], end };
  }
  const percent = /^(%[qQwW]|q[qw]?)([(\[{<|!#\/])/.exec(body);
  if (percent && (lang === "ruby" || lang === "perl")) {
    interpolate = /%[QW]|qq|qw/.test(percent[1]!);
    wordList = /%[wW]|qw/.test(percent[1]!);
    body = body.slice(percent[0].length, -1);
    if (wordList) return { values: cap(body.split(/\s+/).filter(Boolean)), list: true, end };
    return interpolate ? interpolated(body, lang, env, end) : { values: [unescape(body, lang, false)], end };
  }
  if (lang === "lua" && /^\[=*\[/.test(body)) return { values: [body.replace(/^\[=*\[/, "").replace(/\]=*\]$/, "")], end };
  const quote = body.startsWith('"""') || body.startsWith("'''") ? body.slice(0, 3) : body[0]!;
  const inner = body.slice(quote.length, body.endsWith(quote) && body.length > quote.length ? -quote.length : undefined);
  if (quote === "`" && lang !== "js") return undefined; // a command's output, not a named path
  interpolate = interpolate || quote === "`" || (quote === '"' && (lang === "ruby" || lang === "perl" || lang === "php" || lang === "julia" || lang === "jvm" || lang === "tcl" || lang === "powershell"));
  if (!interpolate) return { values: [raw ? inner : unescape(inner, lang, quote === "'")], end };
  return interpolated(inner, lang, env, end, raw);
}

function unescape(body: string, lang: Lang, single: boolean): string {
  if (single && (lang === "php" || lang === "ruby" || lang === "perl")) return body.replace(/\\([\\'])/g, "$1");
  return body.replace(/\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|.)/gs, (_whole, esc: string) => {
    if (esc.startsWith("x")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    if (esc.startsWith("u{")) return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
    if (esc.startsWith("u")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    return { n: "\n", t: "\t", r: "\r", "0": "\0", a: "\x07", b: "\b", f: "\f", v: "\v", e: "\x1b", s: " " }[esc] ?? esc;
  });
}

/** Literal text with `$name`, `${name}`, `#{name}`, `{name}` and `$(name)` holes filled from bound variables. */
function interpolated(body: string, lang: Lang, env: Env, end: number, raw = false): Named | undefined {
  let values = [""];
  let at = 0;
  const hole = /\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)|#\{([A-Za-z_]\w*)\}|\$\(([A-Za-z_]\w*)\)|\{([A-Za-z_]\w*)\}|\{\}|\{\{/g;
  let match: RegExpExecArray | null;
  while ((match = hole.exec(body))) {
    const literal = body.slice(at, match.index);
    values = values.map((value) => value + (raw ? literal : unescape(literal, lang, false)));
    if (match[0] === "{{") { values = values.map((value) => value + "{"); at = match.index + 2; continue; }
    if (match[0] === "{}") return undefined; // a format hole filled by an argument, not a bound name
    const name = match.slice(1).find(Boolean)!;
    const bound = env.get(name);
    if (!bound || bound.list) return undefined;
    values = cross(values, bound.values, (a, b) => a + b);
    at = match.index + match[0].length;
  }
  const tail = body.slice(at);
  return { values: cap(values.map((value) => value + (raw ? tail : unescape(tail, lang, false)))), end };
}

/**
 * The literal path(s) an expression names: a string, a bound variable, a join/concatenation/interpolation of those,
 * `Path(...)`/`Paths.get(...)` and friends, HOME, the working directory, or a literal list of paths.
 */
function namedPath(code: string, masked: string, at: number, lang: Lang, env: Env, depth = 0): Named | undefined {
  if (depth > 8) return undefined;
  at = skipSpace(code, at);
  // A named argument (`file=...`, `con = ...`, `path: ...`) names its value.
  const named = /^(?:[A-Za-z_]\w*|\$[A-Za-z_]\w*)\s*(?:=(?![=>])|:(?![=:]))\s*/.exec(code.slice(at));
  if (named && depth === 0 && !/^(?:https?|file):/.test(code.slice(at))) at += named[0].length;
  let primary: Named | undefined;
  const rest = code.slice(at);
  const string = stringValues(code, at, lang, env);
  if (string) primary = string;
  else if (code[at] === "(" || code[at] === "[" || (code[at] === "{" && (lang === "lua" || lang === "julia"))) {
    const open = code[at]!;
    const closeAt = matching(masked, at, open, { "(": ")", "[": "]", "{": "}" }[open]!);
    const inner = callArgs(masked, at, code).args;
    if (open === "(" && inner.length <= 1) {
      primary = inner.length ? namedPath(code, masked, inner[0]!.start, lang, env, depth + 1) : undefined;
      if (primary && lang === "awk" && !primary.list) {
        for (;;) {
          const nextAt = skipSpace(code, primary.end);
          if (nextAt >= closeAt) break;
          const next = namedPath(code, masked, nextAt, lang, env, depth + 1);
          if (!next || next.list) break;
          primary = { values: cross(primary.values, next.values, (a, b) => a + b), end: next.end };
        }
      }
      if (primary) primary = { ...primary, end: closeAt + 1 };
    } else {
      const values: string[] = [];
      for (const arg of inner) {
        const item = namedPath(code, masked, arg.start, lang, env, depth + 1);
        if (!item || item.list) return undefined;
        values.push(...item.values);
      }
      primary = { values: cap(values), list: true, end: closeAt + 1 };
    }
  } else {
    const ident = /^(\$|@|%)?([A-Za-z_]\w*)/.exec(rest);
    if (!ident) return undefined;
    const name = ident[2]!;
    let cursor = at + ident[0].length;
    // A dotted chain: a module call, HOME, the working directory, or a method on a bound path.
    const chain: string[] = [name];
    for (;;) {
      const step = /^\s*(?:\.|::|->)\s*([A-Za-z_]\w*)/.exec(code.slice(cursor));
      if (!step || (lang === "php" || lang === "perl") && code[cursor] === "." && !/^\s*\.\s*[A-Za-z_]/.test(code.slice(cursor))) break;
      if ((lang === "php" || lang === "perl") && step[0].includes(".") && chain.length === 1 && !env.has(name)) break;
      chain.push(step[1]!);
      cursor += step[0].length;
    }
    const dotted = chain.join(".");
    if (code[skipSpace(code, cursor)] === "(") {
      const open = skipSpace(code, cursor);
      const { args, end } = callArgs(masked, open, code);
      const argValues = (index: number) => args[index] ? namedPath(code, masked, args[index]!.start, lang, env, depth + 1) : undefined;
      const allArgs = () => {
        const values: string[] = [];
        for (const arg of args) { const item = namedPath(code, masked, arg.start, lang, env, depth + 1); if (!item || item.list) return undefined; values.push(...item.values); }
        return values;
      };
      const joins = ["os.path.join", "path.join", "path.resolve", "File.join", "joinpath", "file.path", "Paths.get", "Path.of", "pathlib.Path", "Path", "PurePath", "PurePosixPath", "Pathname.new", "Pathname", "File.new", "path", "filepath.Join", "os.path.normpath", "normpath", "expanduser", "os.path.expanduser", "File.expand_path", "expand_path", "realpath", "os.path.realpath", "abspath", "os.path.abspath", "str", "os.fspath", "string", "paste0", "catfile", "File.Spec.catfile"];
      if (joins.includes(dotted) || dotted.endsWith(".Paths.get") || dotted.endsWith(".Path.of") || chain.at(-1) === "join" && chain.length > 1 && lang !== "python") {
        const parts = dotted === "paste0" || dotted === "string" ? undefined : allArgs();
        if (dotted === "paste0" || dotted === "string") {
          const values = allArgs();
          if (!values) return undefined;
          primary = { values: [values.join("")], end: end + 1 };
        } else if (parts) {
          primary = { values: [parts.join("/").replace(/\/+/g, "/")], end: end + 1 };
          if (/expanduser|expand_path/.test(dotted)) primary.values = primary.values.map((value) => value.replace(/^~(?=$|\/)/, os.homedir()));
        } else return undefined;
      } else if (dotted === "paste") {
        const sepArg = args.find((arg) => /^\s*sep\s*=/.test(code.slice(arg.start, arg.end)));
        const sep = sepArg ? namedPath(code, masked, sepArg.start, lang, env, depth + 1)?.values[0] : " ";
        const values = args.filter((arg) => arg !== sepArg).map((arg) => namedPath(code, masked, arg.start, lang, env, depth + 1));
        if (sep === undefined || values.some((item) => !item || item.list)) return undefined;
        primary = { values: [values.flatMap((item) => item!.values).join(sep)], end: end + 1 };
      } else if (["os.getcwd", "getcwd", "Dir.pwd", "process.cwd", "pwd", "FileUtils.pwd"].includes(dotted)) primary = { values: ["."], end: end + 1 };
      else if (["Path.home", "Dir.home", "homedir", "os.homedir", "home_dir"].includes(dotted)) primary = { values: [os.homedir()], end: end + 1 };
      else if (["getenv", "os.getenv", "ENV.fetch", "Sys.getenv"].includes(dotted) || chain.at(-1) === "getenv") {
        const key = argValues(0)?.values[0];
        if (key !== "HOME" && key !== "USERPROFILE") return undefined;
        primary = { values: [os.homedir()], end: end + 1 };
      } else if (dotted === "c" && lang === "r" || dotted === "array" && lang === "php" || dotted === "list" && lang === "python") {
        const values = allArgs();
        if (!values) return undefined;
        primary = { values: cap(values), list: true, end: end + 1 };
      } else if (["dirname", "os.path.dirname", "File.dirname"].includes(dotted)) {
        const value = argValues(0);
        if (!value || value.list) return undefined;
        primary = { values: cap(value.values.map((item) => path.posix.dirname(item))), end: end + 1 };
      } else if (["basename", "os.path.basename", "File.basename"].includes(dotted)) {
        const value = argValues(0);
        if (!value || value.list) return undefined;
        primary = { values: cap(value.values.map((item) => path.posix.basename(item))), end: end + 1 };
      } else if (env.has(name) && chain.length > 1 && ["toString", "as_posix", "to_path", "to_str", "expanduser", "absolute", "resolve"].includes(chain.at(-1)!)) {
        const bound = env.get(name)!;
        primary = { values: bound.values, list: bound.list, end: end + 1 };
      } else return undefined;
    } else if (code[skipSpace(code, cursor)] === "[" && (dotted === "os.environ" || dotted === "ENV" || dotted === "process.env" || name === "ENV")) {
      const open = skipSpace(code, cursor);
      const { args, end } = callArgs(masked, open, code);
      const key = args[0] ? namedPath(code, masked, args[0].start, lang, env, depth + 1)?.values[0] : undefined;
      if (key !== "HOME" && key !== "USERPROFILE") return undefined;
      primary = { values: [os.homedir()], end: end + 1 };
    } else if (dotted === "process.env.HOME" || dotted === "ENV.HOME") primary = { values: [os.homedir()], end: cursor };
    else if (name === "__dirname" && lang === "js") primary = { values: ["."], end: cursor };
    else {
      const bound = env.get(name);
      if (!bound || chain.length > 1) return undefined;
      primary = { values: bound.values, list: bound.list, end: cursor };
    }
  }
  if (!primary) return undefined;
  // Concatenation and path division of named parts, and a method on a named string (`'gen/{}'.format('f')`).
  for (;;) {
    const at2 = skipSpace(code, primary.end);
    const method = /^\.\s*(format|join|toString|as_posix|expanduser)\s*\(/.exec(code.slice(at2));
    if (method && !primary.list) {
      const open = at2 + method[0].length - 1;
      const { args, end } = callArgs(masked, open, code);
      if (method[1] === "format") {
        const fills = args.map((arg) => namedPath(code, masked, arg.start, lang, env, depth + 1));
        if (fills.some((fill) => !fill || fill.list)) return undefined;
        primary = { values: cap(primary.values.map((template) => {
          let index = 0;
          return template.replace(/\{(?:\d+)?(?::[^}]*)?\}/g, () => fills[index++]?.values[0] ?? "");
        })), end: end + 1 };
      } else if (method[1] === "join") {
        const list = args[0] ? namedPath(code, masked, args[0].start, lang, env, depth + 1) : undefined;
        if (!list) return undefined;
        primary = { values: cap(primary.values.map((sep) => list.values.join(sep))), end: end + 1 };
      } else primary = { values: primary.values, end: end + 1 };
      continue;
    }
    const operator = /^(?:\+|\.\.|\.|%|\/)/.exec(code.slice(at2));
    if (!operator) break;
    const op = operator[0];
    if (op === "." && lang !== "php" && lang !== "perl") break;
    if (op === ".." && lang !== "lua") break;
    if (op === "%" && lang !== "python") break;
    if (op === "/" && lang !== "python" && lang !== "ruby") break;
    if (primary.list) break;
    const right = namedPath(code, masked, at2 + op.length, lang, env, depth + 1);
    if (!right || right.list) return undefined;
    if (op === "%") {
      primary = { values: cap(primary.values.flatMap((template) => right.values.map((fill) => template.replace(/%[sd]/, fill)))), end: right.end };
    } else {
      const join = op === "/" ? (a: string, b: string) => `${a.replace(/\/$/, "")}/${b.replace(/^\//, "")}` : (a: string, b: string) => a + b;
      primary = { values: cross(primary.values, right.values, join), end: right.end };
    }
  }
  return primary;
}

interface PayloadEvent { at: number; loop?: boolean; apply: (env: Env) => void }
// The assignment/loop scan of the most recent payload, kept so judging each call in a large
// heredoc does not rescan the whole payload once per call.
let payloadEventCache: { code: string; masked: string; lang: Lang; events: PayloadEvent[]; snapshots: Map<number, Env> } | undefined;

function payloadEvents(code: string, masked: string, lang: Lang): PayloadEvent[] {
  if (payloadEventCache?.code === code && payloadEventCache.masked === masked && payloadEventCache.lang === lang) return payloadEventCache.events;
  const events: PayloadEvent[] = [];
  const assign = /(?:^|[;\n{}])\s*(?:(?:const|let|var|my|local|our|state|final|val)\s+)?(\$|@|%)?([A-Za-z_]\w*)\s*(\+=|\.=|\.\.=|<-|\|\|=|=(?![=>]))|(\$|@|%)?([A-Za-z_]\w*)\s*:=/g;
  let match: RegExpExecArray | null;
  while ((match = assign.exec(masked))) {
    const name = (match[2] ?? match[6])!;
    const operator = match[3] ?? ":=";
    const rhs = match.index + match[0].length;
    events.push({ at: match.index, apply: (env) => {
      const value = namedPath(code, masked, rhs, lang, env);
      if (!value) { if (operator === "=" || operator === "<-" || operator === ":=") env.delete(name); return; }
      if (operator === "+=" || operator === ".=" || operator === "..=") {
        const bound = env.get(name);
        if (bound && !bound.list && !value.list) env.set(name, { values: cross(bound.values, value.values, (a, b) => a + b) });
        else env.delete(name);
      } else env.set(name, { values: value.values, list: value.list });
    } });
  }
  // Iteration over a literal list binds its element: `for f in [...]`, `[...].forEach(f => ...)`, `each { |f| }`,
  // `foreach my $f (qw(...))`, `foreach ($files as $f)`, `for _, f in ipairs({...})`.
  const bindList = (at: number, name: string, exprAt: number) => events.push({ at, loop: true, apply: (env) => {
    const value = namedPath(code, masked, exprAt, lang, env);
    if (value) env.set(name, { values: value.values });
  } });
  const bindReceiver = (at: number, name: string, receiverEnd: number) => events.push({ at, loop: true, apply: (env) => {
    // The receiver ends just before `.forEach`/`.each`: a literal list or a bound list variable.
    let start = receiverEnd;
    while (start > 0 && /\s/.test(masked[start - 1]!)) start--;
    if (masked[start - 1] === "]" || masked[start - 1] === ")" || masked[start - 1] === "}") {
      const open = { "]": "[", ")": "(", "}": "{" }[masked[start - 1]!]!;
      let depth = 0;
      for (let j = start - 1; j >= 0; j--) { if (masked[j] === masked[start - 1]) depth++; else if (masked[j] === open && --depth === 0) { start = j; break; } }
      const value = namedPath(code, masked, start, lang, env);
      if (value) env.set(name, { values: value.values });
      return;
    }
    const ident = /([A-Za-z_]\w*)\s*$/.exec(masked.slice(0, start));
    if (ident) { const bound = env.get(ident[1]!); if (bound) env.set(name, { values: bound.values }); }
  } });
  const loops: [RegExp, (m: RegExpExecArray) => void][] = [
    [/\bfor\s*\(?\s*(?:const|let|var)?\s*([A-Za-z_]\w*)\s+(?:in|of|=)\s*/g, (m) => bindList(m.index, m[1]!, m.index + m[0].length)],
    [/\b(?:for|foreach)\s+(?:my\s+)?\$([A-Za-z_]\w*)\s*\(/g, (m) => bindList(m.index, m[1]!, m.index + m[0].length)],
    [/\bfor\s*\(\s*(?:my\s+)?\$?([A-Za-z_]\w*)\s+in\s+/g, (m) => bindList(m.index, m[1]!, m.index + m[0].length)],
    [/\bforeach\s*\(\s*(?:my\s+)?\$?([A-Za-z_]\w*)\s*\)/g, () => undefined],
    [/\bforeach\s+(?:my\s+)?\$([A-Za-z_]\w*)\s*\(/g, (m) => bindList(m.index, m[1]!, m.index + m[0].length)],
    [/\bforeach\s*\(\s*/g, (m) => {
      const rest = masked.slice(m.index + m[0].length);
      const as = /\bas\s+(?:\$([A-Za-z_]\w*)\s*=>\s*)?\$([A-Za-z_]\w*)/.exec(rest);
      if (as) bindList(m.index, as[2]!, m.index + m[0].length);
    }],
    [/\bfor\s+(?:[A-Za-z_]\w*\s*,\s*)?([A-Za-z_]\w*)\s+in\s+(?:ipairs|pairs)\s*\(/g, (m) => bindList(m.index, m[1]!, m.index + m[0].length)],
    [/\.(?:forEach|map|each|foreach)\s*\(\s*(?:function\s*)?\(?\s*\$?([A-Za-z_]\w*)/g, (m) => bindReceiver(m.index, m[1]!, m.index)],
    [/\.(?:each|map|collect)\s*(?:do\s*)?\{\s*\|([A-Za-z_]\w*)\|/g, (m) => bindReceiver(m.index, m[1]!, m.index)],
    [/\.(?:each|foreach)\s*\{\s*([A-Za-z_]\w*)\s*->/g, (m) => bindReceiver(m.index, m[1]!, m.index)],
  ];
  for (const [pattern, handle] of loops) {
    let loop: RegExpExecArray | null;
    while ((loop = pattern.exec(masked))) handle(loop);
  }
  events.sort((a, b) => a.at - b.at);
  payloadEventCache = { code, masked, lang, events, snapshots: new Map() };
  return events;
}

/** Variables the payload binds to literal paths (or lists of them) before `before`, in order. */
function payloadEnv(code: string, masked: string, lang: Lang, before: number): Env {
  const events = payloadEvents(code, masked, lang);
  const cache = payloadEventCache!;
  // Start from a snapshot of the events well before the call, so each call applies only the
  // events since the snapshot instead of every assignment in the payload.
  const stride = Math.max(32, Math.ceil(events.length / 16));
  let count = 0;
  while (count < events.length && events[count]!.at < before) count++;
  const boundary = Math.floor(count / stride) * stride;
  let snapshot = cache.snapshots.get(boundary);
  if (!snapshot) {
    let from = 0;
    snapshot = new Map();
    for (const [at, saved] of cache.snapshots) if (at <= boundary && at > from) { from = at; snapshot = new Map(saved); }
    for (let i = from; i < boundary; i++) events[i]!.apply(snapshot);
    cache.snapshots.set(boundary, snapshot);
  }
  const env: Env = new Map(snapshot);
  for (let i = boundary; i < count; i++) events[i]!.apply(env);
  // A loop binding counts while the call is in the loop's statement, even when the loop header
  // itself sits after the call's index; the statement ends at the next separator.
  let limit = before;
  while (limit < masked.length && masked[limit] !== ";" && masked[limit] !== "\n") limit++;
  for (let i = count; i < events.length && events[i]!.at < limit; i++) if (events[i]!.loop) events[i]!.apply(env);
  return env;
}

/** Whether an open mode writes: `w`/`a`/`x`/`+`, perl's `>`, or flag constants naming a write. */
function modeWrites(mode: string | undefined, maskedArg: string, lang: Lang): boolean {
  if (/O_(?:WRONLY|RDWR|CREAT|TRUNC|APPEND)|File::(?:WRONLY|RDWR|CREAT|TRUNC|APPEND)|write\s*:\s*true|append\s*:\s*true|create\s*:\s*true|truncate\s*:\s*true|write\s*=\s*(?:true|TRUE|T\b)/.test(maskedArg)) return true;
  if (mode === undefined) return false;
  if (lang === "perl") return /^[+>]/.test(mode);
  return /[wax+]/.test(mode) || mode === "c" || mode === "n";
}

const WRITE_FIRST = new Set(["writeFile", "writeFileSync", "appendFile", "appendFileSync", "createWriteStream", "writeTextFile", "writeTextFileSync", "file_put_contents", "write_file", "binwrite", "create_dir", "create_dir_all", "createDirectories", "createFile", "mkdir", "mkdirSync", "makedirs", "mkdir_p", "mkpath", "truncate", "truncateSync", "touch", "FileWriter", "FileOutputStream", "PrintWriter", "createNewFile"]);
const DELETE_FIRST = new Set(["unlink", "unlinkSync", "rmSync", "rmdir", "rmdirSync", "rmtree", "rm_rf", "remove_tree", "remove_file", "remove_dir", "remove_dir_all", "delete_file", "deleteIfExists", "delete", "rm"]);
const MOVE = new Set(["rename", "renameSync", "mv", "move", "replace", "rename_file", "renameTo"]);
const COPY = new Set(["copyFile", "copyFileSync", "cpSync", "cp", "copyfile", "copy2", "copy_file"]);
const OPEN = new Set(["open", "fopen", "openSync", "ZipFile", "TarFile", "gzfile", "bzfile", "xzfile", "file"]);
const RECEIVER_WRITE = new Set(["write_text", "write_bytes", "touch", "mkdir", "createNewFile", "spew", "write"]);
const RECEIVER_DELETE = new Set(["unlink", "rmdir", "delete", "remove"]);

/** The files one interpreter payload writes and deletes, as the paths it names. */
function payloadFiles(lang: Lang, code: string): { writes: string[]; deletes: string[] } {
  const writes: string[] = [], deletes: string[] = [];
  if (code.length > 200_000) return { writes, deletes };
  const masked = maskedCode(code, lang);
  const add = (kind: "write" | "delete", values: string[] | undefined) => {
    if (!values) return;
    (kind === "write" ? writes : deletes).push(...values.filter(Boolean));
  };
  const argPath = (args: { start: number; end: number }[], index: number, env: Env) =>
    args[index] ? namedPath(code, masked, args[index]!.start, lang, env) : undefined;
  const namedArg = (args: { start: number; end: number }[], names: string[]) =>
    args.findIndex((arg) => new RegExp(`^\\s*(?:${names.join("|")})\\s*(?:=|:)`).test(code.slice(arg.start, arg.end)));

  if (lang === "awk") {
    const env = payloadEnv(code, masked, lang, code.length);
    const print = /\b(?:print|printf)\b/g;
    let match: RegExpExecArray | null;
    while ((match = print.exec(masked))) {
      // The redirection is the first `>`/`>>` at bracket depth zero after print/printf, before the statement ends.
      let depth = 0;
      for (let j = match.index + match[0].length; j < masked.length; j++) {
        const c = masked[j]!;
        if ("([{".includes(c)) depth++;
        else if (")]}".includes(c)) { if (depth === 0) break; depth--; }
        else if (depth === 0 && (c === ";" || c === "\n")) break;
        else if (depth === 0 && c === ">" && masked[j + 1] !== "=") {
          const at = j + (masked[j + 1] === ">" ? 2 : 1);
          // awk concatenates by juxtaposition: `print > "gen/" name`.
          let value = namedPath(code, masked, at, lang, env);
          if (value && !value.list) {
            for (;;) {
              const nextAt = skipSpace(code, value.end);
              if (/[;}\n]/.test(code[nextAt] ?? ";")) break;
              const next = namedPath(code, masked, nextAt, lang, env);
              if (!next || next.list) break;
              value = { values: cross(value.values, next.values, (a, b) => a + b), end: next.end };
            }
            add("write", value.values);
          }
          break;
        }
      }
    }
    return { writes: cap(writes), deletes: cap(deletes) };
  }

  if (lang === "tcl") {
    const env = payloadEnv(code, masked, lang, code.length);
    const wordAt = (at: number): Named | undefined => {
      at = skipSpace(code, at);
      if (at >= code.length || /[;\n]/.test(code[at]!)) return undefined;
      if (code[at] === "{" ) { const end = matching(masked, at, "{", "}"); return { values: [code.slice(at + 1, end)], end: end + 1 }; }
      if (code[at] === '"') return stringValues(code, at, lang, env);
      let end = at;
      while (end < code.length && !/[\s;\]]/.test(code[end]!)) end++;
      const word = code.slice(at, end);
      const values = interpolated(word, lang, env, end, true);
      return values ? { values: values.values, end } : undefined;
    };
    const command = /(?:^|[;\n\[])\s*(file|open)\s+/g;
    let match: RegExpExecArray | null;
    while ((match = command.exec(masked))) {
      let at = match.index + match[0].length;
      if (match[1] === "open") {
        const target = wordAt(at);
        const mode = target ? wordAt(target.end) : undefined;
        if (target && mode && /[wax+]/.test(mode.values[0] ?? "")) add("write", target.values);
        continue;
      }
      const sub = /^([A-Za-z]+)\s+/.exec(code.slice(at));
      if (!sub) continue;
      at += sub[0].length;
      const operands: string[][] = [];
      for (let word = wordAt(at); word; word = wordAt(word.end)) {
        if (!word.values[0]?.startsWith("-")) operands.push(word.values);
        at = word.end;
        if (/[;\n]/.test(code[skipSpace(code, at)] ?? ";")) break;
      }
      if (sub[1] === "delete") operands.forEach((values) => add("delete", values));
      else if (sub[1] === "mkdir") operands.forEach((values) => add("write", values));
      else if (sub[1] === "rename") { add("delete", operands[0]); add("write", operands.at(-1)); }
      else if (sub[1] === "copy") add("write", operands.at(-1));
    }
    return { writes: cap(writes), deletes: cap(deletes) };
  }

  if (lang === "powershell") {
    const env = payloadEnv(code, masked, lang, code.length);
    const cmdlet = /\b(Set-Content|Add-Content|Out-File|New-Item|Clear-Content|Tee-Object|Remove-Item|Copy-Item|Move-Item|Rename-Item)\b([^\n;|]*)/gi;
    let match: RegExpExecArray | null;
    while ((match = cmdlet.exec(masked))) {
      const tailAt = match.index + match[1]!.length;
      const tail = code.slice(tailAt, match.index + match[0].length);
      const flagValue = (flags: string[]) => {
        const flag = new RegExp(`-(?:${flags.join("|")})\\s+`, "i").exec(tail);
        return flag ? namedPath(code, masked, tailAt + flag.index + flag[0].length, lang, env) ?? (() => {
          const at = skipSpace(code, tailAt + flag.index + flag[0].length);
          let end = at;
          while (end < code.length && !/[\s;|]/.test(code[end]!)) end++;
          return { values: [code.slice(at, end)], end };
        })() : undefined;
      };
      const positional = () => {
        const at = skipSpace(code, tailAt);
        if (code[at] === "-") return undefined;
        return namedPath(code, masked, at, lang, env) ?? (() => {
          let end = at;
          while (end < code.length && !/[\s;|]/.test(code[end]!)) end++;
          return end > at ? { values: [code.slice(at, end)], end } : undefined;
        })();
      };
      const name = match[1]!.toLowerCase();
      const target = flagValue(["Path", "LiteralPath", "FilePath", "Destination"]) ?? positional();
      if (name === "remove-item") add("delete", target?.values);
      else if (name === "copy-item" || name === "move-item") {
        const destination = flagValue(["Destination"]);
        if (name === "move-item") add("delete", (flagValue(["Path", "LiteralPath"]) ?? positional())?.values);
        add("write", destination?.values);
      } else add("write", target?.values);
    }
    // Redirection inside the payload writes like a shell redirect.
    const redirect = /(?:^|[\s;|])(?:\d?>>?)\s*/g;
    while ((match = redirect.exec(masked))) {
      const at = match.index + match[0].length;
      const value = namedPath(code, masked, at, lang, env);
      if (value && !value.list) add("write", value.values);
      else {
        let end = at;
        while (end < code.length && !/[\s;|]/.test(code[end]!)) end++;
        if (end > at && !code.slice(at, end).startsWith("&")) add("write", [code.slice(at, end)]);
      }
    }
    return { writes: cap(writes), deletes: cap(deletes) };
  }

  const call = /(\$?[A-Za-z_][\w$]*(?:\s*(?:\.|::|->)\s*[A-Za-z_][\w$]*)*)\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = call.exec(masked))) {
    const parts = match[1]!.split(/\s*(?:\.|::|->)\s*/).map((part) => part.replace(/^\$/, ""));
    // R names carry their dot: write.csv and file.remove are one name, not a receiver and a method.
    const dottedName = lang === "r" && /^(?:write|file|dir|save|read)\./.test(match[1]!) ? match[1]! : undefined;
    const method = dottedName ?? parts.at(-1)!;
    const receiver = dottedName ? "" : parts.slice(0, -1).join(".");
    if (/^(?:if|for|foreach|while|switch|catch|return|function|print|printf|echo|require|import|len|str|int|list|dict|set|range|typeof|instanceof)$/.test(method) && !receiver) continue;
    const open = match.index + match[0].length - 1;
    const { args } = callArgs(masked, open, code);
    const env = payloadEnv(code, masked, lang, match.index);
    // A receiver that is itself a path: `Path('gen/f').write_text(...)`, `p.unlink()`, `new File('gen/f').delete()`.
    const receiverPath = (): string[] | undefined => {
      if (receiver) {
        const bound = parts.length === 2 ? env.get(parts[0]!) : undefined;
        return bound && !bound.list ? bound.values : undefined;
      }
      let at = match.index;
      while (at > 0 && /\s/.test(masked[at - 1]!)) at--;
      if (masked[at - 1] !== ".") return undefined;
      at--;
      while (at > 0 && /\s/.test(masked[at - 1]!)) at--;
      if (masked[at - 1] === ")") {
        let depth = 0, start = at - 1;
        for (let j = at - 1; j >= 0; j--) { if (masked[j] === ")") depth++; else if (masked[j] === "(" && --depth === 0) { start = j; break; } }
        const callee = /([A-Za-z_][\w$]*(?:\s*(?:\.|::|->)\s*[A-Za-z_][\w$]*)*)\s*$/.exec(masked.slice(0, start));
        if (!callee) return undefined;
        const value = namedPath(code, masked, start - callee[0].length, lang, env);
        if (value && !value.list) return value.values;
        const inner = callArgs(masked, start, code).args;
        const first = inner[0] ? namedPath(code, masked, inner[0].start, lang, env) : undefined;
        return first && !first.list ? first.values : undefined;
      }
      // A string literal receiver: its span is blank in masked code, ending where the dot sits.
      let start = at;
      while (start > 0 && masked[start - 1] === " " && code[start - 1] !== " " && code[start - 1] !== "\n") start--;
      if (start < at) { const value = stringValues(code, start, lang, env); return value?.values; }
      return undefined;
    };

    if (RECEIVER_WRITE.has(method) || RECEIVER_DELETE.has(method)) {
      const target = receiverPath();
      if (target) { add(RECEIVER_DELETE.has(method) ? "delete" : "write", target); continue; }
    }
    if ((method === "rename" || method === "replace") && args.length === 1) {
      const source = receiverPath();
      if (source) { add("delete", source); add("write", argPath(args, 0, env)?.values); continue; }
    }
    if (method === "open" && args.length <= 2 && receiverPath()) {
      const mode = args[0] ? namedPath(code, masked, args[0].start, lang, env)?.values[0] : undefined;
      if (modeWrites(mode, args[0] ? masked.slice(args[0].start, args[0].end) : "", lang)) add("write", receiverPath());
      continue;
    }
    if (WRITE_FIRST.has(method)) {
      if (method === "touch" && lang !== "php" && lang !== "julia" && !/FileUtils/.test(receiver) && receiver) { /* a receiver touch handled above */ }
      else if (method === "delete" || method === "rm") { /* below */ }
      else { add("write", argPath(args, 0, env)?.values); continue; }
    }
    if (DELETE_FIRST.has(method)) {
      // `list.remove(x)` and a bare `delete`/`rm` on an unknown receiver are not file deletes.
      if (method === "delete" && !/^(?:File|Dir|Files)$/.test(receiver) && !receiver.endsWith(".Files")) continue;
      if (method === "rm" && lang !== "julia" && !/FileUtils/.test(receiver)) continue;
      add("delete", argPath(args, 0, env)?.values);
      continue;
    }
    if (method === "remove") {
      if (/^(?:os|Deno|File|FileUtils|file)$/.test(receiver) || lang === "julia" || lang === "r") add("delete", argPath(args, 0, env)?.values);
      continue;
    }
    if (MOVE.has(method) && args.length >= 2) { add("delete", argPath(args, 0, env)?.values); add("write", argPath(args, 1, env)?.values); continue; }
    if (COPY.has(method) && args.length >= 2) { add("write", argPath(args, 1, env)?.values); continue; }
    if (method === "copy" && args.length >= 2 && (/^(?:shutil|FileUtils|File::Copy)$/.test(receiver) || lang === "php" || lang === "perl")) { add("write", argPath(args, 1, env)?.values); continue; }
    if (method === "symlink" || method === "symlinkSync" || method === "link" || method === "linkSync") { add("write", argPath(args, 1, env)?.values); continue; }
    if (method === "write" && (/^(?:File|IO|Bun)$/.test(receiver) || receiver.endsWith("Files") || lang === "julia")) { add("write", argPath(args, 0, env)?.values); continue; }
    if (method === "output" && receiver === "io") { add("write", argPath(args, 0, env)?.values); continue; }
    if (method === "create" && receiver === "Deno") { add("write", argPath(args, 0, env)?.values); continue; }
    if (method === "connect" && /sqlite/.test(receiver)) { add("write", argPath(args, 0, env)?.values.filter((value) => value !== ":memory:")); continue; }
    if (lang === "r" && /^(?:writeLines|write\.csv|write\.csv2|write\.table|writeBin|writeChar|saveRDS)$/.test(method)) {
      const named = namedArg(args, ["file", "con", "filename"]);
      add("write", argPath(args, named === -1 ? 1 : named, env)?.values);
      continue;
    }
    if (lang === "r" && /^(?:cat|save|save\.image|sink|pdf|png|jpeg|jpg|svg|tiff|bmp|file\.create|dir\.create)$/.test(method)) {
      const named = namedArg(args, ["file", "filename"]);
      add("write", argPath(args, named === -1 ? (method === "cat" || method === "save" ? -1 : 0) : named, env)?.values);
      continue;
    }
    if (lang === "r" && /^(?:file\.remove|unlink)$/.test(method)) { add("delete", argPath(args, 0, env)?.values); continue; }
    if (lang === "r" && method === "file.rename") { add("delete", argPath(args, 0, env)?.values); add("write", argPath(args, 1, env)?.values); continue; }
    if (lang === "r" && method === "file.copy") { add("write", argPath(args, 1, env)?.values); continue; }
    if (lang === "r" && method === "file.append") { add("write", argPath(args, 0, env)?.values); continue; }
    if (OPEN.has(method)) {
      if (method === "file" && lang !== "r") continue;
      const fileArg = namedArg(args, ["file", "filename", "path", "name"]);
      const modeArg = namedArg(args, ["mode", "open"]);
      const target = argPath(args, fileArg === -1 ? 0 : fileArg, env);
      const modeIndex = modeArg === -1 ? (fileArg === -1 ? 1 : -1) : modeArg;
      const mode = modeIndex >= 0 && args[modeIndex] ? namedPath(code, masked, args[modeIndex]!.start, lang, env)?.values[0] : undefined;
      const modeText = modeIndex >= 0 && args[modeIndex] ? masked.slice(args[modeIndex]!.start, args[modeIndex]!.end) : "";
      const always = /^(?:shelve|dbm|dbm\.gnu|dbm\.ndbm|dbm\.dumb)$/.test(receiver);
      if (always && mode === undefined || modeWrites(mode, modeText, lang)) add("write", target?.values);
      continue;
    }
    if (method === "sysopen" && args.length >= 3) {
      const flags = masked.slice(args[2]!.start, args[2]!.end);
      if (modeWrites(undefined, flags, lang)) add("write", argPath(args, 1, env)?.values);
      continue;
    }
  }

  // Calls without parentheses: ruby `File.write 'gen/f', x`, perl `unlink 'gen/f'`, `open my $fh, '>', 'gen/f'`.
  if (lang === "ruby" || lang === "perl") {
    const bare = /\b(File\.write|File\.binwrite|IO\.write|File\.delete|File\.unlink|Dir\.mkdir|Dir\.delete|FileUtils\.(?:rm|rm_rf|mkdir_p|touch|cp|mv)|unlink|rename|mkdir|rmdir|copy|move|open)\b(?!\s*\()/g;
    let bareMatch: RegExpExecArray | null;
    while ((bareMatch = bare.exec(masked))) {
      const at = bareMatch.index + bareMatch[0].length;
      let end = at, depth = 0;
      for (; end < masked.length; end++) {
        const c = masked[end]!;
        if ("([{".includes(c)) depth++;
        else if (")]}".includes(c)) { if (depth === 0) break; depth--; }
        else if (depth === 0 && (c === ";" || c === "\n")) break;
      }
      const args = callArgs(`(${masked.slice(at, end)})`, 0, `(${code.slice(at, end)})`).args.map((arg) => ({ start: arg.start - 1 + at, end: arg.end - 1 + at }));
      const env = payloadEnv(code, masked, lang, bareMatch.index);
      const name = bareMatch[1]!;
      if (name === "open") {
        // `open FH, '>', path`, `open my $fh, '>>', path`, two-argument `open FH, '>path'`.
        const mode = args[1] ? namedPath(code, masked, args[1].start, lang, env)?.values[0] : undefined;
        if (args.length >= 3 && modeWrites(mode, "", lang)) add("write", argPath(args, 2, env)?.values);
        else if (args.length === 2 && mode && /^[+>]{1,2}/.test(mode)) add("write", [mode.replace(/^[+>]{1,2}/, "")]);
        continue;
      }
      if (/write|mkdir|touch/.test(name)) add("write", argPath(args, 0, env)?.values);
      else if (/delete|unlink|rmdir|rm/.test(name)) add("delete", argPath(args, 0, env)?.values);
      else if (/rename|mv|move/.test(name)) { add("delete", argPath(args, 0, env)?.values); add("write", argPath(args, 1, env)?.values); }
      else if (/cp|copy/.test(name)) add("write", argPath(args, 1, env)?.values);
    }
    // Perl's parenthesised open: `open(my $fh, '>', 'gen/f')` / `open(FH, '>gen/f')`.
    if (lang === "perl") {
      const openCall = /\bopen\s*\(/g;
      let openMatch: RegExpExecArray | null;
      while ((openMatch = openCall.exec(masked))) {
        const { args } = callArgs(masked, openMatch.index + openMatch[0].length - 1, code);
        const env = payloadEnv(code, masked, lang, openMatch.index);
        const mode = args[1] ? namedPath(code, masked, args[1].start, lang, env)?.values[0] : undefined;
        if (args.length >= 3 && modeWrites(mode, "", lang)) add("write", argPath(args, 2, env)?.values);
        else if (args.length === 2 && mode && /^[+>]{1,2}/.test(mode)) add("write", [mode.replace(/^[+>]{1,2}/, "")]);
      }
    }
  }
  return { writes: cap(writes), deletes: cap(deletes) };
}

/** The files a segment's interpreter payload writes and deletes, resolved where it runs. */
function interpreterFiles(words: string[], stdin: string[], dir: string): { writes: string[]; deletes: string[] } {
  const payload = payloadCode(words, stdin) ?? payloadCode(command(words), stdin);
  if (!payload) return { writes: [], deletes: [] };
  const { writes, deletes } = payloadFiles(payload.lang, payload.code);
  const resolve = (targets: string[]) => targets.map((target) => path.resolve(dir, target.replace(/^~(?=$|\/)/, os.homedir())));
  return { writes: resolve(writes), deletes: resolve(deletes) };
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the files an interpreter code-string payload names, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap((segment) => {
    const { words: [verb, ...rest], dir, writes } = segment;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean).map((target) => path.resolve(dir, target))
      .concat(interpreterFiles(segment.words, segment.stdin ?? [], dir).writes);
  });
}

/** The files a shell command line deletes: the operands of `rm`, `git rm` and `unlink`, and the files an interpreter code-string payload deletes, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap((segment) => {
    const { words: [verb, ...rest], dir } = segment;
    const payload = interpreterFiles(segment.words, segment.stdin ?? [], dir).deletes;
    let base = dir, args = rest;
    if (verb === "git") {
      for (; args[0]?.startsWith("-"); args = args.slice(args[0] === "-C" || args[0] === "-c" ? 2 : 1)) if (args[0] === "-C" && args[1]) base = path.resolve(base, args[1]);
      if (args[0] !== "rm") return payload;
      args = args.slice(1);
    } else if (verb !== "rm" && verb !== "unlink") return payload;
    return args.filter((word) => !word.startsWith("-")).map((target) => path.resolve(base, target)).concat(payload);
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
