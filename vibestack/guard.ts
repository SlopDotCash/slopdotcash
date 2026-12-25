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

type DocMode = "named" | "convert" | "typst" | "latex" | "last" | "keyword" | "prefix" | "site" | "mutool" | "gs";
interface DocSpec {
  mode: DocMode;
  out?: string[];
  dir?: string[];
  side?: string[];
  values?: string[];
  query?: string[];
  flags?: string[];
  ext?: string;
  derived?: "cwd" | "beside" | "dir";
}
interface ParsedDoc { pos: string[]; opts: Map<string, string[]>; flags: Set<string> }

const DOCUMENT: Record<string, DocSpec> = {
  pandoc: { mode: "named", out: ["o", "output"], dir: ["extract-media"], side: ["log"], values: ["f", "from", "t", "to", "template", "c", "css", "M", "metadata", "metadata-file", "V", "variable", "bibliography", "csl", "reference-doc", "reference-location", "highlight-style", "syntax-definition", "H", "include-in-header", "B", "include-before-body", "A", "include-after-body", "F", "filter", "L", "lua-filter", "data-dir", "resource-path", "dpi", "columns", "tab-stop", "eol", "wrap", "pdf-engine", "pdf-engine-opt", "title-prefix", "id-prefix", "shift-heading-level-by", "request-header", "verbosity"], query: ["v", "version", "help", "list-input-formats", "list-output-formats", "list-extensions", "list-highlight-languages", "list-highlight-styles", "print-default-template", "print-default-data-file", "print-highlight-style"] },
  soffice: { mode: "convert", dir: ["outdir"], values: ["convert-to", "infilter", "env", "accept", "language", "pidfile"], query: ["help", "version", "cat", "show", "convert-to-help"] },
  libreoffice: { mode: "convert", dir: ["outdir"], values: ["convert-to", "infilter", "env", "accept", "language", "pidfile"], query: ["help", "version", "cat", "show"] },
  typst: { mode: "typst", side: ["deps"], values: ["f", "format", "root", "font-path", "input", "package-path", "package-cache-path", "creation-timestamp", "pages", "pdf-standard", "ppi", "deps-format", "j", "jobs", "features", "diagnostic-format", "cert"], query: ["help", "version"] },
  tectonic: { mode: "named", dir: ["outdir"], ext: "pdf", derived: "cwd", values: ["bundle", "web-bundle", "pass", "reruns", "Z"], query: ["help", "version"] },
  wkhtmltopdf: { mode: "last", values: ["page-size", "s", "page-height", "page-width", "O", "orientation", "margin-top", "T", "margin-bottom", "B", "margin-left", "L", "margin-right", "R", "encoding", "zoom", "dpi", "image-quality", "image-dpi", "javascript-delay", "window-status", "custom-header", "cookie", "username", "password", "proxy", "viewport-size", "header-html", "footer-html", "header-spacing", "footer-spacing", "header-font-name", "footer-font-name", "header-font-size", "footer-font-size", "header-left", "header-center", "header-right", "footer-left", "footer-center", "footer-right", "title", "minimum-font-size", "user-style-sheet", "run-script", "load-error-handling", "load-media-error-handling", "allow", "cache-dir", "cookie-jar", "ssl-crt-path", "ssl-key-path", "ssl-key-password"], query: ["help", "version", "extended-help", "readme", "license"] },
  wkhtmltoimage: { mode: "last", values: ["format", "f", "height", "width", "quality", "encoding", "zoom", "crop-h", "crop-w", "crop-x", "crop-y", "javascript-delay", "window-status", "custom-header", "cookie", "username", "password", "proxy", "viewport-size", "user-style-sheet", "run-script", "load-error-handling", "load-media-error-handling", "allow", "cache-dir", "cookie-jar"], query: ["help", "version", "extended-help"] },
  weasyprint: { mode: "last", values: ["s", "stylesheet", "a", "attachment", "m", "media-type", "base-url", "encoding", "e", "pdf-variant", "pdf-version", "dpi", "r", "resolution", "jpeg-quality", "timeout", "allowed-protocols", "cache-folder", "font-config", "optimize-size"], query: ["help", "version"] },
  asciidoctor: { mode: "named", out: ["o", "out-file"], dir: ["D", "destination-dir"], ext: "html", derived: "cwd", values: ["b", "backend", "a", "attribute", "r", "require", "T", "template-dir", "E", "template-engine", "B", "base-dir", "d", "doctype", "e", "eruby", "I", "load-path", "R", "source-dir", "S", "safe-mode", "failure-level", "log-level"], query: ["help", "version"] },
  "asciidoctor-pdf": { mode: "named", out: ["o", "out-file"], dir: ["D", "destination-dir"], ext: "pdf", derived: "cwd", values: ["b", "backend", "a", "attribute", "r", "require", "T", "template-dir", "E", "template-engine", "B", "base-dir", "d", "doctype", "I", "load-path", "R", "source-dir", "S", "safe-mode", "failure-level", "log-level"], query: ["help", "version"] },
  "ebook-convert": { mode: "last", values: ["output-profile", "input-profile", "title", "authors", "author-sort", "book-producer", "comments", "cover", "isbn", "language", "publisher", "rating", "series", "series-index", "tags", "timestamp", "chapter", "chapter-mark", "page-breaks-before", "max-levels", "toc-threshold", "toc-filter", "extra-css", "filter-css", "base-font-size", "font-size-mapping", "line-height", "margin-top", "margin-bottom", "margin-left", "margin-right", "paper-size", "pdf-header-template", "pdf-footer-template", "pdf-sans-family", "pdf-serif-family", "pdf-mono-family", "pdf-default-font-size", "pdf-mono-font-size", "pdf-page-margin-top", "pdf-page-margin-bottom", "pdf-page-margin-left", "pdf-page-margin-right", "docx-page-size", "epub-version", "epub-cover", "html-unwrap-factor", "level1-toc", "level2-toc", "level3-toc", "max-toc-links", "debug-pipeline"], query: ["help", "version"] },
  qpdf: { mode: "last", values: ["password", "password-file", "encrypt", "object-streams", "stream-data", "compress-streams", "decode-level", "normalize-content", "min-version", "force-version", "pages", "split-pages", "overlay", "underlay", "to", "from", "repeat", "json-key", "json-object", "json-stream-data", "password-mode"], flags: ["replace-input", "linearize", "qdf", "decrypt", "collate", "deterministic-id", "allow-weak-crypto", "ignore-xref-streams", "suppress-recovery", "warning-exit-0", "verbose", "json"], query: ["help", "version", "check", "is-encrypted", "show-encryption", "show-npages", "show-xref", "show-object", "requires-password", "check-linearization"] },
  pdftk: { mode: "keyword", query: ["help", "version"] },
  pdfunite: { mode: "last", query: ["help", "version"] },
  pdfseparate: { mode: "prefix", values: ["f", "l", "opw", "upw"], query: ["help", "version"] },
  pdftocairo: { mode: "prefix", values: ["f", "l", "r", "rx", "ry", "x", "y", "W", "H", "sz", "scale-to", "scale-to-x", "scale-to-y", "opw", "upw", "icc", "jpegopt", "tiffcompression", "thinlinemode"], flags: ["png", "jpeg", "tiff", "pdf", "svg", "ps", "eps", "level2", "level3", "gray", "mono", "transp", "cropbox", "origpagesizes", "singlefile", "antialias", "aa", "aaVector", "o", "e"], query: ["help", "version"] },
  pdfimages: { mode: "prefix", values: ["f", "l", "opw", "upw"], query: ["help", "version"] },
  pdftotext: { mode: "last", values: ["f", "l", "r", "x", "y", "W", "H", "opw", "upw", "eol", "enc", "colspacing", "fixed"], query: ["help", "version"] },
  pdftohtml: { mode: "last", values: ["f", "l", "zoom", "opw", "upw", "enc", "wbt"], query: ["help", "version"] },
  mutool: { mode: "mutool", out: ["o"], values: ["F", "r", "O", "p", "G", "A", "W", "H", "c"], query: ["help", "version"] },
  gs: { mode: "gs", query: ["help", "version", "h"] },
  ghostscript: { mode: "gs", query: ["help", "version", "h"] },
  marp: { mode: "named", out: ["o", "output"], values: ["c", "config-file", "theme", "theme-set", "engine", "input-dir", "image-scale", "jpeg-quality", "browser", "browser-path", "browser-protocol", "browser-timeout", "template", "title", "description", "author", "keywords", "url", "og-image", "parallel"], query: ["help", "version"] },
  quarto: { mode: "site", out: ["output"], dir: ["output-dir"], values: ["to", "profile", "execute-dir", "cache-dir", "log", "log-level", "pandoc-args", "metadata", "metadata-file", "M", "P", "execute-param", "execute-params"], query: ["help", "version"] },
  "sphinx-build": { mode: "site", dir: ["d", "doctree-dir"], values: ["b", "builder", "c", "conf-dir", "D", "define", "t", "tag", "j", "jobs", "w", "warning-file", "confoverride"], query: ["help", "version"] },
  mkdocs: { mode: "site", dir: ["d", "site-dir"], values: ["f", "config-file", "theme", "theme-dir"], query: ["help", "version"] },
  hugo: { mode: "site", dir: ["d", "destination"], values: ["b", "baseURL", "t", "theme", "themesDir", "config", "configDir", "contentDir", "layoutDir", "dataDir", "archetypeDir", "assetDir", "cacheDir", "resourceDir", "staticDir", "publishDir", "environment", "e", "logLevel", "s", "source", "disableKinds", "renderSegments", "poll"], query: ["help", "version"] },
  makeinfo: { mode: "named", out: ["o", "output"], values: ["I", "include", "error-limit", "fill-column", "footnote-style", "paragraph-indent", "document-language", "document-encoding", "document-description", "document-title", "css-ref", "css-include", "split-size", "init-file", "set-customization-variable", "c", "macro-expand"], query: ["help", "version"] },
  texi2any: { mode: "named", out: ["o", "output"], values: ["I", "include", "error-limit", "fill-column", "footnote-style", "paragraph-indent", "document-language", "document-encoding", "css-ref", "css-include", "split-size", "init-file", "set-customization-variable", "c", "macro-expand"], query: ["help", "version"] },
  texi2pdf: { mode: "named", out: ["o", "output"], dir: ["build-dir"], ext: "pdf", derived: "cwd", values: ["I", "include"], query: ["help", "version"] },
  dblatex: { mode: "named", out: ["o", "output"], values: ["t", "type", "p", "param", "s", "style", "b", "backend", "f", "format", "i", "input-format", "I", "include", "P", "T", "template", "x", "xslt", "fig-path"], query: ["help", "version"] },
  enscript: { mode: "named", out: ["o", "output"], values: ["d", "printer", "f", "font", "F", "header-font", "header", "footer", "margins", "media", "M", "n", "copies", "T", "tabsize", "u", "underlay", "U", "nup", "W", "language", "columns", "L", "lines-per-page", "J", "job-title", "e", "escapes", "E", "highlight", "i", "indent", "I", "filter", "s", "baselineskip", "X", "encoding", "t", "title"], query: ["help", "version"] },
  a2ps: { mode: "named", out: ["o", "output"], values: ["P", "printer", "f", "font-size", "F", "font", "header", "footer", "margins", "media", "M", "n", "copies", "T", "tabsize", "u", "underlay", "U", "nup", "W", "language", "columns", "L", "lines-per-page", "J", "job-title", "e", "escapes", "E", "pretty-print", "i", "indent", "I", "filter", "s", "baselineskip", "X", "encoding", "t", "title"], query: ["help", "version"] },
};

const LATEX: DocSpec = { mode: "latex", dir: ["output-directory", "aux-directory"], values: ["jobname", "output-format", "interaction", "synctex", "translate-file", "fmt", "progname", "kpathsea-debug", "cnf-line", "output-comment", "max-print-line"], flags: ["draftmode", "shell-escape", "no-shell-escape", "recorder", "file-line-error", "no-file-line-error", "halt-on-error", "src-specials", "etex", "mltex", "ini", "ipc", "ipc-start", "parse-first-line", "time-statistics", "8bit", "enc"], query: ["help", "version"] };

function parseDoc(args: string[], spec: DocSpec): ParsedDoc {
  const valueNames = new Set([...(spec.out ?? []), ...(spec.dir ?? []), ...(spec.side ?? []), ...(spec.values ?? [])]);
  const pos: string[] = [], opts = new Map<string, string[]>(), flags = new Set<string>();
  const put = (name: string, value: string) => opts.set(name, [...(opts.get(name) ?? []), value]);
  let rest = false;
  for (let at = 0; at < args.length; at++) {
    const arg = args[at]!;
    if (rest || arg === "-" || !arg.startsWith("-") || /^-\d/.test(arg)) { pos.push(arg); continue; }
    if (arg === "--") { rest = true; continue; }
    const long = arg.startsWith("--") ? arg.slice(2) : arg.slice(1);
    const eq = long.indexOf("=");
    const name = eq === -1 ? long : long.slice(0, eq);
    if (name.length > 1 && ((spec.flags ?? []).includes(name) || (spec.query ?? []).includes(name))) { flags.add(name); continue; }
    if ((arg.startsWith("--") || name.length > 1) && valueNames.has(name)) {
      put(name, eq === -1 ? args[++at] ?? "" : long.slice(eq + 1));
      continue;
    }
    if (arg.startsWith("--") || (name.length > 1 && name.includes("-"))) { flags.add(name); continue; }
    if (name.length > 1 && valueNames.has(name)) { put(name, eq === -1 ? args[++at] ?? "" : long.slice(eq + 1)); continue; }
    const letters = eq === -1 ? long : long.slice(0, eq);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if (valueNames.has(letter)) {
        const tail = letters.slice(i + 1).replace(/^=/, "");
        put(letter, tail || (eq === -1 ? args[++at] ?? "" : long.slice(eq + 1)));
        break;
      }
      flags.add(letter);
      if (i === letters.length - 1 && eq !== -1) flags.add(name);
    }
  }
  return { pos, opts, flags };
}

const localDoc = (target: string | undefined): string | undefined =>
  target && target !== "-" && target !== "/dev/stdout" && target !== "/dev/null" && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) ? target : undefined;
const docOpt = (parsed: ParsedDoc, names: string[] = []): string[] => names.flatMap((name) => parsed.opts.get(name) ?? []);
const docStem = (input: string) => path.basename(input).replace(/\.[^.]+$/, "");
const derivedDoc = (input: string | undefined, ext: string, dir: string | undefined, beside: boolean): string | undefined => {
  if (!input || input === "-" || /^[a-z][a-z0-9+.-]*:\/\//i.test(input)) return undefined;
  const name = `${docStem(input)}.${ext}`;
  return dir ? path.join(dir, name) : beside ? path.join(path.dirname(input), name) : name;
};

function documentWrites(verb: string, args: string[]): string[] {
  const spec = DOCUMENT[verb] ?? (/^(?:pdflatex|xelatex|lualatex|dvilualatex|u?platex|latex)$/.test(verb) ? LATEX : /^rst2[a-z]+$/.test(verb) ? { mode: "last" as DocMode, values: ["stylesheet", "stylesheet-path", "template", "language", "input-encoding", "output-encoding", "tab-width", "report", "halt", "source-link", "source-url", "toc-entry-backlinks", "footnote-backlinks", "section-numbering", "strip-comments", "strip-elements-with-class", "initial-header-level", "field-name-limit", "option-limit", "no-doc-title", "no-doc-info", "no-file-insertion", "no-raw", "cloak-email-addresses", "error-encoding", "output-encoding-error-handler", "embed-stylesheet", "link-stylesheet", "math-output", "xml-declaration", "doctype-declaration", "indents", "newlines", "output"], query: ["help", "version"] } : undefined);
  if (!spec) return [];
  if (spec.mode === "gs") {
    if (args.some((arg) => /^(?:--help|--version|-h|-v|--version)$/.test(arg))) return [];
    const found: string[] = [];
    for (let at = 0; at < args.length; at++) {
      const arg = args[at]!;
      if (arg === "-o") found.push(args[++at] ?? "");
      else if (arg.startsWith("-o") && arg.length > 2) found.push(arg.slice(2));
      else if (arg.startsWith("-sOutputFile=")) found.push(arg.slice("-sOutputFile=".length));
      else if (arg === "-sOutputFile") found.push(args[++at] ?? "");
    }
    return [...new Set(found.map(localDoc).filter((target): target is string => Boolean(target)))];
  }
  let body = args;
  if (spec.mode === "typst") {
    if (!/^(?:compile|watch|c|w)$/.test(args[0] ?? "")) return [];
    body = args.slice(1);
  }
  if (spec.mode === "mutool") {
    const sub = args[0] ?? "";
    if (!/^(?:draw|convert|clean|merge)$/.test(sub)) return [];
    body = args.slice(1);
    const parsed = parseDoc(body, spec);
    if ([...parsed.flags].some((flag) => (spec.query ?? []).includes(flag))) return [];
    if (sub === "clean") return [localDoc(parsed.pos.at(-1))].filter((target): target is string => Boolean(target && parsed.pos.length >= 2));
    return [...new Set(docOpt(parsed, spec.out).map(localDoc).filter((target): target is string => Boolean(target)))];
  }
  if (verb === "quarto" && args[0] !== "render") return [];
  if (verb === "mkdocs" && args[0] !== "build") return [];
  if (verb === "hugo" && /^(?:new|server|version|help|config|env|list|mod|gen|completion)$/.test(args[0] ?? "")) return [];
  const parsed = parseDoc(verb === "quarto" || verb === "mkdocs" ? args.slice(1) : body, spec);
  if ([...parsed.flags].some((flag) => (spec.query ?? ["help", "version"]).includes(flag))) return [];
  const side = docOpt(parsed, spec.side).map(localDoc);
  const dirs = docOpt(parsed, spec.dir).map(localDoc);
  const outs = docOpt(parsed, spec.out).map(localDoc);
  let main: (string | undefined)[] = [];
  if (spec.mode === "named") {
    main = verb.startsWith("asciidoctor") && dirs[0] && outs.length ? outs.map((out) => path.isAbsolute(out!) ? out : path.join(dirs[0]!, out!)) : [...outs, ...dirs];
    if (!outs.length && spec.ext && parsed.pos.length) {
      if (verb !== "texi2pdf") main = [];
      const backend = docOpt(parsed, ["b", "backend"]).at(-1);
      const ext = verb === "asciidoctor" && backend ? ({ html5: "html", docbook5: "xml", docbook: "xml", manpage: "1" } as Record<string, string>)[backend] ?? spec.ext : spec.ext;
      main.push(...parsed.pos.map((input) => derivedDoc(input, ext, dirs[0], spec.derived === "beside")));
    }
  } else if (spec.mode === "convert") {
    const format = docOpt(parsed, ["convert-to"]).at(-1)?.split(/[:;]/)[0]?.toLowerCase();
    if (format) main = parsed.pos.map((input) => derivedDoc(input, format, dirs[0], false));
  } else if (spec.mode === "typst") {
    const format = docOpt(parsed, ["f", "format"]).at(-1) ?? "pdf";
    main = [parsed.pos[1] ? localDoc(parsed.pos[1]) : derivedDoc(parsed.pos[0], format, undefined, true)];
  } else if (spec.mode === "latex") {
    const input = parsed.pos.find((word) => !word.startsWith("\\")) ?? /\\(?:input|include)\{([^}]+)\}/.exec(parsed.pos.join(" "))?.[1];
    const job = docOpt(parsed, ["jobname"]).at(-1) ?? (input ? docStem(input) : undefined);
    const format = docOpt(parsed, ["output-format"]).at(-1) ?? (/^(?:latex|platex|uplatex)$/.test(verb) ? "dvi" : "pdf");
    if (job) {
      const draft = parsed.flags.has("draftmode") || docOpt(parsed, ["draftmode"]).length > 0;
      main = [dirs[0] ? path.join(dirs[0], `${job}.${draft ? "aux" : format}`) : `${job}.${draft ? "aux" : format}`];
      if (docOpt(parsed, ["synctex"]).some((value) => value !== "0")) main.push(dirs[0] ? path.join(dirs[0], `${job}.synctex.gz`) : `${job}.synctex.gz`);
    }
  } else if (spec.mode === "keyword") {
    const at = parsed.pos.indexOf("output");
    main = at === -1 ? [] : [localDoc(parsed.pos[at + 1])];
  } else if (spec.mode === "prefix") {
    main = parsed.pos.length >= 2 ? [localDoc(parsed.pos.at(-1))] : [];
  } else if (spec.mode === "site") {
    if (verb === "sphinx-build") main = parsed.pos.length >= 2 ? [localDoc(parsed.pos.at(-1)), ...dirs] : [...dirs];
    else main = [...outs.map((out) => dirs[0] && !path.isAbsolute(out!) ? path.join(dirs[0], out!) : out), ...(outs.length ? [] : dirs)];
  } else {
    if (verb === "qpdf" && parsed.flags.has("replace-input")) main = [localDoc(parsed.pos[0])];
    else if (parsed.pos.length >= 2) main = [localDoc(parsed.pos.at(-1))];
    else if (verb === "pdftotext" && parsed.pos.length === 1) main = [derivedDoc(parsed.pos[0], "txt", undefined, true)];
    else if (verb === "pdftohtml" && parsed.pos.length === 1) main = [derivedDoc(parsed.pos[0], "html", undefined, true)];
    const rstOut = docOpt(parsed, ["output"]).map(localDoc);
    if (rstOut.length) main = rstOut;
  }
  return [...new Set([...main, ...side].filter((target): target is string => Boolean(target)))];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(verb ? documentWrites(verb, rest) : []), ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean).map((target) => path.resolve(dir, target));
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
