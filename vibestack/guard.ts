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

/** One image tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface ImageScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan an image tool's arguments past its settings' values, so `docker build --platform linux/amd64
 * --output type=local,dest=gen/out .`, `qemu-img convert -f raw -O qcow2 gen/in.raw gen/out.qcow2` and
 * `skopeo copy docker://alpine docker-archive:gen/alpine.tar` write only what they name: `--output=gen/x`,
 * `--output gen/x` and `-ogen/x` all name the same setting, and `--` ends the options.
 */
function imageScan(args: string[], values: string[] = [], short = "", singleDash = false): ImageScan {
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
 * the tool itself: `pnpm exec docker`, `uvx oras`, `go run …/crane`. A package script (`pnpm run image`)
 * is not an image tool.
 */
function imageCommand(words: string[]): string[] {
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
const imageNamed = ({ options }: ImageScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/** An image file a tool can be said to write: not stdout, a device stream, a URL, or a name only the shell can resolve. */
const imageTarget = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && target !== "stdout" && target !== "/dev/null" && target !== "/dev/stdout"
  && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

/** The usable targets among these, in order, each once. */
const imageTargets = (targets: (string | undefined)[]) => [...new Set(targets.filter(imageTarget))];

/** The subcommand after a tool's global options, and the arguments after it: `docker --context ci build …` builds. */
function imageSub(args: string[], values: string[] = [], short = ""): [string, string[]] {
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

/** The destination in each build `--output` value: `type=local,dest=gen/out` and a bare `gen/out` write there, `type=registry` writes no file. */
const imageDestOutputs = (values: string[]) => values.flatMap((value) => {
  const dest = /(?:^|,)dest=([^,]+)/.exec(value)?.[1];
  if (dest) return [dest];
  return value.includes("=") ? [] : [value];
});

/** Where a container copy puts its files: `docker cp app:/etc/hosts gen/hosts` writes the local side, `docker cp gen/hosts app:/etc/hosts` writes inside the container. */
function imageCopyDest(operands: string[]): string[] {
  const [source, dest] = operands;
  const inContainer = (word: string | undefined) => word !== undefined && /^[A-Za-z0-9][A-Za-z0-9_.-]*:/.test(word) && !/^[A-Za-z]:[\\/]/.test(word);
  return inContainer(source) && dest !== undefined && !inContainer(dest) ? [dest] : [];
}

/**
 * The local file in an image transport destination: `docker-archive:gen/app.tar`, `oci:gen/layout:v1` and
 * `dir:gen/image` write there; a registry, daemon or storage destination (`docker://…`, `docker-daemon:…`)
 * writes no nameable file.
 */
function imageTransportDest(dest: string | undefined): string[] {
  const match = /^(docker-archive|oci-archive|oci|dir):(.+)$/.exec(dest ?? "");
  if (!match) return [];
  let file = match[2]!;
  if (match[1] === "oci") file = file.replace(/:([^/:.]+)$/, "");
  else if (match[1] !== "dir") file = file.replace(/(\.(?:tar|tgz|tar\.gz|oci)):[^/:]+$/, "$1");
  return [file];
}

/** What a container build writes: its local output destination, metadata file and image-id file, never the tag. */
const imageBuildWrites = (scan: ImageScan) => [
  ...imageDestOutputs(imageNamed(scan, "o", "output")),
  ...imageNamed(scan, "metadata-file", "iidfile"),
];

const IMAGE_BUILD_VALUES = ["output", "metadata-file", "iidfile", "tag", "file", "platform", "build-arg", "label", "target", "network", "secret", "ssh", "cache-from", "cache-to", "provenance", "attest", "sbom", "annotation", "add-host", "build-context", "builder", "driver", "driver-opt", "call", "context", "dockerfile", "format", "layers", "isolation", "memory", "shm-size", "ulimit", "cpu-period", "cpu-quota", "cpuset-cpus", "cpuset-mems", "cgroup-parent", "extra-hosts", "http-proxy", "https-proxy", "no-proxy", "volumes", "device", "env", "build-arg-file", "arch", "os", "variant", "compression", "output-format"];

/** The docker/podman/nerdctl family, which spells one command set three ways: build, save, export and copy name their file, run/create name only a cidfile. */
function imageContainerCli(globals: string[], globalShort: string) {
  return (args: string[]): string[] => {
    let [sub, rest] = imageSub(args, globals, globalShort);
    if (sub === "image" || sub === "container" || sub === "volume" || sub === "buildx" || sub === "builder" || sub === "compose" || sub === "kube" || sub === "generate") {
      const [next, after] = imageSub(rest, [], "");
      if (next) { sub = `${sub} ${next}`; rest = after; }
    }
    if (/^(?:build|image build|buildx build|builder build)$/.test(sub)) {
      return imageBuildWrites(imageScan(rest, IMAGE_BUILD_VALUES, "otf"));
    }
    if (sub === "buildx bake") {
      return imageNamed(imageScan(rest, ["metadata-file", "file", "set", "builder", "provenance", "sbom"], "f"), "metadata-file");
    }
    if (/^(?:save|export|image save|image export|volume export|compose convert)$/.test(sub)) {
      return imageNamed(imageScan(rest, ["output", "format", "platform", "compress", "compatibility"], "o"), "o", "output");
    }
    if (/^(?:cp|container cp|compose cp)$/.test(sub)) {
      return imageCopyDest(imageScan(rest, ["index", "service"]).operands);
    }
    if (/^(?:run|create|container run|container create)$/.test(sub)) {
      const scan = imageScan(rest, ["cidfile", "conmon-pidfile", "name", "env", "volume", "mount", "network", "workdir", "user", "entrypoint", "hostname", "platform", "restart", "label", "add-host", "dns", "ip", "mac-address", "memory", "cpus", "device", "cap-add", "cap-drop", "security-opt", "tmpfs", "ulimit", "log-driver", "log-opt", "env-file", "pull", "runtime", "stop-signal", "stop-timeout", "health-cmd", "health-interval", "annotation", "group-add", "sysctl", "storage-opt", "expose", "link", "volumes-from", "cgroupns", "pid", "ipc", "uts", "userns", "gpus", "authfile", "creds", "secret", "ssh", "tz", "arch", "os", "variant", "network-alias", "dns-option", "dns-search", "domainname", "blkio-weight", "cpu-shares", "memory-swap", "pids-limit", "cpuset-cpus", "cpuset-mems"], "evpwulmh");
      return imageNamed(scan, "cidfile", "conmon-pidfile");
    }
    if (/^(?:kube generate|generate kube)$/.test(sub)) {
      return imageNamed(imageScan(rest, ["filename", "file", "type", "replicas", "service"], "f"), "f", "filename", "file");
    }
    if (sub === "login") {
      return imageNamed(imageScan(rest, ["authfile", "username", "password", "cert-dir", "tls-verify"], "up"), "authfile");
    }
    return [];
  };
}

/** qemu-img, whose writing verbs name the image they create, convert into, resize or repair in place. */
function imageQemuImg(args: string[]): string[] {
  const [sub, rest] = imageSub(args, ["object"], "");
  const values = ["object", "target-image-size", "output-format"];
  switch (sub) {
    case "create": return imageScan(rest, values, "fo").operands.slice(0, 1);
    case "convert": {
      const { operands } = imageScan(rest, values, "fFOtTS");
      return operands.length >= 2 ? operands.slice(-1) : [];
    }
    case "resize": case "amend": case "commit": return imageScan(rest, values, "fo").operands.slice(0, 1);
    case "rebase": return imageScan(rest, values, "fFb").operands.slice(-1);
    case "snapshot": {
      const scan = imageScan(rest, values, "fcad");
      return scan.options.has("c") || scan.options.has("a") || scan.options.has("d") ? scan.operands.slice(-1) : [];
    }
    case "check": {
      const scan = imageScan(rest, values, "fr");
      return scan.options.has("r") || scan.flags.has("repair") ? scan.operands.slice(-1) : [];
    }
    case "dd": return imageScan(rest, values, "").operands.flatMap((word) => word.startsWith("of=") ? [word.slice(3)] : []);
    case "bench": {
      const scan = imageScan(rest, values, "fcdos");
      return scan.flags.has("w") ? scan.operands.slice(-1) : [];
    }
    default: return [];
  }
}

/** A qemu-system machine, whose drive, serial-log, monitor-socket and pid files are named in its settings. */
function imageQemuSystem(args: string[]): string[] {
  const scan = imageScan(args, ["drive", "blockdev", "hda", "hdb", "hdc", "hdd", "fda", "fdb", "cdrom", "pidfile", "serial", "chardev", "monitor", "display", "machine", "memory", "cpu", "smp", "kernel", "initrd", "append", "netdev", "device", "object", "global", "rtc", "boot", "name", "uuid", "smbios", "fw_cfg", "icount", "bios", "L", "m", "accel", "audio", "spice", "vnc", "gdb", "incoming", "migration", "numa", "overcommit", "plugin", "qmp", "qmp-pretty", "sandbox", "semihosting-config", "trace", "usbdevice", "vga", "watchdog", "xen-domid", "add-fd", "set", "enable-kvm", "no-reboot"], "mL", true);
  const writes: string[] = [];
  for (const drive of imageNamed(scan, "drive", "blockdev")) {
    if (/(?:^|,)readonly=(?:on|true)(?:,|$)/.test(drive)) continue;
    const file = /(?:^|,)(?:file|filename)=([^,]+)/.exec(drive)?.[1];
    if (file) writes.push(file);
  }
  writes.push(...imageNamed(scan, "hda", "hdb", "hdc", "hdd", "fda", "fdb", "pidfile"));
  for (const serial of imageNamed(scan, "serial")) if (serial.startsWith("file:")) writes.push(serial.slice(5));
  for (const chardev of imageNamed(scan, "chardev")) {
    if (!/^file(?:,|$)/.test(chardev)) continue;
    const file = /(?:^|,)path=([^,]+)/.exec(chardev)?.[1];
    if (file) writes.push(file);
  }
  for (const monitor of imageNamed(scan, "monitor")) {
    const socket = /^unix:([^,]+)/.exec(monitor)?.[1];
    if (socket) writes.push(socket);
  }
  return writes;
}

/**
 * The container, virtual-machine and disk-image tools: each tool's settings that take a value, and where
 * its image goes. A form that only pushes, pulls, lists, inspects or reads an image back (a registry tag,
 * `docker load -i`, `qemu-img info`, `mkfs -n`) writes no nameable file.
 */
const IMAGE_TOOLS: Record<string, (args: string[]) => string[]> = {
  // Containers: build/save/export/copy name their file; a tag or a registry destination does not.
  docker: imageContainerCli(["config", "context", "host", "log-level", "tlscacert", "tlscert", "tlskey"], "cHl"),
  podman: imageContainerCli(["cgroup-manager", "conmon", "events-backend", "log-level", "root", "runroot", "storage-driver", "tmpdir", "url", "connection", "identity", "cpu-profile", "hooks-dir", "network-cmd-path", "runtime", "storage-opt", "syslog", "trace", "volume-path"], "r"),
  nerdctl: imageContainerCli(["address", "namespace", "host", "snapshotter", "cgroup-manager", "data-root", "insecure-registry", "experimental", "debug-full", "log-level", "tls-verify"], "anH"),
  buildah: (args) => {
    const [sub, rest] = imageSub(args, ["storage-driver", "root", "runroot", "registries-conf", "registries-conf-dir", "log-level", "cpu-profile", "cni-config-dir", "cni-plugin-path", "default-runtime", "hooks-dir", "isolation", "namespace", "runtime", "signature-policy", "storage-opt", "tmpdir", "userns-uid-map", "userns-gid-map"], "");
    if (/^(?:bud|build)$/.test(sub)) return imageBuildWrites(imageScan(rest, IMAGE_BUILD_VALUES, "otf"));
    if (sub === "push") {
      const scan = imageScan(rest, ["authfile", "cert-dir", "creds", "digestfile", "format", "sign-by", "compression-format", "compression-level", "encryption-key", "retry", "retry-delay", "signature-policy", "remove-signatures"], "");
      return [...imageTransportDest(scan.operands[1]), ...imageNamed(scan, "digestfile")];
    }
    if (sub === "commit") {
      const scan = imageScan(rest, ["authfile", "cert-dir", "creds", "format", "sign-by", "change", "cmd", "entrypoint", "env", "label", "onbuild", "port", "shell", "user", "volume", "workingdir", "author", "message", "compression-format", "encryption-key"], "cme");
      return imageTransportDest(scan.operands[1]);
    }
    if (sub === "login") return imageNamed(imageScan(rest, ["authfile", "username", "password", "cert-dir", "get-login"], "up"), "authfile");
    return [];
  },
  buildctl: (args) => {
    const [sub, rest] = imageSub(args, ["addr", "tlscacert", "tlscert", "tlskey", "tlsservername", "timeout"], "");
    if (sub !== "build") return [];
    const scan = imageScan(rest, ["output", "metadata-file", "frontend", "opt", "export-cache", "import-cache", "secret", "ssh", "allow", "trace"], "");
    return [...imageDestOutputs(imageNamed(scan, "output")), ...imageNamed(scan, "metadata-file")];
  },
  kaniko: (args) => imageNamed(imageScan(args, ["tarPath", "oci-layout-path", "digest-file", "image-name-with-digest-file", "image-name-tag-with-digest-file", "destination", "context", "dockerfile", "target", "build-arg", "label", "platform", "cache-repo", "cache-dir", "verbosity", "custom-platform", "build-arg-file", "ignore-path", "registry-mirror", "insecure-registry", "skip-tls-verify-registry", "image-fs-extract-retry", "push-retry", "snapshot-mode", "use-new-run"], ""), "tarPath", "oci-layout-path", "digest-file", "image-name-with-digest-file", "image-name-tag-with-digest-file"),
  ko: (args) => {
    const [sub, rest] = imageSub(args, [], "");
    if (!/^(?:build|publish)$/.test(sub)) return [];
    return imageNamed(imageScan(rest, ["tarball", "oci-layout-path", "image-refs", "tags", "platform", "base-import-paths", "labels", "annotations", "sbom", "working-dir", "jobs", "user-agent", "insecure-registry", "sbom-dir"], "t"), "tarball", "oci-layout-path", "image-refs", "sbom-dir");
  },
  skaffold: (args) => {
    const [sub, rest] = imageSub(args, ["verbosity", "interactive", "update-check", "survey"], "");
    if (sub === "build") return imageNamed(imageScan(rest, ["file-output", "filename", "platform", "tag", "profile", "namespace", "default-repo", "kube-context", "kubeconfig", "module", "modules", "platforms", "timeout", "wait-for-deletions-delay", "wait-for-deletions-max", "wait-for-deletions-timeout"], "f"), "file-output");
    if (sub === "render") return imageNamed(imageScan(rest, ["output", "filename", "profile", "namespace", "digest-source", "platform", "default-repo", "kube-context", "kubeconfig", "module", "modules", "set", "set-value-file", "tag", "verbosity"], "fo"), "o", "output");
    return [];
  },
  earthly: (args) => {
    const scan = imageScan(args, ["config", "platform", "build-arg", "secret", "ssh"], "");
    return scan.flags.has("artifact") && scan.operands.length >= 2 ? [scan.operands[1]!] : [];
  },
  crane: (args) => {
    const [sub, rest] = imageSub(args, ["platform", "verbose"], "");
    if (sub === "export" || sub === "pull") {
      const scan = imageScan(rest, ["platform", "format", "compression"], "");
      return scan.operands.length >= 2 ? [scan.operands[1]!] : [];
    }
    return [];
  },
  skopeo: (args) => {
    const [sub, rest] = imageSub(args, ["command-timeout", "override-arch", "override-os", "override-variant", "registries-conf", "registries-conf-dir", "tmpdir", "policy", "insecure-policy"], "");
    if (sub === "copy") {
      const scan = imageScan(rest, ["authfile", "src-authfile", "dest-authfile", "src-creds", "dest-creds", "src-cert-dir", "dest-cert-dir", "format", "multi-arch", "sign-by", "dest-compress-format", "dest-compress-level", "encryption-key", "decryption-key", "retry-times", "additional-tag", "image-parallel-copies", "quiet"], "");
      return imageTransportDest(scan.operands[1]);
    }
    if (sub === "sync") {
      const scan = imageScan(rest, ["authfile", "src", "dest", "src-authfile", "dest-authfile", "src-creds", "dest-creds", "src-cert-dir", "dest-cert-dir", "format", "sign-by", "dest-compress-format", "dest-compress-level", "retry-times", "image-parallel-copies"], "");
      const dest = imageNamed(scan, "dest")[0];
      return /^(?:dir|docker-archive|oci)$/.test(dest ?? "") && scan.operands.length >= 2 ? [scan.operands[1]!] : [];
    }
    if (sub === "login") return imageNamed(imageScan(rest, ["authfile", "username", "password", "cert-dir", "get-login"], "up"), "authfile");
    return [];
  },
  oras: (args) => {
    let [sub, rest] = imageSub(args, ["config", "registry-config"], "");
    if (sub === "manifest" || sub === "blob") {
      const [next, after] = imageSub(rest, [], "");
      sub = `${sub} ${next}`; rest = after;
    }
    if (sub === "pull") {
      const scan = imageScan(rest, ["output", "config", "platform", "concurrency", "registry-config", "username", "password", "cert-file", "key-file", "ca-file", "from-oci-layout-path", "to-oci-layout-path", "distribution-spec", "insecure"], "oup");
      const named = imageNamed(scan, "o", "output");
      return named.length ? named : scan.operands.length ? ["."] : [];
    }
    if (/^(?:fetch|manifest fetch|blob fetch)$/.test(sub)) {
      return imageNamed(imageScan(rest, ["output", "descriptor", "platform", "config", "registry-config", "username", "password", "cert-file", "key-file", "ca-file", "from-oci-layout-path", "distribution-spec", "insecure"], "oup"), "o", "output");
    }
    if (sub === "login") return imageNamed(imageScan(rest, ["registry-config", "config", "username", "password", "cert-file", "key-file", "ca-file", "insecure"], "up"), "registry-config", "config");
    return [];
  },
  pack: (args) => {
    let [sub, rest] = imageSub(args, [], "");
    if (sub === "buildpack" || sub === "extension") {
      const [next, after] = imageSub(rest, [], "");
      sub = `${sub} ${next}`; rest = after;
    }
    if (!/^(?:package|buildpack package|extension package)$/.test(sub)) return [];
    return imageNamed(imageScan(rest, ["output", "format", "path", "pull-policy", "builder", "config", "target", "platform", "label", "annotation", "network", "volume", "env", "buildpack", "extension", "descriptor", "group", "order", "pre"], "o"), "o", "output");
  },
  img: (args) => {
    const [sub, rest] = imageSub(args, ["state", "backend", "debug"], "");
    if (!/^(?:build|save|export)$/.test(sub)) return [];
    return imageNamed(imageScan(rest, ["output", "tag", "file", "platform", "build-arg", "label", "target", "network", "secret", "ssh", "cache-from", "cache-to", "format", "compress"], "otf"), "o", "output");
  },
  singularity: (args) => imageSingularity(args),
  apptainer: (args) => imageSingularity(args),
  umoci: (args) => {
    const [sub, rest] = imageSub(args, ["log-level", "quiet"], "");
    const scan = imageScan(rest, ["image", "layout", "uid-map", "gid-map", "config", "tag", "author", "created", "os", "architecture", "variant", "os.version", "os.features", "config.hostname"], "");
    if (sub === "unpack") return scan.operands.slice(-1);
    if (sub === "repack") return imageNamed(scan, "image").map((image) => image.replace(/:([^/:.]+)$/, ""));
    if (sub === "new" || sub === "init") return imageNamed(scan, "layout");
    return [];
  },

  // Virtual machines: the disk, appliance or package file is named; a snapshot inside a VM directory is not.
  "qemu-img": imageQemuImg,
  VBoxManage: (args) => {
    const [sub, rest] = imageSub(args, ["settingspw", "settingspwfile"], "");
    if (/^(?:createhd|createvdi|createmedium)$/.test(sub)) {
      return imageNamed(imageScan(rest, ["filename", "format", "size", "sizebyte", "variant", "property", "diffparent"], ""), "filename");
    }
    if (/^(?:clonehd|clonevdi|clonemedium|convertfromraw|convertdd)$/.test(sub)) {
      const scan = imageScan(rest, ["format", "variant", "inputformat", "outputformat"], "");
      return scan.operands.length >= 2 ? scan.operands.slice(-1) : [];
    }
    if (sub === "export") return imageNamed(imageScan(rest, ["output", "options", "ovf", "vsys", "product", "producturl", "vendor", "vendorurl", "eulafile", "description", "iso", "isoimage", "diskimage", "disk", "unit", "controller", "port", "device", "type", "format", "variant", "inputformat", "outputformat"], "o"), "o", "output");
    if (/^(?:modifyhd|modifymedium)$/.test(sub)) {
      const scan = imageScan(rest, ["resize", "resizebyte", "type", "move", "setuuid", "setparentuuid", "property", "description", "name", "location", "format", "variant", "inputformat", "outputformat"], "");
      return scan.options.has("resize") || scan.options.has("resizebyte") || scan.flags.has("compact") ? scan.operands.slice(0, 1) : [];
    }
    return [];
  },
  "vmware-vdiskmanager": (args) => {
    const scan = imageScan(args, [], "sat rnx".replace(" ", ""));
    if (scan.flags.has("p")) return [];
    return scan.operands.slice(0, 1);
  },
  vagrant: (args) => {
    const [sub, rest] = imageSub(args, [], "");
    if (sub !== "package") return [];
    const named = imageNamed(imageScan(rest, ["output", "base", "include", "vagrantfile", "provider", "no-tty"], ""), "output");
    return named.length ? named : ["package.box"];
  },
  tart: (args) => {
    const [sub, rest] = imageSub(args, [], "");
    if (sub !== "export") return [];
    const scan = imageScan(rest, ["concurrency"], "");
    return scan.operands.length >= 2 ? [scan.operands[1]!] : [];
  },
  limactl: (args) => {
    const [sub, rest] = imageSub(args, ["workdir"], "");
    if (sub !== "copy") return [];
    return imageCopyDest(imageScan(rest, ["backend", "quiet"], "rvq").operands);
  },

  // Disk and filesystem images: the image file is an operand or a named output, a dry run writes nothing.
  mkisofs: (args) => imageIso(args),
  genisoimage: (args) => imageIso(args),
  xorrisofs: (args) => imageIso(args),
  xorriso: (args) => {
    const scan = imageScan(args, ["outdev", "indev", "dev", "volid", "as", "map", "add", "pathspecs", "boot_image", "isohybrid-mbr", "isohybrid-gpt-basdat", "isohybrid-apm-hfsplus", "isohybrid-isohybrid", "o", "output", "V", "A", "P", "p", "b", "c", "e", "x", "exclude-list", "path-list", "iso-level", "input-charset", "output-charset", "ucs-level", "allow-lowercase", "allow-multidot", "allow-leading-dots", "allow-iso9660-filenames"], "oVAPpbcex", true);
    const outdev = imageNamed(scan, "outdev").filter((dev) => dev !== "stdio:");
    return [...outdev, ...imageNamed(scan, "o", "output")];
  },
  oscdimg: (args) => {
    const scan = imageScan(args, [], "lbhu");
    return scan.operands.length >= 2 ? scan.operands.slice(-1) : [];
  },
  mksquashfs: (args) => {
    const scan = imageScan(args, ["comp", "processors", "root-behaviour", "ef", "pf", "exclude-file", "action", "regex", "block_size", "compression-level", "dict-size", "filter", "fragment-size", "xattrs-exclude", "xattrs-include", "mkfs-time", "force-uid", "force-gid", "force-file-mode", "force-dir-mode", "help"], "bp");
    return scan.operands.length >= 2 ? scan.operands.slice(-1) : [];
  },
  unsquashfs: (args) => imageUnsquash(args),
  sasquatch: (args) => imageUnsquash(args),
  mke2fs: (args) => imageMkfs(args),
  mkswap: (args) => {
    const scan = imageScan(args, ["label", "uuid", "pagesize", "offset", "size", "type", "subtype", "help"], "LU p".replace(" ", ""));
    return scan.operands.slice(-1);
  },
  mkcramfs: (args) => {
    const scan = imageScan(args, ["edition", "name", "input", "output", "root-timestamp"], "en");
    return scan.operands.length >= 2 ? scan.operands.slice(-1) : [];
  },
  genext2fs: (args) => {
    const scan = imageScan(args, ["root", "device-table", "extra", "fs-size", "inodes", "num-inodes", "reserved-percentage", "label", "uuid", "bytes-per-inode", "inode-size", "journal-size", "features", "os", "creator-os", "mount-count", "max-mount-count", "check-interval", "last-check", "error-behavior", "default-mount-options", "hash-seed", "encoding", "encoding-flags", "project-id", "quota-type", "usrquota", "grpquota", "prjquota", "project"], "bdDefgiN");
    return scan.operands.slice(-1);
  },
  "mkfs.jffs2": (args) => imageNamed(imageScan(args, ["root", "output", "eraseblock", "sector-size", "pagesize", "compr", "compression-mode", "squash-perms", "root-timestamp"], "roeps"), "o", "output"),
  "mkfs.ubifs": (args) => imageNamed(imageScan(args, ["root", "min-io-size", "leb-size", "max-leb-cnt", "output", "compr", "compression-mode", "squash-perms", "root-timestamp"], "rmeco"), "o", "output"),
  ubinize: (args) => imageNamed(imageScan(args, ["output", "peb-size", "min-io-size", "sub-page-size", "vid-hdr-offset", "image-seq", "root-timestamp"], "opmsO"), "o", "output"),
  mkimage: (args) => {
    const scan = imageScan(args, ["arch", "os", "type", "comp", "addr", "ep", "name", "data", "dtc", "fit", "root-timestamp"], "AOTCandeDf");
    return scan.flags.has("l") ? [] : scan.operands.slice(-1);
  },
  mkbootimg: (args) => imageNamed(imageScan(args, ["kernel", "ramdisk", "second", "dtb", "output", "cmdline", "base", "pagesize", "os_version", "os_patch_level", "header_version", "vendor_boot", "dtb_offset", "kernel_offset", "ramdisk_offset", "second_offset", "tags_offset", "board", "id", "root-timestamp"], "o"), "o", "output"),
  dtc: (args) => imageNamed(imageScan(args, ["input", "output", "boot-cpu", "reserve", "align", "space", "phandle", "warning", "error", "root-timestamp"], "IOboR"), "o", "output"),
  simg2img: (args) => imagePairDest(args),
  img2simg: (args) => imagePairDest(args),
  avbtool: (args) => {
    const [sub, rest] = imageSub(args, [], "");
    if (!/^(?:make_vbmeta_image|make_vbmeta|add_hash_footer|add_hashtree_footer|append_vbmeta_image|extract_public_key|generate_test_image)$/.test(sub)) return [];
    return imageNamed(imageScan(rest, ["output", "algorithm", "key", "padding_size", "chain_partition", "include_descriptors_from_image", "flags", "rollback_index", "rollback_index_location", "prop", "prop_from_file", "kernel_cmdline", "root-timestamp"], ""), "output");
  },
  btrfs: (args) => {
    let [sub, rest] = imageSub(args, [], "");
    if (sub === "subvolume" || sub === "filesystem") {
      const [next, after] = imageSub(rest, [], "");
      sub = `${sub} ${next}`; rest = after;
    }
    if (sub === "subvolume snapshot") {
      const { operands } = imageScan(rest, ["uuid"], "");
      return operands.length >= 2 ? operands.slice(-1) : [];
    }
    if (sub === "subvolume create") return imageScan(rest, ["uuid", "qgroupid"], "").operands.slice(0, 1);
    if (sub === "filesystem mkfile") return imageScan(rest, ["size"], "s").operands.slice(-1);
    if (sub === "send") return imageNamed(imageScan(rest, ["file", "parent", "clone-src"], "fpc"), "f", "file");
    if (sub === "receive") return imageScan(rest, ["file", "max-errors"], "f").operands.slice(0, 1);
    if (sub === "image") {
      const { operands } = imageScan(rest, ["compress"], "c");
      return operands.length >= 2 ? operands.slice(-1) : [];
    }
    if (sub === "check") {
      const scan = imageScan(rest, ["super", "mode", "chunk-root", "tree-root", "progress", "qgroup-report"], "");
      return scan.flags.has("repair") ? scan.operands.slice(-1) : [];
    }
    return [];
  },
  cryptsetup: (args) => {
    const [sub, rest] = imageSub(args, ["timeout", "tries", "key-file", "keyfile-offset", "keyfile-size", "key-slot", "token-id", "token-type", "activate", "deactivate", "refresh", "resize", "status", "isLuks", "luksDump", "luksUUID", "luksFormat", "luksAddKey", "luksRemoveKey", "luksChangeKey", "luksKillSlot", "luksHeaderBackup", "luksHeaderRestore", "luksSuspend", "luksResume", "tcryptDump", "bitlkDump", "fvault2Dump", "open", "close", "erase", "reencrypt", "repair", "convert", "token", "benchmark", "help"], "");
    const scan = imageScan(rest, ["type", "cipher", "key-size", "hash", "iter-time", "uuid", "label", "subsystem", "sector-size", "align-payload", "header", "integrity", "header-backup-file", "key-file", "keyfile-offset", "keyfile-size", "key-slot", "token-id", "token-type", "timeout", "tries", "pbkdf", "pbkdf-force-iterations", "pbkdf-memory", "pbkdf-parallel", "pbkdf-type", "keyslot-key-size", "keyslot-cipher", "keyslot-hash", "keyslot-iter-time", "luks2-keyslots-size", "luks2-metadata-size"], "s");
    if (sub === "luksHeaderBackup") return imageNamed(scan, "header-backup-file");
    if (/^(?:luksFormat|luksAddKey|luksRemoveKey|luksChangeKey|luksKillSlot|luksHeaderRestore|reencrypt|erase|convert|repair|resize)$/.test(sub)) return scan.operands.slice(0, 1);
    return [];
  },
  e2fsck: (args) => imageFsck(args, "bBCEjlLt"),
  xfs_repair: (args) => {
    const scan = imageScan(args, ["maxmem", "options", "logdev", "root-timestamp"], "fm otl".replace(" ", ""));
    if (scan.flags.has("n")) return [];
    return [...imageNamed(scan, "f"), ...(imageNamed(scan, "f").length ? [] : scan.operands.slice(-1))];
  },
  debugfs: (args) => {
    const scan = imageScan(args, ["blocksize", "superblock", "command-file", "request", "data-source", "image", "root-timestamp"], "bsfRd");
    return scan.flags.has("w") ? scan.operands.slice(-1) : [];
  },
  dump: (args) => imageNamed(imageScan(args, ["file", "blocksize", "level", "root-timestamp"], "fb"), "f", "file"),
  restore: (args) => {
    const scan = imageScan(args, ["file", "symtable", "root-timestamp"], "fs");
    return (scan.flags.has("r") || scan.flags.has("x")) && imageNamed(scan, "f", "file").length ? ["."] : [];
  },
  cpio: (args) => {
    const scan = imageScan(args, ["file", "format", "output", "input", "owner", "pattern-file", "rename-script", "root-timestamp"], "FHOIE");
    if (scan.flags.has("o") || scan.flags.has("create")) return imageNamed(scan, "F", "O", "file", "output");
    if (scan.flags.has("p") || scan.flags.has("pass-through")) return scan.operands.slice(-1);
    if ((scan.flags.has("i") || scan.flags.has("extract")) && !scan.flags.has("t") && !scan.flags.has("list")) return ["."];
    return [];
  },
};

/** singularity/apptainer: build names its image first, pull names its file only when given one. */
function imageSingularity(args: string[]): string[] {
  const [sub, rest] = imageSub(args, ["config", "isolation", "network", "dns", "hostname", "home", "bind", "overlay", "scratch", "workdir", "pwd", "env", "env-file"], "B");
  if (sub === "build") {
    const scan = imageScan(rest, ["tmpdir", "arch", "section", "encryption", "passphrase", "pem-path", "library", "remote", "bind", "overlay", "scratch", "workdir", "pwd", "env", "env-file", "userns", "pid", "ipc", "uts", "net", "cgroups", "security", "selinux", "apparmor", "seccomp", "capabilities", "drop-caps", "add-caps", "no-privs", "allow-setuid", "contain", "containall", "cleanenv", "nv", "rocm"], "");
    return scan.operands.slice(0, 1);
  }
  if (sub === "pull") {
    const scan = imageScan(rest, ["name", "arch", "library", "remote", "tmpdir", "section", "encryption", "passphrase", "pem-path", "bind", "overlay", "scratch", "workdir", "pwd", "env", "env-file", "userns", "pid", "ipc", "uts", "net", "cgroups", "security", "selinux", "apparmor", "seccomp", "capabilities", "drop-caps", "add-caps", "no-privs", "allow-setuid", "contain", "containall", "cleanenv", "nv", "rocm"], "");
    return scan.operands.length >= 2 ? scan.operands.slice(0, 1) : [];
  }
  return [];
}

/** mkisofs and its spellings: `-o` names the ISO image, the operands are what goes into it. */
function imageIso(args: string[]): string[] {
  return imageNamed(imageScan(args, ["output", "volid", "appid", "publisher", "preparer", "sysid", "abstract", "biblio", "copyright", "exclude-list", "path-list", "iso-level", "input-charset", "output-charset", "ucs-level", "allow-lowercase", "allow-multidot", "allow-leading-dots", "allow-iso9660-filenames", "boot-info-table", "boot-load-size", "boot-load-seg", "eltorito-boot", "eltorito-catalog", "eltorito-alt-boot", "efi-boot", "isohybrid-mbr", "isohybrid-gpt-basdat", "isohybrid-apm-hfsplus", "isohybrid-isohybrid", "root-timestamp"], "oVAPpbcex"), "o", "output");
}

/** unsquashfs: `-d` names the extraction directory, otherwise `squashfs-root`; listing writes nothing. */
function imageUnsquash(args: string[]): string[] {
  const scan = imageScan(args, ["dest", "processors", "offset", "extract-file", "root-timestamp"], "dp o".replace(" ", ""));
  if (scan.flags.has("l") || scan.flags.has("s") || scan.flags.has("stat") || scan.flags.has("info") || scan.flags.has("ll")) return [];
  const named = imageNamed(scan, "d", "dest");
  return named.length ? named : scan.operands.length ? ["squashfs-root"] : [];
}

/** mkfs and mke2fs: the filesystem is written into the last operand, unless `-n` only shows what would happen. */
function imageMkfs(args: string[], labelN = false): string[] {
  const scan = imageScan(args, ["type", "label", "uuid", "root-directory", "extended-options", "feature", "inode-size", "num-inodes", "reserved-percentage", "ratio", "stride", "stripe-width", "bytes-per-inode", "journal-size", "features", "os", "creator-os", "mount-count", "max-mount-count", "check-interval", "last-check", "error-behavior", "default-mount-options", "hash-seed", "encoding", "encoding-flags", "project-id", "quota-type", "usrquota", "grpquota", "prjquota", "project"], labelN ? "tbL UdEOINmrsn".replace(" ", "") : "tbL UdEOINmrs".replace(" ", ""));
  if (!labelN && (scan.flags.has("n") || scan.flags.has("dry-run"))) return [];
  const { operands } = scan;
  return operands.length >= 2 && /^\d+[KMGT]?$/.test(operands.at(-1)!) ? operands.slice(-2, -1) : operands.slice(-1);
}

/** A filesystem checker repairs its operand in place, unless `-n` answers no to every repair. */
function imageFsck(args: string[], short: string): string[] {
  const scan = imageScan(args, ["superblock", "blocksize", "completion", "extended-options", "journal", "bad-blocks-file", "bad-blocks-add", "timing", "root-timestamp"], short);
  return scan.flags.has("n") || scan.flags.has("dry-run") ? [] : scan.operands.slice(-1);
}

/** A two-operand image converter: the second operand is the image it writes. */
function imagePairDest(args: string[]): string[] {
  const scan = imageScan(args, ["root-timestamp"], "");
  return scan.operands.length >= 2 ? scan.operands.slice(-1) : [];
}

/** The files one segment's container, virtual-machine or disk-image tool writes, before resolution. */
function imageWrites(words: string[]): string[] {
  const [verb, ...rest] = imageCommand(words);
  if (!verb || rest.some((word) => /^(?:--help|--version)$/.test(word)) || /^(?:help|version)$/.test(rest[0] ?? "")) return [];
  if (/^qemu-system-/.test(verb) || verb === "qemu-kvm") return imageTargets(imageQemuSystem(rest));
  if (/^mkfs\./.test(verb)) {
    if (verb === "mkfs.erofs") {
      const scan = imageScan(rest, ["compressors", "uuid", "label", "root-timestamp"], "zUL");
      return imageTargets(scan.operands.slice(0, 1));
    }
    if (verb === "mkfs.jffs2" || verb === "mkfs.ubifs") return imageTargets(IMAGE_TOOLS[verb]!(rest));
    return imageTargets(imageMkfs(rest, /^mkfs\.(?:vfat|fat|exfat|msdos)$/.test(verb)));
  }
  if (/^fsck(?:\.|$)/.test(verb)) return imageTargets(imageFsck(rest, "t"));
  const tool = IMAGE_TOOLS[verb];
  return tool ? imageTargets(tool(rest)) : [];
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the image file a container, virtual-machine or disk-image tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...imageWrites(words)]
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
