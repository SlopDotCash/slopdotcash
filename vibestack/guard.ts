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

/** One build command's arguments read as the tool reads them: operands and each option's values. */
interface BuildScan {
  operands: string[];
  options: Map<string, string[]>;
}

/**
 * Scan a build tool's arguments past its settings' values, so `webpack --mode production`,
 * `cargo build -p app` and `mvn -DskipTests package` write only what they name:
 * `--outDir=gen`, `--outDir gen` and `-dgen` all name the same setting, and `--` ends the options.
 * Tools that spell long options with one dash (`go build -tags netgo`, `javac -classpath lib`,
 * `xcodebuild -scheme App`) are read that way instead of as short clusters.
 */
function buildScan(args: string[], longValues: Set<string>, shortValues: string, singleDash = false): BuildScan {
  const operands: string[] = [], options = new Map<string, string[]>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || singleDash) {
      const body = word.slice(word.startsWith("--") ? 2 : 1);
      const eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      if (eq !== -1) record(name, body.slice(eq + 1));
      else if ((longValues.has(name) || (name.length === 1 && shortValues.includes(name))) && args[at + 1] !== undefined) record(name, args[++at]!);
      else record(name, "");
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if (!shortValues.includes(letter)) { record(letter, ""); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else if (args[at + 1] !== undefined) record(letter, args[++at]!);
      else record(letter, "");
      break;
    }
  }
  return { operands, options };
}

/** A segment's command with a delegating runner taken off its front: `pnpm exec vite build`, `uv run meson compile`, `bundle exec rake`. A package script (`pnpm run build`, `yarn build`) is not a build tool and stays as it is. */
function buildCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bunx)$/.test(verb)) {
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
    if (/^python[\d.]*$/.test(verb) && words[at + 1] === "-m" && words[at + 2] === "build") return ["pybuild", ...words.slice(at + 3)];
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** The last value an option was given, under any of its spellings. */
const buildOption = ({ options }: BuildScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean).at(-1);
/** Whether an option was given at all, under any of its spellings. */
const buildFlag = ({ options }: BuildScan, ...names: string[]) => names.some((name) => options.has(name));
/** An output name the guard can place: not stdout, a device, a URL, or a shell expansion it cannot resolve. */
const buildPlaced = (name: string | undefined): name is string =>
  !!name && name !== "-" && name !== "/dev/null" && name !== "/dev/stdout" && !name.includes("://") && !/[$`]/.test(name);
/** The placed names among some candidates, each under the directory it sits in. */
const buildUnder = (root: string | undefined, names: (string | undefined)[]) =>
  root === undefined || buildPlaced(root) ? names.filter(buildPlaced).map((name) => (root ? path.join(root, name) : name)) : [];
/** A source file's name without its directory or extension: `src/main.rs` is `main`. */
const buildStem = (file: string) => path.basename(file).replace(/\.[^.]+$/, "");

/**
 * One compiler, bundler or build tool: the subcommands that build (none when the bare command builds),
 * the directory or file a build writes by default, the options that move it, the project directory the
 * default sits in, and the options that take a value so their values are never read as operands.
 * A tool with no default writes only where an option names, as `esbuild` writes to stdout bare.
 */
interface BuildTool {
  build?: Set<string>;
  out?: string;
  fileLong?: string[];
  fileShort?: string;
  dirLong?: string[];
  dirShort?: string;
  /** The option that names the project directory the default output sits in. */
  rootLong?: string[];
  rootShort?: string;
  /** Whether a named file sits in a named directory (`webpack --output-path gen --output-filename app.js`). */
  joinFile?: boolean;
  /** Whether the operands themselves are rewritten (`postcss --replace`). */
  replaceFlag?: string;
  singleDash?: boolean;
  longValues: Set<string>;
  shortValues: string;
  stop: string[];
}

const BUILD_TOOLS: Record<string, BuildTool> = {
  vite: {
    build: new Set(["build"]), out: "dist", dirLong: ["outDir", "out-dir"],
    longValues: new Set(["outDir", "out-dir", "config", "mode", "base", "logLevel", "filter", "assetsDir", "target", "port", "host"]),
    shortValues: "cmlf", stop: ["help", "h", "version", "v"],
  },
  webpack: {
    out: "dist", dirLong: ["output-path"], fileLong: ["output-filename"], joinFile: true,
    longValues: new Set(["output-path", "output-filename", "config", "mode", "entry", "env", "devtool", "target", "name", "context", "output-public-path", "output-library", "output-chunk-filename", "output-asset-module-filename", "stats", "analyze", "progress", "watch-options-stdin"]),
    shortValues: "c", stop: ["help", "h", "version", "v"],
  },
  parcel: {
    build: new Set(["build", "watch"]), out: "dist", dirLong: ["dist-dir"],
    longValues: new Set(["dist-dir", "config", "cache-dir", "log-level", "target", "public-url", "port", "host", "detailed-report", "reporter"]),
    shortValues: "p", stop: ["help", "h", "version", "v"],
  },
  tsup: {
    out: "dist", dirLong: ["out-dir"], dirShort: "d",
    longValues: new Set(["out-dir", "format", "target", "entry", "config", "external", "noExternal", "platform", "global-name", "env", "define", "loader", "publicDir", "tsconfig", "shims", "banner", "footer"]),
    shortValues: "d", stop: ["help", "h", "version", "v"],
  },
  esbuild: {
    fileLong: ["outfile", "metafile"], dirLong: ["outdir"],
    longValues: new Set(["outfile", "outdir", "metafile", "format", "target", "platform", "external", "loader", "define", "alias", "entry-names", "chunk-names", "asset-names", "public-path", "log-level", "tsconfig", "packages", "main-fields", "conditions", "resolve-extensions", "banner", "footer"]),
    shortValues: "", stop: ["help", "h", "version"],
  },
  rollup: {
    fileLong: ["file"], fileShort: "o", dirLong: ["dir"], dirShort: "d",
    longValues: new Set(["file", "dir", "config", "format", "name", "external", "globals", "plugin", "context", "input", "indent", "sourcemapFile", "banner", "footer", "intro", "outro", "amd", "exports", "generatedCode", "namespaceToStringTag", "noConflict"]),
    shortValues: "odcfnp", stop: ["help", "h", "version", "v"],
  },
  babel: {
    fileLong: ["out-file"], fileShort: "o", dirLong: ["out-dir"], dirShort: "d",
    longValues: new Set(["out-file", "out-dir", "config-file", "presets", "plugins", "extensions", "ignore", "only", "source-maps", "source-root", "root", "root-mode", "env-name", "filename", "retain-lines", "compact", "minified", "comments", "copy-files", "include-dotfiles"]),
    shortValues: "odx", stop: ["help", "h", "version", "V"],
  },
  swc: {
    fileLong: ["out-file"], fileShort: "o", dirLong: ["out-dir"], dirShort: "d",
    longValues: new Set(["out-file", "out-dir", "config-file", "extensions", "ignore", "only", "source-maps", "copy-files", "include-dotfiles", "log-watch-compilation", "strip-leading-paths"]),
    shortValues: "od", stop: ["help", "h", "version", "V"],
  },
  tailwindcss: {
    fileLong: ["output"], fileShort: "o",
    longValues: new Set(["output", "input", "content", "config", "postcss"]),
    shortValues: "ioc", stop: ["help", "h"],
  },
  postcss: {
    fileLong: ["output"], fileShort: "o", dirLong: ["dir"], dirShort: "d", replaceFlag: "replace",
    longValues: new Set(["output", "dir", "config", "use", "parser", "syntax", "stringifier", "ext", "base", "env"]),
    shortValues: "oducx", stop: ["help", "h", "version", "v"],
  },
  lightningcss: {
    fileLong: ["output"], fileShort: "o",
    longValues: new Set(["output", "targets"]),
    shortValues: "o", stop: ["help", "h", "version", "V"],
  },
  ng: {
    build: new Set(["build"]), out: "dist", dirLong: ["output-path"],
    longValues: new Set(["output-path", "configuration", "project", "base-href", "deploy-url", "optimization", "source-map", "named-chunks", "vendor-chunk", "common-chunk", "output-hashing", "progress", "stats-json", "subresource-integrity", "service-worker", "index", "i18n-file", "i18n-format"]),
    shortValues: "c", stop: ["help", "h", "version"],
  },
  swift: {
    build: new Set(["build", "test", "run"]), out: ".build", dirLong: ["build-path", "scratch-path"],
    rootLong: ["package-path"],
    longValues: new Set(["build-path", "scratch-path", "package-path", "configuration", "arch", "sdk", "toolchain", "triple", "destination", "sanitize", "jobs", "product", "target", "filter", "skip-build", "enable-test-discovery", "disable-automatic-resolution", "manifest-cache", "cache-path", "config-path"]),
    shortValues: "cj", stop: ["help", "h", "version"],
  },
  dotnet: {
    build: new Set(["build", "publish", "pack", "test"]), out: "bin", dirLong: ["output"], dirShort: "o",
    longValues: new Set(["output", "configuration", "framework", "runtime", "project", "verbosity", "source", "arch", "os", "use-current-runtime", "property", "p", "ignore-failed-sources", "artifacts-path", "version-suffix", "include-symbols", "include-source"]),
    shortValues: "cfrov", stop: ["help", "h", "version", "info", "list-sdks", "list-runtimes"],
  },
  sbt: {
    build: new Set(["compile", "package", "test", "run", "assembly", "testOnly", "publishLocal"]), out: "target",
    longValues: new Set(["sbt-dir", "sbt-boot", "ivy", "sbt-version", "scala-version", "scala-home", "java-home", "mem", "client", "jvm-debug", "debug-inc", "global-base"]),
    shortValues: "", stop: ["help", "h", "version", "v", "clean", "about", "projects", "tasks", "settings"],
  },
  mix: {
    build: new Set(["compile", "test", "escript.build", "release", "deps.compile"]), out: "_build",
    longValues: new Set(["warnings-as-errors", "long-compilation-threshold", "no-prune-code-paths", "all-warnings", "return-errors", "overwrite", "path", "name", "include-erts", "strip-beams", "runtime-config", "cookie"]),
    shortValues: "", stop: ["help", "h", "version", "v", "clean", "format", "deps.get", "local.hex"],
  },
  rebar3: {
    build: new Set(["compile", "escriptize", "release", "ct", "eunit"]), out: "_build",
    longValues: new Set(["as", "dir", "output-dir", "relname", "relvsn", "log", "suite", "case", "group", "readable", "name", "sname", "setcookie", "config", "sys-config", "vm-args", "overlay-vars", "dev-mode"]),
    shortValues: "", stop: ["help", "h", "version", "clean", "tree", "plugins", "report"],
  },
  stack: {
    build: new Set(["build", "test", "bench", "install", "run"]), out: ".stack-work", dirLong: ["work-dir"],
    longValues: new Set(["work-dir", "stack-yaml", "compiler", "arch", "os", "resolver", "snapshot", "system-ghc", "install-ghc", "skip-ghc-check", "jobs", "ghc-options", "haddock", "flag", "extra-include-dirs", "extra-lib-dirs", "custom-preprocessor-extensions", "local-bin-path", "copy-bins"]),
    shortValues: "j", stop: ["help", "h", "version", "clean", "purge", "path", "ls", "list", "query", "ide", "unpack", "templates", "new", "init", "setup", "upgrade", "exec", "ghc", "runghc", "runhaskell", "repl", "ghci", "script", "eval", "dot", "sdist", "upload", "hpc", "config"],
  },
  cabal: {
    build: new Set(["build", "test", "bench", "run", "install", "haddock", "sdist"]), out: "dist-newstyle", dirLong: ["builddir"],
    longValues: new Set(["builddir", "project-file", "project-dir", "config-file", "with-compiler", "with-hc-pkg", "with-haddock", "with-ghc", "ghc-options", "ghc-prof-options", "ghc-shared-options", "jobs", "max-backjumps", "reorder-goals", "count-conflicts", "fine-grained-conflicts", "minimize-conflict-set", "independent-goals", "prefer-oldest", "prefer-version", "constraint", "preference"]),
    shortValues: "jv", stop: ["help", "h", "version", "V", "clean", "list", "info", "fetch", "get", "unpack", "check", "outdated", "user-config", "gen-bounds", "path", "v2-clean", "v1-clean", "new-clean", "configure", "v2-configure", "new-configure", "update", "v2-update", "new-update", "freeze", "v2-freeze", "new-freeze", "repl", "v2-repl", "new-repl", "exec", "v2-exec", "new-exec", "run", "v2-run", "new-run"],
  },
  bazel: {
    build: new Set(["build", "test", "run", "coverage", "mobile-install"]), out: "bazel-out",
    longValues: new Set(["output_base", "output_user_root", "workspace_directory", "config", "compilation_mode", "define", "copt", "linkopt", "features", "jobs", "local_cpu_resources", "local_ram_resources", "host_platform", "platforms", "target_pattern_file", "build_tag_filters", "test_tag_filters", "test_filter", "test_timeout", "test_output", "test_summary", "test_arg"]),
    shortValues: "jck", stop: ["help", "version", "clean", "query", "cquery", "aquery", "info", "fetch", "sync", "shutdown", "version", "help", "analyze-profile", "canonicalize-flags", "dump", "help", "info", "license", "print_action", "query", "shutdown", "sync", "vendor", "version"],
  },
  buck2: {
    build: new Set(["build", "test", "run", "bxl"]), out: "buck-out",
    longValues: new Set(["modifier", "target-platforms", "config", "config-file", "isolation-dir", "project"]),
    shortValues: "c", stop: ["help", "h", "version", "clean", "kill", "status", "audit", "uquery", "cquery", "targets", "build", "test", "run", "bxl"],
  },
  ninja: {
    out: ".", dirShort: "C",
    longValues: new Set(["load-average", "jobs", "file", "directory", "tool", "warning"]),
    shortValues: "Cjlkdfw", stop: ["t", "n", "version", "h"],
  },
  qmake: {
    out: ".", fileShort: "o",
    longValues: new Set(["makefile", "project", "spec", "config", "after", "before", "cache", "d", "tp", "t"]),
    shortValues: "o", stop: ["v", "query", "help", "version", "set", "unset"],
  },
  configure: {
    out: ".",
    longValues: new Set(["prefix", "exec-prefix", "bindir", "sbindir", "libexecdir", "sysconfdir", "sharedstatedir", "localstatedir", "runstatedir", "libdir", "includedir", "oldincludedir", "datarootdir", "datadir", "infodir", "localedir", "mandir", "docdir", "htmldir", "dvidir", "pdfdir", "psdir"]),
    shortValues: "", stop: ["help", "h", "version", "V"],
  },
  pybuild: {
    out: "dist", dirLong: ["outdir"], dirShort: "o",
    longValues: new Set(["outdir", "installer", "config-setting"]),
    shortValues: "oC", stop: ["help", "h", "version"],
  },
  xcodebuild: {
    dirLong: ["derivedDataPath", "archivePath", "exportPath"], singleDash: true,
    longValues: new Set(["derivedDataPath", "archivePath", "exportPath", "exportOptionsPlist", "scheme", "project", "workspace", "configuration", "sdk", "destination", "toolchain", "arch", "jobs", "maximum-concurrent-test-simulator-destinations", "maximum-concurrent-test-device-destinations", "testPlan", "only-testing", "skip-testing", "test-iterations", "retry-tests-on-failure"]),
    shortValues: "", stop: ["list", "showsdks", "showdestinations", "showBuildSettings", "version", "help", "usage", "license", "checkFirstLaunchStatus", "runFirstLaunch", "downloadComponent", "downloadAllComponents", "deleteComponent", "import", "exportLocalizations", "importLocalizations", "create-xcframework", "resolvePackageDependencies", "showBuildSettings", "showsdks", "showdestinations", "list", "version", "help"],
  },
  kotlinc: {
    dirShort: "d", singleDash: true,
    longValues: new Set(["d", "classpath", "cp", "module-name", "jvm-target", "language-version", "api-version", "script-templates", "plugin", "opt-in", "kotlin-home", "jdk-home", "jvm-default", "Xuse-14-inline-classes-mangling", "Xallow-unstable-dependencies", "Xallow-kotlin-package", "Xallow-no-source-files", "Xallow-result-return-type"]),
    shortValues: "d", stop: ["help", "h", "version"],
  },
  scalac: {
    dirShort: "d", singleDash: true,
    longValues: new Set(["d", "classpath", "cp", "encoding", "release", "sourcepath", "bootclasspath", "extdirs", "java-home", "target", "unchecked", "Xlint", "Ywarn-unused", "Ywarn-dead-code", "Ywarn-numeric-widen"]),
    shortValues: "d", stop: ["help", "h", "version", "V"],
  },
  swiftc: {
    fileShort: "o", singleDash: true,
    longValues: new Set(["o", "module-name", "sdk", "target", "emit-module-path", "emit-objc-header-path", "emit-module-interface-path", "emit-private-module-interface-path", "emit-package-module-interface-path", "emit-dependencies-path", "emit-reference-dependencies-path", "emit-serialized-diagnostics-path", "emit-tbd-path", "emit-abi-descriptor-path", "emit-api-descriptor-path", "emit-const-values-path", "emit-symbol-graph-dir", "emit-doc-path", "emit-swiftinterface-path", "emit-private-swiftinterface-path", "emit-package-swiftinterface-path", "emit-module-doc-path"]),
    shortValues: "o", stop: ["help", "h", "version", "print-target-info", "print-target-triple", "print-target-variant", "print-target-variant-triple", "print-target-variant-sdk-version", "print-target-variant-sdk-name", "print-target-variant-sdk-path", "print-target-variant-sdk-platform", "print-target-variant-sdk-version", "print-target-variant-sdk-name", "print-target-variant-sdk-path", "print-target-variant-sdk-platform"],
  },
};

/** The files one tabled build tool writes, as targets relative to where it runs. */
function buildTableWrites(verb: string, args: string[]): string[] {
  const row = Object.hasOwn(BUILD_TOOLS, verb) ? BUILD_TOOLS[verb]! : undefined;
  if (!row) return [];
  const scan = buildScan(args, row.longValues, row.shortValues, row.singleDash);
  if (buildFlag(scan, ...row.stop, "dry-run")) return [];
  if (row.build) {
    const sub = scan.operands.find((word) => !word.startsWith("+"));
    if (sub === undefined || !row.build.has(sub)) return [];
  }
  if (row.replaceFlag && buildFlag(scan, row.replaceFlag)) return scan.operands.filter(buildPlaced);
  const base = buildOption(scan, "output_base", "isolation-dir");
  if (base !== undefined) return buildPlaced(base) ? [base] : [];
  const files = [...(row.fileLong ?? []), ...(row.fileShort ? [row.fileShort] : [])]
    .flatMap((name) => scan.options.get(name) ?? []);
  const dirs = [...(row.dirLong ?? []), ...(row.dirShort ? [row.dirShort] : [])]
    .flatMap((name) => scan.options.get(name) ?? []);
  if (files.length || dirs.length) {
    if (row.joinFile && files.length && dirs.length) return buildUnder(dirs.at(-1), [files.at(-1)]);
    return [...dirs, ...files].filter(buildPlaced);
  }
  if (!row.out) return [];
  const root = buildOption(scan, ...(row.rootLong ?? []), ...(row.rootShort ? [row.rootShort] : []));
  return buildUnder(root, [row.out]);
}

/** The file a C-family compiler writes: `a.out` linked, each source's object or assembly beside the command, a named `-o`, and any `-MF` dependency file. */
function buildCWrites(args: string[]): string[] {
  const extra: string[] = [], kept: string[] = [];
  const pairValues = new Set(["-include", "-imacros", "-isystem", "-iquote", "-idirafter", "-iprefix", "-iwithprefix", "-iwithprefixbefore", "-isysroot", "--sysroot", "-Xlinker", "-Xcompiler", "-Xassembler", "-Xpreprocessor", "-specs", "-MF", "-MT", "-MQ"]);
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (pairValues.has(word)) {
      if (word === "-MF" && buildPlaced(args[at + 1])) extra.push(args[at + 1]!);
      at++;
      continue;
    }
    if (word.startsWith("-MF") && word.length > 3) { if (buildPlaced(word.slice(3))) extra.push(word.slice(3)); continue; }
    if (/^-(?:std|march|mtune|mcpu|mfpu|mfloat-abi|mabi|target|arch|stdlib|rtlib|unwindlib|gcc-toolchain|sysroot|isysroot|imultiarch|imultilib|stdlib|fplugin|fplugin-arg|fdiagnostics|fmacro-prefix-map|ffile-prefix-map|fdebug-prefix-map|fprofile|fcoverage|fsanitize|fsanitize-recover|fsanitize-blacklist|fsanitize-ignorelist|fvisibility|fstack-protector|fstack-clash-protection|fcf-protection|fzero-call-used-regs|ftrivial-auto-var-init|fhardened|fpie|fpic|fPIC|fPIE|fstack-usage|fcallgraph-info|frecord-gcc-switches|fdebug-types-section|feliminate-dwarf2-dups|fmerge-debug-strings|fsection-anchors|fbranch-target-load-optimize|fbranch-target-load-optimize2|fbtr-bb-exclusive|fcheck-pointer-bounds|fchkp-check-incomplete-type|fchkp-check-read|fchkp-check-write|fchkp-first-field-has-own-bounds|fchkp-instrument-calls|fchkp-narrow-bounds|fchkp-narrow-to-innermost-array|fchkp-optimize|fchkp-store-bounds|fchkp-use-fast-string-functions|fchkp-use-nochk-string-functions|fchkp-use-static-bounds|fchkp-use-static-const-bounds|fchkp-use-wrappers)(?:=.*)?$/.test(word)) continue;
    kept.push(word);
  }
  const scan = buildScan(kept, new Set(["output", "sysroot", "target", "arch", "std", "march", "mtune", "mcpu", "mfpu", "mfloat-abi", "mabi", "mlittle-endian", "mbig-endian", "mthumb", "marm", "mno-thumb", "mno-arm"]), "oILlDUxABbV");
  if (args.some((word) => ["-fsyntax-only", "--help", "--version", "-dumpversion", "-dumpmachine"].includes(word)) || buildFlag(scan, "help", "version", "dumpversion", "dumpmachine", "print-prog-name", "print-file-name", "print-libgcc-file-name", "print-multi-directory", "print-multi-lib", "print-multi-os-directory", "print-sysroot", "print-sysroot-headers-suffix", "print-search-dirs", "E", "M", "MM")) return extra;
  const sources = scan.operands.filter((word) => /\.(?:c|cc|cpp|cxx|C|s|S|m|mm|o|a|so|dylib|dll|obj|lib)$/.test(word));
  if (!sources.length) return extra;
  const named = buildOption(scan, "o");
  if (named !== undefined) return [...extra, ...(buildPlaced(named) ? [named] : [])];
  if (buildFlag(scan, "c")) return [...extra, ...sources.filter((word) => !/\.(?:o|a|so|dylib|dll|obj|lib)$/.test(word)).map((word) => `${buildStem(word)}.o`)];
  if (buildFlag(scan, "S")) return [...extra, ...sources.map((word) => `${buildStem(word)}.s`)];
  return [...extra, "a.out"];
}

/** The file `rustc` writes: a named `-o` or `--out-dir`, else the input's stem, a library under its `lib` name. */
function buildRustWrites(args: string[]): string[] {
  const scan = buildScan(args, new Set(["out-dir", "crate-name", "crate-type", "edition", "emit", "extern", "cfg", "target", "sysroot", "remap-path-prefix", "error-format", "cap-lints", "codegen", "crate-version", "crate-attr", "deny", "allow"]), "oLlCAWDFZ");
  if (buildFlag(scan, "help", "h", "version", "V", "print")) return [];
  const input = scan.operands.find((word) => word.endsWith(".rs"));
  const named = buildOption(scan, "o");
  if (named !== undefined) return buildPlaced(named) ? [named] : [];
  const dir = buildOption(scan, "out-dir");
  const crate = buildOption(scan, "crate-name") ?? (input ? buildStem(input) : undefined);
  if (!crate || !buildPlaced(crate)) return dir && buildPlaced(dir) ? [dir] : [];
  const kind = buildOption(scan, "crate-type");
  const file = kind === "lib" || kind === "rlib" ? `lib${crate}.rlib` : kind === "staticlib" ? `lib${crate}.a` : crate;
  return buildUnder(dir, [file]);
}

/** The binary a `go build`, `go install` or `go test -c` writes: a named `-o`, else the package or file name. */
function buildGoWrites(args: string[], dir: string): string[] {
  const [sub, ...rest] = args;
  if (sub !== "build" && sub !== "install" && sub !== "test") return [];
  const scan = buildScan(rest, new Set(["o", "tags", "ldflags", "gcflags", "asmflags", "mod", "modfile", "overlay", "p", "coverpkg", "exec", "toolexec", "workfile", "C", "buildmode", "compiler", "gccgoflags", "installsuffix", "pkgdir", "run", "count", "timeout", "bench", "benchtime", "coverprofile", "cpuprofile", "memprofile", "outputdir", "fuzz", "shuffle", "parallel", "cpu"]), "opC", true);
  if (buildFlag(scan, "help", "h", "version")) return [];
  const named = buildOption(scan, "o");
  if (named !== undefined) return buildPlaced(named) ? [named] : [];
  const root = buildOption(scan, "C");
  const operand = scan.operands[0];
  if (scan.operands.length > 1 || operand?.includes("...")) return [];
  const name = operand === undefined || operand === "." || operand === "./"
    ? path.basename(root ? path.resolve(dir, root) : dir)
    : operand.endsWith(".go") ? buildStem(operand) : path.basename(operand.replace(/\/$/, ""));
  if (!buildPlaced(name)) return [];
  if (sub === "install") return [`~/go/bin/${name}`];
  if (sub === "test") return buildFlag(scan, "c") ? buildUnder(root, [`${name}.test`]) : [];
  return buildUnder(root, [name]);
}

/** The class files `javac` writes: its `-d`, `-s` and `-h` directories, else a `.class` beside each source. */
function buildJavaWrites(args: string[]): string[] {
  const scan = buildScan(args, new Set(["d", "s", "h", "cp", "classpath", "sourcepath", "encoding", "release", "source", "target", "bootclasspath", "extdirs", "endorseddirs", "processor", "processorpath", "module-path", "p", "module-source-path", "implicit"]), "dshp", true);
  if (buildFlag(scan, "help", "version", "X", "J")) return [];
  const dirs = ["d", "s", "h"].flatMap((name) => scan.options.get(name) ?? []).filter(buildPlaced);
  if (buildOption(scan, "d") !== undefined || dirs.length) return dirs;
  return scan.operands.filter((word) => word.endsWith(".java")).map((word) => word.replace(/\.java$/, ".class")).filter(buildPlaced);
}

/** The JavaScript `tsc` writes: a named `--outFile` or `--outDir`, else a `.js` beside each source, and declarations beside them. */
function buildTscWrites(args: string[]): string[] {
  const scan = buildScan(args, new Set(["outDir", "outFile", "project", "module", "target", "lib", "moduleResolution", "rootDir", "baseUrl", "declarationDir", "tsBuildInfoFile", "noEmitOnError", "noEmitHelpers", "importHelpers", "downlevelIteration", "isolatedModules"]), "p");
  if (buildFlag(scan, "help", "h", "version", "v", "noEmit", "showConfig", "listFiles", "listEmittedFiles", "explainFiles", "traceResolution", "diagnostics", "extendedDiagnostics", "generateCpuProfile", "generateTrace", "watch", "w")) {
    if (!buildFlag(scan, "watch", "w")) return [];
  }
  const outFile = buildOption(scan, "outFile");
  if (outFile !== undefined) return buildPlaced(outFile) ? [outFile] : [];
  const outDir = buildOption(scan, "outDir");
  const declarationDir = buildOption(scan, "declarationDir");
  if (outDir !== undefined || declarationDir !== undefined) return [outDir, declarationDir].filter(buildPlaced);
  if (buildFlag(scan, "project", "p", "build", "b")) return [];
  const sources = scan.operands.filter((word) => /\.[cm]?tsx?$/.test(word));
  const declarations = buildFlag(scan, "declaration", "d") || buildFlag(scan, "emitDeclarationOnly");
  return sources.flatMap((word) => {
    const js = word.replace(/\.[cm]?tsx?$/, ".js");
    return declarations ? [word.replace(/\.[cm]?tsx?$/, ".d.ts"), ...(buildFlag(scan, "emitDeclarationOnly") ? [] : [js])] : [js];
  }).filter(buildPlaced);
}

/** The stylesheet a `sass` or `lessc` pair writes: the second operand, or each `--update` target; one operand is stdout. */
function buildStyleWrites(verb: string, args: string[]): string[] {
  const scan = buildScan(args, new Set(["style", "load-path", "source-map-urls", "charset", "error-css", "stop-on-error", "quiet-deps", "no-color", "include-path", "rootpath", "global-var", "modify-var", "plugin"]), verb === "sass" ? "I" : "");
  if (buildFlag(scan, "help", "h", "version", "v")) return [];
  if (verb === "sass" && (buildFlag(scan, "update", "watch") || scan.operands.some((word) => word.includes(":")))) {
    return scan.operands.map((word) => word.split(":").at(-1)).filter(buildPlaced);
  }
  return scan.operands.length >= 2 && buildPlaced(scan.operands[1]) ? [scan.operands[1]!] : [];
}

/** The binary `deno compile` writes, or the file `deno bundle` writes as its second operand. */
function buildDenoWrites(args: string[]): string[] {
  const [sub, ...rest] = args;
  if (sub !== "compile" && sub !== "bundle") return [];
  const scan = buildScan(rest, new Set(["output", "target", "config", "lock", "cert", "unsafely-ignore-certificate-errors", "include", "exclude", "node-modules-dir"]), "o");
  if (buildFlag(scan, "help", "h", "version", "V")) return [];
  const named = buildOption(scan, "output", "o");
  if (named !== undefined) return buildPlaced(named) ? [named] : [];
  if (sub === "bundle") return scan.operands.length >= 2 && buildPlaced(scan.operands[1]) ? [scan.operands[1]!] : [];
  const entry = scan.operands[0];
  return entry && buildPlaced(entry) ? [buildStem(entry)] : [];
}

/** The bundle `bun build` writes: a named `--outfile` or `--outdir`, a `--compile` binary named for its entry; bare output is stdout. */
function buildBunWrites(args: string[]): string[] {
  if (args[0] !== "build") return [];
  const scan = buildScan(args.slice(1), new Set(["outfile", "outdir", "target", "format", "external", "define", "root", "public-path", "minify-whitespace", "minify-identifiers", "minify-syntax", "banner", "footer", "entry-naming", "chunk-naming", "asset-naming", "packages"]), "");
  if (buildFlag(scan, "help", "h", "version", "v")) return [];
  const named = [buildOption(scan, "outfile"), buildOption(scan, "outdir")].filter((name) => name !== undefined);
  if (named.length) return named.filter(buildPlaced);
  if (buildFlag(scan, "compile")) {
    const entry = scan.operands[0];
    return entry && buildPlaced(entry) ? [buildStem(entry)] : [];
  }
  return [];
}

/** The `target` directory a `cargo` build writes, or the `bin` an install writes; documentation is the generator family's. */
function buildCargoWrites(args: string[]): string[] {
  const scan = buildScan(args, new Set(["manifest-path", "target-dir", "target", "package", "features", "jobs", "config", "message-format", "root", "git", "path", "branch", "tag", "rev", "index", "registry", "token"]), "pjZ");
  if (buildFlag(scan, "help", "h", "version", "V")) return [];
  const sub = scan.operands.find((word) => !word.startsWith("+"));
  if (sub === "install") {
    const root = buildOption(scan, "root");
    return root !== undefined ? buildUnder(root, ["bin"]) : ["~/.cargo/bin"];
  }
  if (!sub || !new Set(["build", "check", "test", "clippy", "run", "bench", "b", "c", "t", "r"]).has(sub)) return [];
  const targetDir = buildOption(scan, "target-dir");
  if (targetDir !== undefined) return buildPlaced(targetDir) ? [targetDir] : [];
  const manifest = buildOption(scan, "manifest-path");
  const root = manifest ? path.dirname(manifest) : undefined;
  return buildUnder(root === "." ? undefined : root, ["target"]);
}

/** The `build` directory a Gradle lifecycle task writes, under its project directory. */
function buildGradleWrites(args: string[]): string[] {
  const scan = buildScan(args, new Set(["project-dir", "build-file", "settings-file", "gradle-user-home", "init-script", "exclude-task", "project-prop", "system-prop", "max-workers"]), "pbcgIxDP");
  if (buildFlag(scan, "help", "h", "version", "v", "dry-run", "m")) return [];
  const writing = new Set(["build", "assemble", "check", "test", "jar", "war", "ear", "bootJar", "bootWar", "classes", "testClasses", "compileJava", "compileKotlin", "compileGroovy", "compileScala", "processResources", "distZip", "distTar", "shadowJar", "publish", "publishToMavenLocal", "run", "bootRun"]);
  const tasks = scan.operands.map((word) => word.split(":").at(-1)!);
  if (!tasks.some((task) => writing.has(task))) return [];
  const project = buildOption(scan, "project-dir", "p");
  const buildFile = buildOption(scan, "build-file", "b");
  const root = project ?? (buildFile ? path.dirname(buildFile) : undefined);
  return buildUnder(root === "." ? undefined : root, ["build"]);
}

/** The `target` directory a Maven phase or compiler goal writes, under its POM's directory, and any `-l` log file. */
function buildMavenWrites(args: string[]): string[] {
  const scan = buildScan(args, new Set(["file", "settings", "global-settings", "toolchains", "projects", "threads", "log-file", "activate-profiles", "encrypt-master-password", "encrypt-password"]), "fstlPTl", true);
  if (buildFlag(scan, "help", "h", "version", "v")) return [];
  const writing = new Set(["validate", "initialize", "generate-sources", "process-sources", "generate-resources", "process-resources", "compile", "process-classes", "generate-test-sources", "process-test-sources", "generate-test-resources", "process-test-resources", "test-compile", "process-test-classes", "test", "prepare-package", "package", "pre-integration-test", "integration-test", "post-integration-test", "verify", "install", "deploy", "site", "compiler:compile", "jar:jar", "war:war", "spring-boot:repackage"]);
  const log = buildOption(scan, "log-file", "l");
  const extra = log && buildPlaced(log) ? [log] : [];
  if (!scan.operands.some((word) => writing.has(word))) return extra;
  const pom = buildOption(scan, "file", "f");
  const root = pom ? path.dirname(pom) : undefined;
  return [...extra, ...buildUnder(root === "." ? undefined : root, ["target"])];
}

/** The build directory a `cmake` configure or `--build` writes, or an install's prefix (`/usr/local` unless `--prefix` names another). */
function buildCmakeWrites(args: string[]): string[] {
  if (args.includes("--help") || args.includes("--version") || args.includes("-h")) return [];
  const buildAt = args.indexOf("--build");
  if (buildAt !== -1) {
    const dir = args[buildAt + 1];
    return dir && buildPlaced(dir) ? [dir] : [];
  }
  const installAt = args.indexOf("--install");
  if (installAt !== -1) {
    const prefixAt = args.findIndex((word) => word === "--prefix" || word.startsWith("--prefix="));
    const prefix = prefixAt === -1 ? undefined : args[prefixAt]!.includes("=") ? args[prefixAt]!.split("=").at(-1) : args[prefixAt + 1];
    if (prefixAt === -1) return ["/usr/local"];
    return prefix && buildPlaced(prefix) ? [prefix] : [];
  }
  const scan = buildScan(args, new Set(["S", "B", "G", "T", "A", "C", "D", "U", "preset", "toolchain", "install-prefix", "graphviz", "system-information", "find-package", "debug-output", "debug-find", "debug-find-pkg", "debug-find-var", "warn-uninitialized", "warn-unused-vars", "no-warn-unused-cli", "check-system-vars"]), "SBGTACDU");
  if (buildFlag(scan, "list-presets", "find-package", "system-information", "E")) return [];
  const dir = buildOption(scan, "B");
  if (dir !== undefined) return buildPlaced(dir) ? [dir] : [];
  if (buildFlag(scan, "preset")) return [];
  return scan.operands.length || buildFlag(scan, "S") ? ["."] : [];
}

/** The build directory a `meson setup` creates or a `meson compile`/`test` writes in (the current directory without `-C`, as with `ninja`), or an install's destdir (`/usr/local` unless `--destdir` stages it elsewhere). */
function buildMesonWrites(args: string[]): string[] {
  const [sub, ...rest] = args;
  if (sub !== "setup" && sub !== "compile" && sub !== "test" && sub !== "install") return [];
  const scan = buildScan(rest, new Set(["destdir", "prefix", "libdir", "bindir", "datadir", "includedir", "mandir", "infodir", "localedir", "sysconfdir", "localstatedir", "sharedstatedir", "buildtype", "backend", "default-library", "wrap-mode", "unity", "optimization", "strip", "b_lto", "b_pie", "b_staticpic"]), "CDj");
  if (buildFlag(scan, "help", "h", "version", "list")) return [];
  if (sub === "setup") {
    const dir = scan.operands[0];
    return dir && buildPlaced(dir) ? [dir] : [];
  }
  if (sub === "install") {
    const dest = buildOption(scan, "destdir");
    if (dest !== undefined) return buildPlaced(dest) ? [dest] : [];
    return ["/usr/local"];
  }
  const dir = buildOption(scan, "C");
  if (dir !== undefined) return buildPlaced(dir) ? [dir] : [];
  return ["."];
}

/** The `zig-out` a `zig build` writes, or the binary a `zig build-exe` and its kin write. */
function buildZigWrites(args: string[]): string[] {
  const [sub, ...rest] = args;
  if (sub === "cc" || sub === "c++") return buildCWrites(rest);
  const scan = buildScan(rest, new Set(["prefix", "name", "target", "library", "library-path", "include", "framework", "mod", "dep", "main-pkg-path", "libc", "libc-include-dir", "libc-lib-dir", "libc-static-lib-dir", "libc-crt-dir", "libc-glibc-dir", "libc-musl-dir", "libc-mingw-dir", "libc-wasi-dir", "libc-emscripten-dir"]), "pLlI");
  if (buildFlag(scan, "help", "h", "version")) return [];
  if (sub === "build") {
    const prefix = buildOption(scan, "prefix", "p");
    return prefix !== undefined ? buildPlaced(prefix) ? [prefix] : [] : ["zig-out"];
  }
  if (sub !== "build-exe" && sub !== "build-lib" && sub !== "build-obj") return [];
  const emit = args.find((word) => word.startsWith("-femit-bin=") || word.startsWith("-femit-lib=") || word.startsWith("-femit-obj="));
  if (emit) {
    const named = emit.split("=").at(-1);
    return named && buildPlaced(named) ? [named] : [];
  }
  const named = buildOption(scan, "name");
  if (named !== undefined) return buildPlaced(named) ? [named] : [];
  const entry = scan.operands.find((word) => word.endsWith(".zig"));
  return entry && buildPlaced(entry) ? [buildStem(entry)] : [];
}

/** The files one compiler, bundler or build-tool segment writes, as targets relative to where it runs. */
function buildWrites(words: string[], dir: string): string[] {
  const [verb, ...args] = buildCommand(words);
  if (!verb) return [];
  if (/^(?:gcc|g\+\+|cc|c\+\+|clang|clang\+\+|tcc)$/.test(verb)) return buildCWrites(args);
  if (verb === "rustc") return buildRustWrites(args);
  if (verb === "go") return buildGoWrites(args, dir);
  if (verb === "javac") return buildJavaWrites(args);
  if (verb === "tsc") return buildTscWrites(args);
  if (verb === "sass" || verb === "lessc") return buildStyleWrites(verb, args);
  if (verb === "deno") return buildDenoWrites(args);
  if (verb === "bun") return buildBunWrites(args);
  if (verb === "cargo") return buildCargoWrites(args);
  if (verb === "gradle" || verb === "gradlew") return buildGradleWrites(args);
  if (verb === "mvn" || verb === "mvnw") return buildMavenWrites(args);
  if (verb === "cmake") return buildCmakeWrites(args);
  if (verb === "meson") return buildMesonWrites(args);
  if (verb === "zig") return buildZigWrites(args);
  return buildTableWrites(verb, args);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the output a compiler, bundler or build tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...buildWrites(words, dir)]
      .filter(Boolean).map((target) => path.resolve(dir, target.replace(/^~(?=$|\/)/, os.homedir())));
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
