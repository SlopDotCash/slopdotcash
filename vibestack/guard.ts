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

/** The paths a row touches: one list for a write or a delete, both for a rename (destination written, source removed). */
type RestorePaths = string[] | { writes: string[]; deletes: string[] };

/**
 * One version-control command that rewrites or removes the paths it names: the options that take a value, the flag
 * options, and which of its operands it touches. A whole-tree form with no named path (`git checkout main`,
 * `git pull`, `hg update -C`) is routine work naming no protected file, so no row counts it; a row counts only the
 * paths the command names, past the options that decide whether it touches the working tree at all (`--staged`
 * alone is the index, `--dry-run`/`--print` touch nothing, `git rm --cached` leaves the file). Branch creation
 * (`git checkout -b`/`-B`/`--orphan`) names a branch, not a path; a pathspec file's listed paths count as named;
 * `git clean`, the delete/remove spellings and the rename spellings (destination written, source removed) are
 * rows of the same table.
 */

interface RestoreRow {
  effect: "write" | "delete" | "rename";
  values: Set<string>;
  flags: Set<string>;
  valueLetters: Record<string, string>;
  flagLetters: Record<string, string>;
  /** The named paths, from the parsed operands and option values; empty when this spelling touches no named path. */
  paths: (parsed: Parsed, base: string) => RestorePaths;
}

interface Parsed {
  operands: string[];
  /** Operands after a bare `--`, where a checkout's paths live. */
  afterDash: string[];
  options: Set<string>;
  values: Map<string, string[]>;
}

const row = (effect: RestoreRow["effect"], values: string, flags: string, valueLetters: Record<string, string>, flagLetters: Record<string, string>,
  paths: RestoreRow["paths"] = ({ operands, afterDash }) => [...operands, ...afterDash]): RestoreRow =>
  ({ effect, values: new Set(values ? values.split(" ") : []), flags: new Set(flags ? flags.split(" ") : []), valueLetters, flagLetters, paths });

/** A pathspec file (`--pathspec-from-file`, svn `--targets`) the guard cannot read: what it names is unknown, so ask. */
const UNREADABLE_PATHSPEC = "\0unreadable-pathspec-file";
const UNREADABLE_PATHSPEC_REASON = "A pathspec file the guard cannot read may name an owned file, recorded evidence or a test: name the paths on the command line, or confirm the file's contents first.";

/** The paths a `--pathspec-from-file`/`--targets` file lists, read where the command runs; unreadable (or stdin) is the unknown marker. */
function listedPaths(parsed: Parsed, base: string): string[] {
  const out: string[] = [];
  for (const key of ["pathspec-from-file", "targets"]) {
    if (!parsed.options.has(key)) continue;
    const files = parsed.values.get(key) ?? [];
    if (!files.length) out.push(UNREADABLE_PATHSPEC);
    for (const file of files) {
      if (!file || file === "-") { out.push(UNREADABLE_PATHSPEC); continue; }
      let content: string;
      try { content = fs.readFileSync(path.resolve(base, file), "utf8"); }
      catch { out.push(UNREADABLE_PATHSPEC); continue; }
      for (const line of content.split(parsed.options.has("pathspec-file-nul") ? "\0" : /\r?\n/)) {
        if (!line) continue;
        if (line.startsWith('"') && line.endsWith('"')) { try { out.push(JSON.parse(line) as string); continue; } catch { /* keep the line as written */ } }
        out.push(line);
      }
    }
  }
  return out;
}

/** A row's named paths plus any its pathspec file lists. */
const withListedPaths = (parsed: Parsed, base: string, targets: string[]): string[] => [...targets, ...listedPaths(parsed, base)];

/** A rename's two sides: the destination written (inside it, when it is a directory that is there), each source removed. */
function renamePaths(base: string, sources: string[], dest: string | undefined): RestorePaths {
  if (!dest || !sources.length) return [];
  let writes = [dest];
  try {
    if (fs.statSync(path.resolve(base, dest)).isDirectory()) {
      writes = sources.map((source) => path.join(dest, path.basename(source.replace(/\/+$/, ""))));
    }
  } catch { /* the destination is the new name itself */ }
  return { writes, deletes: sources };
}

const RESTORE: Record<string, RestoreRow> = {
  // `git checkout [<tree-ish>] -- <path>…`, or two operands (a tree-ish and its paths), or one operand naming a
  // file that is there; one operand naming no file is a branch switch.
  // `-b`/`-B`/`--orphan` name the branch being created, never a path: `git checkout -b spec/lock.json` creates
  // that branch. Only explicit paths (after `--`, or a pathspec file) count alongside a branch creation.
  "git checkout": row("write", "conflict pathspec-from-file orphan", "force detach track no-track overwrite-ignore ours theirs merge patch quiet progress no-progress recurse-submodules no-recurse-submodules ignore-other-worktrees overlay no-overlay ignore-skip-worktree-bits pathspec-file-nul help", { b: "branch", B: "branch" }, { f: "force", q: "quiet", p: "patch", t: "track", l: "create-reflog" }, (parsed, base) => {
    const { operands, afterDash, options } = parsed;
    const named = afterDash.length ? afterDash
      : options.has("branch") || options.has("orphan") || options.has("detach") ? []
        : operands.length > 1 ? operands.slice(1)
          : operands.length === 1 && fs.existsSync(path.resolve(base, operands[0]!)) ? operands : [];
    return withListedPaths(parsed, base, named);
  }),
  "git restore": row("write", "source conflict pathspec-from-file", "staged worktree patch overlay no-overlay ignore-unmerged ours theirs merge quiet progress no-progress recurse-submodules no-recurse-submodules pathspec-file-nul help", { s: "source" }, { S: "staged", W: "worktree", p: "patch", q: "quiet" },
    (parsed, base) => parsed.options.has("staged") && !parsed.options.has("worktree") ? []
      : withListedPaths(parsed, base, [...parsed.operands, ...parsed.afterDash])),
  "git checkout-index": row("write", "prefix stage", "all force quiet index-info temp stdin help", {}, { a: "all", f: "force", q: "quiet", u: "index-info", z: "stdin" },
    ({ operands, afterDash, options, values }) => options.has("temp") ? []
      : [...operands, ...afterDash, ...(options.has("all") && values.has("prefix") ? [""] : [])]
        .map((target) => (values.get("prefix")?.at(-1) ?? "") + target)),
  "git stash push": row("write", "message pathspec-from-file", "keep-index include-untracked all patch quiet staged pathspec-file-nul help", { m: "message" }, { k: "keep-index", u: "include-untracked", a: "all", p: "patch", q: "quiet" },
    (parsed, base) => withListedPaths(parsed, base, [...parsed.operands, ...parsed.afterDash])),
  "git submodule update": row("write", "reference depth jobs", "init recursive remote force checkout rebase merge no-fetch progress recommend-shallow help", { j: "jobs" }, { q: "quiet" }),
  "git worktree remove": row("delete", "", "force help", {}, { f: "force" }, ({ operands, afterDash }) => [...operands, ...afterDash].slice(0, 1)),
  "git rm": row("delete", "pathspec-from-file", "cached dry-run force quiet ignore-unmatch pathspec-file-nul help", {}, { r: "recursive", f: "force", q: "quiet", n: "dry-run" },
    (parsed, base) => parsed.options.has("cached") || parsed.options.has("dry-run") ? []
      : withListedPaths(parsed, base, [...parsed.operands, ...parsed.afterDash])),
  // `git clean` deletes untracked paths: the pathspecs it names, or the whole tree when it names none;
  // `-n`/`--dry-run` only lists them, and `-e`'s pattern is not a path it touches.
  "git clean": row("delete", "exclude", "force directories interactive dry-run quiet ignored only-ignored help", { e: "exclude" }, { d: "directories", f: "force", i: "interactive", n: "dry-run", q: "quiet", x: "ignored", X: "only-ignored" },
    ({ operands, afterDash, options }) => options.has("dry-run") ? []
      : [...operands, ...afterDash].length ? [...operands, ...afterDash] : ["."]),
  "git mv": row("rename", "", "force dry-run verbose help", {}, { f: "force", k: "skip-errors", n: "dry-run", v: "verbose" },
    (parsed, base) => {
      const all = [...parsed.operands, ...parsed.afterDash];
      return parsed.options.has("dry-run") ? [] : renamePaths(base, all.slice(0, -1), all.at(-1));
    }),
  "hg revert": row("write", "rev date include exclude", "all dry-run no-backup subrepos help", { r: "rev", d: "date", I: "include", X: "exclude" }, { a: "all", n: "dry-run", S: "subrepos" },
    ({ operands, afterDash, options, values }) => options.has("dry-run") ? []
      : [...operands, ...afterDash, ...(values.get("include") ?? [])]),
  "hg shelve": row("write", "name message include exclude", "addremove interactive list delete cleanup keep unknown stat help", { n: "name", m: "message", I: "include", X: "exclude" }, { A: "addremove", i: "interactive", l: "list", d: "delete" },
    ({ operands, afterDash, options, values }) => options.has("list") || options.has("delete") || options.has("cleanup") ? []
      : [...operands, ...afterDash, ...(values.get("include") ?? [])]),
  "hg purge": row("delete", "include exclude", "all print abort-on-error help", { I: "include", X: "exclude" }, { p: "print" },
    ({ operands, afterDash, options, values }) => options.has("print") ? []
      : [...operands, ...afterDash, ...(values.get("include") ?? [])].length
        ? [...operands, ...afterDash, ...(values.get("include") ?? [])] : ["."]),
  "hg remove": row("delete", "include exclude", "after force subrepos help", { I: "include", X: "exclude" }, { A: "after", f: "force", S: "subrepos" },
    ({ operands, afterDash, values }) => [...operands, ...afterDash, ...(values.get("include") ?? [])]),
  "hg rename": row("rename", "include exclude", "after force subrepos help", { I: "include", X: "exclude" }, { A: "after", f: "force", S: "subrepos" },
    (parsed, base) => {
      const all = [...parsed.operands, ...parsed.afterDash];
      return renamePaths(base, [...all.slice(0, -1), ...(parsed.values.get("include") ?? [])], all.at(-1));
    }),
  "svn revert": row("write", "depth changelist config-option config-dir", "recursive quiet remove-added help", {}, { R: "recursive", q: "quiet" }),
  "svn update": row("write", "revision depth set-depth accept diff3-cmd editor-cmd config-option config-dir username password", "force parents ignore-externals quiet non-interactive help", { r: "revision" }, { q: "quiet" }),
  "svn switch": row("write", "revision depth set-depth accept diff3-cmd editor-cmd config-option config-dir username password", "force parents ignore-externals relocate quiet non-interactive help", { r: "revision" }, { q: "quiet" },
    ({ operands, afterDash, options }) => options.has("relocate") ? [] : [...operands, ...afterDash].slice(1, 2)),
  "svn resolve": row("write", "accept depth changelist config-option config-dir", "recursive quiet help", {}, { R: "recursive", q: "quiet" },
    ({ operands, afterDash, values }) => { const accept = values.get("accept")?.at(-1); return accept && accept !== "working" ? [...operands, ...afterDash] : []; }),
  "svn cleanup": row("delete", "diff3-cmd config-option config-dir", "remove-unversioned remove-ignored vacuum-pristines include-externals quiet help", {}, { q: "quiet" },
    ({ operands, afterDash, options }) => options.has("remove-unversioned") || options.has("remove-ignored")
      ? ([...operands, ...afterDash].length ? [...operands, ...afterDash] : ["."]) : []),
  "svn delete": row("delete", "targets changelist config-option config-dir", "force keep-local quiet help", {}, { q: "quiet" },
    (parsed, base) => parsed.options.has("keep-local") ? []
      : withListedPaths(parsed, base, [...parsed.operands, ...parsed.afterDash])),
  "svn move": row("rename", "targets changelist config-option config-dir", "force parents quiet help", {}, { q: "quiet" },
    (parsed, base) => {
      const all = [...parsed.operands, ...parsed.afterDash];
      return renamePaths(base, [...all.slice(0, -1), ...listedPaths(parsed, base)], all.at(-1));
    }),
  "jj restore": row("write", "from to changes-in", "interactive restore-descendants help", { f: "from", t: "to", c: "changes-in" }, { i: "interactive" }),
  "darcs revert": row("write", "patch tag from-patch from-tag to-patch to-tag match", "all dry-run verbose quiet help", { p: "patch", t: "tag", m: "match" }, { a: "all", v: "verbose", q: "quiet" },
    ({ operands, afterDash, options }) => options.has("dry-run") ? [] : [...operands, ...afterDash]),
};

/** A version-control tool's global options, before its subcommand: which take a value, and which move where it runs. */
const VCS_GLOBALS: Record<string, { values: Set<string>; valueLetters: string; moves: Set<string>; moveLetters: string }> = {
  git: { values: new Set(["git-dir", "work-tree", "namespace", "exec-path", "config-env", "super-prefix"]), valueLetters: "c", moves: new Set(["work-tree"]), moveLetters: "C" },
  hg: { values: new Set(["repository", "cwd", "config", "color", "pager", "encoding", "encodingmode"]), valueLetters: "R", moves: new Set(["repository", "cwd"]), moveLetters: "R" },
  jj: { values: new Set(["repository", "at-operation", "color"]), valueLetters: "R", moves: new Set(["repository"]), moveLetters: "R" },
  svn: { values: new Set(), valueLetters: "", moves: new Set(), moveLetters: "" },
  darcs: { values: new Set(), valueLetters: "", moves: new Set(), moveLetters: "" },
};

/** The subcommand spellings that are another row's name. */
const VCS_ALIASES: Record<string, string> = {
  "svn up": "svn update", "svn sw": "svn switch",
  "svn rm": "svn delete", "svn remove": "svn delete", "svn del": "svn delete",
  "svn mv": "svn move", "svn rename": "svn move", "svn ren": "svn move",
  "hg rm": "hg remove", "hg mv": "hg rename",
};

/**
 * A command's operands and options read as its tool reads them: `--` ends options, `--name=value` and a short
 * cluster's last letter carry values, an unambiguous abbreviation of a long option is that option, and an option
 * the row does not name takes no value, so the word after it stays an operand.
 */
function parseRestore(args: string[], { values, flags, valueLetters, flagLetters }: RestoreRow): Parsed {
  const parsed: Parsed = { operands: [], afterDash: [], options: new Set(), values: new Map() };
  const longs = [...values, ...flags];
  const nameOf = (word: string) => {
    const name = word.slice(2).split("=", 1)[0]!;
    if (values.has(name) || flags.has(name)) return name;
    const matches = longs.filter((long) => long.startsWith(name));
    return matches.length === 1 ? matches[0] : undefined;
  };
  const record = (name: string, value: string | undefined) => {
    parsed.options.add(name);
    if (value !== undefined) parsed.values.set(name, [...(parsed.values.get(name) ?? []), value]);
  };
  let dashed = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (dashed) { parsed.afterDash.push(word); continue; }
    if (word === "--") { dashed = true; continue; }
    if (word.startsWith("--") && word.length > 2) {
      const name = nameOf(word);
      if (name === undefined) continue;
      if (values.has(name)) record(name, word.includes("=") ? word.slice(word.indexOf("=") + 1) : args[++at]);
      else record(name, undefined);
      continue;
    }
    if (word.startsWith("-") && word.length > 1 && word !== "-") {
      const letters = [...word.slice(1)];
      for (let i = 0; i < letters.length; i++) {
        const letter = letters[i]!;
        if (valueLetters[letter]) {
          const rest = letters.slice(i + 1).join("").replace(/^=/, "");
          record(valueLetters[letter], rest || args[++at]);
          break;
        }
        if (flagLetters[letter]) record(flagLetters[letter], undefined);
      }
      continue;
    }
    parsed.operands.push(word);
  }
  return parsed;
}

/**
 * The files a named pathspec names, resolved where the command runs: git's `:(top)`/`:/` are the project's root,
 * an exclusion (`:!`, `:(exclude)`) names no file it touches, and a pattern prefix (`glob:`, `path:`) is the
 * tool's spelling of the path after it; a pattern that names no literal path (`re:`, `set:`) counts nothing.
 * A wildcard pathspec (`spec/*.json`) names every file there it matches, as the tool reads it, so it is
 * expanded against the tree; when nothing there matches (the file it would restore is gone), the directory
 * the pattern is rooted in is what it names.
 */
function namedPaths(word: string, base: string): string[] {
  if (!word || word === "-") return [];
  let target = word, root = false;
  const magic = /^:\(([^)]*)\)(.*)$/.exec(word);
  if (magic) {
    const kinds = magic[1]!.split(",").map((kind) => kind.split(":", 1)[0]);
    if (kinds.includes("exclude")) return [];
    root = kinds.includes("top");
    target = magic[2]!;
  } else if (/^:[/!]/.test(word) || word.startsWith(":^")) {
    if (word[1] !== "/") return [];
    root = true;
    target = word.slice(2);
  } else {
    const pattern = /^([a-z]+):(.*)$/.exec(word);
    if (pattern && ["glob", "path", "rootglob", "relglob", "relpath", "file"].includes(pattern[1]!)) target = pattern[2]!;
    else if (pattern && ["re", "set", "listfile"].includes(pattern[1]!)) return [];
  }
  if (!target) return [];
  const from = root ? projectOf(path.join(base, "-")) ?? base : base;
  if (!/(?<!\\)[*?[]/.test(target)) return [path.resolve(from, target)];
  return expandWildcard(path.resolve(from, target));
}

/** A wildcard pathspec expanded against the tree under its static prefix; the prefix itself when nothing matches. */
function expandWildcard(pattern: string): string[] {
  const firstWild = pattern.search(/(?<!\\)[*?[]/);
  const slash = pattern.lastIndexOf("/", firstWild);
  const prefix = slash <= 0 ? "/" : pattern.slice(0, slash);
  let source = "^";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "\\" && i + 1 < pattern.length) source += pattern[++i]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "*") source += ".*";
    else if (c === "?") source += "[^/]";
    else if (c === "[") {
      let j = i + 1;
      if (pattern[j] === "!" || pattern[j] === "^") j++;
      if (pattern[j] === "]") j++;
      while (j < pattern.length && pattern[j] !== "]") j++;
      if (j >= pattern.length) source += "\\[";
      else {
        const body = pattern.slice(i + 1, j).replace(/^!/, "^").replace(/\\/g, "\\\\");
        source += `[${body}]`;
        i = j;
      }
    } else source += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  const matches = new RegExp(`${source}$`);
  const out: string[] = [];
  let visited = 0;
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= 500 || ++visited > 5000) return;
      const candidate = path.join(dir, entry.name);
      if (matches.test(candidate)) out.push(candidate);
      if (entry.isDirectory() && entry.name !== ".git" && entry.name !== "node_modules") walk(candidate);
    }
  };
  let prefixIsDir = false;
  try { prefixIsDir = fs.statSync(prefix).isDirectory(); } catch { /* rooted in a directory that is not there */ }
  if (prefixIsDir) walk(prefix);
  else if (matches.test(prefix)) out.push(prefix);
  return out.length ? out : [prefix];
}

/** The files one segment's version-control command writes and deletes, by the paths it names. */
function vcsEffects(words: string[], dir: string): { writes: string[]; deletes: string[]; unknown: boolean } {
  const none = { writes: [], deletes: [], unknown: false };
  const tool = (words[0] ?? "").replace(/\.(?:exe|cmd|bat)$/i, "");
  const globals = VCS_GLOBALS[tool];
  if (!globals) return none;
  let base = dir, at = 1;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (!word.startsWith("-") || word === "-") break;
    if (word === "--") { at++; break; }
    if (word.startsWith("--")) {
      const name = word.slice(2).split("=", 1)[0]!;
      const value = word.includes("=") ? word.slice(word.indexOf("=") + 1) : globals.values.has(name) ? words[++at] : undefined;
      if (value !== undefined && globals.moves.has(name)) base = path.resolve(base, value);
      continue;
    }
    const letters = [...word.slice(1)];
    let consumedNext = false;
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if (globals.valueLetters.includes(letter) || globals.moveLetters.includes(letter)) {
        const rest = letters.slice(i + 1).join("").replace(/^=/, "");
        const value = rest || words[at + 1];
        if (!rest) consumedNext = true;
        if (value !== undefined && globals.moveLetters.includes(letter)) base = path.resolve(base, value);
        break;
      }
    }
    if (consumedNext) at++;
  }
  let sub = words[at];
  if (!sub) return none;
  let args = words.slice(at + 1);
  // Two-word subcommands: `git stash push`, `git worktree remove`, `git submodule update`.
  if (tool === "git" && ["stash", "worktree", "submodule"].includes(sub) && args[0] && !args[0].startsWith("-")) {
    sub = `${sub} ${args[0]}`;
    args = args.slice(1);
  }
  const key = VCS_ALIASES[`${tool} ${sub}`] ?? `${tool} ${sub}`;
  const found = RESTORE[key];
  if (!found) return none;
  const targets = found.paths(parseRestore(args, found), base);
  const rawWrites = Array.isArray(targets) ? (found.effect === "write" ? targets : []) : targets.writes;
  const rawDeletes = Array.isArray(targets) ? (found.effect === "delete" ? targets : []) : targets.deletes;
  const expand = (list: string[]) => list.filter((target) => target !== UNREADABLE_PATHSPEC)
    .flatMap((target) => namedPaths(target, base));
  return {
    writes: expand(rawWrites), deletes: expand(rawDeletes),
    unknown: [...rawWrites, ...rawDeletes].includes(UNREADABLE_PATHSPEC),
  };
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the paths a version-control restore names, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes.filter(Boolean).map((target) => path.resolve(dir, target)),
      ...(edits ? rest.filter((word) => !word.startsWith("-")).map((target) => path.resolve(dir, target)) : []),
      ...vcsEffects(words, dir).writes];
  });
}

/** The files a shell command line deletes: the operands of `rm` and `unlink`, and the paths a version-control removal names, each resolved where it runs. */
export function shellDeletes(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir }) => {
    const [verb, ...rest] = words;
    const plain = verb === "rm" || verb === "unlink"
      ? rest.filter((word) => !word.startsWith("-")).map((target) => path.resolve(dir, target)) : [];
    return [...plain, ...vcsEffects(words, dir).deletes];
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
  for (const { words, dir } of segments(line, cwd)) {
    if (vcsEffects(words, dir).unknown) return { kind: "ask", reason: UNREADABLE_PATHSPEC_REASON };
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
