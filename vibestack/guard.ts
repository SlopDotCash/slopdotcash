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

/** One cryptographic tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface CryptoScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** How one cryptographic tool spells the options that take a value, so a setting is never mistaken for a file it writes. */
interface CryptoSpec {
  /** Long option names (without dashes) that take the next word, or `=value`, as their value. */
  values?: string[];
  /** Short option letters that take the rest of their word, or the next word, as their value. */
  short?: string;
  /** The tool spells long options with one dash too: `openssl -out gen/key.pem`, `keytool -keystore gen/ks`, `mkcert -cert-file gen/c.pem`. */
  singleDash?: boolean;
  /** Where the tool writes, from its scan; empty when it only reads, prints, or writes somewhere unnameable. */
  writes: (scan: CryptoScan, args: string[]) => string[];
}

/**
 * Scan a cryptographic tool's arguments past its settings' values, so `gpg -r alice -e gen/secret.txt`,
 * `openssl req -newkey rsa:2048 -keyout gen/key.pem -out gen/csr.pem` and `age -r age1… -o gen/out.age in.txt`
 * write only what they name: `--output=gen/x`, `--output gen/x` and `-ogen/x` all name the same setting,
 * and `--` ends the options.
 */
function cryptoScan(args: string[], spec: CryptoSpec): CryptoScan {
  const values = new Set(spec.values ?? []), short = spec.short ?? "";
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-") || /^-\d/.test(word)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || spec.singleDash) {
      const body = word.slice(word.startsWith("--") ? 2 : 1);
      const eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const takes = values.has(name) || (name.length === 1 && short.includes(name));
      if (eq !== -1) record(name, body.slice(eq + 1));
      else if (takes && args[at + 1] !== undefined) record(name, args[++at]!);
      else if (takes) record(name, "");
      else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      if (!short.includes(letter)) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else if (args[at + 1] !== undefined) record(letter, args[++at]!);
      else record(letter, "");
      break;
    }
  }
  return { operands, options, flags };
}

/** A segment's command with a delegating runner taken off its front: `pnpm exec cosign`, `uv run sops`, `bundle exec …`. A package script (`pnpm run sign`) is not a cryptographic tool and stays as it is. */
function cryptoCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bunx)$/.test(verb)) {
      let next = at + 1;
      for (; words[next]?.startsWith("-"); next++) if (RUNNER_VALUES.has(words[next]!)) next++;
      if (/^(?:exec|dlx|x)$/.test(words[next] ?? "")) { at = next + 1; continue; }
      if (/^(?:npx|pnpx|bunx|yarn)$/.test(verb) && words[next] !== undefined && !/^(?:run|run-script)$/.test(words[next]!)) { at = next; continue; }
      break;
    }
    if (verb === "bun" && words[at + 1] === "x") { at += 2; continue; }
    if (/^(?:uv|pipx|poetry|hatch)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (verb === "uvx") {
      at++;
      const values = new Set(["--from", "--with", "--python", "--package"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** The last value an option was given, under any of its spellings. */
const cryptoOption = ({ options }: CryptoScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean).at(-1);

/** Whether the scan carries any of these flags or valued options. */
const cryptoHas = ({ options, flags }: CryptoScan, ...names: string[]) => names.some((name) => flags.has(name) || options.has(name));

/** A file name a cryptographic tool can be said to write: not stdout, a device, a URL, or a name only the shell can resolve. */
const cryptoTarget = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && target !== "/dev/null" && target !== "/dev/stdout"
  && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

/** The usable targets among these, in order, each once. */
const cryptoTargets = (targets: (string | undefined)[]) => [...new Set(targets.filter(cryptoTarget))];

/** The named output option, under any of its spellings: `-o`, `--output`, `-out`. */
const cryptoNamed = (scan: CryptoScan, ...names: string[]) => [cryptoOption(scan, ...names)];

/** A derived name beside its input: `gen/secret.txt` and `.gpg` are `gen/secret.txt.gpg`. */
const cryptoDerived = (file: string, suffix: string) => (cryptoTarget(file) ? `${file}${suffix}` : undefined);

/** The name a decryption derives: `gen/secret.txt.gpg` is `gen/secret.txt`, a name with no such suffix gains `.out`. */
const cryptoStripped = (file: string) =>
  cryptoTarget(file) ? (/\.(?:gpg|pgp|asc)$/i.test(file) ? file.replace(/\.(?:gpg|pgp|asc)$/i, "") : `${file}.out`) : undefined;

/**
 * The cryptographic tools: each tool's settings that take a value, and where it writes — its named output,
 * the file it rewrites in place, or the name it derives from its input. A form that only reads (verify, list,
 * fingerprint), prints to stdout, or keeps its result in a keyring or home directory the command does not name
 * writes nothing the guard can name.
 */
const CRYPTO_TOOLS: Record<string, CryptoSpec> = {
  // GnuPG: encrypting, signing and armouring derive a name beside each operand; decrypting and exporting print
  // unless `-o` names a file, and a bare encrypted operand decrypts to the name it derives.
  ...Object.fromEntries(["gpg", "gpg2"].map((name): [string, CryptoSpec] => [name, {
    values: ["output", "recipient", "local-user", "homedir", "keyring", "secret-keyring", "primary-keyring", "trustdb-name", "options", "passphrase", "passphrase-file", "passphrase-fd", "pinentry-mode", "digest-algo", "cipher-algo", "compress-algo", "s2k-mode", "s2k-digest-algo", "s2k-cipher-algo", "s2k-count", "comment", "charset", "encrypt-to", "default-key", "default-recipient", "sender", "keyserver", "export-options", "import-options", "list-options", "verify-options", "cert-digest-algo", "personal-digest-preferences", "personal-cipher-preferences", "personal-compress-preferences", "default-preference-list", "notation-data", "cert-notation", "sig-notation", "set-notation", "attribute-file", "status-fd", "logger-fd", "command-fd", "output-dir", "log-file", "debug-level", "tofu-policy", "group", "keyid-format", "display-charset", "agent-program", "dirmngr-program", "override-session-key", "session-key", "compliance", "keyserver-options", "auto-key-locate", "trust-model", "set-filesize", "max-output", "input-size-hint", "reader-port", "card-timeout", "request-origin", "faked-system-time", "default-sig-expire", "default-key-expire", "sig-keyserver-url", "sig-policy-url", "cert-policy-url", "photo-viewer", "exec-path", "exec-charset", "gnupghome", "quick-add-uid", "quick-set-expire", "quick-set-primary-uid", "quick-revoke-uid", "quick-add-key"],
    short: "oruNz",
    writes: (scan) => {
      if (cryptoHas(scan, "version", "help", "list-keys", "list-public-keys", "list-secret-keys", "list-packets", "list-sigs", "list-signatures", "show-keys", "check-signatures", "verify", "fingerprint", "card-status", "K", "k")) return [];
      const named = cryptoOption(scan, "o", "output");
      if (named) return [named];
      const armoured = cryptoHas(scan, "a", "armor");
      const suffix = armoured ? ".asc" : ".gpg";
      const dir = cryptoOption(scan, "output-dir");
      const beside = (file: string, derived: string | undefined) =>
        derived === undefined ? undefined : dir ? path.join(dir, path.basename(derived)) : derived;
      if (cryptoHas(scan, "b", "detach-sign")) return scan.operands.map((file) => beside(file, cryptoDerived(file, armoured ? ".asc" : ".sig")));
      if (cryptoHas(scan, "clearsign")) return scan.operands.map((file) => beside(file, cryptoDerived(file, ".asc")));
      if (cryptoHas(scan, "e", "encrypt", "c", "symmetric", "s", "sign", "store", "encrypt-files", "sign-files", "symmetric-files"))
        return scan.operands.map((file) => beside(file, cryptoDerived(file, suffix)));
      if (cryptoHas(scan, "enarmor")) return scan.operands.map((file) => beside(file, cryptoDerived(file, ".asc")));
      if (cryptoHas(scan, "dearmor")) return scan.operands.map((file) => beside(file, cryptoStripped(file)));
      if (cryptoHas(scan, "d", "decrypt", "decrypt-files"))
        return cryptoHas(scan, "multifile", "decrypt-files") ? scan.operands.map((file) => beside(file, cryptoStripped(file))) : [];
      if (cryptoHas(scan, "import", "recv-keys", "fetch-keys", "refresh-keys", "search-keys", "locate-keys", "locate-external-keys", "gen-key", "full-gen-key", "quick-gen-key", "quick-add-key", "quick-add-uid", "edit-key", "sign-key", "lsign-key", "quick-sign-key", "quick-lsign-key", "delete-key", "delete-secret-key", "delete-secret-and-public-key", "change-pin", "passwd", "export", "export-secret-keys", "export-secret-subkeys", "export-ssh-key", "send-keys"))
        return [];
      // No mode named: an encrypted operand decrypts to the name it derives, anything else is read as a key.
      return scan.operands.filter((file) => /\.(?:gpg|pgp|asc)$/i.test(file)).map((file) => beside(file, cryptoStripped(file)));
    },
  }])),
  // OpenSSL: one dash, and the subcommand says which named outputs are files it writes; the rest print.
  openssl: {
    singleDash: true,
    values: ["out", "keyout", "in", "key", "cert", "CA", "CAkey", "CAfile", "CApath", "CAserial", "CRLfile", "config", "pass", "passin", "passout", "name", "extensions", "extfile", "days", "newkey", "subj", "serial", "signature", "signkey", "verify", "digest", "md", "K", "iv", "S", "iter", "provider", "provider-path", "propquery", "engine", "writerand", "keylogfile", "sess_out", "sess_in", "resp_out", "req_out", "reqin", "signer", "recip", "inkey", "certfile", "keyfile", "inform", "outform", "keyform", "certform", "nameopt", "certopt", "startdate", "enddate", "checkend", "purpose", "policy", "spkac", "challenge", "untrusted", "trusted", "CRL", "reqexts", "addext", "copy_extensions", "mac", "macopt", "sigopt", "verifyopt", "hmac", "pkeyopt", "peerkey", "sigfile", "algorithm", "bits", "connect", "proxy", "bind", "cipher", "ciphersuites", "curves", "sigalgs", "client_sigalgs", "groups", "alpn", "servername", "psk", "psk_identity", "srp_user", "srp_password", "verify_hostname", "verify_email", "verify_ip", "verify_name", "attime", "auth_level", "host", "port", "path", "url", "issuer", "rsigner", "rkey", "ndays", "nrequest", "timeout", "index", "queryfile", "token_in", "token_out", "data", "section", "chain", "crl", "ess_cert_id_alg", "rand", "keylen", "saltlen", "scrypt_N", "scrypt_r", "scrypt_p", "paramfile", "genparam", "setalias", "setserial", "next_serial", "crl_reason", "crl_compromise", "crl_CA_compromise", "crl_lastupdate", "crl_nextupdate", "crlexts", "verify_depth", "provider-path"],
    writes: (scan) => {
      const sub = scan.operands[0] ?? "";
      if (/^(?:verify|version|help|list|commands|prime|passwd|speed|engine|asn1parse|errstr|nseq|info|fipsinstall|kdf|mac|storeutl)$/.test(sub)) return [];
      const out = cryptoOption(scan, "out", "keyout", "resp_out", "req_out", "sess_out", "keylogfile", "writerand");
      const writes: (string | undefined)[] = [];
      if (/^(?:genrsa|genpkey|genec|ecparam|gendsa|dsaparam|dhparam|req|x509|ca|crl|pkcs12|pkcs8|pkcs7|cms|smime|ts|ocsp|rand|dgst|pkeyutl|rsautl|enc|base64|pkey|rsa|ec|dsa|s_client|s_server|spkac|srp|pkeyparam|genpkey)$/.test(sub)) {
        writes.push(cryptoOption(scan, "out"), cryptoOption(scan, "keyout"), cryptoOption(scan, "resp_out"), cryptoOption(scan, "req_out"), cryptoOption(scan, "sess_out"), cryptoOption(scan, "keylogfile"), cryptoOption(scan, "writerand"));
      } else if (out) writes.push(out);
      if (cryptoHas(scan, "CAcreateserial")) {
        const ca = cryptoOption(scan, "CA");
        if (ca && cryptoTarget(ca)) writes.push(/\.[^./]+$/.test(ca) ? ca.replace(/\.[^./]+$/, ".srl") : `${ca}.srl`);
      }
      return writes;
    },
  },
  // age and rage print unless `-o` names a file; their key generators do the same.
  ...Object.fromEntries(["age", "rage"].map((name): [string, CryptoSpec] => [name, {
    values: ["output", "recipient", "recipients-file", "identity", "plugin"],
    short: "orRij",
    writes: (scan) => cryptoHas(scan, "h", "help", "version") ? [] : cryptoNamed(scan, "o", "output"),
  }])),
  ...Object.fromEntries(["age-keygen", "rage-keygen"].map((name): [string, CryptoSpec] => [name, {
    values: ["output"],
    short: "o",
    writes: (scan) => cryptoHas(scan, "y", "h", "help", "version") ? [] : cryptoNamed(scan, "o", "output"),
  }])),
  // minisign: signing derives `.minisig` beside each operand or writes the named signature; generating writes
  // the named secret key and the public key (`minisign.pub` where it runs, unless `-p` names it).
  minisign: {
    values: [],
    short: "spxtcmP",
    writes: (scan) => {
      if (cryptoHas(scan, "V")) return [];
      if (cryptoHas(scan, "G")) return [cryptoOption(scan, "s"), cryptoOption(scan, "p") ?? "minisign.pub"];
      if (cryptoHas(scan, "R")) return [cryptoOption(scan, "p") ?? "minisign.pub"];
      if (cryptoHas(scan, "C")) return [cryptoOption(scan, "s")];
      if (cryptoHas(scan, "S")) {
        const sig = cryptoOption(scan, "x");
        if (sig) return [sig];
        const message = cryptoOption(scan, "m");
        const files = message ? [message] : scan.operands;
        return files.map((file) => cryptoDerived(file, ".minisig"));
      }
      return [];
    },
  },
  // signify: generating writes both named keys; signing writes the named signature or one derived from the message.
  signify: {
    values: [],
    short: "psmx",
    writes: (scan) => {
      if (cryptoHas(scan, "V", "C")) return [];
      if (cryptoHas(scan, "G")) return [cryptoOption(scan, "p"), cryptoOption(scan, "s")];
      if (cryptoHas(scan, "S")) return [cryptoOption(scan, "x") ?? cryptoDerived(cryptoOption(scan, "m") ?? "", ".sig")];
      return [];
    },
  },
  // sops prints unless `--output` names a file; `-i` and the editing subcommands rewrite their operand.
  sops: {
    values: ["output", "age", "pgp", "kms", "azure-kv", "gcp-kms", "hc-vault-transit", "input-type", "output-type", "config", "filename-override", "shamir-secret-sharing-threshold", "unencrypted-suffix", "encrypted-suffix", "unencrypted-regex", "encrypted-regex", "indent"],
    short: "",
    writes: (scan) => {
      const named = cryptoOption(scan, "output");
      if (named) return [named];
      if (cryptoHas(scan, "i", "in-place")) return scan.operands;
      const sub = scan.operands[0] ?? "";
      if (/^(?:set|unset|updatekeys)$/.test(sub)) return scan.operands.slice(1, 2);
      return [];
    },
  },
  // mkcert: one dash, and the certificate and key derive from the first domain unless named; `-pkcs12` a bundle.
  mkcert: {
    singleDash: true,
    values: ["cert-file", "key-file", "p12-file"],
    writes: (scan) => {
      if (cryptoHas(scan, "install", "uninstall", "CAROOT", "help", "h")) return [];
      const first = scan.operands[0];
      if (!first && !cryptoOption(scan, "cert-file", "key-file", "p12-file")) return [];
      const stem = first ? `${first.replace(/^\*\./, "_wildcard.")}${scan.operands.length > 1 ? `+${scan.operands.length - 1}` : ""}` : undefined;
      if (cryptoHas(scan, "pkcs12")) return [cryptoOption(scan, "p12-file") ?? (stem ? `${stem}.p12` : undefined)];
      return [cryptoOption(scan, "cert-file") ?? (stem ? `${stem}.pem` : undefined),
        cryptoOption(scan, "key-file") ?? (stem ? `${stem}-key.pem` : undefined)];
    },
  },
  // ssh-keygen: generating writes the named key and its `.pub` (`-q` only quiets it); signing a public key
  // derives `-cert.pub`; hashing or removing a known-hosts entry rewrites that file and leaves its `.old` backup.
  "ssh-keygen": {
    values: [],
    short: "tfbNPCInVzsaOM",
    writes: (scan) => {
      const file = cryptoOption(scan, "f");
      if (cryptoHas(scan, "y", "e", "l", "L", "F", "r", "B", "A") && !cryptoHas(scan, "R", "H", "s")) return [];
      if (cryptoHas(scan, "R", "H")) return file ? [file, `${file}.old`] : [];
      if (cryptoHas(scan, "s")) return scan.operands.map((operand) => operand.replace(/\.pub$/, "-cert.pub") === operand ? `${operand}-cert.pub` : operand.replace(/\.pub$/, "-cert.pub"));
      if (cryptoHas(scan, "p", "c", "U")) return file ? [file] : [];
      if (cryptoHas(scan, "M")) return cryptoOption(scan, "M") === "generate" && file ? [file] : [];
      if (cryptoHas(scan, "K")) return [];
      return file ? [file, `${file}.pub`] : [];
    },
  },
  // keytool: one dash; the keystore is rewritten by the commands that change it, exports write the named file.
  keytool: {
    singleDash: true,
    values: ["keystore", "file", "infile", "outfile", "destkeystore", "srckeystore", "alias", "storepass", "keypass", "dname", "keyalg", "keysize", "validity", "storetype", "srcstoretype", "deststoretype", "ext", "sigalg", "startdate", "srcalias", "destalias", "srcstorepass", "deststorepass", "destkeypass", "srckeypass", "groupname", "providername", "providerclass", "providerarg", "providerpath", "new", "id", "signer", "signerkeypass", "signerkeystore", "signerstorepass", "signerstoretype"],
    writes: (scan) => {
      if (cryptoHas(scan, "list", "printcert", "printcertreq", "printcrl", "help")) return [];
      const writes: (string | undefined)[] = [];
      if (cryptoHas(scan, "genkeypair", "genkey", "genseckey", "importcert", "import", "delete", "changealias", "keypasswd", "storepasswd", "importpass", "gencert", "genCRL"))
        writes.push(cryptoOption(scan, "keystore"));
      if (cryptoHas(scan, "importkeystore")) writes.push(cryptoOption(scan, "destkeystore"));
      if (cryptoHas(scan, "exportcert", "export", "certreq", "genCRL")) writes.push(cryptoOption(scan, "file"));
      if (cryptoHas(scan, "gencert")) writes.push(cryptoOption(scan, "outfile"));
      return writes;
    },
  },
  // jarsigner signs its jar in place, or writes the named signed jar; verifying only reads.
  jarsigner: {
    singleDash: true,
    values: ["keystore", "storepass", "keypass", "sigfile", "signedjar", "digestalg", "sigalg", "tsa", "tsacert", "certchain", "providername", "providerclass", "providerarg", "providerpath", "timestamper", "tsapolicyid", "tsadigestalg"],
    writes: (scan) => cryptoHas(scan, "verify") ? [] : [cryptoOption(scan, "signedjar") ?? scan.operands[0]],
  },
  // codesign signs its operands in place (or removes their signature); displaying and verifying only read,
  // and `--detach` names the detached signature file. `-v` is only verbosity: `codesign -v -s - gen/tool`
  // still signs, so it reads as verification only when no signing, removal or detach operation is present.
  codesign: {
    values: ["entitlements", "requirements", "identifier", "prefix", "detach", "options"],
    short: "s",
    writes: (scan) => {
      if (cryptoHas(scan, "d", "display", "verify", "h", "help")) return [];
      if (cryptoHas(scan, "v") && !cryptoHas(scan, "s", "sign", "remove-signature", "detach")) return [];
      const detach = cryptoOption(scan, "detach");
      return detach ? [detach] : scan.operands;
    },
  },
  // cosign: signing a blob writes only the signature, certificate or bundle it names; generating a key pair
  // writes the named prefix's `.key` and `.pub`.
  cosign: {
    values: ["output-signature", "output-certificate", "output-file", "bundle", "key", "cert", "output-key-prefix", "password", "fulcio-url", "rekor-url", "oidc-issuer", "oidc-client-id", "oidc-client-secret", "oidc-redirect-url", "identity-token", "signature", "certificate", "certificate-chain", "certificate-identity", "certificate-oidc-issuer", "annotations", "payload", "predicate", "type", "output", "attachment", "platform", "tag", "repository", "registry", "username", "keychain", "signing-config", "trusted-root", "timestamp-server-url", "timestamp-certificate-chain"],
    short: "a",
    writes: (scan) => {
      const sub = scan.operands[0] ?? "";
      if (/^(?:verify|verify-blob|verify-attestation|public-key|version|help|tree|triangulate|save|load|copy|dockerfile-release|generate|initialize|policy|trusted-root|signing-config)$/.test(sub)
        && sub !== "generate-key-pair") return [];
      if (sub === "generate-key-pair") {
        const prefix = cryptoOption(scan, "output-key-prefix");
        return prefix ? [`${prefix}.key`, `${prefix}.pub`] : [];
      }
      return [cryptoOption(scan, "output-signature"), cryptoOption(scan, "output-certificate"), cryptoOption(scan, "output-file"), cryptoOption(scan, "bundle")];
    },
  },
  // Sequoia's sq prints unless `--output` names a file; a detached signature may name its own file.
  sq: {
    values: ["output", "signature-file", "recipient", "for", "signer", "password-file", "cert", "cert-file", "key", "key-file", "name", "email", "userid", "expires", "expires-in", "creation-time", "cipher-suite", "profile", "own-key", "own-cert", "sender", "signer-file", "recipient-file", "for-file", "transport", "not-before", "not-after", "validity", "reason", "message", "output-file", "input", "input-file"],
    short: "o",
    writes: (scan) => scan.operands[0] === "verify" ? []
      : [cryptoOption(scan, "o", "output", "output-file"), scan.operands[0] === "sign" ? cryptoOption(scan, "signature-file") : undefined],
  },
  // step: the certificate and key are operands of the creating subcommands, as are a key pair's two files.
  step: {
    values: ["ca-url", "root", "provisioner", "password-file", "kty", "curve", "size", "not-after", "not-before", "san", "password", "provisioner-password-file", "token", "audience", "subject", "issuer", "kid", "x5c-cert", "x5c-key", "context", "profile", "template", "set", "set-file"],
    short: "",
    writes: (scan) => {
      const [a, b, ...rest] = scan.operands;
      if (a === "ca" && b === "certificate") return rest.slice(1, 3);
      if (a === "certificate" && (b === "create" || b === "sign")) return rest.slice(1, 3);
      if (a === "crypto" && b === "keypair") return rest.slice(0, 2);
      return [];
    },
  },
  // cfssljson writes the named prefix's certificate, key and request.
  cfssljson: {
    singleDash: true,
    values: ["bare", "f"],
    writes: (scan) => {
      const bare = cryptoOption(scan, "bare");
      return bare ? [`${bare}.pem`, `${bare}-key.pem`, `${bare}.csr`] : [];
    },
  },
  // certbot keeps certificates in its own tree unless the paths are named.
  certbot: {
    values: ["cert-path", "key-path", "fullchain-path", "chain-path", "config-dir", "work-dir", "logs-dir", "email", "domains", "domain", "server", "authenticator", "installer", "webroot-path", "webroot-map", "manual-auth-hook", "manual-cleanup-hook", "pre-hook", "post-hook", "deploy-hook", "renew-hook", "cert-name", "key-type", "elliptic-curve", "rsa-key-size", "preferred-challenges", "http-01-port", "https-port", "account"],
    short: "dmaiw",
    writes: (scan) => [cryptoOption(scan, "cert-path"), cryptoOption(scan, "key-path"), cryptoOption(scan, "fullchain-path"), cryptoOption(scan, "chain-path")],
  },
  // lego writes the first domain's certificate and key under its path's certificates directory.
  lego: {
    values: ["domains", "domain", "email", "path", "server", "key-type", "http.port", "http.webroot", "http.delayed-check", "tls.port", "dns", "dns.resolvers", "dns-timeout", "pfx.pass", "pfx.format", "ari-wait", "run-hook", "renew-hook", "renew-days", "preferred-chain", "kid", "hmac", "account", "user-agent", "cert.timeout", "cert.name", "cert.csr", "csr", "private-key"],
    short: "d",
    writes: (scan) => {
      const sub = scan.operands[0] ?? "";
      if (!/^(?:run|renew)$/.test(sub)) return [];
      const domain = (cryptoOption(scan, "domains", "domain", "d") ?? "").split(",")[0];
      if (!domain || !cryptoTarget(domain)) return [];
      const dir = path.join(cryptoOption(scan, "path") ?? ".lego", "certificates");
      return [path.join(dir, `${domain}.crt`), path.join(dir, `${domain}.key`)];
    },
  },
  // acme.sh installs a certificate to the files it names.
  "acme.sh": {
    values: ["key-file", "cert-file", "fullchain-file", "ca-file", "reloadcmd", "domain", "home", "config-home", "cert-home", "accountemail", "server", "dns", "webroot", "keylength", "days", "log", "log-level", "ca-bundle", "ca-path", "accountkey", "accountconf", "useragent", "listen-v4", "listen-v6", "httpport", "tlsport", "pre-hook", "post-hook", "renew-hook", "deploy-hook", "local-address", "challenge-alias", "domain-alias"],
    short: "d",
    writes: (scan) => cryptoHas(scan, "install-cert")
      ? [cryptoOption(scan, "key-file"), cryptoOption(scan, "cert-file"), cryptoOption(scan, "fullchain-file"), cryptoOption(scan, "ca-file")]
      : [],
  },
  // htpasswd rewrites its password file operand; `-n` prints the entry and `-v` only verifies.
  htpasswd: {
    values: [],
    short: "C",
    writes: (scan) => cryptoHas(scan, "n", "v", "h", "help") ? [] : scan.operands.slice(0, 1),
  },
};

/** The files a cryptographic tool in this segment writes: its named output, its in-place operand, or the name it derives. */
function cryptoWrites(words: string[]): string[] {
  const [verb, ...args] = cryptoCommand(words);
  const spec = verb !== undefined && Object.hasOwn(CRYPTO_TOOLS, verb) ? CRYPTO_TOOLS[verb]! : undefined;
  if (!spec) return [];
  if (args.some((arg) => arg === "--help" || arg === "-h" || arg === "--version" || arg === "-version" || arg === "version" && verb !== "openssl")) {
    // A help or version form writes nothing, except where the word is an operand the tool still acts on.
    if (verb !== "step" && verb !== "cosign" && verb !== "lego" && verb !== "certbot") return [];
  }
  return cryptoTargets(spec.writes(cryptoScan(args, spec), args));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a cryptographic tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...cryptoWrites(words)]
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
