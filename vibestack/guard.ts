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

/** One infrastructure tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface InfraScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan an infrastructure tool's arguments past its settings' values, so `terraform plan -var-file=gen/vars.tfvars
 * -out=gen/tfplan`, `helm template app gen/chart --output-dir gen/manifests` and `kubectl cp app-0:/etc/hosts
 * gen/hosts` write only what they name: `--output=gen/x`, `--output gen/x` and `-ogen/x` all name the same
 * setting, Terraform's one-dash long options (`-out=gen/tfplan`) read that way too, and `--` ends the options.
 */
function infraScan(args: string[], values: string[] = [], short = "", singleDash = false): InfraScan {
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
 * the tool itself: `pnpm exec cdk`, `uvx --from ansible-core ansible-vault`, `go run …/kustomize`. A package
 * script (`pnpm run deploy`) is not an infrastructure tool.
 */
function infraCommand(words: string[]): string[] {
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
const infraNamed = ({ options }: InfraScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/** A file an infrastructure tool can be said to write: not stdout, a device stream, a URL, or a name only the shell can resolve. */
const infraTarget = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && target !== "stdout" && target !== "/dev/null" && target !== "/dev/stdout"
  && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

/** The usable targets among these, in order, each once. */
const infraTargets = (targets: (string | undefined)[]) => [...new Set(targets.filter(infraTarget))];

/** A target under the directory a tool was pointed at (`-chdir=infra`, `-C infra`): an absolute target stays itself. */
const infraUnder = (dir: string | undefined, target: string) =>
  dir === undefined || dir === "." || path.isAbsolute(target) ? target : path.join(dir, target);

/** The subcommand after a tool's global options, and the arguments after it: `helm --namespace prod template …` renders. */
function infraSub(args: string[], values: string[] = [], short = "", singleDash = false): [string, string[]] {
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
const infraAsking = (args: string[]) => /^(?:--help|--version|-help|-version)$/.test(args[0] ?? "") || args.some((word) => /^(?:--help|-help)$/.test(word));

/** Where a cluster copy puts its files: `kubectl cp app-0:/etc/hosts gen/hosts` writes the local side, the reverse writes in the pod. */
function infraCopyDest(operands: string[]): string[] {
  const [source, dest] = operands;
  const inPod = (word: string | undefined) => word !== undefined && /^[A-Za-z0-9][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)?:/.test(word) && !/^[A-Za-z]:[\\/]/.test(word);
  return inPod(source) && dest !== undefined && !inPod(dest) ? [dest] : [];
}

/** The file a converter derives from its input: `gen/main.bicep` builds `gen/main.json`, or that name under an output directory. */
function infraDerived(input: string | undefined, extension: string, outdir?: string): string[] {
  if (!infraTarget(input)) return [];
  const stem = path.basename(input).replace(/\.[^.]+$/, "");
  return [outdir === undefined ? path.join(path.dirname(input), stem + extension) : path.join(outdir, stem + extension)];
}

/**
 * Terraform and OpenTofu: a saved plan, a named state or its backup, the `.terraform` directory and lock file
 * `init`/`providers lock` write, a provider mirror, and a test report. An unnamed state may live in a remote
 * backend, so only a state file the command names is counted; `validate`, `output` and `show` print.
 */
function terraformWrites(args: string[]): string[] {
  const values = ["var", "var-file", "target", "replace", "backend-config", "plugin-dir", "lock-timeout", "parallelism", "state", "state-out", "backup", "out", "junit-xml", "test-directory", "filter", "chdir"];
  const [sub, rest] = infraSub(args, values, "", true);
  const scan = infraScan(rest, values, "", true);
  const chdir = infraNamed(infraScan(args, values, "", true), "chdir").at(-1);
  const under = (targets: (string | undefined)[]) => infraTargets(targets).map((target) => infraUnder(chdir, target));
  const state = () => under([...infraNamed(scan, "state", "state-out"), ...infraNamed(scan, "backup")]);
  if (sub === "plan") return under(infraNamed(scan, "out"));
  if (/^(?:apply|destroy|import|refresh|taint|untaint|force-unlock)$/.test(sub)) return state();
  if (sub === "init") return under([".terraform"]);
  if (sub === "test") return under(infraNamed(scan, "junit-xml"));
  if (sub === "providers") {
    const [verb, more] = infraSub(rest, values, "", true);
    if (verb === "mirror") return under([infraScan(more, values, "", true).operands[0]]);
    if (verb === "lock") return under([".terraform.lock.hcl"]);
  }
  if (sub === "state") {
    const [verb] = infraSub(rest, values, "", true);
    if (/^(?:mv|rm|push|replace-provider)$/.test(verb)) return state();
  }
  return [];
}

/** Terragrunt, read through to the Terraform command it wraps, plus its own rendered configuration file. */
function terragruntWrites(args: string[]): string[] {
  const working = infraNamed(infraScan(args, ["terragrunt-working-dir", "working-dir"]), "terragrunt-working-dir", "working-dir").at(-1);
  const [sub, rest] = infraSub(args, ["terragrunt-working-dir", "working-dir", "terragrunt-config", "config"]);
  const under = (targets: string[]) => targets.map((target) => infraUnder(working, target));
  if (sub === "render" || sub === "render-json") {
    const scan = infraScan(rest, ["format", "out", "terragrunt-json-out", "json-out"]);
    return under(infraTargets(infraNamed(scan, "out", "terragrunt-json-out", "json-out")));
  }
  const wrapped = /^(?:run-all|run)$/.test(sub) ? rest : [sub, ...rest];
  return under(terraformWrites(wrapped));
}

/**
 * Pulumi: an exported stack file, the stack settings file `config set`/`stack init` write when the stack is
 * named, a new or converted project directory, and generated import code. Preview and output print, and an
 * unnamed stack's settings file cannot be named, so neither is guessed.
 */
function pulumiWrites(args: string[]): string[] {
  const values = ["cwd", "stack", "config-file", "file", "dir", "out", "code", "from", "language", "name", "description", "secrets-provider", "template"];
  const [sub, rest] = infraSub(args, values, "C");
  const scan = infraScan(rest, values, "C");
  const cwd = infraNamed(infraScan(args, values, "C"), "cwd", "C").at(-1);
  const under = (targets: (string | undefined)[]) => infraTargets(targets).map((target) => infraUnder(cwd, target));
  const stack = infraNamed(infraScan(args, values, "C"), "stack").at(-1);
  if (sub === "stack") {
    const [verb, more] = infraSub(rest, values, "C");
    const inner = infraScan(more, values, "C");
    if (verb === "export") return under(infraNamed(inner, "file"));
    if (verb === "init") return under([inner.operands[0] === undefined ? undefined : `Pulumi.${inner.operands[0]}.yaml`]);
    return [];
  }
  if (sub === "config") {
    const [verb] = infraSub(rest, values, "C");
    if (/^(?:set|remove|rm|refresh)$/.test(verb) && stack !== undefined) return under([`Pulumi.${stack}.yaml`]);
    return [];
  }
  if (sub === "new") return under([infraNamed(scan, "dir").at(-1) ?? "."]);
  if (sub === "convert") return under([infraNamed(scan, "out").at(-1) ?? "."]);
  if (sub === "import") return under(infraNamed(scan, "out", "code"));
  return [];
}

/**
 * Helm: rendered manifests under `--output-dir` (stdout without it), a packaged or pulled chart in its
 * destination directory, an extracted chart, a repository index, a created chart, and the lock file and
 * `charts/` a dependency update writes. Lint, show and a dry-run install print.
 */
function helmWrites(args: string[]): string[] {
  const values = ["namespace", "kubeconfig", "kube-context", "kube-token", "kube-apiserver", "kube-ca-file", "registry-config", "repository-cache", "repository-config", "burst-limit", "qps", "output-dir", "destination", "untardir", "version", "repo", "username", "password", "ca-file", "cert-file", "key-file", "merge", "url", "starter", "values", "set", "set-string", "set-file", "name-template", "release-name"];
  const [sub, rest] = infraSub(args, values, "n");
  const scan = infraScan(rest, values, "nfd");
  if (sub === "template") return infraTargets(infraNamed(scan, "output-dir"));
  if (sub === "package") return infraTargets([infraNamed(scan, "destination", "d").at(-1) ?? "."]);
  if (sub === "pull") {
    const untar = scan.flags.has("untar");
    return infraTargets([untar ? infraNamed(scan, "untardir").at(-1) ?? infraNamed(scan, "destination", "d").at(-1) ?? "." : infraNamed(scan, "destination", "d").at(-1) ?? "."]);
  }
  if (sub === "repo") {
    const [verb, more] = infraSub(rest, values, "n");
    if (verb === "index") {
      const dir = infraScan(more, values, "n").operands[0];
      return dir === undefined ? [] : infraTargets([path.join(dir, "index.yaml")]);
    }
    return [];
  }
  if (sub === "create") return infraTargets([scan.operands[0]]);
  if (sub === "dependency" || sub === "dependencies" || sub === "dep") {
    const [verb, more] = infraSub(rest, values, "n");
    if (verb === "update" || verb === "build") {
      const chart = infraScan(more, values, "n").operands[0] ?? ".";
      return infraTargets([path.join(chart, "Chart.lock"), path.join(chart, "charts")]);
    }
  }
  return [];
}

/** Kustomize: a built file or directory under `-o` (stdout without it), and the `kustomization.yaml` create/edit rewrite. */
function kustomizeWrites(args: string[]): string[] {
  const values = ["output", "load-restrictor", "reorder", "namespace", "nameprefix", "namesuffix", "labels", "annotations", "resources", "bases", "patches", "configmap", "secret", "generator-options", "common-labels"];
  const [sub, rest] = infraSub(args, values, "o");
  const scan = infraScan(rest, values, "o");
  if (sub === "build") return infraTargets(infraNamed(scan, "output", "o"));
  if (sub === "create" || sub === "edit") return ["kustomization.yaml"];
  return [];
}

/**
 * Kubectl and OpenShift's `oc`: a kustomize build's output, the local side of a cluster copy, a named
 * kubeconfig a `config set-…` writes, and a named profile file. Applying, getting and creating read or print;
 * an unnamed kubeconfig lives in the home directory, so it is not counted.
 */
function kubectlWrites(args: string[]): string[] {
  const values = ["namespace", "context", "cluster", "user", "kubeconfig", "server", "token", "as", "as-group", "certificate-authority", "client-certificate", "client-key", "cache-dir", "request-timeout", "profile", "profile-output", "output", "filename", "selector", "container", "server", "cluster", "user", "certificate-authority-data", "client-certificate-data", "client-key-data", "embed-certs"];
  const profile = infraNamed(infraScan(args, values, "ns"), "profile-output");
  const [sub, rest] = infraSub(args, values, "ns");
  const scan = infraScan(rest, values, "nocf");
  let writes: string[] = [];
  if (sub === "kustomize") writes = infraNamed(scan, "output", "o");
  else if (sub === "cp") writes = infraCopyDest(scan.operands);
  else if (sub === "config") {
    const [verb] = infraSub(rest, values, "ns");
    if (/^set-(?:cluster|context|credentials)$/.test(verb) || verb === "use-context" || verb === "rename-context") {
      writes = infraNamed(infraScan(args, values, "ns"), "kubeconfig");
    }
  }
  return infraTargets([...writes, ...profile]);
}

/** Kind and eksctl: a named kubeconfig, and the directory `kind export logs` writes. */
function kindWrites(args: string[]): string[] {
  const values = ["name", "kubeconfig", "config", "image", "wait", "retain", "verbosity"];
  const [sub, rest] = infraSub(args, values);
  if (sub === "create") {
    const [verb, more] = infraSub(rest, values);
    if (verb === "cluster") return infraTargets(infraNamed(infraScan(more, values), "kubeconfig"));
  }
  if (sub === "export") {
    const [verb, more] = infraSub(rest, values);
    const scan = infraScan(more, values);
    if (verb === "logs") return infraTargets([scan.operands[0] ?? "."]);
    if (verb === "kubeconfig") return infraTargets(infraNamed(scan, "kubeconfig"));
  }
  return [];
}

function eksctlWrites(args: string[]): string[] {
  const values = ["name", "cluster", "kubeconfig", "region", "config-file", "output", "nodegroup-name", "version"];
  const [sub, rest] = infraSub(args, values, "f");
  const scan = infraScan(args, values, "f");
  if (sub === "create" || sub === "utils") return infraTargets(infraNamed(scan, "kubeconfig"));
  void rest;
  return [];
}

/**
 * Ansible: an ad-hoc run's log tree, a role or collection installed into a named path (the home directory
 * otherwise, so unnamed is silent), a scaffolded role or collection, and a vault file encrypted, decrypted,
 * created, edited or rekeyed in place or to a named output. A playbook run and `vault view` write no local file.
 */
function ansibleWrites(tool: string, args: string[]): string[] {
  const values = ["inventory", "tree", "module-name", "args", "limit", "user", "connection", "timeout", "forks", "private-key", "vault-password-file", "vault-id", "extra-vars", "tags", "skip-tags", "start-at-task", "roles-path", "collections-path", "init-path", "output", "new-vault-password-file", "new-vault-id", "encrypt-vault-id", "name", "role-file", "requirements-file", "server", "api-key", "token", "type", "scm", "version"];
  if (tool === "ansible") return infraTargets(infraNamed(infraScan(args, values, "imlu"), "tree"));
  if (tool === "ansible-playbook") return [];
  const [sub, rest] = infraSub(args, values, "i");
  const scan = infraScan(rest, values, "ip");
  if (tool === "ansible-vault") {
    if (/^(?:encrypt|decrypt|create|edit|rekey)$/.test(sub)) {
      const output = infraNamed(scan, "output").at(-1);
      return infraTargets(output === undefined ? scan.operands : [output]);
    }
    return [];
  }
  if (tool === "ansible-galaxy") {
    const [verb, more] = infraSub(rest, values, "i");
    const inner = infraScan(more, values, "ip");
    const named = infraNamed(inner, "roles-path", "collections-path", "p").at(-1);
    if (sub === "install" || verb === "install") {
      const at = sub === "install" ? scan : inner;
      return infraTargets([infraNamed(at, "roles-path", "collections-path", "p").at(-1)]);
    }
    if (sub === "init" || verb === "init") {
      const at = sub === "init" ? scan : inner;
      const name = at.operands[0];
      if (name === undefined) return [];
      const base = infraNamed(at, "init-path").at(-1);
      const leaf = sub === "collection" || verb === "init" && sub === "collection" ? name.replace(".", "/") : name;
      return infraTargets([base === undefined ? leaf : path.join(base, leaf)]);
    }
    void named;
  }
  return [];
}

/**
 * The AWS CDK and SAM, CloudFormation packaging, and Serverless Framework: a synthesized cloud assembly
 * (named or the default `cdk.out`), deploy outputs, a SAM build directory and packaged template, and a
 * packaged service directory. Deploying a named package reads it; an unnamed deploy builds the default first.
 */
function cdkWrites(args: string[]): string[] {
  const values = ["output", "outputs-file", "app", "context", "profile", "region", "language", "template-path", "generate-only", "type", "toolkit-stack-name", "parameters", "exclusively", "concurrency", "asset-parallelism", "progress", "method", "notices"];
  const [sub, rest] = infraSub(args, values, "o");
  const scan = infraScan(rest, values, "o");
  const assembly = infraNamed(scan, "output", "o").at(-1) ?? "cdk.out";
  if (sub === "synth" || sub === "synthesize" || sub === "diff" || sub === "watch") return infraTargets([assembly]);
  if (sub === "deploy") return infraTargets([assembly, ...infraNamed(scan, "outputs-file")]);
  if (sub === "init") return ["."];
  return [];
}

function samWrites(args: string[]): string[] {
  const values = ["build-dir", "base-dir", "template-file", "template", "output-template-file", "s3-bucket", "s3-prefix", "image-repository", "name", "output-dir", "runtime", "app-template", "location", "stack-name", "region", "profile", "parameter-overrides", "capabilities", "resolve-s3"];
  const [sub, rest] = infraSub(args, values, "t");
  const scan = infraScan(rest, values, "to");
  if (sub === "build") return infraTargets([infraNamed(scan, "build-dir").at(-1) ?? ".aws-sam/build"]);
  if (sub === "package") return infraTargets(infraNamed(scan, "output-template-file"));
  if (sub === "init") {
    const name = infraNamed(scan, "name").at(-1);
    const dir = infraNamed(scan, "output-dir", "o").at(-1);
    return infraTargets([dir !== undefined && name !== undefined ? path.join(dir, name) : name ?? dir ?? "."]);
  }
  return [];
}

function awsWrites(args: string[]): string[] {
  const values = ["template-file", "output-template-file", "s3-bucket", "s3-prefix", "kms-key-id", "name", "kubeconfig", "region", "profile", "output", "stack-name", "capabilities", "parameter-overrides", "role-arn", "alias", "user"];
  const [service, rest] = infraSub(args, values);
  const [verb, more] = infraSub(rest, values);
  const scan = infraScan(more, values);
  if (service === "cloudformation" && verb === "package") return infraTargets(infraNamed(scan, "output-template-file"));
  if (service === "eks" && verb === "update-kubeconfig") return infraTargets(infraNamed(scan, "kubeconfig"));
  return [];
}

function serverlessWrites(args: string[]): string[] {
  const values = ["package", "path", "template", "name", "stage", "region", "config", "aws-profile", "conceal", "format", "type"];
  const [sub, rest] = infraSub(args, values, "p");
  const scan = infraScan(rest, values, "p");
  if (sub === "package") return infraTargets([infraNamed(scan, "package", "p").at(-1) ?? ".serverless"]);
  if (sub === "deploy") return infraNamed(scan, "package", "p").length ? [] : [".serverless"];
  if (sub === "create") return infraTargets([infraNamed(scan, "path").at(-1) ?? infraNamed(scan, "name").at(-1) ?? "."]);
  return [];
}

/** Bicep, through `az bicep` or standalone: a compiled template, a decompiled source, and generated parameters, named or derived. */
function bicepWrites(args: string[], viaAz: boolean): string[] {
  const values = ["file", "outfile", "outdir", "target-scope", "parameters", "stdout"];
  const [sub, rest] = infraSub(args, values);
  const scan = infraScan(rest, values);
  const input = viaAz ? infraNamed(scan, "file").at(-1) : scan.operands[0];
  const outfile = infraNamed(scan, "outfile").at(-1);
  const outdir = infraNamed(scan, "outdir").at(-1);
  if (scan.flags.has("stdout")) return [];
  if (sub === "build") return infraTargets(outfile === undefined ? infraDerived(input, ".json", outdir) : [outfile]);
  if (sub === "decompile") return infraTargets(outfile === undefined ? infraDerived(input, ".bicep", outdir) : [outfile]);
  if (sub === "generate-params") return infraTargets(outfile === undefined ? infraDerived(input, ".parameters.json", outdir) : [outfile]);
  return [];
}

function azWrites(args: string[]): string[] {
  const values = ["resource-group", "name", "file", "outfile", "outdir", "template-file", "parameters", "location", "subscription", "output", "query", "context"];
  const [service, rest] = infraSub(args, values, "gn");
  if (service === "bicep") return bicepWrites(rest, true);
  const [verb, more] = infraSub(rest, values, "gn");
  if (service === "aks" && verb === "get-credentials") {
    return infraTargets(infraNamed(infraScan(more, values, "gn"), "file", "f"));
  }
  return [];
}

/**
 * Manifest and configuration generators: a fetched or scaffolded kpt package, kpt's rendered output (in place
 * by default), ytt's output files, Kapitan's compiled directory, and a Jsonnet or CUE output file or directory.
 * Without an output setting these print, so they stay silent.
 */
function kptWrites(args: string[]): string[] {
  const values = ["output", "strategy", "for-deployment", "ref", "name", "namespace", "inventory-id", "reconcile-timeout"];
  const [sub, rest] = infraSub(args, values, "o");
  const [verb, more] = infraSub(rest, values, "o");
  const scan = infraScan(more, values, "o");
  if (sub === "pkg" && verb === "get") return infraTargets([scan.operands[1]]);
  if (sub === "pkg" && verb === "init") return infraTargets([scan.operands[0] ?? "."]);
  if (sub === "fn" && verb === "render") {
    const output = infraNamed(scan, "output", "o").at(-1);
    if (output !== undefined) return infraTargets([output]);
    return infraTargets([scan.operands[0] ?? "."]);
  }
  if (sub === "live" && verb === "init") {
    const dir = scan.operands[0] ?? ".";
    return infraTargets([path.join(dir, "resourcegroup.yaml")]);
  }
  return [];
}

function generatorWrites(tool: string, args: string[]): string[] {
  if (tool === "ytt") {
    const scan = infraScan(args, ["file", "output-files", "output", "data-value", "data-value-file", "data-value-yaml", "schema-path"], "fo");
    return infraTargets(infraNamed(scan, "output-files"));
  }
  if (tool === "kapitan") {
    const [sub, rest] = infraSub(args, ["output-path", "inventory-path", "targets", "refs-path"]);
    if (sub !== "compile") return [];
    const scan = infraScan(rest, ["output-path", "inventory-path", "targets", "refs-path"]);
    return infraTargets([infraNamed(scan, "output-path").at(-1) ?? "compiled"]);
  }
  if (tool === "jsonnet") {
    const scan = infraScan(args, ["output-file", "multi", "yaml-stream", "ext-var", "ext-code", "tla-var", "tla-code", "jpath", "exec", "max-stack", "string"], "omyJe");
    return infraTargets([...infraNamed(scan, "output-file", "o"), ...infraNamed(scan, "multi", "m"), ...infraNamed(scan, "yaml-stream", "y")]);
  }
  if (tool === "cue") {
    const values = ["outfile", "out", "expression", "path", "schema", "with-context", "inject", "tags", "package"];
    const [sub, rest] = infraSub(args, values, "ope");
    if (!/^(?:export|def|eval)$/.test(sub)) return [];
    const scan = infraScan(rest, values, "ope");
    return infraTargets(infraNamed(scan, "outfile", "o"));
  }
  return [];
}

/**
 * Nix: a build's out-link (the default `result` symlink, unless `--no-link`), the `flake.lock` an update
 * writes, and a named development profile. Evaluating and printing write nothing nameable.
 */
function nixWrites(tool: string, args: string[]): string[] {
  if (tool === "nix-build") {
    const scan = infraScan(args, ["out-link", "attr", "arg", "argstr", "expr", "max-jobs", "cores"], "oA");
    if (scan.flags.has("no-out-link")) return [];
    return infraTargets([infraNamed(scan, "out-link", "o").at(-1) ?? "result"]);
  }
  const values = ["out-link", "profile", "flake", "update-input", "override-input", "inputs-from", "command", "installable", "expr", "file", "attr", "arg", "argstr"];
  const [sub, rest] = infraSub(args, values, "o");
  const scan = infraScan(rest, values, "o");
  if (sub === "build") {
    if (scan.flags.has("no-link")) return [];
    return infraTargets([infraNamed(scan, "out-link", "o").at(-1) ?? "result"]);
  }
  if (sub === "flake") {
    const [verb, more] = infraSub(rest, values, "o");
    if (verb === "update" || verb === "lock") return ["flake.lock"];
    if (verb === "init" || verb === "new") return infraTargets([infraScan(more, values, "o").operands[0] ?? "."]);
    return [];
  }
  if (sub === "develop") return infraTargets(infraNamed(scan, "profile"));
  return [];
}

/** A saved Consul, Nomad, Vault or etcd snapshot, and the data directory an etcd restore writes. Restoring the others reads. */
function snapshotWrites(tool: string, args: string[]): string[] {
  const values = ["data-dir", "name", "initial-cluster", "initial-cluster-token", "initial-advertise-peer-urls", "skip-hash-check", "endpoints", "cacert", "cert", "key", "user", "password"];
  const words = args.filter((word) => !word.startsWith("-"));
  const scan = infraScan(args, values);
  if (tool === "etcdctl" || tool === "etcdutl") {
    if (words[0] === "snapshot" && words[1] === "save") return infraTargets([scan.operands[2]]);
    if (words[0] === "snapshot" && words[1] === "restore") {
      const dataDir = infraNamed(scan, "data-dir").at(-1);
      if (dataDir !== undefined) return infraTargets([dataDir]);
      const input = scan.operands[2];
      return input === undefined ? [] : infraTargets([`${path.basename(input).replace(/\.[^.]+$/, "")}.etcd`]);
    }
    return [];
  }
  const at = words.indexOf("snapshot");
  if (at !== -1 && words[at + 1] === "save") return infraTargets([scan.operands[at + 2]]);
  return [];
}

/**
 * One table for the whole infrastructure-as-code family: each tool's settings are read by its resolver, so a
 * chart, template, inventory or variable file a command reads is never mistaken for the file it writes.
 */
const INFRA_TOOLS: Record<string, (args: string[]) => string[]> = {
  terraform: terraformWrites,
  tofu: terraformWrites,
  terragrunt: terragruntWrites,
  pulumi: pulumiWrites,
  helm: helmWrites,
  kustomize: kustomizeWrites,
  kubectl: kubectlWrites,
  oc: kubectlWrites,
  kind: kindWrites,
  eksctl: eksctlWrites,
  ansible: (args) => ansibleWrites("ansible", args),
  "ansible-playbook": (args) => ansibleWrites("ansible-playbook", args),
  "ansible-galaxy": (args) => ansibleWrites("ansible-galaxy", args),
  "ansible-vault": (args) => ansibleWrites("ansible-vault", args),
  cdk: cdkWrites,
  sam: samWrites,
  aws: awsWrites,
  az: azWrites,
  bicep: (args) => bicepWrites(args, false),
  serverless: serverlessWrites,
  sls: serverlessWrites,
  kpt: kptWrites,
  ytt: (args) => generatorWrites("ytt", args),
  kapitan: (args) => generatorWrites("kapitan", args),
  jsonnet: (args) => generatorWrites("jsonnet", args),
  cue: (args) => generatorWrites("cue", args),
  nix: (args) => nixWrites("nix", args),
  "nix-build": (args) => nixWrites("nix-build", args),
  consul: (args) => snapshotWrites("consul", args),
  nomad: (args) => snapshotWrites("nomad", args),
  vault: (args) => snapshotWrites("vault", args),
  etcdctl: (args) => snapshotWrites("etcdctl", args),
  etcdutl: (args) => snapshotWrites("etcdutl", args),
};

/** The infrastructure file a command writes, if it is an infrastructure-as-code or deployment tool at all. */
function infraWrites(words: string[]): string[] {
  const [verb, ...args] = infraCommand(words);
  const tool = verb === undefined || !Object.hasOwn(INFRA_TOOLS, verb) ? undefined : INFRA_TOOLS[verb];
  if (tool === undefined || infraAsking(args)) return [];
  return tool(args);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file an infrastructure-as-code or deployment tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...infraWrites(words)]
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
