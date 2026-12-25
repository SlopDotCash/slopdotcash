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

type FetchMode = "curl" | "wget" | "aria" | "axel" | "ytdlp" | "dest" | "clone" | "dir" | "named";
interface FetchSpec {
  mode: FetchMode;
  out?: string[];
  dir?: string[];
  side?: string[];
  values?: string[];
  query?: string[];
  flags?: string[];
  sub?: string[];
}
interface ParsedFetch { pos: string[]; opts: Map<string, string[]>; flags: Set<string> }

const DOWNLOAD: Record<string, FetchSpec> = {
  curl: { mode: "curl", out: ["o", "output"], dir: ["output-dir"], side: ["D", "dump-header", "c", "cookie-jar", "trace", "trace-ascii", "etag-save", "libcurl", "stderr"], values: ["url", "K", "config", "b", "cookie", "F", "form", "form-string", "d", "data", "data-raw", "data-binary", "data-urlencode", "data-ascii", "H", "header", "A", "user-agent", "e", "referer", "u", "user", "x", "proxy", "proxy-user", "cacert", "capath", "cert", "cert-type", "key", "key-type", "pass", "retry", "retry-delay", "retry-max-time", "connect-timeout", "m", "max-time", "limit-rate", "resolve", "connect-to", "interface", "dns-servers", "T", "upload-file", "w", "write-out", "etag-compare", "alt-svc", "hsts", "unix-socket", "abstract-unix-socket", "pinnedpubkey", "crlfile", "engine", "ciphers", "tls-max", "X", "request", "oauth2-bearer", "aws-sigv4", "delegation", "krb", "service-name", "mail-from", "mail-rcpt", "Q", "quote", "r", "range", "z", "time-cond", "max-filesize", "speed-limit", "speed-time", "expect100-timeout", "keepalive-time", "local-port", "noproxy", "preproxy", "proxy-header", "socks5", "socks5-hostname", "socks4", "socks4a", "telnet-option", "tftp-blksize", "P", "ftp-port", "ftp-account", "ftp-method", "hostpubmd5", "hostpubsha256", "login-options", "netrc-file", "parallel-max", "rate", "sasl-authzid", "trace-config", "variable", "expand-variable", "expand-url", "expand-output", "json", "url-query", "doh-url", "dns-ipv4-addr", "dns-ipv6-addr", "happy-eyeballs-timeout-ms", "proto", "proto-redir", "ech"], query: ["help", "version", "V", "manual"], flags: ["remote-name", "O", "remote-header-name", "J", "remote-name-all", "create-dirs", "fail", "location", "L", "silent", "s", "show-error", "S", "verbose", "v", "head", "I", "insecure", "k", "compressed", "globoff", "g", "ipv4", "4", "ipv6", "6", "http1.1", "http2", "http3", "next", "parallel", "Z", "no-clobber", "clobber", "fail-early", "fail-with-body", "remote-time", "R", "retry-all-errors", "retry-connrefused", "styled-output", "progress-bar", "progress-meter", "no-progress-meter", "disable", "q", "append", "a", "ftp-create-dirs", "ftp-pasv", "ftp-skip-pasv-ip", "ftp-ssl-control", "list-only", "l", "use-ascii", "B", "crlf", "digest", "basic", "ntlm", "negotiate", "anyauth", "location-trusted", "post301", "post302", "post303", "proxy-anyauth", "proxy-basic", "proxy-digest", "proxy-negotiate", "proxy-ntlm", "raw", "ssl", "ssl-reqd", "ssl-allow-beast", "ssl-auto-client-cert", "ssl-no-revoke", "path-as-is", "suppress-connect-headers", "haproxy-protocol", "tcp-fastopen", "tcp-nodelay", "N", "tlsv1.2", "tlsv1.3"] },
  wget: { mode: "wget", out: ["O", "output-document"], dir: ["P", "directory-prefix"], side: ["o", "output-file", "a", "append-output", "save-cookies", "warc-file"], values: ["i", "input-file", "load-cookies", "t", "tries", "T", "timeout", "dns-timeout", "connect-timeout", "read-timeout", "w", "wait", "waitretry", "header", "post-data", "post-file", "body-data", "body-file", "method", "user", "password", "http-user", "http-password", "proxy-user", "proxy-password", "proxy", "e", "execute", "U", "user-agent", "referer", "bind-address", "limit-rate", "Q", "quota", "R", "reject", "A", "accept", "D", "domains", "exclude-domains", "l", "level", "cut-dirs", "B", "base", "config", "warc-header", "warc-max-size", "warc-tempdir", "certificate", "private-key", "ca-certificate", "ca-directory", "crl-file", "random-file", "egd-file", "secure-protocol", "ciphers", "pinnedpubkey", "start-pos", "retry-on-http-error", "restrict-file-names", "ignore-tags", "follow-tags", "I", "include-directories", "X", "exclude-directories", "progress", "ftp-user", "ftp-password", "prefer-family", "max-redirect", "use-askpass", "local-encoding", "remote-encoding", "warc-compression"], query: ["help", "version", "V"], flags: ["spider", "background", "b", "content-disposition", "content-on-error", "adjust-extension", "E", "html-extension", "recursive", "r", "mirror", "m", "page-requisites", "p", "no-directories", "nd", "force-directories", "x", "no-host-directories", "nH", "protocol-directories", "timestamping", "N", "no-clobber", "nc", "continue", "c", "quiet", "q", "verbose", "v", "debug", "d", "server-response", "S", "delete-after", "convert-links", "k", "backup-converted", "span-hosts", "H", "relative", "L", "no-parent", "np", "save-headers", "trust-server-names", "keep-session-cookies", "no-cookies", "no-cache", "https-only", "no-check-certificate", "no-proxy", "inet4-only", "4", "inet6-only", "6", "unlink", "ask-password", "random-wait", "auth-no-challenge", "no-http-keep-alive", "ignore-length", "follow-ftp", "show-progress", "no-verbose", "nv", "convert-file-only", "K", "no-glob", "no-remove-listing", "retr-symlinks", "preserve-permissions", "no-passive-ftp", "passive-ftp", "no-dns-cache", "dns-cache", "use-server-timestamps", "if-modified-since", "no-iri", "iri", "unrestricted", "no-config", "warc-cdx", "retry-connrefused"] },
  wget2: { mode: "wget", out: ["O", "output-document"], dir: ["P", "directory-prefix"], side: ["o", "output-file", "a", "append-output", "save-cookies"], values: ["i", "input-file", "load-cookies", "t", "tries", "T", "timeout", "w", "wait", "header", "post-data", "post-file", "user", "password", "proxy", "U", "user-agent", "referer", "limit-rate", "Q", "quota", "R", "reject", "A", "accept", "D", "domains", "exclude-domains", "l", "level", "cut-dirs", "B", "base", "config", "certificate", "private-key", "ca-certificate"], query: ["help", "version", "V"], flags: ["spider", "background", "b", "recursive", "r", "mirror", "m", "no-directories", "nd", "no-host-directories", "nH", "continue", "c", "quiet", "q", "verbose", "v", "debug", "d", "server-response", "S"] },
  aria2c: { mode: "aria", out: ["o", "out"], dir: ["d", "dir"], side: ["l", "log", "save-session", "save-cookies", "index-out"], values: ["i", "input-file", "load-cookies", "x", "max-connection-per-server", "s", "split", "k", "min-split-size", "header", "certificate", "private-key", "seed-time", "seed-ratio", "bt-max-peers", "listen-port", "dht-listen-port", "max-download-limit", "max-upload-limit", "lowest-speed-limit", "timeout", "connect-timeout", "m", "max-tries", "retry-wait", "http-user", "http-passwd", "ftp-user", "ftp-passwd", "all-proxy", "all-proxy-user", "all-proxy-passwd", "http-proxy", "https-proxy", "ftp-proxy", "no-proxy", "referer", "U", "user-agent", "j", "max-concurrent-downloads", "max-overall-download-limit", "max-overall-upload-limit", "file-allocation", "disk-cache", "checksum", "piece-length", "bt-tracker", "bt-exclude-tracker", "bt-external-ip", "bt-min-crypto-level", "bt-prioritize-piece", "bt-stop-timeout", "dht-entry-point", "dht-entry-point6", "dht-file-path", "dht-file-path6", "gid", "metalink-language", "metalink-location", "metalink-os", "metalink-version", "min-tls-version", "netrc-path", "peer-agent", "peer-id-prefix", "proxy-method", "rpc-listen-port", "select-file", "server-stat-if", "server-stat-of", "server-stat-timeout", "socket-recv-buffer-size", "stop", "stop-with-process", "stream-piece-selector", "summary-interval", "uri-selector", "on-download-complete", "on-download-error", "on-download-pause", "on-download-start", "on-download-stop", "on-bt-download-complete", "conf-path", "download-result", "event-poll", "max-resume-failure-tries", "rpc-certificate", "rpc-max-request-size", "rpc-passwd", "rpc-private-key", "rpc-secret", "rpc-user", "save-session-interval", "console-log-level", "log-level", "max-download-result", "max-mmap-limit", "metalink-base-uri", "optimize-concurrent-downloads", "parameterized-uri", "realtime-chunk-checksum", "remote-time", "show-console-readout"], query: ["help", "h", "version", "v"], flags: ["dry-run", "continue", "c", "daemon", "D", "quiet", "q", "allow-overwrite", "auto-file-renaming", "conditional-get", "force-save", "pause", "pause-metadata", "remove-control-file", "show-files", "human-readable", "disable-ipv6", "no-conf", "no-netrc", "hash-check-only", "bt-metadata-only", "bt-save-metadata", "bt-hash-check-seed", "bt-remove-unselected-file", "bt-force-encryption", "bt-require-crypto", "bt-seed-unverified", "enable-dht", "enable-dht6", "enable-peer-exchange", "follow-metalink", "follow-torrent", "check-integrity", "check-certificate", "ftp-pasv", "ftp-reuse-connection", "http-accept-gzip", "http-auth-challenge", "http-no-cache", "no-file-allocation-limit", "save-not-found", "truncate-console-readout", "use-head", "async-dns", "content-disposition-default-utf8", "deferred-input", "enable-color", "enable-http-keep-alive", "enable-http-pipelining", "enable-mmap", "enable-rpc", "rpc-allow-origin-all", "rpc-listen-all", "rpc-save-upload-metadata", "rpc-secure"] },
  axel: { mode: "axel", out: ["o", "output"], values: ["n", "num-connections", "s", "max-speed", "H", "header", "U", "user-agent", "S", "search", "buffer-size", "max-redirect", "timeout"], query: ["help", "h", "version", "V"], flags: ["no-proxy", "N", "alternate", "a", "quiet", "q", "verbose", "v", "insecure"] },
  "yt-dlp": { mode: "ytdlp", out: ["o", "output"], dir: ["P", "paths"], side: ["download-archive", "cookies"], values: ["f", "format", "S", "format-sort", "r", "limit-rate", "R", "retries", "fragment-retries", "socket-timeout", "source-address", "proxy", "u", "username", "p", "password", "video-password", "ap-username", "ap-password", "I", "playlist-items", "max-downloads", "dateafter", "datebefore", "date", "match-filter", "break-match-filter", "min-filesize", "max-filesize", "age-limit", "referer", "user-agent", "add-header", "extractor-args", "throttled-rate", "http-chunk-size", "downloader-args", "merge-output-format", "remux-video", "recode-video", "audio-format", "audio-quality", "sub-langs", "sub-format", "convert-subs", "output-na-placeholder", "trim-filenames", "exec", "print", "cookies-from-browser", "config-location", "config-locations", "cache-dir", "plugin-dirs", "ffmpeg-location", "external-downloader", "external-downloader-args", "downloader", "impersonate", "geo-verification-proxy", "xff", "sleep-requests", "sleep-interval", "max-sleep-interval", "sleep-subtitles", "playlist-start", "playlist-end", "wait-for-video", "color", "compat-options", "alias", "preset-alias", "load-info-json", "a", "batch-file", "encoding", "sponsorblock-mark", "sponsorblock-remove", "sponsorblock-chapter-title", "sponsorblock-api", "N", "concurrent-fragments", "buffer-size", "download-sections", "chapter-title", "postprocessor-args", "progress-template", "min-views", "max-views", "skip-playlist-after-errors"], query: ["help", "h", "version", "list-formats", "F", "list-subs", "list-thumbnails", "dump-json", "j", "dump-single-json", "J", "simulate", "s", "skip-download", "get-url", "g", "get-title", "e", "get-id", "get-thumbnail", "get-description", "get-duration", "get-filename", "dump-user-agent"], flags: ["simulate", "s", "skip-download", "list-formats", "F", "dump-json", "j", "dump-single-json", "J", "get-url", "g", "get-title", "e", "get-id", "get-thumbnail", "get-description", "get-duration", "get-filename", "extract-audio", "x", "keep-video", "k", "no-overwrites", "w", "force-overwrites", "restrict-filenames", "windows-filenames", "write-description", "write-info-json", "write-annotations", "write-thumbnail", "write-all-thumbnails", "write-subs", "write-auto-subs", "write-link", "embed-subs", "embed-thumbnail", "embed-metadata", "embed-chapters", "embed-info-json", "ignore-errors", "i", "quiet", "q", "verbose", "v", "no-warnings", "yes-playlist", "no-playlist", "flat-playlist", "playlist-reverse", "playlist-random", "lazy-playlist", "live-from-start", "mark-watched", "no-mark-watched", "continue", "no-continue", "part", "no-part", "mtime", "no-mtime", "prefer-free-formats", "check-formats", "no-check-formats", "hls-prefer-native", "hls-use-mpegts", "no-progress", "progress", "console-title", "newline", "ignore-config", "no-config-locations", "abort-on-error", "no-abort-on-error", "break-on-existing", "break-on-reject", "video-multistreams", "audio-multistreams", "xattrs", "concat-playlist", "fixup", "no-post-overwrites", "post-overwrites"] },
  "youtube-dl": { mode: "ytdlp", out: ["o", "output"], dir: ["P", "paths"], side: ["download-archive", "cookies"], values: ["f", "format", "r", "limit-rate", "R", "retries", "socket-timeout", "source-address", "proxy", "u", "username", "p", "password", "video-password", "playlist-items", "max-downloads", "dateafter", "datebefore", "date", "match-filter", "min-filesize", "max-filesize", "age-limit", "referer", "user-agent", "add-header", "merge-output-format", "audio-format", "audio-quality", "sub-lang", "sub-format", "convert-subs", "output-na-placeholder", "exec", "print", "config-location", "cache-dir", "ffmpeg-location", "external-downloader", "external-downloader-args", "sleep-interval", "max-sleep-interval", "playlist-start", "playlist-end", "a", "batch-file", "encoding", "postprocessor-args", "progress-template"], query: ["help", "h", "version", "list-formats", "F", "list-subs", "list-thumbnails", "dump-json", "j", "dump-single-json", "J", "simulate", "s", "skip-download", "get-url", "g", "get-title", "e", "get-id", "get-thumbnail", "get-description", "get-duration", "get-filename", "dump-user-agent"], flags: ["simulate", "s", "skip-download", "list-formats", "F", "dump-json", "j", "dump-single-json", "J", "get-url", "g", "get-title", "e", "get-id", "get-thumbnail", "get-description", "get-duration", "get-filename", "extract-audio", "x", "keep-video", "k", "no-overwrites", "w", "force-overwrites", "restrict-filenames", "windows-filenames", "write-description", "write-info-json", "write-annotations", "write-thumbnail", "write-all-thumbnails", "write-sub", "write-auto-sub", "embed-subs", "embed-thumbnail", "add-metadata", "ignore-errors", "i", "quiet", "q", "verbose", "v", "no-warnings", "yes-playlist", "no-playlist", "flat-playlist", "continue", "part", "mtime", "prefer-free-formats", "hls-prefer-native", "hls-use-mpegts", "no-progress", "progress", "console-title", "newline", "ignore-config", "abort-on-error", "xattrs", "fixup"] },
  scp: { mode: "dest", values: ["P", "i", "F", "o", "l", "c", "J", "S", "D"], query: ["help"], flags: ["r", "p", "q", "v", "C", "B", "A", "O", "T", "3", "4", "6"] },
  rsync: { mode: "dest", side: ["log-file"], values: ["e", "rsh", "exclude", "include", "exclude-from", "include-from", "files-from", "out-format", "bwlimit", "timeout", "contimeout", "port", "password-file", "address", "sockopts", "outbuf", "chmod", "chown", "usermap", "groupmap", "max-size", "min-size", "max-delete", "compare-dest", "copy-dest", "link-dest", "T", "temp-dir", "partial-dir", "backup-dir", "suffix", "modify-window", "checksum-seed", "iconv", "protocol", "config", "dparam", "write-batch", "only-write-batch", "read-batch", "f", "filter", "B", "block-size", "log-file-format"], query: ["help", "version"], flags: ["archive", "a", "recursive", "r", "verbose", "v", "quiet", "q", "dry-run", "n", "compress", "z", "checksum", "c", "update", "u", "delete", "delete-before", "delete-during", "delete-delay", "delete-after", "delete-excluded", "ignore-errors", "force", "progress", "P", "partial", "delay-updates", "inplace", "append", "append-verify", "existing", "ignore-existing", "remove-source-files", "del", "ignore-missing-args", "delete-missing-args", "prune-empty-dirs", "m", "numeric-ids", "human-readable", "h", "itemize-changes", "i", "stats", "list-only", "relative", "R", "no-implied-dirs", "backup", "b", "links", "l", "copy-links", "L", "copy-unsafe-links", "safe-links", "munge-links", "copy-dirlinks", "k", "keep-dirlinks", "K", "hard-links", "H", "perms", "p", "executability", "E", "acls", "A", "xattrs", "X", "owner", "o", "group", "g", "devices", "specials", "D", "times", "t", "omit-dir-times", "O", "omit-link-times", "J", "super", "fake-super", "sparse", "S", "preallocate", "whole-file", "W", "one-file-system", "x", "dirs", "d", "no-motd", "8", "ipv4", "4", "ipv6", "6", "daemon", "blocking-io", "no-blocking-io"] },
  rclone: { mode: "dest", sub: ["copy", "sync", "move", "copyto", "moveto", "copyurl"], side: ["log-file"], values: ["config", "transfers", "checkers", "exclude", "include", "exclude-from", "include-from", "filter-from", "files-from", "max-depth", "min-size", "max-size", "max-age", "min-age", "bwlimit", "tpslimit", "tpslimit-burst", "timeout", "contimeout", "retries", "retries-sleep", "low-level-retries", "buffer-size", "cache-dir", "temp-dir", "backup-dir", "suffix", "track-renames-strategy", "order-by", "multi-thread-streams", "multi-thread-cutoff", "multi-thread-chunk-size", "stats", "log-level", "log-format", "dump", "cpuprofile", "memprofile", "password-command", "metadata-set", "metadata-mapper", "header", "header-download", "header-upload", "rc-addr", "rc-user", "rc-pass"], query: ["help", "h", "version"], flags: ["dry-run", "n", "interactive", "i", "verbose", "v", "quiet", "q", "progress", "P", "checksum", "size-only", "ignore-size", "ignore-checksum", "ignore-existing", "ignore-errors", "ignore-case", "ignore-times", "immutable", "inplace", "no-check-dest", "no-traverse", "no-update-modtime", "no-update-dir-modtime", "update", "use-server-modtime", "delete-before", "delete-during", "delete-after", "delete-excluded", "check-first", "create-empty-src-dirs", "track-renames", "suffix-keep-extension", "metadata", "local-follow-links", "local-links", "local-hard-links", "local-no-preallocate", "local-no-check-updated", "local-no-set-modtime", "local-no-unicode-normalization", "local-case-insensitive", "local-one-file-system", "local-skip-links", "local-no-sparse", "local-no-set-dir-modtime", "use-mmap", "multi-thread-write-buffer-size", "stats-one-line", "syslog", "daemon", "rc", "ask-password"] },
  gsutil: { mode: "dest", sub: ["cp", "rsync", "mv"], side: ["L"], values: ["h", "o", "i", "u", "a", "z", "s", "L"], query: ["help", "version"], flags: ["m", "r", "R", "n", "q", "d", "D", "e", "P", "v", "c", "j", "k"] },
  azcopy: { mode: "dest", sub: ["copy", "sync"], values: ["overwrite", "check-md5", "block-size-mb", "blob-type", "block-blob-tier", "page-blob-tier", "metadata", "content-type", "content-encoding", "content-language", "content-disposition", "cache-control", "include-path", "exclude-path", "include-pattern", "exclude-pattern", "include-regex", "exclude-regex", "include-before", "include-after", "list-of-files", "exclude-blob-type", "from-to", "cap-mbps", "log-level", "output-type", "output-level", "job-id", "trusted-microsoft-suffixes"], query: ["help", "h", "version"], flags: ["recursive", "dry-run", "follow-symlinks", "disable-auto-decoding", "trailing-dot", "preserve-smb-info", "preserve-smb-permissions", "preserve-posix-properties", "force-if-readonly", "as-subdir", "check-length", "put-md5", "s2s-preserve-access-tier", "s2s-preserve-blob-tags", "cancel-from-stdin"] },
  gdown: { mode: "named", out: ["O", "output"], values: ["speed", "proxy", "cookies", "format", "user-agent"], query: ["help", "h", "version", "V"], flags: ["folder", "remaining-ok", "no-cookies", "no-check-certificate", "continue", "c", "quiet", "q", "fuzzy", "id"] },
  ipfs: { mode: "named", sub: ["get"], out: ["o", "output"], values: ["api", "config", "config-file", "cid-base", "cid-version", "repo-dir", "timeout", "enc", "encoding", "compression-level"], query: ["help", "h", "version"], flags: ["progress", "p", "archive", "a", "compress", "C", "local", "L", "offline", "debug", "stream-channels"] },
  "you-get": { mode: "dir", dir: ["o", "output-dir"], out: ["O", "output-filename"], values: ["format", "itag", "lang", "caption", "proxy", "socks-proxy", "http-proxy", "https-proxy", "extractor-proxy", "timeout", "player", "player-args", "cookies", "username", "password"], query: ["help", "h", "version", "V", "info", "i", "json", "url", "u"], flags: ["force", "f", "skip-existing-file-size-check", "no-merge", "no-caption", "no-progress", "insecure", "k", "debug", "d", "verbose", "v", "quiet", "q", "playlist", "l", "m3u8", "stream", "s", "info", "i", "json", "url", "u"] },
  lux: { mode: "dir", dir: ["o", "output-dir"], out: ["O", "output-filename"], values: ["f", "format", "c", "cookie", "n", "thread", "retry", "r", "referer", "user-agent", "ua", "proxy", "http-proxy", "https-proxy", "socks-proxy", "timeout", "chunk-size", "file-name-length", "aria2-addr", "aria2-method", "aria2-token"], query: ["help", "h", "version", "V", "info", "i", "json", "j"], flags: ["playlist", "p", "stream", "s", "info", "i", "json", "j", "multi-thread", "m", "silent", "S", "debug", "d", "verbose", "v", "quiet", "q", "episode-title-only", "aria2"] },
  megaget: { mode: "named", out: ["path"], values: ["username", "password"], query: ["help", "h", "version", "V"], flags: ["reload", "no-progress", "debug", "d", "verbose", "v", "quiet", "q"] },
  megadl: { mode: "named", out: ["path"], values: ["username", "password"], query: ["help", "h", "version", "V"], flags: ["reload", "no-progress", "debug", "d", "verbose", "v", "quiet", "q"] },
};

function parseFetch(args: string[], spec: FetchSpec): ParsedFetch {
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
    const letters = eq === -1 ? long : long.slice(0, eq);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if ((spec.flags ?? []).includes(letter) && !(spec.out ?? []).includes(letter) && !(spec.dir ?? []).includes(letter) && !(spec.side ?? []).includes(letter)) { flags.add(letter); continue; }
      if (valueNames.has(letter)) {
        const tail = letters.slice(i + 1).replace(/^=/, "");
        put(letter, tail || (eq === -1 ? args[++at] ?? "" : long.slice(eq + 1)));
        break;
      }
      flags.add(letter);
    }
  }
  return { pos, opts, flags };
}

const localFetch = (target: string | undefined): string | undefined =>
  target && target !== "-" && target !== "/dev/stdout" && target !== "/dev/null" && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) ? target : undefined;
const fetchOpt = (parsed: ParsedFetch, names: string[] = []): string[] => names.flatMap((name) => parsed.opts.get(name) ?? []);
const remoteName = (url: string): string | undefined => {
  const clean = url.split(/[?#]/)[0]!.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, "");
  if (!clean || clean.endsWith("/")) return undefined;
  const name = clean.split("/").at(-1);
  return name && name !== "." && name !== ".." ? name : undefined;
};
const isRemoteDest = (target: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^[^/\s]+:/.test(target);

function downloadWrites(verb: string, args: string[]): string[] {
  if (verb === "git" || verb === "hg" || verb === "svn") {
    let at = 0, base = ".";
    for (; args[at]?.startsWith("-"); at++) {
      if ((args[at] === "-C" || args[at] === "--cwd") && args[at + 1]) base = args[++at]!;
      else if (args[at] === "-c" || args[at] === "--config") at++;
    }
    const sub = args[at] ?? "";
    const wanted = verb === "svn" ? /^(?:checkout|co)$/ : /^clone$/;
    if (!wanted.test(sub)) return [];
    const spec: FetchSpec = { mode: "clone", values: ["b", "branch", "o", "origin", "c", "config", "depth", "template", "separate-git-dir", "reference", "reference-if-able", "j", "jobs", "filter", "server-option", "u", "upload-pack", "revision", "r", "username", "password", "config-dir", "depth", "filter", "sparse", "bundle-uri", "recurse-submodules", "jobs", "reference", "dissociate", "single-branch", "no-tags", "tags", "mirror", "bare", "shared", "local", "no-local", "hardlinks", "no-hardlinks", "quiet", "q", "verbose", "v", "progress", "no-checkout", "n", "checkout", "recurse-submodules", "remote-submodules", "shallow-submodules", "no-shallow-submodules", "separate-git-dir", "template", "config", "c", "depth", "filter", "sparse", "bundle-uri", "origin", "o", "branch", "b", "upload-pack", "u", "jobs", "j", "reference", "reference-if-able", "dissociate", "single-branch", "no-tags", "tags", "mirror", "bare", "shared", "local", "no-local", "hardlinks", "no-hardlinks", "quiet", "q", "verbose", "v", "progress", "no-checkout", "n"], query: ["help", "h", "version"], flags: ["quiet", "q", "verbose", "v", "progress", "no-checkout", "n", "mirror", "bare", "shared", "local", "no-local", "hardlinks", "no-hardlinks", "single-branch", "no-tags", "tags", "dissociate", "sparse", "recurse-submodules", "remote-submodules", "shallow-submodules", "no-shallow-submodules"] };
    const parsed = parseFetch(args.slice(at + 1), spec);
    if ([...parsed.flags].some((flag) => (spec.query ?? []).includes(flag))) return [];
    const source = parsed.pos[0];
    const dest = parsed.pos[1] ?? (source ? remoteName(source.replace(/\.git$/, "")) : undefined);
    return dest && !isRemoteDest(dest) ? [base === "." ? dest : path.join(base, dest)] : [];
  }
  if (verb === "pip" || verb === "pip3" || verb === "pipx") {
    if (args[0] !== "download") return [];
    const spec: FetchSpec = { mode: "dir", dir: ["d", "dest", "destination"], values: ["r", "requirement", "i", "index-url", "extra-index-url", "find-links", "f", "platform", "python-version", "implementation", "abi", "only-binary", "no-binary", "constraint", "c", "editable", "e", "src", "prefix", "target", "t", "root", "cache-dir", "no-cache-dir", "disable-pip-version-check", "no-color", "no-input", "quiet", "q", "verbose", "v", "log", "proxy", "retries", "timeout", "exists-action", "trusted-host", "cert", "client-cert", "keyring-provider", "use-feature", "use-deprecated", "config-settings", "C", "build-constraint", "require-hashes", "no-deps", "pre", "prefer-binary", "no-build-isolation", "check-build-dependencies", "use-pep517", "no-use-pep517", "ignore-installed", "I", "force-reinstall", "upgrade", "U", "upgrade-strategy", "user", "root-user-action", "break-system-packages", "target", "t", "prefix", "src", "editable", "e", "requirement", "r", "constraint", "c", "index-url", "i", "extra-index-url", "find-links", "f", "platform", "python-version", "implementation", "abi", "only-binary", "no-binary", "require-hashes", "no-deps", "pre", "prefer-binary", "no-build-isolation", "check-build-dependencies", "use-pep517", "no-use-pep517", "ignore-installed", "I", "force-reinstall", "upgrade", "U", "upgrade-strategy", "user", "root-user-action", "break-system-packages"], query: ["help", "h", "version"], flags: ["no-deps", "pre", "prefer-binary", "no-build-isolation", "require-hashes", "ignore-installed", "I", "force-reinstall", "upgrade", "U", "user", "quiet", "q", "verbose", "v", "no-cache-dir", "disable-pip-version-check", "no-color", "no-input"] };
    const parsed = parseFetch(args.slice(1), spec);
    if ([...parsed.flags].some((flag) => (spec.query ?? []).includes(flag))) return [];
    return [...new Set(fetchOpt(parsed, spec.dir).map(localFetch).filter((target): target is string => Boolean(target)))];
  }
  if (verb === "npm" || verb === "yarn" || verb === "pnpm") {
    if (args[0] !== "pack") return [];
    const spec: FetchSpec = { mode: "dir", dir: ["pack-destination"], out: ["o", "out", "filename"], values: ["pack-destination", "out", "o", "filename", "registry", "tag", "access", "otp", "dry-run", "json", "silent", "quiet", "verbose", "loglevel", "prefix", "workspace", "w", "workspaces", "include-workspace-root", "ignore-scripts", "foreground-scripts", "script-shell", "node-options", "color", "no-color", "unicode", "no-unicode", "timing", "audit", "fund", "offline", "prefer-offline", "prefer-online", "cache", "userconfig", "globalconfig", "init-module", "editor", "shell", "global", "g", "global-style", "legacy-bundling", "link-workspace-packages", "prefer-workspace-packages", "workspace-packages", "recursive", "r", "filter", "F", "filter-prod", "changed-files-ignore-pattern", "test-pattern", "reporter", "use-node-version", "node-linker", "hoist", "hoist-pattern", "public-hoist-pattern", "shamefully-hoist", "strict-peer-dependencies", "auto-install-peers", "dedupe-peer-dependents", "resolve-peers-from-workspace-root", "ignore-workspace", "ignore-workspace-root-check", "workspace-root", "w", "dir", "C", "prefix", "workspace", "filter", "F"], query: ["help", "h", "version"], flags: ["dry-run", "json", "silent", "quiet", "verbose", "ignore-scripts", "foreground-scripts", "color", "no-color", "unicode", "no-unicode", "timing", "audit", "fund", "offline", "prefer-offline", "prefer-online", "global", "g", "global-style", "legacy-bundling", "recursive", "r", "workspace-root", "w"] };
    const parsed = parseFetch(args.slice(1), spec);
    if ([...parsed.flags].some((flag) => (spec.query ?? []).includes(flag)) || parsed.flags.has("dry-run")) return [];
    return [...new Set([...fetchOpt(parsed, spec.dir), ...fetchOpt(parsed, spec.out)].map(localFetch).filter((target): target is string => Boolean(target)))];
  }
  if (verb === "aws") {
    if (args[0] !== "s3" || !/^(?:cp|sync|mv)$/.test(args[1] ?? "")) return [];
    const spec: FetchSpec = { mode: "dest", values: ["profile", "region", "endpoint-url", "output", "query", "color", "no-sign-request", "no-verify-ssl", "no-paginate", "cli-input-json", "cli-input-yaml", "generate-cli-skeleton", "cli-auto-prompt", "no-cli-auto-prompt", "debug", "ca-bundle", "cli-read-timeout", "cli-connect-timeout", "exclude", "include", "acl", "grants", "storage-class", "sse", "sse-c", "sse-c-key", "sse-kms-key-id", "content-type", "content-language", "content-encoding", "content-disposition", "cache-control", "expires", "metadata", "metadata-directive", "tagging", "tagging-directive", "website-redirect-location", "request-payer", "expected-bucket-owner", "source-region", "only-show-errors", "quiet", "recursive", "dryrun", "delete", "exact-timestamps", "follow-symlinks", "no-follow-symlinks", "no-guess-mime-type", "guess-mime-type", "force-glacier-transfer", "ignore-glacier-warnings", "page-size", "max-items", "starting-token", "max-concurrent-requests", "max-queue-size", "multipart-threshold", "multipart-chunksize", "max-bandwidth", "payload-signing-enabled", "addressing-style", "use-accelerate-endpoint", "use-fips-endpoint", "use-dualstack-endpoint", "s3", "aws-access-key-id", "aws-secret-access-key", "aws-session-token"], query: ["help"], flags: ["recursive", "dryrun", "delete", "exact-timestamps", "follow-symlinks", "no-follow-symlinks", "only-show-errors", "quiet", "no-sign-request", "no-verify-ssl", "no-paginate", "debug", "cli-auto-prompt", "no-cli-auto-prompt", "force-glacier-transfer", "ignore-glacier-warnings", "payload-signing-enabled", "use-accelerate-endpoint", "use-fips-endpoint", "use-dualstack-endpoint"] };
    const parsed = parseFetch(args.slice(2), spec);
    if (parsed.flags.has("help") || parsed.flags.has("dryrun")) return [];
    const dest = parsed.pos.at(-1);
    if (!dest || parsed.pos.length < 2 || isRemoteDest(dest)) return [];
    const source = parsed.pos.at(-2)!;
    return [dest.endsWith("/") ? path.join(dest, remoteName(source) ?? "") : dest];
  }
  if (verb === "hf" || verb === "huggingface-cli") {
    if (args[0] !== "download") return [];
    const spec: FetchSpec = { mode: "dir", dir: ["local-dir"], values: ["repo-type", "revision", "include", "exclude", "token", "cache-dir", "local-dir", "max-workers", "endpoint", "quiet", "q", "verbose", "v", "help", "h", "version"], query: ["help", "h", "version"], flags: ["quiet", "q", "verbose", "v"] };
    const parsed = parseFetch(args.slice(1), spec);
    if ([...parsed.flags].some((flag) => (spec.query ?? []).includes(flag))) return [];
    const dir = fetchOpt(parsed, spec.dir).map(localFetch).filter(Boolean)[0];
    if (!dir) return [];
    const file = parsed.pos[1];
    return [file ? path.join(dir, file) : dir];
  }
  const spec = DOWNLOAD[verb];
  if (!spec) return [];
  let body = args;
  if (spec.sub) {
    const at = args.findIndex((arg) => !arg.startsWith("-"));
    if (at === -1 || !spec.sub.includes(args[at]!)) return [];
    body = [...args.slice(0, at), ...args.slice(at + 1)];
  }
  const printFiles: string[] = [];
  if (spec.mode === "ytdlp") {
    for (let at = body.length - 1; at >= 0; at--) {
      if (body[at] === "--print-to-file" && body[at + 2]) { printFiles.push(body[at + 2]!); body = [...body.slice(0, at), ...body.slice(at + 3)]; }
    }
  }
  const parsed = parseFetch(body, spec);
  if ([...parsed.flags].some((flag) => (spec.query ?? []).includes(flag))) return [];
  const side = fetchOpt(parsed, spec.side).map((value) => {
    const indexOut = /^[^=]+=(.+)$/.exec(value);
    return localFetch(spec.mode === "aria" && /^\d+=/.test(value) && indexOut ? indexOut[1] : value);
  });
  const dirs = fetchOpt(parsed, spec.dir).map(localFetch).filter((target): target is string => Boolean(target));
  const outs = fetchOpt(parsed, spec.out).map(localFetch).filter((target): target is string => Boolean(target));
  let main: (string | undefined)[] = [];
  if (spec.mode === "curl") {
    const dir = dirs.at(-1);
    const urls = [...parsed.pos, ...fetchOpt(parsed, ["url"])];
    main = outs.map((out) => dir && !path.isAbsolute(out) ? path.join(dir, out) : out);
    if (parsed.flags.has("remote-name") || parsed.flags.has("O") || parsed.flags.has("remote-name-all")) {
      for (const url of urls) {
        if (parsed.flags.has("remote-header-name") || parsed.flags.has("J")) main.push(dir ?? ".");
        else {
          const name = remoteName(url);
          if (name) main.push(dir ? path.join(dir, name) : name);
        }
      }
    }
  } else if (spec.mode === "wget") {
    const dir = dirs.at(-1);
    if (!parsed.flags.has("spider")) {
      if (fetchOpt(parsed, spec.out).length) main = outs;
      else if (parsed.pos.length) main = parsed.pos.map((url) => path.join(dir ?? ".", remoteName(url) ?? "index.html"));
      else if (dir && fetchOpt(parsed, ["i", "input-file"]).length) main = [dir];
    }
    if ((parsed.flags.has("background") || parsed.flags.has("b")) && !fetchOpt(parsed, ["o", "output-file", "a", "append-output"]).length) main.push("wget-log");
  } else if (spec.mode === "aria") {
    const dir = dirs.at(-1);
    if (!parsed.flags.has("dry-run")) {
      if (outs.length) main = outs.map((out) => dir && !path.isAbsolute(out) ? path.join(dir, out) : out);
      else if (parsed.pos.length) {
        main = parsed.pos.map((url) => {
          if (/^magnet:/i.test(url)) return dir;
          if (/\.torrent(?:[?#].*)?$/i.test(url) || /\.metalink(?:[?#].*)?$/i.test(url)) return dir;
          const name = remoteName(url);
          return name ? path.join(dir ?? ".", name) : dir;
        });
      } else if (dir && fetchOpt(parsed, ["i", "input-file"]).length) main = [dir];
    }
  } else if (spec.mode === "axel") {
    if (outs.length) {
      const out = outs.at(-1)!;
      const name = parsed.pos[0] ? remoteName(parsed.pos[0]) : undefined;
      main = [out.endsWith("/") && name ? path.join(out, name) : out];
    } else if (parsed.pos[0]) {
      const name = remoteName(parsed.pos[0]);
      if (name) main = [name];
    }
  } else if (spec.mode === "ytdlp") {
    const template = outs.at(-1);
    const paths = dirs.map((value) => {
      const typed = /^([a-z]+):(.+)$/.exec(value);
      return typed && !/^[a-z]:[\\/]/i.test(value) ? { type: typed[1]!, dir: typed[2]! } : { type: "home", dir: value };
    });
    const home = paths.find((entry) => entry.type === "home")?.dir;
    const clean = (value: string) => value.replace(/%\([^)]+\)[a-zA-Z]/g, "file");
    if (template) main = [home && !path.isAbsolute(template) && !template.includes("/") ? path.join(home, clean(template)) : clean(template)];
    else if (parsed.pos.length) main = [home ? path.join(home, "file.file") : "file.file"];
    for (const entry of paths) if (entry.type !== "home") main.push(entry.dir);
  } else if (spec.mode === "dest") {
    const dest = parsed.pos.at(-1);
    if (dest && parsed.pos.length >= 2 && !isRemoteDest(dest)) {
      const source = parsed.pos.at(-2)!;
      const name = remoteName(source.replace(/\/+$/, "").replace(/^[^/\s]+:(?!\/\/)/, ""));
      main = [dest.endsWith("/") && name ? path.join(dest, name) : dest];
    }
  } else if (spec.mode === "dir") {
    if (outs.length && dirs.length) main = outs.map((out) => path.isAbsolute(out) ? out : path.join(dirs.at(-1)!, out));
    else main = [...outs, ...dirs];
  } else {
    main = [...outs, ...dirs];
    if (verb === "ipfs" && !outs.length && parsed.pos[0]) main = [remoteName(parsed.pos[0]) ?? parsed.pos[0]];
  }
  const extra = printFiles.map(localFetch);
  return [...new Set([...main, ...side, ...extra].filter((target): target is string => Boolean(target)))];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(verb ? downloadWrites(verb, rest) : []), ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean).map((target) => path.resolve(dir, target));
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
