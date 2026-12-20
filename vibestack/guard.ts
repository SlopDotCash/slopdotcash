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

/** One site or documentation generator command's arguments read as the tool reads them: operands and each option's values. */
interface SiteScan {
  operands: string[];
  options: Map<string, string[]>;
}

/**
 * Scan a generator's arguments past its settings' values, so `hugo --baseURL https://x.test/gen/`,
 * `mkdocs build -f docs/mkdocs.yml` and `asciidoctor -a toc guide.adoc` write only what they name:
 * `--destination=gen`, `--destination gen` and `-dgen` all name the same setting, and `--` ends the options.
 * A setting that takes two values (`javadoc -group NAME PACKAGES`) swallows both.
 */
function siteScan(args: string[], longValues: Set<string>, shortValues: string, pairValues = new Set<string>()): SiteScan {
  const operands: string[] = [], options = new Map<string, string[]>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) record(name, word.slice(eq + 1));
      else if (longValues.has(name) && args[at + 1] !== undefined) record(name, args[++at]!);
      else record(name, "");
      if (pairValues.has(name) && args[at + 1] !== undefined) record(name, args[++at]!);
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

/** A segment's command with a delegating runner taken off its front: `pnpm exec hugo …`, `uv run mkdocs …`, `bundle exec jekyll …`, `python3 -m mkdocs …`. */
function siteCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
      for (at++; words[at]?.startsWith("-"); at++) if (RUNNER_VALUES.has(words[at]!)) at++;
      if (/^(?:exec|dlx|run|run-script|x)$/.test(words[at] ?? "")) at++;
      continue;
    }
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
    if (/^python[\d.]*$/.test(verb) && words[at + 1] === "-m" && /^(?:mkdocs|sphinx|pelican|pdoc)$/.test(words[at + 2] ?? "")) {
      const module = words[at + 2] === "sphinx" ? "sphinx-build" : words[at + 2]!;
      return [module, ...words.slice(at + 3)];
    }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** The last value an option was given, under any of its spellings. */
const siteOption = ({ options }: SiteScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean).at(-1);
/** Whether an option was given at all, under any of its spellings. */
const siteFlag = ({ options }: SiteScan, ...names: string[]) => names.some((name) => options.has(name));
/** An output name the guard can place: not stdout, and not a shell expansion it cannot resolve. */
const sitePlaced = (name: string | undefined): name is string => !!name && name !== "-" && !/[$`]/.test(name);

/**
 * One site or documentation generator: the subcommands that build (none when the bare command builds, and a
 * serve command only where serving writes the site to disk), the directory a build writes by default, the
 * options that move it, and the options that take a value so their values are never read as operands.
 */
interface SiteTool {
  build?: Set<string>;
  out?: string;
  outLong?: string[];
  outShort?: string;
  /** The operand that names the project directory the default output sits in. */
  rootOperand?: number;
  /** The option that names the project directory the default output sits in. */
  rootLong?: string[];
  rootShort?: string;
  longValues: Set<string>;
  shortValues: string;
  help: string[];
}

const SITE_TOOLS: Record<string, SiteTool> = {
  hugo: {
    out: "public", outLong: ["destination"], outShort: "d", rootLong: ["source"], rootShort: "s",
    longValues: new Set(["destination", "source", "config", "configDir", "environment", "baseURL", "theme", "themesDir", "layoutDir", "contentDir", "dataDir", "staticDir", "archetypeDir", "assetDir", "cacheDir", "logFile", "port", "bind", "renderSegments", "clock"]),
    shortValues: "dscebtlw", help: ["help", "h"],
  },
  jekyll: {
    build: new Set(["build", "b", "serve", "s"]), out: "_site", outLong: ["destination"], outShort: "d",
    longValues: new Set(["destination", "source", "config", "layouts", "plugins", "port", "host", "baseurl", "limit_posts", "show-dir-listing", "ssl-cert", "ssl-key"]),
    shortValues: "dspH", help: ["help", "h", "version", "v"],
  },
  mkdocs: {
    build: new Set(["build", "gh-deploy"]), out: "site", outLong: ["site-dir"], outShort: "d",
    longValues: new Set(["site-dir", "config-file", "theme", "theme-dir", "dev-addr", "remote-branch", "remote-name", "message"]),
    shortValues: "dfa", help: ["help", "h", "version", "V"],
  },
  docusaurus: {
    build: new Set(["build"]), out: "build", outLong: ["out-dir"], rootOperand: 0,
    longValues: new Set(["out-dir", "config", "locale", "port", "host"]),
    shortValues: "pH", help: ["help", "h", "version", "V"],
  },
  astro: {
    build: new Set(["build"]), out: "dist", outLong: ["outDir"], rootLong: ["root"],
    longValues: new Set(["outDir", "root", "config", "port", "host", "mode", "site", "base", "adapter"]),
    shortValues: "", help: ["help", "h", "version", "v"],
  },
  vitepress: {
    build: new Set(["build"]), out: ".vitepress/dist", outLong: ["outDir"], rootOperand: 0,
    longValues: new Set(["outDir", "base", "port", "host", "target", "minify", "assetsDir"]),
    shortValues: "", help: ["help", "h", "version", "v"],
  },
  vuepress: {
    build: new Set(["build"]), out: ".vuepress/dist", outLong: ["dest", "outDir"], outShort: "d", rootOperand: 0,
    longValues: new Set(["dest", "outDir", "config", "port", "host", "base", "temp", "cache"]),
    shortValues: "dpH", help: ["help", "h", "version", "v"],
  },
  rspress: {
    build: new Set(["build"]), out: "doc_build",
    longValues: new Set(["config", "port", "host"]),
    shortValues: "c", help: ["help", "h", "version", "v"],
  },
  eleventy: {
    out: "_site", outLong: ["output"],
    longValues: new Set(["output", "input", "config", "pathprefix", "formats", "port", "watch-target", "loader", "to", "from", "name", "description"]),
    shortValues: "", help: ["help", "h", "version", "v"],
  },
  zola: {
    build: new Set(["build"]), out: "public", outLong: ["output-dir"], outShort: "o", rootLong: ["root"], rootShort: "r",
    longValues: new Set(["output-dir", "root", "config", "base-url", "interface", "port", "output-dir", "theme"]),
    shortValues: "orc", help: ["help", "h", "version", "V"],
  },
  pelican: {
    out: "output", outLong: ["output"], outShort: "o",
    longValues: new Set(["output", "settings", "theme", "theme-path", "port", "bind", "cache-path", "extra-settings", "fatal", "log-handler"]),
    shortValues: "ostp", help: ["help", "h", "version", "v"],
  },
  hexo: {
    build: new Set(["generate", "g"]), out: "public", rootLong: ["cwd"],
    longValues: new Set(["cwd", "config", "port", "ip", "log", "setup", "repo", "message"]),
    shortValues: "p", help: ["help", "h", "version", "v"],
  },
  gatsby: {
    build: new Set(["build"]), out: "public",
    longValues: new Set(["port", "host", "https", "cert-file", "key-file", "ca-file"]),
    shortValues: "pH", help: ["help", "h", "version", "v"],
  },
  next: {
    build: new Set(["build"]), out: ".next", rootOperand: 0,
    longValues: new Set(["port", "hostname", "experimental-https", "experimental-https-key", "experimental-https-cert", "experimental-https-ca", "experimental-build-mode"]),
    shortValues: "pH", help: ["help", "h", "version", "v"],
  },
  nuxt: {
    build: new Set(["build", "generate"]), out: ".output",
    longValues: new Set(["cwd", "dotenv", "port", "host", "logLevel", "preset", "template", "registry", "package-manager"]),
    shortValues: "", help: ["help", "h", "version", "v"],
  },
  nuxi: {
    build: new Set(["build", "generate"]), out: ".output", rootOperand: 0,
    longValues: new Set(["cwd", "dotenv", "port", "host", "logLevel", "preset", "template", "registry"]),
    shortValues: "", help: ["help", "h", "version", "v"],
  },
  antora: {
    out: "build/site", outLong: ["to-dir"],
    longValues: new Set(["to-dir", "attribute", "extension", "log-level", "log-format", "log-failure-level", "cache-dir", "redirect-facility", "site-url", "title", "start-page", "ui-bundle-url", "generator", "key", "value", "playbook"]),
    shortValues: "", help: ["help", "h", "version", "v"],
  },
  mdbook: {
    build: new Set(["build", "serve", "watch"]), out: "book", outLong: ["dest-dir"], outShort: "d", rootOperand: 0,
    longValues: new Set(["dest-dir", "hostname", "port", "library-path"]),
    shortValues: "dnp", help: ["help", "h", "version", "V"],
  },
  nikola: {
    build: new Set(["build"]), out: "output",
    longValues: new Set(["config", "parallel", "verbosity"]),
    shortValues: "", help: ["help", "h", "version"],
  },
};

/** The directory a table-driven generator build writes, if this command is one. */
function siteToolWrites(verb: string, args: string[]): string[] | undefined {
  const tool = SITE_TOOLS[verb];
  if (!tool) return undefined;
  const scan = siteScan(args, tool.longValues, tool.shortValues);
  if (siteFlag(scan, ...tool.help)) return [];
  let operands = scan.operands;
  if (verb === "hugo") {
    // Hugo builds bare; only `server --renderToDisk` writes besides, and its other subcommands print or scaffold.
    const sub = operands[0];
    if (sub !== undefined && !(sub === "server" && siteFlag(scan, "renderToDisk"))) return [];
    operands = [];
  } else if (verb === "antora") {
    if (operands[0] === "generate") operands = operands.slice(1);
  } else if (tool.build) {
    if (!tool.build.has(operands[0] ?? "")) return [];
    if ((verb === "nuxt" || verb === "nuxi") && operands[0] === "generate") {
      const root = tool.rootOperand === undefined ? undefined : operands[1 + tool.rootOperand];
      return [root ? path.join(root, ".output/public") : ".output/public"];
    }
    operands = operands.slice(1);
  }
  if (verb === "eleventy" && siteFlag(scan, "dryrun")) return [];
  if (verb === "mkdocs") {
    // MkDocs places the site directory relative to its config file, default or named alike.
    const config = siteOption(scan, "config-file", "f");
    const base = config ? path.dirname(config) : ".";
    const out = siteOption(scan, "site-dir", "d") ?? tool.out!;
    return sitePlaced(out) ? [path.join(base, out)] : [];
  }
  const named = siteOption(scan, ...(tool.outLong ?? []), ...(tool.outShort ? [tool.outShort] : []));
  if (named !== undefined) return sitePlaced(named) ? [named] : [];
  if (!tool.out) return [];
  const root = (tool.rootOperand === undefined ? undefined : operands[tool.rootOperand])
    ?? siteOption(scan, ...(tool.rootLong ?? []), ...(tool.rootShort ? [tool.rootShort] : []));
  return [root && sitePlaced(root) ? path.join(root, tool.out) : tool.out];
}

/** Sphinx: `sphinx-build [options] sourcedir outputdir`, with the doctree cache and warning file beside it. */
function sphinxWrites(args: string[]): string[] {
  const scan = siteScan(args,
    new Set(["builder", "doctree-dir", "conf-dir", "warning-file", "jobs", "define", "tag", "html-define", "nitpicky", "color"]),
    "bdcwjD tA".replace(/ /g, ""));
  if (siteFlag(scan, "help", "h", "version")) return [];
  const out = scan.operands[1];
  if (!sitePlaced(out)) return [];
  const side = [siteOption(scan, "d"), siteOption(scan, "w")].filter(sitePlaced);
  return [out, ...side];
}

/** TypeDoc: HTML in `docs/` by default, a JSON file instead when `--json` stands alone, nothing under `--emit none`. */
function typedocWrites(args: string[]): string[] {
  const scan = siteScan(args,
    new Set(["out", "html", "json", "emit", "name", "options", "tsconfig", "entryPoints", "entryPointStrategy", "readme", "theme", "plugin", "media", "exclude", "externalPattern", "logLevel", "validation", "navigationLinks", "sidebarLinks", "customCss", "customJs", "markedOptions", "sort", "kindSortOrder", "visibilityFilters", "outputs", "output", "lang", "locales", "hostedBaseUrl", "sourceLinkTemplate", "gitRevision", "gitRemote", "basePath", "excludeTags", "excludeCategories", "categoryOrder", "groupOrder", "defaultCategory", "htmlGenerator", "blockTags", "inlineTags", "modifierTags", "intentionallyNotExported", "externalSymbolLinkMappings", "packageOptions", "compilerOptions", "highlightLanguages", "ignoredHighlightLanguages", "typePrintWidth", "searchCategoryBoosts", "searchGroupBoosts", "searchFieldBoosts"]),
    "");
  if (siteFlag(scan, "help", "h", "version", "v")) return [];
  if (siteOption(scan, "emit") === "none") return [];
  const out = siteOption(scan, "out", "html");
  const json = siteOption(scan, "json");
  const writes = [out ?? (json ? undefined : "docs"), json].filter(sitePlaced);
  return writes;
}

/** AsciiDoctor: each input rendered beside itself under the backend's extension, in `-D`'s directory, or as `-o`'s file. */
function asciidoctorWrites(verb: string, args: string[]): string[] {
  const scan = siteScan(args,
    new Set(["out-file", "destination-dir", "base-dir", "attribute", "require", "backend", "doctype", "template-dir", "template-require", "section-numbers", "failure-level", "log-level", "trace", "timings", "safe-mode", "safe", "embedded", "no-header-footer", "header-footer", "sourcemap", "catalog-assets", "version", "help"]),
    "oDBarbdet");
  if (siteFlag(scan, "version", "V", "help", "h")) return [];
  const named = siteOption(scan, "out-file", "o");
  if (named !== undefined) return sitePlaced(named) ? [named] : [];
  const backend = siteOption(scan, "backend", "b") ?? (verb === "asciidoctor-pdf" ? "pdf" : verb === "asciidoctor-epub3" ? "epub" : "html5");
  const extension = backend.startsWith("docbook") ? ".xml" : backend === "manpage" ? ".1" : backend === "pdf" ? ".pdf" : backend.startsWith("epub") ? ".epub" : ".html";
  const dest = siteOption(scan, "destination-dir", "D");
  return scan.operands.filter((input) => input !== "-" && sitePlaced(input)).map((input) => {
    const rendered = path.basename(input).replace(/\.[^.]*$/, "") + extension;
    return dest && sitePlaced(dest) ? path.join(dest, rendered) : path.join(path.dirname(input), rendered);
  });
}

/** Doxygen: HTML in `html/` by default; `-g` writes a config file and `-u` rewrites one, while `-x` only prints. */
function doxygenWrites(args: string[]): string[] {
  const scan = siteScan(args, new Set(), "gux");
  if (siteFlag(scan, "v", "h", "help", "version")) return [];
  for (const letter of ["g", "u"]) {
    if (!siteFlag(scan, letter)) continue;
    const named = siteOption(scan, letter) ?? scan.operands[0] ?? "Doxyfile";
    return sitePlaced(named) ? [named] : [];
  }
  if (siteFlag(scan, "x")) return [];
  return ["html"];
}

/** rustdoc and `cargo doc`: HTML in `doc/` or the target directory's `doc/`. */
function rustdocWrites(verb: string, args: string[]): string[] {
  if (verb === "cargo") {
    const scan = siteScan(args,
      new Set(["target-dir", "manifest-path", "package", "features", "target", "jobs", "color", "config", "message-format", "timings", "future-incompat-report", "bin", "example", "bench", "exclude"]),
      "pjZ");
    if (scan.operands[0] !== "doc" || siteFlag(scan, "help", "h", "version", "V")) return [];
    const target = siteOption(scan, "target-dir");
    if (target) return sitePlaced(target) ? [path.join(target, "doc")] : [];
    const manifest = siteOption(scan, "manifest-path");
    return [manifest && sitePlaced(manifest) ? path.join(path.dirname(manifest), "target/doc") : "target/doc"];
  }
  const scan = siteScan(args,
    new Set(["out-dir", "crate-name", "crate-type", "edition", "extern", "library-path", "output-format", "default-theme", "themes", "extend-css", "extend-js", "markdown-css", "markdown-before-content", "markdown-after-content", "html-before-content", "html-after-content", "html-in-header", "passes", "plugins", "test-args", "target", "sysroot", "resource-suffix", "index-page", "static-root-path", "extern-html-root-url", "extern-html-root-takes-precedence", "extern-map", "remap-path-prefix", "emit", "codegen", "diagnostic-width", "error-format", "cap-lints", "allow", "warn", "deny", "forbid", "show-type-layout", "crate-version", "scrape-examples-output-path", "scrape-examples-target-path", "playground-url", "run", "no-run", "test-builder", "cfg", "check-cfg", "crate-attr"]),
    "Ll");
  if (siteFlag(scan, "help", "h", "version", "V", "test")) return [];
  const out = siteOption(scan, "out-dir") ?? "doc";
  return sitePlaced(out) ? [out] : [];
}

/** Javadoc: HTML in `-d`'s directory, or the current directory; its options are single-dash words. */
function javadocWrites(args: string[]): string[] {
  const values = new Set(["-d", "-sourcepath", "-classpath", "-cp", "-bootclasspath", "-extdirs", "-windowtitle", "-doctitle", "-header", "-footer", "-bottom", "-link", "-linkoffline", "-tag", "-taglet", "-tagletpath", "-exclude", "-subpackages", "-source", "-encoding", "-charset", "-docencoding", "-locale", "-overview", "-stylesheetfile", "-doclet", "-docletpath", "-group", "-Xdoclint", "-Xmaxwarns", "-Xmaxerrs", "-module-path", "-module-source-path", "-add-modules", "-limit-modules", "-release", "-profile", "-sourcetab", "-keywords", "-meta", "-noqualifier", "-qualifier", "-since", "-splitindex", "-use", "-version", "-author", "-nodeprecated", "-nodeprecatedlist", "-notimestamp", "-quiet", "-verbose", "-help", "-helpfile", "-html5", "-javafx", "-serialwarn", "-X"]);
  let out: string | undefined;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "-version" || word === "--version" || word === "-help" || word === "--help" || word === "-h") return [];
    if (word === "-d" || word.startsWith("-d") && word.length > 2 && !word.startsWith("-doc")) {
      out = word === "-d" ? args[++at] : word.slice(2);
      continue;
    }
    if (values.has(word)) { at += word === "-group" || word === "-linkoffline" ? 2 : 1; continue; }
    if (/^-[A-Za-z][\w-]*=/.test(word)) continue;
  }
  const placed = out ?? ".";
  return sitePlaced(placed) ? [placed] : [];
}

/** The generators whose shape is their own: an operand output, a derived name, or only an explicit output. */
function siteSpecialWrites(verb: string, args: string[]): string[] | undefined {
  switch (verb) {
    case "sphinx-build": return sphinxWrites(args);
    case "typedoc": return typedocWrites(args);
    case "asciidoctor": case "asciidoctor-pdf": case "asciidoctor-epub3": case "asciidoctor-revealjs": return asciidoctorWrites(verb, args);
    case "doxygen": return doxygenWrites(args);
    case "rustdoc": case "cargo": return rustdocWrites(verb, args);
    case "javadoc": return javadocWrites(args);
    case "pdoc": {
      const scan = siteScan(args, new Set(["output-dir", "template-dir", "favicon", "logo", "logo-link", "docformat", "math", "mermaid", "footer-text", "host", "port", "external-links", "link-prefix", "config"]), "odp");
      if (siteFlag(scan, "help", "h", "version", "v")) return [];
      const out = siteOption(scan, "output-dir", "o") ?? (siteFlag(scan, "html") ? "html" : undefined);
      return sitePlaced(out) ? [out] : [];
    }
    case "honkit": case "gitbook": {
      const scan = siteScan(args, new Set(["log", "format", "port", "lrport", "host"]), "p");
      if (siteFlag(scan, "help", "h", "version", "V")) return [];
      if (scan.operands[0] !== "build" && scan.operands[0] !== "serve") return [];
      const out = scan.operands[2] ?? path.join(scan.operands[1] ?? ".", "_book");
      return sitePlaced(out) ? [out] : [];
    }
    case "quarto": {
      const scan = siteScan(args, new Set(["output-dir", "output", "to", "execute-params", "execute-dir", "port", "host", "log", "log-level", "log-format"]), "");
      if (siteFlag(scan, "help", "h", "version", "v")) return [];
      if (scan.operands[0] !== "render") return [];
      const out = siteOption(scan, "output-dir", "output");
      return sitePlaced(out) ? [out] : [];
    }
    case "lektor": {
      const scan = siteScan(args, new Set(["output-path", "source", "project", "extra-flag", "host", "port", "flow", "buildstate-path"]), "O");
      if (siteFlag(scan, "help", "h", "version")) return [];
      if (scan.operands[0] !== "build") return [];
      const out = siteOption(scan, "output-path", "O");
      return sitePlaced(out) ? [out] : [];
    }
    default: return undefined;
  }
}

/** The directory a site or documentation generator build writes, if this segment runs one. */
function siteWrites(words: string[]): string[] {
  const [verb, ...args] = siteCommand(words);
  if (!verb) return [];
  return siteSpecialWrites(verb, args) ?? siteToolWrites(verb, args) ?? [];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the directory a site or documentation generator build writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...siteWrites(words)]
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
