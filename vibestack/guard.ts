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

interface DlSpec {
  mode: string;
  outLong?: string[];
  outShort?: string;
  dirLong?: string[];
  dirShort?: string;
  sideLong?: string[];
  sideShort?: string;
  valueLong?: string[];
  valueShort?: string;
  inputLong?: string[];
  inputShort?: string;
  stop?: string[];
  noMain?: string[];
}

const DOWNLOAD: Record<string, DlSpec> = {
  curl: {
    mode: "curl", outLong: ["output"], outShort: "o", dirLong: ["output-dir"],
    sideLong: ["cookie-jar", "dump-header", "trace", "trace-ascii", "etag-save", "libcurl"],
    sideShort: "Dc",
    valueLong: ["url", "config", "data", "data-raw", "data-binary", "data-urlencode", "data-ascii", "form", "form-string", "header", "user", "user-agent", "referer", "proxy", "proxy-user", "cookie", "upload-file", "request", "write-out", "max-time", "connect-timeout", "retry", "retry-delay", "retry-max-time", "limit-rate", "max-filesize", "range", "continue-at", "time-cond", "cert", "key", "cacert", "capath", "ciphers", "tls-max", "resolve", "connect-to", "interface", "local-port", "unix-socket", "abstract-unix-socket", "dns-servers", "dns-interface", "dns-ipv4-addr", "dns-ipv6-addr", "happy-eyeballs-timeout-ms", "keepalive-time", "max-redirs", "oauth2-bearer", "aws-sigv4", "delegation", "krb", "service-name", "mail-from", "mail-rcpt", "mail-auth", "quote", "ftp-account", "ftp-alternative-to-user", "ftp-method", "ftp-ssl-ccc-mode", "tftp-blksize", "telnet-option", "netrc-file", "cert-type", "key-type", "engine", "pinnedpubkey", "proxy-cacert", "proxy-capath", "proxy-cert", "proxy-key", "proxy-ciphers", "proxy-tls-max", "proxy-header", "preproxy", "socks5", "socks5-hostname", "proxy1.0", "proxy-http-version", "parallel-max", "speed-limit", "speed-time", "expect100-timeout", "proto", "proto-default", "proto-redir", "rate", "etag-compare", "variable", "expand-data", "expand-form", "expand-header", "expand-json", "expand-output", "expand-url", "expand-variable", "json", "url-query", "request-target", "alt-svc", "hsts", "doh-url", "ech", "curves", "sigalgs", "haproxy-clientip", "crlfile", "hostpubmd5", "hostpubsha256", "knownhosts", "pubkey", "pass", "ftp-port", "socks4", "socks4a", "socks5-gssapi-service", "proxy-tlsauth-type", "tlsauth-type", "tlsauth-password", "tlsauth-username", "ciphers13", "tls13-ciphers", "signature-algorithms", "create-file-mode"],
    valueShort: "KdfFHuexTwbCQrCytzmXYEUPt",
    inputLong: ["config"], inputShort: "K",
    stop: ["--help", "-h", "--version", "-V", "--manual", "-M"],
  },
  wget: {
    mode: "wget", outLong: ["output-document"], outShort: "O", dirLong: ["directory-prefix"], dirShort: "P",
    sideLong: ["output-file", "append-output", "save-cookies", "warc-file"],
    sideShort: "oa",
    valueLong: ["config", "execute", "header", "post-data", "post-file", "body-data", "body-file", "method", "user", "password", "http-user", "http-password", "ftp-user", "ftp-password", "proxy-user", "proxy-password", "use-proxy", "tries", "timeout", "dns-timeout", "connect-timeout", "read-timeout", "wait", "waitretry", "quota", "limit-rate", "bind-address", "bind-dns-address", "accept", "reject", "accept-regex", "reject-regex", "domains", "exclude-domains", "follow-tags", "ignore-tags", "include-directories", "exclude-directories", "level", "cut-dirs", "default-page", "restrict-file-names", "load-cookies", "referer", "user-agent", "input-file", "base", "ca-certificate", "ca-directory", "certificate", "certificate-type", "private-key", "private-key-type", "crl-file", "pinnedpubkey", "secure-protocol", "ciphers", "max-redirect", "local-encoding", "remote-encoding", "dns-servers", "warc-header", "warc-max-size", "warc-tempdir", "start-pos", "progress", "compression", "if-modified-since", "chunk-size", "metalink-index", "preferred-location", "retry-on-http-error", "prefer-family"],
    valueShort: "eQltTwARIXUBDY",
    inputLong: ["input-file", "load-cookies", "config"], inputShort: "i",
    stop: ["--help", "-h", "--version", "-V"],
    noMain: ["--spider", "--delete-after"],
  },
  aria2c: {
    mode: "aria2", outLong: ["out"], outShort: "o", dirLong: ["dir"], dirShort: "d",
    sideLong: ["save-session", "log", "save-cookies"],
    sideShort: "l",
    valueLong: ["input-file", "load-cookies", "ca-certificate", "certificate", "private-key", "conf-path", "max-concurrent-downloads", "split", "max-connection-per-server", "min-split-size", "max-overall-download-limit", "max-download-limit", "max-overall-upload-limit", "max-upload-limit", "seed-time", "seed-ratio", "bt-max-peers", "bt-request-peer-speed-limit", "bt-max-open-files", "bt-tracker", "bt-exclude-tracker", "bt-tracker-connect-timeout", "bt-tracker-interval", "bt-tracker-timeout", "dht-entry-point", "dht-entry-point6", "dht-file-path", "dht-file-path6", "dht-listen-port", "dht-message-timeout", "listen-port", "rpc-listen-port", "rpc-secret", "rpc-user", "rpc-passwd", "rpc-certificate", "rpc-private-key", "http-user", "http-passwd", "ftp-user", "ftp-passwd", "all-proxy", "all-proxy-user", "all-proxy-passwd", "http-proxy", "https-proxy", "ftp-proxy", "no-proxy", "header", "user-agent", "referer", "connect-timeout", "timeout", "max-tries", "retry-wait", "lowest-speed-limit", "max-file-not-found", "file-allocation", "index-out", "select-file", "torrent-file", "metalink-file", "metalink-language", "metalink-location", "metalink-os", "metalink-version", "metalink-preferred-protocol", "save-session-interval", "auto-save-interval", "console-log-level", "log-level", "summary-interval", "async-dns-server", "bt-external-ip", "bt-min-crypto-level", "bt-prioritize-piece", "bt-stop-timeout", "checksum", "disk-cache", "event-poll", "gid", "interface", "max-resume-failure-tries", "max-download-result", "metalink-base-uri", "min-tls-version", "multiple-interface", "no-file-allocation-limit", "optimize-concurrent-downloads", "piece-length", "proxy-method", "server-stat-if", "server-stat-of", "server-stat-timeout", "socket-recv-buffer-size", "ssh-host-key-md", "stop", "stop-with-process", "stream-piece-selector", "uri-selector", "dht-listen-addr", "dht-listen-addr6", "content-disposition-default-utf8"],
    valueShort: "ijxsk",
    inputLong: ["input-file", "load-cookies", "conf-path", "torrent-file", "metalink-file"], inputShort: "i",
    stop: ["--help", "-h", "--version", "-v"],
    noMain: ["--dry-run", "--show-files"],
  },
  axel: {
    mode: "axel", outLong: ["output"], outShort: "o",
    valueLong: ["num-connections", "max-speed", "header", "user-agent", "timeout", "buffer-size"],
    valueShort: "nsHUT",
    stop: ["--help", "-h", "--version", "-V"],
  },
  "yt-dlp": {
    mode: "ytdlp", outLong: ["output"], outShort: "o", dirLong: ["paths"], dirShort: "P",
    sideLong: ["download-archive", "cookies"],
    valueLong: ["format", "format-sort", "merge-output-format", "remux-video", "recode-video", "convert-subs", "convert-thumbnails", "exec", "proxy", "username", "password", "video-password", "twofactor", "netrc-location", "netrc-cmd", "batch-file", "load-info-json", "cookies-from-browser", "cache-dir", "plugin-dirs", "extractor-args", "extractor-retries", "retries", "fragment-retries", "file-access-retries", "socket-timeout", "source-address", "xff", "referer", "user-agent", "add-header", "playlist-items", "match-filter", "break-match-filter", "date", "datebefore", "dateafter", "min-filesize", "max-filesize", "min-views", "max-views", "age-limit", "limit-rate", "throttled-rate", "concurrent-fragments", "buffer-size", "http-chunk-size", "downloader", "downloader-args", "external-downloader", "external-downloader-args", "postprocessor-args", "ffmpeg-location", "encoding", "sleep-requests", "sleep-interval", "max-sleep-interval", "sleep-subtitles", "sub-langs", "sub-format", "sponsorblock-mark", "sponsorblock-remove", "sponsorblock-chapter-title", "sponsorblock-api", "print-to-file", "print", "output-na-placeholder", "trim-filenames", "parse-metadata", "replace-in-metadata", "concat-playlist", "fixup", "progress-template", "progress-delta", "default-search", "config-locations", "wait-for-video", "color", "compat-options", "alias", "preset-alias", "geo-verification-proxy", "geo-bypass-country", "geo-bypass-ip-block", "client-certificate", "client-certificate-key", "client-certificate-password", "ap-mso", "ap-username", "ap-password", "match-title", "reject-title", "playlist-start", "playlist-end", "max-downloads", "postprocessor"],
    valueShort: "fSraNIAupt",
    inputLong: ["batch-file", "load-info-json"], inputShort: "a",
    stop: ["--help", "-h", "--version"],
    noMain: ["--simulate", "-s", "--get-url", "-g", "--get-title", "-e", "--get-id", "--get-thumbnail", "--get-description", "--get-duration", "--get-filename", "--get-format", "--dump-json", "-j", "--dump-single-json", "-J", "--list-formats", "-F", "--list-subs", "--list-thumbnails", "--list-extractors", "--extractor-descriptions"],
  },
};
DOWNLOAD["youtube-dl"] = DOWNLOAD["yt-dlp"]!;

const dlUsable = (target: string) => target !== "" && target !== "-" && !/^[A-Za-z][\w+.-]*:\/\//.test(target)
  && !/^\/dev\/(?:null|stdout|stderr|fd\/\d+)$/.test(target) && !/[$`]/.test(target) && !/^~[^/]/.test(target);

const dlExpand = (target: string) => target === "~" ? os.homedir() : target.replace(/^~\//, `${os.homedir()}/`);

const dlJoin = (dir: string | undefined, target: string) => dir && !path.isAbsolute(target) ? path.join(dlExpand(dir), dlExpand(target)) : dlExpand(target);

const dlRemoteName = (url: string) => {
  const clean = url.split(/[?#]/)[0]!;
  if (clean.endsWith("/")) return "";
  const pathPart = clean.replace(/^[A-Za-z][\w+.-]*:\/\/[^/]+/, "");
  if (pathPart === clean && !clean.includes("/")) return "";
  return pathPart.split("/").at(-1) ?? "";
};

function downloadWrites(verb: string, rest: string[]): string[] {
  const spec = Object.hasOwn(DOWNLOAD, verb) ? DOWNLOAD[verb]! : undefined;
  if (!spec) return [];
  if (rest.some((word) => new Set(spec.stop ?? []).has(word))) return [];
  const outLong = new Set(spec.outLong ?? []), dirLong = new Set(spec.dirLong ?? []), sideLong = new Set(spec.sideLong ?? []);
  const inputLong = new Set(spec.inputLong ?? []);
  const valueLong = new Set([...(spec.valueLong ?? []), ...outLong, ...dirLong, ...sideLong, ...inputLong]);
  const valueShort = new Set([...(spec.valueShort ?? "").replace(/\s/g, ""), ...(spec.outShort ?? ""), ...(spec.dirShort ?? ""), ...(spec.sideShort ?? ""), ...(spec.inputShort ?? "")]);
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
  const hasInput = named(inputLong, spec.inputShort).length > 0;
  const hasSource = positionals.length > 0 || hasInput || (opts.get("url")?.length ?? 0) > 0;
  const noMain = (spec.noMain ?? []).some((flag) => flag.startsWith("--") ? opts.has(flag.slice(2)) : opts.has(flag.slice(1)));
  const targets: string[] = [];
  if (hasSource && !noMain) {
    if (spec.mode === "curl") {
      targets.push(...outs.map((out) => dlJoin(dir, out)));
      if ((opts.has("remote-name") || opts.has("remote-name-all") || opts.has("O")) && !opts.has("remote-header-name") && !opts.has("J")) {
        for (const url of [...positionals, ...(opts.get("url") ?? [])]) {
          const name = dlRemoteName(url);
          if (name) targets.push(dlJoin(dir, name));
        }
      }
    } else if (spec.mode === "wget") {
      if (outs.length) targets.push(...outs);
      else if (positionals.length && !opts.has("content-disposition")) {
        for (const url of positionals) targets.push(dlJoin(dir, dlRemoteName(url) || "index.html"));
      } else if (hasInput && dir) targets.push(dlJoin(dir, "index.html"));
    } else if (spec.mode === "aria2") {
      if (outs.length) targets.push(...outs.map((out) => dlJoin(dir, out)));
      else if (!(opts.get("index-out")?.length)) for (const url of positionals) {
        const name = dlRemoteName(url);
        if (name && !url.startsWith("magnet:")) targets.push(dlJoin(dir, name));
      }
      for (const value of opts.get("index-out") ?? []) {
        const name = value.split("=").slice(1).join("=");
        if (name) targets.push(dlJoin(dir, name));
      }
      if (!outs.length && !positionals.length && hasInput && dir) targets.push(dlJoin(dir, "download"));
    } else if (spec.mode === "axel") {
      if (outs.length) {
        for (const out of outs) {
          if (out.endsWith("/")) {
            const name = positionals[0] ? dlRemoteName(positionals[0]!) : "";
            if (name) targets.push(path.join(dlExpand(out), name));
          } else targets.push(out);
        }
      } else for (const url of positionals) {
        const name = dlRemoteName(url);
        if (name) targets.push(name);
      }
    } else if (spec.mode === "ytdlp") {
      const cleanDir = dir?.replace(/^(?:home|temp|subtitle|thumbnail|description|infojson|link|pl_thumbnail|pl_description|pl_infojson|pl_video|chapter):/, "");
      const templates = outs.map((out) => out.replace(/^(?:subtitle|thumbnail|description|infojson|link|pl_thumbnail|pl_description|pl_infojson|pl_video|chapter):/, ""));
      if (templates.length) targets.push(...templates.map((template) => dlJoin(cleanDir, template)));
      else targets.push(dlJoin(cleanDir, "%(title)s.%(ext)s"));
    }
  }
  return [...targets, ...sides].filter(dlUsable).map(dlExpand);
}


/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...downloadWrites(verb ?? "", rest)].filter(Boolean).map((target) => path.resolve(dir, target));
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
