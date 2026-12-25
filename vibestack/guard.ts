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

interface DocSpec {
  mode: string;
  ext?: string;
  outLong?: string[];
  outShort?: string;
  dirLong?: string[];
  dirShort?: string;
  sideLong?: string[];
  sideShort?: string;
  valueLong?: string[];
  valueShort?: string;
  stop?: string[];
}

const DOCUMENT: Record<string, DocSpec> = {
  pandoc: {
    mode: "named", outLong: ["output"], outShort: "o", sideLong: ["extract-media", "log"],
    valueLong: ["from", "to", "read", "write", "data-dir", "metadata", "metadata-file", "variable", "template", "css", "include-in-header", "include-before-body", "include-after-body", "reference-doc", "reference-odt", "reference-pptx", "syntax-definition", "highlight-style", "pdf-engine", "pdf-engine-opt", "filter", "lua-filter", "bibliography", "csl", "citation-abbreviations", "mathjax", "katex", "webtex", "toc-depth", "number-offset", "top-level-division", "slide-level", "reference-location", "tab-stop", "wrap", "columns", "dpi", "eol", "ipynb-output", "resource-path", "request-header", "abbreviations", "default-image-extension", "shift-heading-level-by", "base-header-level", "title-prefix", "id-prefix", "epub-cover-image", "epub-metadata", "epub-embed-font", "epub-chapter-level", "epub-subdirectory", "chunk-template", "split-level", "trace", "verbosity"],
    valueShort: "ftrwVHMABcD",
    stop: ["--help", "-h", "--version", "--list-input-formats", "--list-output-formats", "--list-extensions", "--list-highlight-languages", "--list-highlight-styles", "--print-default-template", "--print-default-data-file", "--print-highlight-style", "--bash-completion"],
  },
  soffice: {
    mode: "convert", dirLong: ["outdir"],
    valueLong: ["convert-to", "infilter", "env", "accept", "unaccept", "language", "pidfile", "version", "convert-to", "printer-name"],
    stop: ["--help", "-h", "--version"],
  },
  typst: {
    mode: "compile", ext: "pdf",
    valueLong: ["format", "font-path", "input", "ppi", "pages", "pdf-standard", "creation-timestamp", "diagnostic-format", "jobs", "root", "package-path", "package-cache-path", "cert"],
    valueShort: "f",
    stop: ["--help", "-h", "--version", "-V"],
  },
  tectonic: {
    mode: "derived", ext: "pdf", dirLong: ["outdir"],
    valueLong: ["outdir", "outfmt", "format", "bundle", "web-bundle", "pass", "reruns", "chatter", "color"],
    valueShort: "ZX",
    stop: ["--help", "-h", "--version", "-V"],
  },
  pdflatex: { mode: "tex", ext: "pdf" },
  xelatex: { mode: "tex", ext: "pdf" },
  lualatex: { mode: "tex", ext: "pdf" },
  latex: { mode: "tex", ext: "dvi" },
  wkhtmltopdf: {
    mode: "last",
    valueLong: ["page-size", "page-width", "page-height", "orientation", "margin-top", "margin-bottom", "margin-left", "margin-right", "encoding", "user-style-sheet", "zoom", "dpi", "image-dpi", "image-quality", "javascript-delay", "window-status", "cookie", "custom-header", "username", "password", "proxy", "ssl-crt-path", "ssl-key-path", "ssl-key-password", "run-script", "title", "header-left", "header-center", "header-right", "header-font-name", "header-font-size", "header-spacing", "footer-left", "footer-center", "footer-right", "footer-font-name", "footer-font-size", "footer-spacing", "cover", "toc-header-text", "xsl-style-sheet", "allow", "cache-dir", "cookie-jar", "replace", "minimum-font-size"],
    valueShort: "sO",
    stop: ["--help", "-h", "--version", "-V", "--extended-help", "--manpage", "--readme", "--htmldoc"],
  },
  weasyprint: {
    mode: "pair",
    valueLong: ["format", "encoding", "stylesheet", "media-type", "base-url", "attachment", "pdf-variant", "pdf-version", "pdf-identifier", "cache-folder", "timeout", "allowed-protocols", "dpi", "jpeg-quality"],
    valueShort: "fseamu",
    stop: ["--help", "-h", "--version"],
  },
  asciidoctor: {
    mode: "asciidoc", ext: "html", outLong: ["out-file"], outShort: "o", dirLong: ["destination-dir"], dirShort: "D",
    valueLong: ["backend", "doctype", "attribute", "require", "template-dir", "template-engine", "base-dir", "source-dir", "safe-mode", "failure-level", "log-level"],
    valueShort: "bdaSr",
    stop: ["--help", "-h", "--version", "-V"],
  },
  "ebook-convert": {
    mode: "pair",
    valueLong: ["title", "authors", "author-sort", "publisher", "series", "series-index", "isbn", "tags", "comments", "language", "cover", "read-metadata-from-opf", "input-profile", "output-profile", "base-font-size", "font-size-mapping", "minimum-line-height", "line-height", "margin-top", "margin-bottom", "margin-left", "margin-right", "embed-font-family", "extra-css", "filter-css", "level1-toc", "level2-toc", "level3-toc", "toc-title", "max-toc-links", "chapter", "chapter-mark", "page-breaks-before", "pdf-page-size", "pdf-default-font-size", "pdf-mono-font-size", "pdf-serif-family", "pdf-sans-family", "pdf-mono-family", "pdf-page-margin-left", "pdf-page-margin-right", "pdf-page-margin-top", "pdf-page-margin-bottom", "epub-version", "epub-cover-image-size"],
    stop: ["--help", "-h", "--version"],
  },
  qpdf: {
    mode: "pair",
    valueLong: ["password", "encrypt", "pages", "collate", "split-pages", "object-streams", "stream-data", "compression-level", "decode-level", "json-key", "json-object", "object", "show-object", "add-attachment", "remove-attachment", "copy-attachments-from", "attachment", "key", "password-mode", "input-encoding", "static-id", "static-aes-iv", "keep-files-open-threshold", "job-json-file", "rotate", "underlay", "overlay", "from", "to", "repeat", "min-version", "force-version", "ii-min-bytes", "max-inline-image-size"],
    stop: ["--help", "-h", "--version", "--check", "--is-encrypted", "--requires-password", "--show-encryption", "--show-npages", "--list-attachments", "--check-linearization", "--show-linearization", "--json-help", "--job-json-help"],
  },
  pdftk: { mode: "keyword", stop: ["--help", "-h", "--version"] },
  pdfunite: { mode: "last", stop: ["--help", "-h", "-v", "--version"] },
  pdfseparate: { mode: "pair", valueShort: "fl", stop: ["--help", "-h", "-v", "--version"] },
  mutool: { mode: "mutool", outShort: "o", valueShort: "rAWCHFp", stop: ["--help", "-h"] },
  gs: { mode: "ghostscript", outShort: "o", valueShort: "sdI", stop: ["--help", "-h", "--version"] },
  ghostscript: { mode: "ghostscript", outShort: "o", valueShort: "sdI", stop: ["--help", "-h", "--version"] },
};
const RST: DocSpec = {
  mode: "pair",
  valueLong: ["stylesheet", "stylesheet-path", "template", "input-encoding", "output-encoding", "language", "tab-width", "footnote-references", "attribution", "initial-header-level", "field-name-limit", "option-limit", "report-level", "halt-level", "warning-stream", "title", "generator", "date", "time", "source-link", "source-url", "toc-entry-backlinks", "footnote-backlinks", "section-numbering", "embed-stylesheet", "link-stylesheet", "syntax-highlight", "math-output", "strip-comments", "strip-elements-with-class", "strip-class", "traceback", "expose-internal-attribute", "cloak-email-addresses", "file-insertion-enabled", "raw-enabled", "report", "halt", "strict", "lax", "pep-references", "rfc-references", "pep-base-url", "pep-file-url-template", "rfc-base-url", "smart-quotes", "smartquotes-locales", "word-level-inline-markup", "character-level-inline-markup", "sectsubtitle-xform", "doctitle-xform", "section-subtitles", "strip-elements", "config", "infile", "outfile"],
};
for (const name of ["rst2html", "rst2html5", "rst2latex", "rst2xetex", "rst2man", "rst2odt", "rst2xml", "rst2pseudoxml"]) DOCUMENT[name] = RST;
DOCUMENT.libreoffice = DOCUMENT.soffice!;

const docUsable = (target: string) => target !== "" && target !== "-" && !/^[A-Za-z][\w+.-]*:\/\//.test(target)
  && !/^\/dev\/(?:null|stdout|stderr|fd\/\d+)$/.test(target) && !/[$`]/.test(target) && !/^~[^/]/.test(target);

const docExpand = (target: string) => target === "~" ? os.homedir() : target.replace(/^~\//, `${os.homedir()}/`);

const docJoin = (dir: string | undefined, target: string) => dir && !path.isAbsolute(target) ? path.join(docExpand(dir), docExpand(target)) : docExpand(target);

const docDerived = (input: string, ext: string, dir?: string) => {
  const base = path.basename(input).replace(/\.[^.]+$/, "");
  const name = `${base}.${ext}`;
  return dir ? path.join(docExpand(dir), name) : path.join(path.dirname(docExpand(input)), name);
};

function documentWrites(verb: string, rest: string[]): string[] {
  const spec = Object.hasOwn(DOCUMENT, verb) ? DOCUMENT[verb]! : undefined;
  if (!spec) return [];
  const stop = new Set(spec.stop ?? ["--help", "-h", "--version"]);
  if (rest.some((word) => stop.has(word))) return [];
  const outLong = new Set(spec.outLong ?? []), dirLong = new Set(spec.dirLong ?? []), sideLong = new Set(spec.sideLong ?? []);
  const valueLong = new Set([...(spec.valueLong ?? []), ...outLong, ...dirLong, ...sideLong]);
  const valueShort = new Set([...(spec.valueShort ?? ""), ...(spec.outShort ?? ""), ...(spec.dirShort ?? ""), ...(spec.sideShort ?? "")]);
  const opts = new Map<string, string[]>();
  const positionals: string[] = [];
  const record = (name: string, value: string) => opts.set(name, [...(opts.get(name) ?? []), value]);
  let literal = false;
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (literal || word === "-" || !word.startsWith("-")) { positionals.push(word); continue; }
    if (word === "--") { literal = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) record(name, word.slice(eq + 1));
      else if (valueLong.has(name) && rest[at + 1] !== undefined) record(name, rest[++at]!);
      else record(name, "");
      continue;
    }
    if (spec.mode === "tex" && word.length > 2 && /^-[A-Za-z][\w-]*(?:=.*)?$/.test(word)) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(1) : word.slice(1, eq);
      const texValues = new Set(["jobname", "output-directory", "aux-directory", "interaction", "synctex", "progname", "fmt", "translate-file", "cnf-line", "kpathsea-debug", "output-format", "enc", "mltex", "etex", "pdftex", "luatex", "xetex"]);
      if (eq !== -1) record(name, word.slice(eq + 1));
      else if (texValues.has(name) && rest[at + 1] !== undefined) record(name, rest[++at]!);
      else record(name, "");
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if (valueShort.has(letter)) {
        const attached = letters.slice(i + 1).replace(/^=/, "");
        record(letter, attached !== "" ? attached : rest[at + 1] !== undefined ? rest[++at]! : "");
        break;
      }
      record(letter, "");
    }
  }
  const named = (longs: Set<string>, short?: string) => [...longs].flatMap((name) => opts.get(name) ?? []).concat(short ? [...short].flatMap((letter) => opts.get(letter) ?? []) : []);
  const outs = named(outLong, spec.outShort);
  const dirs = named(dirLong, spec.dirShort);
  const dir = dirs.at(-1);
  const sides = named(sideLong, spec.sideShort);
  const targets: string[] = [];
  if (spec.mode === "named") targets.push(...outs);
  else if (spec.mode === "convert") {
    const format = opts.get("convert-to")?.at(-1);
    if (format) for (const input of positionals) if (docUsable(input)) targets.push(docDerived(input, format.split(":")[0]!, dir ?? "."));
  } else if (spec.mode === "compile") {
    if ((positionals[0] === "compile" || positionals[0] === "watch") && positionals[1] && docUsable(positionals[1])) {
      const format = (opts.get("format") ?? opts.get("f"))?.at(-1) ?? spec.ext!;
      targets.push(positionals[2] ?? docDerived(positionals[1], format));
    }
  } else if (spec.mode === "derived") {
    for (const input of positionals.filter((word) => word !== "compile")) if (docUsable(input)) targets.push(docDerived(input, spec.ext!, dir ?? "."));
  } else if (spec.mode === "tex") {
    const job = opts.get("jobname")?.at(-1);
    const outDir = opts.get("output-directory")?.at(-1);
    const draft = opts.has("draftmode");
    const ext = opts.get("output-format")?.at(-1) ?? spec.ext!;
    const input = positionals.find((word) => !word.startsWith("\\"));
    if (input && docUsable(input) && !draft) {
      const name = `${job ? path.basename(job) : path.basename(input).replace(/\.[^.]+$/, "")}.${ext}`;
      targets.push(outDir ? path.join(docExpand(outDir), name) : name);
    }
  } else if (spec.mode === "asciidoc") {
    const backend = (opts.get("backend") ?? opts.get("b"))?.at(-1);
    const ext = backend === "docbook" || backend === "docbook5" ? "xml" : backend === "pdf" ? "pdf" : backend === "manpage" ? "1" : spec.ext!;
    if (outs.length) targets.push(...outs.map((out) => docJoin(dir, out)));
    else for (const input of positionals) if (docUsable(input)) targets.push(docDerived(input, ext, dir));
  } else if (spec.mode === "last") {
    if (positionals.length >= 2) targets.push(positionals.at(-1)!);
  } else if (spec.mode === "pair") {
    if (opts.has("replace-input") && positionals[0]) targets.push(positionals[0]);
    else if (opts.has("encrypt") && positionals.length >= 2) targets.push(positionals.at(-1)!);
    else if (positionals.length >= 2) targets.push(positionals[1]!);
  } else if (spec.mode === "keyword") {
    const at = positionals.indexOf("output");
    if (at !== -1 && positionals[at + 1]) targets.push(positionals[at + 1]!);
  } else if (spec.mode === "mutool") {
    if (positionals[0] === "draw" || positionals[0] === "convert") targets.push(...outs);
    else if (positionals[0] === "clean" && positionals[2]) targets.push(positionals[2]!);
  } else if (spec.mode === "ghostscript") {
    targets.push(...outs);
    for (const value of opts.get("s") ?? []) if (value.startsWith("OutputFile=")) targets.push(value.slice(11));
  }
  return [...targets, ...sides].filter(docUsable).map(docExpand);
}


/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...documentWrites(verb ?? "", rest)].filter(Boolean).map((target) => path.resolve(dir, target));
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
