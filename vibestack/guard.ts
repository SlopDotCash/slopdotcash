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

type DocSpec = { mode: string; sub?: string[]; out?: string[]; dir?: string[]; side?: string[]; val?: string[]; flags?: string[]; query?: string[]; attached?: string[]; optional?: string[] };

interface DocParsed { pos: string[]; out: string[]; dir: string[]; side: string[]; opts: Map<string, string[]>; flags: Set<string> }

const DOC_SOFFICE: DocSpec = { mode: "soffice", dir: ["--outdir"], val: ["--convert-to", "--infilter", "--accept"], flags: ["--headless", "--norestore", "--nologo", "--invisible"], query: ["--help", "--version", "--cat"] };
const DOC_LATEX: DocSpec = { mode: "latex", dir: ["-output-directory", "--output-directory"], val: ["-jobname", "--jobname", "-output-format", "--output-format", "-interaction", "--interaction", "-fmt", "-progname", "-engine", "-aux-directory", "--aux-directory", "-include-directory", "-max-print-line"], optional: ["-synctex", "--synctex"], flags: ["-draftmode", "--draftmode", "-halt-on-error", "--halt-on-error", "-file-line-error", "--file-line-error", "-shell-escape", "--shell-escape", "-recorder", "--recorder"], query: ["-version", "--version", "-help", "--help", "-h"] };
const DOC_WKHTML: DocSpec = { mode: "last", val: ["--page-size", "-s", "--orientation", "-O", "--margin-top", "-T", "--margin-bottom", "-B", "--margin-left", "-L", "--margin-right", "-R", "--encoding", "--title", "--zoom", "--dpi", "--image-dpi", "--image-quality", "--footer-left", "--footer-center", "--footer-right", "--footer-font-name", "--footer-font-size", "--footer-spacing", "--header-left", "--header-center", "--header-right", "--header-font-name", "--header-font-size", "--header-spacing", "--cookie", "--custom-header", "--username", "--password", "--proxy", "--viewport-size", "--width", "--height", "--quality", "--crop-h", "--crop-w", "--crop-x", "--crop-y", "--javascript-delay", "--window-status", "--run-script", "--user-style-sheet", "--minimum-font-size", "--load-error-handling", "--load-media-error-handling"], flags: ["-g", "-l", "-q", "--header-line", "--footer-line", "--print-media-type", "--no-print-media-type", "--background", "--no-background", "--images", "--no-images", "--enable-javascript", "--disable-javascript", "--enable-local-file-access", "--disable-local-file-access"], query: ["--help", "--version", "-h", "-V"] };
const DOC_ASCIIDOCTOR: DocSpec = { mode: "asciidoctor", out: ["-o", "--out-file"], dir: ["-D", "--destination-dir"], val: ["-b", "--backend", "-a", "--attribute", "-r", "--require", "-T", "--template-dir", "-E", "--template-engine", "-I", "--load-path", "-e", "--eruby", "-S", "--safe-mode", "--doctype", "-d", "--failure-level", "--log-level", "-B", "--base-dir"], flags: ["-n", "--section-numbers", "-v", "--verbose", "-q", "--quiet", "--trace", "-s"], query: ["--help", "--version", "-h", "-V"] };
const DOC_MUTOOL: DocSpec = { mode: "out", sub: ["draw", "convert", "clean", "merge"], out: ["-o"], val: ["-F", "-r", "-w", "-h", "-c", "-A", "-O", "-p"], flags: ["-g", "-d", "-a", "-i", "-s", "-z"], query: ["--help", "--version"] };
const DOC_GS: DocSpec = { mode: "gs", out: ["-o"], attached: ["-d", "-s"], val: ["--permit-file-read", "--permit-file-write", "--permit-file-all"], flags: ["-q"], query: ["--help", "--version", "-h"] };
const DOC_RST: DocSpec = { mode: "last", val: ["--template", "--stylesheet", "--stylesheet-path", "--input-encoding", "-i", "--output-encoding", "-o", "--language", "-l", "--report", "-r", "--halt", "--warning", "-w", "--initial-header-level", "--field-name-limit", "--option-limit", "--footnote-references", "--attribution", "--title"], flags: ["-g", "-d", "-t", "-s", "--generator", "--date", "--time", "--source-link", "--strict", "--traceback", "--debug", "--link-stylesheet", "--embed-stylesheet", "--compact-lists", "--compact-field-lists"], query: ["--help", "--version", "-h"] };

const DOC_TOOLS: Record<string, DocSpec> = {
  pandoc: { mode: "pandoc", out: ["-o", "--output"], side: ["--extract-media", "--log"], val: ["--from", "-f", "--to", "-t", "--template", "--variable", "-V", "--metadata", "-M", "--metadata-file", "--css", "-c", "--highlight-style", "--syntax-definition", "--include-in-header", "-H", "--include-before-body", "-B", "--include-after-body", "-A", "--reference-doc", "--reference-location", "--pdf-engine", "--pdf-engine-opt", "--bibliography", "--csl", "--citation-abbreviations", "--data-dir", "--resource-path", "--request-header", "--toc-depth", "--number-offset", "--top-level-division", "--slide-level", "--dpi", "--eol", "--wrap", "--columns", "--tab-stop", "--lua-filter", "-L", "--filter", "-F", "--shift-heading-level-by", "--default-image-extension", "--abbreviations", "--markdown-headings"], flags: ["-s", "--standalone", "--self-contained", "--embed-resources", "--toc", "--table-of-contents", "--number-sections", "-N", "--listings", "--incremental", "--citeproc", "--natbib", "--biblatex", "--mathjax", "--katex", "--webtex", "--gladtex", "--strip-comments", "--file-scope", "--preserve-tabs", "--ascii", "--reference-links"], query: ["--help", "--version", "-h"] },
  soffice: DOC_SOFFICE,
  libreoffice: DOC_SOFFICE,
  typst: { mode: "typst", sub: ["compile", "watch"], side: ["--deps"], val: ["--format", "-f", "--root", "--font-path", "--input", "--package-path", "--package-cache-path", "--cert", "--diagnostic-format", "--jobs", "-j", "--creation-timestamp", "--features", "--ppi"], query: ["--help", "--version", "-h"] },
  tectonic: { mode: "tectonic", dir: ["-o", "--outdir"], val: ["--outfmt", "--format", "--bundle", "-b", "--web-bundle", "--reruns"], flags: ["-X", "-C", "--keep-intermediates", "--keep-logs", "--print", "--synctex", "--only-cached"], query: ["--help", "--version", "-h"] },
  pdflatex: DOC_LATEX,
  xelatex: DOC_LATEX,
  lualatex: DOC_LATEX,
  latex: DOC_LATEX,
  wkhtmltopdf: DOC_WKHTML,
  wkhtmltoimage: DOC_WKHTML,
  weasyprint: { mode: "last", val: ["-s", "--stylesheet", "--base-url", "-m", "--media-type", "--encoding", "-e", "--pdf-variant", "--pdf-identifier", "--pdf-version", "--dpi", "-r", "--resolution", "--timeout", "--allowed-protocols", "-a", "--attachment"], flags: ["-v", "-q", "--verbose", "--quiet", "--presentational-hints", "--pdf-forms", "--uncompressed-pdf", "--full-fonts"], query: ["--help", "--version", "-h"] },
  asciidoctor: DOC_ASCIIDOCTOR,
  "asciidoctor-pdf": DOC_ASCIIDOCTOR,
  "ebook-convert": { mode: "last", val: ["--title", "--authors", "--author-sort", "--language", "--publisher", "--isbn", "--tags", "--comments", "--cover", "--output-profile", "--input-profile", "--base-font-size", "--margin-top", "--margin-bottom", "--margin-left", "--margin-right", "--pdf-page-size", "--pdf-default-font-size", "--chapter", "--toc-filter", "--level1-toc", "--level2-toc", "--level3-toc", "--max-toc-links", "--toc-threshold", "--debug-pipeline", "--extract-to"], flags: ["-v", "--verbose", "--breadth-first"], query: ["--help", "--version", "-h", "--list-recipes"] },
  qpdf: { mode: "qpdf", val: ["--password", "--password-file", "--encrypt", "--pages", "--object-streams", "--stream-data", "--compress-streams", "--decode-level", "--flatten-annotations", "--rotate", "--user-password", "--owner-password"], optional: ["--split-pages", "--collate"], flags: ["--replace-input", "--empty", "--linearize", "--qdf", "--decrypt", "--remove-annotations", "--generate-appearances", "--coalesce-contents", "--warning-exit-0"], query: ["--check", "--is-encrypted", "--show-encryption", "--show-npages", "--show-linearization", "--json", "--help", "--version", "--requires-password"] },
  pdftk: { mode: "pdftk", query: ["--help", "--version", "-h"] },
  pdfunite: { mode: "last", query: ["-h", "--help", "-v", "--version"] },
  pdfseparate: { mode: "last", val: ["-f", "-l"], query: ["-h", "--help", "-v", "--version"] },
  pdftotext: { mode: "pdftotext", val: ["-f", "-l", "-r", "-x", "-y", "-W", "-H", "-enc", "-eol", "-opw", "-upw", "-cfg", "-colspacing", "-fixed", "-linespacing"], flags: ["-layout", "-raw", "-htmlmeta", "-bbox", "-bbox-layout", "-tsv", "-cropbox"], query: ["-h", "--help", "-v", "--version"] },
  pdftohtml: { mode: "last", val: ["-f", "-l", "-zoom", "-enc", "-opw", "-upw", "-cfg"], flags: ["-noframes", "-xml", "-s", "-c", "-i", "-hidden", "-nomerge", "-nodrm", "-fontfullname"], query: ["-h", "--help", "-v", "--version", "-stdout"] },
  pdftocairo: { mode: "last", val: ["-f", "-l", "-r", "-rx", "-ry", "-x", "-y", "-W", "-H", "-sz", "-scale-to", "-scale-to-x", "-scale-to-y", "-opw", "-upw", "-icc", "-jpegopt", "-thinlinemode"], flags: ["-png", "-jpeg", "-tiff", "-ps", "-eps", "-pdf", "-svg", "-singlefile", "-transp", "-gray", "-mono", "-antialias", "-level2", "-level3", "-origpagesizes", "-cropbox", "-aa", "-aaVector"], query: ["-h", "--help", "-v", "--version"] },
  pdfimages: { mode: "last", val: ["-f", "-l", "-opw", "-upw"], flags: ["-png", "-j", "-jp2", "-jbig2", "-ccitt", "-all", "-p"], query: ["-list", "-h", "--help", "-v", "--version"] },
  mutool: DOC_MUTOOL,
  gs: DOC_GS,
  ghostscript: DOC_GS,
  marp: { mode: "marp", out: ["-o", "--output"], val: ["--theme", "--theme-set", "--image-scale", "--image", "--jpeg-quality", "-c", "--config-file", "--engine"], flags: ["--pdf", "--html", "--pptx", "--pdf-notes", "--allow-local-files", "--watch", "-w"], query: ["--server", "--version", "-v", "--help", "-h"] },
  quarto: { mode: "quarto", sub: ["render"], out: ["--output"], dir: ["--output-dir"], val: ["--to", "-t", "--format", "--profile", "--execute-params", "--metadata", "-M"], flags: ["--cache-refresh", "--execute", "--no-execute", "--debug"], query: ["--help", "--version", "-h"] },
  "sphinx-build": { mode: "sphinx", val: ["-b", "-d", "-c", "-D", "-t", "-j", "-w", "-M", "--builder"], flags: ["-a", "-E", "-n", "-N", "-q", "-v", "-W", "-P", "-k", "--keep-going"], query: ["--help", "--version", "-h"] },
  mkdocs: { mode: "mkdocs", sub: ["build"], dir: ["-d", "--site-dir"], val: ["-f", "--config-file"], flags: ["-q", "-v", "--strict", "--clean", "--dirty"], query: ["--help", "--version", "-h"] },
  hugo: { mode: "hugo", dir: ["-d", "--destination"], val: ["-s", "--source", "-b", "--baseURL", "-e", "--environment", "--config", "--themesDir", "-t", "--theme", "--logLevel"], flags: ["-D", "-F", "-E", "-v", "-w", "--gc", "--minify", "--buildDrafts", "--buildFuture", "--buildExpired", "--cleanDestinationDir", "--renderToDisk", "--ignoreCache"], query: ["--help", "--version", "-h"] },
};

function parseDoc(spec: DocSpec, rest: string[]): DocParsed | undefined {
  let args = rest;
  if (spec.sub) {
    if (!spec.sub.includes(args[0] ?? "")) return undefined;
    args = args.slice(1);
  }
  const known = [...(spec.out ?? []), ...(spec.dir ?? []), ...(spec.side ?? []), ...(spec.val ?? []), ...(spec.optional ?? [])];
  const parsed: DocParsed = { pos: [], out: [], dir: [], side: [], opts: new Map(), flags: new Set() };
  const record = (name: string, value: string) => {
    parsed.opts.set(name, [...(parsed.opts.get(name) ?? []), value]);
    if (spec.out?.includes(name)) parsed.out.push(value);
    if (spec.dir?.includes(name)) parsed.dir.push(value);
    if (spec.side?.includes(name)) parsed.side.push(value);
  };
  let onlyPos = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (onlyPos || word === "-" || !word.startsWith("-")) { parsed.pos.push(word); continue; }
    if (word === "--") { onlyPos = true; continue; }
    const exact = [...(spec.flags ?? []), ...(spec.query ?? [])].find((name) => word === name || word.startsWith(`${name}=`));
    if (exact) { parsed.flags.add(exact); continue; }
    const attached = (spec.attached ?? []).find((prefix) => word.startsWith(prefix) && word.length > prefix.length);
    if (attached) { record(attached, word.slice(attached.length)); continue; }
    const longName = known.find((name) => name.length > 2 && (word === name || word.startsWith(`${name}=`)));
    if (word.startsWith("--") || longName) {
      const eq = word.indexOf("=");
      const name = longName ?? (eq === -1 ? word : word.slice(0, eq));
      if (known.includes(name)) {
        if (eq !== -1 && word.startsWith(`${name}=`)) record(name, word.slice(name.length + 1));
        else if (spec.optional?.includes(name)) record(name, /^-?\d+$/.test(args[at + 1] ?? "") ? args[++at]! : "1");
        else record(name, args[++at] ?? "");
      } else if (eq !== -1) record(name, word.slice(eq + 1));
      else parsed.flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let atLetter = 0; atLetter < letters.length; atLetter++) {
      const name = `-${letters[atLetter]}`;
      if (known.includes(name)) {
        const restChars = letters.slice(atLetter + 1).replace(/^=/, "");
        record(name, restChars !== "" ? restChars : args[++at] ?? "");
        break;
      }
      parsed.flags.add(name);
    }
  }
  if ((spec.query ?? []).some((name) => parsed.flags.has(name))) return undefined;
  return parsed;
}

const docValid = (target: string) => target !== "" && target !== "-" && !/[$`]/.test(target) && !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target) && !/^~[^/]/.test(target) && !/^\/dev\/(?:null|stdout|stderr)$/.test(target) && !/^%[^%]+%$/.test(target);
const docStem = (input: string) => path.basename(input).replace(/\.[^.]+$/, "");
const docJoin = (dir: string, name: string) => dir === "" ? name : dir.endsWith("/") ? dir + name : `${dir}/${name}`;
const docDerived = (input: string, ext: string, dir?: string) => {
  const name = `${docStem(input)}.${/^[A-Za-z0-9]+$/.test(ext) ? ext : "html"}`;
  if (dir !== undefined) return docJoin(dir, name);
  const slash = input.lastIndexOf("/");
  return slash === -1 ? name : `${input.slice(0, slash)}/${name}`;
};

function documentWrites(verb: string | undefined, rest: string[]): string[] {
  const name = (verb ?? "").replace(/\.(?:py|exe)$/, "");
  const spec = /^rst2/.test(name) ? DOC_RST : DOC_TOOLS[name];
  if (!spec) return [];
  const parsed = parseDoc(spec, rest);
  if (!parsed) return [];
  const opt = (...names: string[]) => names.map((option) => parsed.opts.get(option)?.at(-1)).find((value) => value !== undefined);
  const dirOpt = parsed.dir.at(-1);
  const last = () => parsed.pos.length >= 2 ? [parsed.pos.at(-1)!] : [];
  let found: string[] = [];
  if (spec.mode === "pandoc") found = [...parsed.out, ...parsed.side];
  else if (spec.mode === "soffice") {
    const convert = opt("--convert-to");
    if (convert) found = parsed.pos.filter(docValid).map((input) => docJoin(dirOpt ?? ".", `${docStem(input)}.${convert.split(":")[0]}`));
  } else if (spec.mode === "typst") {
    const [input, output] = parsed.pos;
    found = [...(output !== undefined ? [output] : input !== undefined && docValid(input) ? [docDerived(input, opt("--format", "-f") ?? "pdf")] : []), ...parsed.side];
  } else if (spec.mode === "tectonic") {
    const input = parsed.pos.find((word) => word !== "compile");
    if (input !== undefined && docValid(input)) found = [docJoin(dirOpt ?? ".", `${docStem(input)}.${opt("--outfmt", "--format") ?? "pdf"}`)];
  } else if (spec.mode === "latex") {
    const input = parsed.pos[0];
    if (input !== undefined) {
      const base = opt("-jobname", "--jobname") ?? docStem(input);
      const named = (ext: string) => base.startsWith("/") ? `${base}.${ext}` : dirOpt === undefined && base.includes("/") ? `${base}.${ext}` : docJoin(dirOpt ?? ".", `${base}.${ext}`);
      const synctex = opt("-synctex", "--synctex");
      const side = synctex !== undefined && synctex !== "0" ? [named("synctex.gz")] : [];
      const format = opt("-output-format", "--output-format") ?? (name === "latex" ? "dvi" : "pdf");
      found = parsed.flags.has("-draftmode") || parsed.flags.has("--draftmode") ? [named("aux"), ...side] : [named(format), ...side];
    }
  } else if (spec.mode === "last") found = last();
  else if (spec.mode === "asciidoctor") {
    if (parsed.out.length) found = parsed.out;
    else {
      const backend = opt("-b", "--backend");
      const ext = name === "asciidoctor-pdf" || backend === "pdf" ? "pdf" : backend === "docbook" ? "xml" : backend === "manpage" ? "1" : "html";
      found = parsed.pos.filter(docValid).map((input) => docDerived(input, ext, dirOpt));
    }
  } else if (spec.mode === "qpdf") {
    if (parsed.flags.has("--replace-input")) found = parsed.pos[0] !== undefined ? [parsed.pos[0]] : [];
    else if (parsed.flags.has("--empty")) found = parsed.pos.length ? [parsed.pos.at(-1)!] : [];
    else found = last();
  } else if (spec.mode === "pdftk") {
    const at = parsed.pos.indexOf("output");
    if (!parsed.pos.some((word) => /^dump_data/.test(word)) && at !== -1 && parsed.pos[at + 1] !== undefined) found = [parsed.pos[at + 1]!];
  } else if (spec.mode === "pdftotext") {
    if (parsed.pos.length >= 2) found = [parsed.pos.at(-1)!];
    else if (parsed.pos[0] !== undefined && docValid(parsed.pos[0])) found = [docDerived(parsed.pos[0], "txt")];
  } else if (spec.mode === "out") found = parsed.out;
  else if (spec.mode === "gs") {
    found = [...parsed.out, ...(parsed.opts.get("-s") ?? []).flatMap((value) => {
      const match = /^OutputFile=(.*)$/.exec(value);
      return match ? [match[1]!] : [];
    })];
  } else if (spec.mode === "marp") {
    if (parsed.out.length) found = parsed.out;
    else {
      const ext = parsed.flags.has("--pdf") ? "pdf" : parsed.flags.has("--pptx") ? "pptx" : opt("--image") ?? "html";
      found = parsed.pos.filter(docValid).map((input) => docDerived(input, ext));
    }
  } else if (spec.mode === "quarto") {
    const input = parsed.pos[0];
    if (parsed.out.length) found = [dirOpt !== undefined && !parsed.out[0]!.startsWith("/") ? docJoin(dirOpt, parsed.out[0]!) : parsed.out[0]!];
    else if (input !== undefined && docValid(input)) found = [docDerived(input, opt("--to", "-t", "--format") ?? "html", dirOpt)];
    else if (dirOpt !== undefined) found = [dirOpt];
  } else if (spec.mode === "sphinx") found = last();
  else if (spec.mode === "mkdocs") found = [dirOpt ?? "site"];
  else if (spec.mode === "hugo") found = parsed.pos[0] === undefined || parsed.pos[0] === "build" ? [dirOpt ?? "public"] : [];
  return found.filter(docValid).map((target) => target.startsWith("~/") ? path.join(os.homedir(), target.slice(2)) : target);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...documentWrites(verb, rest)].filter(Boolean).map((target) => path.resolve(dir, target));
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
