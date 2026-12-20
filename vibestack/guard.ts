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
 * A package manager, read as the files it rewrites: the subcommands that mutate a project and the manifest, lockfile
 * and install directory each writes under the project directory, the subcommands that write only a named destination
 * (`pip install --target`, `conda create -p`, `cargo install --root`), and the subcommand whose operand names the
 * destination (`pnpm deploy`, `uv venv`, `cargo vendor`). Options are named without dashes, lower-cased, so
 * `--working-dir`, `-PackagesDirectory` and an unambiguous abbreviation (`--work`) all read as one; short options keep
 * their case. `global` names the spellings that install outside the project instead.
 */
interface PackageTool {
  subs: Record<string, string[]>;
  destSubs?: string[];
  operandSubs?: Record<string, string>;
  base?: string[];
  baseShort?: string;
  fileBase?: string[];
  dest?: string[];
  destShort?: string;
  fileDest?: string[];
  fileDestShort?: string;
  values?: string[];
  valueShort?: string;
  global?: string[];
  globalShort?: string;
}

const JS_VALUES = ["registry", "cache", "cache-dir", "userconfig", "globalconfig", "tag", "otp", "proxy", "https-proxy", "cert", "key", "cafile", "loglevel", "reporter", "filter", "workspace", "save-prefix", "before", "store-dir", "virtual-store-dir", "modules-dir", "node-linker", "hoist-pattern", "public-hoist-pattern", "catalog-mode", "resolution-mode", "mode", "supported-architectures", "cpu", "os", "libc", "engine-strict", "script-shell", "init-module", "global-folder", "global-dir", "prefix", "cwd", "dir"];
const PACKAGES: Record<string, PackageTool> = {
  npm: {
    subs: { init: ["package.json"], install: ["package.json", "package-lock.json", "node_modules"], i: ["package.json", "package-lock.json", "node_modules"], add: ["package.json", "package-lock.json", "node_modules"], ci: ["node_modules"], uninstall: ["package.json", "package-lock.json", "node_modules"], remove: ["package.json", "package-lock.json", "node_modules"], rm: ["package.json", "package-lock.json", "node_modules"], un: ["package.json", "package-lock.json", "node_modules"], update: ["package.json", "package-lock.json", "node_modules"], up: ["package.json", "package-lock.json", "node_modules"], dedupe: ["package-lock.json", "node_modules"], prune: ["node_modules"], rebuild: ["node_modules"], link: ["node_modules"], unlink: ["node_modules"], version: ["package.json", "package-lock.json"], "audit fix": ["package.json", "package-lock.json", "node_modules"], "pkg set": ["package.json"], "pkg delete": ["package.json"] },
    base: ["prefix"], values: JS_VALUES, valueShort: "w", global: ["global"], globalShort: "g",
  },
  pnpm: {
    subs: { init: ["package.json"], install: ["package.json", "pnpm-lock.yaml", "node_modules"], i: ["package.json", "pnpm-lock.yaml", "node_modules"], add: ["package.json", "pnpm-lock.yaml", "node_modules"], remove: ["package.json", "pnpm-lock.yaml", "node_modules"], rm: ["package.json", "pnpm-lock.yaml", "node_modules"], update: ["package.json", "pnpm-lock.yaml", "node_modules"], up: ["package.json", "pnpm-lock.yaml", "node_modules"], dedupe: ["pnpm-lock.yaml", "node_modules"], prune: ["node_modules"], rebuild: ["node_modules"], fetch: ["node_modules"], import: ["pnpm-lock.yaml"], patch: ["package.json", "patches"], "patch-commit": ["package.json", "patches"], "approve-builds": ["package.json"], link: ["node_modules"], unlink: ["node_modules"], "audit fix": ["package.json", "pnpm-lock.yaml"] },
    operandSubs: { deploy: "" }, base: ["dir", "cwd"], baseShort: "C", dest: ["global-dir"], values: JS_VALUES, valueShort: "wF", global: ["global"], globalShort: "g",
  },
  yarn: {
    subs: { init: ["package.json"], install: ["package.json", "yarn.lock", "node_modules"], add: ["package.json", "yarn.lock", "node_modules"], remove: ["package.json", "yarn.lock", "node_modules"], up: ["package.json", "yarn.lock", "node_modules"], upgrade: ["package.json", "yarn.lock", "node_modules"], import: ["yarn.lock"], dedupe: ["yarn.lock", "node_modules"], link: ["node_modules"], unlink: ["node_modules"], "set version": [".yarnrc.yml", ".yarn"], "plugin import": [".yarnrc.yml", ".yarn"] },
    base: ["cwd", "prefix"], dest: ["global-folder"], values: JS_VALUES, global: ["global"], globalShort: "g",
  },
  bun: {
    subs: { init: ["package.json"], install: ["package.json", "bun.lock", "bun.lockb", "node_modules"], i: ["package.json", "bun.lock", "bun.lockb", "node_modules"], add: ["package.json", "bun.lock", "bun.lockb", "node_modules"], remove: ["package.json", "bun.lock", "bun.lockb", "node_modules"], rm: ["package.json", "bun.lock", "bun.lockb", "node_modules"], update: ["package.json", "bun.lock", "bun.lockb", "node_modules"], patch: ["package.json", "patches"], link: ["node_modules"], unlink: ["node_modules"] },
    base: ["cwd"], values: [...JS_VALUES, "backend", "concurrent-scripts", "network-concurrency"], global: ["global"], globalShort: "g",
  },
  deno: {
    subs: { init: ["deno.json"], add: ["deno.json", "deno.lock"], remove: ["deno.json", "deno.lock"], vendor: ["vendor"] },
    destSubs: ["install"], dest: ["root"], values: ["config", "lock", "import-map", "node-modules-dir"], valueShort: "c", global: ["global"], globalShort: "g",
  },
  cargo: {
    subs: { init: ["Cargo.toml"], add: ["Cargo.toml", "Cargo.lock"], remove: ["Cargo.toml", "Cargo.lock"], rm: ["Cargo.toml", "Cargo.lock"], update: ["Cargo.lock"], "generate-lockfile": ["Cargo.lock"] },
    destSubs: ["install"], operandSubs: { vendor: "vendor", new: "" }, fileBase: ["manifest-path"], dest: ["root"],
    values: ["features", "package", "bin", "example", "test", "bench", "target", "target-dir", "registry", "index", "git", "branch", "tag", "rev", "path", "version", "vers", "message-format", "color", "config", "jobs", "profile", "sync"],
    valueShort: "FpZ",
  },
  go: {
    subs: { get: ["go.mod", "go.sum"], "mod init": ["go.mod"], "work init": ["go.work"], "mod tidy": ["go.mod", "go.sum"], "mod edit": ["go.mod"], "mod vendor": ["vendor"], "work use": ["go.work"], "work edit": ["go.work"], "work sync": ["go.work.sum"] },
    baseShort: "C", fileBase: ["modfile"], values: ["tags", "mod", "overlay", "exec", "toolexec", "compiler", "gccgoflags", "gcflags", "ldflags", "asmflags", "pkgdir", "installsuffix", "buildmode", "covermode", "coverpkg"],
  },
  pip: {
    subs: {}, destSubs: ["install", "download", "wheel"],
    dest: ["target", "prefix", "root", "dest", "wheel-dir", "build", "src"], destShort: "tw",
    values: ["index-url", "extra-index-url", "find-links", "constraint", "requirement", "editable", "config-settings", "build-constraint", "platform", "abi", "implementation", "python-version", "only-binary", "no-binary", "index", "default-index", "keyring-provider", "proxy", "cert", "client-cert", "cache-dir", "log", "timeout", "retries", "trusted-host", "python"],
    valueShort: "ifcre", global: ["user"],
  },
  uv: {
    subs: { init: ["pyproject.toml"], add: ["pyproject.toml", "uv.lock", ".venv"], remove: ["pyproject.toml", "uv.lock", ".venv"], sync: ["uv.lock", ".venv"], lock: ["uv.lock"], "pip sync": [".venv"], "pip uninstall": [".venv"] },
    destSubs: ["tool install"], operandSubs: { venv: ".venv" }, base: ["project", "directory"], baseShort: "C",
    dest: ["target", "prefix", "tool-dir", "install-dir"], fileDest: ["output-file"], fileDestShort: "o",
    values: ["python", "index-url", "extra-index-url", "index", "default-index", "find-links", "constraint", "requirement", "editable", "config-settings", "platform", "python-platform", "python-version", "resolution", "prerelease", "fork-strategy", "exclude-newer", "cache-dir", "config-file", "keyring-provider", "extra", "group", "only-group", "no-group", "package", "member", "script", "with", "with-requirements", "from", "index-strategy", "torch-backend", "cuda-driver-version", "link-mode"],
    valueShort: "pcre", global: ["system", "user"],
  },
  poetry: {
    subs: { init: ["pyproject.toml"], add: ["pyproject.toml", "poetry.lock", ".venv"], remove: ["pyproject.toml", "poetry.lock", ".venv"], update: ["poetry.lock", ".venv"], lock: ["poetry.lock"], install: ["poetry.lock", ".venv"], sync: ["poetry.lock", ".venv"], export: [] },
    base: ["directory"], baseShort: "C", fileDest: ["output"], fileDestShort: "o",
    values: ["python", "extras", "group", "source", "format", "without", "with", "only"], valueShort: "E",
  },
  pipenv: {
    subs: { install: ["Pipfile", "Pipfile.lock", ".venv"], uninstall: ["Pipfile", "Pipfile.lock", ".venv"], update: ["Pipfile.lock", ".venv"], lock: ["Pipfile.lock"], sync: [".venv"], clean: [".venv"] },
    values: ["python", "pypi-mirror", "extra-pip-args", "index"], valueShort: "i",
  },
  conda: {
    subs: {}, destSubs: ["create", "install", "remove", "update", "env create", "env update"],
    dest: ["prefix"], destShort: "p",
    values: ["name", "channel", "file", "platform", "solver", "repodata-fn", "subdir", "revision", "root-prefix"],
    valueShort: "ncf",
  },
  gem: {
    subs: {}, destSubs: ["install", "update"],
    dest: ["install-dir", "bindir"], destShort: "in",
    values: ["version", "source", "platform", "document", "file", "build-root", "config-file", "gemdeps", "http-proxy"],
    valueShort: "v", global: ["user-install"],
  },
  bundle: {
    subs: { install: ["Gemfile", "Gemfile.lock"], add: ["Gemfile", "Gemfile.lock"], remove: ["Gemfile", "Gemfile.lock"], update: ["Gemfile.lock"], lock: ["Gemfile.lock"], package: ["vendor/cache"], cache: ["vendor/cache"], pristine: ["vendor/bundle"] },
    fileBase: ["gemfile"], dest: ["path"],
    values: ["jobs", "retry", "without", "with", "source", "branch", "git", "github", "group", "version", "shebang", "platform"],
    valueShort: "j",
  },
  composer: {
    subs: { init: ["composer.json"], require: ["composer.json", "composer.lock", "vendor"], remove: ["composer.json", "composer.lock", "vendor"], update: ["composer.lock", "vendor"], install: ["vendor"], "dump-autoload": ["vendor"], dumpautoload: ["vendor"], bump: ["composer.json"] },
    base: ["working-dir"], baseShort: "d",
    values: ["repository", "ignore-platform-req"],
  },
  dotnet: {
    subs: { "add package": ["."], "add reference": ["."], "remove package": ["."], "remove reference": ["."], restore: ["obj"] },
    destSubs: ["tool install"], dest: ["tool-path", "packages"], fileBase: ["project"],
    values: ["version", "source", "framework", "runtime", "configfile", "output", "verbosity", "property", "package-directory", "tool-manifest", "name", "artifacts-path", "configuration", "arch", "os", "runtime-identifier"],
    valueShort: "vsfro", global: ["global"], globalShort: "g",
  },
  nuget: {
    subs: { restore: ["."], install: ["."] },
    dest: ["packagesdirectory", "outputdirectory", "solutiondirectory"],
    values: ["source", "configfile", "version", "framework", "verbosity", "fallbacksource", "dependencyversion", "msbuildpath", "msbuildversion", "restoregraphfilepath", "project2projecttimeout"],
  },
};
PACKAGES.yarnpkg = PACKAGES.yarn!;
PACKAGES.bundler = PACKAGES.bundle!;
PACKAGES.mamba = PACKAGES.conda!;
PACKAGES.micromamba = PACKAGES.conda!;

/** Long options that take no value, so an abbreviation of a value option is only read when it names one thing. */
const PACKAGE_FLAGS = ["dry-run", "dryrun", "help", "verbose", "quiet", "frozen-lockfile", "lockfile-only", "package-lock-only", "no-save", "ignore-scripts", "prod", "production", "dev", "exact", "latest", "recursive", "offline", "force", "immutable", "frozen", "fix"];

/** The files a package-manager command writes, resolved where it runs; read-only, global and dry-run forms write none here. */
function packageWrites(words: string[], dir: string): string[] {
  let [verb, ...rest] = words;
  verb = (verb ?? "").replace(/\.(?:exe|cmd|bat|ps1)$/i, "");
  if (verb === "corepack" && rest[0] && Object.hasOwn(PACKAGES, rest[0])) { verb = rest[0]; rest = rest.slice(1); }
  if (/^python(?:\d+(?:\.\d+)?)?$/.test(verb) || verb === "py") {
    if (rest[0] !== "-m" || !/^pip(?:\d+(?:\.\d+)?)?$/.test(rest[1] ?? "")) return [];
    verb = "pip"; rest = rest.slice(2);
  }
  if (/^pip(?:\d+(?:\.\d+)?)?$/.test(verb)) verb = "pip";
  const tool = Object.hasOwn(PACKAGES, verb) ? PACKAGES[verb]! : undefined;
  if (!tool) return [];
  const long = new Map<string, "base" | "fileBase" | "dest" | "fileDest" | "value" | "global" | "flag">();
  for (const name of tool.base ?? []) long.set(name, "base");
  for (const name of tool.fileBase ?? []) long.set(name, "fileBase");
  for (const name of tool.dest ?? []) long.set(name, "dest");
  for (const name of tool.fileDest ?? []) long.set(name, "fileDest");
  for (const name of tool.values ?? []) if (!long.has(name)) long.set(name, "value");
  for (const name of tool.global ?? []) long.set(name, "global");
  for (const name of PACKAGE_FLAGS) if (!long.has(name)) long.set(name, "flag");
  const resolveLong = (name: string) => {
    if (long.has(name)) return name;
    const hits = [...long.keys()].filter((known) => known.startsWith(name));
    return hits.length === 1 ? hits[0]! : name;
  };
  let base = dir, explicitBase = false, fileDest: string | undefined;
  const dests: string[] = [];
  let dry = false, global = false, noSave = false, lockOnly = false, auditFix = false, pythonEnv: string | undefined;
  const operands: string[] = [];
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { operands.push(...rest.slice(at + 1)); break; }
    if (!word.startsWith("-") || word === "-") { operands.push(word); continue; }
    // A single-dash word is a long option only when its name (or a unique abbreviation of it) is a known one
    // (`-PackagesDirectory`, `-working-dir=gen`); a hyphenated attached short value (`-ttest-traces`, `-Cgen-app`)
    // must fall through to the short-cluster parser, or its destination is never recorded.
    const singleDash = /^-[A-Za-z][A-Za-z-]*(?:=.*)?$/s.test(word) ? word.slice(1).split("=")[0]!.toLowerCase() : undefined;
    const resolved = singleDash === undefined ? undefined : resolveLong(singleDash);
    // An abbreviation needs three letters, or a short cluster (`-n gen/bin`, `-i gen/gems`) reads as one.
    const longWord = /^--/.test(word) || (singleDash !== undefined && (long.has(singleDash) || (singleDash.length >= 3 && resolved !== singleDash && long.has(resolved!))));
    if (longWord) {
      const [raw, attached] = word.replace(/^-+/, "").split(/=(.*)/s, 2) as [string, string?];
      const name = resolveLong(raw.toLowerCase());
      const kind = long.get(name);
      const value = attached ?? (kind && kind !== "flag" && kind !== "global" ? rest[++at] : undefined);
      if (name === "dry-run" || name === "dryrun") dry = attached !== "false";
      else if (name === "help" || (name === "version" && kind === "flag")) return [];
      else if (name === "no-save") noSave = attached !== "false";
      else if (name === "lockfile-only" || name === "package-lock-only") lockOnly = attached !== "false";
      else if (name === "fix") auditFix = attached !== "false";
      else if (kind === "base" && value) { base = path.resolve(dir, value); explicitBase = true; }
      else if (kind === "fileBase" && value) { base = path.resolve(dir, path.dirname(value)); explicitBase = true; }
      else if (kind === "dest" && value) dests.push(path.resolve(dir, value));
      else if (kind === "fileDest" && value) fileDest = path.resolve(dir, value);
      else if (kind === "global") global = attached !== "false";
      else if (name === "python" && value && verb === "uv") pythonEnv = path.resolve(dir, path.dirname(path.dirname(value)));
      continue;
    }
    const cluster = word.slice(1);
    for (let i = 0; i < cluster.length; i++) {
      const letter = cluster[i]!;
      const kind = tool.baseShort?.includes(letter) ? "base" : tool.destShort?.includes(letter) ? "dest" : tool.fileDestShort?.includes(letter) ? "fileDest" : tool.valueShort?.includes(letter) ? "value" : undefined;
      if (tool.globalShort?.includes(letter)) global = true;
      if (letter === "h") return [];
      if (!kind) continue;
      const value = cluster.slice(i + 1).replace(/^=/, "") || rest[++at];
      if (kind === "base" && value) { base = path.resolve(dir, value); explicitBase = true; }
      else if (kind === "dest" && value) dests.push(path.resolve(dir, value));
      else if (kind === "fileDest" && value) fileDest = path.resolve(dir, value);
      break;
    }
  }
  if (dry || !operands.length) return [];
  const uniqueDests = [...new Set(dests)];
  if (operands[0] === "global") return uniqueDests.length ? uniqueDests : explicitBase ? [base] : [];
  const pair = operands.slice(0, 2).join(" ");
  if (fileDest && ((verb === "uv" && pair === "pip compile") || (verb === "poetry" && operands[0] === "export"))) return [fileDest];
  if (tool.destSubs?.includes(pair) || tool.destSubs?.includes(operands[0]!)) return uniqueDests;
  // `npm create vite@latest gen/app` (and the `npm init <starter>` alias) scaffolds the directory named after
  // the starter, or the project directory itself when none is named.
  if (["npm", "pnpm", "yarn", "bun"].includes(verb) && (operands[0] === "create" || (verb === "npm" && operands[0] === "init" && operands[1] !== undefined)))
    return [path.resolve(base, operands[2] ?? ".")];
  const operandSub = tool.operandSubs?.[operands[0]!];
  if (operandSub !== undefined) return [path.resolve(dir, operands[1] ?? operandSub)];
  if (verb === "uv" && pair === "pip install") {
    if (uniqueDests.length) return uniqueDests;
    if (global) return [];
    return [path.join(pythonEnv ?? base, ".venv")];
  }
  if (verb === "dotnet" && (operands[0] === "add" || operands[0] === "remove") && /\.(?:cs|fs|vb)proj$/i.test(operands[1] ?? "") && /^(?:package|reference)$/.test(operands[2] ?? "")) return [path.resolve(dir, operands[1]!)];
  if (verb === "dotnet" && operands[0] === "restore" && /\.(?:cs|fs|vb)proj$|\.sln$/i.test(operands[1] ?? "")) return [path.join(path.resolve(dir, path.dirname(operands[1]!)), "obj")];
  let files = tool.subs[pair] ?? tool.subs[operands[0]!];
  if (!files && operands[0] === "audit" && auditFix) files = tool.subs["audit fix"];
  if (!files) return [];
  if (verb === "nuget" && uniqueDests.length) return uniqueDests;
  if (global) return uniqueDests.length ? uniqueDests : explicitBase ? [base] : [];
  if (lockOnly) files = files.filter((file) => /lock/i.test(file));
  if (noSave) files = files.filter((file) => /^(?:node_modules|vendor|\.venv|obj)$/.test(file));
  return [...files.map((file) => path.join(base, file)), ...uniqueDests];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the files a package manager rewrites, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes.filter(Boolean).map((target) => path.resolve(dir, target)), ...(edits ? rest.filter((word) => !word.startsWith("-")).filter(Boolean).map((target) => path.resolve(dir, target)) : []), ...packageWrites(words, dir)];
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
