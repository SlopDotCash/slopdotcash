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

/** One analysis tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface LintScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** How one linter, static analyser or security scanner spells the options that take a value, and where its report goes. */
interface LintSpec {
  /** Long option names (without dashes) that take the next word, or `=value`, as their value. */
  values?: string[];
  /** Short option letters that take the rest of their word, or the next word, as their value. */
  short?: string;
  /** The tool spells long options with one dash too: `gosec -out=gen/gosec.json`, `spotbugs -output gen/spotbugs.xml`. */
  singleDash?: boolean;
  /** Option names matching this take a value too: golangci-lint's `--output.json.path=gen/report.json`. */
  valuePattern?: RegExp;
  /** Where the tool writes its report, from its scan; empty when it only prints, reads, or fixes in place. */
  writes: (scan: LintScan, args: string[]) => string[];
}

/**
 * Scan an analysis tool's arguments past its settings' values, so `eslint --format json --output-file gen/eslint.json src`,
 * `checkov -o sarif --output-file-path gen/reports` (where `-o` is the format, not the file) and
 * `semgrep --config auto --sarif-output gen/semgrep.sarif src` write only what they name: `--output=gen/x`,
 * `--output gen/x` and `-ogen/x` all name the same setting, and `--` ends the options.
 */
function lintScan(args: string[], spec: LintSpec): LintScan {
  const values = new Set(spec.values ?? []), short = spec.short ?? "";
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || spec.singleDash) {
      const body = word.slice(word.startsWith("--") ? 2 : 1);
      const eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const takes = values.has(name) || (spec.valuePattern?.test(name) ?? false) || (name.length === 1 && short.includes(name));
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
 * A segment's command with a delegating runner taken off its front, and the analysis spellings that hide behind
 * another tool read as the tool itself: `pnpm exec eslint`, `uv run ruff`, `python -m bandit`, `go run …/gosec`.
 * A package script (`pnpm run lint`) is not a linter.
 */
function lintCommand(words: string[]): string[] {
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
  if (/^python[0-9.]*$/.test(rest[0] ?? "") && rest[1] === "-m" && /^(?:bandit|mypy|flake8|ruff|prospector|pip_audit)$/.test(rest[2] ?? "")) {
    return [rest[2]!.replace("_", "-"), ...rest.slice(3)];
  }
  if (rest[0] === "go" && rest[1] === "run" && rest[2] !== undefined) {
    return [path.basename(rest[2]).replace(/@.*$/, ""), ...rest.slice(3)];
  }
  return rest;
}

/** Every value an option was given, under any of its spellings. */
const lintNamed = ({ options }: LintScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/** The file in each `format:file` reporter value: detekt's `--report sarif:gen/detekt.sarif`, golangci-lint's `--out-format json:gen/report.json`. A bare format prints. */
const lintColonTargets = (values: string[]) =>
  values.flatMap((value) => value.split(",")).map((part) => part.includes(":") ? part.slice(part.indexOf(":") + 1) : "").filter(Boolean);

/** The file in each `format=file` output value: grype's and syft's `-o sarif=gen/report.sarif`. A bare format prints. */
const lintEqTargets = (values: string[]) =>
  values.filter((value) => value.includes("=")).map((value) => value.slice(value.indexOf("=") + 1)).filter(Boolean);

/** A report file an analysis tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
const lintTarget = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && target !== "stdout" && target !== "/dev/null" && target !== "/dev/stdout"
  && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

/** The usable targets among these, in order, each once. */
const lintTargets = (targets: (string | undefined)[]) => [...new Set(targets.filter(lintTarget))];

/** A tool whose report is the named output option, under any of its spellings: `-o`, `--output`, `-output`. */
const lintReport = (values: string[], short: string, ...outputs: string[]): LintSpec =>
  ({ values, short, writes: (scan) => lintNamed(scan, ...outputs) });

/** The same, for a tool that spells long options with one dash too. */
const lintDashReport = (values: string[], short: string, ...outputs: string[]): LintSpec =>
  ({ values, short, singleDash: true, writes: (scan) => lintNamed(scan, ...outputs) });

/**
 * The analysis tools — linters, type checkers, static analysers, security and supply-chain scanners, and the
 * dependency, duplication, licence and code-size reporters beside them: each tool's settings that take a value, and
 * where its report goes. A form that only prints its findings (shellcheck, hadolint, staticcheck, `npm audit`),
 * reads a baseline back, or fixes source in place writes no report nameable here.
 */
const LINT_TOOLS: Record<string, LintSpec> = {
  // JavaScript and TypeScript: the report file beside the format, never the format itself.
  eslint: lintReport(["output-file", "format", "config", "ext", "ignore-path", "ignore-pattern", "parser", "plugin", "rule", "env", "global", "resolve-plugins-relative-to", "max-warnings", "cache-location", "cache-strategy", "flag"], "ofc", "o", "output-file"),
  stylelint: lintReport(["output-file", "formatter", "config", "ignore-path", "ignore-pattern", "max-warnings", "cache-location", "custom-syntax"], "ofc", "o", "output-file"),
  biome: lintReport(["reporter-file", "reporter", "config-path", "max-diagnostics", "skip", "only", "formatter-enabled", "linter-enabled", "assist-enabled"], "", "reporter-file"),
  tslint: lintReport(["out", "config", "format", "project", "exclude", "rules-dir"], "ocfper", "o", "out"),
  madge: lintReport(["image", "basedir", "extensions", "exclude", "depends", "webpack-config", "ts-config", "layout", "rankdir"], "", "image"),
  "dependency-cruiser": lintReport(["output-to", "output-type", "config", "include-only", "exclude", "focus", "reaches", "collapse", "max-depth", "progress", "ts-config", "webpack-config", "args"], "Tc", "output-to"),
  depcruise: lintReport(["output-to", "output-type", "config", "include-only", "exclude", "focus", "reaches", "collapse", "max-depth", "progress", "ts-config", "webpack-config", "args"], "Tc", "output-to"),
  jscpd: lintReport(["output", "reporters", "format", "min-tokens", "min-lines", "max-lines", "max-size", "ignore", "pattern", "config", "threshold", "mode", "gitignore"], "orc", "o", "output"),
  markdownlint: lintReport(["output", "config", "ignore"], "oc", "o", "output"),
  spectral: lintReport(["output", "format", "ruleset", "encoding", "fail-severity"], "ofr", "o", "output"),
  retire: lintReport(["outputpath", "outputformat", "path", "jsrepo", "noderepo", "ignore", "severity", "exitwith"], "", "outputpath"),
  njsscan: lintReport(["output", "config", "missing-controls"], "o", "o", "output"),
  "license-checker": lintReport(["out", "start", "customPath", "excludePackages", "onlyAllow", "failOn"], "", "out"),
  // Python: checkers and scanners name a report, a report directory, or a baseline they rewrite.
  ruff: lintReport(["output-file", "output-format", "config", "select", "ignore", "extend-select", "extend-ignore", "target-version", "cache-dir", "exclude", "extend-exclude", "per-file-ignores", "line-length", "respect-gitignore"], "", "output-file"),
  flake8: lintReport(["output-file", "format", "select", "ignore", "extend-ignore", "max-line-length", "max-complexity", "exclude", "filename", "jobs", "per-file-ignores", "extend-exclude"], "j", "output-file"),
  mypy: lintReport(["junit-xml", "cobertura-xml-report", "txt-report", "html-report", "linecount-report", "lineprecision-report", "any-exprs-report", "config-file", "cache-dir", "python-version", "python-executable", "platform", "exclude", "package", "module"], "pm", "junit-xml", "cobertura-xml-report", "txt-report", "html-report", "linecount-report", "lineprecision-report", "any-exprs-report"),
  bandit: lintReport(["output", "format", "configfile", "ini", "exclude", "skips", "tests", "severity-level", "confidence-level", "msg-template", "baseline", "context-lines", "number"], "cfoxstn", "o", "output"),
  semgrep: lintReport(["output", "sarif-output", "gitlab-sast-output", "gitlab-secrets-output", "junit-xml-output", "text-output", "emacs-output", "vim-output", "config", "exclude", "include", "severity", "lang", "pattern", "metrics", "timeout", "jobs", "max-memory", "max-target-bytes", "dataflow-traces", "baseline-commit", "project-root"], "celoj", "o", "output", "sarif-output", "gitlab-sast-output", "gitlab-secrets-output", "junit-xml-output", "text-output", "emacs-output", "vim-output"),
  "pip-audit": lintReport(["output", "format", "requirement", "index-url", "extra-index-url", "cache-dir", "timeout", "vulnerability-service", "ignore-vuln", "aliases"], "ofr", "o", "output"),
  "pip-licenses": lintReport(["output-file", "format", "order", "ignore-packages", "from", "python"], "", "output-file"),
  pytype: lintReport(["output", "python-version", "config", "jobs", "platform", "imports-map"], "oj", "o", "output"),
  prospector: {
    values: ["output-format", "profile", "path", "max-line-length", "doc-warnings", "test-warnings", "member-warnings", "tool", "uses", "pylint-config-file"],
    short: "op",
    writes: (scan) => lintColonTargets(lintNamed(scan, "o", "output-format")),
  },
  "detect-secrets": {
    values: ["baseline", "exclude-files", "exclude-lines", "exclude-secrets", "string", "plugin"],
    writes: (scan) => scan.operands[0] === "scan" ? lintNamed(scan, "baseline") : [],
  },
  // Go: gosec's one-dash output, golangci-lint's per-format report paths.
  gosec: lintDashReport(["out", "log", "fmt", "exclude", "include", "severity", "confidence", "tags", "exclude-dir", "exclude-generated"], "", "out", "log"),
  "golangci-lint": {
    values: ["out-format", "config", "timeout", "concurrency", "enable", "disable", "exclude", "exclude-dirs", "exclude-files", "issues-exit-code", "max-issues-per-linter", "max-same-issues", "new-from-rev", "new-from-patch", "default", "modules-download-mode", "go"],
    short: "cED",
    valuePattern: /^output\..+\.path$/,
    writes: (scan) => [
      ...[...scan.options].filter(([name]) => /^output\..+\.path$/.test(name)).flatMap(([, values]) => values),
      ...lintColonTargets(lintNamed(scan, "out-format")),
    ],
  },
  "osv-scanner": lintReport(["output", "format", "config", "lockfile", "experimental-plugins", "call-analysis"], "o", "o", "output"),
  "go-licenses": {
    values: ["save_path", "ignore"],
    writes: (scan) => scan.operands[0] === "save" ? lintNamed(scan, "save_path") : [],
  },
  // JVM and Kotlin: checkstyle, PMD, SpotBugs, detekt's and ktlint's reporter values.
  checkstyle: lintReport(["output", "format", "config", "charset"], "cfo", "o", "output"),
  pmd: lintReport(["report-file", "format", "dir", "rulesets", "cache", "minimum-tokens", "language", "exclude", "aux-classpath", "encoding", "threads", "property", "uri", "file-list"], "dRfrt", "r", "report-file"),
  spotbugs: lintDashReport(["output", "project", "exclude", "include", "effort", "threshold", "maxRank", "bugCategories", "onlyAnalyze", "auxclasspath", "sourcepath", "release", "relaxed", "training", "visitors", "omitVisitors", "chooseVisitors", "choosePlugins", "pluginList", "userPrefs", "timestampNow"], "", "output"),
  detekt: {
    values: ["report", "input", "config", "baseline", "excludes", "includes", "plugins", "jvm-target", "language-version", "max-issues", "parallel"],
    short: "icb",
    writes: (scan) => [
      ...lintColonTargets(lintNamed(scan, "report")),
      ...(scan.flags.has("create-baseline") ? lintNamed(scan, "b", "baseline") : []),
    ],
  },
  ktlint: {
    values: ["reporter", "config", "editorconfig", "log-level", "patterns", "disabled_rules", "code-style"],
    writes: (scan) => lintNamed(scan, "reporter").flatMap((value) =>
      value.split(",").filter((part) => part.startsWith("output=")).map((part) => part.slice("output=".length))),
  },
  "dependency-check": lintReport(["out", "format", "scan", "project", "data", "log", "suppression", "exclude", "failOnCVSS", "nvdApiKey", "connectionString", "dbUser", "dbPassword", "dbDriverName", "dbDriverPath", "proxyserver", "proxyport", "proxyuser", "proxypass", "cveUrlBase", "cveUrlModified"], "ofsp", "o", "out", "log"),
  qodana: lintReport(["results-dir", "output-dir", "project-dir", "config", "profile-name", "baseline", "linter", "image", "script", "diff-start", "diff-end", "fail-threshold", "coverage-dir"], "i", "results-dir", "output-dir"),
  // Ruby, PHP and the baseline writers.
  brakeman: lintReport(["output", "format", "config", "skip-libs", "separate-models", "app-path", "only", "except", "compare", "run-all-checks"], "ofc", "o", "output"),
  rubocop: lintReport(["out", "format", "config", "only", "except", "require", "cache-root", "fail-level", "display-style-guide", "extra-details"], "ofcr", "o", "out"),
  phpstan: {
    values: ["error-format", "configuration", "level", "memory-limit", "autoload-file", "pro", "tmp-file"],
    short: "cl",
    // `--generate-baseline` takes its file only as `=file`; bare, it writes the default baseline beside the config,
    // and the word after it is a path to analyse, not the baseline.
    writes: (_scan, args) => args.flatMap((arg, at) =>
      arg.startsWith("--generate-baseline=") ? [arg.slice("--generate-baseline=".length)]
        : arg === "--generate-baseline" && (args[at + 1] === undefined || args[at + 1]!.startsWith("-")) ? ["phpstan-baseline.neon"] : []),
  },
  psalm: lintReport(["report", "set-baseline", "config", "threads", "show-info", "output-format", "find-dead-code", "taint-analysis"], "c", "report", "set-baseline"),
  phpmd: lintReport(["reportfile", "reportfile-html", "reportfile-text", "reportfile-xml", "reportfile-sarif", "baseline-file", "exclude", "minimumpriority", "rulesets", "suffixes", "strict", "ignore-violations-on-exit", "cache-file", "cache-strategy", "threads"], "", "reportfile", "reportfile-html", "reportfile-text", "reportfile-xml", "reportfile-sarif"),
  phan: lintReport(["output", "output-mode", "config-file", "project-root-directory", "file-list", "exclude-directory-list", "analyze-file-list", "directory", "include-analysis-file-list", "processes", "minimum-severity", "color-scheme"], "omd", "o", "output"),
  // C, C++, Haskell, Erlang and the Infer results directory.
  "clang-tidy": lintDashReport(["export-fixes", "checks", "config-file", "header-filter", "format-style", "extra-arg", "extra-arg-before", "line-filter", "use-color", "warnings-as-errors", "exclude-header-filter"], "", "export-fixes"),
  cppcheck: lintReport(["output-file", "cppcheck-build-dir", "template", "template-location", "enable", "suppress", "exclude", "include", "define", "std", "platform", "jobs", "addon", "library", "rule-file", "file-list", "check-level", "max-configs", "language", "relative-paths"], "IDj", "output-file", "cppcheck-build-dir"),
  oclint: lintDashReport(["report-type", "o", "rc", "exclude", "max-priority-1", "max-priority-2", "max-priority-3", "rule"], "", "o"),
  hlint: lintReport(["report", "hint", "ignore", "with-group", "package", "language", "extension", "cross", "find", "default", "only", "show"], "X", "report"),
  dialyzer: lintDashReport(["output_plt", "init_plt", "plt", "apps", "files_rec", "warning"], "", "output_plt"),
  infer: {
    values: ["results-dir", "project-root", "buck-target", "gradle-target", "maven-target", "xcode-target", "inferconfig-path", "config-gating-report", "costs-current", "costs-previous", "differential", "write-website"],
    writes: (scan) => /^(?:run|capture)$/.test(scan.operands[0] ?? "")
      ? lintNamed(scan, "results-dir").length ? lintNamed(scan, "results-dir") : ["infer-out"] : [],
  },
  // Security, infrastructure and supply-chain scanners: the SARIF, JSON or SBOM file they are told to leave.
  snyk: lintReport(["json-file-output", "sarif-file-output", "file", "severity-threshold", "org", "project-name", "target-reference", "target-name", "docker", "policy-path", "exclude", "sub-project", "detection-depth", "scan", "var-file"], "", "json-file-output", "sarif-file-output"),
  trivy: {
    values: ["output", "format", "severity", "template", "ignorefile", "cache-dir", "config", "skip-dirs", "skip-files", "scanners", "vuln-type", "pkg-types", "exit-code", "timeout", "db-repository", "java-db-repository", "policy", "data", "namespace", "trace", "rekor-url", "sbom-sources", "vex", "show-suppressed", "ignore-policy", "ignore-status", "fixed-version", "dependency-tree", "list-all-pkgs"],
    short: "oft",
    writes: (scan) => /^(?:version|help)$/.test(scan.operands[0] ?? "") ? [] : lintNamed(scan, "o", "output"),
  },
  grype: {
    values: ["output", "template", "config", "file", "scope", "exclude", "platform", "name", "by-cve", "only-fixed", "only-notfixed", "fail-on", "add-cpes-if-none", "distro", "vex", "vex-add", "vex-documents", "output-template-file"],
    short: "oc",
    writes: (scan) => lintEqTargets(lintNamed(scan, "o", "output")),
  },
  syft: {
    values: ["output", "config", "scope", "exclude", "select-catalogers", "platform", "name", "source-name", "source-version", "file", "catalogers", "default-catalogers", "enrich", "override-default-catalogers"],
    short: "oc",
    writes: (scan) => lintEqTargets(lintNamed(scan, "o", "output")),
  },
  checkov: lintReport(["output", "output-file-path", "directory", "file", "framework", "check", "skip-check", "config-file", "external-checks-dir", "external-checks-git", "baseline", "repo-root-for-plan-enrichment", "var-file", "skip-path", "skip-framework", "soft-fail-on", "hard-fail-on", "policy-metadata-filter", "policy-metadata-filter-exception", "output-bc-ids", "download-external-modules", "evaluate-variables", "secrets-scan-file-type", "block-list-secret-scan", "summary-position"], "dof", "output-file-path"),
  tfsec: lintReport(["out", "format", "exclude", "config-file", "minimum-severity", "tfvars-file", "workspace", "exclude-path", "exclude-downloaded-modules", "concise-output", "no-colour", "no-color", "custom-check-dir", "custom-check-url", "rego-policy-dir", "rego-only", "filter-results", "print-rego-input", "debug", "run-statistics", "include-passed", "include-ignored", "ignore-hcl-errors", "single-thread", "tfvars", "update"], "f", "out"),
  kics: lintReport(["output-path", "path", "report-formats", "config", "exclude-paths", "exclude-queries", "type", "payload-lines", "queries-path", "libraries-path", "output-name", "log-path", "log-level", "fail-on", "bom", "cloud-provider", "exclude-categories", "exclude-results", "exclude-severities", "ignore-on-exit", "minimal-ui", "no-progress", "parallel", "profiling", "secrets-regexes-path", "timeout", "verbose", "disable-secrets", "disable-full-descriptions", "experimental-queries", "input-data", "max-resolver-depth", "max-file-size"], "po", "o", "output-path"),
  gitleaks: lintReport(["report-path", "report-format", "config", "source", "log-opts", "baseline-path", "gitleaks-ignore-path", "exit-code", "max-target-megabytes", "max-decode-depth", "max-archive-depth", "follow-symlinks", "redact", "ignore-gitleaks-allow", "log-level", "enable-rule", "platform", "stderr", "verbose"], "rcs", "r", "report-path"),
  bearer: lintReport(["output", "format", "config", "scanner", "severity", "category", "exclude-path", "exclude-rule", "only-rule", "report", "domain", "context", "debug", "quiet", "force", "exit-code", "parallel", "timeout", "skip-path", "disable-default-rules", "external-rule-dir", "host", "port", "encryption-key", "disable-version-check", "no-color"], "f", "output"),
  "ansible-lint": lintReport(["sarif-file", "config-file", "exclude", "tags", "skip-list", "profile", "format", "project-dir", "offline", "parseable", "quiet", "show-relpath", "strict", "warn-list", "write-list", "enable-list", "kinds", "progressive", "nocolor", "force-color", "exclude_paths", "rules-dir", "transform"], "ctxfR", "sarif-file"),
  codeql: {
    values: ["output", "format", "sarif-category", "threads", "ram", "max-paths", "language", "source-root", "command", "codescanning-config", "additional-packs", "search-path", "model-packs", "logdir", "verbosity", "build-mode", "build-command"],
    short: "jlsc",
    writes: (scan) => scan.operands[0] !== "database" ? []
      : scan.operands[1] === "create" ? [scan.operands[2] ?? ""]
        : /^(?:analyze|interpret-results)$/.test(scan.operands[1] ?? "") ? lintNamed(scan, "output") : [],
  },
  "sonar-scanner": {
    values: [],
    // The scanner's own settings ride in `-Dkey=value` words: its working directory and the dump it can be told to leave.
    writes: (_scan, args) => args.flatMap((arg) => {
      const match = /^-Dsonar\.(?:working\.directory|scanner\.dumpToFile)=(.+)$/.exec(arg);
      return match ? [match[1]!] : [];
    }),
  },
  cdxgen: lintReport(["output", "type", "spec-version", "project-name", "project-version", "exclude", "filter", "profile", "lifecycle", "standard", "author", "server-url", "api-key"], "ot", "o", "output"),
  scancode: lintReport(["json-pp", "json", "csv", "html", "spdx-rdf", "spdx-tv", "cyclonedx", "cyclonedx-xml", "jinja-html", "custom-output", "processes", "timeout", "max-in-memory", "from-json", "ignore", "include", "max-depth", "min-score", "license-score", "copyright-score", "email-score", "url-score"], "n", "json-pp", "json", "csv", "html", "spdx-rdf", "spdx-tv", "cyclonedx", "cyclonedx-xml", "jinja-html", "custom-output"),
  ort: lintReport(["output-dir", "input-dir", "config-dir", "ort-file", "report-formats", "analyzer-result", "advisor-result", "evaluator-result", "scanner-result"], "iof", "o", "output-dir"),
  // Code size, counted into a named report.
  scc: lintReport(["output", "format", "exclude-dir", "include-ext", "exclude-ext", "count-as", "sort", "languages", "not-match", "remap-all", "remap-unknown", "size-unit", "workers"], "of", "o", "output"),
  cloc: lintReport(["out", "exclude-dir", "include-lang", "exclude-lang", "exclude-ext", "include-ext", "exclude-list-file", "list-file", "config", "read-lang-def", "write-lang-def", "force-lang", "force-lang-def", "max-file-size", "not-match-d", "not-match-f", "report-file", "sql-project", "stdin-name", "strip-comments", "vcs"], "", "out"),
};

/** The report file a linter, static analyser or security scanner writes, in the directory it runs in; empty for any other command. */
function lintWrites(words: string[]): string[] {
  const [verb, ...args] = lintCommand(words);
  const spec = verb === undefined ? undefined : LINT_TOOLS[verb];
  if (!spec) return [];
  if (args.some((arg) => /^(?:--help|-h|--version|-V)$/.test(arg)) || /^(?:version|help)$/.test(args[0] ?? "")) return [];
  return lintTargets(spec.writes(lintScan(args, spec), args));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the report file a linter, static analyser or security scanner writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...lintWrites(words)]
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
