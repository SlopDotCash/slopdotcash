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
 * A test runner's options: the `--long`, single-dash `-long` (Go, Xcode, VSTest) and short names whose value is a
 * report, coverage or snapshot file or directory it writes, the options whose value is a setting to skip over, so
 * `pytest -k gen --junitxml=gen/results.xml` and `rspec --format html --out gen/report.html` write only what they
 * name, values worth capturing because a default output is derived from them (a reporter string, a config string),
 * and the spellings that only list, collect or explain and so write no report at all.
 */
interface TestSpec {
  out?: string[]; outPrefix?: string[]; singleOut?: string[]; shortOut?: string;
  capture?: string[]; captureShort?: string; optionalOut?: string[];
  skip?: string[]; skipShort?: string; stop?: string[];
}
const TEST_OUTPUTS: Record<string, TestSpec> = {
  jest: { out: ["--coverageDirectory", "--outputFile", "--cacheDirectory"], skip: ["--config", "--testPathPattern", "--testNamePattern", "--testPathIgnorePatterns", "--maxWorkers", "--selectProjects", "--roots", "--setupFiles", "--transform", "--moduleNameMapper", "--coverageProvider", "--coverageReporters", "--reporters", "--preset", "--env", "--runner", "--testRunner", "--globalSetup", "--globalTeardown", "--snapshotResolver", "--watchPathIgnorePatterns"], skipShort: "ctw", stop: ["--listTests", "--showConfig"] },
  vitest: { out: ["--coverage.reportsDirectory", "--outputFile"], outPrefix: ["--outputFile."], skip: ["--config", "--reporter", "--dir", "--root", "--project", "--testNamePattern", "--coverage.provider", "--coverage.reporter", "--pool", "--environment", "--mode", "--exclude", "--include", "--sequence.seed", "--retry", "--testTimeout", "--hookTimeout", "--maxWorkers", "--minWorkers"], skipShort: "ct", stop: ["--list"] },
  mocha: { capture: ["--reporter-options", "--reporter-option"], skip: ["--reporter", "--require", "--config", "--timeout", "--grep", "--fgrep", "--file", "--extension", "--spec", "--sort", "--slow", "--retries", "--parallel", "--jobs", "--package", "--ui", "--global", "--ignore", "--watch-files", "--watch-ignore"], skipShort: "Rrtg" },
  ava: { skip: ["--match", "--timeout", "--concurrency", "--fail-fast", "--verbose", "--tap", "--color", "--node-arguments"], skipShort: "mt" },
  c8: { out: ["--reports-dir", "--report-dir", "--temp-directory"], skip: ["--reporter", "--exclude", "--include", "--extension", "--src", "--all", "--check-coverage", "--lines", "--functions", "--branches", "--statements", "--watermarks", "--skip-full", "--clean"] },
  nyc: { out: ["--report-dir", "--reports-dir", "--temp-dir", "--cache-dir"], skip: ["--reporter", "--exclude", "--include", "--extension", "--cwd", "--require", "--instrument", "--source-map", "--all", "--check-coverage", "--lines", "--functions", "--branches", "--statements", "--exclude-after-remap", "--produce-source-map"] },
  istanbul: { out: ["--dir"], skip: ["--report", "--include", "--exclude", "--root", "--config", "--print", "--verbose", "--hook-run-in-context", "--default-excludes"], shortOut: "", skipShort: "x" },
  cypress: { capture: ["--config", "--reporter-options"], skip: ["--project", "--spec", "--browser", "--env", "--reporter", "--group", "--tag", "--ci-build-id", "--parallel", "--record", "--key", "--port", "--config-file"], skipShort: "Pber" },
  playwright: { out: ["--output"], skip: ["--config", "--project", "--grep", "--grep-invert", "--workers", "--reporter", "--timeout", "--retries", "--shard", "--global-timeout", "--max-failures", "--repeat-each", "--browser", "--channel"], skipShort: "cgj", stop: ["--list"] },
  pytest: { out: ["--junitxml", "--junit-xml", "--html", "--json-report-file", "--log-file", "--basetemp", "--result-log", "--pastebin"], capture: ["--cov-report"], skip: ["--override-ini", "--config-file", "-c", "--rootdir", "--confcutdir", "--ignore", "--ignore-glob", "--deselect", "--maxfail", "--tb", "--color", "--durations", "--cov-config", "--cov-fail-under", "--cov-branch", "--cov-append", "--cov-context", "--junit-prefix", "--log-level", "--log-format", "--log-date-format", "--assert", "--setup-show", "--collect-only", "--keywords", "--markers"], skipShort: "okmpc", stop: ["--collect-only", "--co", "--fixtures", "--markers", "--version"] },
  coverage: { out: ["--data-file"], capture: ["--directory"], captureShort: "d", shortOut: "o", skip: ["--source", "--include", "--omit", "--exclude-lines", "--precision", "--format", "--sort", "--fail-under", "--title", "--show-contexts", "--contexts", "--skip-covered", "--skip-empty"], skipShort: "m" },
  behave: { out: ["--outfile", "--junit-directory"], shortOut: "o", skip: ["--format", "--tags", "--name", "--include", "--exclude", "--logging-level", "--logging-format", "--userdata", "--define", "--stop", "--show-source", "--show-timings", "--color", "--no-color"], skipShort: "ftn", stop: ["--dry-run"] },
  robot: { capture: ["--output", "--log", "--report", "--xunit", "--outputdir", "--debugfile"], captureShort: "olrxdb", skip: ["--variable", "--test", "--suite", "--include", "--exclude", "--name", "--loglevel", "--listener", "--variablefile", "--argumentfile", "--pythonpath", "--tagstatinclude", "--tagstatexclude", "--settag", "--removekeywords", "--flattenkeywords", "--prerunmodifier", "--prerebotmodifier", "--maxerrorlines", "--timestampoutputs", "--splitlog", "--logtitle", "--reporttitle", "--reportbackground", "--suitestatlevel", "--tagdoc", "--tagstatlink", "--metadata", "--doc", "--console", "--consolewidth", "--consolemarkers", "--dotted", "--quiet", "--nostatusrc", "--runemptysuite", "--dryrun"], skipShort: "vtsi eNLVAP".replace(" ", ""), stop: ["--dryrun"] },
  go: { singleOut: ["coverprofile", "cpuprofile", "memprofile", "blockprofile", "mutexprofile", "trace", "o"], skip: ["--tags"], skipShort: "", stop: ["-list"] },
  cargo: { out: ["--output-dir", "--output-path", "--target-dir"], capture: ["--out"], skip: ["--package", "--bin", "--test", "--example", "--bench", "--features", "--jobs", "--message-format", "--manifest-path", "--profile", "--exclude", "--workspace", "--all", "--lib", "--bins", "--tests", "--benches", "--examples", "--all-targets", "--doc", "--frozen", "--offline", "--locked", "--verbose", "--quiet", "--color", "--config", "--timings", "--future-incompat-report", "--unit-graph", "--ignore-rust-version", "--keep-going", "--fail-fast", "--no-fail-fast", "--release", "--dev", "--exclude-from-coverage", "--engine", "--timeout", "--follow-exec", "--skip-clean", "--no-dead-code", "--ignored", "--include-ignored", "--exact", "--show-output", "--nocapture", "--test-threads", "--format", "--logfile"], skipShort: "pjb" },
  dotnet: { out: ["--results-directory", "--blame-hang-dump-dir", "--artifacts-path"], capture: ["--logger"], skip: ["--filter", "--framework", "--configuration", "--settings", "--verbosity", "--runtime", "--project", "--collect", "--blame", "--blame-crash", "--blame-hang", "--blame-hang-timeout", "--diag", "--list-tests", "--no-build", "--no-restore", "--arch", "--os", "--source", "--property"], skipShort: "fcsv" },
  vstest: { out: ["--ResultsDirectory", "--results-directory"], singleOut: ["ResultsDirectory", "results-directory"], capture: ["--Logger", "--logger"], skip: ["--TestCaseFilter", "--Framework", "--Settings", "--Parallel", "--Platform", "--TestAdapterPath", "--InIsolation", "--Blame", "--Diag", "--ListTests", "--Collect", "--RunSettings"] },
  phpunit: { out: ["--log-junit", "--coverage-html", "--coverage-clover", "--coverage-xml", "--coverage-cobertura", "--coverage-crap4j", "--coverage-php", "--testdox-html", "--testdox-text", "--testdox-xml", "--log-teamcity", "--log-events-text", "--log-events-verbose-text", "--cache-directory", "--coverage-directory"], optionalOut: ["--coverage-text"], skip: ["--configuration", "--filter", "--group", "--exclude-group", "--testsuite", "--colors", "--bootstrap", "--coverage-filter", "--coverage-exclude", "--test-suffix", "--order-by", "--random-order-seed", "--repeat", "--stop-on-failure", "--fail-on-warning", "--display-warnings", "--teamcity", "--testdox", "--verbose", "--debug", "--printer", "--migrate-configuration", "--generate-configuration", "--atleast-version", "--check-version", "--list-tests", "--list-suites", "--list-groups"], skipShort: "c", stop: ["--list-tests", "--list-suites", "--list-groups", "--migrate-configuration", "--generate-configuration"] },
  rspec: { out: ["--out", "--deprecation-out"], shortOut: "o", skip: ["--format", "--tag", "--exclude-pattern", "--pattern", "--require", "--order", "--seed", "--example", "--default-path", "--profile", "--backtrace", "--warnings", "--color", "--tty", "--fail-fast", "--failure-exit-code", "--error-exit-code", "--init", "--configure", "--options", "--no-drb", "--drb", "--drb-port"], skipShort: "ftr e".replace(" ", ""), stop: ["--dry-run", "--init"] },
  swift: { out: ["--xunit-output", "--result-bundle-path", "--scratch-path", "--build-path"], skip: ["--filter", "--skip", "--parallel", "--num-workers", "--configuration", "--package-path", "--enable-test-discovery", "--list-tests", "--show-codecov-path", "--sanitize", "--triple", "--sdk", "--toolchain", "--verbose", "--quiet"], skipShort: "c", stop: ["--list-tests"] },
  xcodebuild: { singleOut: ["resultBundlePath", "derivedDataPath", "archivePath", "exportPath"], skip: [], stop: ["-list", "-showsdks", "-showBuildSettings", "-version"] },
  flutter: { skip: ["--name", "--plain-name", "--tags", "--exclude-tags", "--timeout", "--concurrency", "--reporter", "--file-reporter", "--dart-define", "--device-id", "--flavor", "--target", "--track-widget-creation", "--branch-coverage", "--machine", "--start-paused", "--enable-vm-service", "--test-randomize-ordering-seed", "--total-shards", "--shard-index"], skipShort: "td" },
  dart: { out: ["--coverage"], capture: ["--file-reporter"], skip: ["--name", "--tags", "--exclude-tags", "--timeout", "--concurrency", "--platform", "--preset", "--reporter", "--chain-stack-traces", "--pause-after-load", "--debug", "--coverage-package", "--branch-coverage", "--test-randomize-ordering-seed", "--total-shards", "--shard-index", "--run-skipped"], skipShort: "ntxjpP" },
  ctest: { out: ["--output-junit", "--output-log"], shortOut: "O", skip: ["--test-dir", "--build-config", "--parallel", "--label-regex", "--tests-regex", "--exclude-regex", "--label-exclude", "--timeout", "--repeat", "--schedule-random", "--stop-on-failure", "--progress", "--verbose", "--extra-verbose", "--output-on-failure", "--rerun-failed", "--resource-spec-file", "--test-load", "--no-label-summary", "--print-labels", "--interactive-debug-mode", "--overwrite", "--build-and-test", "--build-generator", "--build-options", "--build-target", "--build-nocmake", "--build-two-config", "--build-run-dir", "--build-exe-dir", "--build-makeprogram"], skipShort: "CjLRE", stop: ["--show-only"] },
  tox: { out: ["--workdir", "--result-json"], skip: ["--env", "--config", "--parallel", "--parallel-live", "--override", "--installpkg", "--sdistonly", "--notest", "--skip-missing-interpreters", "--develop", "--no-recreate", "--recreate", "--force-dep", "--pre", "--quiet", "--verbose", "--showconfig", "--listenvs", "--listenvs-all", "--depends"], shortOut: "", skipShort: "ec", stop: ["--listenvs", "--listenvs-all", "--showconfig"] },
  nox: { out: ["--envdir", "--report"], skip: ["--session", "--keywords", "--python", "--reuse-existing-virtualenvs", "--reuse-venv", "--no-reuse-existing-virtualenvs", "--stop-on-first-error", "--error-on-missing-interpreters", "--error-on-external-run", "--install-only", "--no-install", "--force-reuse", "--list-sessions", "--verbose", "--add-timestamp", "--default-venv-backend", "--venv-backend", "--venv-params", "--extra-pythons"], shortOut: "", skipShort: "skp", stop: ["--list-sessions"] },
  bun: { out: ["--coverage-dir", "--reporter-outfile"], skip: ["--timeout", "--test-name-pattern", "--coverage-reporter", "--reporter", "--bail", "--todo", "--only", "--preload", "--smol", "--conditions", "--define", "--feature", "--external", "--public-path", "--root", "--env-file", "--tsconfig-override", "--install", "--cwd", "--config"], skipShort: "t" },
  node: { out: ["--test-reporter-destination"], skip: ["--test-reporter", "--test-name-pattern", "--test-skip-pattern", "--test-concurrency", "--test-timeout", "--test-shard", "--experimental-test-coverage", "--test-coverage-exclude", "--test-coverage-include", "--test-coverage-lines", "--test-coverage-functions", "--test-coverage-branches", "--test-only", "--test-force-exit", "--test-isolation", "--watch", "--watch-path"] },
  deno: { out: ["--coverage", "--junit-path", "--output"], skip: ["--filter", "--ignore", "--config", "--unstable", "--allow-all", "--allow-read", "--allow-write", "--allow-net", "--allow-env", "--allow-run", "--allow-ffi", "--allow-sys", "--no-check", "--check", "--doc", "--watch", "--parallel", "--shuffle", "--seed", "--fail-fast", "--trace-leaks", "--sanitize-ops", "--sanitize-resources", "--sanitize-exit", "--no-prompt", "--quiet", "--reload", "--lock", "--frozen", "--vendor", "--node-modules-dir", "--import-map", "--unstable-sloppy-imports", "--coverage-exclude"], shortOut: "", skipShort: "c" },
  mix: { out: ["--output-dir"], skip: ["--only", "--exclude", "--seed", "--max-failures", "--timeout", "--trace", "--stale", "--warnings-as-errors", "--export-coverage", "--slowest", "--slowest-modules", "--formatter", "--require", "--include", "--exclude", "--failed", "--listen-on-stdin", "--color", "--no-color", "--no-start", "--no-archives-check", "--no-deps-check", "--no-elixir-version-check", "--no-halt", "--profile-require", "--verbose", "--partitions", "--exclude-tags"], skipShort: "" },
  ct_run: { singleOut: ["logdir"], skip: [], stop: [] },
  gradle: { skip: ["--dry-run", "--offline", "--parallel", "--max-workers", "--project-dir", "--build-file", "--settings-file", "--init-script", "--exclude-task", "--continue", "--rerun-tasks", "--refresh-dependencies", "--info", "--debug", "--warn", "--quiet", "--stacktrace", "--full-stacktrace", "--scan", "--no-scan", "--profile", "--console", "--warning-mode", "--configuration-cache", "--build-cache", "--no-build-cache", "--daemon", "--no-daemon", "--tests"], shortOut: "", skipShort: "pbx", stop: ["--dry-run", "--tasks", "--help"] },
  mvn: { skip: [], stop: [] },
};
TEST_OUTPUTS["py.test"] = TEST_OUTPUTS.pytest!;
TEST_OUTPUTS.pest = TEST_OUTPUTS.phpunit!;
TEST_OUTPUTS.gradlew = TEST_OUTPUTS.gradle!;
TEST_OUTPUTS.mvnw = TEST_OUTPUTS.mvn!;
TEST_OUTPUTS["vstest.console"] = TEST_OUTPUTS.vstest!;

/** One test command read as its runner reads it: `--junitxml=x`, `--junitxml x`, `-o x`, `-ox`, `-coverprofile=x`, past the settings' values. */
function testScan(rest: string[], spec: TestSpec): { values: string[]; operands: string[]; flags: Set<string>; captured: Record<string, string[]> } {
  const { out = [], outPrefix = [], singleOut = [], shortOut = "", capture = [], captureShort = "", optionalOut = [], skip = [], skipShort = "" } = spec;
  const values: string[] = [], operands: string[] = [], flags = new Set<string>(), captured: Record<string, string[]> = {};
  const keep = (name: string, value: string | undefined) => { if (value) (captured[name] ??= []).push(value); };
  const take = (at: number, inline: string | undefined) => inline !== undefined ? { value: inline, next: at } : { value: rest[at + 1], next: at + 1 };
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { operands.push(...rest.slice(at + 1)); break; }
    if (word.startsWith("--") && word.length > 2) {
      const eq = word.indexOf("="), colon = word.indexOf(":");
      const cut = colon !== -1 && (out.includes(word.slice(0, colon)) || capture.includes(word.slice(0, colon)) || skip.includes(word.slice(0, colon))) ? colon : eq;
      const name = cut === -1 ? word : word.slice(0, cut);
      const inline = cut === -1 ? undefined : word.slice(cut + 1);
      flags.add(name);
      if (out.includes(name) || outPrefix.some((prefix) => name.startsWith(prefix)) || optionalOut.includes(name) && inline !== undefined) {
        const { value, next } = take(at, inline); if (value) values.push(value); at = next;
      } else if (capture.includes(name)) {
        const { value, next } = take(at, inline); keep(name, value); at = next;
      } else if (skip.includes(name) && inline === undefined) at++;
      continue;
    }
    if (word.startsWith("-") && word.length > 1 && word !== "-") {
      const eq = word.indexOf("="), colon = word.indexOf(":");
      const cut = eq !== -1 ? eq : colon !== -1 && singleOut.includes(word.slice(1, colon)) ? colon : -1;
      const name = cut === -1 ? word.slice(1) : word.slice(1, cut);
      if (singleOut.includes(name)) {
        flags.add(`-${name}`);
        const { value, next } = take(at, cut === -1 ? undefined : word.slice(cut + 1));
        if (value) values.push(value); at = next; continue;
      }
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        flags.add(`-${letter}`);
        if (shortOut.includes(letter) || captureShort.includes(letter) || skipShort.includes(letter)) {
          const restOf = word.slice(i + 1).replace(/^[=:]/, "");
          const { value, next } = take(at, restOf === "" ? undefined : restOf);
          if (shortOut.includes(letter) && value) values.push(value);
          if (captureShort.includes(letter)) keep(`-${letter}`, value);
          at = next; break;
        }
      }
      continue;
    }
    operands.push(word);
  }
  return { values, operands, flags, captured };
}

const testFirst = (captured: Record<string, string[]>, name: string) => captured[name]?.[0];
/** A named test output that is a file, not stdout, a null sink or a URL. */
const testFile = (value: string) => value !== "-" && value !== "/dev/null" && value !== "/dev/stdout" && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value);

/**
 * The report, coverage and snapshot files a test runner writes: the files its options name, the default report
 * directory or file a coverage, JUnit, snapshot-update or environment flag names by itself, and the snapshot a
 * named test file's update rewrites. A plain run, a list or collect run, and a reporter that only prints name none.
 */
function testWrites(words: string[]): string[] {
  let [verb, ...rest] = words[0] === "bun" && words[1] === "test" ? words : command(words);
  if (!verb) return [];
  if (/^python[0-9.]*$/.test(verb) && rest[0] === "-m" && rest[1]) { verb = rest[1]; rest = rest.slice(2); }
  else if ((verb === "uv" || verb === "poetry" || verb === "pipenv" || verb === "pdm" || verb === "hatch") && rest.includes("run")) {
    const at = rest.indexOf("run");
    if (rest[at + 1]) { verb = path.basename(rest[at + 1]!); rest = rest.slice(at + 2); }
  } else if (verb === "bundle" && rest[0] === "exec" && rest[1]) { verb = path.basename(rest[1]); rest = rest.slice(2); }
  // A GoogleTest binary names its report in the option itself, whatever the binary is called.
  const gtest = rest.flatMap((word) => {
    const match = /^--gtest_output=(?:xml|json):(.+)$/.exec(word);
    return match ? [match[1]!] : [];
  });
  if (gtest.length) return gtest.filter(testFile);
  const spec = TEST_OUTPUTS[verb];
  if (!spec) return [];
  if (rest.some((word) => word === "--help" || word === "-h" || word === "--version" || spec.stop?.includes(word.split("=")[0]!))) return [];
  const { values, operands, flags, captured } = testScan(rest, spec);
  const out = [...values];
  const has = (...names: string[]) => names.some((name) => flags.has(name));
  const snapshot = (suffix: string) => operands.filter((operand) => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(operand))
    .map((operand) => path.posix.join(path.posix.dirname(operand), suffix, `${path.posix.basename(operand)}.snap`));
  switch (verb) {
    case "jest": case "vitest": case "bun": {
      if (verb === "bun" && operands[0] !== "test") return [];
      if (has("--coverage") && !has("--coverageDirectory", "--coverage.reportsDirectory", "--coverage-dir")) out.push("coverage");
      if (has("-u", "--updateSnapshot", "--update")) out.push(...snapshot("__snapshots__"));
      break;
    }
    case "mocha": {
      for (const value of captured["--reporter-options"] ?? []) {
        const match = /(?:^|,)output=([^,]+)/.exec(value);
        if (match) out.push(match[1]!);
      }
      break;
    }
    case "ava":
      if (has("--update-snapshots", "-u")) out.push(...operands.filter((operand) => /\.[cm]?[jt]s$/.test(operand)).map((operand) => path.posix.join(path.posix.dirname(operand), "snapshots")));
      break;
    case "c8": if (!has("--reports-dir", "--report-dir")) out.push("coverage"); break;
    case "nyc": out.push(...(has("--temp-dir") ? [] : [".nyc_output"]), ...(has("--report-dir", "--reports-dir") ? [] : ["coverage"])); break;
    case "istanbul": if (operands[0] === "cover" || operands[0] === "report") out.push(...(has("--dir") ? [] : ["coverage"])); break;
    case "cypress": {
      if (operands[0] !== "run") return [];
      for (const value of captured["--config"] ?? []) for (const match of value.matchAll(/(?:screenshotsFolder|videosFolder|downloadsFolder)=([^,]+)/g)) out.push(match[1]!);
      for (const value of captured["--reporter-options"] ?? []) {
        const match = /mochaFile=([^,]+)/.exec(value);
        if (match) out.push(match[1]!);
      }
      break;
    }
    case "playwright": {
      if (operands[0] !== "test") return [];
      if (!has("--output")) out.push("test-results");
      if (has("-u", "--update-snapshots")) out.push(...operands.slice(1).filter((operand) => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(operand)).map((operand) => `${operand}-snapshots`));
      break;
    }
    case "pytest": case "py.test": {
      if (has("--cov") || rest.some((word) => word.startsWith("--cov="))) out.push(".coverage");
      for (const value of captured["--cov-report"] ?? []) {
        const [kind, file] = value.split(/:(.+)/).filter(Boolean);
        const named = file ?? { html: "htmlcov", xml: "coverage.xml", json: "coverage.json", lcov: "coverage.lcov", annotate: "covered" }[kind ?? ""];
        if (named) out.push(named);
      }
      if (has("--snapshot-update", "--force-regen")) out.push(...operands.filter((operand) => /\.py$/.test(operand)).map((operand) => path.posix.join(path.posix.dirname(operand), "__snapshots__")));
      break;
    }
    case "coverage": {
      const sub = operands[0];
      const dir = testFirst(captured, "--directory") ?? testFirst(captured, "-d");
      if (sub === "html") out.push(dir ?? "htmlcov");
      else if (sub === "xml" || sub === "json" || sub === "lcov") out.push(...(has("-o") ? [] : [{ xml: "coverage.xml", json: "coverage.json", lcov: "coverage.lcov" }[sub]]));
      else if (sub === "annotate") { if (dir) out.push(dir); }
      else if (sub === "run" || sub === "combine") out.push(...(has("--data-file") ? [] : [".coverage"]));
      else return [];
      break;
    }
    case "behave": if (has("--junit") && !has("--junit-directory")) out.push("reports"); break;
    case "robot": {
      const dir = testFirst(captured, "--outputdir") ?? testFirst(captured, "-d") ?? ".";
      const named = (option: string, letter: string, fallback: string) => {
        const value = testFirst(captured, option) ?? testFirst(captured, letter);
        return value === "NONE" ? [] : [value ?? path.posix.join(dir, fallback)];
      };
      out.length = 0;
      out.push(...named("--output", "-o", "output.xml"), ...named("--log", "-l", "log.html"), ...named("--report", "-r", "report.html"));
      const xunit = testFirst(captured, "--xunit") ?? testFirst(captured, "-x");
      if (xunit && xunit !== "NONE") out.push(xunit);
      const debug = testFirst(captured, "--debugfile") ?? testFirst(captured, "-b");
      if (debug) out.push(debug);
      break;
    }
    case "go": {
      if (operands[0] === "tool" && operands[1] === "cover") break;
      if (operands[0] !== "test") return [];
      break;
    }
    case "cargo": {
      const sub = operands[0];
      if (sub === "tarpaulin") {
        const kind = (testFirst(captured, "--out") ?? "").toLowerCase();
        const file = { xml: "cobertura.xml", html: "tarpaulin-report.html", json: "tarpaulin-report.json", lcov: "lcov.info" }[kind];
        const dir = values.find((value) => has("--output-dir") && value !== file);
        out.length = 0;
        if (file) out.push(dir ? path.posix.join(dir, file) : file);
      } else if (sub !== "llvm-cov" && sub !== "nextest") return [];
      break;
    }
    case "dotnet": case "vstest": case "vstest.console": {
      if (verb === "dotnet" && operands[0] !== "test") return [];
      let named = false;
      for (const value of [...(captured["--logger"] ?? []), ...(captured["--Logger"] ?? [])]) {
        const match = /LogFile(?:Name|Path)=([^;]+)/i.exec(value);
        if (match) { out.push(match[1]!); named = true; }
      }
      if ((has("--logger", "--Logger", "--collect", "--Collect")) && !named && !has("--results-directory", "--ResultsDirectory")) out.push("TestResults");
      break;
    }
    case "flutter": {
      if (operands[0] !== "test") return [];
      if (has("--coverage")) out.push("coverage/lcov.info");
      break;
    }
    case "dart": {
      if (operands[0] !== "test") return [];
      for (const value of captured["--file-reporter"] ?? []) {
        const file = value.split(/:(.+)/).filter(Boolean)[1];
        if (file) out.push(file);
      }
      break;
    }
    case "node": if (!has("--test")) return []; break;
    case "deno": if (operands[0] !== "test" && operands[0] !== "coverage") return []; break;
    case "mix": {
      if (operands[0] !== "test" && operands[0] !== "coveralls") return [];
      if (has("--cover")) out.push("cover");
      break;
    }
    case "tox": if (!has("--workdir")) out.push(".tox"); break;
    case "nox": if (!has("--envdir")) out.push(".nox"); break;
    case "gradle": case "gradlew": {
      if (!operands.some((operand) => /(?:^|:)(?:test|check|jacocoTestReport)$/.test(operand))) return [];
      out.push("build/test-results", "build/reports/tests");
      break;
    }
    case "mvn": case "mvnw": {
      if (!operands.some((operand) => /^(?:test|verify|surefire:test|failsafe:verify)$/.test(operand))) return [];
      if (rest.some((word) => /^-D(?:skipTests|maven\.test\.skip)(?:=true)?$/.test(word))) return [];
      out.push("target/surefire-reports");
      break;
    }
    case "swift": {
      if (operands[0] !== "test") return [];
      if (has("--enable-code-coverage") && !has("--xunit-output")) out.push(".build/debug/codecov");
      break;
    }
  }
  return [...new Set(out.filter(testFile))];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the report, coverage and snapshot files a test runner writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...testWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
