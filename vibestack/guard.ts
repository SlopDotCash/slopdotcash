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

interface FormatterSpec {
  mode?: "option" | "never" | "last" | "operands" | "inplace" | "derived" | "lastOrDerived";
  subs?: Record<string, FormatterSpec>;
  outLong?: string[];
  outShort?: string;
  dirLong?: string[];
  dirShort?: string;
  extraLong?: string[];
  extraShort?: string;
  longValues?: string[];
  shortValues?: string;
  singleValues?: string[];
  flagSingles?: string[];
  suppressLong?: string[];
  suppressShort?: string;
  suppressSingle?: string[];
  suppressOperands?: string[];
  defaultDir?: string;
  defaultTarget?: string;
  derivedExt?: string;
  derivedReplace?: string;
  derivedInsert?: string;
  operandAt?: number;
  minOperands?: number;
  requireAny?: string[];
  requireOpt?: [string, string];
}

const formatterTable = (spec: FormatterSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const FORMATTERS: Record<string, FormatterSpec> = Object.assign(Object.create(null), {
  ...formatterTable({ mode: "never" }, ["flake8", "pylint", "mypy", "pyright", "shellcheck", "hadolint", "yamllint", "vale", "alex", "proselint", "write-good", "htmlhint", "checkstyle", "phpcs", "phpstan", "perlcritic", "luacheck", "selene", "credo", "brakeman", "bandit", "jq", "gdlint", "kube-linter", "tfsec", "checkov", "eslint-config-prettier-check"]),
  ...formatterTable({ mode: "inplace", requireAny: ["write", "w"], suppressLong: ["check", "list-different", "debug-check"], longValues: ["config", "config-precedence", "editorconfig", "ignore-path", "plugin", "parser", "filepath", "stdin-filepath", "log-level", "cache-location", "cache-strategy", "print-width", "tab-width", "trailing-comma", "arrow-parens", "end-of-line", "prose-wrap", "html-whitespace-sensitivity", "embedded-language-formatting", "quote-props", "object-wrap", "experimental-ternaries", "experimental-operator-position", "single-attribute-per-line", "vue-indent-script-and-style", "range-start", "range-end", "cursor-offset", "insert-pragma", "require-pragma", "with-node-modules", "ignore-unknown", "no-editorconfig", "no-config", "no-plugin-search", "no-cache", "no-error-on-unmatched-pattern", "check", "write", "list-different", "debug-check", "semi", "single-quote", "jsx-single-quote", "bracket-spacing", "bracket-same-line", "use-tabs", "color", "no-color"] }, ["prettier"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix", "fix-dry-run"], suppressLong: ["fix-dry-run", "print-config", "inspect-config"], longValues: ["config", "config-lookup", "rule", "rulesdir", "plugin", "parser", "parser-options", "resolve-plugins-relative-to", "env", "global", "ext", "format", "output-file", "max-warnings", "cache-location", "cache-strategy", "ignore-pattern", "ignore-path", "fix-type", "flag", "no-config-lookup", "no-ignore", "no-warn-ignored", "no-inline-config", "report-unused-disable-directives", "report-unused-disable-directives-severity", "quiet", "stdin", "stdin-filename", "color", "no-color", "error-on-unmatched-pattern", "no-error-on-unmatched-pattern", "pass-on-no-patterns", "concurrency", "stats", "cache", "no-cache", "init", "mcp", "fix", "fix-dry-run"], shortValues: "cfo" }, ["eslint", "eslint_d"]),
  ...formatterTable({ longValues: ["config-path", "only", "skip", "staged", "changed", "since", "max-diagnostics", "diagnostic-level", "formatter", "reporter", "write", "unsafe", "fix", "apply", "suppress", "reason", "format-with-errors", "stdin-file-path", "files-ignore-unknown", "no-errors-on-unmatched", "error-on-warnings", "colors", "no-colors", "verbose", "log-level", "log-kind", "log-file", "log-prefix-name", "log-max-size", "log-max-files", "config", "vcs-enabled", "vcs-client-kind", "vcs-use-ignore-file", "vcs-root", "vcs-default-branch", "files-max-size", "files-ignore-unknown", "formatter-indent-style", "formatter-indent-width", "formatter-line-ending", "formatter-line-width", "formatter-attribute-position", "formatter-bracket-spacing", "formatter-expand", "formatter-use-editorconfig", "javascript-formatter-quote-style", "javascript-formatter-jsx-quote-style", "javascript-formatter-quote-properties", "javascript-formatter-trailing-commas", "javascript-formatter-semicolons", "javascript-formatter-arrow-parentheses", "javascript-formatter-bracket-same-line", "javascript-formatter-bracket-spacing", "javascript-formatter-attribute-position", "javascript-formatter-expand", "css-formatter-quote-style", "json-formatter-trailing-commas", "graphql-formatter-quote-style", "html-formatter-indent-script-and-style", "html-formatter-self-close-void-elements", "linter-enabled", "linter-rules-recommended", "assist-enabled", "organize-imports-enabled"], subs: {
    format: { mode: "inplace", requireAny: ["write"], suppressLong: ["check"] },
    check: { mode: "inplace", requireAny: ["write", "unsafe", "fix"] },
    lint: { mode: "inplace", requireAny: ["write", "unsafe", "fix"] },
    ci: { mode: "never" },
  } }, ["biome"]),
  ...formatterTable({ longValues: ["config", "incremental", "check", "output-file-path"], subs: {
    fmt: { mode: "inplace", suppressLong: ["check"] },
    check: { mode: "never" },
    init: { mode: "never" },
    "output-file-path": { mode: "never" },
  } }, ["dprint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix", "fix-suggestions", "fix-dangerously"], longValues: ["config", "tsconfig", "rules", "allow", "deny", "warn", "format", "ignore-pattern", "ignore-path", "threads", "max-warnings", "disable-nested-config", "silent", "quiet", "no-error-on-unmatched-pattern", "print-config", "init", "lsp", "fix", "fix-suggestions", "fix-dangerously", "import-plugin", "react-plugin", "jsdoc-plugin", "vitest-plugin", "jest-plugin", "nextjs-plugin", "vue-plugin", "promise-plugin", "node-plugin", "unicorn-plugin", "typescript-plugin", "oxc-plugin", "security-plugin", "jsx-a11y-plugin", "react-perf-plugin"] }, ["oxlint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], suppressLong: ["print-config"], longValues: ["config", "config-basedir", "custom-syntax", "ignore-pattern", "ignore-path", "ignore-disables", "disable-default-ignores", "formatter", "max-warnings", "output-file", "report-needless-disables", "report-invalid-scope-disables", "report-descriptionless-disables", "report-unscoped-disables", "quiet", "stdin", "stdin-filename", "cache", "cache-location", "cache-strategy", "validate", "no-validate", "compute-edit-info", "globby-options", "fix", "allow-empty-input", "silent-deprecation-warnings"], shortValues: "foq" }, ["stylelint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config", "output", "ignore", "dot", "quiet", "fix", "stdin"], shortValues: "co" }, ["markdownlint", "markdownlint-cli2"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config", "configdir", "rulesdir", "preset", "format", "output-file", "quiet", "fix", "dry-run", "experimental", "no-color", "color", "stdin", "stdin-filename", "ignore-path", "cache", "cache-location"], suppressLong: ["dry-run"], shortValues: "co" }, ["textlint"]),
  ...formatterTable({ outShort: "o", outLong: ["output"], longValues: ["output", "rc-path", "ignore-path", "setting", "use", "report", "quiet", "silent", "frail", "watch", "ext", "file", "tree", "inspect", "color", "no-color", "extout", "ignore-pattern", "ignore-name-pattern", "ignore-path-resolve-from", "file-path", "stdout", "log", "log-level", "log-file", "log-prefix-name"] }, ["remark"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "stdin"], longValues: ["check", "stdin", "indent", "ignore-scripts", "ignore-workspaces", "quiet"] }, ["sort-package-json"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config", "configuration", "workspace", "reporter", "format", "fix-type", "include-entry-exports", "include-libs", "strict", "dependencies", "dev-dependencies", "optional-dependencies", "peer-dependencies", "bundled-dependencies", "catalog", "exports", "files", "types", "duplicates", "enum-members", "class-members", "namespace-members", "unresolved", "unlisted", "binaries", "circular", "progress", "memory", "duration", "max-show-issues", "treat-config-hints-as-errors", "treat-legacy-dependencies-as-errors", "no-progress", "no-config-hints", "no-gitignore", "no-issue-reports", "no-exit-code", "cache", "cache-location", "debug", "trace", "fix"], defaultTarget: "." }, ["knip"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["fix", "verbose", "stdin", "stdin-filename", "parser", "plugin", "global", "env", "ignore", "extensions", "no-default-ignore", "no-git-ignore", "use-git-ignore", "use-package-json", "no-use-package-json", "version", "help"] }, ["standard", "semistandard", "xo"]),
  ...formatterTable({ longValues: ["config-path", "only", "skip", "write", "apply", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "verbose", "stdin-file-path", "files-ignore-unknown", "no-errors-on-unmatched", "error-on-warnings"], subs: {
    format: { mode: "inplace", requireAny: ["write"] },
    check: { mode: "inplace", requireAny: ["apply", "write"] },
    ci: { mode: "never" },
  } }, ["rome"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config", "project", "format", "exclude", "rules-dir", "fix", "force", "quiet"], shortValues: "cpt" }, ["tslint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w", "write-changes"], longValues: ["write-changes", "builtin", "ignore-words", "ignore-words-list", "exclude-file", "exclude", "skip", "count", "quiet", "summary", "context", "enable-colors", "disable-colors", "uri-ignore-words-list", "check-filenames", "check-hidden", "stdin-single-line", "stdin"], shortValues: "LxSq" }, ["codespell"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w", "write-changes"], longValues: ["write-changes", "config", "format", "color", "binary", "check-file", "check-filename", "diff", "files", "hidden", "ignore", "no-ignore", "no-ignore-dot", "no-ignore-vcs", "no-ignore-parent", "no-ignore-files", "no-ignore-global", "threads", "sort", "quiet", "verbose", "silent"], suppressLong: ["diff"], shortValues: "c" }, ["typos"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w"], longValues: ["i", "locale", "error"], shortValues: "i" }, ["misspell"]),
  ...formatterTable({ mode: "inplace", requireAny: ["autofix"], longValues: ["config", "exclude", "include", "severity", "lang", "pattern", "replacement", "output", "json", "sarif", "text", "vim", "emacs", "gitlab-sast", "gitlab-secrets", "junit-xml", "metrics", "time", "timeout", "timeout-threshold", "max-memory", "max-target-bytes", "jobs", "optimizations", "dataflow-traces", "taint-intrafile", "secrets", "enable-version-check", "disable-version-check", "error", "quiet", "verbose", "debug", "dryrun", "autofix", "allow-abstract-addr", "allow-untrusted-validators", "historical-secrets", "baseline-commit", "scan-unknown-extensions", "skip-unknown-extensions", "respect-git-ignore", "no-git-ignore", "use-git-ignore", "git-ignore", "project-root", "x-ignore-semgrepignore-files"], shortValues: "e" }, ["semgrep", "opengrep"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff"], longValues: ["line-length", "target-version", "config", "exclude", "extend-exclude", "include", "required-version", "workers", "check", "diff", "color", "no-color", "fast", "safe", "skip-string-normalization", "skip-magic-trailing-comma", "preview", "unstable", "enable-unstable-feature", "quiet", "verbose", "code", "stdin-filename", "ipynb", "python-cell-magics", "check-untyped-defs"], shortValues: "ltW" }, ["black", "pyink", "blue"]),
  ...formatterTable({ longValues: ["config", "isolated", "target-version", "line-length", "indent-width", "tab-size", "preview", "no-preview", "unsafe-fixes", "no-unsafe-fixes", "fix", "no-fix", "fix-only", "no-fix-only", "diff", "check", "statistics", "exit-zero", "watch", "show-fixes", "add-noqa", "extend-select", "select", "extend-ignore", "ignore", "extend-per-file-ignores", "per-file-ignores", "extend-exclude", "exclude", "extend-fixable", "fixable", "unfixable", "extend-safe-fixes", "extend-unsafe-fixes", "extend-future-annotations", "future-annotations", "output-format", "output-file", "cache-dir", "no-cache", "respect-gitignore", "no-respect-gitignore", "force-exclude", "no-force-exclude", "stdin-filename", "quiet", "silent", "verbose", "log-level", "log-file", "log-prefix-name", "color", "no-color", "statistics", "group-by", "summary", "show-source", "show-fixes", "show-settings", "explain", "rule", "generate-shell-completion", "range", "skip-magic-trailing-comma", "quote-style", "indent-style", "line-ending", "docstring-code-format", "docstring-code-line-length", "hug-parens-with-braces-and-square-brackets", "no-hug-parens-with-braces-and-square-brackets"], subs: {
    format: { mode: "inplace", suppressLong: ["check", "diff"] },
    check: { mode: "inplace", requireAny: ["fix", "fix-only", "add-noqa"], suppressLong: ["diff"] },
    rule: { mode: "never" },
    config: { mode: "never" },
    linter: { mode: "never" },
    version: { mode: "never" },
  } }, ["ruff"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check-only", "diff", "stdout", "check"], longValues: ["profile", "line-length", "wrap-length", "config", "settings-path", "settings-file", "src", "known-first-party", "known-third-party", "known-local-folder", "known-stdlib", "known-asyncio", "known-django", "known-pandas", "known-numpy", "known-pytest", "known-tensorflow", "known-torch", "known-pydantic", "known-airflow", "known-odoo", "extra-standard-library", "forced-separate", "import-heading", "import-heading-stdlib", "import-heading-firstparty", "import-heading-thirdparty", "import-heading-localfolder", "import-heading-future", "import-footers", "import-footer-stdlib", "import-footer-firstparty", "import-footer-thirdparty", "import-footer-localfolder", "import-footer-future", "multi-line-output", "lines-after-imports", "lines-before-imports", "lines-between-types", "top-comment", "bottom-comment", "skip", "skip-glob", "extend-skip", "extend-skip-glob", "filter-files", "format-only", "format-output", "verbose", "quiet", "diff", "check-only", "check", "stdout", "atomic", "ensure-newline-before-comments", "force-grid-wrap", "force-single-line", "force-sort-within-sections", "from-first", "honor-noqa", "ignore-comments", "ignore-whitespace", "include-trailing-comma", "lexicographical", "no-inline-sort", "no-lines-before", "no-section-comments", "only-modified", "only-sections", "reverse-relative", "reverse-sort", "show-config", "show-files", "sort-relative-in-force-sorted-sections", "star-first", "treat-all-comment-as-code", "treat-comments-as-code", "use-parentheses", "verbose", "quiet", "color-output", "no-color", "jobs", "py-version", "python-version"], shortValues: "lpj" }, ["isort"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place"], suppressLong: ["diff"], longValues: ["max-line-length", "select", "ignore", "hang-closing", "aggressive", "experimental", "exclude", "jobs", "in-place", "diff", "verbose", "recursive", "exit-code", "list-fixes", "global-config", "ignore-local-config"], shortValues: "j" }, ["autopep8"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place"], suppressLong: ["diff", "print-modified", "print-diff"], longValues: ["style", "exclude", "parallel", "recursive", "verbose", "diff", "in-place", "print-modified", "print-diff", "lines", "verify", "no-verify", "quiet"], shortValues: "l" }, ["yapf"]),
  ...formatterTable({ mode: "inplace", longValues: ["py3-plus", "py36-plus", "py37-plus", "py38-plus", "py39-plus", "py310-plus", "py311-plus", "py312-plus", "py313-plus", "py314-plus", "keep-percent-format", "keep-mock", "keep-runtime-typing", "keep-patch-decorators", "keep-reversed", "keep-import", "exit-zero-even-if-changed"] }, ["pyupgrade"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place"], suppressLong: ["check", "diff"], longValues: ["imports", "remove-all-unused-imports", "expand-star-imports", "remove-duplicate-keys", "remove-unused-variables", "ignore-init-module-imports", "exclude", "in-place", "check", "diff", "recursive", "quiet", "verbose", "jobs"], shortValues: "j" }, ["autoflake"]),
  ...formatterTable({ mode: "inplace", longValues: ["exit-zero-even-if-changed"] }, ["add-trailing-comma", "yesqa", "ssort"]),
  ...formatterTable({ mode: "inplace", longValues: ["py3-plus", "py36-plus", "py37-plus", "py38-plus", "py39-plus", "py310-plus", "py311-plus", "py312-plus", "application-directories", "force-sort-within-sections", "replace-imports", "exit-zero-even-if-changed"] }, ["reorder-python-imports"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place"], suppressLong: ["check-only"], longValues: ["quote", "recursive", "check-only", "in-place", "verbose", "quiet"], shortValues: "q" }, ["unify"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place"], suppressLong: ["check"], longValues: ["wrap-summaries", "wrap-descriptions", "config", "exclude", "range", "style", "pre-summary-newline", "pre-summary-space", "make-summary-multi-line", "force-wrap", "non-cap", "non-strict", "blank", "close-quotes-on-newline", "summary-quotes-same-line", "in-place", "check", "recursive", "quiet", "verbose"], shortValues: "w" }, ["docformatter"]),
  ...formatterTable({ longValues: ["config", "quiet", "verbose", "check", "diff", "in-place", "format", "sort"], subs: {
    format: { mode: "inplace", suppressLong: ["check", "diff"] },
    check: { mode: "never" },
    diff: { mode: "never" },
  } }, ["usort"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff"], longValues: ["revision", "diff", "check", "color", "no-color", "quiet", "verbose", "jobs", "line-length", "target-version", "config", "exclude", "extend-exclude", "include", "required-version", "workers", "fast", "safe", "skip-string-normalization", "skip-magic-trailing-comma", "preview", "unstable", "enable-unstable-feature", "code", "stdin-filename", "ipynb", "python-cell-magics", "check-untyped-defs", "isort", "no-isort", "lint", "no-lint", "format", "no-format"], shortValues: "rj" }, ["darker"]),
  ...formatterTable({ mode: "inplace", longValues: ["never-absolute", "application-directories", "exit-zero-even-if-changed"] }, ["absolufy-imports"]),
  ...formatterTable({ mode: "inplace", longValues: ["target-version", "exit-zero-even-if-changed"] }, ["django-upgrade"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["dry-run", "fail-on-change"], longValues: ["dry-run", "fail-on-change", "line-length", "verbose", "quiet", "transform-concats", "no-transform-concats", "transform-joins", "no-transform-joins", "transform-format", "no-transform-format", "transform-percent", "no-transform-percent", "aggressive", "exclude", "config"] }, ["flynt"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w"], longValues: ["r", "d", "l", "e", "s", "w", "rewrite", "diff", "list", "report", "simplify", "write"], singleValues: ["r"], flagSingles: ["d", "l", "e", "s", "w"] }, ["gofmt", "gofumpt"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w"], longValues: ["local", "format-only", "srcdir", "verbose", "list", "diff", "write", "rewrite", "r"], singleValues: ["local"], flagSingles: ["w", "l", "d", "e", "v"] }, ["goimports"]),
  ...formatterTable({ longValues: ["config", "timeout", "enable", "disable", "enable-only", "disable-all", "enable-all", "exclude", "exclude-dirs", "exclude-files", "exclude-use-default", "exclude-generated", "exclude-generated-strict", "skip-dirs", "skip-files", "issues-exit-code", "output-format", "output", "print-issued-lines", "print-linter-name", "uniq-by-line", "sort-results", "sort-results-order", "max-issues-per-linter", "max-same-issues", "new", "new-from-rev", "new-from-patch", "new-from-merge-base", "fix", "fix-issues", "verbose", "quiet", "color", "no-color", "concurrency", "build-tags", "tests", "modules-download-mode", "allow-parallel-runners", "allow-serial-runners", "go", "relative-path-mode", "path-prefix", "show-stats", "fail-on-issues", "fail-on-severity", "severity", "severity-rules", "list", "format", "out-format", "exclude-case-sensitive", "exclude-use-default", "cache", "no-cache", "cpu-profile-path", "mem-profile-path", "trace-path", "trace-file", "profile", "trace", "version", "help", "run", "linters", "formatters", "config", "migrate", "custom", "cache", "version"], subs: {
    run: { mode: "inplace", requireAny: ["fix"], defaultTarget: "." },
    linters: { mode: "never" },
    formatters: { mode: "never" },
    config: { mode: "never" },
    cache: { mode: "never" },
    version: { mode: "never" },
  } }, ["golangci-lint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["checks", "tags", "go", "f", "format", "merge", "show-ignored", "explain", "version", "fix", "debug-version", "debug-no-compile", "debug-measure-analyzers", "debug-measure-analyzers-output", "debug-cpuprofile", "debug-memprofile", "debug-trace"], flagSingles: ["fix", "merge", "show-ignored", "version"], singleValues: ["checks", "tags", "go", "f", "explain"] }, ["staticcheck", "fieldalignment", "modernize"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "emit", "version", "help", "print-config"], longValues: ["edition", "config-path", "config", "emit", "check", "backup", "color", "error-on-unformatted", "file-lines", "inline-config", "quiet", "verbose", "version", "help", "print-config", "unstable-features", "skip-children", "config-path", "config", "edition", "emit", "file-lines", "inline-config", "skip-children", "check", "backup", "color", "error-on-unformatted", "quiet", "verbose"] }, ["rustfmt", "leptosfmt"]),
  ...formatterTable({ longValues: ["manifest-path", "package", "workspace", "all", "check", "verbose", "quiet", "color", "frozen", "locked", "offline", "config", "unstable-flags", "future-incompat", "message-format", "jobs", "target", "target-dir", "release", "profile", "features", "all-features", "no-default-features", "bins", "bin", "examples", "example", "tests", "test", "benches", "bench", "all-targets", "doc", "lib", "timings", "unit-graph", "ignore-rust-version", "keep-going", "future-incompat-report", "allow-dirty", "allow-staged", "allow-no-vcs", "broken-code", "edition", "idioms", "fix", "clippy", "fmt", "format", "check", "test", "build", "run", "doc", "bench", "clean", "fetch", "update", "search", "publish", "install", "uninstall", "init", "new", "add", "remove", "tree", "metadata", "pkgid", "verify-project", "version", "help", "login", "logout", "owner", "yank", "generate-lockfile", "locate-project", "report", "rustc", "rustdoc", "check", "clippy", "fix", "fmt"], subs: {
    fmt: { mode: "inplace", suppressLong: ["check"], defaultTarget: "." },
    fix: { mode: "inplace", defaultTarget: "." },
    clippy: { mode: "inplace", requireAny: ["fix"], defaultTarget: "." },
    check: { mode: "never" },
    build: { mode: "never" },
    test: { mode: "never" },
  } }, ["cargo"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i"], longValues: ["style", "fallback-style", "lines", "offset", "length", "cursor", "assume-filename", "sort-includes", "no-sort-includes", "verbose", "dry-run", "Werror", "warnings", "qualifier-alignment", "reference-alignment", "pointer-alignment", "inplace", "in-place", "dry-run", "verbose", "style", "fallback-style", "lines", "offset", "length", "cursor", "assume-filename", "sort-includes", "no-sort-includes", "qualifier-alignment", "reference-alignment", "pointer-alignment"], suppressLong: ["dry-run"] }, ["clang-format"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix", "fix-errors"], longValues: ["checks", "config-file", "header-filter", "exclude-header-filter", "format-style", "export-fixes", "fix", "fix-errors", "fix-notes", "list-checks", "dump-config", "enable-check-profile", "store-check-profile", "allow-enabling-analyzer-alpha-checkers", "warnings-as-errors", "use-color", "quiet", "verbose", "extra-arg", "extra-arg-before", "system-headers", "line-filter", "verify-config", "checks", "config-file", "header-filter", "exclude-header-filter", "format-style", "export-fixes", "fix", "fix-errors", "fix-notes", "list-checks", "dump-config"], shortValues: "p" }, ["clang-tidy"]),
  ...formatterTable({ mode: "inplace", longValues: ["style", "options", "suffix", "mode", "indent", "attach", "break", "keep", "pad", "unpad", "align", "add", "remove", "convert", "close", "max", "min", "indent-continuation", "indent-classes", "indent-modifiers", "indent-switches", "indent-cases", "indent-namespaces", "indent-after-parens", "indent-continuation", "indent-labels", "indent-preproc-block", "indent-preproc-define", "indent-preproc-cond", "indent-col1-comments", "min-conditional-indent", "max-continuation-indent", "break-blocks", "break-blocks=all", "pad-oper", "pad-comma", "pad-header", "unpad-paren", "delete-empty-lines", "fill-empty-lines", "align-pointer", "align-reference", "break-closing-braces", "break-elseifs", "break-one-line-headers", "add-braces", "add-one-line-braces", "remove-braces", "break-return-type", "break-return-type-decl", "attach-return-type", "attach-return-type-decl", "keep-one-line-blocks", "keep-one-line-statements", "convert-tabs", "close-templates", "remove-comment-prefix", "max-code-length", "break-after-logical", "mode", "suffix", "options", "style", "indent", "attach", "break", "keep", "pad", "unpad", "align", "add", "remove", "convert", "close", "max", "min", "recursive", "exclude", "exclude-list", "ignore-exclude-errors", "ignore-exclude-errors-x", "errors-to-stdout", "preserve-date", "verbose", "formatted", "quiet", "lineend", "dry-run", "version", "help", "html", "ascii", "project", "project-file", "options", "suffix", "style"], suppressLong: ["dry-run"] }, ["astyle"]),
  ...formatterTable({ mode: "inplace", requireAny: ["replace", "no-backup"], longValues: ["c", "config", "lang", "file", "replace", "no-backup", "check", "diff", "show-config", "universal-indent", "set", "if-changed", "mtime", "prefix", "suffix", "frag", "assume", "tracking", "detect", "findent", "width", "indent", "verbose", "quiet", "log-level", "log-file", "log-prefix-name"], shortValues: "clf" }, ["uncrustify"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place"], suppressLong: ["check", "diff"], longValues: ["config-file", "config", "line-width", "tab-size", "max-subgroups-hwrap", "max-pargs-hwrap", "max-statement-width", "max-statement-indent", "separate-ctrl-name-with-space", "separate-fn-name-with-space", "dangle-parens", "dangle-align", "min-prefix-chars", "max-prefix-chars", "max-blank-lines", "command-case", "keyword-case", "always-wrap", "enable-sort", "autosort", "require-valid-layout", "layout-pass-threshold", "canonicalize-hashbang", "enable-markup", "first-comment-is-literal", "literal-comment-pattern", "fence-pattern", "ruler-pattern", "hashtag-pattern", "exclude-pattern", "additional-files", "check", "diff", "in-place", "quiet", "verbose", "config-file", "config"], shortValues: "c" }, ["cmake-format"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place"], suppressLong: ["check", "diff"], longValues: ["config", "definitions", "list-expansions", "warn-about-unknown-commands", "check", "diff", "in-place", "quiet", "verbose", "color", "no-color", "jobs"], shortValues: "j" }, ["gersemi"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "inplace", "in-place"], longValues: ["indent-width", "tab-width", "functions-spacing", "sort-imports", "normalize", "objects-spacing", "indent", "tab", "functions", "objects", "sort", "normalize", "inplace", "in-place", "verbose", "quiet", "check", "diff", "dry-run"], suppressLong: ["check", "diff", "dry-run"] }, ["qmlformat"]),
  ...formatterTable({ mode: "inplace", longValues: ["version", "help", "output", "verbose", "quiet", "dry-run", "check", "diff", "in-place", "inplace", "indent-level", "indent-label", "case-indentation", "case-brace-indentation", "declaration-indentation", "continuation-indentation", "else-endif-column", "line-length", "comment-delimiters-on-blank-lines", "comment-indentation", "declaration-comment-column", "else-endif-column", "line-comments-column", "blank-lines-after-declarations", "blank-lines-after-procedures", "blank-lines-around-conditional-compilation", "blank-lines-before-block-comments", "blank-lines-before-comments", "blank-lines-after-commas", "braces-after-if-line", "braces-after-struct-decl-line", "braces-on-if-line", "braces-on-struct-decl-line", "case-indentation", "comment-delimiters-on-blank-lines", "continuation-indentation", "declaration-indentation", "else-endif-column", "indent-label", "indent-level", "line-length", "no-tabs", "pointer-align-right", "pointer-align-left", "space-after-cast", "space-after-for", "space-after-if", "space-after-while", "space-special-semicolon", "swallow-optional-blank-lines", "troff", "verbose", "quiet", "version", "help", "output", "dry-run", "check", "diff"] }, ["indent"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w", "write"], longValues: ["indent", "binary-next-line", "case-indent", "space-redirects", "keep-padding", "func-next-line", "minify", "apply-ignore", "filename", "language-dialect", "list", "diff", "write", "simplify", "posix", "apply-ignore", "filename", "language-dialect", "indent", "binary-next-line", "case-indent", "space-redirects", "keep-padding", "func-next-line", "minify"], shortValues: "i" }, ["shfmt"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "check-only", "dry-run"], longValues: ["indent-size", "tab", "force-function-style", "backup", "check", "check-only", "dry-run", "verbose", "quiet", "version", "help"] }, ["beautysh"]),
  ...formatterTable({ mode: "inplace", requireAny: ["replace"], longValues: ["replace", "check", "check-only", "diff", "suggest", "verbose", "quiet", "version", "help", "color", "no-color", "filename", "posix", "bash", "sh", "ksh", "zsh", "dash", "mksh", "pdksh", "ash", "busybox", "shell", "dialect", "language", "format", "output", "input", "file", "files", "recursive", "exclude", "include", "ignore", "config", "rules", "severity", "format", "output", "input"] }, ["shellharden"]),
  ...formatterTable({ mode: "inplace", requireAny: ["a", "A", "autocorrect", "autocorrect-all"], longValues: ["only", "except", "config", "format", "out", "require", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "format", "out", "require", "config", "only", "except", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "stdin", "lint", "cache", "no-cache", "cache-root", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "version", "help", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast"], shortValues: "ocrf" }, ["rubocop"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config", "format", "only", "except", "fix", "verbose", "quiet", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "version", "help", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], shortValues: "ocrf" }, ["standardrb"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff"], longValues: ["check", "diff", "verbose", "quiet", "version", "help", "filename", "stdin", "color", "no-color"] }, ["rufo"]),
  ...formatterTable({ longValues: ["plugins", "print-width", "tab-width", "target-ruby-version", "single-quote", "trailing-comma", "check", "write", "verbose", "quiet", "version", "help", "filename", "stdin", "color", "no-color"], subs: {
    write: { mode: "inplace" },
    check: { mode: "never" },
    ast: { mode: "never" },
    expr: { mode: "never" },
    search: { mode: "never" },
    version: { mode: "never" },
  } }, ["syntax_tree", "stree"]),
  ...formatterTable({ mode: "inplace", requireAny: ["a", "autocorrect"], longValues: ["config", "format", "lint-all", "autocorrect", "verbose", "quiet", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "version", "help", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], shortValues: "ocrf" }, ["erb_lint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["auto-correct"], longValues: ["config", "reporter", "exclude", "include-linters", "exclude-linters", "auto-correct", "verbose", "quiet", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "version", "help", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], shortValues: "ocrf" }, ["haml-lint"]),
  ...formatterTable({ longValues: ["config", "rules", "using-cache", "path-mode", "allow-risky", "format", "show-progress", "dry-run", "diff", "verbose", "quiet", "stop-on-violation", "sequential", "allow-risky", "using-cache", "path-mode", "format", "show-progress", "dry-run", "diff", "verbose", "quiet", "stop-on-violation", "sequential", "config", "rules"], suppressLong: ["dry-run"], subs: {
    fix: { mode: "inplace", suppressLong: ["dry-run"] },
    describe: { mode: "never" },
    "self-update": { mode: "never" },
    list: { mode: "never" },
  } }, ["php-cs-fixer"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["test", "bail"], longValues: ["config", "preset", "format", "repair", "test", "bail", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], shortValues: "ocrf" }, ["pint"]),
  ...formatterTable({ mode: "inplace", longValues: ["standard", "extensions", "ignore", "tab-width", "encoding", "report", "report-file", "basepath", "bootstrap", "runtime-set", "exclude", "sniffs", "severity", "warning-severity", "error-severity", "parallel", "cache", "no-cache", "colors", "no-colors", "verbose", "quiet", "version", "help", "stdin", "stdin-path", "filter", "suffix", "generator", "installed", "show-sniffs", "config-show", "runtime-set", "exclude", "sniffs", "severity", "warning-severity", "error-severity", "parallel", "cache", "no-cache", "colors", "no-colors", "verbose", "quiet", "version", "help", "stdin", "stdin-path", "filter", "suffix", "generator", "installed", "show-sniffs", "config-show"], shortValues: "s" }, ["phpcbf"]),
  ...formatterTable({ longValues: ["config", "clear-cache", "output-format", "only", "skip", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], suppressLong: ["dry-run"], subs: {
    process: { mode: "inplace", suppressLong: ["dry-run"] },
    "list-rules": { mode: "never" },
    setup: { mode: "never" },
    "custom-rule": { mode: "never" },
    "generate-config": { mode: "never" },
  } }, ["rector"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "replace", "in-place"], suppressLong: ["dry-run", "set-exit-if-changed"], longValues: ["aosp", "skip-sorting-imports", "skip-removing-unused-imports", "skip-reflowing-long-strings", "fix-imports-only", "set-exit-if-changed", "dry-run", "lines", "offset", "length", "cursor", "assume-filename", "sort-includes", "no-sort-includes", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "in-place", "replace", "aosp", "skip-sorting-imports", "skip-removing-unused-imports", "skip-reflowing-long-strings", "fix-imports-only", "set-exit-if-changed", "dry-run", "lines", "offset", "length", "cursor", "assume-filename"], shortValues: "ocrf" }, ["google-java-format", "palantir-java-format"]),
  ...formatterTable({ longValues: ["verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], subs: {
    apply: { mode: "inplace" },
    check: { mode: "never" },
    validate: { mode: "never" },
  } }, ["spring-javaformat"]),
  ...formatterTable({ mode: "inplace", requireAny: ["F", "format"], longValues: ["editorconfig", "ruleset", "reporter", "disabled-rules", "limit", "relative", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "version", "help", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "format", "editorconfig", "ruleset", "reporter", "disabled-rules", "limit", "relative", "stdin", "stdin-filename"], shortValues: "ocrf" }, ["ktlint"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["dry-run"], longValues: ["google-style", "kotlinlang-style", "meta-style", "max-width", "block-indent", "continuation-indent", "dry-run", "set-exit-if-changed", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "google-style", "kotlinlang-style", "meta-style", "max-width", "block-indent", "continuation-indent", "dry-run", "set-exit-if-changed"], shortValues: "ocrf" }, ["ktfmt"]),
  ...formatterTable({ mode: "option", outLong: ["input"], outShort: "i", requireAny: ["auto-correct"], longValues: ["config", "input", "baseline", "report", "plugins", "parallel", "auto-correct", "build-upon-default-config", "create-baseline", "disable-default-rulesets", "excludes", "includes", "jvm-target", "language-version", "report", "report-excludes", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "config", "input", "baseline", "report", "plugins", "parallel", "auto-correct"], shortValues: "ocrf" }, ["detekt"]),
  ...formatterTable({ mode: "inplace", requireAny: ["F", "format"], longValues: ["config", "format", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], shortValues: "ocrf" }, ["diktat"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "test"], longValues: ["config", "mode", "non-interactive", "respect-project-filters", "check", "test", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "config", "mode", "non-interactive", "respect-project-filters", "check", "test"], shortValues: "ocrf" }, ["scalafmt"]),
  ...formatterTable({ longValues: ["config", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], subs: {
    fmt: { mode: "inplace", defaultTarget: "." },
    format: { mode: "inplace", defaultTarget: "." },
    check: { mode: "never" },
    run: { mode: "never" },
    test: { mode: "never" },
  } }, ["scala-cli"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config", "format", "output", "failon", "fix", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], shortValues: "ocrf" }, ["npm-groovy-lint"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["lint", "dryrun", "dry-run", "check"], longValues: ["config", "swiftversion", "indent", "tabwidth", "rules", "disable", "enable", "exclude", "header", "self", "importgrouping", "linebreaks", "semicolons", "stripunusedargs", "wrapparameters", "wrapcollections", "wrapreturntype", "wraparguments", "wrapconditions", "wrapternary", "wrapmultilinefunctionchains", "wrapmultilineconditionalassignment", "wrapmultilineswitchcases", "wrapmultilinesubscripts", "wrapmultilinefunctioncalls", "wrapmultilinearrayliterals", "wrapmultilinedictionaryliterals", "wrapmultilinetypealiases", "wrapmultilineassociatedtypes", "wrapmultilinegenericconstraints", "wrapmultilinewhereclauses", "wrapmultilineprotocolcompositions", "wrapmultilineclosureparameters", "wrapmultilineclosurearguments", "wrapmultilineclosurecaptures", "wrapmultilineclosurebody", "wrapmultilineclosuretrailing", "wrapmultilineclosureleading", "wrapmultilineclosuretrailingclosure", "wrapmultilineclosureleadingclosure", "lint", "dryrun", "dry-run", "check", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "parallel", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached"], shortValues: "ocrf" }, ["swiftformat"]),
  ...formatterTable({ longValues: ["configuration", "assume-filename", "ignore-unparsable-files", "recursive", "parallel", "in-place", "check", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "cache", "no-cache", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-level", "fail-fast", "only", "except", "out", "require", "autocorrect", "autocorrect-all", "auto-gen-config", "auto-gen-only-exclude", "exclude-limit", "no-exclude-limit", "lint", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "color", "no-color", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "list-enabled-cops-for", "show-cops", "show-docs-url", "show-version", "init", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "configuration", "assume-filename", "ignore-unparsable-files", "recursive", "parallel", "in-place", "check"], subs: {
    format: { mode: "inplace", requireAny: ["i", "in-place"] },
    lint: { mode: "never" },
    "dump-configuration": { mode: "never" },
  } }, ["swift-format"]),
  ...formatterTable({ longValues: ["output", "set-exit-if-changed", "line-length", "page-width", "trailing-commas", "verbose", "quiet", "version", "help", "stdin", "stdin-name", "show", "summary", "check", "fix", "apply", "dry-run", "verbose", "quiet"], subs: {
    format: { mode: "inplace" },
    analyze: { mode: "never" },
    test: { mode: "never" },
    run: { mode: "never" },
    build: { mode: "never" },
    compile: { mode: "never" },
    create: { mode: "never" },
    pub: { mode: "never" },
    doc: { mode: "never" },
    fix: { mode: "inplace", defaultTarget: "." },
  } }, ["dart"]),
  ...formatterTable({ longValues: ["dot-formatter", "check-formatted", "check-equivalent", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "check", "diff", "dry-run", "format", "test", "compile", "run", "deps", "clean", "new", "help", "version"], subs: {
    format: { mode: "inplace", suppressLong: ["check-formatted", "check-equivalent"], defaultTarget: "." },
    test: { mode: "never" },
    compile: { mode: "never" },
    run: { mode: "never" },
    deps: { mode: "never" },
    clean: { mode: "never" },
    new: { mode: "never" },
  } }, ["mix"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w", "write"], suppressLong: ["check", "verify"], longValues: ["print-width", "verbose", "quiet", "check", "verify", "write", "out", "output", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "version", "help"] }, ["erlfmt"]),
  ...formatterTable({ longValues: ["verbose", "quiet", "version", "help", "config", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "write", "diff", "dry-run"], subs: {
    fmt: { mode: "inplace", requireAny: ["w", "write"], defaultTarget: "." },
    compile: { mode: "never" },
    test: { mode: "never" },
    eunit: { mode: "never" },
    ct: { mode: "never" },
    dialyzer: { mode: "never" },
    xref: { mode: "never" },
    clean: { mode: "never" },
    release: { mode: "never" },
    tar: { mode: "never" },
    shell: { mode: "never" },
    version: { mode: "never" },
  } }, ["rebar3"]),
  ...formatterTable({ longValues: ["check", "ast-check", "verbose", "quiet", "version", "help", "config", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "diff", "dry-run", "write", "in-place", "inplace"], subs: {
    fmt: { mode: "inplace", suppressLong: ["check"] },
    build: { mode: "never" },
    run: { mode: "never" },
    test: { mode: "never" },
    check: { mode: "never" },
    "ast-check": { mode: "never" },
    fetch: { mode: "never" },
    init: { mode: "never" },
    version: { mode: "never" },
  } }, ["zig"]),
  ...formatterTable({ longValues: ["check", "verbose", "quiet", "version", "help", "config", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "diff", "dry-run", "write", "in-place", "inplace", "target", "runtime", "mode", "package", "template", "name", "skip-git", "skip-github", "skip-bitbucket", "skip-gitlab", "skip-azure", "skip-aws", "skip-gcp", "skip-heroku", "skip-netlify", "skip-vercel", "skip-render", "skip-railway", "skip-fly", "skip-docker", "skip-kubernetes", "skip-terraform", "skip-ansible", "skip-chef", "skip-puppet", "skip-salt", "skip-vagrant", "skip-packer", "skip-consul", "skip-vault", "skip-nomad", "skip-waypoint", "skip-boundary", "skip-sentinel", "skip-tfc", "skip-tfe", "skip-hcp", "skip-atlas", "skip-consul-template", "skip-envconsul", "skip-vault-agent", "skip-vault-secrets-operator", "skip-vault-csi-provider", "skip-vault-k8s", "skip-vault-helm", "skip-vault-terraform", "skip-vault-ansible", "skip-vault-chef", "skip-vault-puppet", "skip-vault-salt", "skip-vault-vagrant", "skip-vault-packer", "skip-vault-consul", "skip-vault-nomad", "skip-vault-waypoint", "skip-vault-boundary", "skip-vault-sentinel"], subs: {
    format: { mode: "inplace", suppressLong: ["check"], defaultTarget: "." },
    build: { mode: "never" },
    run: { mode: "never" },
    test: { mode: "never" },
    check: { mode: "never" },
    clean: { mode: "never" },
    new: { mode: "never" },
    add: { mode: "never" },
    remove: { mode: "never" },
    update: { mode: "never" },
    docs: { mode: "never" },
    publish: { mode: "never" },
    export: { mode: "never" },
    fix: { mode: "inplace", defaultTarget: "." },
  } }, ["gleam"]),
  ...formatterTable({ mode: "inplace", outLong: ["output"], suppressLong: ["validate", "check", "diff", "dry-run"], longValues: ["output", "yes", "validate", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"] }, ["elm-format"]),
  ...formatterTable({ longValues: ["all", "check", "verbose", "quiet", "version", "help", "config", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "diff", "dry-run", "write", "in-place", "inplace"], subs: {
    format: { mode: "inplace", defaultTarget: "." },
    build: { mode: "never" },
    clean: { mode: "never" },
    convert: { mode: "never" },
    dump: { mode: "never" },
    help: { mode: "never" },
    version: { mode: "never" },
  } }, ["rescript"]),
  ...formatterTable({ mode: "inplace", requireAny: ["in-place", "inplace"], longValues: ["width", "interface", "parse", "print", "reason-version", "in-place", "inplace", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run"] }, ["refmt", "bsrefmt"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "inplace", "in-place"], longValues: ["config", "profile", "margin", "max-indent", "break-cases", "type-decl-indent", "exp-grouping", "cases-exp-indent", "dock-collection-brackets", "inplace", "in-place", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "name", "kind", "impl", "intf", "output", "out", "input", "file", "files", "recursive", "exclude", "include", "ignore", "config", "profile", "margin", "max-indent", "break-cases", "type-decl-indent", "exp-grouping", "cases-exp-indent", "dock-collection-brackets"] }, ["ocamlformat"]),
  ...formatterTable({ mode: "inplace", requireOpt: ["mode", "inplace"], longValues: ["mode", "config", "indent", "columns", "check-idempotence", "debug", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["ormolu", "fourmolu"]),
  ...formatterTable({ mode: "inplace", requireOpt: ["write-mode", "inplace"], longValues: ["write-mode", "config", "indent", "columns", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["brittany"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place", "inplace"], longValues: ["config", "defaults", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "in-place", "inplace", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["stylish-haskell"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "inplace", "in-place"], longValues: ["no-tabular", "indent", "cabal-file", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["cabal-fmt"]),
  ...formatterTable({ longValues: ["config", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fix: { mode: "inplace", defaultTarget: "." },
    check: { mode: "never" },
    diff: { mode: "never" },
    version: { mode: "never" },
  } }, ["cljfmt", "cljstyle"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w", "write"], longValues: ["width", "style", "map", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["zprint"]),
  ...formatterTable({ longValues: ["verbose", "quiet", "version", "help", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fmt: { mode: "inplace", requireAny: ["i", "in-place", "inplace"] },
    test: { mode: "never" },
    pkg: { mode: "never" },
    setup: { mode: "never" },
    exe: { mode: "never" },
    make: { mode: "never" },
    version: { mode: "never" },
  } }, ["raco"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff", "dry-run"], longValues: ["config-path", "indent-type", "indent-width", "quote-style", "line-endings", "call-parentheses", "collapse-simple-statement", "sort-requires", "verify", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "c" }, ["stylua"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "inplace", "in-place"], longValues: ["indent-width", "tab-width", "column-limit", "break-after-functioncall-lp", "break-before-functioncall-rp", "align-args", "chop-down-parameter", "chop-down-table", "extra-sep-at-table-end", "break-after-table-lb", "break-before-table-rb", "spaces-inside-table-braces", "spaces-inside-functioncall-parens", "spaces-inside-functiondef-parens", "spaces-around-equals-in-field", "line-breaks-after-function-body", "column-table-limit", "table-sep", "keep-simple-control-block-one-line", "keep-simple-function-one-line", "align-parameter", "align-table-field", "continuation-indent-width", "inplace", "in-place", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"] }, ["lua-format"]),
  ...formatterTable({ longValues: ["dialect", "config", "rules", "exclude-rules", "templater", "processes", "disable-progress-bar", "force", "apply", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "encoding", "output", "out", "input", "file", "files", "recursive", "exclude", "include", "ignore", "config", "dialect", "rules", "exclude-rules", "templater", "processes"], subs: {
    fix: { mode: "inplace", defaultTarget: "." },
    format: { mode: "inplace", defaultTarget: "." },
    lint: { mode: "never" },
    parse: { mode: "never" },
    render: { mode: "never" },
    rules: { mode: "never" },
    dialects: { mode: "never" },
    version: { mode: "never" },
  } }, ["sqlfluff"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff", "dry-run"], longValues: ["line-length", "dialect", "exclude", "fast", "single-process", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["sqlfmt"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "inplace", "in-place"], longValues: ["type", "spaces", "config", "wrap-limit", "keyword-case", "function-case", "type-case", "format", "extra-function", "placeholder", "no-space-function", "inplace", "in-place", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"], shortValues: "s" }, ["pg_format"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff", "dry-run"], longValues: ["indent-spaces", "uppercase", "lines-between-queries", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["sleek"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff", "dry-run"], longValues: ["wrap", "number", "end-of-line", "extensions", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["mdformat"]),
  ...formatterTable({ mode: "inplace", longValues: ["title", "maxlevel", "update-only", "notitle", "all", "entryprefix", "github", "gitlab", "bitbucket", "nodejs", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["doctoc"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "inplace", "in-place"], longValues: ["maxdepth", "bullets", "append", "json", "inplace", "in-place", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"] }, ["markdown-toc"]),
  ...formatterTable({ longValues: ["config", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fmt: { mode: "inplace", suppressLong: ["check", "diff"] },
    format: { mode: "inplace", suppressLong: ["check", "diff"] },
    lint: { mode: "never" },
    get: { mode: "never" },
    version: { mode: "never" },
  } }, ["taplo"]),
  ...formatterTable({ mode: "inplace", suppressSingle: ["dry", "lint"], flagSingles: ["dry", "lint", "quiet", "verbose", "version", "help"], longValues: ["conf", "config", "quiet", "verbose", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["yamlfmt"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place", "inplace"], longValues: ["all", "no-header", "sort-inline-tables", "sort-table-keys", "spaces-indent-inline-array", "trailing-comma-inline-array", "in-place", "inplace", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"] }, ["toml-sort"]),
  ...formatterTable({ mode: "inplace", requireAny: ["w", "write"], longValues: ["indent", "minify", "write", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["fixjson"]),
  ...formatterTable({ mode: "operands", longValues: ["append", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["sponge"]),
  ...formatterTable({ longValues: ["check", "diff", "recursive", "write", "list", "color", "no-color", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "inplace", "in-place", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], flagSingles: ["check", "diff", "recursive", "write", "list", "color", "no-color"], suppressSingle: ["check"], subs: {
    fmt: { mode: "inplace", suppressSingle: ["check"], defaultTarget: "." },
    validate: { mode: "never" },
    plan: { mode: "never" },
    apply: { mode: "never" },
    init: { mode: "never" },
    version: { mode: "never" },
  } }, ["terraform", "tofu", "packer", "nomad"]),
  ...formatterTable({ longValues: ["check", "diff", "recursive", "write", "list", "color", "no-color", "verbose", "quiet", "version", "help", "config", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "inplace", "in-place", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "terragrunt-config", "terragrunt-working-dir", "terragrunt-non-interactive", "terragrunt-log-level", "terragrunt-log-format", "terragrunt-log-disable", "terragrunt-log-show-abs-paths", "terragrunt-log-custom-format", "terragrunt-debug", "terragrunt-source", "terragrunt-source-map", "terragrunt-source-update", "terragrunt-ignore-dependency-errors", "terragrunt-ignore-dependency-order", "terragrunt-include-external-dependencies", "terragrunt-exclude-external-dependencies", "terragrunt-parallelism", "terragrunt-fail-fast", "terragrunt-dependency-fetch-output-from-state", "terragrunt-fetch-dependency-output-from-state", "terragrunt-no-auto-init", "terragrunt-no-auto-retry", "terragrunt-no-auto-approve", "terragrunt-no-color", "terragrunt-no-hooks", "terragrunt-no-dependency-init", "terragrunt-no-dependency-fetch-output-from-state"], flagSingles: ["check", "diff", "recursive", "write", "list"], suppressSingle: ["check"], subs: {
    hclfmt: { mode: "inplace", suppressSingle: ["check"], defaultTarget: "." },
    fmt: { mode: "inplace", suppressSingle: ["check"], defaultTarget: "." },
    plan: { mode: "never" },
    apply: { mode: "never" },
    validate: { mode: "never" },
    version: { mode: "never" },
  } }, ["terragrunt"]),
  ...formatterTable({ mode: "inplace", dirLong: ["chdir"], requireAny: ["fix"], longValues: ["config", "format", "only", "enable-rule", "disable-rule", "var", "var-file", "chdir", "recursive", "minimum-failure-severity", "force", "color", "no-color", "fix", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "check", "diff", "dry-run", "inplace", "in-place", "write", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], defaultTarget: "." }, ["tflint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config-file", "profile", "rules-dir", "exclude", "tags", "skip-list", "warn-list", "enable-list", "disable-list", "format", "project-dir", "fix", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], defaultTarget: "." }, ["ansible-lint"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "dry", "dry-run", "diff"], longValues: ["check", "dry", "dry-run", "diff", "quiet", "experimental-config", "exclude", "threads", "verbose", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["alejandra"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff", "dry-run", "verify"], longValues: ["width", "indent", "verify", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["nixfmt"]),
  ...formatterTable({ mode: "inplace", requireAny: ["e", "edit"], longValues: ["exclude", "no-lambda-arg", "no-lambda-pattern-names", "no-underscore", "quiet", "fail", "edit", "verbose", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["deadnix"]),
  ...formatterTable({ longValues: ["config", "format", "ignore", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "exclude", "include", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fix: { mode: "inplace", defaultTarget: "." },
    check: { mode: "never" },
    explain: { mode: "never" },
    list: { mode: "never" },
    version: { mode: "never" },
  } }, ["statix"]),
  ...formatterTable({ longValues: ["diff", "exit-code", "write", "check", "verbose", "quiet", "version", "help", "config", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "template", "path", "exclude-paths", "config", "error-format", "timeout", "log-format", "log-level", "log-file", "log-prefix-name", "log-max-size", "log-max-files", "config", "vcs-enabled", "vcs-client-kind", "vcs-use-ignore-file", "vcs-root", "vcs-default-branch", "files-max-size", "files-ignore-unknown", "formatter-indent-style", "formatter-indent-width", "formatter-line-ending", "formatter-line-width", "formatter-attribute-position", "formatter-bracket-spacing", "formatter-expand", "formatter-use-editorconfig"], subs: {
    format: { mode: "inplace", requireAny: ["w", "write"], defaultTarget: "." },
    lint: { mode: "never" },
    breaking: { mode: "never" },
    generate: { mode: "never" },
    build: { mode: "never" },
    push: { mode: "never" },
    export: { mode: "never" },
    version: { mode: "never" },
  } }, ["buf"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config-path", "config-dir-path", "reporter", "fix-mode", "fix", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["protolint"]),
  ...formatterTable({ longValues: ["root", "config-path", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fmt: { mode: "inplace", suppressLong: ["check", "diff"], defaultTarget: "." },
    build: { mode: "never" },
    test: { mode: "never" },
    check: { mode: "never" },
    clean: { mode: "never" },
    version: { mode: "never" },
  } }, ["forge"]),
  ...formatterTable({ mode: "inplace", requireAny: ["fix"], longValues: ["config", "formatter", "max-warnings", "ignore-path", "quiet", "fix", "verbose", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "colors", "no-colors"] }, ["solhint"]),
  ...formatterTable({ longValues: ["simplify", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fmt: { mode: "inplace", suppressLong: ["check", "diff"], suppressShort: "d" },
    vet: { mode: "never" },
    eval: { mode: "never" },
    export: { mode: "never" },
    def: { mode: "never" },
    trim: { mode: "inplace", defaultTarget: "." },
    version: { mode: "never" },
  } }, ["cue"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "in-place", "inplace"], longValues: ["indent", "max-blank-lines", "string-style", "comment-style", "no-pad-arrays", "pad-objects", "pretty-field-names", "sort-imports", "in-place", "inplace", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"] }, ["jsonnetfmt"]),
  ...formatterTable({ longValues: ["ascii", "inplace", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    format: { mode: "inplace", requireAny: ["inplace", "in-place"] },
    lint: { mode: "never" },
    freeze: { mode: "inplace" },
    hash: { mode: "never" },
    version: { mode: "never" },
  } }, ["dhall"]),
  ...formatterTable({ longValues: ["indent", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    format: { mode: "inplace", suppressLong: ["check", "diff"] },
    eval: { mode: "never" },
    export: { mode: "never" },
    typecheck: { mode: "never" },
    version: { mode: "never" },
  } }, ["nickel"]),
  ...formatterTable({ mode: "inplace", requireAny: ["r"], requireOpt: ["mode", "fix"], longValues: ["mode", "type", "table", "indent", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "warnings", "lint", "format", "mode", "type", "table", "indent", "verbose", "quiet"] }, ["buildifier"]),
  ...formatterTable({ longValues: ["dry-run", "in-place", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    format: { mode: "inplace", requireAny: ["in-place", "inplace"], suppressLong: ["dry-run"] },
    gen: { mode: "never" },
    check: { mode: "never" },
    desc: { mode: "never" },
    ls: { mode: "never" },
    version: { mode: "never" },
  } }, ["gn"]),
  ...formatterTable({ longValues: ["check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fmt: { mode: "inplace", requireAny: ["i", "inplace", "in-place"], suppressShort: "c" },
    setup: { mode: "never" },
    test: { mode: "never" },
    version: { mode: "never" },
  } }, ["muon"]),
  ...formatterTable({ longValues: ["check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    format: { mode: "inplace", suppressLong: ["check", "diff"], defaultTarget: "." },
    check: { mode: "never" },
    version: { mode: "never" },
  } }, ["air"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff", "dry-run"], longValues: ["line-length", "use-spaces", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["gdformat"]),
  ...formatterTable({ mode: "inplace", requireAny: ["i", "inplace", "in-place"], longValues: ["indent-size", "brace-style", "soft-max-line-length", "space-after-cast", "space-after-keywords", "space-before-function-paren", "space-before-conditional", "space-before-for", "space-before-foreach", "space-before-while", "space-before-switch", "space-before-catch", "space-before-function", "space-before-delegate", "space-before-asm", "inplace", "in-place", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"] }, ["dfmt"]),
  ...formatterTable({ longValues: ["check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    fmt: { mode: "inplace", requireAny: ["w", "write"] },
    run: { mode: "never" },
    test: { mode: "never" },
    build: { mode: "never" },
    check: { mode: "never" },
    version: { mode: "never" },
  } }, ["v"]),
  ...formatterTable({ mode: "inplace", requireAny: ["inplace", "in-place"], longValues: ["config", "lines", "column-limit", "indentation-spaces", "wrap-spaces", "assignment-statement-alignment", "case-items-alignment", "class-member-variables-alignment", "compact-indexing-and-selections", "inplace", "in-place", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color"] }, ["verible-verilog-format"]),
  ...formatterTable({ mode: "option", outShort: "f", requireAny: ["fix"], longValues: ["config", "filename", "fix", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "c" }, ["vsg"]),
  ...formatterTable({ mode: "inplace", outLong: ["output-file"], outShort: "o", requireAny: ["b"], longValues: ["profile", "indent-columns", "maximum-line-length", "output-file", "backup-file-extension", "backup-and-modify-in-place", "modify-in-place", "check-syntax", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "pro" }, ["perltidy"]),
  ...formatterTable({ mode: "inplace", outLong: ["outfile"], outShort: "o", requireAny: ["r", "replace"], longValues: ["indent-size", "indent-char", "max-preserve-newlines", "wrap-line-length", "config", "type", "outfile", "file", "replace", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "f" }, ["js-beautify", "html-beautify", "css-beautify"]),
  ...formatterTable({ mode: "inplace", requireAny: ["reformat"], longValues: ["profile", "configuration", "extension", "exclude", "indent", "max-line-length", "format-css", "format-js", "preserve-blank-lines", "preserve-leading-space", "reformat", "check", "lint", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "e" }, ["djlint"]),
  ...formatterTable({ mode: "inplace", requireAny: ["auto-correct"], longValues: ["config", "path", "fail-level", "output", "category", "auto-correct", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], defaultTarget: "." }, ["theme-check"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["check", "diff", "dry-run"], longValues: ["config", "profile", "indent", "max-line-length", "end-of-line", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] }, ["fantomas"]),
  ...formatterTable({ longValues: ["check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    format: { mode: "inplace", suppressLong: ["check", "diff"], defaultTarget: "." },
    check: { mode: "never" },
    version: { mode: "never" },
  } }, ["csharpier"]),
  ...formatterTable({ longValues: ["include", "exclude", "severity", "diagnostics", "verbosity", "whitespace", "style", "analyzers", "verify-no-changes", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    format: { mode: "inplace", suppressLong: ["verify-no-changes", "check"], defaultTarget: "." },
    build: { mode: "never" },
    run: { mode: "never" },
    test: { mode: "never" },
    clean: { mode: "never" },
    restore: { mode: "never" },
    publish: { mode: "never" },
    pack: { mode: "never" },
    version: { mode: "never" },
  } }, ["dotnet"]),
  ...formatterTable({ longValues: ["file", "outdir", "outfile", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    format: { mode: "option", outLong: ["file"] },
    build: { mode: "option", outLong: ["outfile"] },
    version: { mode: "never" },
    lint: { mode: "never" },
  } }, ["bicep"]),
  ...formatterTable({ longValues: ["delete", "insert", "append", "subnode", "update", "move", "rename", "copy", "value", "type", "name", "inplace", "in-place", "check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], subs: {
    ed: { mode: "inplace", requireAny: ["L", "inplace", "in-place"], shortValues: "diasumrcvtn" },
    sel: { mode: "never" },
    val: { mode: "never" },
    fo: { mode: "never" },
    version: { mode: "never" },
  } }, ["xmlstarlet", "xml"]),
  ...formatterTable({ outShort: "o", outLong: ["output"], longValues: ["output", "format", "recover", "noout", "encode", "html", "xmlout", "dropdtd", "noblanks", "nocdata", "nonet", "nowrap", "loaddtd", "dtdvalid", "dtdvalidfpi", "schema", "relaxng", "schematron", "xinclude", "postvalid", "timing", "debug", "shell", "xpath", "repeat", "copy", "huge", "maxmem", "valid", "noent", "nowarning", "nsclean", "c14n", "c14n11", "exc-c14n", "format", "recover", "noout", "encode", "html", "xmlout", "dropdtd", "noblanks", "nocdata", "nonet", "nowrap", "loaddtd", "dtdvalid", "dtdvalidfpi", "schema", "relaxng", "schematron", "xinclude", "postvalid", "timing", "debug", "shell", "xpath", "repeat", "copy", "huge", "maxmem", "valid", "noent", "nowarning", "nsclean", "c14n", "c14n11", "exc-c14n", "output", "verbose", "quiet", "version", "help"] }, ["xmllint"]),
  ...formatterTable({ mode: "inplace", outLong: ["output"], outShort: "o", requireAny: ["m", "modify"], longValues: ["config", "output", "file", "modify", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "f" }, ["tidy"]),
  ...formatterTable({ outShort: "o", longValues: ["from-code", "to-code", "unicode-subst", "byte-subst", "widechar-subst", "output", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "ft" }, ["iconv"]),
  ...formatterTable({ mode: "inplace", suppressLong: ["dry-run", "check", "diff"], suppressShort: "n", longValues: ["dry-run", "check", "diff", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "special", "remove-trailing", "lower", "upper", "iso8859-1", "utf8", "safe", "sequence", "max-length", "verbose", "quiet", "dry-run", "check", "diff"] }, ["detox"]),
  ...formatterTable({ mode: "inplace", requireAny: ["notest"], longValues: ["f", "t", "from", "to", "encode", "list", "exec", "replace", "lower", "upper", "nosmart", "nfc", "nfd", "unesc", "escape", "interchangable", "notest", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "ft" }, ["convmv"]),
});

const FORMATTER_FLAG_LONGS = new Set(["write", "fix", "fix-only", "fix-dry-run", "add-noqa", "check", "check-only", "check-formatted", "check-equivalent", "diff", "dry-run", "dryrun", "inplace", "in-place", "verbose", "quiet", "version", "help", "stdin", "color", "no-color", "colors", "no-colors", "recursive", "list", "force", "safe", "preview", "unstable", "fast", "lint", "autocorrect", "autocorrect-all", "auto-correct", "autofix", "reformat", "replace", "no-backup", "modify", "edit", "notest", "yes", "validate", "test", "repair", "write-changes", "unsafe", "apply", "keepdate", "keep-bom", "add-bom", "remove-bom", "info", "all", "staged", "changed", "workspace", "parallel", "cache", "no-cache", "ignore-unknown", "with-node-modules", "no-editorconfig", "no-config", "no-plugin-search", "no-error-on-unmatched-pattern", "error-on-unmatched-pattern", "pass-on-no-patterns", "stats", "init", "mcp", "print-config", "inspect-config", "quiet", "silent", "frail", "watch", "tree", "inspect", "stdout", "atomic", "ensure-newline-before-comments", "force-grid-wrap", "force-single-line", "force-sort-within-sections", "from-first", "honor-noqa", "ignore-comments", "ignore-whitespace", "include-trailing-comma", "lexicographical", "no-inline-sort", "no-lines-before", "no-section-comments", "only-modified", "only-sections", "reverse-relative", "reverse-sort", "show-config", "show-files", "sort-relative-in-force-sorted-sections", "star-first", "treat-all-comment-as-code", "treat-comments-as-code", "use-parentheses", "color-output", "hang-closing", "aggressive", "experimental", "exit-code", "list-fixes", "global-config", "ignore-local-config", "exit-zero-even-if-changed", "keep-percent-format", "keep-mock", "keep-runtime-typing", "keep-patch-decorators", "keep-reversed", "keep-import", "remove-all-unused-imports", "expand-star-imports", "remove-duplicate-keys", "remove-unused-variables", "ignore-init-module-imports", "py3-plus", "py36-plus", "py37-plus", "py38-plus", "py39-plus", "py310-plus", "py311-plus", "py312-plus", "py313-plus", "py314-plus", "never-absolute", "fail-on-change", "transform-concats", "no-transform-concats", "transform-joins", "no-transform-joins", "transform-format", "no-transform-format", "transform-percent", "no-transform-percent", "extra", "format-only", "fix-issues", "print-issued-lines", "print-linter-name", "uniq-by-line", "sort-results", "new", "tests", "allow-parallel-runners", "allow-serial-runners", "show-stats", "fail-on-issues", "exclude-case-sensitive", "exclude-use-default", "backup", "error-on-unformatted", "unstable-features", "skip-children", "allow-dirty", "allow-staged", "allow-no-vcs", "broken-code", "idioms", "dry-run", "no-sort-includes", "sort-includes", "system-headers", "quiet", "list-checks", "dump-config", "enable-check-profile", "store-check-profile", "allow-enabling-analyzer-alpha-checkers", "use-color", "verify-config", "recursive", "exclude-list", "ignore-exclude-errors", "ignore-exclude-errors-x", "errors-to-stdout", "preserve-date", "formatted", "html", "ascii", "project", "check", "diff", "no-backup", "universal-indent", "if-changed", "tracking", "detect", "binary-next-line", "case-indent", "space-redirects", "keep-padding", "func-next-line", "minify", "apply-ignore", "simplify", "posix", "tab", "force-function-style", "force-exclusion", "display-cop-names", "display-style-guide", "extra-details", "fail-fast", "auto-gen-config", "auto-gen-only-exclude", "no-exclude-limit", "cache", "no-cache", "debug", "debug-cops", "disable-pending-cops", "enable-pending-cops", "only-guide-cops", "raise-cop-error", "safe-auto-correct", "disable-uncorrectable", "editor-mode", "no-editor-mode", "force-default-config", "ignore-parent-exclusion", "ignore-unrecognized-cops", "list-target-files", "show-docs-url", "show-version", "regenerate-todo", "server", "no-server", "restart-server", "stop-server", "server-status", "start-server", "detached", "no-detached", "lint-all", "using-cache", "allow-risky", "stop-on-violation", "sequential", "bail", "clear-cache", "aosp", "skip-sorting-imports", "skip-removing-unused-imports", "skip-reflowing-long-strings", "fix-imports-only", "set-exit-if-changed", "relative", "google-style", "kotlinlang-style", "meta-style", "build-upon-default-config", "create-baseline", "disable-default-rulesets", "non-interactive", "respect-project-filters", "ignore-unparsable-files", "set-exit-if-changed", "show", "summary", "check-formatted", "check-equivalent", "verify", "ast-check", "skip-git", "skip-github", "interface", "defaults", "no-tabular", "disable-progress-bar", "fast", "single-process", "no-space-function", "update-only", "notitle", "github", "gitlab", "bitbucket", "nodejs", "json", "number", "all", "no-header", "sort-inline-tables", "sort-table-keys", "trailing-comma-inline-array", "append", "minimum-failure-severity", "no-lambda-arg", "no-lambda-pattern-names", "no-underscore", "fail", "exit-code", "simplify", "no-pad-arrays", "pad-objects", "pretty-field-names", "sort-imports", "ascii", "sort-requires", "verify", "break-after-functioncall-lp", "break-before-functioncall-rp", "align-args", "chop-down-parameter", "chop-down-table", "extra-sep-at-table-end", "break-after-table-lb", "break-before-table-rb", "spaces-inside-table-braces", "spaces-inside-functioncall-parens", "spaces-inside-functiondef-parens", "spaces-around-equals-in-field", "keep-simple-control-block-one-line", "keep-simple-function-one-line", "align-parameter", "align-table-field", "use-spaces", "space-after-cast", "space-after-keywords", "space-before-function-paren", "space-before-conditional", "space-before-for", "space-before-foreach", "space-before-while", "space-before-switch", "space-before-catch", "space-before-function", "space-before-delegate", "space-before-asm", "compact-indexing-and-selections", "backup-and-modify-in-place", "modify-in-place", "check-syntax", "format-css", "format-js", "preserve-blank-lines", "preserve-leading-space", "whitespace", "style", "analyzers", "verify-no-changes", "recover", "noout", "html", "xmlout", "dropdtd", "noblanks", "nocdata", "nonet", "nowrap", "loaddtd", "xinclude", "postvalid", "timing", "debug", "shell", "copy", "huge", "valid", "noent", "nowarning", "nsclean", "special", "remove-trailing", "lower", "upper", "iso8859-1", "utf8", "safe", "sequence", "list", "replace", "lower", "upper", "nosmart", "nfc", "nfd", "unesc", "escape", "interchangable", "force", "sequence", "strict", "diacritics", "touch", "prettyPrint", "no-colors", "unwrapScalar", "no-doc", "front-matter"]);

interface FormatterScan {
  operands: string[];
  flags: Set<string>;
  long: Set<string>;
  opts: Map<string, string[]>;
}

function formatterScan(args: string[], spec: FormatterSpec): FormatterScan {
  const scan: FormatterScan = { operands: [], flags: new Set(), long: new Set(), opts: new Map() };
  const put = (key: string, value: string) => scan.opts.set(key, [...(scan.opts.get(key) ?? []), value]);
  const subs = Object.values(spec.subs ?? {});
  const all = [spec, ...subs];
  const longValues = new Set(all.flatMap((s) => [...(s.longValues ?? []), ...(s.outLong ?? []), ...(s.dirLong ?? []), ...(s.extraLong ?? [])]));
  const singleValues = [...new Set(all.flatMap((s) => s.singleValues ?? []))].sort((a, b) => b.length - a.length);
  const flagSingles = new Set(all.flatMap((s) => [...(s.flagSingles ?? []), ...(s.suppressSingle ?? [])]));
  const shortValues = all.map((s) => (s.shortValues ?? "") + (s.outShort ?? "") + (s.dirShort ?? "") + (s.extraShort ?? "")).join("");
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (/^-\d/.test(word)) { scan.flags.add(word[1]!); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (FORMATTER_FLAG_LONGS.has(name)) scan.long.add(name);
      else if (longValues.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    if (flagSingles.has(body)) { scan.long.add(body); continue; }
    const single = singleValues.find((name) => body === name || body.startsWith(name + "=") || body.startsWith(name + ":"));
    if (single) {
      const tail = body.slice(single.length).replace(/^[:=]/, "");
      if (tail) put(single, tail);
      else if (args[i + 1] !== undefined) put(single, args[++i]!);
      continue;
    }
    const eq = body.indexOf("=");
    if (eq !== -1 && longValues.has(body.slice(0, eq))) { put(body.slice(0, eq), body.slice(eq + 1)); continue; }
    const colon = body.indexOf(":");
    if (colon !== -1) {
      const base = body.slice(0, colon);
      const tail = body.slice(colon + 1);
      if (longValues.has(body) && args[i + 1] !== undefined) { put(body, args[++i]!); continue; }
      if (longValues.has(base) && /^[vasdtm](?::\d+)?$|^\d+$/.test(tail) && args[i + 1] !== undefined) { put(base, args[++i]!); continue; }
      if (longValues.has(base) && tail) { put(base, tail); continue; }
    }
    if (longValues.has(body) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) { put(body, args[++i]!); continue; }
    if (longValues.has(body)) { scan.long.add(body); for (const letter of body) scan.flags.add(letter); continue; }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (shortValues.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^[:=]/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const formatterLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

const formatterClean = (target: string) => target.replace(/^file:/i, "");
const formatterDerived = (file: string, ext: string) => file.replace(/\.[^/.]+$/, "") + ext;
const formatterInsert = (file: string, insert: string) => file.replace(/(\.[^/.]+)$/, insert + "$1");

function formatterFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.map((target) => target === undefined ? undefined : formatterClean(target)).filter(formatterLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}

function formatterSpecWrites(spec: FormatterSpec, args: string[]): string[] {
  const scan = formatterScan(args, spec);
  if (scan.long.has("help") || scan.long.has("version")) return [];
  let merged: FormatterSpec = spec;
  let operands = scan.operands;
  if (spec.subs) {
    const sub = operands[0];
    if (!sub || !Object.hasOwn(spec.subs, sub)) return [];
    merged = { ...spec, ...spec.subs[sub]!, subs: undefined };
    operands = operands.slice(1);
  }
  if ((merged.suppressLong ?? []).some((name) => scan.long.has(name) || scan.opts.has(name))) return [];
  if ((merged.suppressSingle ?? []).some((name) => scan.long.has(name))) return [];
  if ([...(merged.suppressShort ?? "")].some((letter) => scan.flags.has(letter))) return [];
  if ((merged.suppressOperands ?? []).includes(operands[0] ?? "")) return [];
  if (["write", "fix", "in-place", "inplace", "format", "autocorrect"].some((name) => scan.opts.get(name)?.includes("false"))) return [];
  const optValues = (names: string[] | undefined) => (names ?? []).flatMap((name) => scan.opts.get(name) ?? []);
  const outputs = [...optValues(merged.outLong), ...optValues(merged.dirLong), ...optValues(merged.extraLong),
    ...(merged.outShort ? scan.opts.get(merged.outShort) ?? [] : []),
    ...(merged.dirShort ? scan.opts.get(merged.dirShort) ?? [] : []),
    ...(merged.extraShort ? scan.opts.get(merged.extraShort) ?? [] : [])];
  const mode = merged.mode ?? "option";
  if (mode === "never") return [];
  const required = merged.requireAny?.some((name) => scan.opts.has(name) || scan.long.has(name) || scan.flags.has(name));
  const requiredOpt = merged.requireOpt ? scan.opts.get(merged.requireOpt[0])?.includes(merged.requireOpt[1]) : undefined;
  if ((merged.requireAny || merged.requireOpt) && !required && !requiredOpt && !(outputs.length && mode === "inplace")) return [];
  if (merged.minOperands !== undefined && operands.length < merged.minOperands && !outputs.length) return [];
  if (!operands.length && merged.defaultTarget && (mode === "inplace" || mode === "operands")) operands = [merged.defaultTarget];
  if (outputs.length && mode === "operands") return formatterFinish([...outputs, ...(merged.operandAt !== undefined ? [operands[merged.operandAt]] : operands)]);
  if (outputs.length) return formatterFinish(outputs);
  if (mode === "option") return merged.defaultDir && operands.length ? formatterFinish([merged.defaultDir]) : [];
  if (mode === "last") return operands.length >= (merged.minOperands ?? 2) ? formatterFinish([operands.at(-1)]) : [];
  if (mode === "operands") {
    if (merged.operandAt !== undefined) return formatterFinish([operands[merged.operandAt] ?? merged.defaultDir]);
    return formatterFinish(operands);
  }
  if (mode === "inplace") return formatterFinish(operands);
  if (mode === "derived") {
    if (merged.derivedReplace) return formatterFinish(operands.map((operand) => formatterDerived(operand, merged.derivedReplace!)));
    if (merged.derivedInsert) return formatterFinish(operands.map((operand) => formatterInsert(operand, merged.derivedInsert!)));
    return formatterFinish(operands.filter((word) => word !== "-").map((operand) => formatterDerived(operand, merged.derivedExt ?? "")));
  }
  if (mode === "lastOrDerived") {
    if (operands.length >= 2) return formatterFinish([operands.at(-1)]);
    return formatterFinish(operands.map((operand) => formatterDerived(operand, merged.derivedExt ?? "")));
  }
  return [];
}

function formatterWrites(words: string[], dir: string): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? formatterWrites(args.slice(at + 1), dir) : [];
  }
  if (/^(?:pnpm|npx|pnpx|npm|yarn|bunx)$/.test(verb)) {
    let at = 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--filter|-F|--filter-prod|-C|--dir|--prefix|--workspace|--cwd|--package|-p|--call|-c)$/.test(args[at]!)) at++;
    if (/^(?:exec|dlx|run|run-script|x)$/.test(args[at] ?? "")) at++;
    return args[at] ? formatterWrites(args.slice(at), dir) : [];
  }
  if (verb === "bundle" && args[0] === "exec" && args[1]) return formatterWrites(args.slice(1), dir);
  if (verb === "xcrun" && args[0]) return formatterWrites(args, dir);
  if (/^(?:poetry|uv|pipx)$/.test(verb) && args[0] === "run") {
    let at = 1;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--with|--python|-p|--extra|--group|--project|--directory|--package|--from|--index|--index-url|--find-links|--constraint|--override|--cache-dir|--config-file|--env-file|--with-editable|--with-requirements)$/.test(args[at]!)) at++;
    return args[at] ? formatterWrites(args.slice(at), dir) : [];
  }
  if (verb === "uvx" || verb === "pipx") {
    let at = verb === "pipx" && args[0] === "run" ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--with|--python|-p|--from|--index|--index-url|--find-links|--constraint|--override|--cache-dir|--config-file|--env-file|--with-editable|--with-requirements|--spec|--pip-args|--python-args|--system-site-packages|--include-deps|--include-apps)$/.test(args[at]!)) at++;
    return args[at] ? formatterWrites(args.slice(at), dir) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { black: "black", ruff: "ruff", isort: "isort", autopep8: "autopep8", yapf: "yapf", pyink: "pyink", blue: "blue", mdformat: "mdformat", sqlfluff: "sqlfluff", autoflake: "autoflake", docformatter: "docformatter", unify: "unify", flynt: "flynt", ssort: "ssort", usort: "usort", django_upgrade: "django-upgrade", pyupgrade: "pyupgrade", codespell: "codespell", darker: "darker", djlint: "djlint", yamlfmt: "yamlfmt" };
    const module = modules[args[1]!];
    return module ? formatterWrites([module, ...args.slice(2)], dir) : [];
  }
  if (verb === "yq") {
    const spec: FormatterSpec = { mode: "inplace", longValues: ["indent", "output-format", "input-format", "expression", "from-file", "prettyPrint", "no-colors", "colors", "unwrapScalar", "no-doc", "front-matter", "inplace", "in-place", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "Iop" };
    const rest = args[0] === "eval" || args[0] === "e" ? args.slice(1) : args;
    const scan = formatterScan(rest, spec);
    if (!scan.flags.has("i") && !scan.long.has("inplace") && !scan.long.has("in-place") && !scan.opts.has("inplace") && !scan.opts.has("in-place")) return [];
    return formatterFinish(scan.operands.slice(1));
  }
  if (verb === "gawk" || verb === "awk" || verb === "mawk" || verb === "nawk") {
    const spec: FormatterSpec = { mode: "inplace", longValues: ["file", "assign", "field-separator", "include", "load", "source", "inplace", "in-place", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "fFvi" };
    const scan = formatterScan(args, spec);
    const inplace = [...(scan.opts.get("i") ?? []), ...(scan.opts.get("inplace") ?? []), ...(scan.opts.get("in-place") ?? [])].some((value) => value === "inplace" || value === "in-place");
    if (!inplace && !scan.flags.has("i")) return [];
    if (!inplace) return [];
    return formatterFinish(scan.opts.has("f") || scan.opts.has("file") ? scan.operands : scan.operands.slice(1));
  }
  if (verb === "ruby") {
    const spec: FormatterSpec = { mode: "inplace", longValues: ["encoding", "external-encoding", "internal-encoding", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "eIr" };
    const scan = formatterScan(args, spec);
    if (!scan.flags.has("i") && ![...(scan.opts.get("i") ?? [])].length) return [];
    return formatterFinish(scan.operands);
  }
  if (["dos2unix", "unix2dos", "mac2unix", "unix2mac", "dos2mac", "mac2dos"].includes(verb)) {
    const spec: FormatterSpec = { mode: "inplace", longValues: ["keepdate", "keep-bom", "add-bom", "remove-bom", "force", "info", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "newfile", "oldfile", "keepdate", "keep-bom", "add-bom", "remove-bom", "force", "info", "verbose", "quiet", "version", "help"] };
    const scan = formatterScan(args, spec);
    if (scan.flags.has("i") || scan.long.has("info") || scan.opts.has("info")) return [];
    if (scan.flags.has("n")) return formatterFinish([scan.operands.at(-1)]);
    return formatterFinish(scan.operands);
  }
  if (verb === "recode") {
    const spec: FormatterSpec = { mode: "inplace", longValues: ["list", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors", "force", "sequence", "strict", "diacritics", "touch", "verbose", "quiet", "version", "help", "list"], shortValues: "p" };
    const scan = formatterScan(args, spec);
    if (scan.flags.has("l") || scan.long.has("list")) return [];
    return formatterFinish(scan.operands.slice(1));
  }
  if (verb === "crystal") {
    if (args[0] !== "tool" || args[1] !== "format") return [];
    const spec: FormatterSpec = { mode: "inplace", suppressLong: ["check", "diff", "dry-run"], longValues: ["check", "diff", "dry-run", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] };
    return formatterSpecWrites(spec, args.slice(2));
  }
  if (verb === "prisma") {
    if (args[0] !== "format") return [];
    const spec: FormatterSpec = { mode: "option", outLong: ["schema"], longValues: ["schema", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "check", "diff", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"] };
    const scan = formatterScan(args.slice(1), spec);
    const schema = scan.opts.get("schema")?.at(-1);
    return formatterFinish([schema ?? "prisma/schema.prisma"]);
  }
  if (verb === "just") {
    const spec: FormatterSpec = { mode: "option", outLong: ["justfile"], longValues: ["justfile", "working-directory", "fmt", "check", "diff", "unstable", "verbose", "quiet", "version", "help", "stdin", "stdin-filename", "config", "rules", "format", "exclude", "include", "ignore", "cache", "no-cache", "parallel", "jobs", "threads", "color", "no-color", "dry-run", "inplace", "in-place", "write", "fix", "apply", "unsafe", "suppress", "reason", "max-diagnostics", "diagnostic-level", "formatter", "colors", "no-colors"], shortValues: "f" };
    const scan = formatterScan(args, spec);
    if (!scan.long.has("fmt") && !scan.opts.has("fmt")) return [];
    if (scan.long.has("check") || scan.opts.has("check")) return [];
    const justfile = scan.opts.get("justfile")?.at(-1) ?? scan.opts.get("f")?.at(-1);
    return formatterFinish([justfile ?? "justfile"]);
  }
  if (verb === "dart" && args.some((word) => word === "--output=none" || word === "--output" )) {
    const at = args.indexOf("--output");
    if (args.includes("--output=none") || (at !== -1 && args[at + 1] === "none")) return [];
  }
  const spec = Object.hasOwn(FORMATTERS, verb) ? FORMATTERS[verb]! : undefined;
  if (!spec) return [];
  return formatterSpecWrites(spec, args);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...formatterWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
