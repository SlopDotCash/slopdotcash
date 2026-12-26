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

interface ReportSub {
  files?: string[];
  namedDefaults?: Record<string, string>;
  outLong?: string[];
  outShort?: string;
  outSingle?: string[];
  flagFiles?: Record<string, string[]>;
  valueFiles?: Record<string, Record<string, string[]>>;
  valueContains?: Record<string, Record<string, string[]>>;
  colonLong?: string[];
  eqLong?: Record<string, string[]>;
  suffixLong?: Record<string, string[]>;
  optValueLong?: Record<string, string[]>;
  flagValueFiles?: Record<string, string[]>;
  reporterOptions?: boolean;
  configFolders?: boolean;
  loggerLong?: boolean;
  overrideWith?: string[];
  replaceDefaultLong?: string[];
  suppressLong?: string[];
  suppressSingle?: string[];
  singleValues?: string[];
  minOperands?: number;
  operandDir?: number;
}

interface ReportSpec {
  subs: Record<string, ReportSub>;
  prefixLong?: string[];
  prefixShort?: string;
  prefixFile?: boolean;
  valueShorts?: string;
}

const reportTable = (spec: ReportSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const REPORTS: Record<string, ReportSpec> = Object.assign(Object.create(null), {
  "jest": {"subs":{"":{"flagFiles":{"coverage":["coverage"]},"outLong":["coverageDirectory","outputFile"],"overrideWith":["coverageDirectory"]}},"prefixLong":["rootDir"],"valueShorts":"t"},
  "vitest": {"subs":{"":{"flagFiles":{"coverage":["coverage"]},"outLong":["coverage.reportsDirectory","outputFile","outputFile.json","outputFile.junit","outputFile.html"],"overrideWith":["coverage.reportsDirectory"]},"run":{"flagFiles":{"coverage":["coverage"]},"outLong":["coverage.reportsDirectory","outputFile","outputFile.json","outputFile.junit","outputFile.html"],"overrideWith":["coverage.reportsDirectory"]},"bench":{"outLong":["outputFile","outputFile.json"]}},"prefixLong":["root"]},
  "mocha": {"subs":{"":{"reporterOptions":true}},"valueShorts":"tgr"},
  "node": {"subs":{"":{"outLong":["test-reporter-destination","cpu-prof-dir","heap-prof-dir"]}}},
  "playwright": {"subs":{"test":{"files":["test-results"],"outLong":["output"],"valueContains":{"reporter":{"html":["playwright-report"]}},"replaceDefaultLong":["output"]}}},
  "cypress": {"subs":{"run":{"reporterOptions":true,"configFolders":true}},"valueShorts":"bse"},
  "nyc": {"subs":{"":{"valueContains":{"reporter":{"html":["coverage"]}},"outLong":["report-dir"],"overrideWith":["report-dir"]},"report":{"valueContains":{"reporter":{"html":["coverage"]}},"outLong":["report-dir"],"overrideWith":["report-dir"]}}},
  "c8": {"subs":{"":{"valueContains":{"reporter":{"html":["coverage"]}},"outLong":["reports-dir"],"overrideWith":["reports-dir"]},"report":{"valueContains":{"reporter":{"html":["coverage"]}},"outLong":["reports-dir"],"overrideWith":["reports-dir"]}}},
  "istanbul": {"subs":{"report":{"files":["coverage"],"outLong":["dir"],"overrideWith":["dir"]},"cover":{"outLong":["dir"]}}},
  "karma": {"subs":{"start":{"valueContains":{"reporters":{"coverage":["coverage"]}}}}},
  "testcafe": {"subs":{"":{"colonLong":["reporter"]}}},
  "detox": {"subs":{"test":{"outLong":["artifacts-location"]}},"valueShorts":"c"},
  "maestro": {"subs":{"test":{"outLong":["output","debug-output"]}}},
  "lighthouse": {"subs":{"":{"outLong":["output-path"]}}},
  "lhci": {"subs":{"collect":{"files":[".lighthouseci"]}}},
  "k6": {"subs":{"run":{"eqLong":{"out":["json","csv"]},"outLong":["summary-export"]},"archive":{"outLong":["archive-out"],"outShort":"O"}}},
  "artillery": {"subs":{"run":{"outLong":["output"],"outShort":"o"}},"valueShorts":"t"},
  "locust": {"subs":{"":{"outLong":["html","logfile"],"suffixLong":{"csv":["_stats.csv","_stats_history.csv","_failures.csv","_exceptions.csv"]}}}},
  "gatling": {"subs":{"":{"outSingle":["rf"],"singleValues":["rsf","ro","s","rd"]}}},
  "gatling.sh": {"subs":{"":{"outSingle":["rf"],"singleValues":["rsf","ro","s","rd"]}}},
  "jmeter": {"subs":{"":{"outShort":"loj"}},"valueShorts":"tHP"},
  "vegeta": {"subs":{"attack":{"outSingle":["output"],"singleValues":["rate","duration","targets","format"]}}},
  "ab": {"subs":{"":{"outShort":"eg"}},"valueShorts":"nc"},
  "hyperfine": {"subs":{"":{"outLong":["export-json","export-markdown","export-csv","export-asciidoc"]}}},
  "tsung": {"subs":{"":{"outShort":"l"}},"valueShorts":"f"},
  "pytest": {"subs":{"":{"outLong":["junitxml","junit-xml","html","benchmark-json","benchmark-histogram"],"colonLong":["cov-report"],"valueFiles":{"cov-report":{"html":["htmlcov"],"xml":["coverage.xml"],"json":["coverage.json"],"lcov":["coverage.lcov"],"annotate":["coverage_annotate"]}},"flagValueFiles":{"cov":[".coverage"]},"flagFiles":{"benchmark-save":[".benchmarks"]}}},"valueShorts":"km"},
  "coverage": {"subs":{"run":{"files":[".coverage"],"outLong":["data-file"],"overrideWith":["data-file"]},"html":{"files":["htmlcov"],"outLong":["directory"],"outShort":"d","overrideWith":["d","directory"]},"xml":{"files":["coverage.xml"],"outLong":["output"],"outShort":"o","overrideWith":["o","output"]},"json":{"files":["coverage.json"],"outLong":["output"],"outShort":"o","overrideWith":["o","output"]},"lcov":{"files":["coverage.lcov"],"outLong":["output"],"outShort":"o","overrideWith":["o","output"]},"annotate":{"files":["coverage_annotate"],"outLong":["directory"],"outShort":"d","overrideWith":["d","directory"]},"combine":{"files":[".coverage"],"outLong":["data-file"],"overrideWith":["data-file"]}}},
  "behave": {"subs":{"":{"flagFiles":{"junit":["reports"]},"outLong":["junit-directory","outfile"],"outShort":"o","overrideWith":["junit-directory"]}},"valueShorts":"ft"},
  "robot": {"subs":{"":{"namedDefaults":{"output":"output.xml","log":"log.html","report":"report.html"},"outLong":["output","log","report"]}},"prefixLong":["outputdir"],"prefixShort":"d","valueShorts":"v"},
  "py-spy": {"subs":{"record":{"outLong":["output"],"outShort":"o"}},"valueShorts":"p"},
  "pyinstrument": {"subs":{"":{"outLong":["outfile"],"outShort":"o"}}},
  "scalene": {"subs":{"":{"outLong":["outfile"]}}},
  "memray": {"subs":{"run":{"outLong":["output"],"outShort":"o"},"flamegraph":{"outLong":["output"],"outShort":"o"}}},
  "cProfile": {"subs":{"":{"outShort":"o"}},"valueShorts":"s"},
  "go": {"subs":{"test":{"outSingle":["coverprofile","cpuprofile","memprofile","blockprofile","mutexprofile","trace","o"],"singleValues":["run","count","timeout","tags","bench","benchtime","parallel","cpu","coverpkg","exec","list"],"suppressSingle":["list"]}},"prefixShort":"C"},
  "go tool cover": {"subs":{"":{"outSingle":["o"],"singleValues":["html","func","mode"]}}},
  "go tool pprof": {"subs":{"":{"outSingle":["output"],"singleValues":["top","list","peek","disasm","weblist"]}}},
  "gotestsum": {"subs":{"":{"outLong":["junitfile","jsonfile"]}}},
  "ginkgo": {"subs":{"":{"outLong":["junit-report","json-report","coverprofile","output-dir"]},"run":{"outLong":["junit-report","json-report","coverprofile","output-dir"]}}},
  "cargo tarpaulin": {"subs":{"":{"valueFiles":{"out":{"Html":["tarpaulin-report.html"],"Xml":["cobertura.xml"],"Json":["tarpaulin-report.json"],"Lcov":["lcov.info"]}},"outLong":["output-dir"],"overrideWith":["output-dir"]}}},
  "cargo llvm-cov": {"subs":{"":{"flagFiles":{"html":["target/llvm-cov/html"]},"outLong":["output-dir","output-path"],"overrideWith":["output-dir","output-path"]},"report":{"flagFiles":{"html":["target/llvm-cov/html"]},"outLong":["output-dir","output-path"],"overrideWith":["output-dir","output-path"]},"test":{"flagFiles":{"html":["target/llvm-cov/html"]},"outLong":["output-dir","output-path"],"overrideWith":["output-dir","output-path"]}}},
  "cargo nextest": {"subs":{"archive":{"outLong":["archive-file"]},"run":{}}},
  "cargo flamegraph": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "cargo criterion": {"subs":{"":{"files":["target/criterion"]}}},
  "cargo mutants": {"subs":{"":{"files":["mutants.out"],"outLong":["output"],"overrideWith":["output"]}}},
  "samply": {"subs":{"record":{"outLong":["output"],"outShort":"o"}}},
  "perf": {"subs":{"record":{"outLong":["output"],"outShort":"o"},"stat":{"outLong":["output"],"outShort":"o"}},"valueShorts":"F"},
  "valgrind": {"subs":{"":{"outLong":["log-file","xml-file","callgrind-out-file","cachegrind-out-file","massif-out-file","dhat-out-file"]}}},
  "heaptrack": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  ...reportTable({"subs":{"":{"outShort":"o"}},"valueShorts":"ep"}, ["strace", "ltrace"]),
  "dtrace": {"subs":{"":{"outShort":"o"}},"valueShorts":"sn"},
  "gprofng": {"subs":{"collect":{"outShort":"o"}}},
  "vtune": {"subs":{"":{"outSingle":["result-dir"],"singleValues":["collect"]}}},
  "nsys": {"subs":{"profile":{"outLong":["output"],"outShort":"o"}}},
  "ncu": {"subs":{"":{"outLong":["export"],"outShort":"o"}}},
  "clinic": {"subs":{"doctor":{"files":[".clinic"],"outLong":["dest"],"overrideWith":["dest"]},"flame":{"files":[".clinic"],"outLong":["dest"],"overrideWith":["dest"]},"bubbleprof":{"files":[".clinic"],"outLong":["dest"],"overrideWith":["dest"]},"heapprofiler":{"files":[".clinic"],"outLong":["dest"],"overrideWith":["dest"]}}},
  "0x": {"subs":{"":{"outLong":["output-dir"]}}},
  "stryker": {"subs":{"run":{"files":["reports"]},"init":{"files":["stryker.conf.json"]}}},
  "infection": {"subs":{"":{"outLong":["log-html","log-text"]},"run":{"outLong":["log-html","log-text"]}}},
  "dotnet": {"subs":{"test":{"outLong":["results-directory"],"loggerLong":true},"vstest":{"outLong":["results-directory"],"loggerLong":true}}},
  "coverlet": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "reportgenerator": {"subs":{"":{"outSingle":["targetdir"],"singleValues":["reports","reporttypes","sourcedirs"]}}},
  "dotnet-coverage": {"subs":{"collect":{"outLong":["output"],"outShort":"o"},"merge":{"outLong":["output"],"outShort":"o"}}},
  ...reportTable({"subs":{"test":{"files":["target/surefire-reports"]},"verify":{"files":["target/surefire-reports","target/failsafe-reports"]},"jacoco:report":{"files":["target/site/jacoco"]}},"prefixLong":["file"],"prefixShort":"f","prefixFile":true,"valueShorts":"P"}, ["mvn", "mvnw"]),
  ...reportTable({"subs":{"test":{"files":["build/reports/tests/test","build/test-results/test"]},"jacocoTestReport":{"files":["build/reports/jacoco/test"]}},"prefixLong":["project-dir"],"prefixShort":"p","valueShorts":"xb"}, ["gradle", "gradlew"]),
  "sbt": {"subs":{"test":{"files":["target/test-reports"]},"testOnly":{"files":["target/test-reports"]}}},
  "ant": {"subs":{"":{"outSingle":["logfile"]}},"valueShorts":"f"},
  "allure": {"subs":{"generate":{"files":["allure-report"],"outLong":["output"],"outShort":"o","overrideWith":["o","output"],"minOperands":1}}},
  ...reportTable({"subs":{"":{"outLong":["coverage-html","coverage-clover","coverage-cobertura","coverage-php","coverage-xml","log-junit","testdox-html","testdox-text","testdox-xml"]}},"valueShorts":"c"}, ["phpunit", "pest", "paratest"]),
  "codecept": {"subs":{"run":{"optValueLong":{"html":["result.html"],"xml":["result.xml"],"json":["result.json"],"tap":["result.tap"],"coverage-html":["coverage"],"coverage-xml":["coverage.xml"]}}}},
  "behat": {"subs":{"":{"outLong":["out"]}},"valueShorts":"f"},
  "rspec": {"subs":{"":{"outLong":["out"],"outShort":"o"}},"valueShorts":"ft"},
  "cucumber": {"subs":{"":{"outLong":["out"],"outShort":"o"}},"valueShorts":"ft"},
  "cucumber-js": {"subs":{"":{"colonLong":["format"]}}},
  "swift": {"subs":{"test":{"flagFiles":{"enable-code-coverage":[".build/debug/codecov"]},"outLong":["xunit-output"]}}},
  "xcodebuild": {"subs":{"test":{"outSingle":["resultBundlePath","derivedDataPath"],"singleValues":["scheme","project","workspace","destination","configuration","sdk"]}}},
  "flutter": {"subs":{"test":{"flagFiles":{"coverage":["coverage/lcov.info"]},"outLong":["coverage-path"],"colonLong":["file-reporter"],"overrideWith":["coverage-path"]}}},
  "dart": {"subs":{"test":{"optValueLong":{"coverage":["coverage"]}}},"valueShorts":"N"},
  "deno": {"subs":{"test":{"optValueLong":{"coverage":["coverage"]}},"coverage":{"outLong":["output"]},"bench":{}}},
  "bun": {"subs":{"test":{"flagFiles":{"coverage":["coverage"]},"outLong":["coverage-dir","reporter-outfile"],"overrideWith":["coverage-dir"]}}},
  "mix": {"subs":{"test":{"flagFiles":{"cover":["cover"]}},"coveralls.html":{"files":["cover"]}}},
  "rebar3": {"subs":{"eunit":{"flagFiles":{"cover":["_build/test/cover"]}},"ct":{"flagFiles":{"cover":["_build/test/cover"]},"outLong":["logdir"]}}},
  "hpc": {"subs":{"markup":{"outLong":["destdir"]},"report":{"outLong":["destdir"]}}},
  "lein": {"subs":{"cloverage":{"outLong":["output"],"outShort":"o"}}},
  "prove": {"subs":{"":{"outLong":["archive"]}},"valueShorts":"j"},
  "cover": {"subs":{"":{"files":["cover_db"],"outSingle":["outputdir"],"overrideWith":["outputdir"],"singleValues":["report","select","ignore"]}}},
  "luacov": {"subs":{"":{"files":["luacov.report.out","luacov.stats.out"]}},"valueShorts":"c"},
  "crystal": {"subs":{"spec":{"outLong":["junit_output"]}}},
  "kcov": {"subs":{"":{"operandDir":0,"minOperands":2}}},
  "bisect-ppx-report": {"subs":{"html":{"files":["_coverage"],"outLong":["output"],"outShort":"o","overrideWith":["o","output"]}}},
  "bats": {"subs":{"":{"outLong":["output"],"suppressLong":["count"]}}},
  "newman": {"subs":{"run":{"outLong":["reporter-json-export","reporter-junit-export","reporter-html-export","reporter-htmlextra-export"]}},"valueShorts":"e"},
  "bru": {"subs":{"run":{"outLong":["reporter-json","reporter-junit","reporter-html"]}}},
  "hurl": {"subs":{"":{"outLong":["report-html","report-junit"]}}},
  "axe": {"subs":{"":{"outLong":["save"]}},"prefixLong":["dir"]},
  "lychee": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "backstop": {"subs":{"test":{"files":["backstop_data"]},"reference":{"files":["backstop_data"]},"approve":{"files":["backstop_data"]}}},
  "selenium-side-runner": {"subs":{"":{"outLong":["output-directory"]}}},
  "nightwatch": {"subs":{"":{"files":["tests_output"],"outLong":["output"],"overrideWith":["output"]}},"valueShorts":"e"},
  "appium": {"subs":{"":{"outLong":["log"],"outShort":"g"}},"valueShorts":"p"},
});

const REPORT_VALUE_LONGS = new Set(["address", "all", "allow-insecure", "arch", "archive", "archive-file", "archive-out", "artifacts-location", "assertion-timeout", "auto-watch", "bail", "base-path", "base-url", "benchmark-calibration", "benchmark-columns", "benchmark-group-by", "benchmark-histogram", "benchmark-json", "benchmark-max-time", "benchmark-min-rounds", "benchmark-save", "benchmark-sort", "benchmark-warmup", "bin", "blame-hang-timeout", "body", "branch", "branch-coverage", "browser", "browsers", "build-file", "buildfile", "cache-result-file", "cachegrind-out-file", "callgrind-out-file", "capture", "case", "channel", "chrome-flags", "chromedriver-executable", "clean", "cobertura", "collect", "collect-url-pattern", "color", "concurrency", "config", "config-file", "configuration", "context", "count", "cov", "cov-append", "cov-branch", "cov-config", "cov-context", "cov-fail-under", "cov-report", "cov-reset", "cover", "coverage-clover", "coverage-cobertura", "coverage-dir", "coverage-html", "coverage-path", "coverage-php", "coverage-xml", "coverage.reportsDirectory", "coverageDirectory", "coverageProvider", "coverageReporters", "coverageThreshold", "coverprofile", "cpu-prof-dir", "csv", "d", "data-file", "debug-output", "dest", "destdir", "device", "dhat-out-file", "dir", "directory", "duration", "durations", "enable-code-coverage", "engine", "env", "env-file", "exclude", "exclude-group", "exclude-path", "exclude-tags", "exclude-task", "export", "export-asciidoc", "export-csv", "export-json", "export-markdown", "extension", "fail-fast", "file", "file-reporter", "files", "filter", "focus", "folder", "form-factor", "format", "formatter", "framework", "freq", "globalSetup", "grep", "group", "headless", "heap-prof-dir", "height", "hookTimeout", "host", "hostname", "html", "html-self-contained", "ignore-msi-with-no-mutations", "include", "include-tags", "input", "jobs", "json", "json-report", "jsonfile", "junit", "junit-directory", "junit-prefix", "junit-report", "junit-xml", "junit_output", "junitfile", "junitxml", "label-filter", "language", "launch-count", "lcov", "level", "load", "log", "log-cli-level", "log-file", "log-html", "log-junit", "log-level", "log-text", "logdir", "logfile", "logger", "massif-out-file", "max-body", "max-failures", "max-filesize", "max-old-space-size", "max-runs", "maxWorkers", "maxfail", "min-msi", "min-runs", "mode", "name", "nodes", "num", "number-of-runs", "o", "omit", "only", "only-audits", "only-categories", "only-covered", "only-summary", "only-tags", "open", "order", "order-by", "os", "out", "outfile", "output", "output-dir", "output-directory", "output-format", "output-path", "outputFile", "outputFile.html", "outputFile.json", "outputFile.junit", "outputdir", "package", "parallel", "path", "pattern", "payload", "phases", "platform", "pool", "port", "prepare", "preset", "print-output-on-failure", "processor", "procs", "profile", "project", "project-dir", "property", "quarantine-mode", "random-order-seed", "randomize", "rate", "raw-command", "record", "record-logs", "record-videos", "report", "report-dir", "report-formatter", "report-html", "report-junit", "report-name", "reporter", "reporter-html", "reporter-html-export", "reporter-htmlextra-export", "reporter-json", "reporter-json-export", "reporter-junit", "reporter-junit-export", "reporter-options", "reporter-outfile", "reporterOptions", "reporters", "reports-dir", "result-dir", "results-directory", "retries", "retry", "root", "rootDir", "run", "run-time", "runInBand", "runs", "runtime", "sample-period", "save", "screenshots", "sdk", "section", "seed", "selector-timeout", "sequence", "session-override", "set", "settings-file", "setupFiles", "shard", "shell", "show-output", "shuffle", "single-run", "skip", "skip-audits", "skip-js-errors", "skip-tags", "slow-spec-threshold", "source", "spawn-rate", "spec", "speed", "src", "src-dir", "static-dist-dir", "stop-timeout", "style", "suite", "summary-export", "summary-only", "tag", "tags", "take-screenshots", "target", "target-dir", "target-process", "target-processes", "targetargs", "targets", "tb", "temp-dir", "template", "test-reporter", "test-reporter-destination", "testNamePattern", "testPathPattern", "testResultsProcessor", "testTimeout", "testdox-html", "testdox-text", "testdox-xml", "testsuite", "text", "theme", "threads", "threshold", "throttling", "time-unit", "timeout", "timing", "title", "tool", "tsconfig", "typecheck", "updateSnapshot", "url", "users", "variable", "variables-file", "verbosity", "version", "video", "warmup", "warnings", "watchAll", "width", "workers", "xml-file", "xunit-output"]);
const REPORT_SINGLE_VALUES = ["bench", "benchtime", "blockprofile", "collect", "configuration", "count", "coverpkg", "coverprofile", "cpu", "cpuprofile", "derivedDataPath", "destination", "disasm", "duration", "exec", "format", "func", "html", "ignore", "list", "logfile", "memprofile", "mode", "mutexprofile", "o", "output", "outputdir", "parallel", "peek", "project", "rate", "rd", "report", "reports", "reporttypes", "result-dir", "resultBundlePath", "rf", "ro", "rsf", "run", "s", "scheme", "sdk", "select", "sourcedirs", "tags", "targetdir", "targets", "timeout", "top", "trace", "weblist", "workspace"];
const REPORT_SUPPRESS = new Set(["help", "version", "dry-run", "dryrun", "list", "listTests", "list-tests", "list-suites", "showConfig", "collect-only", "setup-plan", "fixtures", "markers", "list-tests-only"]);

interface ReportScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function reportScan(args: string[], valueShorts: string, optNames: Set<string> = new Set()): ReportScan {
  const scan: ReportScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
  const put = (name: string, value: string) => {
    const list = scan.opts.get(name) ?? [];
    list.push(value);
    scan.opts.set(name, list);
  };
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (!optNames.has(name) && REPORT_VALUE_LONGS.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    const splitAt = body.search(/[=:]/);
    if (splitAt !== -1 && REPORT_SINGLE_VALUES.includes(body.slice(0, splitAt))) {
      put(body.slice(0, splitAt), body.slice(splitAt + 1));
      continue;
    }
    if (/^[DP].+/.test(body)) { put(body[0]!, body.slice(1).replace(/^=/, "")); continue; }
    if (REPORT_SINGLE_VALUES.includes(body)) {
      if (args[i + 1] !== undefined) put(body, args[++i]!);
      continue;
    }
    const single = REPORT_SINGLE_VALUES.filter((name) => name.length > 1 && body.startsWith(name)).sort((a, b) => b.length - a.length)[0];
    if (single && (single === "rf" || single === "rff")) { put(single, body.slice(single.length).replace(/^[:=]/, "")); continue; }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (valueShorts.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^[:=]/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        else scan.flags.add(letter);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const reportLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/^(?:NONE|none|null)$/.test(target) && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function reportFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(reportLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}

const reportJoin = (prefix: string | undefined, file: string) =>
  file.startsWith("/") ? file : !prefix || prefix === "." ? file : file === "." ? prefix : prefix.replace(/\/+$/, "") + "/" + file;

function reportWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? reportWrites(args.slice(at + 1)) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(REPORTS, args[at]!) ? reportWrites(args.slice(at)) : [];
  }
  if (/^(?:uv|poetry|pipenv|hatch)$/.test(verb) && args[0] === "run") {
    const at = args.findIndex((word, i) => i > 0 && Object.hasOwn(REPORTS, word));
    return at === -1 ? [] : reportWrites(args.slice(at));
  }
  if (verb === "bundle" && args[0] === "exec") {
    return args[1] && Object.hasOwn(REPORTS, args[1]) ? reportWrites(args.slice(1)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { pytest: "pytest", coverage: "coverage", locust: "locust", behave: "behave", robot: "robot", cProfile: "cProfile" };
    const module = modules[args[1]!];
    return module ? reportWrites([module, ...args.slice(2)]) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && Object.hasOwn(REPORTS, word));
    return at === -1 ? [] : reportWrites(args.slice(at));
  }
  const verbSpec = Object.hasOwn(REPORTS, verb) ? REPORTS[verb]! : undefined;
  const shortsOf = (spec: ReportSpec | undefined) => (spec?.valueShorts ?? "") + (spec?.prefixShort ?? "") +
    Object.values(spec?.subs ?? {}).map((sub) => sub.outShort ?? "").join("");
  const optNamesOf = (spec: ReportSpec | undefined) => new Set(Object.values(spec?.subs ?? {}).flatMap((sub) => Object.keys(sub.optValueLong ?? {})));
  const first = reportScan(args, shortsOf(verbSpec), optNamesOf(verbSpec));
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  const threeWord = first.operands[1] ? verb + " " + first.operands[0] + " " + first.operands[1] : "";
  if (threeWord && Object.hasOwn(REPORTS, threeWord)) { key = threeWord; subAt = 2; }
  else if (twoWord && Object.hasOwn(REPORTS, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(REPORTS, key) ? REPORTS[key]! : undefined;
  if (!spec) return [];
  const named = first.operands[subAt];
  const subName = named !== undefined && Object.hasOwn(spec.subs, named) ? named : Object.hasOwn(spec.subs, "") ? "" : undefined;
  if (subName === undefined) return [];
  const sub = spec.subs[subName]!;
  const scan = reportScan(args, shortsOf(spec), optNamesOf(spec));
  const operands = scan.operands.slice(subAt + (subName === "" ? 0 : 1));
  if ([...scan.long].some((name) => REPORT_SUPPRESS.has(name))) return [];
  if ((sub.suppressLong ?? []).some((name) => scan.long.has(name) || scan.opts.has(name))) return [];
  if ((sub.suppressSingle ?? []).some((name) => scan.opts.has(name))) return [];
  if ((scan.opts.get("D") ?? []).some((value) => /^(?:skipTests|maven\.test\.skip)(?:=true)?$/.test(value))) return [];
  if (sub.minOperands !== undefined && operands.length < sub.minOperands) return [];
  const values = (name: string) => scan.opts.get(name) ?? [];
  const explicit: string[] = [];
  const explicitNames = new Set<string>();
  const addExplicit = (name: string, targets: (string | undefined)[]) => {
    explicitNames.add(name);
    explicit.push(...targets.filter((target): target is string => target !== undefined));
  };
  for (const name of sub.outLong ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.outShort ?? "") if (values(letter).length) addExplicit(letter, values(letter));
  for (const name of sub.outSingle ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const name of sub.colonLong ?? []) {
    for (const value of values(name)) {
      const colon = value.indexOf(":");
      if (colon !== -1) addExplicit(name, [value.slice(colon + 1)]);
    }
  }
  for (const [name, prefixes] of Object.entries(sub.eqLong ?? {})) {
    for (const value of values(name)) {
      const eq = value.indexOf("=");
      if (eq !== -1 && prefixes.includes(value.slice(0, eq))) addExplicit(name, [value.slice(eq + 1)]);
    }
  }
  for (const [name, suffixes] of Object.entries(sub.suffixLong ?? {})) {
    for (const value of values(name)) addExplicit(name, suffixes.map((suffix) => value + suffix));
  }
  if (sub.reporterOptions) {
    for (const value of values("reporter-options")) {
      for (const pair of value.split(",")) {
        const eq = pair.indexOf("=");
        if (eq !== -1 && /^(?:output|mochaFile|reportDir)$/.test(pair.slice(0, eq))) addExplicit("reporter-options", [pair.slice(eq + 1)]);
      }
    }
  }
  if (sub.configFolders) {
    for (const value of values("config")) {
      for (const pair of value.split(",")) {
        const eq = pair.indexOf("=");
        if (eq !== -1 && /^(?:screenshotsFolder|videosFolder|downloadsFolder)$/.test(pair.slice(0, eq))) addExplicit("config", [pair.slice(eq + 1)]);
      }
    }
  }
  if (sub.loggerLong) {
    for (const value of values("logger")) {
      const match = /(?:LogFileName|LogFilePath)=([^;]+)/.exec(value);
      if (match) addExplicit("logger", [match[1]]);
    }
  }
  const defaults: string[] = [];
  for (const [name, files] of Object.entries(sub.flagFiles ?? {})) {
    if (scan.long.has(name) || scan.opts.has(name)) defaults.push(...files);
  }
  for (const [name, files] of Object.entries(sub.flagValueFiles ?? {})) {
    if (scan.long.has(name) || scan.opts.has(name)) defaults.push(...files);
  }
  for (const [name, byValue] of Object.entries(sub.valueFiles ?? {})) {
    for (const value of values(name)) if (Object.hasOwn(byValue, value)) defaults.push(...byValue[value]!);
  }
  for (const [name, byValue] of Object.entries(sub.valueContains ?? {})) {
    for (const value of values(name)) {
      for (const [needle, files] of Object.entries(byValue)) if (value.split(",").includes(needle)) defaults.push(...files);
    }
  }
  for (const [name, files] of Object.entries(sub.optValueLong ?? {})) {
    if (values(name).length) addExplicit(name, values(name));
    else if (scan.long.has(name)) defaults.push(...files);
  }
  const overridden = (sub.overrideWith ?? []).some((name) => explicitNames.has(name));
  const replaced = (sub.replaceDefaultLong ?? []).some((name) => explicitNames.has(name));
  const joined = words.join(" ");
  explicit.sort((a, b) => (joined.indexOf(a) === -1 ? joined.length : joined.indexOf(a)) - (joined.indexOf(b) === -1 ? joined.length : joined.indexOf(b)));
  let targets: string[] = overridden ? [...explicit] : [...defaults, ...explicit];
  if (sub.files && !overridden && !replaced) targets.push(...sub.files);
  if (sub.namedDefaults) {
    for (const [name, file] of Object.entries(sub.namedDefaults)) {
      const value = values(name).at(-1);
      if (value === undefined) targets.push(file);
      else if (reportLiteral(value)) targets.push(value);
    }
    targets = targets.filter((target, i) => !(sub.outLong ?? []).some((name) => values(name).includes(target) && !Object.hasOwn(sub.namedDefaults!, name)) || i >= explicit.length);
  }
  if (sub.operandDir !== undefined) {
    const operand = operands[sub.operandDir];
    if (!reportLiteral(operand)) return [];
    targets.push(operand);
  }
  if (!targets.length) return [];
  const prefixValue = (spec.prefixLong ?? []).flatMap((name) => values(name)).at(-1) ??
    (spec.prefixShort ? values(spec.prefixShort).at(-1) : undefined);
  if (prefixValue !== undefined && !reportLiteral(prefixValue)) return [];
  const prefix = prefixValue === undefined ? undefined
    : spec.prefixFile && prefixValue.includes("/") ? prefixValue.slice(0, prefixValue.lastIndexOf("/"))
    : spec.prefixFile ? "." : prefixValue;
  return reportFinish(targets.map((target) => reportJoin(prefix, target)));
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...reportWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
