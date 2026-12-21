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

interface FormatSpec {
  mode?: "default" | "flag";
  subs?: Record<string, FormatSpec>;
  subSeq?: string[];
  subOptional?: string[];
  suppressSubs?: string[];
  writeLong?: string[];
  writeShort?: string;
  suppressLong?: string[];
  suppressShort?: string;
  longValues?: string[];
  shortValues?: string;
  singleLong?: string[];
  singleLongValues?: string[];
  optionalLong?: string[];
  fileLong?: string[];
  fileShort?: string;
  fileNeedsWrite?: boolean;
  dirOfLong?: string[];
  noOperand?: string;
  skipOperands?: number;
  skipUnless?: string[];
  writeOption?: Record<string, string>;
  suppressOption?: Record<string, string>;
  suppressShortOption?: Record<string, string>;
  afterDashCheck?: boolean;
}

const formatTable = (spec: FormatSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const FORMAT: Record<string, FormatSpec> = Object.assign(Object.create(null), {
  ...formatTable({ mode: "flag", writeLong: ["write"], writeShort: "w", suppressLong: ["check", "list-different"], suppressShort: "cl", longValues: ["config", "ignore-path", "parser", "stdin-filepath", "log-level", "plugin", "tab-width", "print-width", "trailing-comma", "arrow-parens", "end-of-line", "prose-wrap", "cache-location", "cache-strategy"] }, ["prettier"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], suppressLong: ["fix-dry-run"], longValues: ["config", "ext", "ignore-pattern", "format", "output-file", "rule", "plugin", "parser", "max-warnings", "cache-location", "cache-strategy", "flag", "env", "global"], shortValues: "cfo", noOperand: "." }, ["eslint"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["config", "ignore-path", "formatter", "custom-syntax", "report-output-file", "max-warnings", "cache-location"], shortValues: "f" }, ["stylelint"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["config", "ignore", "output"], shortValues: "co" }, ["markdownlint"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["config"] }, ["markdownlint-cli2"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["config", "rule", "preset", "format", "output-file", "ignore-path", "plugin"] }, ["textlint"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["config", "format", "deny", "allow", "warn", "threads", "ignore-pattern"], noOperand: "." }, ["oxlint"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["parser", "env", "global", "plugin", "ignore", "filename"], noOperand: "." }, ["standard", "semistandard"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["config", "reporter", "filename", "ignore", "extends"], noOperand: "." }, ["xo"]),
  ...formatTable({ mode: "flag", writeLong: ["replace"], longValues: ["transform"] }, ["lebab"]),
  ...formatTable({ suppressLong: ["check"], longValues: ["ignore"], noOperand: "package.json" }, ["sort-package-json"]),
  ...formatTable({ suppressLong: ["dry-run"], longValues: ["config"], shortValues: "c" }, ["csscomb"]),
  ...formatTable({ mode: "flag", writeLong: ["write"], writeShort: "w", longValues: ["config-path", "files-max-size", "diagnostic-level"], noOperand: ".", subs: { format: {}, lint: {}, check: {} } }, ["biome"]),
  ...formatTable({ longValues: ["config", "plugins"], noOperand: ".", subs: { fmt: {} } }, ["dprint"]),
  ...formatTable({ longValues: ["config", "rules-tags", "rules-exclude", "rules-include", "ignore"], subs: { fmt: { suppressLong: ["check"], noOperand: "." }, lint: { mode: "flag", writeLong: ["fix"], noOperand: "." } } }, ["deno"]),
  ...formatTable({ suppressLong: ["check", "diff"], longValues: ["config", "line-length", "target-version", "exclude", "include", "required-version", "workers", "cache-dir"], shortValues: "lW" }, ["black", "pyink"]),
  ...formatTable({ longValues: ["config", "select", "ignore", "extend-select", "extend-ignore", "target-version", "line-length", "output-format", "exclude", "extend-exclude", "cache-dir", "fixable", "unfixable", "per-file-ignores"], subs: { format: { suppressLong: ["check", "diff"], noOperand: "." }, check: { mode: "flag", writeLong: ["fix", "fix-only"], noOperand: "." } } }, ["ruff"]),
  ...formatTable({ suppressLong: ["check-only", "check", "diff"], longValues: ["profile", "settings-path", "line-length", "src", "skip", "extend-skip", "known-first-party", "known-third-party", "known-local-folder", "multi-line-output", "indent", "directory", "filename", "jobs"], shortValues: "lpj" }, ["isort"]),
  ...formatTable({ mode: "flag", writeLong: ["in-place"], writeShort: "i", longValues: ["style", "exclude", "lines", "parallel"], shortValues: "p" }, ["yapf"]),
  ...formatTable({ mode: "flag", writeLong: ["in-place"], writeShort: "i", longValues: ["max-line-length", "select", "ignore", "exclude", "jobs"], shortValues: "j" }, ["autopep8"]),
  ...formatTable({ mode: "flag", writeLong: ["in-place"], writeShort: "i", longValues: ["wrap-summaries", "wrap-descriptions", "config", "exclude", "range"] }, ["docformatter"]),
  ...formatTable({}, ["pyupgrade"]),
  ...formatTable({ longValues: ["application-directories", "add-import", "remove-import", "replace-import"] }, ["reorder-python-imports"]),
  ...formatTable({ mode: "flag", writeLong: ["in-place"], writeShort: "i", longValues: ["exclude", "imports"] }, ["autoflake"]),
  ...formatTable({ subs: { format: {} } }, ["usort", "ufmt"]),
  ...formatTable({ longValues: ["dialect", "rules", "exclude-rules", "config", "templater", "processes", "library-path"], shortValues: "p", noOperand: ".", subs: { fix: {} } }, ["sqlfluff"]),
  ...formatTable({ mode: "flag", writeLong: ["inplace"], writeShort: "i", fileLong: ["output"], fileShort: "o", longValues: ["config", "format-type", "keyword-case", "function-case", "type-case", "placeholder", "wrap-limit", "wrap-after", "wrap-before", "spaces", "extra-function", "extra-keyword", "extra-type"] }, ["pg_format"]),
  ...formatTable({ suppressLong: ["check"], longValues: ["wrap", "extensions", "codeformatters", "end-of-line", "config"] }, ["mdformat"]),
  ...formatTable({ mode: "flag", writeLong: ["write-changes"], writeShort: "w", longValues: ["ignore-words", "ignore-words-list", "skip", "exclude-file", "builtin", "quiet-level", "config", "format"], shortValues: "qxL", noOperand: "." }, ["codespell"]),
  ...formatTable({ mode: "flag", writeLong: ["write-changes"], writeShort: "w", longValues: ["config", "format", "locale", "threads", "exclude"], noOperand: "." }, ["typos"]),
  ...formatTable({ mode: "flag", writeShort: "w", longValues: ["locale", "source"] }, ["misspell"]),
  ...formatTable({ mode: "flag", writeShort: "w", shortValues: "r", longValues: ["lang"] }, ["gofmt", "gofumpt"]),
  ...formatTable({ mode: "flag", writeShort: "w", singleLong: ["format-only"], singleLongValues: ["local", "srcdir"] }, ["goimports"]),
  ...formatTable({ mode: "flag", writeShort: "w", longValues: ["max-len", "base-formatter", "tab-len"], shortValues: "m" }, ["golines"]),
  ...formatTable({ shortValues: "s", longValues: ["section", "cfg-file", "default-section", "alias"], subs: { write: {} } }, ["gci"]),
  ...formatTable({ subs: { fmt: { suppressShort: "n", noOperand: "." } } }, ["go"]),
  ...formatTable({ suppressLong: ["check"], suppressOption: { emit: "stdout" }, longValues: ["edition", "config-path", "emit", "color", "error-format", "config", "file-lines"] }, ["rustfmt"]),
  ...formatTable({ longValues: ["package", "features", "manifest-path", "target-dir", "color", "message-format", "jobs"], shortValues: "pj", subs: { fmt: { suppressLong: ["check"], dirOfLong: ["manifest-path"], noOperand: ".", afterDashCheck: true } } }, ["cargo"]),
  ...formatTable({ mode: "flag", writeShort: "i", suppressLong: ["dry-run"], longValues: ["style", "fallback-style", "lines", "assume-filename"], singleLongValues: ["style", "fallback-style", "lines", "assume-filename"] }, ["clang-format"]),
  ...formatTable({ suppressLong: ["dry-run"], longValues: ["options", "style", "suffix", "exclude", "project", "indent", "align-pointer", "align-reference", "min-conditional-indent", "max-continuation-indent"] }, ["astyle"]),
  ...formatTable({ mode: "flag", writeLong: ["replace"], fileShort: "f", fileNeedsWrite: true, shortValues: "c", longValues: ["suffix", "prefix"] }, ["uncrustify"]),
  ...formatTable({ mode: "flag", writeLong: ["write"], writeShort: "w", suppressLong: ["list", "diff"], suppressShort: "ld", longValues: ["indent", "language-dialect", "filename"], shortValues: "i", singleLongValues: ["ln"] }, ["shfmt"]),
  ...formatTable({ mode: "flag", writeLong: ["replace"], suppressLong: ["check", "transform", "suggest"] }, ["shellharden"]),
  ...formatTable({ mode: "flag", writeLong: ["auto-correct", "autocorrect", "auto-correct-all", "autocorrect-all"], writeShort: "aA", suppressLong: ["dry-run"], longValues: ["config", "only", "except", "require", "format", "fail-level", "cache-root", "parallel", "jobs", "stdin-file-path"], shortValues: "crfo", noOperand: "." }, ["rubocop"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], longValues: ["config", "format", "only", "except", "require"], noOperand: "." }, ["standardrb"]),
  ...formatTable({ mode: "flag", writeLong: ["autocorrect"], writeShort: "a", longValues: ["config", "format", "enable-linters", "disable-linters", "glob", "stdin-file-path", "fail-level"] }, ["erb_lint"]),
  ...formatTable({ longValues: ["print-width", "trailing-comma", "plugins", "config", "ignore-files"], subs: { write: {} } }, ["stree"]),
  ...formatTable({ longValues: ["config", "rules", "path-mode", "using-cache", "format", "diff-format", "jobs", "cache-file"], noOperand: ".", subs: { fix: { suppressLong: ["dry-run"] } } }, ["php-cs-fixer"]),
  ...formatTable({ suppressLong: ["test"], longValues: ["config", "preset", "processes", "cache-file"], noOperand: "." }, ["pint"]),
  ...formatTable({ longValues: ["standard", "extensions", "exclude", "encoding", "tab-width", "report-file", "report", "sniffs", "exclude-sniffs", "runtime-set", "bootstrap", "severity", "error-severity", "warning-severity", "basepath", "parallel", "cache"] }, ["phpcbf"]),
  ...formatTable({ suppressLong: ["dry-run"], longValues: ["config", "output-format", "autoload-file", "only", "skip", "jobs", "cache-dir"], subOptional: ["process"], suppressSubs: ["clear-cache", "list-rules", "setup-ci", "custom-rule", "generate-config", "validate", "list"], noOperand: "." }, ["rector"]),
  ...formatTable({ mode: "flag", writeLong: ["replace"], writeShort: "i", longValues: ["lines", "offset", "length", "assume-filename"] }, ["google-java-format", "palantir-java-format"]),
  ...formatTable({ noOperand: ".", subs: { apply: {} } }, ["spring-javaformat"]),
  ...formatTable({ mode: "flag", writeLong: ["format"], writeShort: "F", longValues: ["editorconfig", "reporter", "log-level", "baseline", "code-style", "limit"], noOperand: "." }, ["ktlint"]),
  ...formatTable({ suppressLong: ["dry-run", "set-exit-if-changed"], longValues: ["max-width", "block-indent", "continuation-indent"] }, ["ktfmt"]),
  ...formatTable({ suppressLong: ["test", "check"], suppressOption: { mode: "check" }, longValues: ["config", "exclude", "files", "mode", "assume-filename"], noOperand: "." }, ["scalafmt"]),
  ...formatTable({ mode: "flag", writeLong: ["auto-correct"], fileLong: ["input"], fileShort: "i", fileNeedsWrite: true, longValues: ["config", "baseline", "excludes", "report", "max-issues", "jvm-target", "language-version", "api-version"] }, ["detekt"]),
  ...formatTable({ suppressLong: ["lint", "dryrun", "dry-run"], fileLong: ["output"], longValues: ["config", "indent", "swiftversion", "rules", "exclude", "header", "linebreaks", "commas", "trimwhitespace", "wrapping", "importgrouping", "trailingclosures", "indentcase", "stripunusedargs", "wrapparameters", "wrapcollections", "wrapreturntype", "wrapconditions", "wrapternary", "wraparguments", "disable", "enable", "options", "range", "output", "cache-path", "jobs"] }, ["swiftformat"]),
  ...formatTable({ longValues: ["configuration", "assume-filename"], subs: { format: { mode: "flag", writeLong: ["in-place"], writeShort: "i" } } }, ["swift-format"]),
  ...formatTable({ mode: "flag", writeLong: ["fix", "autocorrect"], longValues: ["config", "reporter", "output", "format", "baseline", "cache-path", "jobs", "compiler-log-path", "disable", "only"], noOperand: "." }, ["swiftlint"]),
  ...formatTable({ longValues: ["line-length", "output", "language-version", "page-width", "trailing-commas", "indent"], shortValues: "lo", subs: { format: { suppressOption: { output: "none" }, suppressShortOption: { o: "none" } }, fix: { mode: "flag", writeLong: ["apply"], suppressLong: ["dry-run"] } } }, ["dart", "flutter"]),
  ...formatTable({ longValues: ["dot-formatter", "inputs", "exclude", "stdin-filename"], noOperand: ".", subs: { format: { suppressLong: ["check-formatted", "check-equivalent"] } } }, ["mix"]),
  ...formatTable({ mode: "flag", writeLong: ["write"], writeShort: "w", suppressLong: ["check", "verify"], longValues: ["print-width", "config", "output", "exclude"] }, ["erlfmt"]),
  ...formatTable({ mode: "flag", writeShort: "i", writeOption: { mode: "inplace" }, suppressOption: { mode: "check" }, longValues: ["mode", "config", "ghc-opt", "start-line", "end-line", "stdin-input-file", "package", "cabal-project-dir", "fixity", "operator"] }, ["ormolu", "fourmolu"]),
  ...formatTable({ longValues: ["style", "line-length", "indent-size", "tab-size"] }, ["hindent"]),
  ...formatTable({ mode: "flag", writeShort: "i", longValues: ["config"], shortValues: "c" }, ["stylish-haskell"]),
  ...formatTable({ mode: "flag", writeOption: { "write-mode": "inplace" }, longValues: ["write-mode", "config-file", "indent", "columns"] }, ["brittany"]),
  ...formatTable({ mode: "flag", writeLong: ["inplace"], writeShort: "i", longValues: ["profile", "config", "margin", "indent", "module-item-spacing", "max-indent", "name", "input", "output"] }, ["ocamlformat"]),
  ...formatTable({ longValues: ["root", "profile", "build-dir", "only-packages", "display", "promotion-file", "diff-command"], subs: { fmt: { suppressLong: ["preview"], noOperand: "." } } }, ["dune"]),
  ...formatTable({ mode: "flag", writeLong: ["yes"], fileLong: ["output"], longValues: ["elm-version", "output"] }, ["elm-format"]),
  ...formatTable({ mode: "flag", writeLong: ["fix", "fix-all-without-prompt"], longValues: ["config", "template", "report", "ignore-dirs", "fix-limit", "namespace", "elmjson", "compiler", "elm-format-path"], noOperand: "." }, ["elm-review"]),
  ...formatTable({ suppressLong: ["check"], longValues: ["config-path", "indent-type", "indent-width", "line-endings", "quote-style", "call-parentheses", "column-width", "range-start", "range-end", "glob", "stdin-filepath"] }, ["stylua"]),
  ...formatTable({ mode: "flag", writeShort: "i", longValues: ["config", "indent-width", "column-limit", "tab-width", "continuation-indent-width", "line-separator", "column-table-limit", "table-sep"], shortValues: "c" }, ["lua-format"]),
  ...formatTable({ subs: { fmt: { suppressLong: ["check", "ast-check"] } } }, ["zig"]),
  ...formatTable({ subs: { format: { suppressLong: ["check"] } } }, ["gleam"]),
  ...formatTable({ suppressLong: ["check"], subSeq: ["tool", "format"] }, ["crystal"]),
  ...formatTable({ subs: { fmt: { mode: "flag", writeShort: "w", suppressLong: ["check", "diff"] } } }, ["v"]),
  ...formatTable({ mode: "flag", writeShort: "w", suppressLong: ["check", "diff"], longValues: ["config"] }, ["odinfmt"]),
  ...formatTable({ longValues: ["indent", "maxLineLen", "outDir"] }, ["nimpretty"]),
  ...formatTable({ longValues: ["config"], subs: { fix: {} } }, ["cljfmt"]),
  ...formatTable({ mode: "flag", writeShort: "w", longValues: ["style", "width"], shortValues: "c" }, ["zprint"]),
  ...formatTable({ longValues: ["config", "option", "stdin-filepath"], noOperand: ".", subs: { format: { suppressLong: ["check", "diff"] } } }, ["taplo", "tombi"]),
  ...formatTable({ suppressLong: ["lint", "dry"], singleLong: ["lint", "dry", "quiet", "debug"], singleLongValues: ["conf", "output_format", "stdin_path"], longValues: ["conf", "output-format", "stdin-path"], noOperand: "." }, ["yamlfmt"]),
  ...formatTable({ mode: "flag", writeLong: ["inplace"], writeShort: "i", subOptional: ["eval"], skipOperands: 1, longValues: ["output-format", "input-format", "indent", "from-file", "split-exp", "header", "xml-attribute-prefix", "xml-content-name", "properties-separator"], shortValues: "op" }, ["yq"]),
  ...formatTable({ suppressLong: ["check"], suppressOption: { write: "false" }, singleLong: ["check", "recursive", "diff", "no-color"], singleLongValues: ["write"], noOperand: ".", subs: { fmt: {} } }, ["terraform", "tofu"]),
  ...formatTable({ suppressLong: ["check"], suppressOption: { write: "false" }, singleLong: ["check", "recursive", "diff"], singleLongValues: ["write"], subs: { fmt: {} } }, ["packer"]),
  ...formatTable({ longValues: ["terragrunt-working-dir", "working-dir", "terragrunt-config", "config"], subs: { hclfmt: { suppressLong: ["check", "diff"], noOperand: "." } } }, ["terragrunt"]),
  ...formatTable({ suppressLong: ["check"], longValues: ["exclude", "threads"] }, ["alejandra"]),
  ...formatTable({ suppressLong: ["check"], longValues: ["width"] }, ["nixpkgs-fmt"]),
  ...formatTable({ mode: "flag", writeLong: ["edit"], writeShort: "e", longValues: ["exclude"] }, ["deadnix"]),
  ...formatTable({ longValues: ["config", "format"], subs: { fix: {} } }, ["statix"]),
  ...formatTable({ longValues: ["exclude-path", "path", "config", "error-format", "timeout"], subs: { format: { mode: "flag", writeLong: ["write"], writeShort: "w", suppressLong: ["diff"], suppressShort: "d", fileLong: ["path"], fileNeedsWrite: true } } }, ["buf"]),
  ...formatTable({ longValues: ["schema"], subs: { format: { fileLong: ["schema"], noOperand: "prisma/schema.prisma" } } }, ["prisma"]),
  ...formatTable({ mode: "flag", writeShort: "i", longValues: ["config-file", "command-case", "keyword-case", "line-width", "tab-size", "max-subgroups", "min-prefix-chars", "max-prefix-chars", "line-ending", "literal-comment-pattern", "fence-pattern", "ruler-pattern"], shortValues: "c" }, ["cmake-format"]),
  ...formatTable({ mode: "flag", writeLong: ["in-place"], writeShort: "i", suppressLong: ["check", "diff"], longValues: ["config", "definitions", "line-length", "indent", "sort", "workers"] }, ["gersemi"]),
  ...formatTable({ subs: { format: { suppressLong: ["check"] } } }, ["air"]),
  ...formatTable({ longValues: ["title", "maxlevel", "mode", "entryprefix"] }, ["doctoc"]),
  ...formatTable({ mode: "flag", writeShort: "i", longValues: ["maxdepth", "bullets", "append"] }, ["markdown-toc"]),
  ...formatTable({ mode: "flag", writeLong: ["backup-and-modify-in-place"], writeShort: "b", fileShort: "o", longValues: ["profile", "output"], singleLongValues: ["pro", "profile"] }, ["perltidy"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], optionalLong: ["fix"], suppressOption: { fix: "none" }, longValues: ["profile", "config-file", "skip-list", "warn-list", "tags", "exclude", "format", "project-dir"], shortValues: "c", noOperand: "." }, ["ansible-lint"]),
  ...formatTable({ mode: "flag", writeLong: ["autofix"], suppressLong: ["dryrun"], subOptional: ["scan"], longValues: ["config", "pattern", "lang", "exclude", "include", "severity", "metrics", "timeout", "jobs", "output", "replacement", "fix-regex", "max-target-bytes", "max-memory", "optimization"], shortValues: "eo" }, ["semgrep"]),
  ...formatTable({ mode: "flag", writeLong: ["update-all"], writeShort: "U", subOptional: ["run"], longValues: ["pattern", "rewrite", "lang", "config", "globs", "threads", "selector", "strictness", "rule", "filter", "report-style", "format", "output", "context", "before", "after", "max-results"], shortValues: "prlC" }, ["ast-grep", "sg"]),
  ...formatTable({ mode: "flag", writeLong: ["in-place"], singleLong: ["in-place", "stdin", "verbose", "diff", "json-lines", "count"], singleLongValues: ["matcher", "timeout", "extensions", "match", "rewrite", "rule", "custom-matcher", "file-extensions", "directory", "exclude-dir", "exclude-file", "exclude-extensions", "exclude-pattern"], skipOperands: 2, skipUnless: ["match", "rewrite"] }, ["comby"]),
  ...formatTable({ longValues: ["skip-check", "exclude"], noOperand: ".", subs: { fix: {} } }, ["dotenv-linter"]),
  ...formatTable({ mode: "flag", writeLong: ["fix"], optionalLong: ["fix"], longValues: ["config", "format", "persona", "min-severity", "collect"], noOperand: "." }, ["zizmor"]),
  ...formatTable({ longValues: ["include", "exclude", "verbosity", "diagnostics", "binarylog", "report"], subs: { format: { subOptional: ["whitespace", "style", "analyzers"], suppressLong: ["verify-no-changes"], fileLong: ["include"], noOperand: "." } } }, ["dotnet"]),
});

interface FormatScan {
  operands: string[];
  flags: Set<string>;
  long: Set<string>;
  opts: Map<string, string[]>;
  afterDash: string[];
}

function formatScan(args: string[], spec: FormatSpec): FormatScan {
  const scan: FormatScan = { operands: [], flags: new Set(), long: new Set(), opts: new Map(), afterDash: [] };
  const put = (key: string, value: string) => scan.opts.set(key, [...(scan.opts.get(key) ?? []), value]);
  const subs = Object.values(spec.subs ?? {});
  const longValues = new Set([...(spec.longValues ?? []), ...(spec.fileLong ?? []), ...(spec.dirOfLong ?? []), ...Object.keys(spec.writeOption ?? {}), ...Object.keys(spec.suppressOption ?? {}), ...subs.flatMap((sub) => [...(sub.longValues ?? []), ...(sub.fileLong ?? []), ...(sub.dirOfLong ?? []), ...Object.keys(sub.writeOption ?? {}), ...Object.keys(sub.suppressOption ?? {})])]);
  const optionalLong = new Set([...(spec.optionalLong ?? []), ...subs.flatMap((sub) => sub.optionalLong ?? [])]);
  const singleLong = new Set([...(spec.singleLong ?? []), ...subs.flatMap((sub) => sub.singleLong ?? [])]);
  const singleLongValues = new Set([...(spec.singleLongValues ?? []), ...subs.flatMap((sub) => sub.singleLongValues ?? [])]);
  const shortValues = (spec.shortValues ?? "") + (spec.fileShort ?? "") + Object.keys(spec.suppressShortOption ?? {}).join("") + subs.map((sub) => (sub.shortValues ?? "") + (sub.fileShort ?? "") + Object.keys(sub.suppressShortOption ?? {}).join("")).join("");
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.afterDash.push(word); scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (optionalLong.has(name)) scan.long.add(name);
      else if (longValues.has(name) && args[i + 1] !== undefined) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    const eq = body.indexOf("=");
    const singleName = eq === -1 ? body : body.slice(0, eq);
    if (singleLongValues.has(singleName)) {
      if (eq !== -1) put(singleName, body.slice(eq + 1));
      else if (args[i + 1] !== undefined) put(singleName, args[++i]!);
      continue;
    }
    if (singleLong.has(body)) { scan.long.add(body); continue; }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (shortValues.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^=/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const formatLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/[$`*?[\]]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

function formatterWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? formatterWrites(args.slice(at + 1)) : [];
  }
  if ((verb === "busybox" || verb === "toybox") && args[0]) return formatterWrites(args);
  if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
    let at = 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--filter|-F|--filter-prod|-C|--dir|--prefix|--workspace|--cwd|--package|-p|--call|-c)$/.test(args[at]!)) at++;
    if (/^(?:exec|dlx|run|run-script|x)$/.test(args[at] ?? "")) at++;
    return args[at] && Object.hasOwn(FORMAT, args[at]!) ? formatterWrites(args.slice(at)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb)) {
    const at = args.findIndex((word) => word === "-m");
    const modules: Record<string, string> = { black: "black", ruff: "ruff", isort: "isort", yapf: "yapf", autopep8: "autopep8", docformatter: "docformatter", sqlfluff: "sqlfluff", mdformat: "mdformat", codespell: "codespell", autoflake: "autoflake" };
    const mapped = at !== -1 ? modules[args[at + 1] ?? ""] : undefined;
    return mapped ? formatterWrites([mapped, ...args.slice(at + 2)]) : [];
  }
  if (verb === "bundle" && args[0] === "exec") return formatterWrites(args.slice(1));
  if (/^(?:poetry|uv|pipx)$/.test(verb) && args[0] === "run") {
    let at = 1;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--with|--python|-p|--extra|--group|--project|--directory|--package|--from|--index|--index-url|--find-links|--constraint|--override|--cache-dir|--config-file|--env-file|--with-editable|--with-requirements)$/.test(args[at]!)) at++;
    return args[at] ? formatterWrites(args.slice(at)) : [];
  }
  const spec = Object.hasOwn(FORMAT, verb) ? FORMAT[verb]! : undefined;
  if (!spec) return [];
  const scan = formatScan(args, spec);
  if (scan.long.has("help") || scan.long.has("version")) return [];
  let merged: FormatSpec = spec;
  let operands = scan.operands;
  if (spec.subSeq) {
    if (!spec.subSeq.every((part, index) => operands[index] === part)) return [];
    operands = operands.slice(spec.subSeq.length);
  } else if (spec.subs) {
    const sub = operands[0];
    if (!sub || !Object.hasOwn(spec.subs, sub)) return [];
    merged = { ...spec, ...spec.subs[sub]! };
    operands = operands.slice(1);
  }
  if (merged.suppressSubs?.includes(operands[0] ?? "")) return [];
  if (merged.subOptional?.includes(operands[0] ?? "")) operands = operands.slice(1);
  const hasLong = (names: string[] | undefined) => (names ?? []).some((name) => scan.long.has(name) || scan.opts.has(name));
  const optionIs = (options: Record<string, string> | undefined) => Object.entries(options ?? {}).some(([name, value]) => (scan.opts.get(name) ?? []).includes(value));
  if (hasLong(merged.suppressLong) || [...(merged.suppressShort ?? "")].some((letter) => scan.flags.has(letter)) || optionIs(merged.suppressOption) || optionIs(merged.suppressShortOption)) return [];
  if (merged.afterDashCheck && scan.afterDash.some((word) => word === "--check" || word.startsWith("--check="))) return [];
  const writing = merged.mode !== "flag" || hasLong(merged.writeLong) || [...(merged.writeShort ?? "")].some((letter) => scan.flags.has(letter)) || optionIs(merged.writeOption);
  const fileTargets = [...(merged.fileLong ?? []), ...(merged.fileShort ? [...merged.fileShort] : [])].flatMap((name) => scan.opts.get(name) ?? []).filter(formatLiteral);
  const finish = (targets: string[]) => [...new Set(targets.map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
  if (!writing) return merged.fileNeedsWrite ? [] : finish(fileTargets);
  if (merged.afterDashCheck) {
    const kept: string[] = [];
    for (let i = 0; i < scan.afterDash.length; i++) {
      const word = scan.afterDash[i]!;
      if (/^--(?:edition|config-path|emit|color|error-format|config)$/.test(word)) i++;
      else if (!word.startsWith("-")) kept.push(word);
    }
    operands = [...operands.slice(0, operands.length - scan.afterDash.length), ...kept];
  }
  const skip = merged.skipOperands && !merged.skipUnless?.some((name) => scan.opts.has(name) || scan.long.has(name)) ? merged.skipOperands : 0;
  const dirTargets = (merged.dirOfLong ?? []).flatMap((name) => scan.opts.get(name) ?? []).filter(formatLiteral).map((target) => path.dirname(target));
  const targets = [...operands.slice(skip).filter(formatLiteral), ...fileTargets, ...dirTargets];
  if (!targets.length && !operands.slice(skip).length && merged.noOperand) targets.push(merged.noOperand);
  return finish(targets);
}


/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...formatterWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
