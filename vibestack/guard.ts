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
 * The downloaders: tools that fetch a URL or a repository into a file or a directory the command line names, or names
 * by the URL's last segment. Each entry says which options take a value that is not a file, which name the output
 * file, the directory it lands in, and the side files (a cookie jar, a log, a saved session), and how the written
 * name is chosen: `remote` only when a flag asks for the URL's name (`curl -O`), `default` unless an output is named
 * (`wget`, `aria2c`, `axel`), `flag` only with a download flag or an output (`http`, `xh`), and the clone and
 * release forms, whose written directory is named or taken from the repository.
 */
const DOWNLOADERS: Record<string, {
  naming: "remote" | "default" | "flag";
  values: Set<string>; letters: string;
  output: Set<string>; outputLetters: string;
  dir: Set<string>; dirLetters: string;
  extra: Set<string>; extraLetters: string;
  input: Set<string>; inputLetters: string;
}> = {
  curl: {
    naming: "remote", output: new Set(["--output"]), outputLetters: "o",
    dir: new Set(["--output-dir"]), dirLetters: "",
    extra: new Set(["--cookie-jar", "--dump-header", "--trace", "--trace-ascii", "--etag-save", "--hsts", "--alt-svc", "--libcurl", "--stderr"]), extraLetters: "cD",
    input: new Set(), inputLetters: "",
    values: new Set(["--abstract-unix-socket", "--aws-sigv4", "--cacert", "--capath", "--cert", "--cert-type", "--ciphers", "--config", "--connect-timeout", "--connect-to", "--continue-at", "--cookie", "--crlfile", "--curves", "--data", "--data-ascii", "--data-binary", "--data-raw", "--data-urlencode", "--delegation", "--dns-interface", "--dns-ipv4-addr", "--dns-ipv6-addr", "--doh-url", "--engine", "--expect100-timeout", "--form", "--form-string", "--ftp-account", "--ftp-alternative-to-user", "--ftp-method", "--ftp-port", "--ftp-ssl-ccc-mode", "--happy-eyeballs-timeout-ms", "--haproxy-client-ip", "--header", "--hostpubmd5", "--hostpubsha256", "--interface", "--ipfs-gateway", "--json", "--keepalive-time", "--key", "--key-type", "--krb", "--limit-rate", "--local-port", "--login-options", "--mail-auth", "--mail-from", "--mail-rcpt", "--max-filesize", "--max-redirs", "--max-time", "--netrc-file", "--oauth2-bearer", "--pass", "--pinnedpubkey", "--preproxy", "--proto", "--proto-default", "--proto-redir", "--proxy", "--proxy-cacert", "--proxy-capath", "--proxy-cert", "--proxy-cert-type", "--proxy-ciphers", "--proxy-crlfile", "--proxy-header", "--proxy-key", "--proxy-key-type", "--proxy-pass", "--proxy-pinnedpubkey", "--proxy-service-name", "--proxy-tls13-ciphers", "--proxy-tlsauthtype", "--proxy-tlspassword", "--proxy-tlsuser", "--proxy-user", "--proxy1.0", "--pubkey", "--quote", "--random-file", "--range", "--rate", "--referer", "--request", "--request-target", "--resolve", "--retry", "--retry-delay", "--retry-max-time", "--sasl-authzid", "--service-name", "--socks5", "--socks5-hostname", "--speed-limit", "--speed-time", "--ssl-ciphers", "--telnet-option", "--tftp-blksize", "--time-cond", "--tls-max", "--tls13-ciphers", "--tlsauthtype", "--tlspassword", "--tlsuser", "--trace-config", "--unix-socket", "--upload-file", "--url-query", "--user", "--user-agent", "--variable", "--write-out"]),
    letters: "AbdeEFHKmPQrTtUuwxXYyz",
  },
  wget: {
    naming: "default", output: new Set(["--output-document"]), outputLetters: "O",
    dir: new Set(["--directory-prefix"]), dirLetters: "P",
    extra: new Set(["--save-cookies", "--warc-file"]), extraLetters: "oa",
    input: new Set(["--input-file"]), inputLetters: "i",
    values: new Set(["--accept", "--accept-regex", "--base", "--bind-address", "--bind-dns-address", "--body-data", "--body-file", "--ca-certificate", "--ca-directory", "--certificate", "--certificate-type", "--ciphers", "--connect-timeout", "--crl-file", "--cut-dirs", "--default-page", "--dns-timeout", "--domains", "--exclude-directories", "--exclude-domains", "--execute", "--header", "--http-password", "--http-user", "--ignore-tags", "--include-directories", "--level", "--limit-rate", "--load-cookies", "--local-encoding", "--max-redirect", "--method", "--password", "--post-data", "--post-file", "--prefer-family", "--private-key", "--private-key-type", "--progress", "--proxy-password", "--proxy-user", "--quota", "--random-file", "--read-timeout", "--referer", "--regex-type", "--reject", "--reject-regex", "--remote-encoding", "--restrict-file-names", "--retry-on-http-error", "--secure-protocol", "--start-pos", "--timeout", "--tries", "--use-askpass", "--user", "--user-agent", "--wait", "--waitretry", "--warc-header", "--warc-max-size", "--warc-tempdir"]),
    letters: "ABDeILQRTtUwX",
  },
  aria2c: {
    naming: "default", output: new Set(["--out"]), outputLetters: "o",
    dir: new Set(["--dir"]), dirLetters: "d",
    extra: new Set(["--save-session", "--log", "--save-cookies", "--server-stat-of"]), extraLetters: "l",
    input: new Set(["--input-file"]), inputLetters: "i",
    values: new Set(["--all-proxy", "--all-proxy-passwd", "--all-proxy-user", "--async-dns-server", "--bt-exclude-tracker", "--bt-external-ip", "--bt-max-peers", "--bt-max-open-files", "--bt-min-crypto-level", "--bt-prioritize-piece", "--bt-request-peer-speed-limit", "--bt-stop-timeout", "--bt-tracker", "--bt-tracker-connect-timeout", "--bt-tracker-interval", "--bt-tracker-timeout", "--ca-certificate", "--certificate", "--checksum", "--conf-path", "--connect-timeout", "--console-log-level", "--dht-entry-point", "--dht-entry-point6", "--dht-file-path", "--dht-file-path6", "--dht-listen-port", "--dht-message-timeout", "--disk-cache", "--download-result", "--dscp", "--event-poll", "--external-ip", "--file-allocation", "--follow-metalink", "--follow-torrent", "--ftp-passwd", "--ftp-proxy", "--ftp-proxy-passwd", "--ftp-proxy-user", "--ftp-type", "--ftp-user", "--gid", "--header", "--http-passwd", "--http-proxy", "--http-proxy-passwd", "--http-proxy-user", "--http-user", "--https-proxy", "--https-proxy-passwd", "--https-proxy-user", "--interface", "--listen-port", "--load-cookies", "--log-level", "--lowest-speed-limit", "--max-connection-per-server", "--max-concurrent-downloads", "--max-download-limit", "--max-download-result", "--max-file-not-found", "--max-mmap-limit", "--max-overall-download-limit", "--max-overall-upload-limit", "--max-resume-failure-tries", "--max-tries", "--max-upload-limit", "--metalink-base-uri", "--metalink-language", "--metalink-location", "--metalink-os", "--metalink-preferred-protocol", "--metalink-version", "--min-split-size", "--min-tls-version", "--multiple-interface", "--netrc-path", "--no-file-allocation-limit", "--on-bt-download-complete", "--on-download-complete", "--on-download-error", "--on-download-pause", "--on-download-start", "--on-download-stop", "--optimize-concurrent-downloads", "--peer-agent", "--peer-id-prefix", "--piece-length", "--private-key", "--proxy-method", "--referer", "--retry-wait", "--rpc-certificate", "--rpc-listen-port", "--rpc-max-request-size", "--rpc-passwd", "--rpc-private-key", "--rpc-secret", "--save-session-interval", "--seed-ratio", "--seed-time", "--select-file", "--server-stat-if", "--server-stat-timeout", "--split", "--stop", "--stop-with-process", "--stream-piece-selector", "--summary-interval", "--timeout", "--uri-selector", "--user-agent"]),
    letters: "jkstuUx",
  },
  axel: {
    naming: "default", output: new Set(["--output"]), outputLetters: "o",
    dir: new Set(), dirLetters: "", extra: new Set(), extraLetters: "",
    input: new Set(), inputLetters: "",
    values: new Set(["--num-connections", "--max-speed", "--header", "--user-agent"]),
    letters: "nsHU",
  },
  ...Object.fromEntries(["http", "https", "xh"].map((name) => [name, {
    naming: "flag" as const, output: new Set(["--output"]), outputLetters: "o",
    dir: new Set(name === "xh" ? ["--download-dir"] : []), dirLetters: "",
    extra: new Set(["--session"]), extraLetters: "",
    input: new Set(), inputLetters: "",
    values: new Set(["--auth", "--auth-type", "--aws-auth", "--cert", "--cert-key", "--ciphers", "--default-scheme", "--format-options", "--history-print", "--max-headers", "--max-redirects", "--pretty", "--print", "--proxy", "--raw", "--session-read-only", "--ssl", "--style", "--timeout", "--verify"]),
    letters: "aAHpstx",
  }])),
};

/** The name a download of this URL lands under: its last path segment, without query or fragment; undefined when it has none. */
function urlName(url: string): string | undefined {
  const bare = url.split(/[?#]/)[0]!;
  const pathPart = /^[a-z][a-z0-9+.-]*:\/\//i.test(bare) ? bare.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "") : bare;
  if (pathPart.endsWith("/")) return undefined;
  const name = pathPart.split("/").pop() ?? "";
  if (!name || name === "." || name === "..") return undefined;
  try { return decodeURIComponent(name); } catch { return name; }
}

/** A written file under the directory a downloader was told to use, an absolute name standing as it is. */
const under = (dir: string | undefined, file: string) => !dir || path.isAbsolute(file) ? file : path.join(dir, file);

/**
 * The files one segment's downloader writes, as named where it runs. Read-only forms count nothing: no output named
 * for `curl` or `http`, a spider or dry run, stdout (`-o -`), and help or version. A name the command line cannot
 * tell — a header's file name, a list of URLs in a file, a torrent's or a release's contents, a recursive mirror —
 * counts the directory it lands in, since that is the finest place the command line names.
 */
function downloadWrites(words: string[], dir: string): string[] {
  const [verb, ...args] = words;
  if (verb === "git") return cloneWrites(args);
  if (verb === "gh") return ghWrites(args);
  const spec = verb !== undefined && Object.hasOwn(DOWNLOADERS, verb) ? DOWNLOADERS[verb]! : undefined;
  if (!spec) return [];
  const written: string[] = [], urls: string[] = [];
  let output: string | undefined, outDir: string | undefined, pending: string | undefined;
  let remoteNext = false, remoteAll = false, headerName = false, download = false;
  let suppress = false, unknown = false, operandsOnly = false;
  const take = (kind: string, value: string) => {
    if (kind === "output") { if (spec.naming === "remote") pending = value; else output = value; }
    else if (kind === "dir") outDir = value;
    else if (kind === "extra") written.push(value);
    else if (kind === "input") unknown = true;
  };
  const flag = (name: string) => {
    if (name === "--remote-name" || name === "O" && verb === "curl") remoteNext = true;
    else if (name === "--remote-name-all") remoteAll = true;
    else if (name === "--remote-header-name" || name === "J" && verb === "curl") headerName = true;
    else if (name === "--download" || name === "d" && spec.naming === "flag") download = true;
    else if (name === "--spider" || name === "--dry-run" || name === "--offline" || name === "--show-files") suppress = true;
    else if (name === "--recursive" || name === "--mirror" || name === "--page-requisites" || name === "--content-disposition"
      || (verb === "wget" && /^[rmp]$/.test(name)) || name === "--bt-save-metadata") unknown = true;
  };
  const operand = (word: string) => {
    if (spec.naming === "flag" && (urls.length || /^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(word))) return;
    if (spec.naming === "remote") {
      if (pending !== undefined) { if (pending !== "-") written.push(under(outDir, pending)); }
      else if (remoteNext || remoteAll) { const name = urlName(word); if (headerName) written.push(outDir ?? "."); else if (name) written.push(under(outDir, name)); }
      pending = undefined; remoteNext = false;
    } else urls.push(word);
  };
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (operandsOnly || !word.startsWith("-") || word === "-") { operand(word); continue; }
    if (word === "--") { operandsOnly = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version") return [];
      const kind = spec.output.has(name) ? "output" : spec.dir.has(name) ? "dir" : spec.extra.has(name) ? "extra"
        : spec.input.has(name) ? "input" : spec.values.has(name) || name === "--url" || name === "--index-out" ? "value" : undefined;
      if (kind) {
        const value = eq === -1 ? args[++at] ?? "" : word.slice(eq + 1);
        if (name === "--url") operand(value);
        else if (name === "--index-out") written.push(value.replace(/^\d+=/, ""));
        else take(kind, value);
      } else flag(name);
      continue;
    }
    for (let i = 1; i < word.length; i++) {
      const letter = word[i]!;
      if (letter === "h" && verb !== "http" && verb !== "https" || letter === "V" && verb !== "aria2c" || letter === "v" && verb === "aria2c") return [];
      const kind = spec.outputLetters.includes(letter) ? "output" : spec.dirLetters.includes(letter) ? "dir"
        : spec.extraLetters.includes(letter) ? "extra" : spec.inputLetters.includes(letter) ? "input"
        : spec.letters.includes(letter) ? "value" : undefined;
      if (kind) {
        take(kind, i + 1 < word.length ? word.slice(i + 1) : args[++at] ?? "");
        break;
      }
      flag(letter);
    }
  }
  if (suppress) return written;
  if (spec.naming === "remote") return written;
  if (output !== undefined) {
    if (output === "-") return written;
    if (verb === "axel" && (output.endsWith("/") || (() => { try { return fs.statSync(path.resolve(dir, output)).isDirectory(); } catch { return false; } })())) {
      written.push(under(output, urlName(urls[0] ?? "") ?? "."));
    } else written.push(output);
    return written;
  }
  if (spec.naming === "flag" && !download) return written;
  if (unknown || urls.some((url) => /^magnet:/.test(url) || /\.(?:torrent|metalink|meta4)(?:[?#]|$)/.test(url))) written.push(outDir ?? ".");
  else for (const url of urls) written.push(under(outDir, urlName(url) ?? (verb === "wget" ? "index.html" : ".")));
  return written;
}

/** The directory a `git clone` writes, git's own `-C` taken as where it runs; undefined when the segment clones nothing. */
function cloneWrites(args: string[]): string[] {
  let base = "", at = 0;
  for (; args[at]?.startsWith("-"); at++) {
    const word = args[at]!;
    if (word === "--help" || word === "--version") return [];
    if (word === "-C") base = path.join(base, args[++at] ?? "");
    else if (word === "-c" || word === "--git-dir" || word === "--work-tree" || word === "--namespace") at++;
  }
  if (args[at] !== "clone") return [];
  const operands: string[] = [], written: string[] = [];
  let bare = false;
  const values = new Set(["--branch", "--bundle-uri", "--config", "--depth", "--filter", "--jobs", "--origin", "--reference", "--reference-if-able", "--server-option", "--shallow-exclude", "--shallow-since", "--template", "--upload-pack"]);
  for (at++; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operands.push(...args.slice(at + 1)); break; }
    if (!word.startsWith("-")) { operands.push(word); continue; }
    const eq = word.indexOf("=");
    const name = eq === -1 ? word : word.slice(0, eq);
    if (name === "--help") return [];
    if (name === "--bare" || name === "--mirror") bare = true;
    if (name === "--separate-git-dir") written.push(eq === -1 ? args[++at] ?? "" : word.slice(eq + 1));
    else if (values.has(name) && eq === -1) at++;
    else if (/^-[bcjou]$/.test(word)) at++;
  }
  const [repo, target] = operands;
  if (!repo) return written.map((file) => under(base || undefined, file));
  const name = urlName(repo.replace(/\/+$/, ""))?.replace(/\.git$/, bare ? ".git" : "") ?? ".";
  return [target ?? name, ...written].map((file) => under(base || undefined, file));
}

/** The files a `gh release download` or `gh repo clone` writes: the named output, else the directory they land in. */
function ghWrites(args: string[]): string[] {
  const release = args[0] === "release" && args[1] === "download";
  const clone = args[0] === "repo" && args[1] === "clone";
  if (!release && !clone) return [];
  const operands: string[] = [], written: string[] = [];
  let output: string | undefined, outDir: string | undefined;
  for (let at = 2; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") {
      for (let i = at + 1; i < args.length; i++) {
        if (args[i] === "--separate-git-dir") written.push(args[++i] ?? "");
        else if (args[i]?.startsWith("--separate-git-dir=")) written.push(args[i]!.slice("--separate-git-dir=".length));
      }
      break;
    }
    if (!word.startsWith("-")) { operands.push(word); continue; }
    const eq = word.indexOf("=");
    const name = eq === -1 ? word : word.slice(0, eq);
    const value = () => eq === -1 ? args[++at] ?? "" : word.slice(eq + 1);
    if (name === "--help") return [];
    if (name === "--output" || name === "-O") output = value();
    else if (name === "--dir" || name === "-D") outDir = value();
    else if (["--pattern", "--archive", "--repo", "--upstream-remote-name", "-p", "-A", "-R", "-u"].includes(name)) value();
    else if (/^-[pARDuO]/.test(word) && word.length > 2) {
      const letter = word[1]!;
      if (letter === "O") output = word.slice(2);
      else if (letter === "D") outDir = word.slice(2);
    }
  }
  if (clone) {
    const [repo, target] = operands;
    if (repo) written.push(target ?? urlName(repo.replace(/\/+$/, ""))?.replace(/\.git$/, "") ?? ".");
    return written;
  }
  if (output !== undefined) { if (output !== "-") written.push(output); }
  else written.push(outDir ?? ".");
  return written;
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the files a downloader fetches into, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const edited = edits ? rest.filter((word) => !word.startsWith("-")) : [];
    return [...writes, ...edited, ...downloadWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
