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
 * The tools that write a named output file or directory: downloaders, archivers and compressors, compilers and
 * bundlers, document and media converters, and the generators whose output option names where the result lands.
 * Each row says how the tool is read: the options whose value is the file (`out`) or the directory written into
 * (`dir`), the other options that take the next word as their value where an operand matters (`values`, and the
 * short `letters` among them), the subcommands it writes under (`sub`, with the global options before one in
 * `pre`/`preLetters`), and the spellings that write nothing (`stop`: list, test, spider, simulate, dry-run).
 * A downloader with no output option writes the remote name (`remote`, always or only with its flag), joined
 * onto its directory option when `joinDir`; a directory option on its own still counts as written into unless
 * `dirAlone` is false (curl's `--output-dir` alone writes nothing). `single` tools spell long options with one
 * dash (`openssl -out`, `terraform plan -out`). Archivers and compressors name their target by shape instead:
 * the archive operand, the extraction directory, or the operand with its compression suffix added or taken off.
 * An output the command line does not name — a template with substitutions, an archive member's own path, a
 * build system's unnamed artifacts — stays unknown, as with `xargs`. The per-tool output slices already open
 * (lame, opusenc, knex) are deliberately not rows here.
 */
interface OutputTool {
  out?: string[];
  dir?: string[];
  values?: string[];
  letters?: string;
  sub?: string[];
  pre?: string[];
  preLetters?: string;
  subSkip?: RegExp;
  stop?: string[];
  single?: boolean;
  remote?: "always" | "flag";
  remoteFlag?: string[];
  remoteUnless?: string[];
  remoteBare?: boolean;
  remoteIndex?: boolean;
  joinDir?: boolean;
  joinOuts?: boolean;
  dirAlone?: boolean;
  outNeedsDir?: boolean;
  literalOut?: boolean;
  createOperandSub?: string;
  requireOperand?: string;
  chdir?: string[];
  suffixOut?: string;
  archive?: "tar" | "zip" | "unzip" | "sevenzip" | "rar" | "unrar" | "cabextract" | "jar";
  compress?: { ext: string; strip: string[]; decompress?: boolean; pair?: boolean; suffixOption?: boolean };
}

const OUTPUTS: Record<string, OutputTool> = {
  // Downloaders: the output option, or the remote name in the directory option.
  curl: { out: ["-o", "--output", "-c", "--cookie-jar", "-D", "--dump-header", "--trace", "--trace-ascii", "--etag-save"], dir: ["--output-dir"], joinDir: true, joinOuts: true, dirAlone: false, remote: "flag", remoteFlag: ["-O", "--remote-name", "--remote-name-all"], values: ["-H", "--header", "-d", "--data", "--data-raw", "--data-binary", "--data-urlencode", "-X", "--request", "-u", "--user", "-A", "--user-agent", "-e", "--referer", "-b", "--cookie", "-K", "--config", "-F", "--form", "--form-string", "-x", "--proxy", "--cert", "--key", "--cacert", "--resolve", "--connect-to", "--interface", "-w", "--write-out", "-T", "--upload-file", "--retry", "--max-time", "--connect-timeout", "--limit-rate"], letters: "HdXuAebKFxwT" },
  wget: { out: ["-O", "--output-document", "-o", "--output-file", "-a", "--append-output"], dir: ["-P", "--directory-prefix"], joinDir: true, remote: "always", remoteUnless: ["-O", "--output-document"], remoteBare: true, remoteIndex: true, stop: ["--spider"], values: ["-i", "--input-file", "-U", "--user-agent", "--header", "-e", "--execute", "--post-data", "--post-file", "--body-data", "--body-file", "--limit-rate", "-t", "--tries", "-T", "--timeout", "--wait", "-Q", "--quota", "--bind-address", "--user", "--password", "--http-user", "--http-password", "--ftp-user", "--ftp-password", "--certificate", "--private-key", "--ca-certificate", "--referer", "-l", "--level", "-D", "--domains", "--exclude-domains", "-A", "--accept", "-R", "--reject", "-I", "--include-directories", "-X", "--exclude-directories"], letters: "UeitTQlDARIX" },
  aria2c: { out: ["-o", "--out"], dir: ["-d", "--dir"], joinDir: true, joinOuts: true, remote: "always", remoteUnless: ["-o", "--out"], stop: ["--dry-run"], values: ["-i", "--input-file", "--header", "-x", "--max-connection-per-server", "-s", "--split", "-j", "--max-concurrent-downloads", "-k", "--min-split-size", "--seed-time", "--seed-ratio", "--conf-path", "-l", "--log", "--save-session", "--load-cookies", "--save-cookies", "--certificate", "--private-key", "--ca-certificate", "--http-user", "--http-passwd", "--ftp-user", "--ftp-passwd", "--all-proxy", "--checksum", "--index-out", "--select-file", "--timeout", "--connect-timeout", "--max-tries", "--retry-wait", "--max-download-limit", "--max-upload-limit"], letters: "ixsjkl" },
  axel: { out: ["-o", "--output"], remote: "always", remoteUnless: ["-o", "--output"], values: ["-n", "--num-connections", "-H", "--header", "-U", "--user-agent", "-s", "--max-speed", "-T", "--timeout"], letters: "nHUsT" },
  ...Object.fromEntries(["http", "https"].map((name) => [name, {
    out: ["-o", "--output"], remote: "flag", remoteFlag: ["--download", "-d"], remoteUnless: ["-o", "--output"],
    values: ["-a", "--auth", "--auth-type", "--session", "--session-read-only", "--proxy", "--cert", "--cert-key", "--verify", "--timeout", "--pretty", "--style", "-s", "--format-options"], letters: "as",
  } as OutputTool])),
  "yt-dlp": { out: ["-o", "--output"], dir: ["-P", "--paths"], joinDir: true, joinOuts: true, literalOut: true, stop: ["--simulate", "-s", "--skip-download", "--get-url", "-g", "--dump-json", "-J", "--dump-single-json"], values: ["-f", "--format", "-S", "--format-sort", "--cookies", "--cookies-from-browser", "-a", "--batch-file", "--download-archive", "--match-filter", "--playlist-items", "-I", "--limit-rate", "-r", "--retries", "-R", "--socket-timeout", "--proxy", "-u", "--username", "-p", "--password", "--referer", "--user-agent", "--add-header", "--extractor-args", "--ffmpeg-location", "--merge-output-format", "--sub-langs", "--sub-format", "--exec", "--print", "--config-location"], letters: "fSaIrRup" },
  "gallery-dl": { dir: ["-d", "--destination"], stop: ["--simulate", "-s", "--get-urls", "-g", "--dump-json", "-j", "--dump-data", "-J"], values: ["-c", "--config", "--config-yaml", "--config-toml", "--filename", "-I", "--input-file", "--cookies", "--cookies-from-browser", "--user-agent", "--proxy", "-u", "--username", "-p", "--password", "--range", "--sleep", "-R", "--retries", "-T", "--timeout", "--download-archive", "--filter", "-o", "--option"], letters: "cIupRTo" },
  // Archivers: the archive operand a create writes, the directory an extract writes into.
  ...Object.fromEntries(["tar", "bsdtar"].map((name) => [name, {
    archive: "tar", out: ["-f", "--file"], dir: ["-C", "--directory"],
    values: ["-T", "--files-from", "--exclude", "--transform", "--xform", "--owner", "--group", "--mode", "--mtime", "--sort", "--format", "-I", "--use-compress-program", "-b", "--blocking-factor", "--listed-incremental", "-g", "--label", "-V", "--strip-components", "--pax-option", "--xattrs-include", "--xattrs-exclude", "--warning", "--index-file", "-F", "--info-script", "-L", "--tape-length", "--checkpoint", "--backup", "--suffix", "--one-top-level", "--quoting-style"],
    letters: "TIbgVFL",
  } as OutputTool])),
  zip: { archive: "zip", out: ["-O", "--out"], values: ["-x", "--exclude", "-i", "--include", "-P", "--password", "-s", "--split-size", "-b", "--temp-path", "-n", "--suffixes", "-t", "--before-date", "--after-date", "-Z", "--compression-method"], letters: "xiPsbntZ" },
  unzip: { archive: "unzip", dir: ["-d"], stop: ["-l", "-t", "-v", "-p", "-c", "-z"], values: ["-P", "-x"], letters: "Px" },
  "7z": { archive: "sevenzip", sub: ["a", "u", "x", "e"] },
  rar: { archive: "rar", sub: ["a", "u", "f", "m"], values: ["-p", "-v", "-x", "-i", "-w", "-s", "-m"], letters: "pvxiwsm" },
  unrar: { archive: "unrar", sub: ["x", "e"], values: ["-p", "-x", "-i", "-w", "-n"], letters: "pxiwn" },
  cabextract: { archive: "cabextract", dir: ["-d", "--directory"], stop: ["-l", "--list", "-t", "--test"], values: ["-F", "--filter"], letters: "F" },
  jar: { archive: "jar", out: ["--file"], values: ["--main-class", "--release", "-C", "--module-path", "-p", "--date"], letters: "Cp" },
  // Compressors: the operand with its suffix added, or taken off to decompress.
  gzip: { compress: { ext: ".gz", strip: [".gz", ".z", "-gz", ".zz"], suffixOption: true }, values: ["-S", "--suffix"], letters: "S" },
  gunzip: { compress: { ext: ".gz", strip: [".gz", ".z", "-gz", ".zz"], decompress: true, suffixOption: true }, values: ["-S", "--suffix"], letters: "S" },
  pigz: { compress: { ext: ".gz", strip: [".gz", ".z", "-gz", ".zz"], suffixOption: true }, values: ["-S", "--suffix", "-p", "--processes", "-b", "--blocksize"], letters: "Spb" },
  bzip2: { compress: { ext: ".bz2", strip: [".bz2", ".bz", ".tbz2", ".tbz"] } },
  bunzip2: { compress: { ext: ".bz2", strip: [".bz2", ".bz", ".tbz2", ".tbz"], decompress: true } },
  xz: { compress: { ext: ".xz", strip: [".xz", ".lzma"], suffixOption: true }, values: ["-S", "--suffix", "-F", "--format", "--check", "-M", "--memlimit", "-T", "--threads", "--block-size", "--filters"], letters: "SFMT" },
  unxz: { compress: { ext: ".xz", strip: [".xz", ".lzma"], decompress: true, suffixOption: true }, values: ["-S", "--suffix", "-F", "--format", "--check", "-M", "--memlimit", "-T", "--threads"], letters: "SFMT" },
  zstd: { compress: { ext: ".zst", strip: [".zst"] }, out: ["-o", "--output"], values: ["-T", "--threads", "-B", "--block-size", "-M", "--memory", "-D", "--dict", "--format", "--patch-from", "--train", "--maxdict", "--filelist"], letters: "TBMD" },
  unzstd: { compress: { ext: ".zst", strip: [".zst"], decompress: true }, out: ["-o", "--output"], values: ["-T", "--threads", "-M", "--memory", "-D", "--dict", "--format"], letters: "TMD" },
  lz4: { compress: { ext: ".lz4", strip: [".lz4"], pair: true }, values: ["-B", "--block-size", "-D", "--dict"], letters: "BD" },
  brotli: { compress: { ext: ".br", strip: [".br"], suffixOption: true }, out: ["-o", "--output"], values: ["-S", "--suffix", "-q", "--quality", "-w", "--lgwin", "--mode", "-D", "--dictionary"], letters: "SqwD" },
  // Compilers and bundlers: the output file or directory option.
  ...Object.fromEntries(["gcc", "g++", "cc", "c++", "clang", "clang++"].map((name) => [name, {
    out: ["-o", "-MF"], stop: ["-fsyntax-only"],
    // Value-taking short options terminate the cluster, so the "o" in -Dfoo or -Wno-unused
    // is never read as -o; multi-letter value forms (-std, -include, -target) match whole.
    values: ["-D", "-I", "-W", "-x", "-B", "-b", "-V", "-L", "-l", "-u", "-e", "-m", "-std", "-include", "-isystem", "-iquote", "-idirafter", "-imacros", "-MT", "-MQ", "-MJ", "-aux-info", "-dumpbase", "-dumpdir", "-specs", "-wrapper", "-target", "--target", "-arch", "-isysroot", "--sysroot"],
    letters: "DIWxBbVLluem",
  } as OutputTool])),
  rustc: { out: ["-o"], dir: ["--out-dir"] },
  go: { sub: ["build"], out: ["-o"], pre: ["-C"], preLetters: "C", chdir: ["-C"] },
  javac: { dir: ["-d", "-s", "-h"] },
  kotlinc: { dir: ["-d"] },
  scalac: { dir: ["-d"] },
  tsc: { out: ["--outFile"], dir: ["--outDir"], stop: ["--noEmit"] },
  swc: { out: ["-o", "--out-file"], dir: ["-d", "--out-dir"] },
  babel: { out: ["-o", "--out-file"], dir: ["-d", "--out-dir"] },
  esbuild: { out: ["--outfile"], dir: ["--outdir"] },
  rollup: { out: ["-o", "--file"], dir: ["-d", "--dir"] },
  webpack: { dir: ["--output-path"], out: ["--output-filename"], joinDir: true, joinOuts: true, outNeedsDir: true },
  vite: { sub: ["build"], dir: ["--outDir", "--out-dir"], pre: ["--config", "-c", "--mode", "-m", "--base", "--logLevel", "-l", "--debug", "-d", "--filter", "-f"], preLetters: "cmldf" },
  parcel: { sub: ["build", "watch"], dir: ["--dist-dir"], pre: ["--config", "--cache-dir", "--log-level"] },
  tsup: { dir: ["--out-dir", "-d"] },
  bun: { sub: ["build"], out: ["--outfile"], dir: ["--outdir"], chdir: ["--cwd"], pre: ["--cwd", "--config", "-c", "--env-file", "--preload", "-r", "--require", "--import"], preLetters: "cr" },
  deno: { sub: ["compile"], out: ["-o", "--output"] },
  cargo: { sub: ["build", "check", "test", "clippy", "doc", "install"], dir: ["--target-dir", "--out-dir", "--root"], subSkip: /^\+/, pre: ["--config", "--color", "-Z", "--manifest-path"], preLetters: "Z" },
  swift: { sub: ["build", "test"], dir: ["--build-path", "--scratch-path"] },
  dotnet: { sub: ["build", "publish", "pack"], out: ["-o", "--output"] },
  protoc: { suffixOut: "_out", values: ["--proto_path", "-I", "--plugin", "--descriptor_set_in", "--error_format"], letters: "I" },
  mockgen: { single: true, out: ["-destination", "--destination"] },
  stringer: { single: true, out: ["-output", "--output"] },
  ...Object.fromEntries(["openapi-generator-cli", "swagger-codegen", "swagger-codegen-cli"].map((name) => [name, {
    sub: ["generate"], out: ["-o", "--output"],
  } as OutputTool])),
  // Document and media converters: the output option.
  pandoc: { out: ["-o", "--output"] },
  ...Object.fromEntries(["dot", "neato", "twopi", "circo", "fdp", "sfdp", "osage", "patchwork"].map((name) => [name, {
    out: ["-o"], values: ["-T", "-K", "-G", "-N", "-E", "-l"], letters: "TKGNEl",
  } as OutputTool])),
  "rsvg-convert": { out: ["-o", "--output"] },
  inkscape: { out: ["--export-filename", "--export-file"] },
  plantuml: { dir: ["-o", "--output-dir"], values: ["-t", "-charset", "-config", "-I", "-D"], letters: "tID" },
  mmdc: { out: ["-o", "--output"] },
  cwebp: { out: ["-o"] },
  dwebp: { out: ["-o"] },
  flac: { out: ["-o", "--output-name"], dir: ["--output-prefix"], stop: ["-t", "--test", "-a", "--analyze"] },
  HandBrakeCLI: { out: ["-o", "--output"], values: ["-i", "--input"], letters: "i" },
  mkvmerge: { out: ["-o", "--output"] },
  mp4box: { single: true, out: ["-out", "--out"] },
  exiftool: { out: ["-o"] },
  sort: { out: ["-o", "--output"], values: ["-k", "--key", "-t", "--field-separator", "-T", "--temporary-directory", "-S", "--buffer-size"], letters: "ktTS" },
  patch: { out: ["-o", "--output"], chdir: ["-d", "--directory"], stop: ["--dry-run"], values: ["-i", "--input", "-p", "--strip", "-F", "--fuzz", "-r", "--reject-file", "-B", "--prefix", "-z", "--suffix", "-V", "--version-control", "-D", "--ifdef"], letters: "ipFrBzVD" },
  // Crypto, database, container and infrastructure tools: the output option.
  openssl: { single: true, out: ["-out", "--out", "-keyout", "--keyout"] },
  gpg: { out: ["-o", "--output"], values: ["-r", "--recipient", "--hidden-recipient", "-u", "--local-user", "--homedir", "--options", "--passphrase-file", "--passphrase", "--cipher-algo", "--digest-algo", "--compress-algo"], letters: "ru" },
  age: { out: ["-o", "--output"], values: ["-r", "--recipient", "-R", "--recipients-file", "-i", "--identity"], letters: "rRi" },
  "ssh-keygen": { out: ["-f"], stop: ["-y", "-l", "-L", "-F"], values: ["-t", "-b", "-C", "-N", "-P", "-a", "-E", "-O", "-m", "-n", "-V", "-z", "-s", "-I", "-D", "-r", "-R", "-H", "-w"], letters: "tbCNPaEOmnVzsIDrRHw" },
  pg_dump: { out: ["-f", "--file"] },
  pg_dumpall: { out: ["-f", "--file"] },
  mysqldump: { out: ["-r", "--result-file"], dir: ["--tab"] },
  mongodump: { dir: ["--out"], out: ["--archive"] },
  "redis-cli": { out: ["--rdb"], values: ["-h", "-p", "-s", "-a", "--user", "--pass", "-n"], letters: "hpsan" },
  ...Object.fromEntries(["docker", "podman"].map((name) => [name, {
    sub: ["save", "export"], out: ["-o", "--output"],
    pre: ["--config", "--context", "-c", "--host", "-H", "--log-level", "-l", "--tlscacert", "--tlscert", "--tlskey", "--connection", "--url", "--identity", "--root", "--runroot", "--storage-driver", "--authfile", "--cert-dir"],
    preLetters: "cHl",
  } as OutputTool])),
  helm: { sub: ["package", "template"], dir: ["-d", "--destination", "--output-dir"], pre: ["--kubeconfig", "--kube-context", "--namespace", "-n", "--registry-config", "--repository-cache", "--repository-config", "--kube-apiserver", "--kube-token", "--kube-ca-file"], preLetters: "n" },
  terraform: { sub: ["plan"], single: true, out: ["-out", "--out"], pre: ["-chdir", "--chdir"], chdir: ["-chdir", "--chdir"] },
  pulumi: { sub: ["stack"], requireOperand: "export", out: ["--file"], pre: ["-C", "--cwd", "--config-file", "--color"], preLetters: "C", chdir: ["-C", "--cwd"] },
  "ansible-vault": { sub: ["encrypt", "decrypt"], out: ["--output"], pre: ["--vault-password-file", "--vault-id", "--new-vault-password-file", "--new-vault-id"] },
  git: { sub: ["archive", "format-patch", "bundle"], out: ["-o", "--output", "--output-directory"], createOperandSub: "bundle", pre: ["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--attr-source", "--config-env"], preLetters: "Cc", chdir: ["-C"], values: ["--format", "--prefix", "--remote", "--exec", "--add-file", "--add-virtual-file", "--mtime", "--start-number", "--subject-prefix", "--filename-max-length", "--to", "--cc", "--from", "--add-header", "--signature", "--signature-file", "--description-file", "--interdiff", "--range-diff"] },
  npm: { sub: ["pack"], dir: ["--pack-destination"], stop: ["--dry-run"], pre: ["--prefix", "-C", "--cache", "--registry", "--loglevel"], preLetters: "C" },
  pnpm: { sub: ["pack"], dir: ["--pack-destination"], stop: ["--dry-run"], pre: ["--dir", "-C", "--filter", "-F", "--registry", "--store-dir"], preLetters: "CF" },
  yarn: { sub: ["pack"], chdir: ["--cwd"], out: ["-f", "--filename", "-o", "--out"], stop: ["--dry-run"], pre: ["--cwd", "--registry", "--cache-folder"] },
  gem: { sub: ["build"], out: ["-o", "--output"] },
};

interface ParsedOutput { options: { name: string; value?: string }[]; operands: string[]; sub?: string }

/** One output tool's words read as it reads them: value options consume their value, a short cluster ends at a letter that takes the rest, `--` ends the options, and a subcommand tool's global options come before its subcommand. */
function parseOutput(row: OutputTool, rest: string[]): ParsedOutput | undefined {
  const options: { name: string; value?: string }[] = [];
  const operands: string[] = [];
  let sub: string | undefined;
  const takes = (name: string, beforeSub: boolean) =>
    (row.out?.includes(name) ?? false) || (row.dir?.includes(name) ?? false) || (row.chdir?.includes(name) ?? false)
    || (beforeSub ? row.pre?.includes(name) ?? false : row.values?.includes(name) ?? false);
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { operands.push(...rest.slice(at + 1)); break; }
    const beforeSub = row.sub !== undefined && sub === undefined;
    const long = word.startsWith("--") && word.length > 2 ? word.slice(2)
      : row.single && /^-[a-z][a-z-]{2,}/.test(word) ? word.slice(1) : undefined;
    if (long !== undefined) {
      const eq = long.indexOf("=");
      const name = `${row.single && !word.startsWith("--") ? "-" : "--"}${eq === -1 ? long : long.slice(0, eq)}`;
      const value = eq === -1 ? (takes(name, beforeSub) || (row.suffixOut !== undefined && name.endsWith(row.suffixOut)) ? rest[++at] : undefined) : long.slice(eq + 1);
      options.push({ name, value });
      continue;
    }
    if (/^-\d+$/.test(word)) { options.push({ name: word }); continue; }
    const multi = [...(row.out ?? []), ...(row.dir ?? []), ...(row.chdir ?? []), ...(beforeSub ? row.pre ?? [] : row.values ?? []), ...(row.stop ?? [])]
      .find((name) => name.startsWith("-") && !name.startsWith("--") && name.length > 2 && word.startsWith(name));
    if (multi) {
      // A multi-letter stop spelling (-fsyntax-only) is a flag: it takes no value, so the
      // operand after it stays an operand. Matched whole, never as a prefix of a longer word.
      if (row.stop?.includes(multi) && !takes(multi, beforeSub)) {
        if (word === multi || word.startsWith(`${multi}=`)) { options.push({ name: multi }); continue; }
      } else {
        const attached = word.slice(multi.length).replace(/^=/, "");
        options.push({ name: multi, value: attached || rest[++at] });
        continue;
      }
    }
    if (/^-[a-zA-Z]/.test(word)) {
      const letters = beforeSub ? row.preLetters ?? "" : row.letters ?? "";
      for (let i = 1; i < word.length; i++) {
        const letter = word[i]!;
        if (!/[a-zA-Z0-9]/.test(letter)) break;
        const name = `-${letter}`;
        if (takes(name, beforeSub) || letters.includes(letter)) {
          const attached = word.slice(i + 1).replace(/^=/, "");
          options.push({ name, value: attached || rest[++at] });
          break;
        }
        options.push({ name });
      }
      continue;
    }
    if (beforeSub) {
      if (row.subSkip?.test(word)) continue;
      if (!row.sub!.includes(word)) return undefined;
      sub = word;
      continue;
    }
    operands.push(word);
  }
  if (row.sub && sub === undefined) return undefined;
  return { options, operands, sub };
}

const optionValues = (parsed: ParsedOutput, names: string[] | undefined) =>
  names === undefined ? [] : parsed.options.filter(({ name }) => names.includes(name)).map(({ value }) => value).filter((value): value is string => value !== undefined);
const hasOption = (parsed: ParsedOutput, names: string[] | undefined) =>
  names !== undefined && parsed.options.some(({ name, value }) => names.includes(name) && value !== "false");
/** A named target that is a file, not stdout, a device, another option, or a URL. */
const namedTarget = (value: string) =>
  value !== "" && value !== "-" && value !== "/dev/null" && value !== "/dev/stdout" && value !== "/dev/stderr"
  && !value.startsWith("--") && !value.includes("://");

/** The file a remote URL is saved as: its last path segment, without query or fragment. */
function remoteName(url: string, index: boolean): string | undefined {
  const bare = url.split(/[?#]/)[0]!;
  const pathPart = bare.includes("://") ? bare.slice(bare.indexOf("://") + 3) : bare;
  const slash = pathPart.indexOf("/");
  const name = slash === -1 ? "" : pathPart.slice(slash + 1).split("/").filter(Boolean).at(-1) ?? "";
  return name || (index ? "index.html" : undefined);
}

/** The files one output-tool segment writes, as targets relative to where it runs. */
function outputFiles(verb: string, rest: string[]): string[] {
  const row = Object.hasOwn(OUTPUTS, verb) ? OUTPUTS[verb]! : undefined;
  if (!row) return [];
  if (row.archive === "sevenzip") {
    const [sub, ...args] = rest;
    if (sub !== "a" && sub !== "u" && sub !== "x" && sub !== "e") return [];
    if (args.includes("-so")) return [];
    const operands: string[] = [];
    let dir: string | undefined;
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (word === "--") { operands.push(...args.slice(at + 1)); break; }
      if (word.startsWith("-o") && word.length > 2) { dir = word.slice(2); continue; }
      if (word === "-o") { dir = args[++at]; continue; }
      if (/^-[tpmvwxi]/.test(word)) { if (word.length === 2 && "-pxiw".includes(word[1]!)) at++; continue; }
      if (word.startsWith("-")) continue;
      operands.push(word);
    }
    if (sub === "a" || sub === "u") return operands[0] && namedTarget(operands[0]) ? [operands[0]] : [];
    return [dir && namedTarget(dir) ? dir : "."];
  }
  if (row.archive === "jar") {
    const first = rest[0] ?? "";
    const bundle = /^-?([a-zA-Z]+)$/.test(first) && /[cxtu]/.test(first) ? first.replace(/^-/, "") : undefined;
    if (bundle) {
      const mode = bundle.includes("c") ? "c" : bundle.includes("u") ? "u" : bundle.includes("x") ? "x" : "t";
      if (mode === "t") return [];
      if (mode === "x") return ["."];
      const assigned = [...bundle].filter((letter) => "fme".includes(letter));
      const at = assigned.indexOf("f");
      const archive = at === -1 ? undefined : rest[1 + at];
      return archive && namedTarget(archive) ? [archive] : [];
    }
    const parsedJar = parseOutput(row, rest);
    if (!parsedJar || hasOption(parsedJar, ["--list"])) return [];
    if (hasOption(parsedJar, ["--extract"])) return ["."];
    if (hasOption(parsedJar, ["--create", "--update"])) {
      const archive = optionValues(parsedJar, ["--file"])[0];
      return archive && namedTarget(archive) ? [archive] : [];
    }
    return [];
  }
  const parsed = parseOutput(row, rest);
  if (!parsed) return [];
  // Stop spellings count only as parsed options: a "--help" consumed as -A's value, or a
  // "--spider" consumed as --header's, is data, and the write it rides along with still counts.
  if (hasOption(parsed, ["--help", "--version", ...(row.stop ?? [])])) return [];
  if (row.requireOperand && parsed.operands[0] !== row.requireOperand) return [];
  if (row.createOperandSub && parsed.sub === row.createOperandSub) {
    return parsed.operands[0] === "create" && parsed.operands[1] && namedTarget(parsed.operands[1]) ? [parsed.operands[1]] : [];
  }
  const outs = optionValues(parsed, row.out).filter(namedTarget).filter((value) => !row.literalOut || !value.includes("%("));
  const dirs = optionValues(parsed, row.dir).filter(namedTarget);
  if (row.archive === "tar") {
    const first = rest[0] ?? "";
    const oldStyle = /^[a-zA-Z]+$/.test(first) && /[cxt]/.test(first) ? first : undefined;
    const mode = oldStyle ? (oldStyle.includes("c") ? "c" : oldStyle.includes("x") ? "x" : "t")
      : hasOption(parsed, ["-c", "--create"]) ? "c" : hasOption(parsed, ["-x", "--extract", "--get"]) ? "x" : "t";
    if (mode === "t") return [];
    if (mode === "c") {
      const archive = oldStyle?.includes("f") ? rest[1] : outs[0];
      return archive && namedTarget(archive) ? [archive] : [];
    }
    return [dirs[0] ?? "."];
  }
  if (row.archive === "zip") {
    if (hasOption(parsed, ["-T", "--test", "--show-files"]) || rest.includes("-sf")) return [];
    if (outs.length) return outs;
    return parsed.operands[0] && namedTarget(parsed.operands[0]) ? [parsed.operands[0]] : [];
  }
  if (row.archive === "unzip" || row.archive === "cabextract") return [dirs[0] ?? "."];
  if (row.archive === "rar") return parsed.operands[0] && namedTarget(parsed.operands[0]) ? [parsed.operands[0]] : [];
  if (row.archive === "unrar") return [parsed.operands[1] && namedTarget(parsed.operands[1]) ? parsed.operands[1] : "."];
  if (row.compress) {
    const { ext, strip, decompress, pair, suffixOption } = row.compress;
    if (hasOption(parsed, ["-c", "--stdout", "--to-stdout", "-t", "--test", "-l", "--list"])) return [];
    if (outs.length) return outs;
    const files = parsed.operands.filter((word) => word !== "-" && !word.includes("://"));
    if (hasOption(parsed, ["-r", "--recursive"])) return files;
    if (pair && files.length >= 2) return [files[1]!];
    const suffix = suffixOption ? optionValues(parsed, ["-S", "--suffix"])[0] : undefined;
    const undo = decompress || hasOption(parsed, ["-d", "--decompress", "--uncompress"]);
    return files.flatMap((file) => {
      if (!undo) return [`${file}${suffix ?? ext}`];
      const known = suffix && file.endsWith(suffix) ? suffix : strip.find((ending) => file.endsWith(ending));
      return known ? [file.slice(0, -known.length)] : [];
    });
  }
  const chdir = optionValues(parsed, row.chdir).filter(namedTarget)[0];
  const under = (target: string) => chdir && !path.isAbsolute(target) ? path.join(chdir, target) : target;
  const suffixOuts = row.suffixOut
    ? parsed.options.filter(({ name }) => name.endsWith(row.suffixOut!)).map(({ value }) => value).filter((value): value is string => value !== undefined && namedTarget(value))
    : [];
  const remote = row.remote === "always" || (row.remote === "flag" && hasOption(parsed, row.remoteFlag));
  const remoteNames = remote && !hasOption(parsed, row.remoteUnless)
    ? parsed.operands.filter((word) => word.includes("://") || (row.remoteBare && !word.includes("=")))
      .map((word) => remoteName(word, row.remoteIndex ?? false)).filter((name): name is string => name !== undefined)
    : [];
  const joinedRemote = remoteNames.map((name) => dirs[0] && row.joinDir ? path.join(dirs[0], name) : name);
  if (outs.length || suffixOuts.length) {
    const named = [...outs, ...suffixOuts];
    const placed = row.joinOuts && dirs[0] ? named.map((target) => path.isAbsolute(target) ? target : path.join(dirs[0]!, target))
      : row.outNeedsDir ? [] : named;
    return [...placed.map(under), ...joinedRemote.map(under)];
  }
  if (joinedRemote.length) return joinedRemote.map(under);
  if (dirs.length && row.dirAlone !== false) return dirs.map(under);
  if (remote && dirs[0]) return [under(dirs[0])];
  return [];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and what the output tools name as their result, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const outputs = verb === undefined ? [] : outputFiles(verb, rest);
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...outputs].filter(Boolean).map((target) => path.resolve(dir, target));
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
