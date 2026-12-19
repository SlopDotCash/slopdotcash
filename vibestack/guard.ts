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

/** One simple command of a shell line: its words with quotes taken off, where it runs, the files its redirections write, and its heredoc bodies. */
export interface Segment { words: string[]; dir: string; writes: string[]; input: string; heredoc?: boolean }

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false;
  const heredocs: { tag: string; seg: number }[] = [];
  let pending: string[] = [];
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
    if (words.length || writes.length) out.push({ words, dir, writes, input: "" });
    for (const tag of pending) heredocs.push({ tag, seg: out.length - 1 });
    pending = [];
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
      if (tag) { pending.push(tag[2]!); i += tag[0].length - 1; }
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
        let at = i + 1;
        for (const { tag, seg } of heredocs.splice(0)) {
          let j = at, eol = -1;
          for (;;) {
            eol = command.indexOf("\n", j);
            const line = command.slice(j, eol === -1 ? command.length : eol);
            if (line.replace(/^\t+/, "") === tag || eol === -1) break;
            j = eol + 1;
          }
          if (seg >= 0) { out[seg]!.input += command.slice(at, j); out[seg]!.heredoc = true; }
          i = eol === -1 ? command.length : eol;
          at = i + 1;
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
 * Applying a patch writes the files its headers name, not the patch file itself: `patch -p1 < fix.patch`,
 * `git apply fix.patch`, `hg import`, `svn patch`, `git am` and `quilt push` all rewrite (create, or remove)
 * their targets without a redirection naming them. One table per tool says which options take a value, which
 * form is a dry run or touches only the index, and what strip level it defaults to; one header parser reads
 * unified, context and git headers (renames and copies count both ends, a creation or deletion counts the
 * surviving end, a binary patch counts its `diff --git` pair); one operand parser reads `--name=value`,
 * attached and clustered short values, unambiguous long abbreviations, `--`, and an input redirection.
 * The patch text comes from a named file, an input redirection, a heredoc or a here-string. When a patch
 * actually applies but its source cannot be read in full here — a pipe, a process substitution, a file an
 * earlier command in the same line writes, a missing or oversized file — the plan is unknown and the guard
 * asks, rather than counting no writes and allowing it. A dry run, a report and an index-only application
 * write nothing either way, so they stay allowed however their patch arrives.
 */
interface PatchTool {
  /** Long options taking a value, by the name the plan reads them under. */
  values: Record<string, string>;
  /** Short letters taking a value, by the same names. */
  letters: Record<string, string>;
  /** Long options taking none, so an abbreviation of a value option is told from one of these. */
  flags: string[];
  /** Leading components stripped from header names when no option says. */
  strip: number;
}

const PATCH_TOOLS: Record<string, PatchTool> = {
  patch: {
    values: { strip: "strip", fuzz: "fuzz", input: "input", output: "output", "reject-file": "reject", ifdef: "ifdef", "version-control": "vc", prefix: "prefix", "basename-prefix": "prefix", suffix: "suffix", get: "get", directory: "directory", "reject-format": "format", "quoting-style": "style", "read-only": "readOnly" },
    letters: { p: "strip", F: "fuzz", i: "input", o: "output", r: "reject", D: "ifdef", V: "vc", B: "prefix", Y: "prefix", z: "suffix", g: "get", d: "directory" },
    flags: ["ignore-whitespace", "context", "ed", "normal", "unified", "forward", "reverse", "merge", "remove-empty-files", "set-utc", "set-time", "backup", "backup-if-mismatch", "no-backup-if-mismatch", "batch", "force", "quiet", "silent", "verbose", "dry-run", "posix", "binary", "version", "help"],
    strip: 0,
  },
  apply: {
    values: { exclude: "exclude", include: "include", directory: "directory", whitespace: "whitespace", "build-fake-ancestor": "ancestor" },
    letters: { p: "strip", C: "context" },
    flags: ["help", "stat", "numstat", "summary", "check", "index", "intent-to-add", "cached", "unsafe-paths", "apply", "3way", "ignore-space-change", "ignore-whitespace", "reverse", "unidiff-zero", "reject", "allow-overlap", "verbose", "quiet", "inaccurate-eof", "recount", "allow-empty", "no-add", "add"],
    strip: 1,
  },
  am: {
    values: { directory: "directory", exclude: "exclude", include: "include", whitespace: "whitespace", "patch-format": "format", resolvemsg: "resolvemsg", "quoted-cr": "quotedCr", empty: "empty" },
    letters: { p: "strip", C: "context" },
    flags: ["help", "interactive", "no-verify", "verify", "3way", "quiet", "signoff", "utf8", "keep", "keep-non-patch", "message-id", "keep-cr", "scissors", "ignore-space-change", "ignore-whitespace", "reject", "continue", "resolved", "skip", "abort", "quit", "show-current-patch", "allow-empty", "committer-date-is-author-date", "ignore-date", "rerere-autoupdate", "gpg-sign"],
    strip: 1,
  },
  import: {
    values: { strip: "strip", base: "base", message: "message", logfile: "logfile", date: "date", user: "user", repository: "repository", cwd: "cwd" },
    letters: { s: "strip", b: "base", m: "message", l: "logfile", d: "date", u: "user", R: "repository" },
    flags: ["help", "bypass", "partial", "force", "edit", "secret", "no-commit"],
    strip: 1,
  },
  svnPatch: {
    values: { strip: "strip", "patch-cmd": "patchCmd", "diff3-cmd": "diff3Cmd", "config-dir": "configDir", "config-option": "configOption" },
    letters: {},
    flags: ["help", "dry-run", "reverse-diff", "ignore-whitespace", "non-interactive", "trust-server-cert"],
    strip: 0,
  },
};

interface PatchArgs { opts: Map<string, string[]>; flags: Set<string>; pos: string[]; stdinFile?: string; stdinText?: string; stdinUnknown?: boolean }

/** A patch tool's arguments: options and their values, operands, and where its standard input comes from. */
function patchArgs(rest: string[], tool: PatchTool): PatchArgs {
  const opts = new Map<string, string[]>(), flags = new Set<string>(), pos: string[] = [];
  let stdinFile: string | undefined, stdinText: string | undefined, stdinUnknown = false, options = true;
  const put = (name: string, value: string) => opts.set(name, [...(opts.get(name) ?? []), value]);
  // A process substitution is split by its spaces into several words; the ones after `<(` are inside it, not operands.
  const skipSubstitution = (at: number) => { while (at < rest.length && !rest[at]!.includes(")")) at++; return at; };
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word.startsWith("<(") || word.startsWith(">(")) { pos.push(word); at = skipSubstitution(at); continue; }
    if (/^[1-9]\d*</.test(word)) { if (/^[1-9]\d*<$/.test(word)) at++; continue; }
    const input = /^(?:0)?<(<<)?(.*)$/.exec(word);
    if (input && !word.startsWith("<<<(")) {
      const target = input[2] || rest[++at] || "";
      if (input[1]) stdinText = target;
      else if (target.startsWith("<(") || target.startsWith(">(")) { stdinUnknown = true; while (at < rest.length && !rest[at]!.includes(")")) at++; }
      else if (target) stdinFile = target;
      continue;
    }
    if (!options || word === "-" || !word.startsWith("-") || /^-\d+$/.test(word)) { pos.push(word); continue; }
    if (word === "--") { options = false; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const spelled = eq === -1 ? word.slice(2) : word.slice(2, eq);
      const negated = spelled.startsWith("no-");
      const bare = negated ? spelled.slice(3) : spelled;
      const known = [...Object.keys(tool.values), ...tool.flags];
      const named = known.includes(bare) ? bare : known.filter((name) => name.startsWith(bare));
      const name = Array.isArray(named) ? (named.length === 1 ? named[0] : undefined) : named;
      if (name !== undefined && Object.hasOwn(tool.values, name)) {
        const value = eq === -1 ? (rest[++at] ?? "") : word.slice(eq + 1);
        put(tool.values[name]!, value);
        if ((value.startsWith("<(") || value.startsWith(">(")) && !value.includes(")")) at = skipSubstitution(at);
      } else if (name !== undefined) {
        if (negated) flags.delete(name); else flags.add(name);
      }
      continue;
    }
    const cluster = word.slice(1);
    for (let i = 0; i < cluster.length; i++) {
      const name = tool.letters[cluster[i]!];
      if (name) {
        const attached = cluster.slice(i + 1).replace(/^=/, "");
        const value = attached || (rest[++at] ?? "");
        put(name, value);
        if ((value.startsWith("<(") || value.startsWith(">(")) && !value.includes(")")) at = skipSubstitution(at);
        break;
      }
      flags.add(cluster[i]!);
    }
  }
  return { opts, flags, pos, stdinFile, stdinText, stdinUnknown };
}

/** A header name as written: a quoted name unescaped, a timestamp or revision note after a tab taken off. */
function headerName(raw: string): string {
  let name = raw.split("\t")[0]!.trim();
  if (name.startsWith('"') && name.endsWith('"') && name.length > 1) {
    const bytes: number[] = [];
    for (let i = 1; i < name.length - 1; i++) {
      if (name[i] === "\\" && /^[0-7]{3}$/.test(name.slice(i + 1, i + 4))) { bytes.push(parseInt(name.slice(i + 1, i + 4), 8)); i += 3; }
      else if (name[i] === "\\" && i + 1 < name.length - 1) bytes.push(...new TextEncoder().encode(name[++i]!));
      else bytes.push(...new TextEncoder().encode(name[i]!));
    }
    name = new TextDecoder().decode(new Uint8Array(bytes));
  } else {
    name = name.replace(/\s{2,}(?:\d{4}-\d{2}-\d{2}|\d{2}:\d{2}).*$/, "").replace(/\s+\((?:revision \d+|working copy)\)$/, "");
  }
  return name;
}

/** The header names a patch text writes, before any strip level is taken off. */
function patchTargets(text: string): { name: string; strip: boolean }[] {
  const lines = text.split("\n");
  const out: { name: string; strip: boolean }[] = [];
  let gitPair: string[] | undefined, headed = false;
  const flushGit = () => { if (gitPair && !headed) out.push(...gitPair.map((name) => ({ name, strip: true }))); gitPair = undefined; headed = false; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      // A hunk body line can itself spell a header (`--- x` is a removed `-- x`); count it out by the hunk's own lengths.
      let before = Number(hunk[1] ?? 1), after = Number(hunk[2] ?? 1);
      while ((before > 0 || after > 0) && i + 1 < lines.length) {
        const body = lines[++i]!;
        if (body.startsWith("-")) before--;
        else if (body.startsWith("+")) after--;
        else if (!body.startsWith("\\")) { before--; after--; }
      }
      continue;
    }
    const git = /^diff --git ("(?:[^"\\]|\\.)*"|\S+) ("(?:[^"\\]|\\.)*"|\S+)$/.exec(line);
    const combined = /^diff --(?:cc|combined) (.+)$/.exec(line);
    if (git) { flushGit(); gitPair = [headerName(git[1]!), headerName(git[2]!)]; continue; }
    if (combined) { flushGit(); out.push({ name: headerName(combined[1]!.trim().split(/\s+/).at(-1)!), strip: true }); headed = true; continue; }
    const rename = /^(?:rename|copy) (?:from|to) (.+)$/.exec(line);
    if (rename) { out.push({ name: headerName(rename[1]!), strip: false }); headed = true; continue; }
    const index = /^Index: (.+)$/.exec(line);
    if (index) { out.push({ name: headerName(index[1]!), strip: true }); headed = true; continue; }
    if (line.startsWith("*** ") && lines[i + 1]?.startsWith("--- ")) {
      out.push({ name: headerName(line.slice(4)), strip: true }, { name: headerName(lines[i + 1]!.slice(4)), strip: true });
      headed = true; i++; continue;
    }
    if (line.startsWith("--- ") && lines[i + 1]?.startsWith("+++ ")) {
      const before = headerName(line.slice(4)), after = headerName(lines[i + 1]!.slice(4));
      if (before !== "/dev/null") out.push({ name: before, strip: true });
      if (after !== "/dev/null" && after !== before) out.push({ name: after, strip: true });
      headed = true; i++; continue;
    }
  }
  flushGit();
  return out;
}

/** A header name with its strip level taken off, under the directory the patch applies in. */
function stripped(name: string, strip: number, base: string): string | undefined {
  if (!name || name === "/dev/null") return undefined;
  const absolute = name.startsWith("/");
  const parts = name.split("/").filter((part) => part !== "" && part !== ".");
  if (strip >= parts.length) return undefined;
  const rest = parts.slice(strip).join("/");
  return absolute && strip === 0 ? path.resolve("/", rest) : path.resolve(base, rest);
}

/** POSIX character classes git's wildmatch understands inside a bracket expression. */
const POSIX_CLASSES: Record<string, string> = {
  alnum: "A-Za-z0-9", alpha: "A-Za-z", blank: " \\t", cntrl: "\\x00-\\x1f\\x7f", digit: "0-9",
  graph: "!-~", lower: "a-z", print: " -~", punct: "!-/:-@\\[-`{-~", space: "\\s", upper: "A-Z", xdigit: "A-Fa-f0-9",
};

/**
 * Whether a `--include` or `--exclude` pattern matches a stripped header name, as git's wildmatch reads it:
 * `*` and `?` stop at a slash, `**` crosses it, and a bracket expression is a character class — `[s]pec/*`
 * names `spec/…`, `[!a-z]` and `[^a-z]` negate, a `]` first is literal, `[:alpha:]` is a POSIX class — so
 * escaping the brackets away would count no writes for a pattern git does apply. A class never matches `/`.
 */
function globbed(pattern: string, name: string): boolean {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "*") {
      if (pattern[i + 1] === "*") { out += ".*"; i++; } else out += "[^/]*";
    } else if (c === "?") out += "[^/]";
    else if (c === "\\" && i + 1 < pattern.length) out += pattern[++i]!.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    else if (c === "[") {
      let j = i + 1, negated = false;
      if (pattern[j] === "!" || pattern[j] === "^") { negated = true; j++; }
      let body = "";
      if (pattern[j] === "]") { body += "\\]"; j++; }
      let closed = false;
      for (; j < pattern.length; j++) {
        if (pattern[j] === "]") { closed = true; break; }
        const posix = /^\[:([a-z]+):\]/.exec(pattern.slice(j));
        if (posix && POSIX_CLASSES[posix[1]!]) { body += POSIX_CLASSES[posix[1]!]; j += posix[0].length - 1; continue; }
        if (pattern[j] === "\\" && j + 1 < pattern.length) { body += pattern[++j]!.replace(/[\]\\^-]/g, "\\$&"); continue; }
        body += pattern[j] === "^" ? "\\^" : pattern[j];
      }
      if (!closed || body === "") out += "\\[";
      else { out += "(?![/])[" + (negated ? "^" : "") + body + "]"; i = j; }
    } else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  try { return new RegExp("^" + out + "$").test(name); } catch { return false; }
}

/** How much of a patch source is read before its targets are no longer fully known. */
const PATCH_LIMIT = 8_000_000;

/** A patch source's text, and whether all of it was read: a truncated or partly unreadable source is incomplete. */
interface PatchText { text: string; complete: boolean }

/** One regular file's text up to the limit; incomplete when the file runs past it. */
function fileText(file: string): PatchText {
  const size = fs.statSync(file).size;
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(Math.min(size, PATCH_LIMIT));
    const read = fs.readSync(fd, buffer, 0, buffer.length, 0);
    return { text: buffer.subarray(0, read).toString("utf8"), complete: size <= PATCH_LIMIT && read === size };
  } finally { fs.closeSync(fd); }
}

/**
 * The text of a patch source a segment names, or nothing when it cannot be read here at all: a missing file,
 * a name the shell still has to expand, a pipe or device. A directory (a maildir) reads its entries, and is
 * incomplete when there are more of them than are read, or one cannot be read in full.
 */
function patchText(source: string, dir: string): PatchText | undefined {
  if (/[$`]/.test(source) || source.startsWith("<(") || source.startsWith(">(")) return undefined;
  if (source === "/dev/null") return { text: "", complete: true };
  try {
    const file = path.resolve(dir, source.replace(/^~(?=$|\/)/, os.homedir()));
    const stat = fs.statSync(file);
    if (stat.isDirectory()) {
      const boxes = ["cur", "new"].map((box) => path.join(file, box)).filter((box) => fs.existsSync(box));
      let complete = true;
      const entries = (boxes.length ? boxes : [file]).flatMap((box) => {
        const names = fs.readdirSync(box).sort();
        if (names.length > 50) complete = false;
        return names.slice(0, 50).map((entry) => path.join(box, entry));
      });
      const texts = entries.map((entry) => {
        try {
          if (!fs.statSync(entry).isFile()) { complete = false; return ""; }
          const read = fileText(entry);
          if (!read.complete) complete = false;
          return read.text;
        } catch { complete = false; return ""; }
      });
      return { text: texts.join("\n"), complete };
    }
    if (!stat.isFile()) return undefined;
    return fileText(file);
  } catch { return undefined; }
}

/** What one patch-application segment writes, and whether its patch source could not be read in full. */
interface PatchPlan { writes: string[]; unknown: boolean }
const NO_PATCH: PatchPlan = { writes: [], unknown: false };
const UNKNOWN_PATCH: PatchPlan = { writes: [], unknown: true };

/**
 * The files one patch-application segment writes, resolved where it runs. `prior` is every file an earlier
 * segment of the same command line writes: a patch source among them is read here before that command runs,
 * so its current contents (or absence) say nothing about what will be applied, and the plan is unknown.
 */
function patchPlan(words: string[], dir: string, input: string, heredoc: boolean, prior: Set<string>): PatchPlan {
  const [verb, ...rest] = words;
  const fromText = (read: PatchText | undefined, strip: number, base: string, args?: PatchArgs): PatchPlan => {
    if (read === undefined) return UNKNOWN_PATCH;
    const includes = args?.opts.get("include") ?? [], excludes = args?.opts.get("exclude") ?? [];
    const writes = [...new Set(patchTargets(read.text).flatMap(({ name, strip: applies }) => {
      const target = stripped(name, applies ? strip : 0, base);
      if (!target) return [];
      const relative = path.relative(base, target).split(path.sep).join("/");
      if (includes.length && !includes.some((pattern) => globbed(pattern, relative))) return [];
      if (excludes.some((pattern) => globbed(pattern, relative))) return [];
      return [target];
    }))];
    return { writes, unknown: !read.complete };
  };
  const fromSource = (source: string, strip: number, base: string, args: PatchArgs, sourceDir: string): PatchPlan => {
    if (source === "-") {
      if (args.stdinUnknown) return UNKNOWN_PATCH;
      if (args.stdinFile) return fromSource(args.stdinFile, strip, base, args, sourceDir);
      if (args.stdinText !== undefined) {
        return /[$`]/.test(args.stdinText) ? UNKNOWN_PATCH : fromText({ text: args.stdinText, complete: true }, strip, base, args);
      }
      // A heredoc body is in the command line; anything else on standard input — a pipe, a terminal — is not.
      return heredoc ? fromText({ text: input, complete: true }, strip, base, args) : UNKNOWN_PATCH;
    }
    if (source.startsWith("<(") || source.startsWith(">(") || source === "/dev/stdin" || source.startsWith("/dev/fd/")) return UNKNOWN_PATCH;
    if (prior.has(path.resolve(sourceDir, source.replace(/^~(?=$|\/)/, os.homedir())))) return UNKNOWN_PATCH;
    return fromText(patchText(source, sourceDir), strip, base, args);
  };
  const fromSources = (sources: string[], strip: number, base: string, args: PatchArgs, sourceDir = dir): PatchPlan => {
    const plans = sources.map((source) => fromSource(source, strip, base, args, sourceDir));
    return { writes: [...new Set(plans.flatMap((plan) => plan.writes))], unknown: plans.some((plan) => plan.unknown) };
  };
  const stdinSource = (args: PatchArgs) => args.stdinFile ? [args.stdinFile] : ["-"];
  const stripOf = (args: PatchArgs, tool: PatchTool) => {
    const value = Number(args.opts.get("strip")?.at(-1));
    return Number.isInteger(value) && value >= 0 ? value : tool.strip;
  };
  const help = (args: PatchArgs) => args.flags.has("help") || args.flags.has("version") || args.flags.has("h");

  if (verb === "patch") {
    const tool = PATCH_TOOLS.patch!, args = patchArgs(rest, tool);
    if (args.flags.has("dry-run") || help(args)) return NO_PATCH;
    const base = args.opts.get("directory")?.at(-1) ? path.resolve(dir, args.opts.get("directory")!.at(-1)!) : dir;
    const reject = args.opts.get("reject")?.at(-1);
    const extra = reject && reject !== "-" ? [path.resolve(base, reject)] : [];
    const output = args.opts.get("output")?.at(-1);
    // An output file, or the one file named to patch, is written whatever the patch says; nothing else is.
    if (output) return { writes: [...(output === "-" ? [] : [path.resolve(base, output)]), ...extra], unknown: false };
    if (args.pos[0]) {
      return args.pos[0] === "-"
        ? { writes: extra, unknown: true }
        : { writes: [path.resolve(base, args.pos[0]), ...extra], unknown: false };
    }
    const named = args.opts.get("input") ?? stdinSource(args);
    const plan = fromSources(named, stripOf(args, tool), base, args, base);
    return { writes: [...plan.writes, ...extra], unknown: plan.unknown };
  }

  if (verb === "quilt") {
    const sub = rest.find((word, i) => !word.startsWith("-") && rest[i - 1] !== "--quiltrc");
    if (sub !== "push" && sub !== "pop") return NO_PATCH;
    const at = rest.indexOf(sub);
    const args = rest.slice(at + 1);
    if (args.some((word) => word === "--dry-run" || word === "--help" || word === "-h")) return NO_PATCH;
    const patchesDir = path.join(dir, "patches");
    if (prior.has(path.join(patchesDir, "series"))) return UNKNOWN_PATCH;
    const series = patchText(path.join(patchesDir, "series"), dir);
    if (series === undefined || !series.complete) return UNKNOWN_PATCH;
    const entries = series.text.split("\n").map((line) => line.replace(/#.*$/, "").trim()).filter(Boolean)
      .map((line) => {
        const [name, ...options] = line.split(/\s+/);
        const strip = options.map((option) => /^-p(\d+)$/.exec(option)?.[1]).find(Boolean);
        return { name: name!, strip: strip === undefined ? 1 : Number(strip) };
      });
    const appliedFile = path.join(dir, ".pc", "applied-patches");
    const appliedRead = fs.existsSync(appliedFile) ? patchText(appliedFile, dir) : { text: "", complete: true };
    if (appliedRead === undefined || !appliedRead.complete || prior.has(appliedFile)) return UNKNOWN_PATCH;
    const applied = appliedRead.text.split("\n").map((line) => line.trim()).filter(Boolean);
    const operand = args.find((word) => !word.startsWith("-"));
    const all = args.some((word) => /^-[a-z]*a/.test(word));
    let chosen: typeof entries;
    if (sub === "push") {
      const unapplied = entries.filter((entry) => !applied.includes(entry.name));
      chosen = all ? unapplied
        : operand === undefined ? unapplied.slice(0, 1)
        : /^\d+$/.test(operand) ? unapplied.slice(0, Number(operand))
        : entries.filter((entry) => entry.name === operand || entry.name.replace(/\.patch$/, "") === operand);
    } else {
      const stack = applied.map((name) => entries.find((entry) => entry.name === name) ?? { name, strip: 1 });
      const found = operand === undefined || /^\d+$/.test(operand) ? -1
        : stack.findIndex((entry) => entry.name === operand || entry.name.replace(/\.patch$/, "") === operand);
      if (operand !== undefined && !/^\d+$/.test(operand) && found === -1) return UNKNOWN_PATCH;
      chosen = all ? stack
        : operand === undefined ? stack.slice(-1)
        : /^\d+$/.test(operand) ? stack.slice(-Number(operand))
        : stack.slice(found + 1);
    }
    if (operand !== undefined && !/^\d+$/.test(operand) && chosen.length === 0 && sub === "push") return UNKNOWN_PATCH;
    const plans = chosen.map((entry) => {
      const file = path.join(patchesDir, entry.name);
      return prior.has(file) ? UNKNOWN_PATCH : fromText(patchText(file, dir), entry.strip, dir);
    });
    return { writes: [...new Set(plans.flatMap((plan) => plan.writes))], unknown: plans.some((plan) => plan.unknown) };
  }

  if (verb === "git" || verb === "hg" || verb === "svn") {
    let at = 0, base = dir, sourceDir = dir;
    const globalValues = verb === "git" ? ["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"]
      : verb === "hg" ? ["-R", "--repository", "--cwd", "--config"] : ["--config-dir", "--config-option"];
    for (; rest[at]?.startsWith("-"); at++) {
      const word = rest[at]!;
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const value = eq === -1 ? rest[at + 1] : word.slice(eq + 1);
      if ((name === "-C" || name === "--work-tree" || name === "-R" || name === "--repository" || name === "--cwd") && value) {
        base = path.resolve(base, value);
        if (name === "-C" || name === "--cwd") sourceDir = base;
      }
      if (globalValues.includes(name) && eq === -1) at++;
    }
    const sub = rest[at];
    const tool = verb === "git" && sub === "apply" ? PATCH_TOOLS.apply!
      : verb === "git" && sub === "am" ? PATCH_TOOLS.am!
      : verb === "hg" && sub === "import" ? PATCH_TOOLS.import!
      : verb === "svn" && sub === "patch" ? PATCH_TOOLS.svnPatch! : undefined;
    if (!tool) return NO_PATCH;
    const args = patchArgs(rest.slice(at + 1), tool);
    if (help(args)) return NO_PATCH;
    if (sub === "apply") {
      if (args.flags.has("cached")) return NO_PATCH;
      const reporting = ["check", "stat", "numstat", "summary"].some((flag) => args.flags.has(flag));
      if (reporting && !args.flags.has("apply")) return NO_PATCH;
    }
    if (sub === "am" && ["abort", "skip", "quit", "show-current-patch"].some((flag) => args.flags.has(flag))) return NO_PATCH;
    if (sub === "import" && args.flags.has("bypass")) return NO_PATCH;
    if (sub === "patch" && args.flags.has("dry-run")) return NO_PATCH;
    const repository = args.opts.get("repository")?.at(-1) ?? args.opts.get("cwd")?.at(-1);
    if (repository) base = path.resolve(dir, repository);
    const directory = args.opts.get("directory")?.at(-1);
    const targetBase = sub === "patch" && args.pos[1] ? path.resolve(base, args.pos[1])
      : directory ? path.resolve(base, directory) : base;
    const sources = sub === "patch" ? (args.pos[0] ? [args.pos[0]] : stdinSource(args))
      : args.pos.length ? args.pos : stdinSource(args);
    return fromSources(sources, stripOf(args, tool), targetBase, args, sourceDir);
  }
  return NO_PATCH;
}

/** A file an earlier segment makes, beyond the writes counted below: the destination of a copy, move, install or link, a `dd` output, a download's output file. Only used to tell that a later patch source is not the file now on disk. */
function madeFiles(words: string[], dir: string): string[] {
  const [verb, ...rest] = words;
  const operands = rest.filter((word) => !word.startsWith("-"));
  if ((verb === "cp" || verb === "mv" || verb === "install" || verb === "ln") && operands.length > 1) {
    return [path.resolve(dir, operands.at(-1)!)];
  }
  if (verb === "dd") {
    const of = rest.find((word) => word.startsWith("of="));
    return of ? [path.resolve(dir, of.slice(3))] : [];
  }
  if (verb === "curl" || verb === "wget") {
    const at = rest.findIndex((word) => /^(?:-o|--output|-O|--output-document)$/.test(word));
    const attached = rest.find((word) => /^(?:--output|--output-document)=/.test(word));
    const target = at !== -1 ? rest[at + 1] : attached?.slice(attached.indexOf("=") + 1);
    return target && target !== "-" ? [path.resolve(dir, target)] : [];
  }
  return [];
}

/**
 * What a shell command line writes, segment by segment in the order it runs, and whether a patch it applies
 * has a source that cannot be read in full here. Each segment's writes join the files made so far, so a
 * patch source an earlier segment writes is unknown rather than read stale.
 */
function shellPlan(line: string, cwd: string): PatchPlan {
  const prior = new Set<string>();
  const writes: string[] = [];
  let unknown = false;
  for (const { words, dir, writes: redirects, input, heredoc } of segments(line, cwd)) {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const own = [...redirects, ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean)
      .map((target) => path.resolve(dir, target));
    const plan = patchPlan(words, dir, input, heredoc === true, new Set([...prior, ...own]));
    writes.push(...own, ...plan.writes);
    unknown = unknown || plan.unknown;
    for (const file of [...own, ...plan.writes, ...madeFiles(words, dir)]) prior.add(file);
  }
  return { writes, unknown };
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the header targets of a patch application, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return shellPlan(line, cwd).writes;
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
const UNKNOWN_PATCH_REASON = "This applies a patch whose source cannot be read in full here (a pipe, a process substitution, a file made earlier in the same command, or a missing or oversized patch), so the files it writes cannot be checked against the owned files and recorded evidence. Apply it from a patch file that already exists, or confirm the patch writes neither.";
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
  const plan = shellPlan(line, cwd);
  for (const target of plan.writes) {
    const owned = ownedReason(target);
    if (owned) return { kind: "deny", reason: `Not editable: ${owned}.` };
    if (EVIDENCE.test(target)) return { kind: "ask", reason: EVIDENCE_REASON };
  }
  if (plan.unknown) return { kind: "ask", reason: UNKNOWN_PATCH_REASON };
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
