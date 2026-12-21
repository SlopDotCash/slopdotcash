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

interface PackageSub {
  files: string[];
  min?: number;
  operandDir?: number;
  operandDirOptional?: boolean;
  defaultDir?: string;
  optDirLong?: string[];
  optDirShort?: string;
  optDirSingle?: string[];
  optFiles?: string[];
  requireDir?: boolean;
  operandEquals?: string[];
  operandFile?: boolean;
  operandFileAt?: number;
  optFileSingle?: string;
  optFileShort?: string;
  requireLong?: string[];
  requireShort?: string;
  suppressLong?: string[];
  extraFiles?: string[];
}

interface PackageSpec {
  subs: Record<string, string[] | PackageSub>;
  dirLong?: string[];
  dirShort?: string;
  dirSingle?: string[];
  manifestLong?: string[];
  manifestShort?: string;
  valueShorts?: string;
  suppressShort?: string;
  flagFiles?: Record<string, string[]>;
  globalFiles?: string[];
  globalDirLong?: string[];
  globalSuppress?: boolean;
}

const packageTable = (spec: PackageSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const PACKAGES: Record<string, PackageSpec> = Object.assign(Object.create(null), {
  "npm": {"subs":{"install":["package.json","package-lock.json","node_modules"],"i":["package.json","package-lock.json","node_modules"],"add":{"files":["package.json","package-lock.json","node_modules"],"min":1},"update":["package.json","package-lock.json","node_modules"],"up":["package.json","package-lock.json","node_modules"],"upgrade":["package.json","package-lock.json","node_modules"],"remove":{"files":["package.json","package-lock.json","node_modules"],"min":1},"rm":{"files":["package.json","package-lock.json","node_modules"],"min":1},"uninstall":{"files":["package.json","package-lock.json","node_modules"],"min":1},"un":{"files":["package.json","package-lock.json","node_modules"],"min":1},"prune":["package-lock.json","node_modules"],"dedupe":["package-lock.json","node_modules"],"ci":["node_modules"],"clean-install":["node_modules"],"audit":{"files":["package.json","package-lock.json","node_modules"],"min":1,"operandEquals":["fix"]},"init":["package.json"],"pkg":{"files":["package.json"],"min":2,"operandEquals":["set","delete","fix"]},"version":{"files":["package.json","package-lock.json"],"min":1},"link":["node_modules"],"rebuild":["node_modules"]},"dirLong":["prefix"],"flagFiles":{"package-lock-only":["package-lock.json"],"no-save":["node_modules"]},"globalFiles":["lib/node_modules"],"globalDirLong":["prefix"]},
  "pnpm": {"subs":{"install":["package.json","pnpm-lock.yaml","node_modules"],"i":["package.json","pnpm-lock.yaml","node_modules"],"add":{"files":["package.json","pnpm-lock.yaml","node_modules"],"min":1},"remove":{"files":["package.json","pnpm-lock.yaml","node_modules"],"min":1},"rm":{"files":["package.json","pnpm-lock.yaml","node_modules"],"min":1},"uninstall":{"files":["package.json","pnpm-lock.yaml","node_modules"],"min":1},"un":{"files":["package.json","pnpm-lock.yaml","node_modules"],"min":1},"update":["package.json","pnpm-lock.yaml","node_modules"],"up":["package.json","pnpm-lock.yaml","node_modules"],"upgrade":["package.json","pnpm-lock.yaml","node_modules"],"prune":["pnpm-lock.yaml","node_modules"],"dedupe":["pnpm-lock.yaml","node_modules"],"import":["pnpm-lock.yaml"],"fetch":["node_modules/.pnpm"],"init":["package.json"],"audit":{"files":["package.json","pnpm-lock.yaml","node_modules"],"requireLong":["fix"]},"deploy":{"files":["."],"min":1,"operandDir":0},"link":["node_modules"],"rebuild":["node_modules"],"approve-builds":["pnpm-workspace.yaml"]},"dirLong":["dir","cwd"],"dirShort":"C","flagFiles":{"lockfile-only":["pnpm-lock.yaml"],"frozen-lockfile":["node_modules"]},"globalFiles":["."],"globalDirLong":["global-dir"]},
  "yarn": {"subs":{"install":["package.json","yarn.lock","node_modules"],"add":{"files":["package.json","yarn.lock","node_modules"],"min":1},"remove":{"files":["package.json","yarn.lock","node_modules"],"min":1},"upgrade":["package.json","yarn.lock","node_modules"],"up":["package.json","yarn.lock","node_modules"],"import":["yarn.lock"],"dedupe":["yarn.lock"],"init":["package.json"],"link":["node_modules"],"plugin":{"files":[".yarnrc.yml",".yarn/plugins"],"min":2,"operandEquals":["import","remove"]},"set":{"files":[".yarnrc.yml"],"min":2,"operandEquals":["version"]}},"dirLong":["cwd"],"flagFiles":{"frozen-lockfile":["node_modules"],"immutable":["node_modules"]},"globalSuppress":true},
  "bun": {"subs":{"install":["package.json","bun.lock","node_modules"],"i":["package.json","bun.lock","node_modules"],"add":{"files":["package.json","bun.lock","node_modules"],"min":1},"remove":{"files":["package.json","bun.lock","node_modules"],"min":1},"rm":{"files":["package.json","bun.lock","node_modules"],"min":1},"update":["package.json","bun.lock","node_modules"],"upgrade":["package.json","bun.lock","node_modules"],"link":["node_modules"],"init":{"files":["package.json","tsconfig.json"],"operandDir":0,"defaultDir":".","operandDirOptional":true}},"dirLong":["cwd"],"flagFiles":{"frozen-lockfile":["node_modules"]},"globalSuppress":true},
  "deno": {"subs":{"add":{"files":["deno.json","deno.lock"],"min":1},"remove":{"files":["deno.json","deno.lock"],"min":1},"install":["deno.json","deno.lock"],"cache":{"files":["deno.lock"],"min":1},"init":{"files":["deno.json","main.ts","main_test.ts"],"operandDir":0,"defaultDir":".","operandDirOptional":true}},"globalFiles":["bin"],"globalDirLong":["root"]},
  "corepack": {"subs":{"use":{"files":["package.json"],"min":1}}},
  "volta": {"subs":{"pin":{"files":["package.json"],"min":1}}},
  "lerna": {"subs":{"bootstrap":["package.json","package-lock.json","node_modules"],"add":{"files":["package.json","package-lock.json","node_modules"],"min":1},"init":["lerna.json","package.json"],"create":{"files":["package.json"],"min":1,"operandDir":0},"link":["node_modules"]}},
  "rush": {"subs":{"update":["common/config/rush/pnpm-lock.yaml","common/temp/node_modules"],"install":["common/temp/node_modules"]}},
  "changeset": {"subs":{"add":[".changeset"]}},
  ...packageTable({"subs":{"install":{"files":["."],"optDirLong":["target","prefix"],"optDirShort":"t","requireDir":true}},"valueShorts":"rce"}, ["pip", "pip3"]),
  "uv": {"subs":{"add":{"files":["pyproject.toml","uv.lock",".venv"],"min":1},"remove":{"files":["pyproject.toml","uv.lock",".venv"],"min":1},"sync":["pyproject.toml","uv.lock",".venv"],"lock":["uv.lock"],"init":{"files":["pyproject.toml","main.py","README.md",".python-version"],"operandDir":0,"defaultDir":".","operandDirOptional":true},"venv":{"files":["."],"operandDir":0,"defaultDir":".venv","operandDirOptional":true},"python":{"files":[".python-version"],"min":2,"operandEquals":["pin"]}},"dirLong":["project","directory"],"valueShorts":"p","flagFiles":{"frozen":[".venv"],"locked":[".venv"]}},
  "uv pip": {"subs":{"install":{"files":["."],"optDirLong":["target","prefix"],"optDirShort":"t","requireDir":true},"sync":{"files":["."],"optDirLong":["python"],"requireDir":true,"optFiles":["."]},"compile":{"files":["requirements.txt"],"min":1,"optFileShort":"o"}},"valueShorts":"rce"},
  "poetry": {"subs":{"add":{"files":["pyproject.toml","poetry.lock"],"min":1},"remove":{"files":["pyproject.toml","poetry.lock"],"min":1},"update":["poetry.lock"],"install":["poetry.lock"],"lock":["poetry.lock"],"init":["pyproject.toml"],"new":{"files":["pyproject.toml","README.md"],"min":1,"operandDir":0},"version":{"files":["pyproject.toml"],"min":1}},"dirLong":["directory"],"dirShort":"C"},
  "pdm": {"subs":{"add":{"files":["pyproject.toml","pdm.lock",".venv"],"min":1},"remove":{"files":["pyproject.toml","pdm.lock",".venv"],"min":1},"update":["pdm.lock",".venv"],"install":["pdm.lock",".venv"],"lock":["pdm.lock"],"init":["pyproject.toml"],"sync":[".venv"]},"dirLong":["project"],"dirShort":"p"},
  "hatch": {"subs":{"new":{"files":["pyproject.toml","README.md"],"min":1,"operandDir":0},"version":{"files":["pyproject.toml"],"min":1}},"dirLong":["project"],"dirShort":"p","valueShorts":"e"},
  "hatch env": {"subs":{"create":[".venv"],"remove":[".venv"]}},
  "pipenv": {"subs":{"install":["Pipfile","Pipfile.lock"],"uninstall":{"files":["Pipfile","Pipfile.lock"],"min":1},"update":["Pipfile.lock"],"lock":["Pipfile.lock"],"sync":["Pipfile.lock"],"clean":[".venv"]}},
  "rye": {"subs":{"add":{"files":["pyproject.toml","requirements.lock"],"min":1},"remove":{"files":["pyproject.toml","requirements.lock"],"min":1},"sync":["requirements.lock",".venv"],"lock":["requirements.lock"],"init":{"files":["pyproject.toml"],"operandDir":0,"defaultDir":".","operandDirOptional":true},"pin":{"files":[".python-version"],"min":1}}},
  ...packageTable({"subs":{"install":{"files":["."],"optDirLong":["prefix"],"optDirShort":"p","requireDir":true},"create":{"files":["."],"optDirLong":["prefix"],"optDirShort":"p","requireDir":true},"remove":{"files":["."],"optDirLong":["prefix"],"optDirShort":"p","requireDir":true},"update":{"files":["."],"optDirLong":["prefix"],"optDirShort":"p","requireDir":true}},"valueShorts":"ncf"}, ["conda", "mamba", "micromamba"]),
  ...packageTable({"subs":{"create":{"files":["."],"optDirLong":["prefix"],"optDirShort":"p","requireDir":true},"update":{"files":["."],"optDirLong":["prefix"],"optDirShort":"p","requireDir":true}},"valueShorts":"ncf"}, ["conda env", "mamba env", "micromamba env"]),
  "cargo": {"subs":{"add":{"files":["Cargo.toml","Cargo.lock"],"min":1},"remove":{"files":["Cargo.toml","Cargo.lock"],"min":1},"rm":{"files":["Cargo.toml","Cargo.lock"],"min":1},"update":["Cargo.lock"],"fetch":["Cargo.lock"],"generate-lockfile":["Cargo.lock"],"install":{"files":["bin"],"min":1,"optDirLong":["root"],"requireDir":true},"new":{"files":["Cargo.toml","src/main.rs",".gitignore"],"min":1,"operandDir":0},"init":{"files":["Cargo.toml","src/main.rs",".gitignore"],"operandDir":0,"defaultDir":".","operandDirOptional":true},"tauri":{"files":["src-tauri/tauri.conf.json","src-tauri/Cargo.toml"],"min":1,"operandEquals":["init"]}},"manifestLong":["manifest-path"],"valueShorts":"p"},
  "go": {"subs":{"get":["go.mod","go.sum"],"install":{"files":["."],"optDirLong":[],"requireDir":true}},"dirShort":"C","suppressShort":"n"},
  "go mod": {"subs":{"tidy":["go.mod","go.sum"],"download":["go.sum"],"vendor":["vendor"],"edit":["go.mod"],"init":{"files":["go.mod"],"min":1},"graph":{"files":[],"suppressLong":["x"]}},"dirShort":"C","suppressShort":"n"},
  "go work": {"subs":{"init":["go.work"],"use":{"files":["go.work","go.work.sum"],"min":1},"edit":["go.work"],"sync":["go.work.sum"]},"dirShort":"C","suppressShort":"n"},
  "gem": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["install-dir"],"optDirShort":"i","requireDir":true},"uninstall":{"files":["."],"min":1,"optDirLong":["install-dir"],"optDirShort":"i","requireDir":true},"update":{"files":["."],"optDirLong":["install-dir"],"optDirShort":"i","requireDir":true}},"valueShorts":"v"},
  ...packageTable({"subs":{"add":{"files":["Gemfile","Gemfile.lock"],"min":1},"remove":{"files":["Gemfile","Gemfile.lock"],"min":1},"update":["Gemfile.lock"],"install":["Gemfile.lock","vendor/bundle"],"lock":["Gemfile.lock"],"init":["Gemfile"],"gem":{"files":["Gemfile","lib"],"min":1,"operandDir":0},"config":{"files":[".bundle/config"],"min":2,"operandEquals":["set"]}},"manifestLong":["gemfile"]}, ["bundle", "bundler"]),
  "composer": {"subs":{"require":{"files":["composer.json","composer.lock","vendor"],"min":1},"remove":{"files":["composer.json","composer.lock","vendor"],"min":1},"update":["composer.lock","vendor"],"install":["composer.lock","vendor"],"init":["composer.json"],"dump-autoload":["vendor/composer"],"config":{"files":["composer.json"],"min":2},"create-project":{"files":["composer.json","vendor"],"min":2,"operandDir":1}},"dirLong":["working-dir"],"dirShort":"d"},
  "phive": {"subs":{"install":{"files":["phive.xml","tools"],"min":1},"update":["phive.xml","tools"]}},
  "mvn": {"subs":{"wrapper:wrapper":["mvnw",".mvn/wrapper/maven-wrapper.properties"],"versions:set":["pom.xml"],"versions:use-latest-releases":["pom.xml"],"dependency:copy-dependencies":{"files":["."],"optDirSingle":["outputDirectory"],"optFiles":["."]},"archetype:generate":{"files":["."],"optFileSingle":"artifactId"}}},
  "mvnw": {"subs":{"wrapper:wrapper":["mvnw",".mvn/wrapper/maven-wrapper.properties"]}},
  ...packageTable({"subs":{"wrapper":["gradlew","gradle/wrapper/gradle-wrapper.properties","gradle/wrapper/gradle-wrapper.jar"],"init":["settings.gradle","build.gradle","gradlew"]}}, ["gradle", "gradlew"]),
  ...packageTable({"subs":{"install":{"files":["."],"min":1,"optDirLong":["install-dir"],"optDirShort":"i","requireDir":true},"bootstrap":{"files":["."],"min":1,"optDirLong":["output"],"optDirShort":"o","requireDir":true},"setup":{"files":["."],"optDirLong":["install-dir"],"optDirShort":"i","requireDir":true}}}, ["cs", "coursier"]),
  "dotnet": {"subs":{"add":{"files":["."],"min":2},"remove":{"files":["."],"min":2},"restore":["obj/project.assets.json"],"new":{"files":["."],"min":1,"optDirLong":["output"],"optDirShort":"o"},"sln":{"files":["."],"min":2,"operandEquals":["add","remove"]}},"manifestLong":["project"],"valueShorts":"p"},
  "dotnet tool": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["tool-path"],"requireDir":true},"update":{"files":["."],"min":1,"optDirLong":["tool-path"],"requireDir":true},"uninstall":{"files":["."],"min":1,"optDirLong":["tool-path"],"requireDir":true},"restore":[".config/dotnet-tools.json"]}},
  "nuget": {"subs":{"install":{"files":["."],"min":1,"optDirSingle":["OutputDirectory"],"optDirLong":["output-directory"]},"restore":["packages"],"update":{"files":["."],"min":1,"optDirSingle":["OutputDirectory"],"optDirLong":["output-directory"]}}},
  "paket": {"subs":{"add":{"files":["paket.dependencies","paket.lock","paket-files"],"min":1},"remove":{"files":["paket.dependencies","paket.lock"],"min":1},"install":["paket.lock","paket-files"],"update":["paket.lock","paket-files"],"restore":["paket-files"],"init":["paket.dependencies"]}},
  "mix": {"subs":{"deps.get":["mix.lock","deps"],"deps.update":["mix.lock","deps"],"deps.unlock":["mix.lock"],"new":{"files":["mix.exs"],"min":1,"operandDir":0}}},
  "rebar3": {"subs":{"get-deps":["rebar.lock","_build"],"upgrade":["rebar.lock","_build"],"unlock":["rebar.lock"],"new":{"files":["rebar.config"],"min":2,"operandEquals":["app","lib","release"],"operandDir":1}}},
  "cabal": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["installdir","install-dir"],"requireDir":true},"v2-install":{"files":["."],"min":1,"optDirLong":["installdir","install-dir"],"requireDir":true},"freeze":["cabal.project.freeze"],"v2-freeze":["cabal.project.freeze"]}},
  "stack": {"subs":{"install":{"files":["."],"optDirLong":["local-bin-path"],"requireDir":true},"init":["stack.yaml"],"new":{"files":["stack.yaml","package.yaml"],"min":1,"operandDir":0},"unpack":{"files":["."],"min":1,"operandDir":0}}},
  "swift package": {"subs":{"add-dependency":{"files":["Package.swift","Package.resolved"],"min":1},"remove-dependency":{"files":["Package.swift","Package.resolved"],"min":1},"update":["Package.resolved",".build"],"resolve":["Package.resolved"],"edit":{"files":["Packages"],"min":1},"unedit":{"files":["Packages"],"min":1},"init":["Package.swift"]},"dirLong":["package-path"]},
  "pod": {"subs":{"install":["Podfile.lock","Pods"],"update":["Podfile.lock","Pods"],"init":["Podfile"],"deintegrate":["Pods"]},"dirLong":["project-directory"]},
  "carthage": {"subs":{"update":["Cartfile.resolved","Carthage"],"bootstrap":["Cartfile.resolved","Carthage"],"checkout":["Carthage"]}},
  "tuist": {"subs":{"install":["Tuist/Dependencies.lock"],"fetch":["Tuist/Dependencies"]}},
  ...packageTable({"subs":{"add":{"files":["pubspec.yaml","pubspec.lock",".dart_tool/package_config.json"],"min":1},"remove":{"files":["pubspec.yaml","pubspec.lock",".dart_tool/package_config.json"],"min":1},"upgrade":["pubspec.lock",".dart_tool/package_config.json"],"get":["pubspec.lock",".dart_tool/package_config.json"],"downgrade":["pubspec.lock",".dart_tool/package_config.json"]},"dirLong":["directory"],"dirShort":"C"}, ["dart pub", "flutter pub"]),
  "dart": {"subs":{"create":{"files":["pubspec.yaml","analysis_options.yaml"],"min":1,"operandDir":0}}},
  "flutter": {"subs":{"create":{"files":["pubspec.yaml","lib/main.dart"],"min":1,"operandDir":0}}},
  "luarocks": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["tree"],"requireDir":true},"make":{"files":["."],"optDirLong":["tree"],"requireDir":true},"remove":{"files":["."],"min":1,"optDirLong":["tree"],"requireDir":true},"init":[".luarocks","lua_modules"]}},
  "cpanm": {"subs":{"":{"files":["."],"optDirLong":["local-lib"],"optDirShort":"L","requireDir":true}}},
  "carton": {"subs":{"install":["cpanfile.snapshot","local"],"update":["cpanfile.snapshot","local"],"bundle":["vendor/cache"]}},
  "opam": {"subs":{"install":{"files":["_opam"],"min":1,"optDirLong":["switch"],"optFiles":["."]},"remove":{"files":["_opam"],"min":1,"optDirLong":["switch"],"optFiles":["."]},"upgrade":{"files":["_opam"],"optDirLong":["switch"],"optFiles":["."]},"reinstall":{"files":["_opam"],"min":1,"optDirLong":["switch"],"optFiles":["."]},"pin":{"files":["opam.lock"],"min":2,"operandEquals":["add","remove"]}}},
  "opam switch": {"subs":{"create":{"files":["."],"min":1,"operandDir":0}}},
  "dune pkg": {"subs":{"lock":["dune.lock"]}},
  "esy": {"subs":{"install":["esy.lock","_esy"],"add":{"files":["package.json","esy.lock"],"min":1},"remove":{"files":["package.json","esy.lock"],"min":1}}},
  "nimble": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["nimbleDir","nimble-dir"],"requireDir":true},"init":{"files":["{operand}.nimble"],"min":1,"operandFile":true},"setup":["nimble.paths"],"develop":[".nimble-link"]}},
  "shards": {"subs":{"install":["shard.lock","lib"],"update":["shard.lock","lib"],"prune":["shard.lock","lib"],"init":["shard.yml"]}},
  "gleam": {"subs":{"add":{"files":["gleam.toml","manifest.toml","build/packages"],"min":1},"remove":{"files":["gleam.toml","manifest.toml","build/packages"],"min":1},"update":["manifest.toml","build/packages"],"new":{"files":["gleam.toml","manifest.toml"],"min":1,"operandDir":0}}},
  "elm": {"subs":{"install":{"files":["elm.json"],"min":1},"init":["elm.json"]}},
  "spago": {"subs":{"install":["spago.yaml","spago.lock","packages"],"add":{"files":["spago.yaml","spago.lock","packages"],"min":1},"remove":{"files":["spago.yaml","spago.lock","packages"],"min":1},"update":["spago.lock","packages"],"init":["spago.yaml"]}},
  "lein": {"subs":{"new":{"files":["project.clj"],"min":2,"operandDir":1}}},
  ...packageTable({"subs":{"":{"files":[".cpcache"],"requireShort":"P"}}}, ["clojure", "clj"]),
  "zig": {"subs":{"fetch":{"files":["build.zig.zon"],"min":1,"requireLong":["save","save-exact","save-dev"]},"init":["build.zig","build.zig.zon","src/main.zig"]}},
  "dub": {"subs":{"add":{"files":["dub.json","dub.selections.json"],"min":1},"remove":{"files":["dub.json","dub.selections.json"],"min":1},"upgrade":["dub.selections.json"],"init":{"files":["dub.json","source/app.d"],"min":1,"operandDir":0}}},
  "fpm": {"subs":{"new":{"files":["fpm.toml"],"min":1,"operandDir":0}}},
  "alr": {"subs":{"with":{"files":["alire.toml","alire.lock"],"min":1}}},
  "boss": {"subs":{"install":["boss.json","boss-lock.json","modules"],"update":["boss-lock.json","modules"],"init":["boss.json"]}},
  "terraform": {"subs":{"init":[".terraform",".terraform.lock.hcl"]},"dirSingle":["chdir"]},
  "tofu": {"subs":{"init":[".terraform",".terraform.lock.hcl"]},"dirSingle":["chdir"]},
  "packer": {"subs":{"init":{"files":[".packer.lock.hcl"],"operandDir":0,"defaultDir":".","operandDirOptional":true}}},
  "pulumi": {"subs":{"stack":{"files":["Pulumi.{operand}.yaml"],"min":2,"operandEquals":["init"],"operandFile":true,"operandFileAt":1}},"dirLong":["cwd"],"dirShort":"C"},
  "helm": {"subs":{"pull":{"files":["."],"min":1,"optDirLong":["destination"],"optDirShort":"d","requireDir":true},"package":{"files":["."],"min":1,"optDirLong":["destination"],"optDirShort":"d","requireDir":true}}},
  "helm dependency": {"subs":{"update":["charts","Chart.lock"],"build":["charts","Chart.lock"]}},
  "kustomize edit": {"subs":{"add":{"files":["kustomization.yaml"],"min":2},"set":{"files":["kustomization.yaml"],"min":2},"fix":["kustomization.yaml"]}},
  "skaffold": {"subs":{"init":["skaffold.yaml"]}},
  "ddev": {"subs":{"config":[".ddev/config.yaml"]}},
  "ansible-galaxy": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["roles-path"],"optDirShort":"p","requireDir":true},"init":{"files":["."],"min":1,"operandDir":0}},"valueShorts":"r"},
  "ansible-galaxy role": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["roles-path"],"optDirShort":"p","requireDir":true},"init":{"files":["."],"min":1,"operandDir":0}},"valueShorts":"r"},
  "ansible-galaxy collection": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["collections-path"],"optDirShort":"p","requireDir":true}},"valueShorts":"r"},
  "berks": {"subs":{"install":["Berksfile.lock"],"update":["Berksfile.lock"],"vendor":{"files":["."],"min":1,"operandDir":0}}},
  "librarian-puppet": {"subs":{"install":["modules","Puppetfile.lock"],"update":["modules","Puppetfile.lock"]}},
  "r10k puppetfile": {"subs":{"install":["modules"]}},
  "pre-commit": {"subs":{"install":[".git/hooks/pre-commit"],"autoupdate":[".pre-commit-config.yaml"],"migrate-config":[".pre-commit-config.yaml"],"init-templatedir":{"files":["hooks/pre-commit"],"min":1,"operandDir":0}},"manifestShort":"c"},
  "buf dep": {"subs":{"update":["buf.lock"]}},
  "buf mod": {"subs":{"update":["buf.lock"]}},
  "bazel mod": {"subs":{"tidy":["MODULE.bazel.lock"]}},
  "git submodule": {"subs":{"add":{"files":["."],"min":1,"operandDir":1,"operandDirOptional":true,"extraFiles":[".gitmodules"]},"update":["."],"sync":[".git/config"],"absorbgitdirs":[".git/modules"]},"dirShort":"C","valueShorts":"b"},
  "git lfs": {"subs":{"install":[".git/hooks"],"pull":["."],"fetch":["."],"track":{"files":[".gitattributes"],"min":1},"untrack":{"files":[".gitattributes"],"min":1}},"dirShort":"C"},
  "wp plugin": {"subs":{"install":{"files":["wp-content/plugins"],"min":1},"update":["wp-content/plugins"]}},
  "wp theme": {"subs":{"install":{"files":["wp-content/themes"],"min":1},"update":["wp-content/themes"]}},
  "wp core": {"subs":{"download":{"files":["."],"optDirLong":["path"]},"update":["."]}},
  ...packageTable({"subs":{"install":{"files":["serverless.yml","node_modules"],"min":1},"uninstall":{"files":["serverless.yml","node_modules"],"min":1}}}, ["serverless plugin", "sls plugin"]),
  "conan": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["output-folder"],"optDirSingle":["of"]},"lock":{"files":["conan.lock"],"min":2,"operandEquals":["create"]}}},
  "vcpkg": {"subs":{"install":{"files":["vcpkg_installed"],"optDirLong":["x-install-root"],"optFiles":["."]},"remove":["vcpkg_installed"],"add":{"files":["vcpkg.json"],"min":2,"operandEquals":["port"]},"x-update-baseline":["vcpkg-configuration.json"]}},
  "mise": {"subs":{"use":{"files":["mise.toml"],"min":1}},"dirLong":["cd"],"dirShort":"C","manifestLong":["path"],"globalSuppress":true},
  "proto": {"subs":{"use":{"files":[".prototools"],"min":1},"pin":{"files":[".prototools"],"min":1}}},
  "asdf": {"subs":{"local":{"files":[".tool-versions"],"min":2}}},
  "devbox": {"subs":{"add":{"files":["devbox.json","devbox.lock"],"min":1},"remove":{"files":["devbox.json","devbox.lock"],"min":1},"update":["devbox.lock"],"init":["devbox.json"]},"dirLong":["config"],"dirShort":"c"},
  "flox": {"subs":{"install":{"files":[".flox"],"min":1},"uninstall":{"files":[".flox"],"min":1},"upgrade":[".flox"],"init":[".flox"]},"dirLong":["dir"],"dirShort":"d"},
  "nix flake": {"subs":{"update":["flake.lock"],"lock":["flake.lock"]}},
  "puppeteer browsers": {"subs":{"install":{"files":["."],"min":1,"optDirLong":["path"],"requireDir":true}}},
  "cookiecutter": {"subs":{"":{"files":["."],"min":1,"optDirLong":["output-dir"],"optDirShort":"o","requireDir":true}}},
  "copier": {"subs":{"copy":{"files":["."],"min":2,"operandDir":1},"recopy":["."],"update":["."]}},
  "cruft": {"subs":{"create":{"files":["."],"min":1,"optDirLong":["output-dir"],"optDirShort":"o","requireDir":true},"update":["."]}},
  "yo": {"subs":{"":{"files":["."],"min":1}}},
  "django-admin": {"subs":{"startproject":{"files":["manage.py"],"min":1,"operandDir":0},"startapp":{"files":["models.py","views.py"],"min":1,"operandDir":0}}},
  "rails": {"subs":{"new":{"files":["Gemfile","config.ru"],"min":1,"operandDir":0}}},
  "laravel": {"subs":{"new":{"files":["composer.json","artisan"],"min":1,"operandDir":0}}},
  "symfony": {"subs":{"new":{"files":["composer.json"],"min":1,"operandDir":0}}},
  "ember": {"subs":{"new":{"files":["package.json","ember-cli-build.js"],"min":1,"operandDir":0}}},
  "nest": {"subs":{"new":{"files":["package.json","nest-cli.json"],"min":1,"operandDir":0}}},
  "ng": {"subs":{"new":{"files":["package.json","angular.json"],"min":1,"operandDir":0}}},
  "vue": {"subs":{"create":{"files":["package.json","vite.config.js"],"min":1,"operandDir":0}}},
  "gatsby": {"subs":{"new":{"files":["package.json","gatsby-config.js"],"min":1,"operandDir":0}}},
  "ionic": {"subs":{"start":{"files":["package.json","ionic.config.json"],"min":1,"operandDir":0}}},
  "cordova": {"subs":{"create":{"files":["package.json","config.xml"],"min":1,"operandDir":0}}},
  "cap": {"subs":{"init":["capacitor.config.ts"],"sync":["android","ios"],"add":{"files":["."],"min":1,"operandDir":0}}},
  "tauri": {"subs":{"init":["src-tauri/tauri.conf.json","src-tauri/Cargo.toml"]}},
  "wails": {"subs":{"init":{"files":["."],"optDirLong":["name"],"optDirShort":"n","requireDir":true}}},
  "electron-forge": {"subs":{"init":{"files":["package.json","forge.config.js"],"min":1,"operandDir":0}}},
  "spring": {"subs":{"init":{"files":["."],"min":1,"operandDir":0}}},
  "mn": {"subs":{"create-app":{"files":["."],"min":1,"operandDir":0}}},
  "grails": {"subs":{"create-app":{"files":["."],"min":1,"operandDir":0}}},
  ...packageTable({"subs":{"":{"files":["."],"min":1,"operandDir":0}}}, ["create-react-app", "create-next-app", "create-vite", "create-vue", "create-nuxt", "create-svelte", "create-astro", "create-remix", "create-t3-app", "create-turbo", "create-electron-app", "create-react-router", "create-solid", "create-qwik", "create-preact", "create-lit", "create-parcel", "create-webpack-app"]),
});

const PACKAGE_VALUE_LONGS = new Set(["abi", "access", "arch", "build-constraint", "cache", "cafile", "cd", "cert", "certificate", "channel", "collections-path", "config", "config-file", "configuration", "constraint", "constraint-file", "cwd", "destination", "dir", "directory", "dist-tag", "editable", "env-file", "extra", "extra-index-url", "features", "feed", "file", "filter", "find-links", "format", "framework", "from", "gemfile", "global-dir", "globalconfig", "group", "host", "https-proxy", "implementation", "index", "index-strategy", "index-url", "install-dir", "installdir", "jobs", "key", "keyring-provider", "language", "local-bin-path", "loglevel", "lua-version", "manifest-path", "name", "nimble-dir", "nimbleDir", "no-binary", "only-binary", "os", "otp", "output", "output-dir", "output-folder", "override", "override-channels", "package", "package-path", "path", "platform", "prefix", "prerelease", "profile", "project", "project-directory", "proxy", "python", "python-version", "registry", "requirement", "resolution", "resolution-mode", "roles-path", "root", "runtime", "save-exact-prefix", "save-prefix", "scope", "sdk", "source", "src", "switch", "tag", "target", "template", "tool-path", "toolchain", "tree", "triplet", "userconfig", "verbosity", "version", "with", "working-dir", "workspace", "x-install-root"]);
const PACKAGE_SINGLE_VALUES = ["chdir", "OutputDirectory", "outputDirectory", "of", "pr"];

interface PackageScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function packageScan(args: string[], valueShorts: string): PackageScan {
  const scan: PackageScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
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
      else if (PACKAGE_VALUE_LONGS.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    const eq = body.indexOf("=");
    if (eq !== -1) {
      const name = body.slice(0, eq);
      if (PACKAGE_SINGLE_VALUES.includes(name)) { put(name, body.slice(eq + 1)); continue; }
      if (/^[DP].+/.test(name)) { put(name.slice(1), body.slice(eq + 1)); continue; }
      if (PACKAGE_VALUE_LONGS.has(name)) { put(name, body.slice(eq + 1)); continue; }
    }
    const colon = body.indexOf(":");
    if (colon !== -1 && /^[pP].+/.test(body)) { put(body.slice(1, colon), body.slice(colon + 1)); continue; }
    if (PACKAGE_SINGLE_VALUES.includes(body)) {
      if (args[i + 1] !== undefined) put(body, args[++i]!);
      continue;
    }
    const single = PACKAGE_SINGLE_VALUES.find((name) => name.length > 1 && body.startsWith(name) && body.length > name.length);
    if (single) { put(single, body.slice(single.length).replace(/^[:=]/, "")); continue; }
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

const packageLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function packageFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(packageLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}

const packageJoin = (prefix: string | undefined, file: string) =>
  file.startsWith("/") ? file : !prefix || prefix === "." ? file : file === "." ? prefix : prefix.replace(/\/+$/, "") + "/" + file;

function packageWrites(words: string[], dir: string): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? packageWrites(args.slice(at + 1), dir) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(PACKAGES, args[at]!) ? packageWrites(args.slice(at), dir) : [];
  }
  if (verb === "corepack" && args[0] && Object.hasOwn(PACKAGES, args[0]) && args[0] !== "corepack") return packageWrites(args, dir);
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { pip: "pip", pip3: "pip3", poetry: "poetry", pdm: "pdm", pipenv: "pipenv", hatch: "hatch", conda: "conda" };
    const module = modules[args[1]!];
    return module ? packageWrites([module, ...args.slice(2)], dir) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && Object.hasOwn(PACKAGES, word));
    return at === -1 ? [] : packageWrites(args.slice(at), dir);
  }
  const genericShorts = "CbeijoprtuwFLP";
  const verbSpec = Object.hasOwn(PACKAGES, verb) ? PACKAGES[verb]! : undefined;
  const first = packageScan(args, genericShorts + (verbSpec?.dirShort ?? "") + (verbSpec?.manifestShort ?? "") + (verbSpec?.valueShorts ?? ""));
  if (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:create|init)$/.test(first.operands[0] ?? "") && first.operands.length >= 3) {
    return packageFinish([first.operands[2]]);
  }
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  if (twoWord && Object.hasOwn(PACKAGES, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(PACKAGES, key) ? PACKAGES[key]! : undefined;
  if (!spec) return [];
  const subName = first.operands[subAt] !== undefined && Object.hasOwn(spec.subs, first.operands[subAt]!) ? first.operands[subAt]! : Object.hasOwn(spec.subs, "") ? "" : first.operands[subAt] ?? "";
  const rawSub = Object.hasOwn(spec.subs, subName) ? spec.subs[subName]! : Object.hasOwn(spec.subs, "") ? spec.subs[""]! : undefined;
  if (!rawSub) return [];
  const sub: PackageSub = Array.isArray(rawSub) ? { files: rawSub } : rawSub;
  const valueShorts = genericShorts + (spec.dirShort ?? "") + (spec.manifestShort ?? "") + (spec.valueShorts ?? "") + (sub.optDirShort ?? "");
  const scan = packageScan(args, valueShorts);
  const operands = scan.operands.slice(subAt + (Object.hasOwn(spec.subs, "") && subName === "" ? 0 : 1));
  if (scan.long.has("help") || scan.long.has("version") || scan.long.has("dry-run") || scan.long.has("dryrun")) return [];
  if ((sub.suppressLong ?? []).some((name) => scan.long.has(name) || scan.opts.has(name))) return [];
  if ([...(spec.suppressShort ?? "")].some((letter) => scan.flags.has(letter))) return [];
  if (sub.min !== undefined && operands.length < sub.min) return [];
  if (sub.operandEquals && !sub.operandEquals.includes(operands[0] ?? "")) return [];
  if (sub.requireLong && !sub.requireLong.some((name) => scan.long.has(name) || scan.opts.has(name))) return [];
  if (sub.requireShort && ![...sub.requireShort].some((letter) => scan.flags.has(letter) || scan.opts.has(letter))) return [];
  const optValue = (names: string[] | undefined) => (names ?? []).flatMap((name) => scan.opts.get(name) ?? []).at(-1);
  const dirOpt = optValue(spec.dirLong) ?? optValue(spec.dirSingle) ?? (spec.dirShort ? scan.opts.get(spec.dirShort)?.at(-1) : undefined);
  const manifest = optValue(spec.manifestLong) ?? (spec.manifestShort ? scan.opts.get(spec.manifestShort)?.at(-1) : undefined);
  const optDir = optValue(sub.optDirLong) ?? optValue(sub.optDirSingle) ?? (sub.optDirShort ? scan.opts.get(sub.optDirShort)?.at(-1) : undefined);
  const global = scan.flags.has("g") || scan.long.has("global");
  if (global && (spec.globalSuppress || spec.globalFiles)) {
    const globalDir = optValue(spec.globalDirLong) ?? dirOpt;
    if (!spec.globalFiles || !globalDir || !packageLiteral(globalDir)) return [];
    return packageFinish(spec.globalFiles.map((file) => packageJoin(globalDir, file)));
  }
  for (const target of [dirOpt, manifest, optDir]) if (target !== undefined && !packageLiteral(target)) return [];
  if (sub.requireDir && !optDir) return [];
  let files = sub.files;
  if (spec.flagFiles) {
    for (const [flag, override] of Object.entries(spec.flagFiles)) {
      if (scan.long.has(flag) || scan.opts.has(flag)) { files = override; break; }
    }
  }
  let targets: string[];
  if (optDir) {
    targets = (sub.optFiles ?? files).map((file) => packageJoin(dirOpt, packageJoin(optDir, file)));
  } else if (sub.optFileSingle || sub.optFileShort) {
    const value = (sub.optFileSingle ? scan.opts.get(sub.optFileSingle)?.at(-1) : undefined) ?? (sub.optFileShort ? scan.opts.get(sub.optFileShort)?.at(-1) : undefined);
    if (!packageLiteral(value)) return [];
    targets = [value];
  } else if (sub.operandFile) {
    const value = operands[sub.operandFileAt ?? 0];
    if (!packageLiteral(value)) return [];
    targets = files.map((file) => file.replace("{operand}", value));
  } else if (sub.operandDir !== undefined) {
    const operand = operands[sub.operandDir] ?? sub.defaultDir;
    if (operand === undefined) {
      if (!sub.operandDirOptional) return [];
      targets = [];
    } else {
      if (!packageLiteral(operand)) return [];
      targets = files.map((file) => packageJoin(dirOpt, packageJoin(operand, file)));
    }
  } else if (manifest) {
    const parent = manifest.includes("/") ? manifest.slice(0, manifest.lastIndexOf("/")) : ".";
    targets = files.length === 1 && files[0] === "." ? [manifest] : [manifest, ...files.slice(1).map((file) => packageJoin(parent, file))];
  } else {
    targets = files.map((file) => packageJoin(dirOpt, file));
  }
  if (sub.extraFiles) targets = [...targets, ...sub.extraFiles.map((file) => packageJoin(dirOpt, file))];
  return packageFinish(targets);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...packageWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
