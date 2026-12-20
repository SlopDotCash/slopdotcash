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

interface Scan { operands: string[]; flags: Set<string>; values: Map<string, string[]> }

/** An argument list read as its tool reads it: operands, the flags present, and each value option's values. */
function scan(args: string[], longValues: Set<string>, shortValues = "", singleDashLong = new Set<string>()): Scan {
  const operands: string[] = [], flags = new Set<string>(), values = new Map<string, string[]>();
  const take = (name: string, value: string) => values.set(name, [...(values.get(name) ?? []), value]);
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operands.push(...args.slice(at + 1)); break; }
    const long = word.startsWith("--") ? word.slice(2)
      : word.startsWith("-") && singleDashLong.has(word.slice(1).split("=")[0]!) ? word.slice(1) : undefined;
    if (long !== undefined) {
      const eq = long.indexOf("=");
      const name = eq === -1 ? long : long.slice(0, eq);
      flags.add(name);
      if (eq !== -1) take(name, long.slice(eq + 1));
      else if (longValues.has(name)) take(name, args[++at] ?? "");
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        flags.add(letter);
        if (shortValues.includes(letter)) { take(letter, word.slice(i + 1) || (args[++at] ?? "")); break; }
      }
      continue;
    }
    operands.push(word);
  }
  return { operands, flags, values };
}

const named = (files: string[]) => files.filter((file) => file && file !== "-");
const firstValue = (found: Scan, names: string[]) => names.flatMap((name) => found.values.get(name) ?? []).find(Boolean);
/** Help, version, dry-run and pretend forms generate nothing; `--dry-run=false` still generates. */
const stopped = (found: Scan) => found.flags.has("help") || found.flags.has("h") || found.flags.has("version")
  || ["dry-run", "pretend"].some((name) => found.flags.has(name) && !(found.values.get(name) ?? []).includes("false"));

/** One generator's shape: the subcommands that generate, the options naming where output goes, and the options whose values are read, not written. */
interface Generator {
  subs?: string[];
  out?: string[];
  values?: string[];
  shortValues?: string;
  singleDashLong?: string[];
  /** Where output goes when no output option names it: the working directory, the first operand (a new directory), or nowhere (stdout). */
  fallback: "cwd" | "operand" | "none";
  stopFlags?: string[];
}

/**
 * The code generators and scaffolders: tools whose whole job is writing new files — a client from a spec, a
 * migration, a mock, a fresh project — so the files they write are named by an output option, by the directory
 * operand, or by their config under the working directory, never by a redirect. Each entry is one shape: the
 * generating subcommands (the validating, listing and serving ones write nothing), the output options, the value
 * options to skip, and where output lands when no option names it. Where a config decides the exact files, the
 * working directory itself is counted, since that is the finest place the command line names.
 */
const GENERATORS: Record<string, Generator> = {
  "openapi-generator": { subs: ["generate"], out: ["o", "output"], fallback: "cwd", shortValues: "igcto",
    values: ["i", "input-spec", "g", "generator-name", "c", "config", "t", "template-dir", "additional-properties", "global-property", "api-package", "model-package", "invoker-package", "group-id", "artifact-id", "artifact-version", "library", "http-user-agent", "release-note", "git-host", "git-user-id", "git-repo-id", "engine", "ignore-file-override", "openapi-normalizer", "server-variables", "template-engine", "auth", "package-name"] },
  "swagger-codegen": { subs: ["generate"], out: ["o", "output"], fallback: "cwd", shortValues: "ilcto",
    values: ["i", "input-spec", "l", "lang", "c", "config", "t", "template-dir", "additional-properties", "api-package", "model-package", "invoker-package", "group-id", "artifact-id", "artifact-version", "library", "git-host", "git-user-id", "git-repo-id", "auth", "package-name", "model-name-prefix", "model-name-suffix"] },
  thrift: { out: ["out", "o"], fallback: "cwd", shortValues: "Io", values: ["gen", "out", "o"] },
  mockgen: { out: ["destination"], fallback: "none", singleDashLong: ["source", "destination", "package", "self_package", "imports", "mock_names", "aux_files", "build_flags", "copyright_file", "exclude_interfaces", "prog_only", "write_package_comment", "typed"],
    values: ["source", "package", "self_package", "imports", "mock_names", "aux_files", "build_flags", "copyright_file", "exclude_interfaces"] },
  stringer: { out: ["output"], fallback: "cwd", singleDashLong: ["type", "output", "trimprefix", "tags", "linecomment"],
    values: ["type", "trimprefix", "tags"] },
  prisma: { subs: ["generate", "init"], fallback: "cwd", values: ["schema", "generator", "datasource-provider", "url"] },
  sqlc: { subs: ["generate", "init"], fallback: "cwd", shortValues: "f", values: ["f", "file"] },
  orval: { out: ["output", "o"], fallback: "cwd", shortValues: "cio", values: ["c", "config", "project", "i", "input"] },
  "graphql-codegen": { fallback: "cwd", shortValues: "cr", values: ["c", "config", "project", "r", "require"] },
  "drizzle-kit": { subs: ["generate", "pull", "up", "introspect"], out: ["out"], fallback: "cwd",
    values: ["config", "dialect", "schema", "driver", "name", "prefix", "casing", "breakpoints"] },
  "relay-compiler": { out: ["artifactDirectory"], fallback: "cwd", stopFlags: ["validate"],
    values: ["config", "schema", "src", "language", "extensions", "exclude", "include", "output"] },
  gqlgen: { subs: ["generate", "init"], fallback: "cwd", shortValues: "c", values: ["c", "config"] },
  yo: { fallback: "cwd", values: ["insight", "no-insight"] },
  cookiecutter: { out: ["o", "output-dir"], fallback: "cwd", shortValues: "co",
    values: ["c", "config-file", "checkout", "directory", "replay-file"] },
  ionic: { subs: ["generate", "g"], fallback: "cwd", values: ["type"] },
  tauri: { subs: ["init"], fallback: "cwd", values: ["app-name", "window-title", "frontend-dist", "dev-url", "before-dev-command", "before-build-command"] },
  // Scaffolders whose operand is the new directory, or the working directory when none is named.
  flutter: { subs: ["create"], fallback: "operand", shortValues: "t",
    values: ["org", "project-name", "platforms", "t", "template", "description", "android-language", "ios-language", "sample", "list-samples"] },
  mix: { subs: ["new", "phx.new"], fallback: "operand", values: ["app", "module", "from", "database", "binary-id", "adapter"] },
  hatch: { subs: ["new"], fallback: "operand", values: ["name", "description", "author", "email", "license", "features"] },
  "wasm-pack": { subs: ["new"], fallback: "operand", values: ["name", "template"] },
  nuxt: { subs: ["init"], fallback: "operand", values: ["template", "t", "package-manager", "git-init"] },
  nuxi: { subs: ["init"], fallback: "operand", values: ["template", "t", "package-manager", "git-init"] },
  deno: { subs: ["init"], fallback: "operand", values: ["name"] },
  uv: { subs: ["init"], fallback: "operand", shortValues: "p",
    values: ["name", "p", "python", "build-backend", "description", "author-from", "vcs", "readme", "pin-python"] },
  pdm: { subs: ["init"], fallback: "operand", values: ["python", "backend", "author", "email", "license", "description"] },
};
GENERATORS["openapi-generator-cli"] = GENERATORS["openapi-generator"]!;
GENERATORS["swagger-codegen-cli"] = GENERATORS["swagger-codegen"]!;

/** The files one table-shaped generator writes. */
function tableWrites(spec: Generator, args: string[]): string[] {
  const found = scan(args, new Set([...(spec.values ?? []), ...(spec.out ?? [])]), spec.shortValues ?? "", new Set(spec.singleDashLong ?? []));
  if (stopped(found) || spec.stopFlags?.some((flag) => found.flags.has(flag))) return [];
  const operands = spec.subs ? found.operands.slice(1) : found.operands;
  if (spec.subs && !spec.subs.includes(found.operands[0] ?? "")) return [];
  const out = spec.out ? firstValue(found, spec.out) : undefined;
  if (out) return named([out]);
  if (spec.fallback === "cwd") return ["."];
  if (spec.fallback === "operand") return [operands[0] ?? "."];
  return [];
}

/** protoc: every `--<lang>_out` names a directory (after any `params:`), and the descriptor and dependency files are outputs too; with no output option it writes nothing. */
function protocWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--help" || word === "-h" || word === "--version") return [];
    const long = /^--([\w-]+_out|descriptor_set_out|dependency_out)(?:=(.*))?$/.exec(word);
    if (long) {
      const value = long[2] ?? args[++at] ?? "";
      out.push(value.includes(":") ? value.slice(value.lastIndexOf(":") + 1) : value);
      continue;
    }
    if (/^--[\w-]+$/.test(word) && !word.includes("=")) at++; // a value option such as --proto_path or --plugin
    else if (word === "-o") out.push(args[++at] ?? "");
    else if (word.startsWith("-o")) out.push(word.slice(2));
    else if (word.startsWith("-I") && word === "-I") at++;
  }
  return named(out);
}

/** buf: `generate` writes where its template says under the working directory, `build` and `export` write their `-o`, and `mod init`/`mod update` write buf.yaml/buf.lock. */
function bufWrites(args: string[]): string[] {
  const found = scan(args, new Set(["template", "config", "path", "exclude-path", "type", "exclude-type", "error-format", "timeout", "output", "o", "as-file-descriptor-set", "exclude-imports", "name", "remote", "branch", "tag", "ref", "depth"]), "o");
  if (stopped(found)) return [];
  const [sub, subSub] = found.operands;
  if (sub === "generate") return [firstValue(found, ["output", "o"]) ?? "."];
  if (sub === "build") return named([firstValue(found, ["output", "o"]) ?? ""]);
  if (sub === "export") return [firstValue(found, ["output", "o"]) ?? "."];
  if (sub === "mod" && (subSub === "init" || subSub === "update")) return ["."];
  return [];
}

/** cargo: `new`/`init` scaffold the operand directory, and `generate` scaffolds its `--destination`, its `--name`, or the working directory with `--init`. */
function cargoWrites(verb: string, args: string[]): string[] {
  const found = scan(args, new Set(["name", "git", "branch", "tag", "rev", "path", "destination", "d", "define", "edition", "vcs", "registry", "index", "color", "config", "manifest-path", "target-dir", "features", "package", "p", "bin", "example", "test", "bench", "profile", "jobs", "j"]), "dpj");
  if (stopped(found)) return [];
  if (verb === "cargo-generate") return [firstValue(found, ["destination", "d"]) ?? firstValue(found, ["name"]) ?? "."];
  const [sub, operand] = found.operands;
  if (sub === "new" || sub === "init") return [operand ?? "."];
  if (sub === "generate") return [firstValue(found, ["destination", "d"]) ?? firstValue(found, ["name"]) ?? "."];
  return [];
}

/** rails, ng and nest: `new` scaffolds the operand directory (ng's `--directory` overrides it), while `generate` and `add` write into the project they run in. */
function frameworkWrites(verb: string, args: string[]): string[] {
  const found = scan(args, new Set(["database", "d", "template", "m", "javascript", "j", "css", "c", "asset-pipeline", "a", "rc", "directory", "prefix", "p", "style", "routing", "package-manager", "collection", "language", "l", "path", "name", "n", "project", "skip-install", "s", "git", "g", "defaults", "inline-style", "inline-template", "view-encapsulation", "change-detection", "export", "module", "type", "spec"]), "dmjcapsngl");
  if (stopped(found)) return [];
  const [sub, operand, third] = found.operands;
  if (verb === "rails" && sub === "plugin" && operand === "new") return [third ?? "."];
  if (sub === "new") return [verb === "ng" ? firstValue(found, ["directory"]) ?? operand ?? "." : operand ?? "."];
  if (["generate", "g", "add"].includes(sub ?? "")) return ["."];
  if (verb === "vue" && sub === "add") return ["."];
  if (verb === "vue" && sub === "create") return [operand ?? "."];
  return [];
}

/** dotnet: `new <template>` scaffolds its `-o` directory or the working directory; `new list`/`search` only report. */
function dotnetWrites(args: string[]): string[] {
  const found = scan(args, new Set(["name", "n", "output", "o", "language", "lang", "framework", "f", "type", "author", "description", "tag", "package", "version", "source", "nuget-source", "project", "solution", "verbosity", "v", "configuration", "runtime", "r", "target", "t"]), "nofvrt");
  if (stopped(found) || found.flags.has("list")) return [];
  const [sub, template] = found.operands;
  if (sub !== "new" || ["list", "search", "update", "uninstall", "details"].includes(template ?? "")) return [];
  return [firstValue(found, ["output", "o"]) ?? "."];
}

/** django-admin: `startproject`/`startapp <name> [directory]` writes the named package inside the directory, or the working directory. */
function djangoWrites(args: string[]): string[] {
  const found = scan(args, new Set(["settings", "pythonpath", "template", "extension", "name", "exclude", "verbosity", "v", "database", "output", "format", "indent", "app-label", "fake-initial"]), "v");
  if (stopped(found)) return [];
  const [sub, name, dir] = found.operands;
  if ((sub !== "startproject" && sub !== "startapp") || !name) return [];
  return [dir ? path.join(dir, name) : name];
}

/** composer: `create-project <package> [directory]` and `init` scaffold under the working directory, or under `-d` when given. */
function composerWrites(args: string[]): string[] {
  const found = scan(args, new Set(["working-dir", "d", "repository", "stability", "s", "ignore-platform-req", "name", "description", "author", "type", "license", "require", "require-dev", "homepage", "keywords", "minimum-stability", "autoload", "scripts", "config", "file", "f"]), "dsf");
  if (stopped(found)) return [];
  const base = firstValue(found, ["working-dir", "d"]);
  const [sub, , dir] = found.operands;
  if (sub === "create-project") return [base ? path.join(base, dir ?? ".") : dir ?? "."];
  if (sub === "init") return [base ?? "."];
  return [];
}

/** git: `init [directory]` scaffolds the operand or the working directory (`-C` moves where it runs, `--separate-git-dir` is written too); the rest of git is not generation. */
function gitInitWrites(args: string[]): string[] {
  const found = scan(args, new Set(["C", "c", "template", "b", "initial-branch", "separate-git-dir", "object-format", "ref-format", "git-dir", "work-tree", "namespace", "exec-path", "super-prefix", "config-env", "attr-source"]), "Ccb");
  if (stopped(found)) return [];
  const [sub, operand] = found.operands;
  if (sub !== "init") return [];
  const base = firstValue(found, ["C"]);
  const target = operand ?? ".";
  const separate = firstValue(found, ["separate-git-dir"]);
  return named([base && !path.isAbsolute(target) ? path.join(base, target) : target,
    ...(separate ? [base && !path.isAbsolute(separate) ? path.join(base, separate) : separate] : [])]);
}

/** go: `mod init` and `work init` write go.mod/go.work in the working directory, and `generate` writes beside the packages it names (or the working directory); `generate -n` only prints. */
function goWrites(args: string[]): string[] {
  const found = scan(args, new Set(["run", "tags", "skip", "mod", "modfile", "overlay", "o", "output", "C", "exec", "toolexec", "compiler", "gccgoflags", "gcflags", "ldflags", "asmflags", "buildvcs", "covermode", "coverpkg", "p", "parallel", "timeout"]), "opC");
  if (stopped(found)) return [];
  const [sub, subSub] = found.operands;
  if ((sub === "mod" || sub === "work") && subSub === "init") return ["."];
  if (sub === "generate") {
    if (found.flags.has("n")) return [];
    const packages = named(found.operands.slice(1)).filter((pkg) => pkg.startsWith(".") || pkg.startsWith("/"));
    return packages.length ? packages : ["."];
  }
  return [];
}

/** prisma's `migrate dev` writes the migration it creates under the project; the other migrate forms only touch the database. */
function prismaWrites(args: string[]): string[] {
  const found = scan(args, new Set(["schema", "name", "create-only", "skip-seed", "skip-generate"]));
  const [sub, subSub] = found.operands;
  if (sub === "migrate" && subSub === "dev" && !stopped(found)) return ["."];
  return tableWrites(GENERATORS["prisma"]!, args);
}

/** ent: `generate [schema]` writes the generated package beside the schema (or its `--target`), and `new <name>` writes a schema in the project. */
function entWrites(args: string[]): string[] {
  const found = scan(args, new Set(["target", "feature", "template", "storage", "header", "build-flags", "idtype"]));
  if (stopped(found)) return [];
  const [sub, operand] = found.operands;
  if (sub === "generate") return [firstValue(found, ["target"]) ?? operand ?? "."];
  if (sub === "new") return ["."];
  return [];
}

/** wire: `gen [packages]` writes wire_gen.go beside each package it names, or in the working directory; `check` only reports. */
function wireWrites(args: string[]): string[] {
  const found = scan(args, new Set(["tags", "header-file"]));
  if (stopped(found) || found.operands[0] !== "gen") return [];
  const packages = named(found.operands.slice(1)).filter((pkg) => pkg.startsWith(".") || pkg.startsWith("/"));
  return packages.length ? packages : ["."];
}

/** apollo: `codegen:generate [output]` and `client:codegen [output]` write the generated types to the operand, or the working directory. */
function apolloWrites(args: string[]): string[] {
  const found = scan(args, new Set(["config", "c", "includes", "excludes", "target", "output-flat", "tag-name", "passthrough-custom-scalars", "custom-scalars-prefix", "add-typename", "global-types-file", "use-read-only-types", "namespace", "endpoint", "header", "key", "variant", "graph"]), "c");
  if (stopped(found)) return [];
  const [sub, output] = found.operands;
  if (sub !== "codegen:generate" && sub !== "client:codegen") return [];
  return [output ?? "."];
}

/** copier: `copy <template> <destination>` scaffolds the destination, and `update` rewrites the project it runs in; `--pretend` only reports. */
function copierWrites(args: string[]): string[] {
  const found = scan(args, new Set(["vcs-ref", "r", "data", "d", "answers-file", "a", "exclude", "x", "skip", "tasks", "min-version", "quiet", "q"]), "rdaxq");
  if (stopped(found)) return [];
  const [sub, , destination] = found.operands;
  if (sub === "copy" || sub === "recopy") return [destination ?? "."];
  if (sub === "update") return ["."];
  return [];
}

/** giter8: `g8 <template> --name=<directory>` scaffolds the named directory, or the working directory. */
function giter8Writes(args: string[]): string[] {
  const found = scan(args, new Set(["name", "out-dir", "branch", "tag", "directory", "d"]), "d");
  if (stopped(found)) return [];
  return [firstValue(found, ["out-dir"]) ?? firstValue(found, ["name"]) ?? "."];
}

/** poetry: `new` scaffolds the operand directory and `init` writes pyproject.toml in the working directory. */
function poetryWrites(args: string[]): string[] {
  const found = scan(args, new Set(["name", "description", "author", "license", "python", "dependency", "dev-dependency", "readme", "directory", "C", "project", "P", "extras", "E", "group", "G", "source", "format", "f", "output", "o", "lock", "only", "without", "with", "sync"]), "CPEGfo");
  if (stopped(found)) return [];
  const [sub, operand] = found.operands;
  if (sub === "new") return [operand ?? "."];
  if (sub === "init") return ["."];
  return [];
}

/** A `create-<name>` scaffolder, or the `create <name>` / `init <name>` spelling of one: the operand after the name is the new directory. */
function createWrites(args: string[], namedFirst: boolean): string[] {
  const found = scan(args, new Set(["template", "t", "example", "e", "example-path", "import-alias", "preset", "pm", "package-manager", "use-npm", "use-yarn", "use-pnpm", "use-bun", "git", "name", "dir", "directory", "out-dir", "output", "o", "registry", "proxy", "mirror", "skip-git", "skip-install", "install", "force", "f", "overwrite", "empty", "blank", "type", "id", "app-id", "org", "description", "author", "license", "version", "v"]), "teofv");
  if (stopped(found)) return [];
  const target = namedFirst ? found.operands[0] : found.operands[1];
  return [firstValue(found, ["dir", "directory", "out-dir", "output", "o"]) ?? target ?? "."];
}

/** A package manager's `init`: with an initializer it is that `create-<name>` scaffolder, without one it writes the manifest in the working directory (or its `--prefix`). */
function packageInitWrites(args: string[]): string[] {
  const found = scan(args, new Set(["prefix", "workspace", "w", "init-license", "init-author-name", "init-author-email", "init-author-url", "init-version", "init-type", "scope", "registry", "tag", "access", "otp", "userconfig", "globalconfig", "cache", "loglevel", "color", "foreground-scripts", "ignore-scripts", "script-shell", "node-options"]), "w");
  if (stopped(found)) return [];
  if (found.operands.length) return createWrites(args, false);
  return [firstValue(found, ["prefix"]) ?? "."];
}

/** A segment's command with a runner taken off its front, for the generators: `npx prisma`, `pnpm exec prisma`, `pnpm prisma`, `uv run sqlc`, `python -m cookiecutter`. A `run` script is not a tool, so `pnpm run prisma` is left alone. */
function generatorCommand(words: string[]): string[] {
  const [verb, next, ...rest] = words;
  if (!verb) return words;
  if (/^(?:npx|pnpx|bunx|uvx)$/.test(verb)) {
    let at = 1;
    for (; words[at]?.startsWith("-"); at++) if (RUNNER_VALUES.has(words[at]!)) at++;
    return words.slice(at);
  }
  if (/^(?:pnpm|yarn|npm|bun)$/.test(verb)) {
    if (next === "create") return ["create", ...rest];
    if (next === "init") return ["package-init", ...rest];
    if (next && /^(?:exec|dlx|x)$/.test(next)) {
      let at = 2;
      for (; words[at]?.startsWith("-"); at++) if (RUNNER_VALUES.has(words[at]!)) at++;
      return words.slice(at);
    }
    if ((verb === "pnpm" || verb === "yarn") && next && !next.startsWith("-")) return words.slice(1);
    return words;
  }
  if ((verb === "uv" || verb === "pipx") && next === "run") {
    let at = 2;
    for (; words[at]?.startsWith("-"); at++) if (/^(?:--with|--python|-p|--extra|--index|--index-url|--find-links|--constraints|-c|--requirements|-r|--spec|--from)$/.test(words[at]!)) at++;
    return words.slice(at);
  }
  if (verb === "bundle" && next === "exec") return rest;
  if (/^python[\d.]*$/.test(verb ?? "") && next === "-m" && (rest[0] === "cookiecutter" || rest[0] === "django")) {
    return [rest[0] === "django" ? "django-admin" : "cookiecutter", ...rest.slice(1)];
  }
  return words;
}

/** The files a code generator or scaffolder writes, each resolved where it runs. */
function generatorWrites(words: string[]): string[] {
  const [rawVerb, ...rawArgs] = generatorCommand(words);
  const verb = (rawVerb ?? "").replace(/\.[cm]?[jt]s$/, "");
  const args = rawArgs;
  if (verb === "create") return createWrites(args, false);
  if (verb === "package-init") return packageInitWrites(args);
  if (/^create-[\w-]+$/.test(verb)) return createWrites(args, true);
  switch (verb) {
    case "protoc": return protocWrites(args);
    case "buf": return bufWrites(args);
    case "cargo": case "cargo-generate": return cargoWrites(verb, args);
    case "rails": case "ng": case "nest": case "vue": return frameworkWrites(verb, args);
    case "dotnet": return dotnetWrites(args);
    case "django-admin": return djangoWrites(args);
    case "composer": return composerWrites(args);
    case "git": return gitInitWrites(args);
    case "go": return goWrites(args);
    case "prisma": return prismaWrites(args);
    case "ent": return entWrites(args);
    case "wire": return wireWrites(args);
    case "apollo": return apolloWrites(args);
    case "copier": return copierWrites(args);
    case "g8": case "giter8": return giter8Writes(args);
    case "poetry": return poetryWrites(args);
    case "ionic": {
      const found = scan(args, new Set(["type", "capacitor", "cordova", "project-id", "package-id", "id", "git-host", "pro-id", "link", "channel", "appflow-id", "default", "list", "l"]), "l");
      if (stopped(found)) return [];
      if (found.operands[0] === "start") return [found.operands[1] ?? "."];
      return tableWrites(GENERATORS["ionic"]!, args);
    }
    default: {
      const spec = GENERATORS[verb];
      return spec ? tableWrites(spec, args) : [];
    }
  }
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the files a code generator or scaffolder writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...generatorWrites(words)]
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
