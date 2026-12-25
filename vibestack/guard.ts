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

type DownloadEntry = { opt: string; value: string };

type DownloadSpec = {
  kind: string;
  sub?: string[][];
  globalValues?: Set<string>;
  globalDir?: string;
  outputs?: Set<string>;
  dirs?: Set<string>;
  side?: Set<string>;
  values?: Set<string>;
  urls?: Set<string>;
  inputs?: Set<string>;
  multi?: Record<string, [number, number]>;
  query?: Set<string>;
  queryShort?: string;
  queryPrefixes?: string[];
  suppress?: Set<string>;
  suppressShort?: string;
  noDownload?: Set<string>;
  remote?: string;
};

type ParsedDownload = {
  outputs: DownloadEntry[];
  dirs: DownloadEntry[];
  side: DownloadEntry[];
  positionals: string[];
  urls: string[];
  flags: Set<string>;
  input: boolean;
  noDownload: boolean;
  base?: string;
};

const setOf = (...items: string[]) => new Set(items);

const CURL_SPEC: DownloadSpec = {
  kind: "curl",
  outputs: setOf("-o", "--output"),
  dirs: setOf("--output-dir"),
  side: setOf("-D", "--dump-header", "-c", "--cookie-jar", "--trace", "--trace-ascii", "--etag-save", "--libcurl", "--stderr"),
  urls: setOf("--url"),
  values: setOf("-E", "-C", "--continue-at", "-H", "--header", "-A", "--user-agent", "-u", "--user", "-d", "--data", "--data-raw", "--data-binary", "--data-urlencode", "--data-ascii", "--json", "-X", "--request", "-e", "--referer", "-b", "--cookie", "-K", "--config", "-x", "--proxy", "-U", "--proxy-user", "-F", "--form", "--form-string", "-T", "--upload-file", "-r", "--range", "-w", "--write-out", "-m", "--max-time", "--connect-timeout", "--retry", "--retry-delay", "--retry-max-time", "--limit-rate", "--cacert", "--capath", "--cert", "--cert-type", "--key", "--key-type", "--pass", "--engine", "--resolve", "--connect-to", "--interface", "--local-port", "--dns-servers", "--doh-url", "--oauth2-bearer", "--aws-sigv4", "--unix-socket", "--abstract-unix-socket", "--pinnedpubkey", "--ciphers", "--tls-max", "--http-version", "--proxy-header", "--etag-compare", "--time-cond", "-z", "-Q", "--quote", "-P", "--ftp-port", "-t", "--telnet-option", "-y", "--speed-time", "-Y", "--speed-limit", "--keepalive-time", "--max-filesize", "--max-redirs", "--proto", "--proto-redir", "--preproxy", "--socks5", "--socks5-hostname", "--mail-from", "--mail-rcpt", "--mail-auth", "--krb", "--delegation", "--service-name", "--login-options", "--ftp-account", "--ftp-method", "--ftp-alternative-to-user", "--parallel-max", "--hostpubmd5", "--hostpubsha256", "--expect100-timeout", "--happy-eyeballs-timeout-ms", "--ipfs-gateway", "--keylog", "--variable", "--expand-variable", "--expand-json", "--expand-data", "--expand-header", "--expand-output", "--expand-url", "--expand-user", "--upload-flags", "--ech", "--ssl-sessions", "--tlsv1.0-ciphers", "--curves", "--sigalgs", "--proxy-ciphers", "--proxy-tls-max", "--proxy-cacert", "--proxy-capath", "--proxy-cert", "--proxy-cert-type", "--proxy-key", "--proxy-key-type", "--proxy-pass", "--proxy-pinnedpubkey", "--proxy-service-name", "--proxy-tlsauthtype", "--proxy-tlspassword", "--proxy-tlsuser", "--tlsauthtype", "--tlspassword", "--tlsuser"),
  query: setOf("--help", "--version", "--manual"),
  queryShort: "hVM",
};

const WGET_SPEC: DownloadSpec = {
  kind: "wget",
  outputs: setOf("-O", "--output-document"),
  dirs: setOf("-P", "--directory-prefix"),
  side: setOf("-o", "--output-file", "-a", "--append-output", "--save-cookies"),
  inputs: setOf("-i", "--input-file"),
  values: setOf("--header", "--post-data", "--post-file", "--body-data", "--body-file", "--method", "--user", "--password", "--http-user", "--http-password", "--ftp-user", "--ftp-password", "--proxy-user", "--proxy-password", "--referer", "-U", "--user-agent", "-e", "--execute", "-B", "--base", "-T", "--timeout", "--dns-timeout", "--connect-timeout", "--read-timeout", "-t", "--tries", "-w", "--wait", "--waitretry", "--limit-rate", "-Q", "--quota", "-A", "--accept", "-R", "--reject", "-D", "--domains", "--exclude-domains", "-I", "--include-directories", "-X", "--exclude-directories", "-l", "--level", "--bind-address", "--ca-certificate", "--ca-directory", "--certificate", "--certificate-type", "--private-key", "--private-key-type", "--config", "--load-cookies", "--follow-tags", "--ignore-tags", "--accept-regex", "--reject-regex", "--regex-type", "--restrict-file-names", "--cut-dirs", "--default-page", "--local-encoding", "--remote-encoding", "--compression", "--max-redirect", "--secure-protocol", "--ciphers", "--pinnedpubkey", "--crl-file", "--random-file", "--egd-file", "--proxy", "--https-proxy", "--http-proxy", "--ftp-proxy", "--prefer-family", "--retry-on-http-error", "--chunk-size", "--dns-servers", "--local-address", "--start-pos"),
  query: setOf("--help", "--version"),
  queryShort: "hV",
  noDownload: setOf("--spider"),
};

const ARIA2_SPEC: DownloadSpec = {
  kind: "aria2",
  outputs: setOf("-o", "--out"),
  dirs: setOf("-d", "--dir"),
  side: setOf("-l", "--log", "--save-session", "--index-out", "--save-cookies", "--server-stat-of"),
  inputs: setOf("-i", "--input-file"),
  values: setOf("-x", "--max-connection-per-server", "-s", "--split", "-k", "--min-split-size", "-j", "--max-concurrent-downloads", "-m", "--max-tries", "-U", "--user-agent", "--header", "--referer", "--http-user", "--http-passwd", "--ftp-user", "--ftp-passwd", "--all-proxy", "--all-proxy-user", "--all-proxy-passwd", "--http-proxy", "--https-proxy", "--ftp-proxy", "--timeout", "--connect-timeout", "--retry-wait", "--lowest-speed-limit", "--max-download-limit", "--max-overall-download-limit", "--max-upload-limit", "--max-overall-upload-limit", "--seed-time", "--seed-ratio", "--listen-port", "--dht-listen-port", "--bt-max-peers", "--checksum", "--select-file", "--bt-tracker", "--bt-exclude-tracker", "--certificate", "--private-key", "--ca-certificate", "--conf-path", "--netrc-path", "--load-cookies", "--server-stat-if", "--server-stat-timeout", "--file-allocation", "--disk-cache", "--rpc-listen-port", "--rpc-secret", "--rpc-user", "--rpc-passwd", "--stop", "--stop-with-process", "--summary-interval", "--console-log-level", "--log-level", "--download-result", "--max-file-not-found", "--uri-selector", "--piece-length", "--bt-request-peer-speed-limit", "--bt-max-open-files", "--dht-file-path", "--dht-file-path6", "--save-session-interval", "--auto-save-interval", "--metalink-language", "--metalink-location", "--metalink-os", "--metalink-version", "--metalink-preferred-protocol", "--max-resume-failure-tries", "--min-tls-version", "--on-download-complete", "--on-download-error", "--on-download-pause", "--on-download-start", "--on-download-stop", "--on-bt-download-complete", "--socket-recv-buffer-size", "--dht-entry-point", "--dht-entry-point6", "--dht-message-timeout", "--gid", "--max-download-result", "--metalink-base-uri", "--multiple-interface", "--peer-id-prefix", "--peer-agent", "--proxy-method", "--realtime-chunk-checksum", "--rpc-max-request-size", "--stream-piece-selector", "--use-head"),
  query: setOf("--help", "--version"),
  queryShort: "hv",
  suppress: setOf("--dry-run"),
};

const AXEL_SPEC: DownloadSpec = {
  kind: "axel",
  outputs: setOf("-o", "--output"),
  values: setOf("-n", "--num-connections", "-s", "--max-speed", "-H", "--header", "-U", "--user-agent", "-T", "--timeout", "-B", "--buffer-size"),
  query: setOf("--help", "--version"),
  queryShort: "hV",
};

const YTDLP_SPEC: DownloadSpec = {
  kind: "ytdlp",
  outputs: setOf("-o", "--output"),
  dirs: setOf("-P", "--paths"),
  side: setOf("--download-archive", "--cookies"),
  inputs: setOf("-a", "--batch-file"),
  multi: { "--print-to-file": [2, 1], "--replace-in-metadata": [3, -1] },
  values: setOf("-f", "--format", "-S", "--format-sort", "--merge-output-format", "--remux-video", "--recode-video", "--audio-format", "--audio-quality", "--sub-langs", "--sub-format", "--convert-subs", "--convert-thumbnails", "--proxy", "-u", "--username", "-p", "--password", "--video-password", "--referer", "--user-agent", "--add-header", "--extractor-args", "-I", "--playlist-items", "--max-downloads", "--min-filesize", "--max-filesize", "--date", "--dateafter", "--datebefore", "--match-filter", "--break-match-filter", "--download-sections", "--ffmpeg-location", "--external-downloader", "--external-downloader-args", "-N", "--concurrent-fragments", "-r", "--limit-rate", "--throttled-rate", "-R", "--retries", "--fragment-retries", "--extractor-retries", "--file-access-retries", "--retry-sleep", "--socket-timeout", "--source-address", "--xff", "--cookies-from-browser", "--cache-dir", "--config-locations", "--plugin-dirs", "--sponsorblock-mark", "--sponsorblock-remove", "--sponsorblock-chapter-title", "--sponsorblock-api", "--http-chunk-size", "--sleep-interval", "--max-sleep-interval", "--sleep-requests", "--sleep-subtitles", "--age-limit", "--playlist-start", "--playlist-end", "--max-views", "--min-views", "--ap-username", "--ap-password", "--ap-mso", "--client-certificate", "--client-certificate-key", "--client-certificate-password", "--impersonate", "--buffer-size", "--use-postprocessor", "--postprocessor-args", "--parse-metadata", "--remove-chapters", "-t", "--preset-alias", "-O", "--load-info-json", "--geo-verification-proxy", "--fixup", "--wait-for-video", "--trim-filenames", "--compat-options", "--alias", "--update-to", "--color", "--progress-delta", "--encoding", "--generic-extractor-args"),
  query: setOf("--help", "--version"),
  queryShort: "h",
  queryPrefixes: ["--get-", "--dump-"],
  suppress: setOf("--simulate", "--list-formats", "--list-subs", "--list-thumbnails", "--skip-download", "--print"),
  suppressShort: "sFgejJ",
};

const CLONE_VALUES = setOf("--depth", "-b", "--branch", "-o", "--origin", "-c", "--config", "--template", "--separate-git-dir", "--reference", "--reference-if-able", "-j", "--jobs", "--filter", "--server-option", "-u", "--upload-pack", "--bundle-uri", "--revision", "-r", "--rev", "-e", "--ssh", "--remotecmd", "--username", "--password", "--config-dir", "--config-option", "--accept", "--editor-cmd", "--diff-cmd", "--diff3-cmd", "--extensions", "--changelist", "--targets", "--encoding", "--log-encoding", "--shallow-since", "--shallow-exclude", "--updaterev");

const LAST_LONG = setOf("--rsh", "--filter", "--exclude", "--include", "--exclude-from", "--include-from", "--files-from", "--chmod", "--chown", "--usermap", "--groupmap", "--out-format", "--password-file", "--rsync-path", "--backup-dir", "--suffix", "--max-size", "--min-size", "--partial-dir", "--iconv", "--address", "--sockopts", "--contimeout", "--timeout", "--bwlimit", "--port", "--checksum-seed", "--log-file-format", "--copy-dest", "--link-dest", "--compare-dest", "--temp-dir", "--config", "--transfers", "--checkers", "--max-age", "--min-age", "--retries", "--user-agent", "--header", "--exclude-pattern", "--include-pattern", "--exclude-path", "--include-regex", "--exclude-regex", "--from-to", "--overwrite", "--check-md5", "--trailing-dot", "--trusted-microsoft-suffixes", "--put-blob-size-mb", "--blob-type", "--block-blob-tier", "--page-blob-tier", "--metadata", "--content-type", "--content-encoding", "--content-language", "--content-disposition", "--cache-control", "--list-of-files", "--list-of-versions", "--as-subdir", "--log-level", "--output-type", "--cap-mbps", "--block-size-mb", "--storage-class", "--acl", "--expires", "--sse", "--sse-kms-key-id", "--page-size", "--expected-size", "--source-region", "--website-redirect", "--grants", "--request-payer", "--tagging", "--checksum-algorithm", "--region", "--profile", "--endpoint-url", "--output", "--query", "--ca-bundle", "--block-size", "--modify-window", "--max-delete", "--info", "--debug", "--protocol", "--stop-after", "--stop-at", "--compress-level", "--skip-compress", "--checksum-choice", "--compress-choice", "--max-alloc", "--write-batch", "--only-write-batch", "--read-batch");

const DOWNLOAD_SPECS: Record<string, DownloadSpec> = {
  curl: CURL_SPEC,
  wget: WGET_SPEC,
  wget2: WGET_SPEC,
  aria2c: ARIA2_SPEC,
  axel: AXEL_SPEC,
  "yt-dlp": YTDLP_SPEC,
  "youtube-dl": YTDLP_SPEC,
  git: { kind: "clone", sub: [["clone"]], globalValues: setOf("-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env"), globalDir: "-C", values: CLONE_VALUES, query: setOf("--help"), queryShort: "h" },
  hg: { kind: "clone", sub: [["clone"]], globalValues: setOf("-R", "--repository", "--config"), globalDir: "--cwd", values: CLONE_VALUES, query: setOf("--help"), queryShort: "h" },
  svn: { kind: "clone", sub: [["checkout", "co"]], values: CLONE_VALUES, query: setOf("--help"), queryShort: "h" },
  scp: { kind: "last", remote: "scp", values: new Set([...LAST_LONG, "-P", "-i", "-F", "-o", "-c", "-l", "-J", "-S"]), query: setOf("--help") },
  rsync: { kind: "last", remote: "scp", side: setOf("--log-file", "--write-batch", "--only-write-batch"), values: new Set([...LAST_LONG, "-e", "-f", "-T", "-B"]), query: setOf("--help", "--version"), queryShort: "h", suppress: setOf("--dry-run", "--list-only"), suppressShort: "n" },
  rclone: { kind: "last", remote: "rclone", sub: [["copy", "sync", "move", "copyto", "moveto"]], globalValues: setOf("--config", "--cache-dir"), side: setOf("--log-file"), values: new Set([...LAST_LONG]), query: setOf("--help", "--version"), queryShort: "h", suppress: setOf("--dry-run"), suppressShort: "n" },
  aws: { kind: "last", remote: "s3", sub: [["s3"], ["cp", "sync"]], globalValues: setOf("--profile", "--region", "--endpoint-url", "--output", "--query", "--ca-bundle", "--cli-connect-timeout", "--cli-read-timeout", "--color"), values: new Set([...LAST_LONG]), query: setOf("--help"), suppress: setOf("--dryrun") },
  gsutil: { kind: "last", remote: "gs", sub: [["cp"]], globalValues: setOf("-o", "-h"), side: setOf("-L"), values: new Set([...LAST_LONG, "-a", "-z"]), query: setOf("--help") },
  azcopy: { kind: "last", remote: "scheme", sub: [["copy"]], values: new Set([...LAST_LONG]), query: setOf("--help"), queryShort: "h", suppress: setOf("--dry-run") },
  pip: { kind: "dirCwd", sub: [["download"]], globalValues: setOf("-i", "--index-url", "--extra-index-url", "-f", "--find-links", "--proxy", "--timeout", "--retries", "--trusted-host", "--cert", "--client-cert", "--cache-dir", "--log", "--config-file"), dirs: setOf("-d", "--dest", "--destination"), side: setOf("--report"), inputs: setOf("-r", "--requirement"), values: setOf("-r", "--requirement", "-c", "--constraint", "-i", "--index-url", "--extra-index-url", "-f", "--find-links", "--platform", "--python-version", "--implementation", "--abi", "--only-binary", "--no-binary", "--cache-dir", "--proxy", "--timeout", "--retries", "--trusted-host", "--cert", "--client-cert", "--global-option", "--build-option", "--src", "--exists-action", "--log", "--config-file", "--python", "--use-feature", "--use-deprecated", "--root-user-action", "--resume-retries", "--progress-bar", "--config-settings", "--target", "-t", "--upgrade-strategy", "--omit", "--include"), query: setOf("--help", "--version"), queryShort: "h" },
  pip3: { kind: "dirCwd", sub: [["download"]], globalValues: setOf("-i", "--index-url", "--extra-index-url", "-f", "--find-links", "--proxy", "--timeout", "--retries", "--trusted-host", "--cert", "--client-cert", "--cache-dir", "--log", "--config-file"), dirs: setOf("-d", "--dest", "--destination"), side: setOf("--report"), inputs: setOf("-r", "--requirement"), values: setOf("-r", "--requirement", "-c", "--constraint", "-i", "--index-url", "--extra-index-url", "-f", "--find-links", "--platform", "--python-version", "--implementation", "--abi", "--only-binary", "--no-binary", "--cache-dir", "--proxy", "--timeout", "--retries", "--trusted-host", "--cert", "--client-cert", "--global-option", "--build-option", "--src", "--exists-action", "--log", "--config-file", "--python", "--use-feature", "--use-deprecated", "--root-user-action", "--resume-retries", "--progress-bar", "--config-settings", "--target", "-t", "--upgrade-strategy", "--omit", "--include"), query: setOf("--help", "--version"), queryShort: "h" },
  npm: { kind: "dirCwd", sub: [["pack"]], globalValues: setOf("--prefix", "--registry", "--cache", "--userconfig", "--globalconfig", "--loglevel", "-w", "--workspace"), dirs: setOf("--pack-destination"), values: setOf("--registry", "--tag", "-w", "--workspace", "--prefix", "--cache", "--userconfig", "--globalconfig", "--loglevel", "--otp", "--scope", "--access", "--cache-max", "--cache-min", "--fetch-retries", "--fetch-retry-factor", "--fetch-retry-mintimeout", "--fetch-retry-maxtimeout", "--fetch-timeout", "--maxsockets", "--proxy", "--https-proxy", "--noproxy", "--ca", "--cafile", "--cert", "--key", "--script-shell", "--shell", "--editor", "--init-module", "--init-author-name", "--init-author-email", "--init-author-url", "--init-license", "--init-version", "--init-type", "--save-prefix", "--install-strategy", "--omit", "--include", "--node-options", "--scripts-prepend-node-path", "--before", "--min-release-age", "--allow-git", "--allow-remote", "--allow-directory", "--allow-file", "--allow-scripts"), query: setOf("--help", "--version"), queryShort: "h", suppress: setOf("--dry-run") },
  hf: { kind: "dirCwd", sub: [["download"]], dirs: setOf("--local-dir"), values: setOf("--cache-dir", "--repo-type", "--revision", "--include", "--exclude", "--token", "--max-workers", "--etag-timeout", "--endpoint", "--local-dir-use-symlinks"), query: setOf("--help"), queryShort: "h" },
  "huggingface-cli": { kind: "dirCwd", sub: [["download"]], dirs: setOf("--local-dir"), values: setOf("--cache-dir", "--repo-type", "--revision", "--include", "--exclude", "--token", "--max-workers", "--etag-timeout", "--endpoint", "--local-dir-use-symlinks"), query: setOf("--help"), queryShort: "h" },
  gdown: { kind: "gdown", outputs: setOf("-O", "--output"), values: setOf("--proxy", "--speed", "--cookies", "--user-agent", "--format"), query: setOf("--help", "--version"), queryShort: "hV" },
  ipfs: { kind: "ipfs", sub: [["get"]], globalValues: setOf("--api", "--config", "--repo-dir"), outputs: setOf("-o", "--output"), values: setOf("-l", "--compress-level", "--timeout", "--api", "--config", "--repo-dir"), query: setOf("--help"), queryShort: "h" },
  "you-get": { kind: "youget", dirs: setOf("-o", "--output-dir"), outputs: setOf("-O", "--output-filename"), values: setOf("-f", "--format", "--stream-id", "--itag", "-x", "--http-proxy", "-y", "--extractor-proxy", "--socks-proxy", "-c", "--cookies", "-t", "--timeout", "-p", "--player", "--lang"), query: setOf("--help", "--version"), queryShort: "hV", suppress: setOf("--info", "--json", "--url"), suppressShort: "iju" },
  lux: { kind: "youget", dirs: setOf("-o", "--output-dir"), outputs: setOf("-O", "--output-name"), values: setOf("-c", "--cookie", "-f", "--format", "--items", "--retry", "-n", "--thread", "--refer", "--user-agent", "-u", "--aria2-addr", "--aria2-method", "--aria2-token", "--file-name-length", "--start", "--end"), query: setOf("--help", "--version"), queryShort: "h", suppress: setOf("--info", "--json"), suppressShort: "ij" },
  megaget: { kind: "mega", dirs: setOf("--path"), values: setOf("-u", "--username", "-p", "--password", "--config", "--proxy"), query: setOf("--help", "--version"), queryShort: "h" },
  megadl: { kind: "mega", dirs: setOf("--path"), values: setOf("-u", "--username", "-p", "--password", "--config", "--proxy"), query: setOf("--help", "--version"), queryShort: "h" },
};

function parseDownload(spec: DownloadSpec, rest: string[]): ParsedDownload | undefined {
  const parsed: ParsedDownload = { outputs: [], dirs: [], side: [], positionals: [], urls: [], flags: new Set(), input: false, noDownload: false };
  let at = 0;
  if (spec.sub) {
    for (const alternatives of spec.sub) {
      let matched = false;
      while (at < rest.length) {
        const word = rest[at]!;
        if (alternatives.includes(word)) { at++; matched = true; break; }
        if (word === "--help" || word === "--version" || word === "-h") return undefined;
        if (!word.startsWith("-") || word === "-") return undefined;
        const eq = word.indexOf("=");
        const name = eq === -1 ? word : word.slice(0, eq);
        if (spec.globalDir && (name === spec.globalDir || (spec.globalDir.length === 2 && word.startsWith(spec.globalDir) && word.length > 2))) {
          if (eq !== -1) parsed.base = word.slice(eq + 1);
          else if (word.length > spec.globalDir.length) parsed.base = word.slice(spec.globalDir.length);
          else parsed.base = rest[++at];
          at++;
          continue;
        }
        if (eq === -1 && spec.globalValues?.has(name)) at += 2;
        else if (eq === -1 && word.length === 2 && spec.globalValues?.has(word)) at += 2;
        else at++;
      }
      if (!matched) return undefined;
    }
  }
  const record = (opt: string, value: string | undefined) => {
    if (value === undefined) return;
    if (spec.outputs?.has(opt)) parsed.outputs.push({ opt, value });
    else if (spec.dirs?.has(opt)) parsed.dirs.push({ opt, value });
    else if (spec.side?.has(opt)) parsed.side.push({ opt, value });
    else if (spec.urls?.has(opt)) parsed.urls.push(value);
    else if (spec.inputs?.has(opt)) parsed.input = true;
  };
  const takesValue = (opt: string) => Boolean(spec.outputs?.has(opt) || spec.dirs?.has(opt) || spec.side?.has(opt) || spec.values?.has(opt) || spec.urls?.has(opt) || spec.inputs?.has(opt));
  for (; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { parsed.positionals.push(...rest.slice(at + 1)); break; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const attached = eq === -1 ? undefined : word.slice(eq + 1);
      if (spec.query?.has(name) || spec.suppress?.has(name) || spec.queryPrefixes?.some((prefix) => name.startsWith(prefix))) return undefined;
      if (spec.noDownload?.has(name)) { parsed.noDownload = true; parsed.flags.add(name); continue; }
      const multi = spec.multi?.[name];
      if (multi) {
        const taken: string[] = attached === undefined ? [] : [attached];
        while (taken.length < multi[0] && at + 1 < rest.length) taken.push(rest[++at]!);
        if (multi[1] >= 0 && taken[multi[1]] !== undefined) parsed.side.push({ opt: name, value: taken[multi[1]]! });
        parsed.flags.add(name);
        continue;
      }
      if (takesValue(name)) record(name, attached ?? rest[++at]);
      else parsed.flags.add(name);
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      const letters = word.slice(1);
      for (let index = 0; index < letters.length; index++) {
        const letter = letters[index]!;
        const opt = `-${letter}`;
        if (spec.queryShort?.includes(letter) || spec.suppressShort?.includes(letter)) return undefined;
        if (takesValue(opt)) {
          const attached = letters.slice(index + 1).replace(/^=/, "");
          record(opt, attached !== "" ? attached : rest[++at]);
          break;
        }
        parsed.flags.add(letter);
      }
      continue;
    }
    parsed.positionals.push(word);
  }
  return parsed;
}

const downloadTarget = (value: string): string | undefined => {
  if (!value || value === "-" || value === "/dev/null" || value === "/dev/stdout" || value === "/dev/stderr") return undefined;
  if (/[$`]/.test(value) || /^~[^/]/.test(value) || /^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return undefined;
  return value === "~" || value.startsWith("~/") ? path.join(os.homedir(), value.slice(1)) : value;
};

const joinDownload = (dir: string | undefined, name: string): string => {
  if (!dir || name.startsWith("/")) return name;
  if (name === ".") return dir;
  if (dir === ".") return name;
  return `${dir.replace(/\/+$/, "")}/${name}`;
};

const remoteName = (value: string): string => {
  if (value.startsWith("magnet:")) {
    const named = /[?&]dn=([^&]+)/.exec(value);
    if (!named) return "";
    try { return decodeURIComponent(named[1]!.replace(/\+/g, " ")); } catch { return named[1]!; }
  }
  const clean = value.split(/[?#]/)[0]!;
  const afterScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(clean) ? clean.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/, "") : clean;
  const trimmed = afterScheme.replace(/\/+$/, "");
  let name = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  if (!trimmed.includes("/") && name.includes(":")) name = name.slice(name.lastIndexOf(":") + 1);
  return name === "." || name === ".." ? "" : name;
};

const templatePath = (value: string): string => {
  const stripped = value.replace(/%\([^)]*\)[#0\- +]*\d*(?:\.\d+)?[a-zA-Z]/g, "").replace(/\/{2,}/g, "/");
  const trimmed = stripped.replace(/\/\.$/, "").replace(/\/$/, "");
  return trimmed === "" || trimmed === "." ? "." : trimmed;
};

const pathsDir = (dirs: DownloadEntry[]): string | undefined => {
  for (const { value } of dirs) {
    const typed = /^([a-z]+):(.+)$/.exec(value);
    if (typed && typed[1]!.length > 1) {
      if (typed[1] === "home") return typed[2];
      continue;
    }
    return value;
  }
  return undefined;
};

const isRemoteDest = (remote: string | undefined, dest: string): boolean => {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(dest)) return true;
  if (remote === "s3") return dest.startsWith("s3:");
  if (remote === "gs") return dest.startsWith("gs:");
  if (remote === "scheme") return false;
  if (remote === "rclone") return dest.startsWith(":") || (/^[A-Za-z0-9_-]+:/.test(dest) && !/^[A-Za-z]:[\\/]/.test(dest));
  return /^\[[^\]]+\]:/.test(dest) || /^[^/@:]+@[^/:]+:/.test(dest) || (/^[^/:]+:/.test(dest) && !/^[A-Za-z]:[\\/]/.test(dest));
};

function downloadWrites(verb: string, rest: string[]): string[] {
  const spec = DOWNLOAD_SPECS[verb];
  if (!spec) return [];
  const parsed = parseDownload(spec, rest);
  if (!parsed) return [];
  const dir = parsed.dirs.at(-1)?.value;
  const primary: string[] = [];
  if (spec.kind === "curl") {
    for (const { value } of parsed.outputs) primary.push(joinDownload(dir, value));
    if (parsed.flags.has("O") || parsed.flags.has("--remote-name") || parsed.flags.has("--remote-name-all")) {
      const urls = [...parsed.positionals, ...parsed.urls];
      if (parsed.flags.has("J") || parsed.flags.has("--remote-header-name")) {
        if (urls.length) primary.push(dir ?? ".");
      } else {
        for (const url of urls) {
          const name = remoteName(url);
          if (name) primary.push(joinDownload(dir, name));
        }
      }
    }
  } else if (spec.kind === "wget") {
    if (!parsed.noDownload) {
      if (parsed.outputs.length) for (const { value } of parsed.outputs) primary.push(value);
      else if (parsed.positionals.length) for (const url of parsed.positionals) primary.push(joinDownload(dir, remoteName(url) || "index.html"));
      else if (parsed.input) primary.push(dir ?? ".");
    }
    if ((parsed.flags.has("b") || parsed.flags.has("--background")) && !parsed.side.some(({ opt }) => opt === "-o" || opt === "-a" || opt === "--output-file" || opt === "--append-output")) parsed.side.push({ opt: "-b", value: "wget-log" });
  } else if (spec.kind === "aria2") {
    if (parsed.outputs.length) for (const { value } of parsed.outputs) primary.push(joinDownload(dir, value));
    else if (parsed.positionals.length) for (const url of parsed.positionals) {
      const name = remoteName(url);
      primary.push(name ? joinDownload(dir, name) : dir ?? ".");
    }
    else if (parsed.input) primary.push(dir ?? ".");
  } else if (spec.kind === "axel") {
    if (parsed.outputs.length) for (const { value } of parsed.outputs) primary.push(value.endsWith("/") ? joinDownload(value, remoteName(parsed.positionals[0] ?? "") || ".") : value);
    else for (const url of parsed.positionals) primary.push(remoteName(url) || ".");
  } else if (spec.kind === "ytdlp") {
    const home = pathsDir(parsed.dirs);
    if (parsed.outputs.length) for (const { value } of parsed.outputs) primary.push(value === "-" ? value : joinDownload(home, templatePath(value)));
    else if ((parsed.positionals.length || parsed.input) && !(parsed.side.some(({ opt }) => opt === "--print-to-file") && !parsed.flags.has("--no-simulate"))) primary.push(home ?? ".");
  } else if (spec.kind === "clone") {
    if (parsed.positionals.length) {
      const source = parsed.positionals[0]!;
      const derived = remoteName(source).replace(/\.git$/, "") || ".";
      primary.push(joinDownload(parsed.base, parsed.positionals[1] ?? derived));
    }
  } else if (spec.kind === "last") {
    if (parsed.positionals.length >= 2) {
      const dest = parsed.positionals.at(-1)!;
      if (!isRemoteDest(spec.remote, dest)) primary.push(dest);
    }
  } else if (spec.kind === "dirCwd") {
    primary.push(dir ?? ".");
  } else if (spec.kind === "mega") {
    if (parsed.positionals.length || dir) primary.push(dir ?? ".");
  } else if (spec.kind === "youget") {
    if (parsed.outputs.length) for (const { value } of parsed.outputs) primary.push(joinDownload(dir, value));
    else if (parsed.positionals.length) primary.push(dir ?? ".");
  } else if (spec.kind === "gdown") {
    if (parsed.outputs.length) for (const { value } of parsed.outputs) primary.push(value);
    else if (parsed.positionals.length || parsed.flags.has("--id") || parsed.flags.has("--folder")) primary.push(".");
  } else if (spec.kind === "ipfs") {
    if (parsed.outputs.length) for (const { value } of parsed.outputs) primary.push(value);
    else if (parsed.positionals.length) primary.push(remoteName(parsed.positionals[0]!) || ".");
  }
  const side = parsed.side.map(({ opt, value }) => opt === "--index-out" ? value.replace(/^\d+=/, "") : value);
  return [...primary, ...side].map(downloadTarget).filter((value): value is string => value !== undefined);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words: [verb, ...rest], dir, writes }) => {
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...(verb ? downloadWrites(verb, rest) : [])].filter(Boolean).map((target) => path.resolve(dir, target));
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
