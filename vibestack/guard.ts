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

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
interface EditorSpec {
  gui?: boolean;
  never?: boolean;
  plus?: boolean;
  stripLine?: boolean;
  system?: string;
  values?: string[];
  writes?: string[];
  readonly?: string[];
  query?: string[];
  commands?: string[];
  multi?: Record<string, number>;
}

const editorTable = (spec: EditorSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const EDITORS: Record<string, EditorSpec> = {
  ...editorTable({ plus: true, values: ["u", "U", "S", "s", "t", "q", "servername", "server", "remote-send", "remote-expr", "vimrc"], writes: ["i", "w", "W", "startuptime", "log", "listen"], readonly: ["R", "M"], query: ["serverlist", "api-info"], commands: ["c", "cmd", "remote-send"] },
    ["vi", "vim", "nvim", "rvim", "evim", "vimdiff", "nvimdiff"]),
  ...editorTable({ gui: true, plus: true, values: ["u", "U", "S", "s", "t", "q", "servername", "server", "remote-send", "remote-expr", "geometry", "font", "role"], writes: ["i", "w", "W", "startuptime", "log", "listen"], readonly: ["R", "M"], query: ["serverlist", "api-info"], commands: ["c", "cmd", "remote-send"] },
    ["gvim", "gvimdiff", "macvim", "mvim", "nvim-qt", "goneovim", "vimr", "fvim", "neovide"]),
  ...editorTable({ never: true, plus: true, values: ["u", "U", "S", "s", "t", "q", "servername", "server", "remote-send", "remote-expr", "vimrc"], writes: ["i", "w", "W", "startuptime", "log", "listen"], commands: ["c", "cmd", "remote-send"] }, ["view", "rview", "viless"]),
  ...editorTable({ values: ["p", "prompt"], commands: ["c"] }, ["ex", "red"]),
  ...editorTable({ values: ["p", "prompt"] }, ["ed"]),
  ...editorTable({ plus: true, values: ["l", "load", "u", "user", "directory", "init-directory", "L", "execute", "funcall", "f", "chdir", "display", "name", "title", "geometry", "font", "background", "foreground", "script"], query: ["batch-version"], commands: ["eval"] },
    ["emacs", "xemacs", "mg", "zile"]),
  ...editorTable({ values: ["s", "socket-name", "f", "server-file", "a", "alternate-editor", "frame-parameters", "display", "parent-id"], commands: ["e", "eval"] }, ["emacsclient"]),
  ...editorTable({ plus: true, values: ["r", "fill", "s", "speller", "T", "tabsize", "Y", "syntax", "rcfile", "f", "o", "operatingdir", "wordchars", "guidestripe", "matchbrackets", "quotestr", "stateflags"], writes: ["backupdir"], readonly: ["v", "view"] },
    ["nano", "pico"]),
  ...editorTable({ stripLine: true, values: ["config-dir"], multi: { plugin: 2 }, query: ["version"] }, ["micro"]),
  ...editorTable({ stripLine: true, values: ["config", "working-dir"], query: ["health", "grammar", "V", "version"] }, ["hx", "helix"]),
  ...editorTable({ stripLine: true, values: ["s", "c", "p", "ui"], readonly: ["readonly"], query: ["l", "list", "clear", "version", "f"], commands: ["e"] }, ["kak", "kakoune"]),
  ...editorTable({ plus: true, commands: ["c"] }, ["vis"]),
  ...editorTable({ plus: true, values: ["rcfile", "lines", "columns", "encoding"] }, ["joe", "jmacs", "jpico", "jstar", "jr"]),
  ...editorTable({ values: ["g", "l", "f", "a"], commands: [] }, ["jed", "xjed"]),
  ...editorTable({ values: ["c", "config"], commands: [] }, ["diakonos"]),
  ...editorTable({ values: ["r", "t"], commands: ["c"] }, ["dte"]),
  ...editorTable({ values: ["config"] }, ["amp", "ox", "iota", "kilo", "ahead"]),
  ...editorTable({}, ["ne", "ee", "e3", "e3vi", "e3emacs", "e3ne", "e3pi", "e3ws", "moe", "tilde", "edit", "sensible-editor", "editor"]),
  ...editorTable({ values: ["s", "sector"], commands: ["c"] }, ["hexedit", "dhex", "bvi", "bviplus", "hexcurse", "hed"]),
  ...editorTable({ gui: true, stripLine: true, values: ["profile", "locale", "max-memory", "install-extension", "uninstall-extension", "sync", "telemetry-level", "crash-reporter-directory"], writes: ["user-data-dir", "extensions-dir", "g", "goto", "add"], query: ["list-extensions", "status", "show-config-paths", "V", "v"], multi: { diff: 2, merge: 4 } },
    ["code", "code-insiders", "codium", "vscodium", "cursor", "windsurf", "positron", "trae", "kiro", "antigravity", "pearai", "lapce", "fleet"]),
  ...editorTable({ gui: true, stripLine: true, values: ["project", "command", "syntax"], writes: ["a", "add"], query: ["V", "v"] }, ["subl", "sublime_text"]),
  ...editorTable({ gui: true, stripLine: true, writes: ["a", "add"], query: ["V", "v"], multi: { diff: 2 } }, ["zed"]),
  ...editorTable({ gui: true, stripLine: true, values: ["add", "test"], query: ["v"] }, ["atom", "pulsar", "brackets", "lighttable"]),
  ...editorTable({ gui: true, plus: true, values: ["encoding"], query: ["v"] }, ["gedit", "gnome-text-editor", "xed", "pluma", "mousepad", "featherpad", "notepadqq", "tea", "medit", "scribes", "bluefish"]),
  ...editorTable({ gui: true, values: ["l", "line", "c", "column", "session", "encoding"], readonly: ["readonly"], query: ["v"] }, ["kate", "kwrite"]),
  ...editorTable({ gui: true, values: ["l", "line", "c", "column", "config", "filetype", "socket-file"], writes: ["g", "generate-tags"], readonly: ["r", "read-only"], query: ["v"] }, ["geany"]),
  ...editorTable({ gui: true, values: ["line", "column"], query: ["v"], multi: { diff: 2, merge: 4 } },
    ["idea", "webstorm", "pycharm", "goland", "phpstorm", "rubymine", "clion", "rider", "datagrip", "rustrover", "android-studio", "studio"]),
  ...editorTable({ gui: true, values: ["configuration", "vm", "name", "product", "launcher"], writes: ["data"], query: ["v"] }, ["eclipse"]),
  ...editorTable({ gui: true, values: ["jdkhome", "locale"], writes: ["userdir", "cachedir", "open"], query: ["v"] }, ["netbeans"]),
  ...editorTable({ gui: true, values: ["pid"], writes: ["settingspath"], query: ["v"] }, ["qtcreator"]),
  ...editorTable({ gui: true, values: ["l", "line", "c", "column", "s", "session", "p", "project"], query: ["v"] }, ["kdevelop", "codeblocks", "eric", "ninja-ide", "wingide", "komodo", "kile", "texmaker", "texstudio"]),
  ...editorTable({ gui: true, query: ["v"] }, ["rstudio", "thonny", "mu-editor", "arduino", "processing", "lyx", "scrivener", "typora", "marktext", "ghostwriter", "retext", "apostrophe", "zettlr", "obsidian", "logseq", "joplin-desktop", "okteta", "ghex", "wxhexeditor", "imhex", "bless", "notepad", "wordpad", "ultraedit", "editplus", "nova", "gobby"]),
  ...editorTable({ gui: true, values: ["w", "workdir"], writes: ["conf-dir", "project"], query: ["v"] }, ["spyder"]),
  ...editorTable({ gui: true, values: ["r", "t"], query: ["v"] }, ["idle", "idle3"]),
  ...editorTable({ gui: true, plus: true, values: ["l", "line", "c", "column", "n", "name", "t", "type"], query: ["v"], multi: { diff: 2 } }, ["bbedit", "mate", "textmate"]),
  ...editorTable({ gui: true, values: ["l", "c", "n", "t", "titleTab"], readonly: ["ro", "readonly"], query: ["v"] }, ["notepad++"]),
  ...editorTable({ system: "/etc/sudoers", values: ["f", "file"], writes: ["x", "export"], query: ["c", "check"] }, ["visudo"]),
  ...editorTable({ system: "/etc/passwd", values: ["p"] }, ["vipw"]),
  ...editorTable({ system: "/etc/group" }, ["vigr"]),
};

const editorCommandWrites = (verb: string, command: string): { targets: string[]; bare: boolean } => {
  const out: string[] = [];
  let bare = false;
  if (verb === "emacs" || verb === "xemacs" || verb === "emacsclient" || verb === "mg" || verb === "zile") {
    for (const match of command.matchAll(/\((?:write-file|append-to-file|with-temp-file)\s+"([^"]+)"/g)) out.push(match[1]!);
    for (const match of command.matchAll(/\(write-region\s+[^)]*?"([^"]+)"\s*\)/g)) out.push(match[1]!);
    if (/\(save-(?:buffer|some-buffers)\b/.test(command)) {
      for (const match of command.matchAll(/\((?:find-file|find-file-noselect|set-visited-file-name)\s+"([^"]+)"/g)) out.push(match[1]!);
      if (out.length === 0) bare = true;
    }
    return { targets: out, bare };
  }
  if (verb === "kak" || verb === "kakoune") {
    for (const match of command.matchAll(/(?:^|[;\n])\s*(?:write|w)(?:\s+-\w+)*\s+([^\s;]+)/g)) out.push(match[1]!);
    if (/(?:^|[;\n])\s*(?:write|w)(?:\s+-\w+)*\s*(?:$|[;\n])/.test(command)) bare = true;
    return { targets: out, bare };
  }
  for (const match of command.matchAll(/(?:^|[|;\n]|<[^>]+>:|:)\s*(?:silent!?\s+)?(?:write|wq|saveas|xit|update|sav|up|x|w)!?(?:\s+(?:>>\s*)?(?:\+\+[^\s]+\s+)*([^\s|;]+))?/g)) {
    if (match[1] && !match[1].startsWith("+") && !/^\d+$/.test(match[1])) out.push(match[1]);
    else if (!match[1]) bare = true;
  }
  return { targets: out, bare };
};

function editorWrites(words: string[], dir: string): string[] {
  let at = 0;
  if (/^(?:busybox|toybox|coreutils)$/.test(words[at] ?? "") && words[at + 1] !== undefined && !words[at + 1]!.startsWith("-")) at++;
  else if (words[at] === "timeout") {
    at++;
    const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
    for (; words[at]?.startsWith("-"); at++) {
      if (words[at] === "--") { at++; break; }
      if (!words[at]!.includes("=") && values.has(words[at]!)) at++;
    }
    if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
  }
  const verb = path.basename(words[at] ?? "");
  const spec = EDITORS[verb];
  if (!spec) return [];
  const args = words.slice(at + 1).map((word) =>
    /^(?:emacs|xemacs|mg|zile|emacsclient)$/.test(verb)
    && /^-(?:batch|eval|load|version|help|nw|chdir|directory|init-directory|script|funcall|execute|user|daemon|bg-daemon|fg-daemon|no-window-system|quick|debug-init)(?:=|$)/.test(word)
      ? `-${word}` : word);
  const operands: string[] = [], written: string[] = [], commands: string[] = [];
  let base = dir, ended = false, readonly = spec.never === true, query = false, remote = false, system = spec.system;
  const clean = (target: string) => {
    const stripped = spec.stripLine ? target.replace(/^(.*[A-Za-z].*?):\d+(?::\d+)?$/, "$1") : target;
    return stripped.replace(/^~(?=$|\/)/, os.homedir());
  };
  const addOperand = (target: string) => {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^\/[a-z]+:/.test(target)) { remote = true; return; }
    if (target === "-" || target === "") return;
    operands.push(clean(target));
  };
  const addWritten = (target: string | undefined) => {
    if (target !== undefined && target !== "-" && target !== "") written.push(clean(target));
  };
  const named = (list: string[] | undefined, name: string) => list?.includes(name) ?? false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (!ended && spec.plus && word.startsWith("+")) {
      commands.push(word.slice(1));
      continue;
    }
    if (!ended && i === 0 && /^(?:idea|webstorm|pycharm|goland|phpstorm|rubymine|clion|rider|datagrip|rustrover|android-studio|studio)$/.test(verb) && spec.multi?.[word] !== undefined) {
      const count = spec.multi[word]!;
      const taken: string[] = [];
      while (taken.length < count && args[i + 1] !== undefined) taken.push(args[++i]!);
      if (word === "merge") addWritten(taken.at(-1));
      else taken.forEach(addOperand);
      continue;
    }
    if (ended || word === "-" || !word.startsWith("-")) { addOperand(word); continue; }
    if (word === "--") { ended = true; continue; }
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const attached = eq === -1 ? undefined : body.slice(eq + 1);
      const take = () => attached ?? args[++i];
      if (name === "help" || name === "version" || named(spec.query, name)) { query = true; if (attached === undefined && named(spec.query, name) && spec.multi?.[name]) i += spec.multi[name]!; continue; }
      if (name === "readonly" || name === "read-only" || name === "view" || named(spec.readonly, name)) { readonly = true; continue; }
      if (named(spec.commands, name)) { commands.push(take() ?? ""); continue; }
      if (spec.multi?.[name] !== undefined) {
        const count = spec.multi[name]!;
        const taken: string[] = [];
        if (attached !== undefined) taken.push(attached);
        while (taken.length < count && args[i + 1] !== undefined) taken.push(args[++i]!);
        if (name === "merge") addWritten(taken.at(-1));
        else if (name !== "plugin") taken.forEach(addOperand);
        continue;
      }
      if (named(spec.writes, name)) { addWritten(take()); continue; }
      if (named(spec.values, name)) {
        const value = take();
        if ((name === "chdir" || name === "working-dir") && value) base = path.resolve(base, clean(value));
        if (name === "script") written.push(".");
        if (verb === "visudo" && (name === "f" || name === "file")) addWritten(value);
        if ((verb === "vipw" || verb === "vigr") && value && /^[psg]$/.test(name)) addWritten(value);
        continue;
      }
      continue;
    }
    const body = word.slice(1);
    if (body === "batch" || body === "es" || body === "Es") continue;
    if (named(spec.query, body) || named(spec.readonly, body)) {
      if (named(spec.query, body)) query = true; else readonly = true;
      continue;
    }
    if (named(spec.commands, body) || named(spec.writes, body) || named(spec.values, body) || spec.multi?.[body] !== undefined) {
      if (named(spec.commands, body)) commands.push(args[++i] ?? "");
      else if (spec.multi?.[body] !== undefined) {
        const count = spec.multi[body]!;
        const taken: string[] = [];
        while (taken.length < count && args[i + 1] !== undefined) taken.push(args[++i]!);
        if (body === "merge") addWritten(taken.at(-1));
        else if (body !== "plugin") taken.forEach(addOperand);
      } else if (named(spec.writes, body)) addWritten(args[++i]);
      else {
        const value = args[++i];
        if (verb === "visudo" && body === "f") addWritten(value);
        if ((verb === "vipw" || verb === "vigr") && value) addWritten(value);
      }
      continue;
    }
    const letters = body;
    for (let j = 0; j < letters.length; j++) {
      const letter = letters[j]!;
      if (verb === "vipw" && letter === "s") { system = "/etc/shadow"; continue; }
      if (verb === "vipw" && letter === "g") { system = "/etc/group"; continue; }
      if (verb === "vigr" && letter === "s") { system = "/etc/gshadow"; continue; }
      if (letter === "h") { query = true; continue; }
      if (named(spec.query, letter)) { query = true; continue; }
      if (named(spec.readonly, letter)) { readonly = true; continue; }
      const takes = named(spec.commands, letter) || named(spec.writes, letter) || named(spec.values, letter);
      if (!takes) continue;
      const attached = letters.slice(j + 1).replace(/^=/, "");
      const value = attached !== "" ? attached : args[++i];
      if (named(spec.commands, letter)) commands.push(value ?? "");
      else if (named(spec.writes, letter)) addWritten(value);
      else if (verb === "visudo" && letter === "f") addWritten(value);
      else if ((verb === "vipw" || verb === "vigr") && value) addWritten(value);
      break;
    }
  }
  if (query) return [];
  const command = editorCommandWrites(verb, commands.join("\n"));
  written.push(...command.targets);
  if (readonly) {
    const targets = [...written, ...(command.bare ? operands.slice(0, 1) : [])];
    return [...new Set(targets.map((target) => path.resolve(base, target)))];
  }
  const targets = [...operands, ...written];
  if (targets.length === 0 && spec.gui && !remote) targets.push(".");
  if (targets.length === 0 && system) targets.push(system);
  return [...new Set(targets.map((target) => path.resolve(base, target)))];
}

export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...editorWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
