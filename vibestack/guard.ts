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

interface ReleaseSub {
  files?: string[];
  outLong?: string[];
  outShort?: string;
  multiOut?: string[];
  overrideWith?: string[];
  operandDir?: number;
  colonShort?: string;
  unlessLong?: string[];
  operandParent?: number;
  operandFallback?: number[];
  stripFileUrl?: boolean;
  minOperands?: number;
  suppressShorts?: string;
  suppressWords?: string[];
  suppressSubs?: string[];
  unlessShorts?: string;
  filesUnlessLong?: string[];
  filesUnlessShorts?: string;
  filesUnlessOperands?: boolean;
  operandFile?: number;
  operandLast?: boolean;
  operandFileSkipOps?: boolean;
  extractOps?: boolean;
  suppressFirstOperandOps?: string;
  operandUnlessExplicit?: boolean;
  slashOut?: string[];
  requireLong?: string[];
  derived?: { flag?: string; words?: string[]; ext?: string; strip?: boolean; sourceDir?: boolean; lastSegment?: boolean; only?: string[]; single?: boolean };
  derivedUnlessExplicit?: boolean;
  derivedUnlessNames?: string[];
  derivedUnlessLong?: string[];
  derivedFallback?: string[];
  operandDirUnlessLong?: string[];
  alsoFiles?: string[];
  operandOrLong?: string[];
  requireWords?: string[];
  suppressOperands?: string[];
  conditionalOut?: { name: string; whenLong?: string; whenShort?: string }[];
  flagFiles?: Record<string, string[]>;
}

interface ReleaseSpec {
  subs: Record<string, ReleaseSub>;
  multiOut?: string[];
  valueShorts?: string;
  multiValues?: string[];
  knownFlags?: string[];
}

const releaseTable = (spec: ReleaseSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const RELEASE: Record<string, ReleaseSpec> = Object.assign(Object.create(null), {
  "git-cliff": {"subs":{"":{"outLong":["output","prepend"],"outShort":"o"}},"valueShorts":"ctri"},
  "conventional-changelog": {"subs":{"":{"outLong":["outfile"],"outShort":"o","conditionalOut":[{"name":"infile","whenLong":"same-file","whenShort":"s"},{"name":"i","whenLong":"same-file","whenShort":"s"}]}},"valueShorts":"pri"},
  "standard-changelog": {"subs":{"":{"files":["CHANGELOG.md"],"outLong":["outfile"],"outShort":"o","overrideWith":["outfile","o","infile","i"],"conditionalOut":[{"name":"infile","whenLong":"same-file","whenShort":"s"},{"name":"i","whenLong":"same-file","whenShort":"s"}]}},"valueShorts":"pri"},
  "github-changelog-generator": {"subs":{"":{"files":["CHANGELOG.md"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"]}},"valueShorts":"tup"},
  "git-chglog": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"c"},
  "auto-changelog": {"subs":{"":{"files":["CHANGELOG.md"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"],"suppressWords":["--stdout"]}},"valueShorts":"tlcp"},
  "git-changelog": {"subs":{"":{"outLong":["output"],"outShort":"o","flagFiles":{"a":["History.md"]}}},"valueShorts":"t"},
  "gren": {"subs":{"changelog":{"files":["CHANGELOG.md"]}}},
  "kacl": {"subs":{"init":{"files":["CHANGELOG.md"]},"release":{"files":["CHANGELOG.md"]},"add":{"files":["CHANGELOG.md"],"minOperands":1}}},
  "changie": {"subs":{"new":{"files":[".changes/unreleased"]},"batch":{"files":[".changes"]},"merge":{"files":["CHANGELOG.md"]},"init":{"files":[".changie.yaml",".changes"]}}},
  "towncrier": {"subs":{"build":{"files":["."],"suppressWords":["--draft"]},"create":{"files":["newsfragments"],"minOperands":1}}},
  "scriv": {"subs":{"collect":{"files":["CHANGELOG.md"]},"create":{"files":["changelog.d"]}}},
  "reno": {"subs":{"new":{"files":["releasenotes/notes"],"minOperands":1},"report":{"outLong":["output-dir"]}}},
  "knope": {"subs":{"release":{"files":["."]},"prepare-release":{"files":["."]},"document-change":{"files":[".changeset"]},"generate-changelog":{"files":["CHANGELOG.md"]}}},
  "standard-version": {"subs":{"":{"files":["CHANGELOG.md"],"outLong":["infile"],"outShort":"i","overrideWith":["infile","i"],"alsoFiles":["package.json"]}},"valueShorts":"rptm"},
  "release-it": {"subs":{"":{"files":["package.json"]}},"valueShorts":"ic"},
  "np": {"subs":{"":{"files":["package.json"]}}},
  "bumpp": {"subs":{"":{"files":["package.json"]}},"valueShorts":"x"},
  "shipjs": {"subs":{"prepare":{"files":["package.json","CHANGELOG.md"]}}},
  "beachball": {"subs":{"change":{"files":["change"]},"bump":{"files":["package.json","CHANGELOG.md"]},"publish":{"files":["package.json","CHANGELOG.md"]}}},
  "rush": {"subs":{"change":{"files":["common/changes"]},"version":{"files":["."]},"publish":{"files":["."]}}},
  "nx release": {"subs":{"version":{"files":["."]},"changelog":{"files":["CHANGELOG.md"],"outLong":["file","output"],"overrideWith":["file","output"]}}},
  "nx": {"subs":{"migrate":{"files":["package.json","migrations.json"]}}},
  "auto": {"subs":{"changelog":{"outLong":["output"]},"shipit":{"files":["package.json","CHANGELOG.md"]},"canary":{"files":["package.json"]},"next":{"files":["package.json"]}}},
  "semantic-release": {"subs":{"":{"files":["."]},"version":{"files":["pyproject.toml","CHANGELOG.md"]},"changelog":{"files":["CHANGELOG.md"]},"publish":{"files":["."]}}},
  "npm": {"subs":{"version":{"files":["package.json","package-lock.json"],"minOperands":1},"pkg":{"files":["package.json"],"suppressOperands":["get"]}}},
  "yarn": {"subs":{"version":{"files":["package.json"],"minOperands":1}}},
  "pnpm": {"subs":{"version":{"files":["package.json"],"minOperands":1}}},
  "gh-pages": {"subs":{"":{"files":[".cache/gh-pages"]}}},
  ...releaseTable({"subs":{"bump":{"files":["."]},"changelog":{"files":["CHANGELOG.md"],"outLong":["file-name"],"overrideWith":["file-name"]},"init":{"files":["."]}}}, ["commitizen", "cz"]),
  ...releaseTable({"subs":{"bump":{"files":["."]},"changelog":{"outShort":"o"},"init":{"files":["cog.toml"]},"install-hook":{"files":[".git/hooks"]}}}, ["cog", "cocogitto"]),
  ...releaseTable({"subs":{"":{"files":["."],"suppressWords":["--list"]}}}, ["bump2version", "bumpversion"]),
  "tbump": {"subs":{"":{"files":["."],"operandOrLong":["only-patch"]}}},
  "hatch": {"subs":{"version":{"files":["."],"minOperands":1}}},
  "poetry": {"subs":{"version":{"files":["pyproject.toml"],"minOperands":1}}},
  "uv": {"subs":{"version":{"files":["pyproject.toml","uv.lock"],"operandOrLong":["bump"]}}},
  "versioneer": {"subs":{"install":{"files":["versioneer.py","setup.cfg"]}}},
  "cargo release": {"subs":{"":{"files":["Cargo.toml","Cargo.lock"],"requireWords":["--execute","-x"]}}},
  "cargo set-version": {"subs":{"":{"files":["Cargo.toml","Cargo.lock"],"operandOrLong":["bump"]}}},
  "cargo bump": {"subs":{"":{"files":["Cargo.toml"],"operandOrLong":["major","minor","patch","beta","alpha","rc"]}}},
  "cargo smart-release": {"subs":{"":{"files":["Cargo.toml","CHANGELOG.md"],"requireWords":["--execute","-x"]}}},
  "cargo dist": {"subs":{"init":{"files":["dist-workspace.toml",".github/workflows/release.yml"]},"generate":{"files":[".github/workflows/release.yml"]},"build":{"files":["target/distrib"],"outLong":["output-dir"],"overrideWith":["output-dir"]}}},
  "cargo ws": {"subs":{"version":{"files":["."]},"publish":{"files":["."]}}},
  "cargo-workspaces": {"subs":{"version":{"files":["."]},"publish":{"files":["."]}}},
  "release-plz": {"subs":{"update":{"files":["Cargo.toml","CHANGELOG.md"]},"set-version":{"files":["Cargo.toml"],"operandOrLong":["release-version"]}}},
  "gobump": {"subs":{"":{"files":["."],"requireWords":["-w","--write"]}}},
  "jreleaser": {"subs":{"full-release":{"files":["out/jreleaser"],"outLong":["output-directory"],"multiOut":["od"],"overrideWith":["output-directory","od"]},"release":{"files":["out/jreleaser"],"outLong":["output-directory"],"multiOut":["od"],"overrideWith":["output-directory","od"]},"changelog":{"files":["out/jreleaser"],"outLong":["output-directory"],"multiOut":["od"],"overrideWith":["output-directory","od"]},"assemble":{"files":["out/jreleaser"],"outLong":["output-directory"],"multiOut":["od"],"overrideWith":["output-directory","od"]},"package":{"files":["out/jreleaser"],"outLong":["output-directory"],"multiOut":["od"],"overrideWith":["output-directory","od"]},"init":{"files":["jreleaser.yml"]}},"valueShorts":"bc"},
  ...releaseTable({"subs":{"release:prepare":{"files":["pom.xml","release.properties"],"suppressWords":["-DdryRun=true"]},"release:rollback":{"files":["pom.xml"]},"versions:set":{"files":["pom.xml"]},"versions:set-property":{"files":["pom.xml"]},"versions:use-next-releases":{"files":["pom.xml"]},"versions:use-latest-releases":{"files":["pom.xml"]},"versions:update-properties":{"files":["pom.xml"]},"versions:update-parent":{"files":["pom.xml"]},"versions:update-child-modules":{"files":["pom.xml"]},"versions:commit":{"files":["pom.xml"]},"versions:revert":{"files":["pom.xml"]}},"valueShorts":"fD"}, ["mvn", "mvnw"]),
  ...releaseTable({"subs":{"release":{"files":["."]},"generateChangelog":{"files":["CHANGELOG.md"]},"changelog":{"files":["CHANGELOG.md"]}},"valueShorts":"pbcDgI"}, ["gradle", "gradlew"]),
  "sbt": {"subs":{"release":{"files":["version.sbt"]}}},
  "gem": {"subs":{"bump":{"files":["."]},"release":{"files":["pkg"]}}},
  "rake": {"subs":{"release":{"files":["pkg"]},"build":{"files":["pkg"]}}},
  "bundle": {"subs":{"viz":{"files":["gem_graph.png"],"outLong":["file"],"overrideWith":["file"]},"cache":{"files":["vendor/cache"]},"package":{"files":["vendor/cache"]}}},
  "composer": {"subs":{"bump":{"files":["composer.json"]}}},
  "nbgv": {"subs":{"set-version":{"files":["version.json"],"minOperands":1},"prepare-release":{"files":["version.json"]},"install":{"files":["version.json","Directory.Build.props"]}}},
  "versionize": {"subs":{"":{"files":["."]}}},
  "setversion": {"subs":{"":{"files":["."],"minOperands":1}}},
  "gitversion": {"subs":{"":{"slashOut":["/outputfile","-outputfile"],"suppressWords":["/showvariable","/showconfig","/help","/version"]}}},
  "dune-release": {"subs":{"distrib":{"files":["_build"]},"opam":{"files":["."]}}},
  "fastlane": {"subs":{"snapshot":{"files":["fastlane/screenshots"]},"frameit":{"files":["fastlane/screenshots"],"operandDir":0},"gym":{"files":["."]},"scan":{"files":["fastlane/test_output"]},"cert":{"files":["."]},"sigh":{"files":["."]},"pem":{"files":["."]},"init":{"files":["fastlane/Fastfile","fastlane/Appfile"]}}},
  "snapshot": {"subs":{"":{"files":["fastlane/screenshots"]}}},
  "frameit": {"subs":{"":{"files":["fastlane/screenshots"],"operandDir":0}}},
  "gym": {"subs":{"":{"files":["."]}}},
  "scan": {"subs":{"":{"files":["fastlane/test_output"]}}},
  "cert": {"subs":{"":{"files":["."]}}},
  "sigh": {"subs":{"":{"files":["."]}}},
  "pem": {"subs":{"":{"files":["."]}}},
  "husky": {"subs":{"":{"files":[".husky/_"]},"init":{"files":[".husky/pre-commit","package.json"]},"add":{"operandFile":0,"minOperands":1},"set":{"operandFile":0,"minOperands":1},"install":{"files":[".husky/_"]}}},
  "lefthook": {"subs":{"install":{"files":["lefthook.yml",".git/hooks"]},"add":{"files":[".lefthook"],"minOperands":1}}},
  "simple-git-hooks": {"subs":{"":{"files":[".git/hooks"]}}},
  "gitlint": {"subs":{"install-hook":{"files":[".git/hooks/commit-msg"]}}},
  "git flow": {"subs":{"init":{"files":[".git/config"]},"release":{"files":["."],"suppressOperands":["list"]},"feature":{"files":["."],"suppressOperands":["list"]},"hotfix":{"files":["."],"suppressOperands":["list"]},"support":{"files":["."],"suppressOperands":["list"]}}},
  "git-authors": {"subs":{"":{"files":["AUTHORS"],"suppressWords":["--list"]}}},
  ...releaseTable({"subs":{"":{"files":[".gitignore"],"minOperands":1}}}, ["git-ignore", "git-ignore-io"]),
  "gh release": {"subs":{"download":{"files":["."],"outLong":["dir"],"outShort":"D","overrideWith":["dir","D"]}},"valueShorts":"pn"},
  "gh run": {"subs":{"download":{"files":["."],"outLong":["dir"],"outShort":"D","overrideWith":["dir","D"]}},"valueShorts":"n"},
  "glab release": {"subs":{"download":{"files":["."]}}},
  "sentry-cli sourcemaps": {"subs":{"inject":{"operandLast":true,"minOperands":1}}},
  "brew": {"subs":{"bottle":{"files":["."]},"bump-formula-pr":{"files":["."]},"bump-cask-pr":{"files":["."]},"extract":{"files":["."],"minOperands":1}}},
  "pyenv": {"subs":{"local":{"files":[".python-version"],"minOperands":1}}},
  "rbenv": {"subs":{"local":{"files":[".ruby-version"],"minOperands":1}}},
  "goenv": {"subs":{"local":{"files":[".go-version"],"minOperands":1}}},
  "jenv": {"subs":{"local":{"files":[".java-version"],"minOperands":1}}},
  "nodenv": {"subs":{"local":{"files":[".node-version"],"minOperands":1}}},
  "asdf": {"subs":{"local":{"files":[".tool-versions"],"minOperands":1},"set":{"files":[".tool-versions"],"minOperands":1,"suppressWords":["--home"]}}},
  "mise": {"subs":{"use":{"files":["mise.toml"],"outLong":["path"],"overrideWith":["path"],"minOperands":1},"set":{"files":["mise.toml"],"minOperands":1},"unset":{"files":["mise.toml"],"minOperands":1}}},
  "proto": {"subs":{"use":{"files":[".prototools"],"minOperands":1},"pin":{"files":[".prototools"],"minOperands":1},"alias":{"files":[".prototools"],"minOperands":1}}},
  "volta": {"subs":{"pin":{"files":["package.json"],"minOperands":1}}},
  "direnv": {"subs":{"edit":{"files":[".envrc"],"operandDir":0}}},
});

const RELEASE_VALUE_LONGS = new Set(["D", "access", "add-sections", "alpha", "archive", "artifacts", "base", "basedir", "beta", "branch", "branches", "breaking-pattern", "bump", "cache-file", "cache-log", "changelog-path", "commit-limit", "commit-path", "commit-pattern", "compare-link", "config", "config-file", "configure-sections", "convention", "date", "dir", "due-tag", "ending-version", "exclude-labels", "exclude-path", "exclude-tags", "exclude-tags-regex", "execute", "extends", "file", "file-name", "files", "filter", "format", "front-matter", "future-release", "github-token", "gitlab-token", "header", "header-label", "i", "ignore-commit-pattern", "ignore-tags", "include-labels", "include-path", "include-tags-regex", "increment", "infile", "issue-pattern", "language", "lerna-package", "major", "max-issues", "merge-pattern", "message", "minor", "name", "next-tag", "o", "od", "only-patch", "org", "otp", "outfile", "output", "output-dir", "output-directory", "owner", "package", "patch", "path", "pattern", "plugins", "preid", "prepend", "prerelease", "preset", "project", "rc", "registry", "release-as", "release-branch", "release-count", "release-url", "release-version", "repo", "repository", "repository-url", "scope", "sections", "since-commit", "since-tag", "skip-tags", "sort", "sort-commits", "ssl-ca-file", "starting-version", "strip", "tag", "tag-filter-pattern", "tag-format", "tag-pattern", "tag-prefix", "team", "template", "token", "trailers", "type", "unreleased-label", "user", "version", "versioning", "with-commit", "with-tag", "workspace"]);
const RELEASE_SUPPRESS = new Set(["help", "version", "dry-run", "dryrun", "print", "check", "list", "show", "validate-only", "readonly", "read-only", "no-write", "stdout", "noop", "preview", "draft"]);

interface ReleaseScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function releaseScan(args: string[], valueShorts: string, multiOut: string[] = [], multiValues: string[] = [], knownFlags: string[] = []): ReleaseScan {
  const scan: ReleaseScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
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
      else if (RELEASE_VALUE_LONGS.has(name) && args[i + 1] !== undefined && (args[i + 1] === "-" || !args[i + 1]!.startsWith("-"))) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    if (knownFlags.includes(word)) continue;
    const body = word.slice(1);
    const multi = [...multiOut, ...multiValues].sort((a, b) => b.length - a.length).find((name) =>
      body === name || body.startsWith(name + "=") || body.startsWith(name + ":") || (name.length >= 2 && body.startsWith(name)));
    if (multi) {
      const attached = body.slice(multi.length).replace(/^[:=]/, "");
      if (attached) put(multi, attached);
      else if (args[i + 1] !== undefined) put(multi, args[++i]!);
      continue;
    }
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

const releaseLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/^(?:NONE|none|null|stdout|stderr|:memory:|\/dev\/null|\/dev\/stdout|\/dev\/stderr)$/.test(target) && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function releaseFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(releaseLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}




function releaseWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (args.includes("-help") || args.includes("-h") || args.includes("--help")) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? releaseWrites(args.slice(at + 1)) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(RELEASE, args[at]!) ? releaseWrites(args.slice(at)) : [];
  }
  if (/^(?:uv|poetry|pipenv|hatch|pipx)$/.test(verb) && args[0] === "run") {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(RELEASE, word) || (args[i + 1] !== undefined && Object.hasOwn(RELEASE, word + " " + args[i + 1]))));
    return at === -1 ? [] : releaseWrites(args.slice(at));
  }
  if (verb === "bundle" && args[0] === "exec") {
    return args[1] && Object.hasOwn(RELEASE, args[1]) ? releaseWrites(args.slice(1)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { towncrier: "towncrier", scriv: "scriv", commitizen: "commitizen", bumpversion: "bumpversion", tbump: "tbump", reno: "reno" };
    const module = modules[args[1]!];
    return module ? releaseWrites([module, ...args.slice(2)]) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(RELEASE, word) || (args[i + 1] !== undefined && Object.hasOwn(RELEASE, word + " " + args[i + 1]))));
    return at === -1 ? [] : releaseWrites(args.slice(at));
  }
  if (/^(?:yarn|bun)$/.test(verb) && args[0] && Object.hasOwn(RELEASE, args[0])) {
    return releaseWrites(args.slice(0));
  }
  const verbSpec = Object.hasOwn(RELEASE, verb) ? RELEASE[verb]! : undefined;
  const shortsOf = (spec: ReleaseSpec | undefined) => (spec?.valueShorts ?? "") +
    Object.values(spec?.subs ?? {}).map((sub) => (sub.outShort ?? "") + (sub.colonShort ?? "")).join("");
  const multiOf = (spec: ReleaseSpec | undefined) => [...(spec?.multiOut ?? []), ...Object.values(spec?.subs ?? {}).flatMap((sub) => sub.multiOut ?? [])];
  const first = releaseScan(args, shortsOf(verbSpec), multiOf(verbSpec), verbSpec?.multiValues ?? [], verbSpec?.knownFlags ?? []);
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  const threeWord = first.operands[1] ? verb + " " + first.operands[0] + " " + first.operands[1] : "";
  if (threeWord && Object.hasOwn(RELEASE, threeWord)) { key = threeWord; subAt = 2; }
  else if (twoWord && Object.hasOwn(RELEASE, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(RELEASE, key) ? RELEASE[key]! : undefined;
  if (!spec) return [];
  const named = first.operands[subAt];
  const subName = named !== undefined && Object.hasOwn(spec.subs, named) ? named : Object.hasOwn(spec.subs, "") ? "" : undefined;
  if (subName === undefined) return [];
  const sub = spec.subs[subName]!;
  const scan = releaseScan(args, shortsOf(spec), multiOf(spec), spec.multiValues ?? [], spec.knownFlags ?? []);
  const operands = scan.operands.slice(subAt + (subName === "" ? 0 : 1));
  if ([...scan.long].some((name) => RELEASE_SUPPRESS.has(name))) return [];
  const values = (name: string) => scan.opts.get(name) ?? [];
  const hasShort = (letter: string) => scan.flags.has(letter) || values(letter).length > 0;
  const hasLong = (name: string) => scan.long.has(name) || values(name).length > 0;
  if ((sub.suppressSubs ?? []).includes(named ?? "")) return [];
  if ((sub.suppressWords ?? []).some((word) => args.includes(word))) return [];
  if ([...(sub.suppressShorts ?? "")].some(hasShort)) return [];
  if ([...(sub.unlessShorts ?? "")].some(hasShort)) return [];
  if ((sub.unlessLong ?? []).some(hasLong)) return [];
  if (sub.requireLong && !sub.requireLong.some(hasLong)) return [];
  if (sub.minOperands !== undefined && operands.length < sub.minOperands) return [];
  if ((sub.suppressOperands ?? []).includes(operands[0] ?? "")) return [];
  if (sub.requireWords && !sub.requireWords.some((word) => args.includes(word))) return [];
  if (sub.operandOrLong && operands.length === 0 && !sub.operandOrLong.some(hasLong)) return [];
  if ((sub.unlessLong ?? []).some((name) => scan.long.has(name) || values(name).length)) return [];
  const explicit: string[] = [];
  const explicitNames = new Set<string>();
  const addExplicit = (name: string, targets: (string | undefined)[]) => {
    explicitNames.add(name);
    explicit.push(...targets.filter((target): target is string => target !== undefined));
  };
  for (const name of sub.outLong ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.outShort ?? "") if (values(letter).length) addExplicit(letter, values(letter));
  for (const name of [...(sub.multiOut ?? []), ...(spec.multiOut ?? [])]) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.colonShort ?? "") {
    for (const value of values(letter)) {
      const colon = value.indexOf(":");
      if (colon !== -1) addExplicit(letter, [value.slice(colon + 1)]);
    }
  }
  for (const prefix of [...(sub.slashOut ?? [])].sort((a, b) => b.length - a.length)) {
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (!word.startsWith(prefix)) continue;
      if (sub.slashOut!.some((other) => other.length > prefix.length && word.startsWith(other))) continue;
      const rest = word.slice(prefix.length).replace(/^[:=]/, "");
      const value = rest || args[i + 1];
      if (value !== undefined) addExplicit(prefix, [value]);
    }
  }
  for (const cond of sub.conditionalOut ?? []) {
    const active = (cond.whenLong !== undefined && hasLong(cond.whenLong)) ||
      (cond.whenShort !== undefined && hasShort(cond.whenShort));
    if (active && values(cond.name).length) addExplicit(cond.name, values(cond.name));
  }
  const overridden = (sub.overrideWith ?? []).some((name) => explicitNames.has(name));
  const joined = words.join(" ");
  explicit.sort((a, b) => (joined.indexOf(a) === -1 ? joined.length : joined.indexOf(a)) - (joined.indexOf(b) === -1 ? joined.length : joined.indexOf(b)));
  const targets: string[] = explicit.map((target) => sub.stripFileUrl ? target.replace(/^file:\/\//, "") : target);
  const filesSuppressed = (sub.derived?.flag !== undefined && hasShort(sub.derived.flag)) ||
    (sub.derived?.words ?? []).some((word) => args.includes(word)) ||
    (sub.filesUnlessLong ?? []).some(hasLong) ||
    [...(sub.filesUnlessShorts ?? "")].some(hasShort) ||
    (sub.filesUnlessOperands === true && operands.length > 0);
  if (sub.files && !overridden && !filesSuppressed) targets.push(...sub.files);
  if (sub.alsoFiles) targets.push(...sub.alsoFiles);
  for (const [letter, files] of Object.entries(sub.flagFiles ?? {})) {
    if (hasShort(letter)) targets.push(...files);
  }
  if (sub.operandFallback) {
    const operand = sub.operandFallback.map((at) => operands[at]).find((value) => value !== undefined);
    if (!releaseLiteral(operand)) return [];
    targets.push(operand);
  }
  if (sub.operandParent !== undefined) {
    const operand = operands[sub.operandParent];
    if (!releaseLiteral(operand)) return [];
    const slash = operand.replace(/\/+$/, "").lastIndexOf("/");
    targets.push(slash === -1 ? "." : operand.slice(0, slash) || "/");
  }
  if (sub.operandDir !== undefined && !(sub.operandDirUnlessLong ?? []).some(hasLong)) {
    const operand = operands[sub.operandDir];
    if (operand === undefined) return releaseFinish(targets);
    if (!releaseLiteral(operand)) return [];
    const at = targets.indexOf(sub.files?.[0] ?? "");
    if (at !== -1 && sub.files?.length === 1) targets.splice(at, 1);
    targets.push(operand);
  }
  const opsLike = (word: string | undefined): word is string =>
    word !== undefined && /^[a-zA-Z0-9]+$/.test(word) && /[cdmqp rtu xi]/.test(word.replace(/ /g, ""));
  if (sub.suppressFirstOperandOps && opsLike(operands[0]) &&
      [...sub.suppressFirstOperandOps].some((letter) => operands[0]!.includes(letter))) return [];
  if (!(sub.operandUnlessExplicit && explicitNames.size > 0)) {
    if (sub.operandFileSkipOps) {
      if (sub.extractOps && opsLike(operands[0]) && operands[0]!.includes("x")) targets.push(".");
      else {
        const operand = operands[opsLike(operands[0]) ? 1 : 0];
        if (!releaseLiteral(operand)) return [];
        targets.push(operand);
      }
    } else if (sub.operandFile !== undefined) {
      const operand = operands[sub.operandFile];
      if (!releaseLiteral(operand)) return [];
      targets.push(operand);
    } else if (sub.operandLast) {
      const operand = operands.at(-1);
      if (!releaseLiteral(operand)) return [];
      targets.push(operand);
    }
  }
  const derivedExplicit = sub.derivedUnlessNames
    ? sub.derivedUnlessNames.some((name) => explicitNames.has(name))
    : sub.derivedUnlessExplicit === true && explicitNames.size > 0;
  if (sub.derived && !derivedExplicit &&
      !(sub.derivedUnlessLong ?? []).some(hasLong)) {
    const derived = sub.derived;
    const active = (derived.flag === undefined && derived.words === undefined) ||
      (derived.flag !== undefined && hasShort(derived.flag)) ||
      (derived.words ?? []).some((word) => args.includes(word));
    if (active && (!derived.single || operands.length === 1)) {
      const before = targets.length;
      for (const operand of operands) {
        if (operand === "..." || operand === "./...") continue;
        const ext = operand.includes(".") ? operand.split(".").at(-1)! : "";
        if (derived.only && !derived.only.includes(ext)) continue;
        let base = derived.lastSegment ? operand.replace(/\/+$/, "").split("/").at(-1)! : operand.split("/").at(-1)!;
        if (base === "." || base === ".." || base === "") { targets.push("."); continue; }
        if (derived.strip && base.includes(".")) base = base.slice(0, base.lastIndexOf("."));
        const name = base + (derived.ext ?? "");
        if (derived.sourceDir && operand.includes("/")) {
          const dir = operand.slice(0, operand.lastIndexOf("/"));
          targets.push(dir === "" ? "/" + name : dir + "/" + name);
        } else targets.push(name);
      }
      if (targets.length === before && sub.derivedFallback && operands.length === 0) targets.push(...sub.derivedFallback);
    } else if (sub.derivedFallback && explicitNames.size === 0 && !sub.files && operands.length === 0) {
      targets.push(...sub.derivedFallback);
    }
  } else if (sub.derivedFallback && explicitNames.size === 0 && !sub.files && operands.length === 0) {
    targets.push(...sub.derivedFallback);
  }
  return releaseFinish(targets);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...releaseWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
