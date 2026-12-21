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

type TransferMode = "copy" | "install" | "link" | "operands" | "first" | "dd" | "split" | "csplit" | "curl" | "wget" | "aria" | "axel" | "smbget" | "ncftpget" | "ftpget" | "tftp" | "lftp" | "ytdlp" | "streamlink" | "option" | "gdown" | "httpie" | "rsync" | "scp" | "rclone" | "aws" | "gsutil" | "gcloud" | "azcopy" | "git" | "svn" | "hg" | "fossil" | "vcs" | "cvs" | "mc" | "s3cmd" | "b2" | "az" | "oci" | "gallery" | "youget" | "hf" | "kaggle" | "croc" | "wormhole" | "ipfs" | "torrent" | "socat" | "unison" | "fetch" | "never";

interface TransferSpec {
  mode: TransferMode;
  writes?: string[];
  dirs?: string[];
  values?: string[];
  query?: string[];
  flagWords?: string[];
}

const transferTable = (spec: TransferSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const TRANSFER: Record<string, TransferSpec> = {
  ...transferTable({
    mode: "copy",
    dirs: ["t", "target-directory"],
    values: ["S", "suffix"],
    query: ["help", "version"],
  }, ["cp", "mv"]),
  ...transferTable({
    mode: "install",
    dirs: ["t", "target-directory"],
    values: ["m", "mode", "o", "owner", "g", "group", "S", "suffix", "strip-program"],
    query: ["help", "version"],
  }, ["install"]),
  ...transferTable({
    mode: "link",
    dirs: ["t", "target-directory"],
    values: ["S", "suffix"],
    query: ["help", "version"],
  }, ["ln"]),
  ...transferTable({ mode: "operands", values: ["m", "mode"], query: ["version"] }, ["mkdir", "mkfifo"]),
  ...transferTable({ mode: "operands", values: ["d", "date", "t", "r", "reference"], query: ["version"] }, ["touch"]),
  ...transferTable({ mode: "operands", values: ["s", "size", "r", "reference"], query: ["version"] }, ["truncate"]),
  ...transferTable({ mode: "operands", values: ["n", "iterations", "s", "size"], query: ["version"] }, ["shred"]),
  ...transferTable({ mode: "operands", values: ["l", "length", "o", "offset"], query: ["version"] }, ["fallocate"]),
  ...transferTable({ mode: "first", values: ["m", "mode"], query: ["version"] }, ["mknod"]),
  ...transferTable({ mode: "dd", query: ["help", "version"] }, ["dd"]),
  ...transferTable({
    mode: "split",
    values: ["a", "suffix-length", "b", "bytes", "C", "line-bytes", "l", "lines", "n", "number", "filter", "additional-suffix", "separator", "t"],
    query: ["help", "version"],
  }, ["split"]),
  ...transferTable({
    mode: "csplit",
    writes: ["f", "prefix"],
    values: ["b", "suffix-format", "n", "digits"],
    query: ["help", "version"],
  }, ["csplit"]),
  ...transferTable({
    mode: "curl",
    writes: ["o", "output", "D", "dump-header", "c", "cookie-jar", "trace", "trace-ascii", "stderr", "etag-save", "alt-svc", "hsts"],
    dirs: ["output-dir"],
    values: ["url", "H", "header", "d", "data", "data-raw", "data-binary", "data-urlencode", "data-ascii", "F", "form", "form-string", "u", "user", "A", "user-agent", "e", "referer", "b", "cookie", "x", "U", "proxy-user", "proxy-header", "m", "max-time", "connect-timeout", "retry", "retry-delay", "retry-max-time", "limit-rate", "Y", "r", "range", "T", "upload-file", "X", "request", "K", "config", "w", "write-out", "z", "time-cond", "Q", "quote", "P", "ftp-port", "interface", "local-port", "resolve", "connect-to", "cacert", "capath", "cert", "key", "pass", "engine", "ciphers", "oauth2-bearer", "aws-sigv4", "hostpubmd5", "hostpubsha256", "pinnedpubkey", "unix-socket", "abstract-unix-socket", "dns-servers", "dns-interface", "dns-ipv4-addr", "dns-ipv6-addr", "service-name", "mail-from", "mail-rcpt", "mail-auth", "variable", "json", "proxy-cacert", "proxy-cert", "proxy-key", "proxy-pass", "proxy-ciphers", "socks5", "socks5-hostname", "preproxy", "krb", "netrc-file", "etag-compare", "output-dir", "parallel-max", "happy-eyeballs-timeout-ms", "keepalive-time", "max-filesize", "max-redirs", "expect100-timeout", "ftp-account", "ftp-alternative-to-user", "ftp-method", "ftp-ssl-ccc-mode", "gssapi-delegation", "login-options", "proto", "proto-default", "proto-redir", "proxy-protocol", "request-target", "sasl-authzid", "tls-max", "tlsauthtype", "tlspassword", "tlsuser", "trace-config", "url-query"],
    query: ["h", "help", "V", "version", "manual"],
  }, ["curl", "curlie"]),
  ...transferTable({
    mode: "wget",
    writes: ["O", "output-document", "a", "append-output", "o", "output-file", "save-cookies", "warc-file"],
    dirs: ["P", "directory-prefix"],
    values: ["i", "input-file", "B", "base", "bind-address", "t", "tries", "T", "timeout", "w", "wait", "waitretry", "limit-rate", "Q", "quota", "header", "post-data", "post-file", "method", "body-data", "body-file", "user", "password", "http-user", "http-password", "ftp-user", "ftp-password", "proxy-user", "proxy-password", "e", "execute", "config", "ca-certificate", "ca-directory", "certificate", "private-key", "random-file", "egd-file", "referer", "U", "user-agent", "domains", "exclude-domains", "A", "accept", "R", "reject", "I", "include-directories", "X", "exclude-directories", "l", "level", "cut-dirs", "default-page", "restrict-file-names", "local-encoding", "remote-encoding", "encoding", "load-cookies", "warc-header", "warc-max-size", "input-encoding", "dns-timeout", "connect-timeout", "read-timeout", "compression", "certificate-type", "private-key-type", "secure-protocol", "ciphers", "pinnedpubkey", "crl-file", "max-redirect", "directory-prefix", "output-document", "append-output", "output-file"],
    query: ["h", "help", "V", "version", "spider"],
    flagWords: ["nH", "nd", "nc", "nv", "np"],
  }, ["wget", "wget2"]),
  ...transferTable({
    mode: "aria",
    writes: ["o", "out", "save-session", "l", "log", "save-cookies", "dht-file-path", "dht-file-path6", "save-not-found"],
    dirs: ["d", "dir"],
    values: ["j", "max-concurrent-downloads", "x", "max-connection-per-server", "s", "split", "k", "min-split-size", "U", "user-agent", "i", "input-file", "header", "referer", "http-user", "http-passwd", "ftp-user", "ftp-passwd", "all-proxy", "https-proxy", "http-proxy", "ftp-proxy", "checksum", "select-file", "index-out", "bt-tracker", "bt-exclude-tracker", "metalink-language", "metalink-location", "metalink-os", "metalink-version", "uri-selector", "stream-piece-selector", "ftp-type", "certificate", "private-key", "ca-certificate", "async-dns-server", "interface", "timeout", "connect-timeout", "max-tries", "retry-wait", "lowest-speed-limit", "max-download-limit", "max-upload-limit", "seed-time", "seed-ratio", "listen-port", "dht-listen-port", "bt-max-peers", "load-cookies", "netrc-path", "conf-path", "follow-torrent", "follow-metalink", "auto-file-renaming", "allow-overwrite", "file-allocation", "disk-cache", "max-mmap-limit", "no-file-allocation-limit", "bt-max-open-files", "bt-request-peer-speed-limit", "bt-stop-timeout", "bt-tracker-connect-timeout", "bt-tracker-interval", "bt-tracker-timeout", "dht-entry-point", "dht-entry-point6", "dht-message-timeout", "download-result", "event-poll", "https-proxy-passwd", "https-proxy-user", "http-proxy-passwd", "http-proxy-user", "ftp-proxy-passwd", "ftp-proxy-user", "all-proxy-passwd", "all-proxy-user", "max-overall-download-limit", "max-overall-upload-limit", "max-resume-failure-tries", "metalink-base-uri", "metalink-enable-unique-protocol", "metalink-preferred-protocol", "min-tls-version", "piece-length", "proxy-method", "rpc-listen-port", "rpc-max-request-size", "rpc-secret", "rpc-user", "rpc-passwd", "save-session-interval", "server-stat-if", "server-stat-of", "server-stat-timeout", "show-console-readout", "socket-recv-buffer-size", "ssh-host-key-md", "stop", "stop-with-process", "summary-interval", "dir", "out", "log", "save-session"],
    query: ["S", "show-files", "h", "help", "version", "dry-run"],
  }, ["aria2c"]),
  ...transferTable({
    mode: "axel",
    writes: ["o", "output"],
    values: ["n", "num-connections", "s", "max-speed", "T", "timeout", "U", "user-agent", "H", "header", "search"],
    query: ["h", "help", "V", "version"],
  }, ["axel"]),
  ...transferTable({
    mode: "smbget",
    writes: ["o", "outfile"],
    values: ["w", "workgroup", "u", "username", "p", "password"],
    query: ["h", "help", "V", "version"],
  }, ["smbget"]),
  ...transferTable({
    mode: "ncftpget",
    values: ["u", "p", "P", "j", "F", "W"],
    query: ["h", "help", "V", "version"],
  }, ["ncftpget"]),
  ...transferTable({
    mode: "ftpget",
    values: ["u", "p", "P"],
    query: ["h", "help"],
  }, ["ftpget"]),
  ...transferTable({ mode: "never", query: ["h", "help"] }, ["ncftpput", "ftpput"]),
  ...transferTable({
    mode: "tftp",
    writes: ["l"],
    values: ["r"],
    query: ["h", "help"],
  }, ["tftp"]),
  ...transferTable({
    mode: "lftp",
    values: ["e", "c", "f", "u", "p", "port"],
    query: ["h", "help", "version"],
  }, ["lftp"]),
  ...transferTable({
    mode: "ytdlp",
    writes: ["o", "output", "download-archive", "cookies"],
    dirs: ["P", "paths"],
    values: ["f", "format", "S", "format-sort", "merge-output-format", "a", "batch-file", "cookies-from-browser", "u", "username", "p", "password", "video-password", "ap-username", "ap-password", "r", "ratelimit", "throttled-rate", "R", "retries", "fragment-retries", "file-access-retries", "extractor-retries", "N", "concurrent-fragments", "buffer-size", "http-chunk-size", "downloader", "downloader-args", "external-downloader", "external-downloader-args", "ffmpeg-location", "postprocessor-args", "ppa", "exec", "match-filter", "reject-title", "date", "datebefore", "dateafter", "min-views", "max-views", "min-filesize", "max-filesize", "age-limit", "I", "playlist-items", "min-sleep-interval", "max-sleep-interval", "sleep-interval", "sleep-subtitles", "sleep-requests", "sub-lang", "sub-format", "convert-subs", "convert-thumbnails", "remux-video", "recode-video", "postprocessor", "replace-in-metadata", "parse-metadata", "source-address", "client-certificate", "client-certificate-password", "client-certificate-key", "impersonate", "extractor-args", "geo-verification-proxy", "xff", "referer", "user-agent", "add-header", "encoding", "print", "O", "print-to-file", "progress-template", "trim-filenames", "paths", "output", "download-archive", "cookies", "load-info-json", "config-location", "config-locations", "plugin-dirs", "cache-dir", "sponsorblock-mark", "sponsorblock-remove", "sponsorblock-chapter-title", "sponsorblock-api", "audio-format", "audio-quality", "sub-langs", "compat-options", "alias", "preset-alias", "js-runtimes", "remote-components"],
    query: ["h", "help", "version", "s", "simulate", "g", "get-url", "e", "get-title", "get-id", "get-thumbnail", "get-description", "get-duration", "get-filename", "get-format", "J", "dump-single-json", "j", "dump-json", "F", "list-formats", "list-subs", "list-thumbnails", "list-extractors", "extractor-descriptions", "ap-list-mso", "U", "update"],
  }, ["yt-dlp", "youtube-dl"]),
  ...transferTable({
    mode: "streamlink",
    writes: ["o", "output", "record", "record-and-play", "logfile"],
    values: ["p", "player", "a", "player-args", "http-header", "https-proxy", "http-proxy", "stream-timeout", "stream-segment-timeout", "stream-segment-attempts", "stream-segment-threads", "retry-streams", "retry-max", "retry-open", "l", "loglevel", "config", "plugin-dir", "default-stream", "stream-sorting-excludes", "stream-sorting-includes", "url", "twitch-api-header", "player-env", "player-passthrough", "stream-segment-duration", "stream-segment-queue-deadline", "hls-live-edge", "hls-segment-attempts", "hls-segment-ignore-names", "hls-segment-key-uri", "hls-segment-stream-data", "hls-segment-threads", "hls-segment-timeout", "hls-start-offset", "http-cookies", "http-cookies-file", "http-query-params", "http-session", "http-ssl-cert", "http-ssl-key", "interface", "locale", "logformat", "metadata", "plugin-dirs", "player-external-http-interface", "player-external-http-port", "record-and-play", "ringbuffer-size", "subprocess-errorlog", "subprocess-errorlog-path", "twitch-access-token-param", "webbrowser-cdp-host", "webbrowser-cdp-port", "webbrowser-cdp-timeout", "webbrowser-executable", "webbrowser-timeout"],
    query: ["h", "help", "version", "stream-url", "json", "j", "can-handle-url", "plugins", "show-matchers"],
  }, ["streamlink"]),
  ...transferTable({
    mode: "option",
    writes: ["o", "flv"],
    values: ["r", "rtmp", "n", "host", "c", "port", "playpath", "s", "swfUrl", "p", "pageUrl", "a", "app", "t", "tcUrl", "f", "flashVer", "C", "conn", "T", "token", "A", "start", "B", "stop", "m", "timeout", "b", "buffer", "k", "skip", "W", "swfAge", "auth", "jtv", "subscribe", "socks", "swfVfy", "swfsize", "swfhash", "netConnUrl"],
    query: ["h", "help", "V", "version"],
  }, ["rtmpdump"]),
  ...transferTable({
    mode: "gdown",
    writes: ["O", "output"],
    values: ["timeout", "speed", "cookies", "id", "format"],
    query: ["h", "help", "V", "version"],
  }, ["gdown"]),
  ...transferTable({
    mode: "httpie",
    writes: ["o", "output"],
    dirs: ["download-dir"],
    values: ["a", "auth", "auth-type", "verify", "cert", "cert-key", "ssl", "timeout", "session", "session-read-only", "style", "s", "pretty", "format", "print", "p", "max-redirects", "max-headers", "response-charset", "response-mime", "history-print"],
    query: ["h", "help", "version", "manual", "offline"],
  }, ["http", "https", "xh"]),
  ...transferTable({
    mode: "rsync",
    writes: ["log-file", "write-batch", "only-write-batch"],
    values: ["e", "rsh", "exclude", "include", "filter", "exclude-from", "include-from", "files-from", "max-size", "min-size", "max-delete", "bwlimit", "timeout", "contimeout", "port", "password-file", "rsync-path", "T", "temp-dir", "backup-dir", "link-dest", "compare-dest", "copy-dest", "chmod", "chown", "usermap", "groupmap", "address", "config", "sockopts", "protocol", "iconv", "checksum-choice", "compress-choice", "compress-level", "info", "out-format", "log-file-format", "modify-window", "skip-compress", "partial-dir", "B", "block-size", "M", "remote-option", "suffix", "max-alloc", "early-input", "stderr", "outbuf", "copy-as", "dparam", "log-file", "write-batch", "only-write-batch", "read-batch"],
    query: ["help", "version", "n", "dry-run", "list-only", "daemon"],
  }, ["rsync"]),
  ...transferTable({
    mode: "scp",
    values: ["P", "i", "F", "o", "l", "c", "J", "D", "S"],
    query: ["help"],
  }, ["scp"]),
  ...transferTable({
    mode: "rclone",
    writes: ["log-file"],
    values: ["config", "log-level", "transfers", "checkers", "buffer-size", "bwlimit", "timeout", "contimeout", "retries", "low-level-retries", "exclude", "include", "filter", "exclude-from", "include-from", "filter-from", "files-from", "max-age", "min-age", "max-size", "min-size", "max-depth", "backup-dir", "suffix", "hash", "metadata-set", "header-download", "header-upload", "user-agent", "bind", "ca-cert", "client-cert", "client-key", "password-command", "cache-dir", "temp-dir", "log-format", "log-file-max-size", "log-file-max-age", "log-file-max-backups", "max-backlog", "max-transfer", "max-delete", "max-delete-size", "multi-thread-streams", "multi-thread-cutoff", "multi-thread-write-buffer-size", "order-by", "retries-sleep", "stats", "stats-file-name-length", "stats-log-level", "stats-one-line-date-format", "stats-unit", "tpslimit", "tpslimit-burst", "track-renames-strategy", "local-encoding", "s3-access-key-id", "s3-secret-access-key", "s3-region", "s3-endpoint", "s3-location-constraint", "s3-acl", "s3-storage-class", "drive-client-id", "drive-client-secret", "drive-scope", "drive-root-folder-id", "drive-service-account-file", "drive-team-drive", "drive-v2-download-min-size", "drive-chunk-size", "drive-upload-cutoff", "drive-list-chunk", "drive-pacer-burst", "drive-pacer-min-sleep", "drive-resource-key", "drive-impersonate"],
    query: ["h", "help", "version", "n", "dry-run"],
  }, ["rclone"]),
  ...transferTable({
    mode: "aws",
    values: ["profile", "region", "endpoint-url", "output", "query", "ca-bundle", "cli-read-timeout", "cli-connect-timeout", "exclude", "include", "storage-class", "acl", "content-type", "cache-control", "content-encoding", "content-language", "content-disposition", "metadata", "expires", "website-redirect", "encryption", "sse", "kms-key-id", "grants", "tagging", "page-size", "expected-size", "source-region", "request-payer", "metadata-directive", "copy-props", "sse-c", "sse-c-key", "sse-c-copy-source", "sse-c-copy-source-key", "sse-kms-key-id", "checksum-algorithm", "checksum-mode", "object-lock-mode", "object-lock-retain-until-date", "object-lock-legal-hold-status", "annotation", "expected-bucket-owner", "expected-source-bucket-owner", "version-id", "if-match", "if-none-match", "if-modified-since", "if-unmodified-since"],
    query: ["help", "version", "dryrun"],
  }, ["aws"]),
  ...transferTable({
    mode: "gsutil",
    writes: ["L"],
    values: ["o", "h", "a", "s", "z", "x"],
    query: ["help", "version", "v"],
  }, ["gsutil"]),
  ...transferTable({
    mode: "gcloud",
    writes: ["manifest-path"],
    values: ["project", "account", "configuration", "verbosity", "format", "exclude", "include", "storage-class", "acl", "cache-control", "content-type", "content-encoding", "content-language", "content-disposition", "custom-time", "encryption-key", "predefined-acl", "predefined-default-object-acl", "retention-period", "if-generation-match", "if-metageneration-match", "if-generation-not-match", "if-metageneration-not-match", "manifest-path", "storage-layout", "pap", "public-access-prevention", "default-storage-class", "location", "labels", "label-file", "lifecycle-file", "cors-file", "web-main-page-suffix", "web-error-page", "retention", "default-encryption-key", "soft-delete-duration", "ip-filter-file", "custom-placement", "rpo", "anywhere-cache", "zone", "ttl", "admission-policy", "ingest-on-write"],
    query: ["h", "help", "version", "dry-run"],
  }, ["gcloud"]),
  ...transferTable({
    mode: "azcopy",
    values: ["log-level", "output-type", "output-level", "from-to", "exclude-pattern", "include-pattern", "exclude-path", "include-path", "block-size-mb", "put-blob-size-mb", "blob-type", "block-blob-tier", "page-blob-tier", "metadata", "content-type", "content-encoding", "content-language", "cache-control", "content-disposition", "cap-mbps", "overwrite", "check-md5", "s2s-source-change-validation", "s2s-invalid-metadata-handle-option", "s2s-handle-inventory", "list-of-files", "list-of-versions", "exclude-attributes", "include-attributes", "include-before", "include-after", "exclude-blob-type", "include-blob-type", "exclude-container", "include-container", "log-file", "job-id", "with-status", "with-version"],
    query: ["h", "help", "version", "dry-run"],
  }, ["azcopy"]),
  ...transferTable({
    mode: "git",
    writes: ["o", "output"],
    values: ["C", "c", "git-dir", "work-tree", "namespace", "exec-path", "config-env", "origin", "branch", "b", "upload-pack", "u", "depth", "filter", "reference", "reference-if-able", "template", "separate-git-dir", "j", "server-option", "format", "prefix", "remote", "exec", "initial-branch", "object-format", "ref-format", "also-filter-submodules", "bundle-uri", "shallow-since", "shallow-exclude", "config", "remote-submodules", "orphan", "attr-source", "list-cmds", "super-prefix", "version"],
    query: ["h", "help", "version"],
  }, ["git"]),
  ...transferTable({
    mode: "svn",
    values: ["username", "password", "config-dir", "config-option", "depth", "revision", "r", "encoding", "eol", "native-eol", "targets", "file", "F", "message", "m", "editor-cmd", "diff-cmd", "extensions", "x", "limit", "l", "search", "change", "c", "trust-server-cert-failures", "changelist", "cl", "set-depth", "revprop", "with-revprop", "with-all-revprops", "with-no-revprops", "show-revs", "diff3-cmd", "search-and"],
    query: ["h", "help", "version"],
  }, ["svn"]),
  ...transferTable({
    mode: "hg",
    writes: ["o", "output"],
    values: ["e", "ssh", "remotecmd", "config", "rev", "r", "branch", "b", "updaterev", "u", "template", "T", "limit", "l", "type", "t", "prefix", "exclude", "X", "include", "I", "repository", "R", "cwd", "encoding", "encodingmode", "version", "pager", "color", "noninteractive"],
    query: ["h", "help", "version"],
  }, ["hg"]),
  ...transferTable({
    mode: "fossil",
    values: ["A", "admin-user", "project-name", "project-desc", "template", "repository", "R", "user-override", "date-override", "user", "password", "ssh", "ssl-identity", "ssl-ca-location", "ssl-cert", "ssl-key", "ssl-passphrase", "ssl-protocol", "ssl-ciphers"],
    query: ["h", "help", "version"],
  }, ["fossil"]),
  ...transferTable({ mode: "operands", query: ["h", "help", "version"] }, ["sponge"]),
  ...transferTable({
    mode: "vcs",
    values: ["branch", "tag", "revision", "r", "rev", "username", "user", "password", "format", "depth", "origin", "template", "repository", "config", "remote"],
    query: ["h", "help", "version"],
  }, ["darcs", "bzr", "jj", "sl", "pijul"]),
  ...transferTable({
    mode: "cvs",
    values: ["z", "s", "T", "e", "r", "D", "k", "W", "j", "m", "F"],
    query: ["h", "help", "version"],
  }, ["cvs"]),
  ...transferTable({
    mode: "mc",
    values: ["config-dir", "C", "limit-upload", "limit-download", "storage-class", "attr", "tags", "encrypt-key", "region", "version-id", "checksum", "metadata"],
    query: ["h", "help", "version"],
  }, ["mc"]),
  ...transferTable({
    mode: "s3cmd",
    values: ["c", "config", "access_key", "secret_key", "region", "host", "host-bucket", "storage-class", "acl", "mime-type", "encoding", "add-header", "exclude", "include", "rexclude", "rinclude", "limit", "multipart-chunk-size-mb", "server-side-encryption-kms-id", "access-token", "role-arn", "limit-rate", "ca-certs", "ssl-cert", "ssl-key", "proxy-host", "proxy-port", "proxy-user", "proxy-pass", "socket-timeout", "max-retries"],
    query: ["h", "help", "version", "dry-run", "n"],
  }, ["s3cmd"]),
  ...transferTable({
    mode: "b2",
    values: ["threads", "exclude-regex", "include-regex", "exclude-dir-regex", "include-dir-regex", "exclude-if-modified-after", "exclude-if-modified-before", "compare-versions", "sync-policy", "max-download-bandwidth", "max-upload-bandwidth", "lifecycle-rule", "encryption", "info", "profile"],
    query: ["h", "help", "version", "dry-run"],
  }, ["b2"]),
  ...transferTable({
    mode: "az",
    writes: ["file", "dest", "destination"],
    values: ["account-name", "account-key", "connection-string", "sas-token", "container-name", "name", "path", "source", "pattern", "auth-mode", "subscription", "resource-group", "if-match", "if-none-match", "if-modified-since", "if-unmodified-since", "max-connections", "overwrite", "content-type", "content-encoding", "content-language", "content-cache-control", "content-disposition", "metadata", "tier", "tags", "lease-id", "snapshot", "version-id", "file-system", "directory", "output", "query"],
    query: ["h", "help", "version"],
  }, ["az"]),
  ...transferTable({
    mode: "oci",
    writes: ["file", "download-dir"],
    values: ["namespace-name", "bucket-name", "name", "prefix", "object-name", "compartment-id", "region", "config-file", "profile", "auth", "output", "query", "from-json", "range", "if-match", "if-none-match", "storage-tier", "content-type", "metadata", "opc-client-request-id", "parallel-download-count", "part-size", "exclude", "include", "object-prefix", "local-dir", "max-size"],
    query: ["h", "help", "version"],
  }, ["oci"]),
  ...transferTable({
    mode: "gallery",
    writes: ["download-archive"],
    dirs: ["d", "directory", "dest"],
    values: ["f", "filename", "config", "config-yaml", "config-toml", "cookies", "cookies-from-browser", "u", "username", "p", "password", "proxy", "range", "chapter-range", "filter", "chapter-filter", "sleep", "sleep-request", "sleep-extractor", "retries", "http-timeout", "user-agent", "referer", "source-address", "client-cert", "extractor-args", "postprocessor-args", "option", "o", "logfile", "error-file", "input-file", "i", "max-downloads", "min-filesize", "max-filesize", "date", "date-before", "date-after", "abort", "terminate", "exec", "exec-after", "print", "P", "cache-dir", "download-archive", "directory", "dest"],
    query: ["h", "help", "version", "g", "get-urls", "j", "dump-json", "J", "s", "simulate", "list-extractors", "extractor-descriptions", "K", "list-keywords"],
  }, ["gallery-dl"]),
  ...transferTable({
    mode: "youget",
    writes: ["O", "output-filename", "output"],
    dirs: ["o", "output-dir", "path"],
    values: ["format", "itag", "lang", "caption", "caption-lang", "player", "player-args", "http-proxy", "socks-proxy", "timeout", "input-file", "I", "cookies", "password", "username", "referer", "user-agent", "stream", "audio-format", "video-format", "output-filename", "output-dir", "path", "threads", "n", "speed", "chunk-size", "postprocessor", "sort", "quality", "site", "extractor-args", "proxy", "auth", "token", "format-sort", "merge-output-format", "audio-quality"],
    query: ["h", "help", "version", "i", "info", "json", "u", "url", "list-formats", "F"],
  }, ["you-get", "lux"]),
  ...transferTable({
    mode: "hf",
    writes: ["local-dir"],
    values: ["repo-type", "revision", "include", "exclude", "token", "cache-dir", "max-workers", "endpoint", "format", "limit", "sort", "search", "author", "library", "language", "license", "task", "model", "dataset", "space", "organization", "user", "collection", "paper", "job-id", "flavor", "timeout", "namespace", "name", "description", "sdk", "hardware", "secrets", "variables", "local-dir"],
    query: ["h", "help", "version"],
  }, ["hf", "huggingface-cli"]),
  ...transferTable({
    mode: "kaggle",
    dirs: ["p", "path"],
    values: ["d", "dataset", "c", "competition", "f", "file", "file-name", "user", "search", "sort-by", "size", "file-type", "license", "tag", "group", "category", "page", "max-size", "min-size", "path"],
    query: ["h", "help", "version"],
  }, ["kaggle"]),
  ...transferTable({
    mode: "croc",
    values: ["relay", "pass", "curve", "hash", "ip", "port", "code", "text", "exclude", "throttle-upload", "internal-dns"],
    query: ["h", "help", "version"],
  }, ["croc"]),
  ...transferTable({
    mode: "wormhole",
    writes: ["output-file"],
    dirs: ["output-dir"],
    values: ["relay-url", "transit-helper", "code-length", "code", "output-file", "output-dir", "appid", "tor-control-port", "socks-proxy"],
    query: ["h", "help", "version"],
  }, ["wormhole"]),
  ...transferTable({
    mode: "ipfs",
    writes: ["o", "output"],
    values: ["api", "config", "cid-base", "cid-version", "hash", "timeout", "encoding", "stream-channels", "output", "compression-level", "stdin-name", "chunker", "inline-limit", "max-file-links", "max-directory-links", "max-name-length", "max-file-size"],
    query: ["h", "help", "version"],
  }, ["ipfs"]),
  ...transferTable({
    mode: "torrent",
    dirs: ["w", "download-dir"],
    values: ["g", "config-dir", "p", "port", "u", "auth", "username", "password", "blocklist", "encryption", "peer-limit", "upload-limit", "download-limit", "ratio", "seed-ratio", "seed-idle", "script-torrent-done-filename", "incomplete-dir", "logfile", "pid-file", "bind-address-ipv4", "bind-address-ipv6", "rpc-bind-address", "rpc-port", "rpc-whitelist", "rpc-username", "rpc-password", "download-dir"],
    query: ["h", "help", "V", "version"],
  }, ["transmission-cli"]),
  ...transferTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["p", "source-port", "s", "source", "proxy", "proxy-auth", "proxy-type", "ssl-cert", "ssl-key", "ssl-verify", "ssl-trustfile", "ssl-ciphers", "ssl-alpn", "lua-exec", "exec", "sh-exec", "cmdexec", "allow", "deny", "max-conns", "idle-timeout", "wait", "connect-timeout", "recvq", "sendq", "source-address", "interface", "mtu", "ttl", "tos", "af", "family", "protocol", "output"],
    query: ["h", "help", "V", "version"],
  }, ["ncat"]),
  ...transferTable({
    mode: "socat",
    values: ["T", "t", "b", "lf"],
    query: ["h", "help", "V", "version"],
  }, ["socat"]),
  ...transferTable({
    mode: "unison",
    values: ["prefer", "ignore", "path", "logfile", "servercmd", "sshcmd", "sshargs", "copythreshold", "retry", "repeat", "ui", "profile", "root", "backup", "backupprefix", "backupsuffix", "backupdir", "maxbackups", "perms", "force", "preferpartial", "merge", "diff", "rootalias", "clientHostName", "maxthreads", "maxsize", "minsize", "sshversion", "rshargs", "socket"],
    query: ["h", "help", "version"],
  }, ["unison"]),
  ...transferTable({
    mode: "fetch",
    writes: ["o", "output"],
    values: ["B", "buffer-size", "i", "input-file", "P", "port", "R", "referer", "T", "timeout", "U", "user-agent", "w", "wait", "output", "auth", "user", "password", "http-user", "http-password", "ftp-user", "ftp-password", "proxy", "h", "host", "ca-cert", "ca-path", "client-cert", "client-key"],
    query: ["help", "version"],
  }, ["fetch"]),
};

interface TransferScan {
  operands: string[];
  written: string[];
  dirs: string[];
  flags: Set<string>;
  options: Map<string, string[]>;
}

function scanTransfer(args: string[], spec: TransferSpec): TransferScan {
  const operands: string[] = [], written: string[] = [], dirs: string[] = [];
  const flags = new Set<string>(), options = new Map<string, string[]>();
  const record = (name: string, value: string | undefined) => {
    if (value === undefined) return;
    options.set(name, [...(options.get(name) ?? []), value]);
    if (spec.writes?.includes(name)) written.push(value);
    if (spec.dirs?.includes(name)) dirs.push(value);
  };
  const valued = (name: string) => spec.writes?.includes(name) || spec.dirs?.includes(name) || spec.values?.includes(name);
  let ended = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (!ended && word === "--") { ended = true; continue; }
    if (ended || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      flags.add(name);
      if (valued(name)) record(name, eq === -1 ? args[++i] : body.slice(eq + 1));
      continue;
    }
    const body = word.slice(1);
    if (spec.flagWords?.includes(body)) { flags.add(body); continue; }
    const eq = body.indexOf("=");
    const longName = eq === -1 ? body : body.slice(0, eq);
    if (body.length > 1 && valued(longName)) {
      flags.add(longName);
      record(longName, eq === -1 ? args[++i] : body.slice(eq + 1));
      continue;
    }
    for (let at = 0; at < body.length; at++) {
      const letter = body[at]!;
      flags.add(letter);
      if (valued(letter)) {
        const attached = body.slice(at + 1).replace(/^=/, "");
        record(letter, attached === "" ? args[++i] : attached);
        break;
      }
    }
  }
  return { operands, written, dirs, flags, options };
}

function transferWrites(words: string[], dir: string): string[] {
  let at = 0;
  if (words[at] === "timeout") {
    at++;
    const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
    for (; words[at]?.startsWith("-"); at++) {
      if (words[at] === "--") { at++; break; }
      if (!words[at]!.includes("=") && values.has(words[at]!)) at++;
    }
    if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
  }
  if (words[at] === "busybox" || words[at] === "toybox") at++;
  const verb = path.basename(words[at] ?? "");
  const spec = TRANSFER[verb];
  if (!spec || spec.mode === "never") return [];
  const args = words.slice(at + 1);
  const clean = (target: string) => target.replace(/^~(?=$|\/)/, os.homedir());
  const usable = (target: string | undefined): target is string =>
    target !== undefined && target !== "" && target !== "-" && target !== "/dev/null" && target !== "/dev/stdout" && !/[$`]/.test(target) && !/%\([^)]*\)/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);
  const finish = (targets: (string | undefined)[]) =>
    [...new Set(targets.filter(usable).map((target) => path.resolve(dir, clean(target))))];
  const scan = scanTransfer(args, spec);
  const { operands, written, dirs, flags, options } = scan;
  const option = (...names: string[]) => names.flatMap((name) => options.get(name) ?? []).at(-1);
  if ((spec.query ?? []).some((name) => flags.has(name))) return [];
  const urlBase = (url: string) => {
    const noQuery = url.split(/[?#]/)[0]!;
    const base = noQuery.replace(/\/+$/, "").split("/").at(-1) ?? "";
    try { return decodeURIComponent(base); } catch { return base; }
  };
  const isRemote = (word: string | undefined) =>
    word !== undefined && (/^[a-z][a-z0-9+.-]*:\/\//i.test(word) || /^[^\/:]+:/.test(word));
  const sourceBase = (source: string) => {
    const stripped = source.replace(/\/+$/, "");
    const afterColon = isRemote(stripped) && !stripped.includes("://") ? stripped.slice(stripped.indexOf(":") + 1) : stripped;
    return urlBase(afterColon);
  };
  const copyDest = (sources: string[], dest: string | undefined, targetDir: string | undefined) => {
    if (targetDir !== undefined) return sources.length ? sources.map((source) => path.join(targetDir, sourceBase(source))) : [targetDir];
    if (dest === undefined) return [];
    if (sources.length > 1 || dest.endsWith("/")) return sources.map((source) => path.join(dest, sourceBase(source)));
    return [dest];
  };
  switch (spec.mode) {
    case "copy":
      return finish(dirs.length ? copyDest(operands, undefined, dirs.at(-1)) : copyDest(operands.slice(0, -1), operands.at(-1), undefined));
    case "install":
      if (flags.has("d") || flags.has("directory")) return finish(operands);
      return finish(dirs.length ? copyDest(operands, undefined, dirs.at(-1)) : copyDest(operands.slice(0, -1), operands.at(-1), undefined));
    case "link": {
      if (dirs.length) return finish(copyDest(operands, undefined, dirs.at(-1)));
      if (operands.length === 1) return finish([sourceBase(operands[0]!)]);
      return finish(copyDest(operands.slice(0, -1), operands.at(-1), undefined));
    }
    case "operands":
      return finish(operands);
    case "first":
      return finish([operands[0]]);
    case "dd": {
      const of = operands.find((word) => word.startsWith("of="));
      return of ? finish([of.slice(3)]) : [];
    }
    case "split": {
      if (flags.has("filter")) return [];
      return finish([operands[1] ?? "x"]);
    }
    case "csplit":
      return finish(written.length ? written : ["xx"]);
    case "curl": {
      const outDir = dirs.at(-1);
      const main = [...(options.get("o") ?? []), ...(options.get("output") ?? [])];
      const side = written.filter((target) => !main.includes(target));
      const placed = main.map((target) => outDir && !path.isAbsolute(target) ? path.join(outDir, target) : target);
      if (main.length) return finish([...side, ...placed]);
      if (flags.has("J") || flags.has("remote-header-name")) return finish([...side, ...(outDir ? [outDir] : [])]);
      if (flags.has("O") || flags.has("remote-name") || flags.has("remote-name-all")) {
        const urls = [...(options.get("url") ?? []), ...operands];
        const derived = urls.filter((url) => !/[{[]/.test(url)).map((url) => {
          const base = urlBase(url);
          return base ? (outDir ? path.join(outDir, base) : base) : undefined;
        });
        return finish([...side, ...derived]);
      }
      return finish(side);
    }
    case "wget": {
      const prefix = dirs.at(-1);
      const main = [...(options.get("O") ?? []), ...(options.get("output-document") ?? [])];
      const side = written.filter((target) => !main.includes(target));
      const background = flags.has("b") || flags.has("background");
      const extra = background && !side.length ? ["wget-log"] : [];
      if (main.length) return finish([...side, ...extra, ...main]);
      if (!operands.length) return finish([...side, ...extra, ...(prefix ? [prefix] : [])]);
      if (flags.has("r") || flags.has("recursive") || flags.has("m") || flags.has("mirror")) {
        if (prefix) return finish([...side, ...extra, prefix]);
        if (flags.has("nH") || flags.has("no-host-directories")) return finish([...side, ...extra, "."]);
        const host = operands[0]!.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split("/")[0];
        return finish([...side, ...extra, host]);
      }
      const derived = operands.map((url) => {
        let base = url.split(/[?#]/)[0]!.endsWith("/") ? "index.html" : urlBase(url) || "index.html";
        if ((flags.has("E") || flags.has("adjust-extension")) && !/\.html?$/i.test(base)) base = `${base}.html`;
        if (flags.has("x") || flags.has("force-directories")) {
          const rest = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
          const host = rest.split("/")[0]!;
          const urlPath = rest.slice(host.length).replace(/^\//, "");
          const placed = flags.has("nH") || flags.has("no-host-directories") ? urlPath : path.join(host, urlPath);
          return prefix ? path.join(prefix, placed) : placed;
        }
        return prefix ? path.join(prefix, base) : base;
      });
      return finish([...side, ...extra, ...derived]);
    }
    case "aria": {
      const outDir = dirs.at(-1);
      const main = [...(options.get("o") ?? []), ...(options.get("out") ?? [])];
      const side = written.filter((target) => !main.includes(target));
      const indexed = (options.get("index-out") ?? []).map((value) => value.slice(value.indexOf("=") + 1));
      if (main.length) return finish([...side, ...indexed, ...main.map((target) => outDir && !path.isAbsolute(target) ? path.join(outDir, target) : target)]);
      const derived = indexed.length ? [] : operands.filter((url) => /^[a-z][a-z0-9+.-]*:\/\//i.test(url)).map((url) => {
        const base = urlBase(url);
        return base ? (outDir ? path.join(outDir, base) : base) : undefined;
      });
      return finish([...side, ...indexed, ...derived]);
    }
    case "axel": {
      if (written.length) {
        const target = written.at(-1)!;
        if (target.endsWith("/") && operands[0]) return finish([path.join(target, urlBase(operands[0]))]);
        return finish(written);
      }
      return operands[0] ? finish([urlBase(operands[0])]) : [];
    }
    case "smbget": {
      if (written.length) return finish(written);
      if (flags.has("O") || flags.has("stdout")) return [];
      return operands[0] ? finish([urlBase(operands[0])]) : [];
    }
    case "ncftpget": {
      if (operands.length === 1 && operands[0]!.includes("://")) return finish([urlBase(operands[0]!)]);
      if (operands.length < 3) return [];
      const localDir = operands[1]!;
      return finish(operands.slice(2).map((file) => path.join(localDir, sourceBase(file))));
    }
    case "ftpget":
      return finish([operands[1]]);
    case "tftp": {
      if (flags.has("g")) return finish(written.length ? written : [sourceBase(option("r") ?? "")]);
      if (flags.has("p")) return [];
      const atGet = operands.indexOf("get");
      if (atGet !== -1) return finish([operands[atGet + 2] ?? sourceBase(operands[atGet + 1] ?? "")]);
      return [];
    }
    case "lftp": {
      const commands = [...(options.get("e") ?? []), ...(options.get("c") ?? [])].join(";");
      const out: string[] = [];
      for (const part of commands.split(";")) {
        const tokens = part.trim().split(/\s+/).filter(Boolean);
        if (tokens[0] === "get" || tokens[0] === "pget") {
          const atOut = tokens.indexOf("-o");
          out.push(atOut !== -1 ? tokens[atOut + 1]! : sourceBase(tokens[1] ?? ""));
        } else if (tokens[0] === "mirror") {
          const rest = tokens.slice(1).filter((token) => !token.startsWith("-"));
          out.push(rest[1] ?? ".");
        } else if (tokens[0] === "mget") {
          for (const file of tokens.slice(1).filter((token) => !token.startsWith("-"))) out.push(sourceBase(file));
        }
      }
      return finish(out);
    }
    case "ytdlp": {
      const pathsDir = dirs.at(-1)?.replace(/^[^:\/]+:/, "");
      const main = [...(options.get("o") ?? []), ...(options.get("output") ?? [])];
      const side = written.filter((target) => !main.includes(target));
      const literal = main.filter((target) => usable(target));
      if (literal.length) return finish([...side, ...literal]);
      if (pathsDir) return finish([...side, pathsDir]);
      return finish(side);
    }
    case "streamlink":
      return finish(written);
    case "option":
      return finish(written);
    case "gdown":
      return finish(written);
    case "httpie": {
      if (written.length) return finish(written);
      if (!flags.has("d") && !flags.has("download")) return [];
      const url = operands.find((word) => word.includes("://") || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(word));
      if (!url) return dirs.length ? finish(dirs) : [];
      const base = urlBase(url);
      return finish([dirs.at(-1) ? path.join(dirs.at(-1)!, base) : base]);
    }
    case "rsync": {
      if (operands.length < 2) return finish(written);
      const dest = operands.at(-1)!;
      if (isRemote(dest)) return finish(written);
      const sources = operands.slice(0, -1);
      const placed = sources.map((source) => {
        if (source.endsWith("/")) return dest;
        if (sources.length > 1 || dest.endsWith("/")) return path.join(dest, sourceBase(source));
        return dest;
      });
      return finish([...written, ...placed]);
    }
    case "scp": {
      if (operands.length < 2) return [];
      const dest = operands.at(-1)!;
      if (isRemote(dest)) return [];
      return finish(copyDest(operands.slice(0, -1), dest, undefined));
    }
    case "rclone": {
      const sub = operands[0];
      if (sub === "mkdir" || sub === "touch" || sub === "rcat") {
        return operands[1] && !isRemote(operands[1]) ? finish([...written, operands[1]]) : finish(written);
      }
      if (!["copy", "sync", "move", "copyto", "moveto", "copyurl"].includes(sub ?? "")) return finish(written);
      const dest = operands.at(-1);
      if (!dest || operands.length < 3 || isRemote(dest)) return finish(written);
      return finish([...written, dest]);
    }
    case "aws": {
      if (operands[0] !== "s3") return [];
      const sub = operands[1];
      if (!["cp", "sync", "mv"].includes(sub ?? "") || operands.length < 4) return [];
      const dest = operands.at(-1)!;
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(dest)) return [];
      const source = operands[2]!;
      if (sub === "sync" || flags.has("recursive")) return finish([dest]);
      if (dest.endsWith("/")) return finish([path.join(dest, sourceBase(source))]);
      return finish([dest]);
    }
    case "gsutil": {
      const sub = operands[0];
      if (!["cp", "rsync", "mv"].includes(sub ?? "") || operands.length < 3) return finish(written);
      if (sub === "rsync" && flags.has("n")) return [];
      const dest = operands.at(-1)!;
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(dest)) return finish(written);
      const source = operands[1]!;
      if (sub === "rsync" || flags.has("r") || flags.has("R")) return finish([...written, dest]);
      if (dest.endsWith("/")) return finish([...written, path.join(dest, sourceBase(source))]);
      return finish([...written, dest]);
    }
    case "gcloud": {
      if (operands[0] !== "storage") return [];
      const sub = operands[1];
      if (!["cp", "rsync", "mv"].includes(sub ?? "") || operands.length < 4) return finish(written);
      const dest = operands.at(-1)!;
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(dest)) return finish(written);
      const source = operands[2]!;
      if (sub === "rsync" || flags.has("r") || flags.has("recursive")) return finish([...written, dest]);
      if (dest.endsWith("/")) return finish([...written, path.join(dest, sourceBase(source))]);
      return finish([...written, dest]);
    }
    case "azcopy": {
      const sub = operands[0];
      if (!["copy", "sync"].includes(sub ?? "") || operands.length < 3) return [];
      const dest = operands.at(-1)!;
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(dest)) return [];
      return finish([dest]);
    }
    case "git": {
      const base = option("C") ? path.resolve(dir, clean(option("C")!)) : dir;
      const placed = (targets: (string | undefined)[]) =>
        [...new Set(targets.filter(usable).map((target) => path.resolve(base, clean(target))))];
      const sub = operands[0];
      if (sub === "clone") {
        const repo = operands[1];
        if (!repo) return [];
        if (operands[2]) return placed([operands[2]]);
        let name = sourceBase(repo);
        if (name.endsWith(".git")) name = name.slice(0, -4);
        if ((flags.has("bare") || flags.has("mirror")) && name) name = `${name}.git`;
        return placed([name]);
      }
      if (sub === "archive") return placed(written);
      if (sub === "bundle") return operands[1] === "create" ? placed([operands[2]]) : [];
      if (sub === "init") return placed([operands[1] ?? "."]);
      return [];
    }
    case "svn": {
      const sub = operands[0];
      if (sub === "checkout" || sub === "co" || sub === "export") {
        if (operands[2]) return finish([operands[2]]);
        return operands[1] ? finish([sourceBase(operands[1])]) : [];
      }
      if (sub === "update" || sub === "up") return finish([operands[1] ?? "."]);
      return [];
    }
    case "hg": {
      const sub = operands[0];
      if (sub === "clone") {
        if (operands[2]) return finish([operands[2]]);
        return operands[1] ? finish([sourceBase(operands[1]).replace(/\.hg$/, "")]) : [];
      }
      if (sub === "init") return finish([operands[1] ?? "."]);
      if (sub === "archive") return finish([operands[1]]);
      if (sub === "export") return finish(written);
      return [];
    }
    case "fossil": {
      const sub = operands[0];
      if (sub === "clone") return finish([operands[2]]);
      if (sub === "open") return finish([operands[2] ?? "."]);
      if (sub === "init" || sub === "new") return finish([operands[1]]);
      return [];
    }
    case "vcs": {
      const at = operands[0] === "git" ? 1 : 0;
      const sub = operands[at];
      if (["clone", "get", "branch", "checkout", "co"].includes(sub ?? "")) {
        if (operands[at + 2]) return finish([operands[at + 2]]);
        return operands[at + 1] ? finish([sourceBase(operands[at + 1]!).replace(/\.(?:git|hg)$/, "")]) : [];
      }
      if (sub === "init") return finish([operands[at + 1] ?? "."]);
      return [];
    }
    case "cvs": {
      let root: string | undefined, dest: string | undefined;
      const rest: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const word = args[i]!;
        if (word === "-d" && !rest.length) { root = args[++i]; continue; }
        if (word === "-d" && (rest[0] === "checkout" || rest[0] === "co" || rest[0] === "export")) { dest = args[++i]; continue; }
        if (word.startsWith("-") && rest.length === 0) { if (["-z", "-s", "-T", "-e"].includes(word)) i++; continue; }
        rest.push(word);
      }
      void root;
      if (!["checkout", "co", "export"].includes(rest[0] ?? "")) return [];
      return finish([dest ?? rest[1]]);
    }
    case "mc": {
      const sub = operands[0];
      if (!["cp", "mirror", "mv"].includes(sub ?? "") || operands.length < 3) return [];
      const dest = operands.at(-1)!;
      if (isRemote(dest)) return [];
      if (sub !== "mirror" && dest.endsWith("/")) return finish([path.join(dest, sourceBase(operands.at(-2)!))]);
      return finish([dest]);
    }
    case "s3cmd": {
      const sub = operands[0];
      if (sub === "get") return finish([operands[2] ?? (operands[1] ? sourceBase(operands[1]) : undefined)]);
      if (!["cp", "sync", "mv"].includes(sub ?? "") || operands.length < 3) return [];
      const dest = operands.at(-1)!;
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(dest)) return [];
      if (sub !== "sync" && dest.endsWith("/")) return finish([path.join(dest, sourceBase(operands.at(-2)!))]);
      return finish([dest]);
    }
    case "b2": {
      if (operands[0] === "download-file") return finish([operands[3]]);
      if (operands[0] === "file" && operands[1] === "download") return finish([operands[3]]);
      if (operands[0] === "sync" && operands.length >= 3) {
        const dest = operands.at(-1)!;
        return /^b2:\/\//i.test(dest) ? [] : finish([dest]);
      }
      return [];
    }
    case "az":
      return operands.includes("download") || operands.includes("download-batch") ? finish(written) : [];
    case "oci":
      return operands.includes("get") || operands.includes("bulk-download") ? finish(written) : [];
    case "gallery":
      return finish([...written, dirs.at(-1) ?? "."]);
    case "youget": {
      const name = written.at(-1);
      if (name) return finish([dirs.at(-1) && !path.isAbsolute(name) ? path.join(dirs.at(-1)!, name) : name]);
      return finish([dirs.at(-1) ?? "."]);
    }
    case "hf":
      return operands[0] === "download" ? finish(written) : [];
    case "kaggle":
      return operands.includes("download") ? finish([dirs.at(-1) ?? "."]) : [];
    case "croc":
      return operands[0] === "send" ? [] : finish(["."]);
    case "wormhole":
      return operands[0] === "receive" ? finish(written.length ? written : [dirs.at(-1) ?? "."]) : [];
    case "ipfs":
      return operands[0] === "get" ? finish(written.length ? written : [operands[1] ? sourceBase(operands[1]) : undefined]) : [];
    case "torrent":
      return finish([dirs.at(-1) ?? "."]);
    case "socat":
      return finish(operands.flatMap((word) => {
        const match = /^(?:OPEN|CREATE|TRUNC|APPEND):([^,]+)/.exec(word);
        return match ? [match[1]!] : [];
      }));
    case "unison":
      return finish(operands.filter((word) => !isRemote(word)));
    case "fetch": {
      if (written.length) return finish(written);
      return operands[0] ? finish([urlBase(operands[0])]) : [];
    }
    default:
      return [];
  }
}


/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a copy, move, download or transfer tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...transferWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
