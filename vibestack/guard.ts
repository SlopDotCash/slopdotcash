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
 * A document or static-site builder's options: the short letters, `--long` names and single-dash `-long` names
 * (the TeX engines) whose value is a file or directory it writes, the options whose value is an input to skip
 * over, so `hugo -s site -d gen/out` and `pdflatex -interaction=nonstopmode doc.tex` write only what they name,
 * and option values worth capturing because a default output is derived from them (a source root, a format).
 * Only value-taking options are listed: a boolean flag in a skip list would swallow the operand after it, while
 * an unlisted option is ignored without consuming the next word, so boolean and optional-value flags stay out.
 */
interface DocSpec {
  short?: string; long?: string[]; single?: string[];
  skipShort?: string; skipLong?: string[]; skipSingle?: string[];
  captureShort?: string; captureLong?: string[]; captureSingle?: string[];
}
const DOC_OUTPUTS: Record<string, DocSpec> = {
  hugo: { short: "d", long: ["--destination"], captureShort: "s", captureLong: ["--source"], skipShort: "bte", skipLong: ["--baseURL", "--config", "--theme", "--environment", "--layoutDir", "--contentDir", "--dataDir", "--staticDir", "--cacheDir"] },
  jekyll: { short: "d", long: ["--destination"], captureShort: "s", captureLong: ["--source"], skipLong: ["--config", "--layouts", "--plugins", "--theme"] },
  mkdocs: { short: "d", long: ["--site-dir"], skipShort: "f", skipLong: ["--config-file", "--theme", "--theme-dir"] },
  mdbook: { short: "d", long: ["--dest-dir"] },
  zola: { short: "o", long: ["--output-dir"], captureShort: "r", captureLong: ["--root"], skipShort: "u", skipLong: ["--base-url", "--config"] },
  eleventy: { long: ["--output"], skipLong: ["--input", "--config", "--pathprefix", "--formats", "--port"] },
  "11ty": { long: ["--output"], skipLong: ["--input", "--config", "--pathprefix", "--formats", "--port"] },
  vitepress: { long: ["--outDir", "--out-dir"], skipLong: ["--port", "--base", "--config"] },
  astro: { long: ["--outDir", "--out-dir"], captureLong: ["--root"], skipLong: ["--config", "--port"] },
  docusaurus: { long: ["--out-dir", "--outDir"], skipLong: ["--config", "--port", "--host", "--locale"] },
  asciidoctor: { short: "D", long: ["--destination-dir"], captureShort: "bo", captureLong: ["--backend", "--out-file"], skipShort: "ar", skipLong: ["--attribute", "--require", "--doctype", "--base-dir", "--source-dir"] },
  typst: { captureShort: "f", captureLong: ["--format"], skipLong: ["--root", "--font-path", "--input", "--package-path", "--package-cache-path", "--cert", "--diagnostic-format"] },
  pandoc: { short: "o", long: ["--output", "--extract-media", "--log"], skipShort: "ftrwVMHBAcL", skipLong: ["--from", "--to", "--template", "--css", "--metadata", "--metadata-file", "--bibliography", "--csl", "--citation-abbreviations", "--reference-doc", "--reference-location", "--defaults", "--data-dir", "--resource-path", "--request-header", "--variable", "--highlight-style", "--syntax-definition", "--pdf-engine", "--pdf-engine-opt", "--filter", "--lua-filter", "--include-in-header", "--include-before-body", "--include-after-body", "--dpi", "--wrap", "--columns", "--toc-depth", "--tab-stop", "--shift-heading-level-by", "--track-changes", "--epub-cover-image", "--epub-metadata"] },
  latexmk: { single: ["outdir", "output-directory", "auxdir", "aux-directory"], long: ["--outdir", "--output-directory", "--auxdir", "--aux-directory"], captureSingle: ["jobname", "outdir", "output-directory"], captureLong: ["--jobname", "--outdir", "--output-directory"], skipSingle: ["interaction", "e", "r"], skipLong: ["--interaction"] },
  tectonic: { short: "o", long: ["--outdir"], skipLong: ["--outfmt", "--format", "--web-bundle", "--bundle", "--target"] },
  libreoffice: { long: ["--outdir"], captureLong: ["--convert-to"], skipLong: ["--infilter", "--convert-images-to", "--language"] },
  soffice: { long: ["--outdir"], captureLong: ["--convert-to"], skipLong: ["--infilter", "--convert-images-to", "--language"] },
  unoconv: { short: "o", long: ["--output"], captureShort: "f", captureLong: ["--format"], skipShort: "e", skipLong: ["--export", "--doctype", "--connection", "--template"] },
  abiword: { short: "o", long: ["--to-name"], captureShort: "t", captureLong: ["--to"], skipLong: ["--plugin", "--import-extension", "--export-extension"] },
  ssconvert: { skipLong: ["--export-type", "--import-type", "--export-encoding", "--import-encoding"] },
  quarto: { long: ["--output-dir"], captureLong: ["--output", "--to"], skipLong: ["--profile", "--execute-params", "--log"] },
  nbconvert: { long: ["--output-dir"], captureLong: ["--to", "--output"], skipLong: ["--template", "--theme", "--config", "--reveal-prefix"] },
  weasyprint: { skipShort: "s", skipLong: ["--stylesheet", "--base-url", "--encoding", "--media-type", "--pdf-variant", "--pdf-version"] },
  wkhtmltopdf: { skipLong: ["--page-size", "--page-width", "--page-height", "--margin-top", "--margin-bottom", "--margin-left", "--margin-right", "--encoding", "--zoom", "--dpi", "--header-html", "--footer-html", "--header-center", "--footer-center", "--orientation", "--title", "--user-style-sheet", "--cookie", "--custom-header", "--proxy", "--username", "--password"] },
  wkhtmltoimage: { skipLong: ["--width", "--height", "--encoding", "--zoom", "--quality", "--format", "--crop-x", "--crop-y", "--crop-w", "--crop-h", "--cookie", "--custom-header", "--proxy", "--username", "--password"] },
  prince: { short: "o", long: ["--output"], skipShort: "s", skipLong: ["--style", "--baseurl", "--input", "--media", "--page-size", "--pdf-profile", "--license-file"] },
  makeinfo: { short: "o", long: ["--output"], skipShort: "I", skipLong: ["--include", "--css-ref", "--init-file", "--macro-expand", "--set-customization-variable"] },
  texi2pdf: { short: "o", long: ["--output"], captureLong: ["--build-dir"], skipShort: "I", skipLong: ["--include", "--command"] },
  texi2dvi: { short: "o", long: ["--output"], captureLong: ["--build-dir"], skipShort: "I", skipLong: ["--include", "--command"] },
  "sphinx-build": { short: "wd", long: ["--warning-file", "--doctree-dir"], skipShort: "bctjD", skipLong: ["--builder", "--conf-dir", "--jobs", "--tag", "--define"] },
};

/** One builder command read as getopt reads it: `--output=x`, `--output x`, `-ox`, `-o x`, `-outdir=x` and `-outdir x`, past the input options' values. */
function docScan(rest: string[], spec: DocSpec): { values: string[]; operands: string[]; captured: Record<string, string[]> } {
  const { short = "", long = [], single = [], skipShort = "", skipLong = [], skipSingle = [], captureShort = "", captureLong = [], captureSingle = [] } = spec;
  const values: string[] = [], operands: string[] = [], captured: Record<string, string[]> = {};
  const capture = (name: string, value: string) => { (captured[name] ??= []).push(value); };
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { operands.push(...rest.slice(at + 1)); break; }
    if (word.startsWith("--") && word.length > 2) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const value = eq === -1 ? rest[at + 1] : word.slice(eq + 1);
      if (long.includes(name)) { if (value) values.push(value); if (eq === -1) at++; }
      else if (captureLong.includes(name)) { if (value) capture(name, value); if (eq === -1) at++; }
      else if (skipLong.includes(name) && eq === -1) at++;
      continue;
    }
    if (word.startsWith("-") && word.length > 1) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(1) : word.slice(1, eq);
      if (single.includes(name) || captureSingle.includes(name) || skipSingle.includes(name)) {
        const value = eq === -1 ? rest[at + 1] : word.slice(eq + 1);
        if (single.includes(name) && value) values.push(value);
        if (captureSingle.includes(name) && value) capture(name, value);
        if (eq === -1) at++;
        continue;
      }
    }
    if (word.startsWith("-") && word.length > 1) {
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        const tail = word.slice(j + 1);
        if (short.includes(letter) || captureShort.includes(letter) || skipShort.includes(letter)) {
          const value = tail.startsWith("=") ? tail.slice(1) : tail || rest[at + 1];
          if (short.includes(letter) && value) values.push(value);
          if (captureShort.includes(letter) && value) capture(letter, value);
          if (!tail) at++;
          break;
        }
      }
      continue;
    }
    operands.push(word);
  }
  return { values: values.filter((value) => value && value !== "-"), operands, captured };
}

/** A builder's input with its extension swapped for the output's: `docs/guide.adoc` built as HTML is `docs/guide.html`. */
const derived = (input: string, extension: string) => input.replace(/\.[^/.]+$/, "") + `.${extension}`;
/** The first captured value under any of `names`. */
const first = (captured: Record<string, string[]>, ...names: string[]) => names.map((name) => captured[name]?.[0]).find(Boolean);

/** Where a TeX engine writes: the `-output-directory` (and `-aux-directory`) it is given, and the PDF or DVI named by `-jobname` or the input, inside it. */
function texWrites(verb: string, rest: string[]): string[] {
  if (rest.some((word) => /^--?(?:version|help)$/.test(word))) return [];
  const spec: DocSpec = {
    single: ["output-directory", "aux-directory"], long: ["--output-directory", "--aux-directory"],
    captureSingle: ["jobname", "output-format", "output-directory"], captureLong: ["--jobname", "--output-format", "--output-directory"],
    skipSingle: ["interaction", "fmt", "progname", "translate-file", "cnf-line", "mktex"],
    skipLong: ["--interaction", "--fmt", "--progname", "--translate-file", "--cnf-line", "--mktex"],
  };
  const { values, operands, captured } = docScan(rest, spec);
  const input = operands.find((operand) => !operand.startsWith("\\"));
  if (!input) return values;
  const format = first(captured, "output-format", "--output-format") ?? (verb === "latex" || verb === "platex" || verb === "uplatex" ? "dvi" : "pdf");
  const job = first(captured, "jobname", "--jobname") ?? path.basename(input).replace(/\.[^/.]+$/, "");
  const outDir = first(captured, "output-directory", "--output-directory");
  return [...values, path.posix.join(outDir ?? ".", `${job}.${format}`)];
}

/**
 * The files a document or static-site builder writes, through one output-option table plus one predicate per
 * command-line shape: an output directory a site build fills (a default one when none is named), the file a
 * converter derives beside its input or in `--outdir`, and the operands a two-operand converter writes last.
 * Serving, checking, version and stdout forms write nothing the guard can name.
 */
function docWrites(verb: string, rest: string[]): string[] {
  if (rest.some((word) => /^(?:--version|--help|-h)$/.test(word))) return [];
  const spec = DOC_OUTPUTS[verb];
  switch (verb) {
    case "hugo": {
      if (/^(?:server|new|config|version|help|gen|env|list|mod)$/.test(rest[0] ?? "")) return [];
      const { values, captured } = docScan(rest, spec!);
      const source = first(captured, "s", "--source");
      return values.length ? values : [source ? path.posix.join(source, "public") : "public"];
    }
    case "jekyll": {
      if (rest[0] && rest[0] !== "build") return [];
      const { values, captured } = docScan(rest.slice(rest[0] === "build" ? 1 : 0), spec!);
      const source = first(captured, "s", "--source");
      return values.length ? values : [source ? path.posix.join(source, "_site") : "_site"];
    }
    case "mkdocs": {
      if (rest[0] !== "build") return [];
      const { values } = docScan(rest.slice(1), spec!);
      return values.length ? values : ["site"];
    }
    case "mdbook": {
      if (rest[0] && rest[0] !== "build") return [];
      const { values, operands } = docScan(rest.slice(rest[0] === "build" ? 1 : 0), spec!);
      return values.length ? values : [operands[0] ? path.posix.join(operands[0], "book") : "book"];
    }
    case "zola": {
      if (rest[0] !== "build") return [];
      const { values, captured } = docScan(rest.slice(1), spec!);
      const root = first(captured, "r", "--root");
      return values.length ? values : [root ? path.posix.join(root, "public") : "public"];
    }
    case "eleventy": case "11ty": {
      const { values } = docScan(rest, spec!);
      return values.length ? values : ["_site"];
    }
    case "vitepress": {
      if (rest[0] !== "build") return [];
      const { values, operands } = docScan(rest.slice(1), spec!);
      return values.length ? values : [path.posix.join(operands[0] ?? ".", ".vitepress", "dist")];
    }
    case "astro": {
      if (rest[0] !== "build") return [];
      const { values, captured } = docScan(rest.slice(1), spec!);
      const root = first(captured, "--root");
      return values.length ? values : [root ? path.posix.join(root, "dist") : "dist"];
    }
    case "docusaurus": {
      if (rest[0] !== "build") return [];
      const { values, operands } = docScan(rest.slice(1), spec!);
      return values.length ? values : [operands[0] ? path.posix.join(operands[0], "build") : "build"];
    }
    case "gitbook": case "honkit": {
      if (rest[0] !== "build") return [];
      const { operands } = docScan(rest.slice(1), {});
      return [operands[1] ?? (operands[0] ? path.posix.join(operands[0], "_book") : "_book")];
    }
    case "sphinx-build": {
      const { values, operands } = docScan(rest, spec!);
      return operands.length >= 2 ? [...values, operands.at(-1)!] : values;
    }
    case "asciidoctor": {
      const { values, operands, captured } = docScan(rest, spec!);
      const outFile = first(captured, "o", "--out-file");
      if (outFile === "-") return [];
      const destDir = values[0];
      if (outFile) return [outFile];
      const backend = first(captured, "b", "--backend") ?? "html5";
      const extension = backend.startsWith("docbook") ? "xml" : backend === "manpage" ? "1" : "html";
      return operands.filter((operand) => operand !== "-").map((input) =>
        destDir ? path.posix.join(destDir, path.basename(derived(input, extension))) : derived(input, extension));
    }
    case "typst": {
      if (!/^(?:compile|watch)$/.test(rest[0] ?? "")) return [];
      const { operands, captured } = docScan(rest.slice(1), spec!);
      const [input, output] = operands;
      if (!input || input === "-") return output && output !== "-" ? [output] : [];
      if (output) return output === "-" ? [] : [output];
      return [derived(input, first(captured, "f", "--format") ?? "pdf")];
    }
    case "pandoc": {
      // Without -o/--output pandoc writes to stdout; --extract-media and --log name files it writes either way.
      const { values } = docScan(rest, spec!);
      return values;
    }
    case "pdflatex": case "xelatex": case "lualatex": case "latex": case "platex": case "uplatex": case "luajitlatex":
      return texWrites(verb, rest);
    case "latexmk": {
      if (rest.some((word) => /^-(?:c|C)$/.test(word))) return [];
      const { values, operands, captured } = docScan(rest, spec!);
      const input = operands[0];
      if (!input) return values;
      const job = first(captured, "jobname", "--jobname") ?? path.basename(input).replace(/\.[^/.]+$/, "");
      const outDir = first(captured, "outdir", "output-directory", "--outdir", "--output-directory");
      return [...values, path.posix.join(outDir ?? ".", `${job}.pdf`)];
    }
    case "tectonic": {
      const args = rest[0] === "-X" ? rest.slice(1) : rest;
      if (args[0] && args[0] !== "compile" && !/\.(?:tex|latex)$/.test(args[0]) && args[0].startsWith("-") === false) return [];
      const { values, operands } = docScan(args[0] === "compile" ? args.slice(1) : args, spec!);
      const input = operands[0];
      if (!input) return values;
      return [...values, path.posix.join(values[0] ?? ".", path.basename(derived(input, "pdf")))];
    }
    case "libreoffice": case "soffice": {
      const { values, operands, captured } = docScan(rest, spec!);
      const format = first(captured, "--convert-to");
      if (!format) return [];
      const extension = format.split(":")[0]!.toLowerCase();
      const outDir = values[0];
      return operands.map((input) => path.posix.join(outDir ?? ".", path.basename(derived(input, extension))));
    }
    case "unoconv": case "abiword": {
      const { values, operands, captured } = docScan(rest, spec!);
      if (values.length) return values;
      const format = first(captured, "f", "--format", "t", "--to") ?? "pdf";
      return operands.map((input) => derived(input, format.split(":")[0]!.toLowerCase()));
    }
    case "ssconvert": case "weasyprint": case "wkhtmltopdf": case "wkhtmltoimage":
    case "rst2html": case "rst2html5": case "rst2latex": case "rst2man": case "rst2odt": case "rst2xml": case "docutils": {
      const { operands } = docScan(rest, spec ?? {});
      const output = operands.at(-1);
      return operands.length >= 2 && output && output !== "-" ? [output] : [];
    }
    case "prince": {
      const { values, operands } = docScan(rest, spec!);
      return values.length ? values : operands.filter((input) => input !== "-").map((input) => derived(input, "pdf"));
    }
    case "makeinfo": case "texi2pdf": case "texi2dvi": {
      const { values, operands, captured } = docScan(rest, spec!);
      if (values.length) return values;
      const buildDir = first(captured, "--build-dir");
      const extension = verb === "makeinfo" ? (rest.includes("--html") ? "html" : "info") : verb === "texi2pdf" ? "pdf" : "dvi";
      return operands.map((input) => buildDir ? path.posix.join(buildDir, path.basename(derived(input, extension))) : derived(input, extension));
    }
    case "quarto": {
      if (rest[0] !== "render") return [];
      const { values, operands, captured } = docScan(rest.slice(1), spec!);
      const output = first(captured, "--output");
      const outDir = values[0];
      if (output) return [outDir ? path.posix.join(outDir, output) : output];
      if (outDir) return [outDir];
      const input = operands[0];
      const to = first(captured, "--to");
      return input && /\.[^/.]+$/.test(input) ? [derived(input, to && to !== "html" ? to : "html")] : ["_book"];
    }
    case "jupyter": case "nbconvert": {
      const args = verb === "jupyter" ? (rest[0] === "nbconvert" ? rest.slice(1) : undefined) : rest;
      if (!args || args.includes("--stdout")) return [];
      const { values, operands, captured } = docScan(args, DOC_OUTPUTS.nbconvert!);
      const output = first(captured, "--output");
      const outDir = values[0];
      if (output) return [outDir ? path.posix.join(outDir, output) : output];
      const to = first(captured, "--to") ?? "html";
      const extension = ({ script: "py", markdown: "md", latex: "tex", rst: "rst", asciidoc: "adoc" } as Record<string, string>)[to] ?? to;
      return operands.map((input) => outDir ? path.posix.join(outDir, path.basename(derived(input, extension))) : derived(input, extension));
    }
    default:
      return [];
  }
}


/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the output a document or static-site builder names or derives, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const [docVerb, ...docRest] = command(words);
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...docWrites(docVerb ?? "", docRest)]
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
