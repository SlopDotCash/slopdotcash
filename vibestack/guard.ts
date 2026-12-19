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

/**
 * The tools that rewrite their file operands in place: formatters, fixers, in-place editors and search-and-replace
 * tools. Each row says how the tool is read: the options that take the next word as their value (`values`, and the
 * short `letters` among them), the subcommands it writes under and whether each writes as it stands (`always`) or
 * only with a gate option (`gated`), the gate and stop options, and how many leading operands are an expression,
 * script or pattern rather than a file (`skip`, waived when a `script` option supplies it instead). A tool with no
 * `sub` writes under its own name; `bare` lets a subcommand tool write without one. `single` tools spell long
 * options with one dash (`terraform fmt -check`). A rewrite whose target the command line does not name — a patch's
 * files, an editor buffer saved under another name, operands read from stdin — stays unknown, as with `xargs`.
 */
interface Rewriter {
  values?: string[];
  letters?: string;
  sub?: Record<string, "always" | "gated">;
  subOptional?: string[];
  bare?: boolean;
  gate?: string[];
  stop?: string[];
  gateValue?: [string[], string];
  stopValue?: [string[], string];
  require?: string[];
  skip?: number;
  script?: string[];
  single?: boolean;
  payload?: RegExp;
  assignments?: boolean;
}

const REWRITERS: Record<string, Rewriter> = {
  // Formatters and fixers that print to stdout until a gate option sends the result back into the file.
  prettier: { gate: ["--write", "-w"], stop: ["--stdin-filepath"], values: ["--config", "--parser", "--plugin", "--ignore-path", "--stdin-filepath", "--tab-width", "--print-width", "--trailing-comma", "--arrow-parens", "--prose-wrap", "--html-whitespace-sensitivity", "--end-of-line", "--quote-props", "--embedded-language-formatting", "--log-level", "--cache-location", "--vue-indent-script-and-style"] },
  eslint: { gate: ["--fix"], stop: ["--fix-dry-run", "--stdin"], values: ["--config", "-c", "--ext", "--ignore-path", "--ignore-pattern", "--rule", "--parser", "--plugin", "--env", "--global", "--resolve-plugins-relative-to", "--output-file", "-o", "--format", "-f", "--max-warnings", "--cache-location", "--cache-strategy", "--stdin-filename", "--fix-type", "--flag"], letters: "cof" },
  stylelint: { gate: ["--fix"], values: ["--config", "--ignore-path", "--ignore-pattern", "--formatter", "-f", "--output-file", "-o", "--max-warnings", "--cache-location", "--stdin-filename", "--custom-syntax"], letters: "fo" },
  oxlint: { gate: ["--fix", "--fix-suggestions", "--fix-dangerously"], values: ["--config", "-c", "--ignore-pattern", "--format", "-f", "--max-warnings", "--threads"], letters: "cf" },
  biome: { sub: { check: "gated", format: "gated", lint: "gated" }, gate: ["--write", "--apply", "--fix"], stop: ["--stdin-file-path"], values: ["--config-path", "--stdin-file-path", "--log-level", "--max-diagnostics", "--diagnostic-level", "--only", "--skip", "--formatter-indent-style", "--formatter-indent-width", "--formatter-line-width", "--javascript-formatter-quote-style", "--json-formatter-indent-style"] },
  buf: { sub: { format: "gated" }, gate: ["--write", "-w"], values: ["--path", "--exclude-path", "--config", "--error-format", "--output", "-o"], letters: "o" },
  gofmt: { gate: ["-w"], values: ["-r", "-cpuprofile"], letters: "r" },
  goimports: { gate: ["-w"], values: ["-local", "-srcdir"], letters: "" },
  "clang-format": { gate: ["-i", "--in-place"], values: ["--style", "--fallback-style", "--assume-filename", "--cursor", "--lines", "--offset", "--length", "-style", "-fallback-style", "-assume-filename", "-cursor", "-lines", "-offset", "-length"] },
  shfmt: { gate: ["--write", "-w"], values: ["--indent", "-i", "--filename", "--language-dialect"], letters: "i" },
  yapf: { gate: ["--in-place", "-i"], values: ["--style", "--exclude", "--lines", "--parallel", "-p"], letters: "p" },
  autopep8: { gate: ["--in-place", "-i"], values: ["--max-line-length", "--select", "--ignore", "--exclude", "--jobs", "-j"], letters: "j" },
  ktlint: { gate: ["--format", "-F"], values: ["--editorconfig", "--ruleset", "-R", "--reporter", "--log-level", "--code"], letters: "R" },
  "swift-format": { sub: { format: "gated" }, bare: true, gate: ["--in-place", "-i"], values: ["--configuration"] },
  "cmake-format": { gate: ["--in-place", "-i"], values: ["--config-file", "-c", "--config", "--command-line-width"], letters: "c" },
  rubocop: { gate: ["--auto-correct", "-a", "--auto-correct-all", "-A"], values: ["--config", "-c", "--only", "--except", "--require", "-r", "--format", "-f", "--out", "-o", "--parallel", "-P"], letters: "crfoP" },
  standardrb: { gate: ["--fix"], values: ["--config", "--format", "-f", "--out", "-o", "--only", "--except", "--require", "-r", "--parallel", "-P"], letters: "forP" },
  "ast-grep": { subOptional: ["run", "scan"], gate: ["--update-all", "-U"], skip: 0, values: ["--pattern", "-p", "--rewrite", "-r", "--lang", "-l", "--config", "-c", "--selector", "--strictness", "--globs", "--context", "-C", "--threads", "-j"], letters: "prlcCj" },
  sg: { subOptional: ["run", "scan"], gate: ["--update-all", "-U"], values: ["--pattern", "-p", "--rewrite", "-r", "--lang", "-l", "--config", "-c", "--selector", "--strictness", "--globs", "--context", "-C", "--threads", "-j"], letters: "prlcCj" },
  comby: { single: true, gate: ["-in-place"], skip: 2, values: ["-matcher", "-timeout", "-extensions", "-exclude-dir", "-exclude", "-rule", "-templates"] },
  ruplacer: { gate: ["--go"], skip: 2, values: ["--type", "--glob", "--color"] },
  // Formatters that rewrite in place as they stand, until a check, diff or dry-run option says otherwise.
  black: { stop: ["--check", "--diff"], values: ["--line-length", "-l", "--config", "--target-version", "-t", "--exclude", "--extend-exclude", "--force-exclude", "--include", "--workers", "-W", "--required-version", "--stdin-filename", "--code"], letters: "ltW" },
  isort: { stop: ["--check", "--check-only", "--diff", "--df", "--stdout"], values: ["--profile", "--line-length", "-l", "--src", "--settings-path", "--settings-file", "--skip", "--extend-skip", "--known-first-party", "--known-third-party", "--known-local-folder", "--virtual-env", "--conda-env", "--jobs", "-j", "--filename"], letters: "lj" },
  rustfmt: { stop: ["--check"], stopValue: [["--emit"], "stdout"], values: ["--edition", "--config-path", "--config", "--emit", "--file-lines", "--color", "--print-config", "--unstable-features"] },
  stylua: { stop: ["--check", "--stdin-filepath"], values: ["--config-path", "-f", "--stdin-filepath", "--range-start", "--range-end", "--indent-type", "--indent-width", "--quote-style", "--call-parentheses", "--line-endings", "--column-width", "--sort-requires"], letters: "f" },
  swiftformat: { stop: ["--lint", "--dryrun", "--dry-run"], values: ["--config", "--swiftversion", "--indent", "--rules", "--disable", "--enable", "--exclude", "--header", "--output", "--cache", "--exclude-patterns"] },
  buildifier: { single: true, stop: ["-mode=check", "-mode=diff", "-mode=print"], values: ["-mode", "-type", "-lint", "-warnings", "-build_file_name", "-workspace_file_name", "-v", "-r"] },
  dprint: { sub: { fmt: "always" }, stop: ["--stdin"], values: ["--config", "-c", "--stdin", "--log-level", "--plugins"], letters: "c" },
  deno: { sub: { fmt: "always" }, stop: ["--check"], values: ["--config", "-c", "--line-width", "--indent-width", "--prose-wrap", "--ext", "--ignore"], letters: "c" },
  ruff: { sub: { check: "gated", format: "always" }, bare: true, gate: ["--fix"], stop: ["--check", "--diff", "--fix-only"], values: ["--config", "--select", "--ignore", "--extend-select", "--extend-ignore", "--target-version", "--line-length", "--exclude", "--extend-exclude", "--output-format", "--stdin-filename", "--cache-dir", "--respect-gitignore"] },
  terraform: { sub: { fmt: "always" }, single: true, stop: ["-check"], stopValue: [["-write"], "false"], values: ["-chdir"] },
  tofu: { sub: { fmt: "always" }, single: true, stop: ["-check"], stopValue: [["-write"], "false"], values: ["-chdir"] },
  mix: { sub: { format: "always" }, stop: ["--check-formatted"], values: ["--dot-formatter", "--migrate"] },
  gleam: { sub: { format: "always" }, stop: ["--check"], values: ["--stdin"] },
  zig: { sub: { fmt: "always" }, stop: ["--check", "--stdin"], values: [] },
  "php-cs-fixer": { sub: { fix: "always" }, stop: ["--dry-run"], values: ["--config", "--rules", "--path-mode", "--using-cache", "--allow-risky", "--format", "--cache-file", "--show-progress"] },
  taplo: { sub: { fmt: "always" }, stop: ["--check"], values: ["--config", "-c", "--option", "--colors", "--diff"], letters: "c" },
  fastmod: { stop: ["--dry-run"], skip: 2, values: ["--extensions", "-e", "--dir", "--exclude-dirs"], letters: "e" },
  // Editors and stream tools whose operand, or whose expression's following operands, are rewritten in place.
  sponge: { values: [] },
  sd: { stop: ["--preview", "-p"], skip: 2, values: ["--flags", "-f", "--color"], letters: "f" },
  yq: { subOptional: ["eval", "e", "eval-all", "ea"], gate: ["--inplace", "--in-place", "-i"], skip: 1, values: ["--output-format", "-o", "--input-format", "-p", "--indent", "-I", "--expression"], letters: "opI" },
  awk: { gateValue: [["-i", "--include"], "inplace"], skip: 1, script: ["-f", "--file", "--source"], assignments: true, values: ["--field-separator", "-F", "--assign", "-v", "--file", "-f", "--include", "-i", "--source", "--exec", "-E"], letters: "FvfiE" },
  gawk: { gateValue: [["-i", "--include"], "inplace"], skip: 1, script: ["-f", "--file", "--source"], assignments: true, values: ["--field-separator", "-F", "--assign", "-v", "--file", "-f", "--include", "-i", "--source", "--exec", "-E"], letters: "FvfiE" },
  sed: { gate: ["--in-place", "-i"], skip: 1, script: ["-e", "-f", "--expression", "--file"], values: ["--expression", "-e", "--file", "-f", "--line-length", "-l"], letters: "efl" },
  perl: { gate: ["-i"], skip: 1, script: ["-e", "-E"], values: ["-e", "-E", "-M", "-m", "-I", "-F", "-C", "-D"], letters: "eEMmIFCD" },
  ruby: { gate: ["-i"], require: ["-e"], values: ["-e", "-I", "-r", "-C", "-E", "--encoding"], letters: "eIrCE" },
  ...Object.fromEntries(["vim", "nvim", "vi", "ex"].map((name) => [name, {
    payload: /(?:^|[\s|:])\s*(?:w|write|wq|wqa|wqall|wall|xa|xit|update|up)(?:!|\s|$|:)/,
    values: ["-c", "--cmd", "-u", "-S", "--servername", "--startuptime"],
    letters: "cuS",
  } as Rewriter])),
};

/** The files one in-place rewriter segment rewrites, read as its options are read: value options consume their value, a short cluster ends at a letter that takes the rest, `--` ends the options, and `-` is stdin, not a file. */
function rewriterFiles(row: Rewriter, rest: string[]): string[] {
  const options: { name: string; value?: string }[] = [];
  const operands: string[] = [];
  const payloads: string[] = [];
  let mode: "always" | "gated" | undefined = row.sub ? undefined : row.gate || row.gateValue || row.payload ? "gated" : "always";
  let first = true;
  const takes = (name: string) => row.values?.includes(name) ?? false;
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { operands.push(...rest.slice(at + 1)); break; }
    if (row.payload && word.startsWith("+") && word.length > 1) { payloads.push(word.slice(1)); continue; }
    const long = word.startsWith("--") && word.length > 2 ? word.slice(2) : row.single && /^-[a-z][a-z-]{2,}/.test(word) ? word.slice(1) : undefined;
    if (long !== undefined) {
      const eq = long.indexOf("=");
      const name = `${row.single && !word.startsWith("--") ? "-" : "--"}${eq === -1 ? long : long.slice(0, eq)}`;
      const value = eq === -1 ? (takes(name) ? rest[++at] : undefined) : long.slice(eq + 1);
      options.push({ name, value });
      if (row.payload && (name === "-c" || name === "--cmd") && value) payloads.push(value);
      continue;
    }
    if (/^-[a-zA-Z]/.test(word)) {
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        if (!/[a-zA-Z0-9]/.test(letter)) break;
        const name = `-${letter}`;
        if (takes(name) || row.letters?.includes(letter)) {
          const attached = word.slice(i + 1).replace(/^=/, "");
          const value = attached || rest[++at];
          options.push({ name, value });
          if (row.payload && name === "-c" && value) payloads.push(value);
          break;
        }
        options.push({ name });
      }
      continue;
    }
    if (first && row.sub) {
      first = false;
      const sub = row.sub[word];
      if (sub) { mode = sub; continue; }
      if (!row.bare) return [];
      mode = "gated";
    } else if (first && row.subOptional?.includes(word)) {
      first = false;
      continue;
    }
    first = false;
    operands.push(word);
  }
  if (!mode) return [];
  const named = (names: string[] | undefined) => names?.some((entry) => {
    const eq = entry.indexOf("=");
    return options.some(({ name, value }) => eq === -1 ? name === entry && value !== "false" : name === entry.slice(0, eq) && value === entry.slice(eq + 1));
  }) ?? false;
  if (named(row.stop)) return [];
  if (row.stopValue && options.some(({ name, value }) => row.stopValue![0].includes(name) && value === row.stopValue![1])) return [];
  if (row.require && !named(row.require)) return [];
  if (mode === "gated") {
    const gated = row.payload ? payloads.some((payload) => row.payload!.test(payload))
      : row.gateValue ? options.some(({ name, value }) => row.gateValue![0].includes(name) && value === row.gateValue![1])
      : named(row.gate);
    if (!gated) return [];
  }
  let skip = row.script && named(row.script) ? 0 : row.skip ?? 0;
  if (skip > 0 && operands[0] === "") skip++;
  return operands.slice(skip).filter((word) => word !== "" && word !== "-" && !word.startsWith("!") && !word.includes("://")
    && !(row.assignments && /^[A-Za-z_]\w*=/.test(word)));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, and what the in-place rewriters put back into their file operands, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const rewritten = verb !== undefined && Object.hasOwn(REWRITERS, verb) ? rewriterFiles(REWRITERS[verb]!, rest) : [];
    return [...writes, ...(verb === "tee" ? rest.filter((word) => !word.startsWith("-")) : []), ...rewritten].filter(Boolean).map((target) => path.resolve(dir, target));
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
