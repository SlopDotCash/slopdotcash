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
export interface Segment { words: string[]; dir: string; writes: string[]; backupSuffix?: string | null }

/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, heredocs: string[] = [];
  let exportedBackupSuffix: string | null | undefined = process.env.SIMPLE_BACKUP_SUFFIX;
  let plainBackupSuffix: string | null | undefined;
  let allexport = false;
  const subshells: { dir: string; exported: string | null | undefined; plain: string | null | undefined; allexport: boolean }[] = [];
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else words.push(word);
    }
    word = ""; quoted = false;
  };
  const endSegment = () => {
    endWord();
    let backupSuffix = exportedBackupSuffix;
    // The assignment that sets the suffix may sit behind a wrapper and its options: `env -u FOO
    // SIMPLE_BACKUP_SUFFIX=.json cp -b …` still writes the .json backup, so skip each wrapper option's
    // value word the way simple() does instead of stopping the scan at it. `env -u SIMPLE_BACKUP_SUFFIX`
    // unsets it for the command, so the default suffix is what cp writes there.
    for (let at = 0; at < words.length;) {
      const raw = words[at++]!;
      const assigned = /^SIMPLE_BACKUP_SUFFIX=(.*)$/.exec(raw);
      if (assigned) { backupSuffix = assigned[1] || null; continue; }
      if (/^[A-Za-z_]\w*=/.test(raw)) continue;
      const name = path.basename(raw);
      const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name]! : undefined;
      if (wrapper) {
        if (!wrapper.options) continue;
        for (; at < words.length; at++) {
          const word = words[at]!;
          const inner = /^SIMPLE_BACKUP_SUFFIX=(.*)$/.exec(word);
          if (inner) { backupSuffix = inner[1] || null; continue; }
          if (/^[A-Za-z_]\w*=/.test(word)) continue;
          if (!word.startsWith("-")) break;
          if (word === "--") { at++; break; }
          if (name === "env" && (word === "--unset=SIMPLE_BACKUP_SUFFIX" || word === "-uSIMPLE_BACKUP_SUFFIX")) backupSuffix = null;
          if (takesValue(word, wrapper)) {
            if (name === "env" && (word === "--unset" || /^-[A-Za-z]*u$/.test(word)) && words[at + 1] === "SIMPLE_BACKUP_SUFFIX") backupSuffix = null;
            at++;
          }
        }
        continue;
      }
      if (/^(?:export|declare|local|typeset)$/.test(name) || raw.startsWith("-")) continue;
      break;
    }
    const assignmentWords = words.length > 0 && words.every((raw) => /^[A-Za-z_]\w*=/.test(raw)) ? words : [];
    words = simple(words);
    for (const raw of assignmentWords) {
      const assigned = /^SIMPLE_BACKUP_SUFFIX=(.*)$/.exec(raw);
      if (!assigned) continue;
      plainBackupSuffix = assigned[1] || null;
      if (allexport || typeof exportedBackupSuffix === "string") exportedBackupSuffix = plainBackupSuffix;
    }
    if (words[0] === "set") {
      for (let at = 1; at < words.length; at++) {
        const raw = words[at]!;
        if (raw === "--") break;
        if (raw === "-o" || raw === "+o") {
          if (words[at + 1] === "allexport") allexport = raw === "-o";
          at++;
          continue;
        }
        if (/^-oallexport$/.test(raw)) allexport = true;
        else if (/^\+oallexport$/.test(raw)) allexport = false;
        else if (/^-[A-Za-z]*a[A-Za-z]*$/.test(raw)) allexport = true;
        else if (/^\+[A-Za-z]*a[A-Za-z]*$/.test(raw)) allexport = false;
      }
    }
    if (words[0] === "export" || words[0] === "declare" || words[0] === "local" || words[0] === "typeset") {
      let mode: "export" | "plain" | "unexport" = words[0] === "export" ? "export" : "plain";
      for (const raw of words.slice(1)) {
        if (/^-[A-Za-z]*x[A-Za-z]*$/.test(raw)) { mode = "export"; continue; }
        if (/^\+[A-Za-z]*x[A-Za-z]*$/.test(raw) || (words[0] === "export" && /^-[A-Za-z]*n[A-Za-z]*$/.test(raw))) { mode = "unexport"; continue; }
        if (raw.startsWith("-") || raw.startsWith("+")) continue;
        const assigned = /^SIMPLE_BACKUP_SUFFIX=(.*)$/.exec(raw);
        if (assigned) {
          plainBackupSuffix = assigned[1] || null;
          if (mode === "export") exportedBackupSuffix = plainBackupSuffix;
          else if (mode === "unexport") exportedBackupSuffix = null;
          else if (typeof exportedBackupSuffix === "string") exportedBackupSuffix = plainBackupSuffix;
        }
        else if (raw === "SIMPLE_BACKUP_SUFFIX" && mode === "unexport") exportedBackupSuffix = null;
        else if (raw === "SIMPLE_BACKUP_SUFFIX" && mode === "export" && plainBackupSuffix !== undefined) exportedBackupSuffix = plainBackupSuffix;
      }
    }
    if (words[0] === "unset") {
      let functions = false;
      for (const raw of words.slice(1)) {
        if (raw === "--") continue;
        if (/^-[A-Za-z]*f[A-Za-z]*$/.test(raw)) { functions = true; continue; }
        if (raw.startsWith("-")) continue;
        if (raw === "SIMPLE_BACKUP_SUFFIX" && !functions) { exportedBackupSuffix = null; plainBackupSuffix = undefined; }
      }
    }
    if (words.length || writes.length) out.push({ words, dir, writes, backupSuffix });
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
    if (c === "(" && word === "" && !quoted) { endSegment(); subshells.push({ dir, exported: exportedBackupSuffix, plain: plainBackupSuffix, allexport }); continue; }
    if (c === ")" && subshells.length) { endSegment(); const outer = subshells.pop()!; dir = outer.dir; exportedBackupSuffix = outer.exported; plainBackupSuffix = outer.plain; allexport = outer.allexport; continue; }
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

const COPY_LONG_OPTIONS = [
  "archive", "attributes-only", "backup", "context", "copy-contents", "debug", "dereference", "exchange", "force",
  "help", "interactive", "link", "no-clobber", "no-copy", "no-dereference", "no-preserve", "no-target-directory",
  "one-file-system", "parents", "preserve", "recursive", "reflink", "remove-destination", "sparse",
  "strip-trailing-slashes", "suffix", "symbolic-link", "target-directory", "update", "verbose", "version",
];

function copyDestinations(verb: string | undefined, rest: string[], dir: string, envSuffix?: string | null): string[] {
  if (verb !== "cp" && verb !== "mv") return [];
  const operands: string[] = [];
  let targetDir: string | undefined;
  let parents = false;
  let dereference = false;
  let recursive = verb === "mv";
  let noTargetDir = false;
  let backup: string | undefined;
  let exchange = false;
  let suffix = envSuffix === null ? "~" : envSuffix || process.env.SIMPLE_BACKUP_SUFFIX || "~";
  let options = true;
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (options && word === "--") { options = false; continue; }
    if (options && word.startsWith("--")) {
      const eq = word.indexOf("=");
      const given = eq === -1 ? word.slice(2) : word.slice(2, eq);
      const matches = COPY_LONG_OPTIONS.filter((option) => option.startsWith(given));
      const name = COPY_LONG_OPTIONS.includes(given) ? given : matches.length === 1 ? matches[0] : given;
      if (name === "target-directory" || name === "suffix" || name === "no-preserve") {
        const value = eq === -1 ? rest[++at] : word.slice(eq + 1);
        if (name === "target-directory") { targetDir = value; noTargetDir = false; }
        if (name === "suffix" && value !== undefined) suffix = value;
      } else if (name === "exchange" && verb === "cp") {
        exchange = true;
      } else if (name === "backup") {
        backup = eq === -1 ? "existing" : word.slice(eq + 1);
      } else if (name === "no-target-directory") {
        targetDir = undefined; noTargetDir = true;
      } else if (name === "parents" && verb === "cp") {
        parents = true;
      } else if (name === "dereference" && verb === "cp") {
        dereference = true;
      } else if (name === "no-dereference" && verb === "cp") {
        dereference = false;
      } else if (name === "archive" && verb === "cp") {
        recursive = true;
        dereference = false;
      } else if (name === "recursive" && verb === "cp") {
        recursive = true;
      }
      continue;
    }
    if (options && word.startsWith("-") && word !== "-") {
      for (let i = 1; i < word.length; i++) {
        if (word[i] === "T") { targetDir = undefined; noTargetDir = true; continue; }
        if (word[i] === "b") { backup = "existing"; continue; }
        if (word[i] === "L" && verb === "cp") { dereference = true; continue; }
        if ((word[i] === "H" || word[i] === "P" || word[i] === "d") && verb === "cp") { dereference = false; continue; }
        if (word[i] === "a" && verb === "cp") { recursive = true; dereference = false; continue; }
        if ((word[i] === "r" || word[i] === "R") && verb === "cp") { recursive = true; continue; }
        if (word[i] !== "t" && word[i] !== "S") continue;
        const value = i + 1 < word.length ? word.slice(i + 1) : rest[++at];
        if (word[i] === "t") { targetDir = value; noTargetDir = false; }
        if (word[i] === "S" && value !== undefined) suffix = value;
        break;
      }
      continue;
    }
    operands.push(word);
  }
  const inside = (dir: string, sources: string[]) => sources.map((source) => {
    const name = source.replace(/\/+$/, "");
    return path.join(dir, parents ? name : path.basename(name));
  });
  const numbered = (file: string) => {
    const at = path.resolve(dir, file);
    const base = path.basename(at).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let n = 0;
    try {
      for (const entry of fs.readdirSync(path.dirname(at))) {
        const m = new RegExp(`^${base}\\.~(\\d+)~$`).exec(entry);
        if (m) n = Math.max(n, Number(m[1]));
      }
    } catch { }
    return `${file}.~${n + 1}~`;
  };
  const backups = (put: string[]) => backup === undefined || backup === "none" || backup === "off" ? []
    : put.flatMap((file) => backup === "numbered" || backup === "t" ? [numbered(file)]
      : backup === "existing" || backup === "nil" ? [`${file}${suffix}`, numbered(file)] : [`${file}${suffix}`]);
  const contents = (source: string) => /(?:^|\/)\.\.?\/*$/.test(source);
  const tree = (source: string): string[] => {
    if (!recursive) return [];
    const root = path.resolve(dir, source.replace(/\/+$/, "").replace(/\/\.$/, "") || ".");
    const found: string[] = [];
    const walk = (at: string, rel: string, ancestors: Set<string>) => {
      let entries: fs.Dirent[];
      try { entries = fs.readdirSync(at, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        const here = rel ? `${rel}/${entry.name}` : entry.name;
        found.push(here);
        const child = path.join(at, entry.name);
        let descend = entry.isDirectory();
        if (!descend && dereference && entry.isSymbolicLink()) {
          try { descend = fs.statSync(child).isDirectory(); } catch { descend = false; }
        }
        if (!descend) continue;
        let real: string;
        try { real = fs.realpathSync(child); } catch { continue; }
        if (ancestors.has(real)) continue;
        walk(child, here, new Set([...ancestors, real]));
      }
    };
    let rootReal = root;
    try { rootReal = fs.realpathSync(root); } catch { }
    walk(root, "", new Set([rootReal]));
    return found;
  };
  const expand = (pairs: [string, string[]][]): string[] =>
    pairs.flatMap(([source, roots]) => tree(source).flatMap((rel) => roots.map((root) => path.join(root, rel))));
  if (exchange && targetDir === undefined && operands.length === 2) return [...operands, ...backups(operands)];
  if (targetDir !== undefined) {
    const put = inside(targetDir, operands);
    const deep = expand(operands.map((source, i) => [source, contents(source) ? [targetDir!] : [put[i]!]] as [string, string[]]));
    const all = [...put, ...deep];
    const taken = verb === "mv" ? [...operands, ...expand(operands.map((source) => [source, [source]] as [string, string[]]))] : [];
    return [...all, ...backups(all), ...taken];
  }
  if (operands.length < 2) return [];
  const dest = operands.at(-1)!;
  const sources = operands.slice(0, -1);
  const into = parents || dest.endsWith("/") || sources.length > 1;
  const put = into ? inside(dest, sources) : [dest, ...inside(dest, sources)];
  const deep = expand(sources.map((source, i) => [source,
    contents(source) || noTargetDir ? [dest] : into ? [put[i]!] : [dest, put[i + 1]!]] as [string, string[]]));
  const all = [...put, ...deep];
  const taken = verb === "mv" ? [...sources, ...expand(sources.map((source) => [source, [source]] as [string, string[]]))] : [];
  return [...all, ...backups(all), ...taken];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, where `cp` and `mv` put their files and the files `mv` takes them from, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes, backupSuffix }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...copyDestinations(verb, rest, dir, backupSuffix)].filter(Boolean).map((target) => path.resolve(dir, target));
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
