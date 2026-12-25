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

/** One backup tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface BackupScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a backup tool's arguments past its settings' values, so `restic -r gen/repo backup gen/src`,
 * `borg extract --destination gen/restore gen/repo::daily` and `duplicity restore file://gen/backup gen/restore`
 * write only what they name: `--target=gen/x`, `--target gen/x` and `-rgen/repo` all name the same setting,
 * single-dash long options (`unison -prefer gen/src`, `duplicacy restore -r 3`) read that way too, and `--` ends
 * the options.
 */
function backupScan(args: string[], values: string[] = [], short = "", singleDash = false): BackupScan {
  const takes = new Set(values);
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || (singleDash && word.length > 2)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      if (eq !== -1) record(name, body.slice(eq + 1));
      else if ((takes.has(name) || (name.length === 1 && short.includes(name))) && args[at + 1] !== undefined) record(name, args[++at]!);
      else if (takes.has(name)) record(name, "");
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

/**
 * A segment's command with a delegating runner taken off its front, and a tool fetched by `go run` read as
 * the tool itself: `pnpm exec restic`, `uvx --from borgbackup borg`, `go run …/kopia`. A package script
 * (`pnpm run backup`) is not a backup tool.
 */
function backupCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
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
  if (rest[0] === "go" && rest[1] === "run" && rest[2] !== undefined) {
    return [path.basename(rest[2]).replace(/@.*$/, ""), ...rest.slice(3)];
  }
  return rest;
}

/** Every value an option was given, under any of its spellings. */
const backupNamed = ({ options }: BackupScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/** A file a backup tool can be said to write: not stdout, a device stream, a URL, or a name only the shell can resolve. */
const backupTarget = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && target !== "stdout" && target !== "/dev/null" && target !== "/dev/stdout"
  && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

/** The usable targets among these, in order, each once. */
const backupTargets = (targets: (string | undefined)[]) => [...new Set(targets.filter(backupTarget))];

/**
 * A repository or storage location on this machine, or undefined when it lives elsewhere: `gen/repo` and
 * `file://gen/repo` are local, while `s3:bucket/repo`, `sftp:user@host/repo`, `user@host:repo` and
 * `host::repo` are not files the guard can name.
 */
function backupLocal(location: string | undefined): string | undefined {
  if (location === undefined) return undefined;
  const local = location.replace(/^file:\/\//i, "");
  if (!backupTarget(local)) return undefined;
  if (/^(?:s3|gs|gcs|azure|swift|sftp|rest|rclone|b2|wasabi|dropbox|gcd|ftp|ssh|rsync|http|https|webdav|smb|nfs|socket):/i.test(local)) return undefined;
  if (/^[^/@:]+@[^/:]+:/.test(local) || local.includes("::")) return undefined;
  return local;
}

/** The subcommand after a tool's global options, and the arguments after it: `restic -r gen/repo backup …` backs up. */
function backupSub(args: string[], values: string[] = [], short = "", singleDash = false): [string, string[]] {
  const takes = new Set(values);
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--") || (singleDash && word.length > 2)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      if (eq === -1 && takes.has(body)) at++;
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => short.includes(letter));
    if (first !== -1 && first === letters.length - 1) at++;
  }
  return ["", []];
}

/** Whether a command only asks for help or a version, so it writes nothing however it is spelled. */
const backupAsking = (args: string[]) => /^(?:--help|--version|-help|-version)$/.test(args[0] ?? "") || args.some((word) => /^(?:--help|-help)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const backupDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/**
 * Restic: a named local repository that init, backup, forget, prune, unlock, migrate, repair, rebuild-index,
 * copy (into it) and key changes write; a restore target, a mount point, and generated completion or manual
 * files. Snapshots, ls, cat, dump, diff, stats and check read or print, a remote repository is not a local
 * file, and an unnamed repository may live anywhere, so none of those is guessed.
 */
function resticWrites(args: string[]): string[] {
  const values = ["repo", "repository-file", "from-repo", "from-repository-file", "password-file", "from-password-file", "password-command", "cache-dir", "option", "exclude", "exclude-file", "iexclude", "include", "iinclude", "files-from", "files-from-raw", "files-from-verbatim", "stdin-filename", "tag", "host", "time", "parent", "keep-last", "keep-hourly", "keep-daily", "keep-weekly", "keep-monthly", "keep-yearly", "keep-within", "keep-tag", "target", "path", "snapshot", "bash-completion", "zsh-completion", "fish-completion", "powershell-completion", "man", "key-hint", "limit-download", "limit-upload", "pack-size", "compression"];
  const [sub, rest] = backupSub(args, values, "roe");
  const scan = backupScan(rest, values, "roe");
  const repo = backupLocal(backupNamed(backupScan(args, values, "roe"), "repo", "r").at(-1));
  if (scan.flags.has("n")) return [];
  if (/^(?:init|backup|forget|prune|unlock|migrate|repair|rebuild-index|copy)$/.test(sub)) return backupTargets([repo]);
  if (sub === "key") {
    const [verb] = backupSub(rest, values, "roe");
    return /^(?:add|passwd|remove)$/.test(verb) ? backupTargets([repo]) : [];
  }
  if (sub === "restore") return backupTargets(backupNamed(scan, "target"));
  if (sub === "mount") return backupTargets([scan.operands[0]]);
  if (sub === "generate") return backupTargets(backupNamed(scan, "bash-completion", "zsh-completion", "fish-completion", "powershell-completion", "man"));
  return [];
}

/**
 * Borg and Attic: a named local repository that init, create, delete, prune, compact, recreate, rename,
 * transfer and import-tar write (a check only with `--repair`, a config only when it sets a value); an extract
 * destination (the current directory when unnamed), an exported tar or key file, and a mount point. Info,
 * list, diff and umount read or print, and a repository over ssh is not a local file.
 */
function borgWrites(args: string[]): string[] {
  const values = ["encryption", "compression", "exclude", "exclude-from", "pattern", "patterns-from", "strip-components", "destination", "output", "remote-path", "rsh", "umask", "lock-wait", "checkpoint-interval", "files-cache", "comment", "timestamp", "max-duration", "archive", "prefix", "keep-secondly", "keep-minutely", "keep-hourly", "keep-daily", "keep-weekly", "keep-monthly", "keep-yearly", "keep-within", "keep-last", "glob-archives", "match-archives", "sort-by", "first", "last", "key-file", "repository", "repo"];
  const [sub, rest] = backupSub(args, values, "CeakP");
  const scan = backupScan(rest, values, "CeakP");
  const repoOf = (spec: string | undefined) => backupLocal(spec?.split("::")[0]);
  if (scan.flags.has("n")) return [];
  if (/^(?:init|create|delete|prune|compact|recreate|rename|transfer|import-tar)$/.test(sub)) return backupTargets([repoOf(scan.operands[0])]);
  if (sub === "check") return scan.flags.has("repair") ? backupTargets([repoOf(scan.operands[0])]) : [];
  if (sub === "extract") return backupTargets([backupNamed(scan, "destination").at(-1) ?? "."]);
  if (sub === "export-tar" || sub === "export-key") return backupTargets([scan.operands[1]]);
  if (sub === "mount") return backupTargets([scan.operands[1]]);
  if (sub === "config") return scan.operands.length >= 3 ? backupTargets([repoOf(scan.operands[0])]) : [];
  if (sub === "key") {
    const [verb, more] = backupSub(rest, values, "CeakP");
    const inner = backupScan(more, values, "CeakP");
    if (verb === "export") return backupTargets([inner.operands[1]]);
    if (verb === "change-passphrase") return backupTargets([repoOf(inner.operands[0])]);
  }
  return [];
}

/**
 * Borgmatic: the destination an extract, a generated configuration or an exported key names, a mount point,
 * and a named local repository a create, prune, compact or delete writes. Everything else is driven by its
 * configuration file, whose repository the command does not name, so it is not guessed.
 */
function borgmaticWrites(args: string[]): string[] {
  const values = ["config", "destination", "archive", "repository", "mount-point", "encryption", "source-directory", "restore-path"];
  const [sub, rest] = backupSub(args, values);
  const scan = backupScan(rest, values);
  const repository = backupLocal(backupNamed(backupScan(args, values), "repository").at(-1));
  if (sub === "config") {
    const [verb, more] = backupSub(rest, values);
    return verb === "generate" ? backupTargets(backupNamed(backupScan(more, values), "destination")) : [];
  }
  if (sub === "extract") return backupTargets([backupNamed(scan, "destination").at(-1) ?? "."]);
  if (sub === "mount") return backupTargets(backupNamed(scan, "mount-point"));
  if (sub === "key") {
    const [verb, more] = backupSub(rest, values);
    return verb === "export" ? backupTargets(backupNamed(backupScan(more, values), "destination")) : [];
  }
  if (/^(?:create|prune|compact|delete)$/.test(sub)) return backupTargets([repository]);
  return [];
}

/**
 * Duplicity: a local target a backup writes and a cleanup or removal rewrites, and the destination a restore
 * writes whatever the target's backend. Verify, collection-status and list-current-files read; a remote
 * target is not a local file.
 */
function duplicityWrites(args: string[]): string[] {
  const values = ["archive-dir", "encrypt-key", "sign-key", "volsize", "name", "exclude", "include", "exclude-filelist", "include-filelist", "file-to-restore", "time", "restore-time", "tempdir", "gpg-options", "ssh-options", "s3-endpoint-url", "file-prefix", "num-retries", "max-blocksize", "timeout", "verbosity"];
  const scan = backupScan(args, values, "tv");
  const operands = [...scan.operands];
  if (operands[0] === "full-if-older-than") operands.splice(0, 2);
  const mode = /^(?:full|incremental|incr|restore|verify|collection-status|cleanup|remove-older-than|remove-all-but-n-full|remove-all-inc-of-but-n-full|list-current-files)$/.test(operands[0] ?? "")
    ? operands.shift()! : "backup";
  if (/^(?:verify|collection-status|list-current-files)$/.test(mode)) return [];
  if (mode === "restore") return backupTargets([operands[1]]);
  if (/^(?:cleanup|remove-older-than|remove-all-but-n-full|remove-all-inc-of-but-n-full)$/.test(mode)) {
    return backupTargets([backupLocal(operands.at(-1))]);
  }
  return backupTargets([backupLocal(operands[1])]);
}

/**
 * Kopia: a named local filesystem repository and configuration file its creation writes, a restore
 * destination, a mount point, and generated TLS certificate and key files. A snapshot create writes a
 * repository the command does not name, and a cloud repository is not a local file.
 */
function kopiaWrites(args: string[]): string[] {
  const values = ["config-file", "path", "bucket", "prefix", "endpoint", "region", "storage-class", "override-source", "override-hostname", "override-username", "tls-cert-file", "tls-key-file", "address", "password", "description", "parallel", "snapshot-id", "cache-directory", "max-cache-size", "min-snapshot-size"];
  const [sub, rest] = backupSub(args, values);
  const [verb, more] = backupSub(rest, values);
  const scan = backupScan(more, values);
  const config = backupNamed(backupScan(args, values), "config-file");
  if (sub === "repository" && verb === "create") {
    const backend = scan.operands[0];
    return backupTargets([...(backend === "filesystem" ? backupNamed(scan, "path") : []), ...config]);
  }
  if (sub === "repository" && verb === "connect") return backupTargets(config);
  if (sub === "snapshot" && verb === "restore") return backupTargets([scan.operands[1]]);
  if (sub === "mount") return backupTargets([backupScan(rest, values).operands[1]]);
  if (sub === "server" && verb === "start" && scan.flags.has("tls-generate-cert")) {
    return backupTargets(backupNamed(scan, "tls-cert-file", "tls-key-file"));
  }
  return [];
}

/**
 * Rustic: a named local repository that init, backup, forget, prune, repair and copy write, a restore
 * destination, and a mount point. Snapshots, ls, cat, dump, diff and check read or print.
 */
function rusticWrites(args: string[]): string[] {
  const values = ["repository", "profile", "password-file", "cache-dir", "exclude", "glob", "tag", "host", "label", "from-repo", "from-profile", "option", "config-file"];
  const [sub, rest] = backupSub(args, values, "rP");
  const scan = backupScan(rest, values, "rP");
  const repo = backupLocal(backupNamed(backupScan(args, values, "rP"), "repository", "r").at(-1));
  if (/^(?:init|backup|forget|prune|repair|copy)$/.test(sub)) return backupTargets([repo]);
  if (sub === "restore") return backupTargets([scan.operands[1]]);
  if (sub === "mount") return backupTargets([scan.operands[1]]);
  return [];
}

/**
 * Duplicacy: a local storage and the `.duplicacy` preferences directory init and add write, the preferences
 * set rewrites, and the files a restore writes in the current directory. A backup, check or prune writes a
 * storage named only in those preferences, so it is not guessed; copy names storages, not paths.
 */
function duplicacyWrites(args: string[]): string[] {
  const values = ["storage", "r", "t", "threads", "from", "to", "copy", "key", "value", "pref-dir", "repository", "chunk-size", "min-chunk-size", "max-chunk-size", "avg-chunk-size", "limit-rate", "exclude", "include", "pattern", "profile"];
  const [sub, rest] = backupSub(args, values, "rt", true);
  const scan = backupScan(rest, values, "rt", true);
  const prefs = backupNamed(scan, "pref-dir").at(-1) ?? ".duplicacy";
  if (sub === "init") return backupTargets([backupLocal(scan.operands[1]), prefs]);
  if (sub === "add") return backupTargets([backupLocal(scan.operands.at(-1)), prefs]);
  if (sub === "set") return backupTargets([prefs]);
  if (sub === "restore") return backupTargets(scan.operands.length ? scan.operands : ["."]);
  return [];
}

/**
 * Rdiff-backup, in both spellings: a local destination a backup writes, the destination a restore writes
 * whatever the backup's host, and a local backup a removal rewrites. Compare, list and verify read; a
 * destination over ssh (`host::path`) is not a local file.
 */
function rdiffWrites(args: string[]): string[] {
  const values = ["at", "older-than", "remove-older-than", "include", "exclude", "include-filelist", "exclude-filelist", "tempdir", "remote-schema", "ssh-compression", "verbosity", "terminal-verbosity"];
  const scan = backupScan(args, values, "rv");
  const [sub, ...operands] = scan.operands;
  if (sub === "backup") return backupTargets([backupLocal(operands[1])]);
  if (sub === "restore") return backupTargets([operands[1]]);
  if (sub === "remove") return backupTargets([backupLocal(operands.at(-1))]);
  if (/^(?:compare|list|verify|calculate|test)$/.test(sub ?? "")) return [];
  if (scan.flags.has("list-increments") || scan.flags.has("verify") || scan.flags.has("compare")) return [];
  if (backupNamed(scan, "remove-older-than").length) return backupTargets([backupLocal(scan.operands[0])]);
  if (backupNamed(scan, "r").length) return backupTargets([scan.operands[1]]);
  return backupTargets([backupLocal(scan.operands[1])]);
}

/**
 * Dar: the first slice a create, isolate, merge or repair writes (`gen/backup` becomes `gen/backup.1.dar`,
 * stdout when the archive is `-`), and the root an extract writes under. Test, list and diff read, and an
 * empty run writes nothing.
 */
function darWrites(args: string[]): string[] {
  const values = ["create", "isolate", "merge", "repair", "ref", "fs-root", "slice", "compression", "exclude", "include", "go-into", "prune", "batch", "config", "extract", "test", "list", "diff"];
  const scan = backupScan(args, values, "cCARgPsy+XI");
  if (scan.flags.has("e")) return [];
  const slice = (archive: string | undefined) => archive === undefined || archive === "-" ? [] : backupTargets([`${archive}.1.dar`]);
  const created = backupNamed(scan, "c", "create", "C", "isolate", "+", "merge", "y", "repair").at(-1);
  if (created !== undefined) return slice(created);
  if (scan.flags.has("x") || backupNamed(scan, "extract").length) {
    return backupTargets([backupNamed(scan, "R", "fs-root").at(-1) ?? "."]);
  }
  return [];
}

/**
 * Obnam: a named local repository that init, backup, forget, fsck and force-lock write, and a restore
 * destination. List, generations, verify and check read.
 */
function obnamWrites(args: string[]): string[] {
  const values = ["repository", "config", "log", "exclude", "include", "root", "to", "generation", "keep", "lock-timeout", "upload-queue-size"];
  const [sub, rest] = backupSub(args, values, "r");
  const scan = backupScan(rest, values, "r");
  const repo = backupLocal(backupNamed(backupScan(args, values, "r"), "repository", "r").at(-1));
  if (/^(?:init|backup|forget|fsck|force-lock)$/.test(sub)) return backupTargets([repo]);
  if (sub === "restore") return backupTargets([backupNamed(scan, "to").at(-1) ?? scan.operands.at(-1)]);
  return [];
}

/** Zbackup: the repository init and gc write, and the backup file a backup writes. A restore prints. */
function zbackupWrites(args: string[]): string[] {
  const values = ["password-file", "cache-size", "threads", "compression"];
  const [sub, rest] = backupSub(args, values);
  const scan = backupScan(rest, values);
  if (/^(?:init|backup|gc)$/.test(sub)) return backupTargets([scan.operands[0]]);
  return [];
}

/**
 * Bup: a named bup directory init, index, save, split and rm write (the home directory otherwise, so unnamed
 * stays silent), and a restore destination (the current directory when unnamed). Join, ls and cat print.
 */
function bupWrites(args: string[]): string[] {
  const values = ["bup-dir", "name", "exclude", "exclude-rx", "strip", "outdir", "destination", "file"];
  const [sub, rest] = backupSub(args, values, "dnC");
  const scan = backupScan(rest, values, "dnC");
  const dir = backupNamed(backupScan(args, values, "dnC"), "bup-dir", "d").at(-1);
  if (/^(?:init|index|save|split|rm)$/.test(sub)) return backupTargets([dir]);
  if (sub === "restore") return backupTargets([backupNamed(scan, "outdir", "destination", "C").at(-1) ?? "."]);
  return [];
}

/**
 * Tarsnap: the directory an extract writes under (the current directory when unnamed) and the key file
 * keygen writes. A created archive lives on Tarsnap's servers, so create, list, delete and fsck name no
 * local file.
 */
function tarsnapWrites(args: string[]): string[] {
  const values = ["file", "keyfile", "cachedir", "user", "machine", "exclude", "include", "directory", "substitution", "totals", "humanize-numbers"];
  const scan = backupScan(args, values, "fCTs");
  if (scan.flags.has("keygen")) return backupTargets(backupNamed(scan, "keyfile"));
  if (scan.flags.has("extract") || scan.flags.has("x")) return backupTargets([backupNamed(scan, "C", "directory").at(-1) ?? "."]);
  return [];
}

/**
 * Unison: both roots a two-way sync writes (a remote root is not a local file, the local one still is), and
 * a named log file. A named profile's roots live in its configuration, so only its log file is counted.
 */
function unisonWrites(args: string[]): string[] {
  const values = ["prefer", "ignore", "path", "root", "logfile", "backup", "backuploc", "backupprefix", "backupsuffix", "maxbackups", "servercmd", "sshargs", "rshargs", "sortbysize", "confirmbigdel"];
  const scan = backupScan(args, values, "", true);
  if (scan.flags.has("testserver")) return [];
  const roots = scan.operands.length >= 2 ? scan.operands.slice(0, 2).map((root) => backupLocal(root)) : [];
  return backupTargets([...roots, ...backupNamed(scan, "logfile")]);
}

/**
 * Velero: the tarball a backup or restore download writes in the current directory. Creating, describing,
 * deleting and logging a backup or restore talk to the cluster and name no local file.
 */
function veleroWrites(args: string[]): string[] {
  const values = ["namespace", "kubeconfig", "from-backup", "selector", "include-namespaces", "exclude-namespaces", "ttl", "output", "log-level", "schedule", "storage-location"];
  const [sub, rest] = backupSub(args, values, "n");
  const [verb] = backupSub(rest, values, "n");
  return /^(?:backup|restore)$/.test(sub) && verb === "download" ? ["."] : [];
}

/**
 * Snapper: the `.snapshots` directory under a named root prefix a create, delete, cleanup or undochange
 * writes, the one create-config writes in its subvolume, and the root an undochange restores under. An
 * unnamed root prefix is the system's own, so it is not guessed; list, status and diff read.
 */
function snapperWrites(args: string[]): string[] {
  const values = ["config", "root-prefix", "description", "cleanup-algorithm", "userdata", "type", "pre-number", "post-number"];
  const [sub, rest] = backupSub(args, values, "c");
  const scan = backupScan(rest, values, "c");
  const prefix = backupNamed(backupScan(args, values, "c"), "root-prefix").at(-1);
  if (sub === "create-config") {
    const subvolume = scan.operands[0];
    return subvolume === undefined ? [] : backupTargets([path.join(subvolume, ".snapshots")]);
  }
  if (/^(?:create|delete|cleanup)$/.test(sub)) {
    return prefix === undefined ? [] : backupTargets([path.join(prefix, ".snapshots")]);
  }
  if (sub === "undochange") return backupTargets([prefix ?? "."]);
  return [];
}

/**
 * Btrfs: the snapshot or subvolume a create writes, the directory a receive writes under, a file defrag
 * rewrites in place, and a file mkfile creates. Send prints, list and show read, and a property set is
 * metadata the guard does not name.
 */
function btrfsWrites(args: string[]): string[] {
  const values = ["uuid", "qgroupid", "limit", "size", "compression", "compress", "step", "start", "len"];
  const [sub, rest] = backupSub(args, values);
  const [verb, more] = backupSub(rest, values);
  const scan = backupScan(more, values);
  if (sub === "subvolume" && verb === "snapshot") return backupTargets([scan.operands[1]]);
  if (sub === "subvolume" && verb === "create") return backupTargets([scan.operands[0]]);
  if (sub === "receive") return backupTargets([backupScan(rest, values).operands[0]]);
  if (sub === "filesystem" && verb === "defrag") return backupTargets([scan.operands.at(-1)]);
  if (sub === "filesystem" && verb === "mkfile") return backupTargets([scan.operands[0]]);
  return [];
}

/**
 * The backup and snapshot tools, each with where its output goes: a repository or storage on this machine, a
 * restore or extract destination, a mount point, a generated key, configuration or completion file. One
 * table, so a source a command reads is never mistaken for the file it writes.
 */
const BACKUP_TOOLS: Record<string, (args: string[]) => string[]> = {
  restic: resticWrites,
  borg: borgWrites,
  attic: borgWrites,
  borgmatic: borgmaticWrites,
  duplicity: duplicityWrites,
  kopia: kopiaWrites,
  rustic: rusticWrites,
  duplicacy: duplicacyWrites,
  "rdiff-backup": rdiffWrites,
  dar: darWrites,
  obnam: obnamWrites,
  zbackup: zbackupWrites,
  bup: bupWrites,
  tarsnap: tarsnapWrites,
  unison: unisonWrites,
  velero: veleroWrites,
  snapper: snapperWrites,
  btrfs: btrfsWrites,
};

/** The files a backup or snapshot tool writes in one segment, if it is one: a dry run, help and version write nothing. */
function backupWrites(words: string[]): string[] {
  const [verb, ...args] = backupCommand(words);
  if (backupAsking(args) || backupDry(args)) return [];
  const tool = verb === undefined ? undefined : BACKUP_TOOLS[verb];
  return tool === undefined ? [] : backupTargets(tool(args));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a backup or snapshot tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...backupWrites(words)]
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
