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

/**
 * The formatters and linters that rewrite the files they are given: some only under a flag (`prettier --write`,
 * `eslint --fix`, `gofmt -w`), some by default unless told to check (`black`, `rustfmt`, `ruff format`, `deno fmt`).
 * One table for the family: how each tool is switched on, the check and dry-run forms that switch it back off, the
 * options whose value is not a file, the options whose value is a file the tool writes (a report), and the
 * subcommands that do the rewriting where a tool has them. A dry run never writes; a check flag only stops a
 * by-default tool, since `gofmt -w -d` and `prettier --write --check` still write.
 */
interface Formatter {
  always?: boolean;
  write?: string[];
  writeLetters?: string;
  check?: string[];
  checkLetters?: string;
  dry?: string[];
  dryLetters?: string;
  values?: string[];
  valueLetters?: string;
  valuePrefixes?: string[];
  outputs?: string[];
  outputLetters?: string;
  outputReplaces?: boolean;
  generated?: Record<string, string>;
  flags?: string[];
  unknownLongValue?: boolean;
  subs?: Record<string, Formatter>;
  otherSubs?: string[];
  subRequired?: boolean;
}
const FORMATTERS: Record<string, Formatter> = {
  prettier: { write: ["write"], writeLetters: "w", check: ["check", "list-different"], checkLetters: "cl", values: ["config", "config-precedence", "ignore-path", "plugin", "parser", "stdin-filepath", "tab-width", "print-width", "trailing-comma", "prose-wrap", "arrow-parens", "end-of-line", "html-whitespace-sensitivity", "embedded-language-formatting", "quote-props", "object-wrap"] },
  eslint: { write: ["fix"], dry: ["fix-dry-run", "stdin"], values: ["config", "ext", "ignore-path", "ignore-pattern", "parser", "parser-options", "plugin", "rule", "resolve-plugins-relative-to", "format", "max-warnings", "stdin-filename", "cache-location", "cache-strategy", "flag", "concurrency", "fix-type"], valueLetters: "cf", outputs: ["output-file"], outputLetters: "o" },
  biome: { values: ["config-path", "max-diagnostics", "only", "skip", "diagnostic-level", "log-level", "log-kind"], valuePrefixes: ["formatter-", "javascript-", "json-", "css-", "graphql-", "html-", "linter-", "assist-"], subs: { format: { write: ["write", "fix"] }, check: { write: ["write", "fix"] }, lint: { write: ["write", "fix"] } }, otherSubs: ["ci", "migrate", "init", "explain", "version", "help", "lsp-proxy", "rage", "search", "clean"], subRequired: true },
  oxlint: { write: ["fix", "fix-suggestions", "fix-dangerously"], values: ["config", "deny", "allow", "warn", "format", "ignore-pattern", "tsconfig", "threads"], valueLetters: "cDAWf" },
  stylelint: { write: ["fix"], values: ["config", "config-basedir", "custom-syntax", "formatter", "ignore-path", "ignore-pattern", "max-warnings", "stdin-filename", "cache-location", "cache-strategy", "fix-type"], valueLetters: "fi", outputs: ["output-file"], outputLetters: "o" },
  markdownlint: { write: ["fix"], dry: ["stdin"], values: ["config", "ignore", "enable", "disable"], valueLetters: "ci", outputs: ["output"], outputLetters: "o" },
  "markdownlint-cli2": { write: ["fix"], values: ["config", "format"], outputs: ["output"] },
  black: { always: true, check: ["check", "diff"], values: ["line-length", "target-version", "config", "include", "exclude", "extend-exclude", "force-exclude", "stdin-filename", "required-version", "workers"], valueLetters: "ltW" },
  isort: { always: true, check: ["check-only", "diff"], checkLetters: "cd", dry: ["stdout"], values: ["profile", "settings-path", "settings-file", "line-length", "multi-line-output", "indent", "known-first-party", "known-third-party", "known-local-folder", "src", "skip", "skip-glob", "extend-skip", "extend-skip-glob"], valueLetters: "wmp" },
  ruff: { write: ["fix", "fix-only"], dry: ["diff"], values: ["config", "select", "ignore", "extend-select", "extend-ignore", "target-version", "line-length", "output-format", "cache-dir", "exclude", "extend-exclude", "per-file-ignores", "stdin-filename", "fixable", "unfixable", "extend-fixable", "extend-unfixable", "required-version"], subs: { format: { always: true, check: ["check", "diff"] }, check: { write: ["fix", "fix-only"], dry: ["diff"] } }, otherSubs: ["rule", "linter", "config", "clean", "server", "analyze", "version", "help"] },
  gofmt: { writeLetters: "w", checkLetters: "dl", valueLetters: "r" },
  goimports: { writeLetters: "w", checkLetters: "dl", values: ["local", "srcdir"] },
  gofumpt: { writeLetters: "w", checkLetters: "d", values: ["lang"] },
  rustfmt: { always: true, check: ["check"], values: ["config-path", "edition", "config", "file-lines", "color", "style-edition", "emit"] },
  "clang-format": { writeLetters: "i", dry: ["dry-run"], dryLetters: "n", values: ["style", "fallback-style", "assume-filename", "lines", "offset", "length", "cursor", "qualifier-alignment", "sort-includes"] },
  shfmt: { write: ["write"], writeLetters: "w", check: ["diff", "list", "find"], checkLetters: "dlf", values: ["indent", "filename", "language-dialect"], valueLetters: "i" },
  taplo: { values: ["config", "schema", "log-level"], subs: { fmt: { always: true, check: ["check", "diff"] }, format: { always: true, check: ["check", "diff"] } }, otherSubs: ["lint", "get", "completions", "help"], subRequired: true },
  dprint: { values: ["config", "plugins"], valueLetters: "c", subs: { fmt: { always: true }, format: { always: true } }, otherSubs: ["check", "init", "config", "completions", "output-file-path", "output-resolved-config", "clear-cache", "help"], subRequired: true },
  deno: { values: ["config"], valueLetters: "c", subs: { fmt: { always: true, check: ["check"], values: ["config", "ignore", "ext", "line-width", "indent-width", "prose-wrap"], valueLetters: "c" }, lint: { write: ["fix"], values: ["config", "ignore", "rules-tags", "rules-exclude", "rules-include"], valueLetters: "c" } }, otherSubs: ["run", "test", "check", "task", "eval", "compile", "bundle", "doc", "info", "upgrade", "install", "uninstall", "cache", "coverage", "bench", "add", "remove", "init", "publish", "help"], subRequired: true },
  autopep8: { write: ["in-place"], writeLetters: "i", check: ["diff"], checkLetters: "d", values: ["max-line-length", "indent-size", "select", "ignore", "exclude", "line-range", "jobs", "hang-closing"], valueLetters: "j" },
  yapf: { write: ["in-place"], writeLetters: "i", check: ["diff"], checkLetters: "d", values: ["style", "lines", "exclude"], valueLetters: "le" },
  rubocop: { write: ["autocorrect", "autocorrect-all", "auto-correct"], writeLetters: "aA", values: ["config", "only", "except", "require", "format", "cache-root"], valueLetters: "crf", outputs: ["out"], outputLetters: "o", generated: { "auto-gen-config": ".rubocop_todo.yml", "auto-gen-only-exclude": ".rubocop_todo.yml" } },
  standardrb: { write: ["fix", "fix-unsafely"], values: ["config", "format", "only", "except", "require"], generated: { "generate-todo": ".standard_todo.yml" } },
  "php-cs-fixer": { subs: { fix: { always: true, dry: ["dry-run"], values: ["config", "rules", "using-cache", "cache-file", "path-mode", "format", "show-progress", "allow-risky"] } }, otherSubs: ["describe", "help", "list", "self-update", "check"], subRequired: true },
  pint: { always: true, check: ["test", "diff"], values: ["config", "preset"] },
  swiftformat: { always: true, dry: ["dryrun", "lint"], values: ["config", "exclude", "swiftversion", "indent", "tabwidth", "linebreaks", "semicolons", "trimwhitespace", "wrapcollections", "wrapparameters", "wraparguments", "closingparen", "funcattributes", "typeattributes", "varattributes", "header", "ifdef", "importgrouping", "trailingcommas"], flags: ["verbose", "quiet", "lenient", "strict"], unknownLongValue: true },
  ktlint: { write: ["format"], writeLetters: "F", dry: ["stdin"], values: ["editorconfig", "reporter", "log-level", "baseline"] },
  "google-java-format": { write: ["replace"], writeLetters: "i", dry: ["dry-run"], dryLetters: "n", check: ["set-exit-if-changed"], values: ["lines", "offset", "length", "assume-filename"] },
  scalafmt: { always: true, check: ["test", "check", "diff"], values: ["config", "exclude", "mode"], valueLetters: "c" },
  "elm-format": { write: ["yes"], dry: ["validate"], outputs: ["output"], outputLetters: "o", outputReplaces: true },
  ormolu: { writeLetters: "i", values: ["mode", "config", "ghc-opt"], valueLetters: "m" },
  "stylish-haskell": { write: ["in-place"], writeLetters: "i", values: ["config"], valueLetters: "c" },
  mix: { subs: { format: { always: true, check: ["check", "check-formatted"], values: ["dot-formatter", "stdin-filename"], generated: { migrate: ".formatter.exs" } } }, subRequired: true },
};

/** A formatter verb by its name: a path (`./node_modules/.bin/prettier`) and a script suffix (`prettier.cjs`) taken off. */
const formatterName = (word: string) => path.basename(word).replace(/\.(?:[cm]?js|exe)$/, "");

/**
 * The formatter a segment runs, with a runner taken off its front (`npx prettier`, `pnpm exec eslint`,
 * `pnpm prettier`, `uv run ruff`, `bundle exec rubocop`, `python3 -m black`), or undefined when it runs none.
 * A script name (`pnpm run format`) is not a formatter: what it runs cannot be told from the command line.
 */
function formatterWords(words: string[]): string[] | undefined {
  const verb = formatterName(words[0] ?? "");
  if (Object.hasOwn(FORMATTERS, verb)) return [verb, ...words.slice(1)];
  if (/^python[\d.]*$/.test(verb)) {
    for (let at = 1; at < words.length && words[at]!.startsWith("-"); at++) {
      if (words[at] === "-c") return undefined;
      if (words[at] === "-m") {
        const module = words[at + 1] ?? "";
        return Object.hasOwn(FORMATTERS, module) ? [module, ...words.slice(at + 2)] : undefined;
      }
    }
    return undefined;
  }
  const direct = ["npx", "pnpx", "bunx", "uvx"].includes(verb);
  const optionalSub = ["pnpm", "yarn", "npm", "bun"].includes(verb);
  const requiredSub: Record<string, string[]> = { uv: ["run"], poetry: ["run"], pdm: ["run"], hatch: ["run"], pipx: ["run"], bundle: ["exec"] };
  if (!direct && !optionalSub && !Object.hasOwn(requiredSub, verb)) return undefined;
  const runnerValues = new Set(["package", "filter", "filter-prod", "dir", "prefix", "workspace", "cwd", "with", "from", "python", "directory", "project", "config"]);
  let at = 1, subSeen = direct;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (word.startsWith("-")) {
      const name = word.replace(/^--?/, "").split("=")[0]!;
      if (name === "call" || (name === "c" && verb === "npx")) return undefined;
      if (!word.includes("=") && (runnerValues.has(name) || "pFC".includes(name) && word.length === 2)) at++;
      continue;
    }
    if (!subSeen && (optionalSub ? ["exec", "dlx", "x", "run", "run-script"].includes(word) : requiredSub[verb]!.includes(word) || (verb === "uv" && word === "tool"))) {
      subSeen = true;
      continue;
    }
    break;
  }
  if (!subSeen && !optionalSub) return undefined;
  const tool = formatterName(words[at] ?? "");
  return Object.hasOwn(FORMATTERS, tool) ? [tool, ...words.slice(at + 1)] : undefined;
}

/** What one formatter command writes, as written; empty for any other verb, a check, or a dry run. */
function formatter(words: string[]): string[] {
  const unwrapped = formatterWords(words);
  if (!unwrapped) return [];
  let spec = FORMATTERS[unwrapped[0]!]!;
  let args = unwrapped.slice(1);
  if (spec.subs) {
    let at = 0;
    for (; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--help" || word === "--version" || word === "-h") return [];
      if (word === "--" || word === "-" || !word.startsWith("-")) break;
      if (word.startsWith("--")) {
        if (!word.includes("=") && (spec.values ?? []).includes(word.slice(2))) at++;
      } else if ([...word.slice(1)].some((letter) => (spec.valueLetters ?? "").includes(letter)) && (spec.valueLetters ?? "").includes(word.at(-1)!)) at++;
    }
    const first = args[at];
    if (first !== undefined && Object.hasOwn(spec.subs, first)) {
      const sub = spec.subs[first]!;
      spec = { ...spec, ...sub, values: [...(spec.values ?? []), ...(sub.values ?? [])], valueLetters: (spec.valueLetters ?? "") + (sub.valueLetters ?? ""), subs: undefined, subRequired: undefined };
      args = args.slice(at + 1);
    } else if (spec.subRequired || (first !== undefined && (spec.otherSubs ?? []).includes(first))) return [];
  }
  const operands: string[] = [], extra: string[] = [];
  let write = false, check = false, dry = false, options = true;
  const noteValue = (name: string, value: string | undefined) => {
    if (name === "mode" || name === "m") {
      if (value === "inplace") write = true;
      else if (value === "check" || value === "stdout" || value === "diff") dry = true;
    }
    if (name === "emit" && value === "stdout") dry = true;
  };
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!options || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { options = false; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      let value = eq === -1 ? undefined : word.slice(eq + 1);
      if (name === "help" || name === "version") return [];
      if ((spec.outputs ?? []).includes(name)) {
        if (value === undefined) value = args[++at];
        if (value !== undefined) extra.push(value);
      } else if ((spec.values ?? []).includes(name) || (spec.valuePrefixes ?? []).some((prefix) => name.startsWith(prefix))) {
        if (value === undefined) value = args[++at];
        noteValue(name, value);
      } else if ((spec.write ?? []).includes(name)) write = true;
      else if ((spec.dry ?? []).includes(name)) dry = true;
      else if ((spec.check ?? []).includes(name)) check = true;
      else if (spec.generated && Object.hasOwn(spec.generated, name)) extra.push(spec.generated[name]!);
      else if (spec.unknownLongValue && value === undefined && !(spec.flags ?? []).includes(name) && args[at + 1] !== undefined && !args[at + 1]!.startsWith("-")) at++;
      continue;
    }
    for (let i = 1; i < word.length; i++) {
      const letter = word[i]!;
      if (letter === "h") return [];
      if ((spec.outputLetters ?? "").includes(letter) || (spec.valueLetters ?? "").includes(letter)) {
        const value = i + 1 < word.length ? word.slice(i + 1) : args[++at];
        if ((spec.outputLetters ?? "").includes(letter)) { if (value !== undefined) extra.push(value); }
        else noteValue(letter, value);
        break;
      }
      if ((spec.writeLetters ?? "").includes(letter)) write = true;
      else if ((spec.dryLetters ?? "").includes(letter)) dry = true;
      else if ((spec.checkLetters ?? "").includes(letter)) check = true;
    }
  }
  if (spec.outputReplaces && extra.length) return [...new Set(extra)];
  const rewrites = !dry && (spec.always ? !check : write);
  const files = rewrites ? operands.filter((operand) => operand !== "-" && operand !== "/dev/stdin" && !operand.startsWith("!")) : [];
  return [...new Set([...files, ...extra])];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the files a formatter or linter rewrites in place, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap((segment) => {
    const { words: [verb, ...rest], dir, writes } = segment;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...formatter(segment.words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
