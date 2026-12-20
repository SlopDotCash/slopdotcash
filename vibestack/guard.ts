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

/** One download command's arguments read as the tool reads them: operands, each option's values, and their order. */
interface DownloadScan {
  operands: string[];
  options: Map<string, string[]>;
  sequence: { option?: string; value?: string; operand?: string }[];
}

/**
 * Scan a download tool's arguments past its settings' values, so `curl -H 'X: gen' -o gen/f URL`,
 * `wget -U gen/agent -P gen URL` and `aria2c -x 4 -d gen URL` write only what they name:
 * `--output=gen/f`, `-o gen/f` and `-ogen/f` all name the same setting, and `--` ends the options.
 * A setting that takes two values (`yt-dlp --print-to-file WHEN:TEMPLATE FILE`) swallows both.
 */
function downloadScan(args: string[], longValues: Set<string>, shortValues: string, pairValues = new Set<string>()): DownloadScan {
  const operands: string[] = [], options = new Map<string, string[]>(), sequence: DownloadScan["sequence"] = [];
  const record = (name: string, value: string) => {
    options.set(name, [...(options.get(name) ?? []), value]);
    sequence.push({ option: name, value });
  };
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); sequence.push({ operand: word }); continue; }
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
  return { operands, options, sequence };
}

/** A segment's command with a delegating runner taken off its front: `pnpm exec curl …`, `uv run yt-dlp …`, `busybox wget …`. */
function downloadCommand(words: string[]): string[] {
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
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    if (/^(?:busybox|toybox)$/.test(verb)) { at++; continue; }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** The file name a URL's path ends in, if it ends in one; `wget` keeps the query string in the name, the others drop it. */
function urlName(url: string, keepQuery = false): string | undefined {
  const bare = url.split("#")[0]!;
  const query = keepQuery && bare.includes("?") ? `?${bare.slice(bare.indexOf("?") + 1)}` : "";
  const pathPart = bare.split("?")[0]!.replace(/^[A-Za-z][\w+.-]*:\/\/[^/]*/, "");
  const name = pathPart.split("/").at(-1) ?? "";
  return name && name !== "." && name !== ".." ? name + query : undefined;
}

/** A download placed in a directory: the named file inside it, or the directory itself when the server or title names the file. */
const placed = (dir: string | undefined, name: string | undefined) => (name ? (dir ? path.join(dir, name) : name) : dir ?? ".");

/**
 * The URLs a globbed curl or aria2c argument stands for: every `{a,b}` set and every range
 * (`[1-9]`, `[3-1]`, `[a-c]`, `[c-a]`, each with an optional `:step`) expanded as a cartesian
 * product, the way the tool expands it before it names each file it saves. Each URL keeps the
 * value each group took, in order, for curl's `#1`, `#2`, ... output substitution.
 */
function expandGlobTuples(url: string): { url: string; parts: string[] }[] {
  const braces = /\{([^{}]*,[^{}]*)\}/.exec(url);
  const range = /\[(\d+|\p{L})-(\d+|\p{L})(?::(\d+))?\]/u.exec(url);
  const first = braces && range ? (braces.index <= range.index ? braces : range) : braces ?? range;
  if (!first) return [{ url, parts: [] }];
  let values: string[] = [];
  if (first === braces) values = braces![1]!.split(",");
  else {
    const [from, to, step] = [range![1]!, range![2]!, Math.max(1, Number(range![3] ?? 1))];
    const numeric = /^\d+$/.test(from) && /^\d+$/.test(to);
    const alpha = /^\p{L}$/u.test(from) && /^\p{L}$/u.test(to);
    if (!numeric && !alpha) return [{ url, parts: [] }];
    const lo = numeric ? Number(from) : from.codePointAt(0)!;
    const hi = numeric ? Number(to) : to.codePointAt(0)!;
    const width = numeric && (from.startsWith("0") || to.startsWith("0")) ? Math.max(from.length, to.length) : 0;
    for (let n = lo; values.length < 100 && (lo <= hi ? n <= hi : n >= hi); n += lo <= hi ? step : -step) {
      values.push(numeric ? String(n).padStart(width, "0") : String.fromCodePoint(n));
    }
    if (!values.length) return [{ url, parts: [] }];
  }
  const head = url.slice(0, first.index);
  const tail = url.slice(first.index + first[0].length);
  return values.flatMap((value) =>
    expandGlobTuples(tail).map((rest) => ({ url: head + value + rest.url, parts: [value, ...rest.parts] })),
  ).slice(0, 1000);
}

function expandGlob(url: string): string[] {
  return expandGlobTuples(url).map((one) => one.url);
}

/** The shapes a download tool's write takes, by the tool that makes it. */
type DownloadKind = "curl" | "wget" | "aria2" | "axel" | "fetch" | "httpie" | "xh" | "ytdlp" | "gallerydl" | "gh";

/**
 * One download tool: the options that take a value, the side files it writes beside the download
 * (a log, a cookie jar, a session, a download archive), and the options that only ask or print.
 */
interface DownloadTool {
  kind: DownloadKind;
  longValues: Set<string>;
  shortValues: string;
  pairValues?: Set<string>;
  side?: string[];
  help?: string[];
}

const WGET_VALUES = new Set(["output-document", "directory-prefix", "output-file", "append-output", "input-file", "base", "save-cookies", "load-cookies", "warc-file", "warc-header", "warc-max-size", "user", "password", "http-user", "http-password", "ftp-user", "ftp-password", "proxy-user", "proxy-password", "header", "user-agent", "referer", "post-data", "post-file", "body-data", "body-file", "method", "timeout", "dns-timeout", "connect-timeout", "read-timeout", "tries", "wait", "waitretry", "limit-rate", "quota", "bind-address", "restrict-file-names", "execute", "config", "ca-certificate", "ca-directory", "certificate", "private-key", "crl-file", "pinnedpubkey", "secure-protocol", "reject", "accept", "domains", "exclude-domains", "include-directories", "exclude-directories", "level", "cut-dirs", "start-pos", "if-modified-since", "max-redirect", "local-encoding", "remote-encoding"]);
const WGET: DownloadTool = {
  kind: "wget", longValues: WGET_VALUES, shortValues: "OPoaiBeUtTwQlAR DIX".replace(" ", ""),
  side: ["output-file", "o", "append-output", "a", "save-cookies"], help: ["help", "version", "h", "V"],
};
const HTTP_VALUES = new Set(["output", "session", "session-read-only", "auth", "auth-type", "proxy", "verify", "cert", "cert-key", "ssl", "timeout", "style", "format", "pretty", "print", "max-redirects", "max-headers", "ciphers", "default-scheme"]);
const YTDLP_VALUES = new Set(["output", "paths", "download-archive", "cookies", "cookies-from-browser", "batch-file", "config-location", "config-locations", "format", "format-sort", "merge-output-format", "remux-video", "recode-video", "audio-format", "audio-quality", "sub-format", "sub-langs", "username", "password", "twofactor", "video-password", "netrc-location", "proxy", "geo-verification-proxy", "source-address", "impersonate", "referer", "user-agent", "add-header", "extractor-args", "limit-rate", "throttled-rate", "retries", "fragment-retries", "retry-sleep", "file-access-retries", "extractor-retries", "sleep-requests", "sleep-interval", "max-sleep-interval", "sleep-subtitles", "match-filter", "break-match-filter", "playlist-items", "min-filesize", "max-filesize", "date", "datebefore", "dateafter", "match-title", "reject-title", "max-downloads", "min-views", "max-views", "age-limit", "download-sections", "downloader", "downloader-args", "external-downloader", "external-downloader-args", "ffmpeg-location", "convert-subs", "convert-thumbnails", "remove-chapters", "sponsorblock-mark", "sponsorblock-remove", "sponsorblock-chapter-title", "sponsorblock-api", "print", "print-to-file", "load-info-json", "encoding", "plugin-dirs", "js-runtimes", "remote-components", "concurrent-fragments", "http-chunk-size", "buffersize", "socket-timeout", "source-address", "xff", "cache-dir", "compat-options"]);

const DOWNLOAD_TOOLS: Record<string, DownloadTool> = {
  curl: {
    kind: "curl",
    longValues: new Set(["output", "output-dir", "dump-header", "trace", "trace-ascii", "trace-config", "stderr", "cookie-jar", "etag-save", "etag-compare", "libcurl", "config", "url", "upload-file", "form", "form-string", "data", "data-raw", "data-binary", "data-urlencode", "json", "header", "proxy-header", "user", "proxy", "preproxy", "proxy-user", "referer", "user-agent", "cookie", "cert", "key", "cacert", "capath", "cert-type", "key-type", "pass", "engine", "interface", "local-port", "max-time", "connect-timeout", "retry", "retry-delay", "retry-max-time", "limit-rate", "max-filesize", "resolve", "connect-to", "doh-url", "dns-servers", "dns-interface", "dns-ipv4-addr", "dns-ipv6-addr", "request", "range", "time-cond", "write-out", "continue-at", "quote", "ftp-port", "speed-limit", "speed-time", "keepalive-time", "max-redirs", "proto", "proto-redir", "tls-max", "ciphers", "tls13-ciphers", "pinnedpubkey", "unix-socket", "abstract-unix-socket", "socks5", "socks5-hostname", "oauth2-bearer", "aws-sigv4", "variable", "expand-output", "expand-url", "expand-header", "expand-data", "expand-json", "expand-form", "expand-variable", "hostpubmd5", "hostpubsha256", "login-options", "mail-from", "mail-rcpt", "mail-auth", "netrc-file", "service-name", "telnet-option", "tftp-blksize", "krb", "delegation", "crlfile", "curves", "dane-ca-file", "ech", "ftp-account", "ftp-alternative-to-user", "ftp-method", "ftp-ssl-ccc-mode", "happy-eyeballs-timeout-ms", "hsts", "ipfs-gateway", "keylog-file", "max-conn", "parallel-max", "proxy-cacert", "proxy-capath", "proxy-cert", "proxy-cert-type", "proxy-ciphers", "proxy-crlfile", "proxy-key", "proxy-key-type", "proxy-pass", "proxy-pinnedpubkey", "proxy-tls-max", "proxy-tlsauthtype", "proxy-tlspassword", "proxy-tlsuser", "pubkey", "random-file", "egd-file", "request-target", "sasl-authzid", "ssl-sessions", "tlsauthtype", "tlspassword", "tlsuser", "upload-flags", "url-query", "vlan-priority", "create-file-mode", "parallel-max"]),
    shortValues: "oKTFdHuxUeAbEmrzwXcDCQPyY",
    side: ["dump-header", "D", "trace", "trace-ascii", "stderr", "cookie-jar", "c", "etag-save", "libcurl", "keylog-file", "hsts"],
    help: ["help", "version", "h", "V", "M"],
  },
  wget: WGET,
  wget2: { ...WGET },
  aria2c: {
    kind: "aria2",
    longValues: new Set(["dir", "out", "input-file", "log", "save-session", "save-session-interval", "save-cookies", "load-cookies", "dht-file-path", "dht6-file-path", "server-stat-of", "server-stat-if", "max-concurrent-downloads", "max-connection-per-server", "split", "min-split-size", "piece-length", "file-allocation", "header", "user-agent", "referer", "http-user", "http-passwd", "ftp-user", "ftp-passwd", "all-proxy", "all-proxy-user", "all-proxy-passwd", "http-proxy", "https-proxy", "ftp-proxy", "connect-timeout", "timeout", "max-tries", "retry-wait", "lowest-speed-limit", "max-download-limit", "max-overall-download-limit", "max-upload-limit", "max-overall-upload-limit", "seed-time", "seed-ratio", "listen-port", "dht-listen-port", "bt-max-peers", "index-out", "select-file", "bt-exclude-tracker", "bt-tracker", "certificate", "private-key", "ca-certificate", "netrc-path", "conf-path", "stop", "stop-with-process", "event-poll", "download-result", "summary-interval", "console-log-level", "log-level", "uri-selector", "stream-piece-selector", "bt-min-crypto-level", "bt-request-peer-speed-limit", "bt-external-ip", "bt-lpd-interface", "bt-max-open-files", "bt-prioritize-piece", "bt-tracker-connect-timeout", "bt-tracker-interval", "bt-tracker-timeout", "disk-cache", "gid", "max-file-not-found", "max-resume-failure-tries", "metalink-base-uri", "metalink-language", "metalink-location", "metalink-os", "metalink-preferred-protocol", "metalink-version", "min-tls-version", "no-file-allocation-limit", "peer-agent", "peer-id-prefix", "proxy-method", "rpc-certificate", "rpc-listen-port", "rpc-max-request-size", "rpc-passwd", "rpc-private-key", "rpc-secret", "rpc-user", "socket-recv-buffer-size", "torrent-file", "metalink-file"]),
    shortValues: "doiljxs k m u t".replace(/ /g, ""),
    side: ["log", "l", "save-session", "save-cookies", "dht-file-path", "dht6-file-path", "server-stat-of"],
    help: ["help", "version", "h", "v"],
  },
  axel: {
    kind: "axel",
    longValues: new Set(["output", "num-connections", "max-speed", "user-agent", "header", "timeout", "buffer-size", "max-redirect"]),
    shortValues: "onsUH",
    help: ["help", "version", "h", "V"],
  },
  fetch: {
    kind: "fetch",
    longValues: new Set(),
    shortValues: "osTw",
    help: ["h"],
  },
  http: { kind: "httpie", longValues: HTTP_VALUES, shortValues: "oaps", side: ["session"], help: ["help", "version"] },
  https: { kind: "httpie", longValues: HTTP_VALUES, shortValues: "oaps", side: ["session"], help: ["help", "version"] },
  xh: { kind: "xh", longValues: HTTP_VALUES, shortValues: "oaps", side: ["session"], help: ["help", "version", "h"] },
  "yt-dlp": {
    kind: "ytdlp", longValues: YTDLP_VALUES, shortValues: "oPafSrRu p2NIO".replace(/ /g, ""),
    pairValues: new Set(["print-to-file"]),
    side: ["download-archive", "cookies"],
    help: ["help", "version", "h"],
  },
  "youtube-dl": {
    kind: "ytdlp", longValues: YTDLP_VALUES, shortValues: "oPafSrRu p2NIO".replace(/ /g, ""),
    pairValues: new Set(["print-to-file"]),
    side: ["download-archive", "cookies"],
    help: ["help", "version", "h"],
  },
  "gallery-dl": {
    kind: "gallerydl",
    longValues: new Set(["destination", "config", "config-yaml", "config-toml", "option", "filter", "range", "download-archive", "cookies", "cookies-from-browser", "username", "password", "proxy", "user-agent", "referer", "include", "exclude", "abort", "retries", "rate", "sleep", "sleep-request", "sleep-extractor", "chapter-range", "post-range", "date-before", "date-after", "http-timeout", "extractor-timeout", "chunk-size", "filesize-min", "filesize-max", "ugoira-conv-args", "ugoira-conv-ext", "input-file"]),
    shortValues: "dcoupIXARr",
    side: ["download-archive"],
    help: ["help", "version", "h"],
  },
  gh: {
    kind: "gh",
    longValues: new Set(["dir", "pattern", "repo", "archive", "name", "hostname"]),
    shortValues: "DpRn",
    help: ["help", "version"],
  },
};
DOWNLOAD_TOOLS.curlie = DOWNLOAD_TOOLS.curl!;

/** The files a download command writes, before they are resolved where it runs; empty when it only prints. */
function downloadWrites(words: string[]): string[] {
  const [verb, ...args] = downloadCommand(words);
  const tool = verb && Object.hasOwn(DOWNLOAD_TOOLS, verb) ? DOWNLOAD_TOOLS[verb]! : undefined;
  if (!tool) return [];
  const scan = downloadScan(args, tool.longValues, tool.shortValues, tool.pairValues);
  const has = (...names: string[]) => names.some((name) => scan.options.has(name));
  const values = (...names: string[]) => names.flatMap((name) => scan.options.get(name) ?? []);
  const last = (...names: string[]) => values(...names).at(-1);
  if (tool.help && has(...tool.help)) return [];
  const side = (tool.side ?? []).flatMap((name) => values(name)).filter((file) => file && file !== "-");
  const urls = scan.operands;

  switch (tool.kind) {
    case "curl": {
      // curl pairs its output options with its URLs in order, however they are interleaved:
      // `curl URL1 -o gen/f URL2` saves URL1 in gen/f and prints URL2. `--next` starts a fresh pairing.
      interface CurlOp { urls: string[]; specs: ({ output: string } | { remote: true })[]; outDir?: string; globoff: boolean; headerName: boolean; remoteAll: boolean }
      const ops: CurlOp[] = [{ urls: [], specs: [], globoff: false, headerName: false, remoteAll: false }];
      for (const event of scan.sequence) {
        const op = ops.at(-1)!;
        if (event.operand !== undefined) op.urls.push(event.operand);
        else if (event.option === "output" || event.option === "o") op.specs.push({ output: event.value ?? "" });
        else if (event.option === "remote-name" || event.option === "O") op.specs.push({ remote: true });
        else if (event.option === "url" && event.value) op.urls.push(event.value);
        else if (event.option === "output-dir") op.outDir = event.value;
        else if (event.option === "globoff" || event.option === "g") op.globoff = true;
        else if (event.option === "remote-header-name" || event.option === "J") op.headerName = true;
        else if (event.option === "remote-name-all") op.remoteAll = true;
        else if (event.option === "next") ops.push({ urls: [], specs: [], globoff: false, headerName: false, remoteAll: false });
      }
      if (!ops.some((op) => op.urls.length)) return [];
      const writes: string[] = [];
      for (const op of ops) {
        op.urls.forEach((url, i) => {
          const spec = op.specs[i] ?? (op.remoteAll ? { remote: true as const } : undefined);
          if (!spec) return;
          const tuples = op.globoff ? [{ url, parts: [] as string[] }] : expandGlobTuples(url);
          const expanded = tuples.map((one) => one.url);
          if ("output" in spec) {
            if (spec.output === "-") return;
            if (/#\d+/.test(spec.output) && tuples.some((one) => one.parts.length)) {
              for (const one of tuples) {
                writes.push(placed(op.outDir, spec.output.replace(/#(\d+)/g, (whole, n: string) => one.parts[Number(n) - 1] ?? whole)));
              }
            } else writes.push(placed(op.outDir, spec.output));
          } else {
            for (const one of expanded) {
              if (op.headerName) writes.push(op.outDir ?? ".");
              else {
                const name = urlName(one);
                if (name) writes.push(placed(op.outDir, name));
              }
            }
          }
        });
      }
      return [...writes, ...side];
    }
    case "wget": {
      const input = has("input-file", "i");
      if (!urls.length && !input) return [];
      const warc = values("warc-file").map((file) => `${file}.warc.gz`);
      if (has("spider", "s")) return [...side, ...warc];
      const prefix = last("directory-prefix", "P");
      const document = last("output-document", "O");
      if (document !== undefined) return [...(document === "-" ? [] : [document]), ...side, ...warc];
      const unknown = has("recursive", "r", "page-requisites", "p", "content-disposition", "trust-server-names", "force-directories", "x", "adjust-extension", "E") || input;
      const downloads = unknown ? [prefix ?? "."] : urls.map((url) => placed(prefix, urlName(url, true) ?? "index.html"));
      return [...downloads, ...side, ...warc];
    }
    case "aria2": {
      const input = has("input-file", "i", "torrent-file", "metalink-file");
      if (!urls.length && !input) return [];
      if (has("show-files", "dry-run")) return side;
      const dir = last("dir", "d");
      const indexed = values("index-out").map((value) => value.slice(value.indexOf("=") + 1)).filter(Boolean);
      const out = last("out", "o");
      let downloads: string[];
      if (indexed.length) downloads = indexed.map((file) => placed(dir, file));
      else if (out) downloads = [placed(dir, out)];
      else if (input || urls.some((url) => /^(?:magnet:)/.test(url) || /\.(?:torrent|metalink|meta4)(?:[?#]|$)/.test(url)) || has("content-disposition")) downloads = [dir ?? "."];
      else {
        const expanded = has("parameterized-uri", "P") ? urls.flatMap(expandGlob) : urls;
        downloads = expanded.map((url) => placed(dir, urlName(url) ?? "index.html"));
      }
      return [...downloads, ...side];
    }
    case "axel": {
      if (!urls.length) return [];
      const output = last("output", "o");
      if (output === "-") return [];
      if (output) return [output.endsWith("/") ? placed(output, urlName(urls[0]!) ?? "index.html") : output];
      return [urlName(urls[0]!) ?? "index.html"];
    }
    case "fetch": {
      if (!urls.length) return [];
      const output = last("o");
      if (output === "-") return [];
      if (output) return [output.endsWith("/") ? placed(output, urlName(urls[0]!) ?? "index.html") : output];
      return urls.map((url) => urlName(url) ?? "index.html");
    }
    case "httpie":
    case "xh": {
      const url = urls.find((word) => !/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(word));
      if (!url) return [];
      const output = last("output", "o");
      const downloads = output ? (output === "-" ? [] : [output])
        : has("download", "d") ? [urlName(url) ?? "."] : [];
      return [...downloads, ...side];
    }
    case "ytdlp": {
      const batch = has("batch-file", "a");
      if (!urls.length && !batch) return [];
      const printed = values("print-to-file").filter((_, i) => i % 2 === 1);
      const paths = values("paths", "P").map((value) => value.replace(/^(?:home|temp):/, "")).at(-1);
      const template = last("output", "o");
      const templateDir = template && template !== "-"
        ? (/%\(/.test(template) ? (template.split("/").slice(0, -1).join("/") || paths || ".") : template)
        : undefined;
      const writing = has("write-info-json", "write-thumbnail", "write-all-thumbnails", "write-description", "write-annotations", "write-subs", "write-auto-subs", "write-all-subs", "write-link", "write-url-link", "write-webloc-link", "write-desktop-link", "write-comments");
      const silent = has("simulate", "s", "get-url", "g", "dump-json", "j", "dump-single-json", "list-formats", "F", "list-subs", "list-thumbnails", "get-title", "e", "get-id", "get-thumbnail", "get-description", "get-duration", "get-filename", "dump-pages", "list-extractors", "extractor-descriptions")
        || ((has("print", "O")) && !has("no-simulate"));
      if (silent && !has("no-simulate")) return [...printed, ...side];
      if (has("skip-download")) return [...(writing ? [templateDir ?? paths ?? "."] : []), ...printed, ...side];
      return [...(template === "-" ? [] : [templateDir ?? paths ?? "."]), ...printed, ...side];
    }
    case "gallerydl": {
      const input = has("input-file", "I", "include");
      if (!urls.length && !input) return [];
      if (has("get-urls", "g", "simulate", "s", "extractor-info", "E", "list-keywords", "K", "list-modules", "no-download")) return side;
      return [last("destination", "d") ?? "gallery-dl", ...side];
    }
    case "gh": {
      if (!((urls[0] === "release" || urls[0] === "run") && urls[1] === "download")) return [];
      const dir = last("dir", "D");
      const name = last("name", "n");
      if (urls[0] === "run" && name && !dir) return [name];
      return [dir ?? "."];
    }
  }
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and where a download tool saves what it fetches, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...downloadWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
