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

type CryptoMode = "option" | "never" | "gpg" | "openssl" | "sshkeygen" | "minisign" | "signify" | "sq" | "cosign" | "step" | "mkcert" | "cfssljson" | "certstrap" | "keytool" | "jarsigner" | "apksigner" | "zipalign" | "codesign" | "osslsigncode" | "rpmsign" | "dpkgsig" | "sops" | "ansiblevault" | "ccrypt" | "mcrypt" | "aescrypt" | "certbot" | "htpasswd" | "openvpn" | "gitcrypt" | "security" | "certutil" | "pk12util" | "bw" | "op" | "cryptsetup" | "veracrypt" | "gocryptfs" | "tomb";

interface CryptoSpec {
  mode: CryptoMode;
  writes?: string[];
  values?: string[];
  query?: string[];
  known?: string[];
}

const cryptoTable = (spec: CryptoSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const CRYPTO: Record<string, CryptoSpec> = {
  ...cryptoTable({
    mode: "gpg",
    writes: ["o", "output", "log-file", "attribute-file"],
    values: ["r", "recipient", "u", "local-user", "default-key", "homedir", "options", "keyring", "secret-keyring", "primary-keyring", "default-keyring", "trustdb-name", "passphrase", "passphrase-file", "passphrase-fd", "passphrase-repeat", "command-fd", "status-fd", "logger-fd", "digest-algo", "cipher-algo", "compress-algo", "cert-digest-algo", "s2k-mode", "s2k-digest-algo", "s2k-cipher-algo", "s2k-count", "personal-cipher-preferences", "personal-digest-preferences", "personal-compress-preferences", "default-recipient", "hidden-recipient", "recipient-file", "hidden-recipient-file", "encrypt-to", "hidden-encrypt-to", "comment", "notation-data", "set-notation", "cert-notation", "sig-notation", "export-options", "import-options", "list-options", "verify-options", "display-charset", "charset", "escape-from-lines", "group", "completes-needed", "marginals-needed", "max-cert-depth", "trust-model", "auto-key-locate", "keyserver", "keyserver-options", "override-session-key", "session-key", "try-secret-key", "sender", "request-origin", "pinentry-mode", "agent-program", "dirmngr-program", "keyboxd-program", "debug", "debug-level", "quick-add-uid", "quick-revoke-uid", "quick-set-expire", "quick-add-key", "quick-add-adsk", "quick-set-primary-uid", "default-sig-expire", "default-cert-expire", "default-sig-expire", "ask-cert-level", "min-cert-level", "cert-policy-url", "sig-policy-url", "sig-keyserver-url", "cert-keyserver-url", "tofu-default-policy", "tofu-policy", "output", "log-file"],
    query: ["h", "help", "version", "dry-run", "list-keys", "list-secret-keys", "list-sigs", "list-packets", "list-config", "check-sigs", "check-trustdb", "fingerprint", "card-status", "print-md", "print-mds", "gpgconf-list", "gpgconf-test"],
    known: ["encrypt", "symmetric", "sign", "detach-sign", "clear-sign", "clearsign", "decrypt", "verify", "export", "export-secret-keys", "export-secret-subkeys", "export-ssh-key", "import", "recv-keys", "receive-keys", "send-keys", "gen-key", "full-gen-key", "quick-gen-key", "gen-revoke", "armor", "dearmor", "enarmor", "encrypt-files", "decrypt-files", "multifile", "sign-key", "quick-sign-key", "edit-key", "delete-key", "delete-keys", "delete-secret-key", "delete-secret-keys", "quick-revoke-sig", "armor", "batch", "yes", "quiet", "verbose", "with-fingerprint", "with-colons", "with-keygrip", "with-subkey-fingerprint", "with-secret", "with-wkd-hash", "with-tofu-info", "always-trust", "trust-model", "throw-keyids", "no-throw-keyids", "hidden-encrypt-to", "for-your-eyes-only", "no-armor", "textmode", "no-textmode", "compress-level", "bzip2-compress-level", "zip-compress-level", "s2k-mode", "require-cross-certification", "no-require-cross-certification", "require-secmem", "no-secmem-warning", "lock-once", "lock-multiple", "lock-never", "no-options", "no-default-keyring", "no-keyring", "no-greeting", "no-permission-warning", "no-mdc-warning", "no-symkey-cache", "no-auto-key-retrieve", "auto-key-retrieve", "auto-key-import", "no-auto-key-import", "allow-non-selfsigned-uid", "allow-freeform-uid", "allow-multisig-verification", "allow-weak-digest-algos", "allow-weak-key-signatures", "allow-weak-key-signatures", "disable-dirmngr", "disable-signer-uid", "enable-dsa2", "enable-progress-filter", "expert", "fast-list-mode", "fixed-list-mode", "ignore-crc-error", "ignore-mdc-error", "ignore-time-conflict", "ignore-valid-from", "import-merge-only", "keyid-format", "legacy-list-mode", "list-only", "no-comments", "no-emit-version", "emit-version", "no-expensive-trust-checks", "no-force-v3-sigs", "force-v3-sigs", "force-v4-certs", "no-force-v4-certs", "openpgp", "pgp6", "pgp7", "pgp8", "rfc4880", "rfc2440", "rfc4880bis", "show-keyring", "show-notation", "show-policy-url", "show-photos", "show-session-key", "show-trustdb", "show-uid-validity", "skip-hidden-recipients", "skip-verify", "status-fd", "strict", "tofu-policy", "update-trustdb", "use-agent", "no-use-agent", "utf8-strings", "no-utf8-strings", "verify-options", "weak-digest", "with-icao-spelling", "xattr", "no-xattr"],
  }, ["gpg", "gpg2"]),
  ...cryptoTable({
    mode: "option",
    writes: ["o", "output", "log-file"],
    values: ["r", "recipient", "u", "local-user", "homedir", "options", "keyring", "passphrase", "passphrase-file", "digest-algo", "cipher-algo", "include-certs", "p12-charset", "display-charset", "charset", "debug", "debug-level", "agent-program", "dirmngr-program", "keyboxd-program", "server", "status-fd", "command-fd", "logger-fd", "output", "log-file"],
    query: ["h", "help", "version", "list-keys", "list-secret-keys", "list-external-keys", "verify", "check-trustdb", "dump-keys", "dump-secret-keys", "gpgconf-list", "gpgconf-test"],
    known: ["encrypt", "decrypt", "sign", "detach-sign", "clearsign", "export", "import", "gen-key", "armor", "batch", "yes", "quiet", "verbose", "with-fingerprint", "with-colons", "always-trust", "textmode", "no-textmode", "enable-progress-filter", "expert", "ignore-crc-error", "ignore-mdc-error", "ignore-time-conflict", "list-only", "no-comments", "no-emit-version", "emit-version", "no-greeting", "no-options", "no-permission-warning", "openpgp", "show-notation", "show-policy-url", "skip-verify", "strict", "update-trustdb", "use-agent", "no-use-agent", "utf8-strings", "no-utf8-strings", "with-keygrip", "with-secret"],
  }, ["gpgsm"]),
  ...cryptoTable({
    mode: "openssl",
    writes: ["out", "keyout", "resp_out", "req_out", "writerand", "CAserial"],
    values: ["in", "inkey", "key", "pass", "passin", "passout", "subj", "days", "extensions", "extfile", "config", "CA", "CAkey", "cert", "signer", "recip", "md", "digest", "sign", "verify", "prverify", "signature", "newkey", "signkey", "certfile", "name", "inform", "outform", "keyform", "engine", "rand", "algorithm", "pkeyopt", "sigopt", "verifyopt", "keylen", "kdfopt", "macopt", "hmac", "K", "iv", "S", "iter", "connect", "host", "port", "servername", "alpn", "CAfile", "CApath", "CAstore", "crlfile", "purpose", "policy", "attime", "verify_depth", "verify_hostname", "verify_ip", "verify_email", "auth_level", "addext", "addtrust", "addreject", "alias", "nameopt", "certopt", "reqopt", "checkend", "next_serial", "set_serial", "force_pubkey", "notBefore", "notAfter", "x509_extensions", "req_extensions", "copy_extensions", "crl_last", "crl_next", "crldays", "crlhours", "crlsec", "revoke", "crl_reason", "crl_compromise", "crl_CA_compromise", "crl_hold", "bufsize", "provider", "provider-path", "propquery", "section", "data", "queryfile", "tspolicy", "esscertid", "chain", "untrusted", "token_in", "token_out", "index", "rsigner", "rkey", "url", "path", "timeout", "ndays", "nmin", "nrequest", "trusted", "CRLfile", "param_enc", "conv_form", "primes", "caname", "macalg", "maciter", "setalias", "out", "keyout", "resp_out", "req_out", "writerand", "CAserial"],
    query: ["help", "P"],
    known: ["p", "a", "d", "e", "z", "v", "c", "r", "genkey", "no_seed", "legacy", "descert", "nomac", "nomaciter", "noout", "pubout", "text", "check", "modulus", "fingerprint", "serial", "dates", "startdate", "enddate", "subject", "issuer", "hash", "subject_hash", "issuer_hash", "ocspid", "ocsp_uri", "email", "purpose", "checkend", "nodes", "noenc", "new", "x509", "req", "CAcreateserial", "export", "batch", "verbose", "notext", "gencrl", "updatedb", "revoke", "binary", "hex", "base64", "crlf", "showcerts", "prexit", "verify_return_error", "verify_quiet", "crl_check", "crl_check_all", "policy_print", "check_ss_sig", "trusted_first", "partial_chain", "no_alt_chains", "no_check_time", "ignore_critical", "issuer_checks", "policy_check", "explicit_policy", "inhibit_any", "inhibit_map", "x509_strict", "extended_crl", "use_deltas", "des", "des3", "aes128", "aes192", "aes256", "camellia128", "camellia192", "camellia256", "aria128", "aria192", "aria256", "sm4", "seed", "idea", "rc2", "rc4", "bf", "cast", "nocrypt", "v1", "v2", "pkcs8", "topk8", "traditional", "pubout", "noout", "text", "check", "modulus", "fingerprint", "serial", "dates", "startdate", "enddate", "subject", "issuer", "hash", "subject_hash", "issuer_hash", "ocspid", "ocsp_uri", "email", "purpose", "checkend", "nodes", "noenc", "new", "x509", "req", "CAcreateserial", "export", "batch", "verbose", "notext", "gencrl", "updatedb", "binary", "hex", "base64", "crlf", "showcerts", "prexit", "verify_return_error", "verify_quiet", "crl_check", "crl_check_all", "policy_print", "check_ss_sig", "trusted_first", "partial_chain", "no_alt_chains", "no_check_time", "ignore_critical", "issuer_checks", "policy_check", "explicit_policy", "inhibit_any", "inhibit_map", "x509_strict", "extended_crl", "use_deltas"],
  }, ["openssl"]),
  ...cryptoTable({
    mode: "sshkeygen",
    writes: ["f"],
    values: ["t", "b", "N", "P", "C", "a", "Z", "m", "I", "n", "s", "V", "O", "Y", "r", "M", "W", "D", "w", "F", "R", "f"],
    query: ["l", "y", "e", "i", "B", "L", "Q", "F", "help"],
    known: ["A", "c", "p", "H", "k", "G", "T", "q", "v", "o", "U", "u"],
  }, ["ssh-keygen"]),
  ...cryptoTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["r", "recipient", "R", "recipients-file", "i", "identity", "j", "output", "o"],
    query: ["h", "help", "version"],
    known: ["e", "encrypt", "d", "decrypt", "p", "passphrase", "a", "armor"],
  }, ["age", "rage"]),
  ...cryptoTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["o", "output"],
    query: ["h", "help", "version"],
    known: ["y"],
  }, ["age-keygen", "rage-keygen"]),
  ...cryptoTable({
    mode: "minisign",
    writes: ["p", "s", "x"],
    values: ["m", "t", "P", "p", "s", "x"],
    query: ["V", "h", "help", "v", "version"],
    known: ["G", "S", "R", "C", "W", "f", "o", "q"],
  }, ["minisign"]),
  ...cryptoTable({
    mode: "signify",
    writes: ["p", "s", "x"],
    values: ["m", "c", "p", "s", "x"],
    query: ["V", "C", "h", "help"],
    known: ["G", "S", "e", "n", "q"],
  }, ["signify"]),
  ...cryptoTable({
    mode: "sq",
    writes: ["o", "output", "signature-file", "detached-signature", "cert-file", "key-file"],
    values: ["recipient", "recipient-cert", "recipient-file", "signer", "signer-file", "userid", "email", "name", "output", "o", "signature-file", "detached-signature", "cert-file", "key-file", "keyring", "cert-store", "home", "password", "password-file", "new-password", "new-password-file", "expires", "expires-in", "cipher-suite", "profile", "time", "notation", "file-notation", "cert-notation", "private-key-store", "private-key-store-password", "private-key-store-password-file"],
    query: ["h", "help", "version"],
    known: ["encrypt", "decrypt", "sign", "verify", "key", "cert", "generate", "export", "import", "list", "inspect", "dump", "packet", "armor", "binary", "detached", "cleartext", "symmetric", "password", "overwrite", "quiet", "verbose", "force", "create", "add", "remove", "revoke", "expire", "password", "adopt", "attest", "link", "unlink", "delete", "merge", "split", "join", "extract", "strip", "minimize", "canonicalize", "dearmor", "enarmor"],
  }, ["sq"]),
  ...cryptoTable({
    mode: "cosign",
    writes: ["output-signature", "output-certificate", "output-attestation", "bundle", "output", "output-file", "o", "d", "dir"],
    values: ["key", "cert", "certificate", "certificate-chain", "certificate-identity", "certificate-identity-regexp", "certificate-oidc-issuer", "certificate-oidc-issuer-regexp", "signature", "bundle", "output-signature", "output-certificate", "output-attestation", "output", "output-file", "o", "d", "dir", "output-key-prefix", "password", "kms", "sk", "slot", "pin", "piv", "fulcio-url", "rekor-url", "oidc-issuer", "oidc-client-id", "oidc-client-secret", "oidc-redirect-url", "identity-token", "claims", "predicate", "type", "annotations", "attachment", "platform", "tag", "signing-config", "trusted-root", "rfc3161-timestamp", "timestamp-server-url", "timestamp-certificate-chain"],
    query: ["h", "help", "version"],
    known: ["sign-blob", "verify-blob", "attest-blob", "verify-attestation", "generate-key-pair", "public-key", "sign", "verify", "attest", "save", "download", "triangulate", "version", "help", "login", "logout", "clean", "copy", "attach", "dockerfile", "env", "initialize", "policy", "tree", "upload", "blob", "sbom", "signature", "attestation"],
  }, ["cosign"]),
  ...cryptoTable({
    mode: "step",
    writes: ["out", "output", "o"],
    values: ["provisioner", "provisioner-password-file", "password-file", "ca-url", "root", "fingerprint", "not-after", "not-before", "san", "kty", "curve", "size", "format", "issuer", "template", "template-data", "set", "set-file", "key", "cert", "ca", "ca-key", "ca-cert", "password", "context", "profile", "ca-config", "db", "address", "dns", "acme", "authority", "x509-min-dur", "x509-max-dur", "x509-default-dur", "ssh-min-dur", "ssh-max-dur", "ssh-default-dur", "log-format", "pki", "admin-subject", "admin-provisioner", "admin-password-file", "admin-key-file", "admin-cert-file", "admin-ca-file", "admin-ca-url", "admin-root", "admin-fingerprint", "admin-not-after", "admin-not-before", "admin-san", "admin-kty", "admin-curve", "admin-size", "admin-format", "admin-issuer", "admin-template", "admin-template-data", "admin-set", "admin-set-file", "admin-key", "admin-cert", "admin-ca", "admin-ca-key", "admin-ca-cert", "admin-password", "admin-context", "admin-profile", "out", "output", "o"],
    query: ["h", "help", "version"],
    known: ["crypto", "certificate", "ca", "keypair", "create", "sign", "verify", "inspect", "renew", "revoke", "token", "jwt", "nacl", "key", "cert", "csr", "insecure", "offline", "force", "no-password", "subtle", "stdout", "context", "profile"],
  }, ["step"]),
  ...cryptoTable({
    mode: "mkcert",
    writes: ["cert-file", "key-file", "p12-file"],
    values: ["cert-file", "key-file", "p12-file"],
    query: ["help", "version", "CAROOT"],
    known: ["install", "uninstall", "pkcs12", "client", "ecdsa", "rsa", "help", "version"],
  }, ["mkcert"]),
  ...cryptoTable({ mode: "never", query: ["h", "help", "version"] }, ["cfssl", "wg", "ssh-keyscan"]),
  ...cryptoTable({
    mode: "cfssljson",
    writes: ["bare"],
    values: ["f", "bare"],
    query: ["h", "help", "version"],
    known: ["bare"],
  }, ["cfssljson"]),
  ...cryptoTable({
    mode: "certstrap",
    writes: [],
    values: ["common-name", "domain", "ip", "uri", "CA", "ca", "passphrase", "expires", "curve", "bits", "organization", "organizational-unit", "country", "province", "locality", "street-address", "postal-code", "depot-path"],
    query: ["h", "help", "version"],
    known: ["init", "request-cert", "sign", "revoke", "crl", "pkcs12", "depot-path"],
  }, ["certstrap"]),
  ...cryptoTable({
    mode: "keytool",
    writes: ["file", "keystore", "destkeystore"],
    values: ["alias", "keyalg", "keysize", "sigalg", "dname", "validity", "storepass", "keypass", "storetype", "providername", "providerclass", "providerarg", "srcalias", "destalias", "srcstorepass", "deststorepass", "srcstoretype", "deststoretype", "srckeypass", "destkeypass", "ext", "startdate", "srckeystore", "destkeystore", "keystore", "file", "J", "providerPath", "providerpath", "sslserver", "jarfile"],
    query: ["h", "help", "version"],
    known: ["genkeypair", "genseckey", "genkey", "certreq", "importcert", "import", "importkeystore", "exportcert", "export", "list", "printcert", "printcertreq", "delete", "storepasswd", "keypasswd", "changealias", "selfcert", "identitydb", "gencert", "gencrl", "printcrl", "importpass", "showinfo", "help", "version"],
  }, ["keytool"]),
  ...cryptoTable({
    mode: "jarsigner",
    writes: ["signedjar"],
    values: ["keystore", "storepass", "keypass", "sigalg", "digestalg", "tsa", "tsacert", "signedjar", "providerName", "providerClass", "providerArg", "providerPath", "storetype"],
    query: ["verify", "h", "help", "version"],
    known: ["verify", "certs", "verbose", "strict", "protected", "help", "version"],
  }, ["jarsigner"]),
  ...cryptoTable({
    mode: "apksigner",
    writes: ["out"],
    values: ["ks", "ks-pass", "ks-key-alias", "key-pass", "v1-signing-enabled", "v2-signing-enabled", "v3-signing-enabled", "v4-signing-enabled", "min-sdk-version", "max-sdk-version", "in", "out", "lineage", "next-signer", "rotation-min-sdk-version"],
    query: ["h", "help", "version"],
    known: ["sign", "verify", "lineage", "rotate", "help", "version"],
  }, ["apksigner"]),
  ...cryptoTable({
    mode: "zipalign",
    writes: [],
    values: ["P"],
    query: ["c", "h", "help", "version"],
    known: ["f", "v", "p", "z", "c"],
  }, ["zipalign"]),
  ...cryptoTable({
    mode: "codesign",
    writes: [],
    values: ["s", "sign", "entitlements", "options", "identifier", "prefix", "requirements", "digest-algorithm", "keychain"],
    query: ["v", "verify", "d", "display", "h", "help", "version"],
    known: ["deep", "force", "verbose", "display", "verify", "remove-signature", "generate-detached-signature", "detached", "help", "version"],
  }, ["codesign"]),
  ...cryptoTable({
    mode: "osslsigncode",
    writes: ["out"],
    values: ["in", "out", "certs", "key", "pass", "pkcs12", "pkcs11engine", "pkcs11module", "pkcs11cert", "spc", "pvk", "ac", "h", "i", "n", "t", "ts", "timestamp", "sigin", "sigout"],
    query: ["help", "version"],
    known: ["sign", "verify", "extract-signature", "attach-signature", "remove-signature", "add", "help", "version"],
  }, ["osslsigncode"]),
  ...cryptoTable({
    mode: "rpmsign",
    writes: [],
    values: ["key-id", "define", "macros", "dbpath", "root", "target", "buildroot", "fskpath", "certpath", "keypath", "passphrase", "digest-algo", "sigalg", "hashalgo"],
    query: ["checksig", "check", "digest", "h", "help", "version"],
    known: ["addsign", "resign", "delsign", "checksig", "check", "digest", "signfiles", "help", "version"],
  }, ["rpmsign"]),
  ...cryptoTable({
    mode: "dpkgsig",
    writes: [],
    values: ["sign", "s", "gpg-options", "gpg-program", "signer", "type", "role"],
    query: ["verify", "check", "h", "help", "version"],
    known: ["sign", "verify", "check", "help", "version"],
  }, ["dpkg-sig", "debsigs"]),
  ...cryptoTable({
    mode: "sops",
    writes: ["output"],
    values: ["age", "pgp", "kms", "gcp-kms", "azure-kv", "vault-transit", "aws-profile", "config", "extract", "indent", "output-type", "input-type", "filename-override", "encryption-context", "unencrypted-suffix", "encrypted-suffix", "shamir-secret-sharing-threshold", "add-age", "add-pgp", "add-kms", "add-gcp-kms", "add-azure-kv", "add-vault-transit", "rm-age", "rm-pgp", "rm-kms", "rm-gcp-kms", "rm-azure-kv", "rm-vault-transit", "output"],
    query: ["h", "help", "version", "show-master-keys"],
    known: ["encrypt", "decrypt", "in-place", "rotate", "set", "unset", "updatekeys", "edit", "verbose", "disable-version-check", "ignore-mac", "show-master-keys", "help", "version"],
  }, ["sops"]),
  ...cryptoTable({
    mode: "ansiblevault",
    writes: ["output"],
    values: ["vault-password-file", "vault-id", "new-vault-password-file", "new-vault-id", "encrypt-vault-id", "output", "name", "stdin-name"],
    query: ["h", "help", "version"],
    known: ["encrypt", "decrypt", "rekey", "create", "edit", "view", "encrypt_string", "decrypt_string", "help", "version"],
  }, ["ansible-vault"]),
  ...cryptoTable({
    mode: "ccrypt",
    writes: [],
    values: ["E", "envvar", "K", "keyfile", "t", "timeout", "S", "suffix"],
    query: ["h", "help", "version", "license"],
    known: ["encrypt", "decrypt", "cat", "recursive", "force", "quiet", "verbose", "brave", "strictsuffix", "nodecrypt", "help", "version", "license"],
  }, ["ccrypt", "ccencrypt", "ccdecrypt"]),
  ...cryptoTable({
    mode: "mcrypt",
    writes: [],
    values: ["k", "key", "a", "algorithm", "m", "mode", "keymode"],
    query: ["list", "h", "help", "version"],
    known: ["encrypt", "decrypt", "stdout", "bare", "flush", "force", "no-openpgp", "list", "help", "version"],
  }, ["mcrypt", "mdecrypt"]),
  ...cryptoTable({
    mode: "aescrypt",
    writes: ["o"],
    values: ["p", "k", "o"],
    query: ["h", "help", "version"],
    known: ["e", "d", "help", "version"],
  }, ["aescrypt"]),
  ...cryptoTable({
    mode: "certbot",
    writes: ["cert-path", "chain-path", "fullchain-path", "key-path"],
    values: ["d", "domains", "domain", "email", "config-dir", "work-dir", "logs-dir", "cert-name", "authenticator", "installer", "webroot-path", "w", "server", "preferred-challenges", "http-01-port", "https-port", "rsa-key-size", "key-type", "elliptic-curve", "deploy-hook", "pre-hook", "post-hook", "renew-hook", "account", "preferred-chain", "debug-challenges", "csr", "cert-path", "chain-path", "fullchain-path", "key-path", "config-dir", "work-dir", "logs-dir", "cert-name", "authenticator", "installer", "webroot-path", "server", "preferred-challenges", "http-01-port", "https-port", "rsa-key-size", "key-type", "elliptic-curve", "deploy-hook", "pre-hook", "post-hook", "renew-hook", "account", "preferred-chain", "debug-challenges", "csr", "domains", "domain", "email", "webroot-path", "w", "d"],
    query: ["h", "help", "version", "dry-run"],
    known: ["certonly", "run", "renew", "revoke", "delete", "certificates", "agree-tos", "non-interactive", "standalone", "manual", "nginx", "apache", "expand", "force-renewal", "keep-until-expiring", "allow-subset-of-names", "duplicate", "disable-hook-validation", "test-cert", "staging", "eff-email", "register-unsafely-without-email", "webroot", "dns-cloudflare", "dns-route53", "dns-google", "dns-digitalocean", "dns-linode", "dns-ovh", "dns-rfc2136", "dns-sakuracloud", "dns-cloudxns", "dns-dnsimple", "dns-dnsmadeeasy", "dns-gehirn", "dns-luadns", "dns-nsone", "dns-vultr", "dns-oci", "dns-azure", "dns-bunny", "dns-conoha", "dns-desec", "dns-directadmin", "dns-duckdns", "dns-dynu", "dns-easydns", "dns-gandi", "dns-godaddy", "dns-he", "dns-hetzner", "dns-hostinger", "dns-infomaniak", "dns-ionos", "dns-ipv64", "dns-joker", "dns-kinghost", "dns-lexicon", "dns-loopia", "dns-mijn-host", "dns-mythic-beasts", "dns-namecheap", "dns-netcup", "dns-njalla", "dns-norid", "dns-online", "dns-porkbun", "dns-powerdns", "dns-regru", "dns-scaleway", "dns-selectel", "dns-servercow", "dns-simply", "dns-transip", "dns-ultra", "dns-vesrv", "dns-vimexx", "dns-wedos", "dns-yandex", "dns-zilore", "dns-zonomi"],
  }, ["certbot"]),
  ...cryptoTable({
    mode: "option",
    writes: ["cert-file", "key-file", "fullchain-file", "ca-file", "log"],
    values: ["d", "domain", "w", "webroot", "server", "accountemail", "reloadcmd", "pre-hook", "post-hook", "renew-hook", "challenge-alias", "dns", "home", "config-home", "cert-home", "debug", "log", "cert-file", "key-file", "fullchain-file", "ca-file", "domain", "webroot", "server", "accountemail", "reloadcmd", "pre-hook", "post-hook", "renew-hook", "challenge-alias", "dns", "home", "config-home", "cert-home", "debug"],
    query: ["list", "info", "h", "help", "version"],
    known: ["issue", "install-cert", "signcsr", "renew", "revoke", "remove", "list", "info", "standalone", "webroot", "dns", "help", "version"],
  }, ["acme.sh"]),
  ...cryptoTable({
    mode: "htpasswd",
    writes: [],
    values: ["C"],
    query: ["n", "v", "h", "help", "version"],
    known: ["b", "c", "D", "m", "B", "d", "s", "p", "i", "n", "v", "help", "version"],
  }, ["htpasswd", "htpasswd2"]),
  ...cryptoTable({
    mode: "openvpn",
    writes: ["log", "status", "writepid"],
    values: ["config", "cd", "secret", "auth-user-pass", "ca", "cert", "key", "tls-auth", "tls-crypt", "tls-crypt-v2", "dh", "crl-verify", "extra-certs", "pkcs12", "engine", "cipher", "data-ciphers", "auth", "remote", "port", "proto", "dev", "dev-type", "topology", "ifconfig", "route", "redirect-gateway", "dhcp-option", "up", "down", "script-security", "user", "group", "chroot", "log", "status", "writepid", "verb", "mute", "keepalive", "ping", "ping-restart", "ping-exit", "inactive", "explicit-exit-notify", "resolv-retry", "connect-retry", "connect-timeout", "server-poll-timeout", "proxy-retry", "http-proxy", "socks-proxy", "management", "management-log-cache", "management-client-user", "management-client-group", "management-client-auth", "management-external-key", "management-external-cert"],
    query: ["h", "help", "version"],
    known: ["genkey", "secret", "daemon", "persist-key", "persist-tun", "nobind", "float", "help", "version"],
  }, ["openvpn"]),
  ...cryptoTable({
    mode: "gitcrypt",
    writes: [],
    values: ["k", "key-name", "key-file"],
    query: ["h", "help", "version"],
    known: ["init", "status", "lock", "unlock", "export-key", "migrate-key", "help", "version"],
  }, ["git-crypt"]),
  ...cryptoTable({
    mode: "security",
    writes: ["o"],
    values: ["k", "P", "s", "a", "c", "d", "e", "f", "g", "j", "l", "m", "n", "o", "p", "r", "t", "u", "v", "w", "x", "y", "z", "A", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"],
    query: ["h", "help", "version"],
    known: ["create-keychain", "export", "import", "find-identity", "find-certificate", "list-keychains", "default-keychain", "delete-keychain", "set-key-partition-list", "unlock-keychain", "lock-keychain", "help", "version"],
  }, ["security"]),
  ...cryptoTable({
    mode: "certutil",
    writes: ["o"],
    values: ["d", "n", "t", "s", "m", "v", "k", "g", "Z", "f", "w", "i", "o", "dbdir", "nickname", "trust", "subject", "validity", "keysize", "password", "password-file", "input", "output", "key-type", "curve", "hash-alg", "sign-alg", "cert-type", "serial", "issuer", "subject-key-id", "authority-key-id", "basic-constraints", "key-usage", "ext-key-usage", "ns-cert-type", "crl-dist-points", "auth-info-access", "subject-alt-name", "issuer-alt-name", "policy-constraints", "name-constraints", "inhibit-any-policy", "policy-mappings", "subject-dir-attr", "private-key-usage-period", "certificate-policies", "policy-qualifiers", "crl-number", "delta-crl-indicator", "issuing-distribution-point", "freshest-crl", "authority-info-access", "subject-info-access", "logotype", "biometric-info", "qc-statements", "ac-targeting", "no-rev-avail"],
    query: ["h", "help", "version"],
    known: ["encode", "decode", "hashfile", "verify", "list", "delete", "add", "modify", "generate", "create", "merge", "upgrade-merge", "help", "version"],
  }, ["certutil"]),
  ...cryptoTable({
    mode: "pk12util",
    writes: ["o"],
    values: ["d", "i", "o", "w", "k", "n", "dbdir", "input", "output", "password", "key-password", "nickname"],
    query: ["l", "h", "help", "version"],
    known: ["help", "version"],
  }, ["pk12util"]),
  ...cryptoTable({
    mode: "bw",
    writes: ["output"],
    values: ["output", "format", "organization", "collection", "folder", "search", "session"],
    query: ["h", "help", "version"],
    known: ["export", "get", "list", "status", "sync", "login", "logout", "lock", "unlock", "generate", "encode", "config", "update", "completion", "serve", "send", "receive", "create", "edit", "delete", "restore", "move", "confirm", "device", "fingerprint", "template", "import", "help", "version"],
  }, ["bw"]),
  ...cryptoTable({
    mode: "op",
    writes: ["out-file", "output"],
    values: ["out-file", "output", "vault", "account", "format", "fields", "tags", "categories"],
    query: ["h", "help", "version"],
    known: ["document", "item", "get", "list", "create", "edit", "delete", "archive", "favorite", "share", "template", "vault", "user", "group", "connect", "events", "plugin", "run", "inject", "read", "signin", "signout", "whoami", "update", "completion", "help", "version"],
  }, ["op"]),
  ...cryptoTable({
    mode: "option",
    writes: ["output-file"],
    values: ["module", "slot", "slot-index", "token-label", "pin", "label", "id", "type", "application", "write-object", "key-type", "mechanism", "input-file", "output-file", "signature-file", "data", "hash", "hash-algorithm"],
    query: ["list-objects", "list-slots", "show-info", "test", "h", "help", "version"],
    known: ["read-object", "write-object", "keypairgen", "generate-key", "init-token", "init-pin", "change-pin", "set-so-pin", "list-objects", "list-slots", "show-info", "test", "sign", "verify", "encrypt", "decrypt", "derive", "wrap", "unwrap", "help", "version"],
  }, ["pkcs11-tool"]),
  ...cryptoTable({
    mode: "option",
    writes: ["Z"],
    values: ["d", "k", "p", "Z", "dbdir", "cert", "password", "output", "exclude", "include"],
    query: ["L", "h", "help", "version"],
    known: ["help", "version"],
  }, ["signtool"]),
  ...cryptoTable({
    mode: "cryptsetup",
    writes: [],
    values: ["type", "cipher", "key-size", "hash", "iter-time", "uuid", "label", "subsystem", "key-file", "keyfile-offset", "keyfile-size", "header", "header-backup-file", "align-payload", "sector-size", "integrity", "token-id", "token-type", "key-slot", "key-description", "keyring", "device-size", "offset", "skip", "pbkdf", "pbkdf-force-iterations", "pbkdf-memory", "pbkdf-parallel", "hotzone-size", "hotzone-rate", "encryption"],
    query: ["h", "help", "version"],
    known: ["luksFormat", "luksAddKey", "luksRemoveKey", "luksChangeKey", "luksErase", "luksKillSlot", "luksUUID", "luksDump", "luksSuspend", "luksResume", "luksHeaderBackup", "luksHeaderRestore", "reencrypt", "open", "close", "status", "isLuks", "benchmark", "repair", "convert", "token", "import", "export", "remove", "add", "replace", "help", "version"],
  }, ["cryptsetup"]),
  ...cryptoTable({
    mode: "veracrypt",
    writes: [],
    values: ["size", "password", "pim", "keyfiles", "encryption", "hash", "filesystem", "volume-type", "random-source", "mount-options", "slot", "token-lib", "token-pin"],
    query: ["list", "version", "h", "help"],
    known: ["create", "mount", "dismount", "list", "version", "help", "text", "non-interactive", "verbose", "quiet", "force", "backup-headers", "restore-headers", "change-password", "change-keyfiles", "change-pim", "change-hash", "change-encryption", "change-filesystem", "change-volume-type", "change-random-source", "change-protect-hidden"],
  }, ["veracrypt"]),
  ...cryptoTable({
    mode: "gocryptfs",
    writes: [],
    values: ["config", "passfile", "extpass", "scryptn", "longnamemax", "fuseflag", "cpuprofile"],
    query: ["version", "h", "help"],
    known: ["init", "passwd", "fsck", "info", "mount", "unmount", "daemon", "fg", "debug", "quiet", "verbose", "version", "help", "plaintextnames", "sharedstorage", "allow_other", "allow_root"],
  }, ["gocryptfs"]),
  ...cryptoTable({
    mode: "tomb",
    writes: [],
    values: ["s", "size", "k", "key", "g", "gnupghome", "o", "options"],
    query: ["h", "help", "version", "list"],
    known: ["create", "forge", "lock", "open", "close", "list", "slam", "resize", "passwd", "setkey", "engrave", "bury", "exhume", "search", "index", "force", "debug", "quiet", "verbose", "help", "version"],
  }, ["tomb"]),
};

function scanCrypto(args: string[], spec: CryptoSpec) {
  const operands: string[] = [];
  const written: string[] = [];
  const flags = new Set<string>();
  const options = new Map<string, string[]>();
  const valued = (name: string) => (spec.writes ?? []).includes(name) || (spec.values ?? []).includes(name);
  const record = (name: string, value: string | undefined) => {
    if (value === undefined) return;
    const list = options.get(name) ?? [];
    list.push(value);
    options.set(name, list);
    if ((spec.writes ?? []).includes(name)) written.push(value);
  };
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
    const eq = body.indexOf("=");
    const longName = eq === -1 ? body : body.slice(0, eq);
    if (body.length > 1 && (valued(longName) || (spec.known ?? []).includes(longName) || (spec.query ?? []).includes(longName))) {
      flags.add(longName);
      if (valued(longName)) record(longName, eq === -1 ? args[++i] : body.slice(eq + 1));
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
  return { operands, written, flags, options };
}

function cryptoWrites(words: string[], dir: string): string[] {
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
  const spec = CRYPTO[verb];
  if (!spec || spec.mode === "never") return [];
  const args = words.slice(at + 1);
  const clean = (target: string) => target.replace(/^~(?=$|\/)/, os.homedir());
  const usable = (target: string | undefined): target is string =>
    target !== undefined && target !== "" && target !== "-" && target !== "/dev/null" && target !== "/dev/stdout" && !/[$`*]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);
  const finish = (targets: (string | undefined)[]) =>
    [...new Set(targets.filter(usable).map((target) => path.resolve(dir, clean(target))))];
  const { operands, written, flags, options } = scanCrypto(args, spec);
  const option = (...names: string[]) => names.flatMap((name) => options.get(name) ?? []).at(-1);
  const has = (...names: string[]) => names.some((name) => flags.has(name));
  if ((spec.query ?? []).some((name) => flags.has(name))) return [];
  const stripExt = (file: string, exts: string[]) => {
    for (const ext of exts) if (file.toLowerCase().endsWith(ext)) return file.slice(0, -ext.length);
    return undefined;
  };
  switch (spec.mode) {
    case "option":
      return finish(written);
    case "gpg": {
      if (written.length) return finish(written);
      const armor = has("a", "armor");
      const file = operands.find((word) => word !== "-");
      if (has("encrypt-files")) return finish(operands.filter((word) => word !== "-").map((word) => word + (armor ? ".asc" : ".gpg")));
      if (has("decrypt-files")) return finish(operands.filter((word) => word !== "-").map((word) => stripExt(word, [".gpg", ".asc", ".pgp"]) ?? `${word}.out`));
      if (has("e", "encrypt", "c", "symmetric", "s", "sign")) return file ? finish([file + (armor ? ".asc" : ".gpg")]) : [];
      if (has("b", "detach-sign")) return file ? finish([file + (armor ? ".asc" : ".sig")]) : [];
      if (has("clearsign", "clear-sign")) return file ? finish([`${file}.asc`]) : [];
      if (has("dearmor")) return file ? finish([stripExt(file, [".asc"]) ?? `${file}.gpg`]) : [];
      if (has("enarmor")) return file ? finish([`${file}.asc`]) : [];
      if (has("import", "recv-keys", "receive-keys", "gen-key", "full-gen-key", "quick-gen-key", "sign-key", "quick-sign-key", "edit-key", "delete-key", "delete-keys", "delete-secret-key", "delete-secret-keys", "quick-add-uid", "quick-revoke-uid", "quick-set-expire", "quick-add-key", "quick-add-adsk", "quick-revoke-sig", "quick-set-primary-uid", "update-trustdb")) {
        return finish([option("keyring"), option("homedir")]);
      }
      return [];
    }
    case "openssl": {
      const sub = operands[0];
      if (!sub || ["version", "help", "list", "commands", "ciphers", "verify", "passwd", "s_client", "s_server", "speed", "engine", "prime", "errstr", "fipsinstall", "info", "version", "help", "list", "commands", "ciphers"].includes(sub)) return [];
      if (has("noout") && (!written.length || !["ecparam", "dhparam", "dsaparam"].includes(sub))) return [];
      if (sub === "x509" && has("CAcreateserial") && !option("CAserial")) {
        const ca = option("CA");
        const serial = ca ? ca.replace(/\.[^/.]+$/, ".srl") : undefined;
        return finish([...written, serial]);
      }
      if (sub === "ca" && has("revoke", "updatedb") && !written.length) return [];
      return finish(written);
    }
    case "sshkeygen": {
      const file = option("f");
      if (has("Y")) {
        if (option("Y") !== "sign") return [];
        return finish(operands.filter((word) => word !== "-").map((word) => `${word}.sig`));
      }
      if (option("s")) return finish(operands.map((word) => `${stripExt(word, [".pub"]) ?? word}-cert.pub`));
      if (has("k")) return finish([file]);
      if (has("G", "T")) return finish([operands[0]]);
      if (has("R", "H")) return finish([file]);
      if (has("p")) return finish([file]);
      if (has("c")) return finish([file ? (file.endsWith(".pub") ? file : `${file}.pub`) : undefined]);
      if (has("A")) return [];
      return file ? finish([file, `${file}.pub`]) : [];
    }
    case "minisign": {
      if (has("G")) return finish([option("p") ?? "minisign.pub", option("s")]);
      if (has("S")) return finish([option("x") ?? (option("m") ? `${option("m")}.minisig` : undefined)]);
      if (has("R")) return finish([option("p") ?? "minisign.pub"]);
      if (has("C")) return finish([option("x") ?? (option("m") ? `${option("m")}.minisig` : undefined)]);
      return [];
    }
    case "signify": {
      if (has("G")) return finish([option("p"), option("s")]);
      if (has("S")) return finish([option("x") ?? (option("m") ? `${option("m")}.sig` : undefined)]);
      return [];
    }
    case "sq": {
      const sub = operands[0];
      if (!sub || ["verify", "list", "inspect", "dump", "packet", "help", "version"].includes(sub)) return [];
      if (sub === "key" || sub === "cert") {
        const action = operands[1];
        if (!["generate", "export", "import", "revoke", "expire", "password", "adopt", "attest", "link", "unlink", "delete", "merge", "split", "join", "extract", "strip", "minimize", "canonicalize", "dearmor", "enarmor"].includes(action ?? "")) return [];
        return finish(written);
      }
      if (["encrypt", "decrypt", "sign"].includes(sub)) return finish(written);
      return [];
    }
    case "cosign": {
      const sub = operands[0];
      if (!sub || ["verify-blob", "verify", "verify-attestation", "triangulate", "version", "help", "login", "logout", "clean", "copy", "attach", "dockerfile", "env", "initialize", "policy", "tree", "upload", "sign", "attest"].includes(sub)) return [];
      if (sub === "generate-key-pair") {
        const prefix = option("output-key-prefix");
        return prefix ? finish([`${prefix}.key`, `${prefix}.pub`]) : [];
      }
      if (sub === "save") return finish([option("d", "dir")]);
      if (["sign-blob", "attest-blob", "public-key", "download"].includes(sub)) return finish(written);
      return [];
    }
    case "step": {
      if (written.length && operands[0] === "crypto" && operands[1] === "sign") return finish(written);
      if (operands[0] === "crypto" && operands[1] === "keypair") return finish([operands[2], operands[3]]);
      if (operands[0] === "certificate" && operands[1] === "create") return finish([operands[3], operands[4]]);
      if (operands[0] === "certificate" && operands[1] === "sign") return finish([operands[3]]);
      if (operands[0] === "certificate" && operands[1] === "renew") return finish([operands[2], operands[3]]);
      if (operands[0] === "ca" && operands[1] === "certificate") return finish([operands[3], operands[4]]);
      return [];
    }
    case "mkcert": {
      if (written.length) return finish(written);
      if (has("install", "uninstall")) return [];
      const hosts = operands.filter((word) => word !== "-");
      if (!hosts.length) return [];
      const first = hosts[0]!.replace(/^\*\./, "_wildcard_.").replace(/[^A-Za-z0-9._-]/g, "_");
      const suffix = hosts.length > 1 ? `+${hosts.length - 1}` : "";
      if (has("pkcs12")) return finish([`${first}${suffix}.p12`]);
      return finish([`${first}${suffix}.pem`, `${first}${suffix}-key.pem`]);
    }
    case "cfssljson": {
      const prefix = option("bare");
      return prefix ? finish([`${prefix}.pem`, `${prefix}-key.pem`, `${prefix}.csr`]) : [];
    }
    case "certstrap": {
      const sub = operands[0];
      const depot = option("depot-path") ?? "out";
      if (sub === "init") {
        const name = option("common-name") ?? operands[1];
        return name ? finish([path.join(depot, `${name}.crt`), path.join(depot, `${name}.key`), path.join(depot, `${name}.csr`)]) : [];
      }
      if (sub === "request-cert") {
        const name = (option("domain") ?? option("common-name") ?? operands[1])?.split(",")[0];
        return name ? finish([path.join(depot, `${name}.key`), path.join(depot, `${name}.csr`)]) : [];
      }
      if (sub === "sign") return operands[1] ? finish([path.join(depot, `${operands[1]}.crt`)]) : [];
      if (sub === "pkcs12") return operands[1] ? finish([path.join(depot, `${operands[1]}.p12`)]) : [];
      return [];
    }
    case "keytool": {
      if (has("list", "printcert", "printcertreq", "printcrl", "showinfo")) return [];
      if (has("exportcert", "export")) return finish([option("file")]);
      if (has("certreq")) return finish([option("file")]);
      if (has("importkeystore")) return finish([option("destkeystore")]);
      if (has("genkeypair", "genseckey", "genkey", "importcert", "import", "delete", "storepasswd", "keypasswd", "changealias", "selfcert", "gencert", "gencrl", "importpass")) {
        return finish([option("keystore"), option("destkeystore")]);
      }
      return [];
    }
    case "jarsigner":
      return finish(written.length ? written : [operands[0]]);
    case "apksigner": {
      const sub = operands[0];
      if (sub !== "sign") return [];
      if (written.length) return finish(written);
      return finish([option("in") ?? operands[1]]);
    }
    case "zipalign":
      return finish([operands.at(-1)]);
    case "codesign":
      return finish(operands);
    case "osslsigncode": {
      const sub = operands[0];
      if (!sub || sub === "verify") return [];
      if (["sign", "extract-signature", "attach-signature", "remove-signature", "add"].includes(sub)) return finish(written);
      return [];
    }
    case "rpmsign":
      return finish(operands);
    case "dpkgsig":
      return finish(operands);
    case "sops": {
      if (written.length) return finish(written);
      const sub = operands[0];
      if (["set", "unset", "updatekeys", "edit"].includes(sub ?? "")) return finish([operands[1]]);
      if (has("i", "in-place", "r", "rotate")) return finish([operands[0]]);
      if (has("e", "encrypt", "d", "decrypt")) return [];
      return finish([operands[0]]);
    }
    case "ansiblevault": {
      const sub = operands[0];
      if (!sub || sub === "view") return [];
      if (written.length) return finish(written);
      if (["encrypt", "decrypt", "rekey", "create", "edit"].includes(sub)) return finish(operands.slice(1));
      return [];
    }
    case "ccrypt": {
      if (has("c", "cat")) return [];
      const suffix = option("S", "suffix") ?? ".cpt";
      const decrypt = has("d", "decrypt") || verb === "ccdecrypt";
      const files = operands.filter((word) => word !== "-");
      return finish(files.map((word) => decrypt ? (stripExt(word, [suffix]) ?? word) : word + suffix));
    }
    case "mcrypt": {
      if (has("stdout")) return [];
      const decrypt = has("d", "decrypt") || verb === "mdecrypt";
      const files = operands.filter((word) => word !== "-");
      return finish(files.map((word) => decrypt ? (stripExt(word, [".nc"]) ?? word) : `${word}.nc`));
    }
    case "aescrypt": {
      if (written.length) return finish(written);
      const file = operands.find((word) => word !== "-");
      if (!file) return [];
      return finish([has("d") ? (stripExt(file, [".aes"]) ?? file) : `${file}.aes`]);
    }
    case "certbot": {
      const sub = operands[0];
      if (!sub || sub === "certificates") return [];
      if (written.length) return finish(written);
      const configDir = option("config-dir");
      if (["revoke", "delete"].includes(sub)) return finish([configDir]);
      if (["certonly", "run", "renew"].includes(sub) && configDir) {
        const name = option("cert-name") ?? option("d", "domains", "domain")?.split(",")[0];
        return name ? finish([path.join(configDir, "live", name)]) : finish([configDir]);
      }
      return [];
    }
    case "htpasswd":
      return finish([operands[0]]);
    case "openvpn": {
      if (has("genkey") || operands.includes("genkey")) {
        const atSecret = operands.indexOf("secret");
        return finish([option("secret") ?? (atSecret !== -1 ? operands[atSecret + 1] : operands.at(-1))]);
      }
      return finish(written);
    }
    case "gitcrypt":
      return operands[0] === "export-key" ? finish([operands[1]]) : [];
    case "security": {
      const sub = operands[0];
      if (sub === "create-keychain") return finish([operands[1]]);
      if (sub === "export") return finish(written);
      if (sub === "import") return finish([option("k")]);
      return [];
    }
    case "certutil": {
      if (has("encode", "decode")) return finish([operands[1]]);
      if (written.length) return finish(written);
      if (has("S", "A", "D", "M", "G", "N", "merge", "upgrade-merge")) {
        const db = option("d")?.replace(/^(?:sql|dbm):/, "");
        return finish([db]);
      }
      return [];
    }
    case "pk12util": {
      if (written.length) return finish(written);
      if (option("i")) return finish([option("d")?.replace(/^(?:sql|dbm):/, "")]);
      return [];
    }
    case "bw":
      return operands[0] === "export" ? finish(written) : [];
    case "op":
      return operands[0] === "document" && operands[1] === "get" ? finish(written) : [];
    case "cryptsetup": {
      const sub = operands[0];
      if (!sub || ["open", "close", "status", "isLuks", "benchmark", "luksDump", "luksUUID", "luksSuspend", "luksResume", "token"].includes(sub)) return [];
      if (sub === "luksHeaderBackup") return finish([option("header-backup-file") ?? operands[2]]);
      if (["luksFormat", "luksAddKey", "luksRemoveKey", "luksChangeKey", "luksErase", "luksKillSlot", "reencrypt", "repair", "convert", "luksHeaderRestore", "resize"].includes(sub)) {
        return finish([option("header") ?? operands[1]]);
      }
      return [];
    }
    case "veracrypt": {
      if (has("create", "c") || operands.includes("create")) return finish([operands.find((word) => word !== "create")]);
      if (has("backup-headers", "restore-headers", "change-password", "change-keyfiles", "change-pim", "change-hash", "change-encryption", "change-filesystem", "change-volume-type", "change-random-source", "change-protect-hidden")) {
        return finish([operands[0]]);
      }
      return [];
    }
    case "gocryptfs": {
      if (has("init", "passwd")) {
        const cipher = operands[0];
        return cipher ? finish([path.join(cipher, "gocryptfs.conf")]) : [];
      }
      return [];
    }
    case "tomb": {
      const sub = operands[0];
      if (["create", "forge", "lock", "resize", "passwd", "setkey", "engrave"].includes(sub ?? "")) return finish([operands[1]]);
      return [];
    }
    default:
      return [];
  }
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an encryption, signing, key or certificate tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...cryptoWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
