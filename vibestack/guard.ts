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

interface InfraSub {
  files?: string[];
  outLong?: string[];
  outShort?: string;
  outSingle?: string[];
  suffixSingle?: Record<string, string[]>;
  colonLong?: string[];
  commaEqLong?: string[];
  eqLong?: string[];
  eqShort?: string;
  multiOut?: string[];
  overrideWith?: string[];
  requireShort?: string;
  operandDir?: number;
  destOutLong?: string[];
  destOutShort?: string;
  operandDest?: number;
  destPrefixLong?: string[];
}

interface InfraSpec {
  subs: Record<string, InfraSub>;
  valueShorts?: string;
  multiValues?: string[];
}

const infraTable = (spec: InfraSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const INFRA: Record<string, InfraSpec> = Object.assign(Object.create(null), {
  "docker": {"subs":{"build":{"destOutLong":["output"],"destOutShort":"o"},"save":{"outLong":["output"],"outShort":"o"},"export":{"outLong":["output"],"outShort":"o"}},"valueShorts":"tf"},
  "docker buildx": {"subs":{"build":{"destOutLong":["output"],"destOutShort":"o"}},"valueShorts":"tf"},
  "docker image": {"subs":{"save":{"outLong":["output"],"outShort":"o"}}},
  "docker container": {"subs":{"export":{"outLong":["output"],"outShort":"o"}}},
  "docker compose": {"subs":{"convert":{"outLong":["output"],"outShort":"o"},"config":{"outLong":["output"],"outShort":"o"}},"valueShorts":"fp"},
  "docker-compose": {"subs":{"convert":{"outLong":["output"],"outShort":"o"},"config":{"outLong":["output"],"outShort":"o"}},"valueShorts":"fp"},
  "podman": {"subs":{"build":{"destOutLong":["output"],"destOutShort":"o"},"save":{"outLong":["output"],"outShort":"o"},"export":{"outLong":["output"],"outShort":"o"}},"valueShorts":"tf"},
  "podman image": {"subs":{"save":{"outLong":["output"],"outShort":"o"}}},
  "podman container": {"subs":{"export":{"outLong":["output"],"outShort":"o"}}},
  "podman generate": {"subs":{"kube":{"outLong":["filename"],"outShort":"f"}}},
  "podman kube": {"subs":{"generate":{"outLong":["filename"],"outShort":"f"}}},
  "buildah": {"subs":{"bud":{"destOutLong":["output"],"destOutShort":"o"},"build":{"destOutLong":["output"],"destOutShort":"o"},"push":{"operandDest":1}},"valueShorts":"tf"},
  "nerdctl": {"subs":{"build":{"destOutLong":["output"],"destOutShort":"o"},"save":{"outLong":["output"],"outShort":"o"},"export":{"outLong":["output"],"outShort":"o"}},"valueShorts":"tf"},
  "nerdctl image": {"subs":{"save":{"outLong":["output"],"outShort":"o"}}},
  "nerdctl container": {"subs":{"export":{"outLong":["output"],"outShort":"o"}}},
  "buildctl": {"subs":{"build":{"destOutLong":["output"]}},"valueShorts":""},
  "ctr": {"subs":{},"valueShorts":"n"},
  "ctr image": {"subs":{"export":{"operandDir":0}},"valueShorts":"n"},
  "ctr images": {"subs":{"export":{"operandDir":0}},"valueShorts":"n"},
  "skopeo": {"subs":{"copy":{"operandDest":1},"sync":{"destPrefixLong":["dest"]}}},
  "crane": {"subs":{"pull":{"operandDir":1},"export":{"operandDir":1},"append":{"outLong":["output"],"outShort":"o"}},"valueShorts":"bf"},
  "oras": {"subs":{"pull":{"outLong":["output"],"outShort":"o"},"fetch":{"outLong":["output"],"outShort":"o"}}},
  "oras blob": {"subs":{"fetch":{"outLong":["output"],"outShort":"o"}}},
  "oras manifest": {"subs":{"fetch":{"outLong":["output"],"outShort":"o"}}},
  "helm": {"subs":{"create":{"operandDir":0},"package":{"outLong":["destination"],"outShort":"d"},"template":{"outLong":["output-dir"]},"pull":{"outLong":["destination"],"outShort":"d"}},"valueShorts":"nf"},
  "helm repo": {"subs":{"add":{"outLong":["repository-config","repository-cache"]}}},
  "helmfile": {"subs":{"template":{"outLong":["output-dir"]},"fetch":{"outLong":["output-dir"],"outShort":"d"}},"valueShorts":"f"},
  "kubectl": {"subs":{"kustomize":{"outLong":["output"],"outShort":"o"}},"valueShorts":"f"},
  "kubectl config": {"subs":{"set-cluster":{"outLong":["kubeconfig"]},"set-context":{"outLong":["kubeconfig"]},"set-credentials":{"outLong":["kubeconfig"]},"use-context":{"outLong":["kubeconfig"]},"unset":{"outLong":["kubeconfig"]}}},
  "kustomize": {"subs":{"build":{"outLong":["output"],"outShort":"o"},"create":{"files":["kustomization.yaml"]},"edit":{"files":["kustomization.yaml"]}}},
  ...infraTable({"subs":{"plan":{"outSingle":["out"],"singleValues":["var","var-file","target","lock-timeout","parallelism","replace","backend-config","plugin-dir","chdir","platform"]},"apply":{"outSingle":["state-out","state"],"singleValues":["var","var-file","target","lock-timeout","parallelism","replace","backend-config","plugin-dir","chdir","platform"]},"destroy":{"outSingle":["state-out","state"],"singleValues":["var","var-file","target","lock-timeout","parallelism","replace","backend-config","plugin-dir","chdir","platform"]},"import":{"outSingle":["state-out","state"],"singleValues":["var","var-file","target","lock-timeout","parallelism","replace","backend-config","plugin-dir","chdir","platform"]},"init":{"files":[".terraform"],"singleValues":["var","var-file","target","lock-timeout","parallelism","replace","backend-config","plugin-dir","chdir","platform"]},"get":{"files":[".terraform/modules"],"singleValues":["var","var-file","target","lock-timeout","parallelism","replace","backend-config","plugin-dir","chdir","platform"]}},"valueShorts":""}, ["terraform", "tofu", "terragrunt"]),
  ...infraTable({"subs":{"lock":{"files":[".terraform.lock.hcl"]}}}, ["terraform providers", "tofu providers"]),
  ...infraTable({"subs":{"select":{"files":[".terraform/environment"]},"new":{"files":[".terraform/environment"]}}}, ["terraform workspace", "tofu workspace"]),
  "pulumi": {"subs":{"convert":{"outLong":["out"],"outShort":"o"},"new":{"outLong":["dir"],"outShort":"d"}},"valueShorts":"s"},
  "pulumi stack": {"subs":{"export":{"outLong":["file"],"outShort":"f"}},"valueShorts":"s"},
  "ansible-galaxy collection": {"subs":{"build":{"outLong":["output-path"]}}},
  "ansible-galaxy role": {"subs":{"init":{"operandDir":0}}},
  "vagrant": {"subs":{"package":{"outLong":["output"],"outShort":"o"},"init":{"files":["Vagrantfile"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"]}}},
  "skaffold": {"subs":{"build":{"outLong":["file-output"]},"render":{"outLong":["output"],"outShort":"o"},"init":{"files":["skaffold.yaml"]},"fix":{"files":["skaffold.yaml"],"outLong":["filename"],"outShort":"f","overrideWith":["filename","f"]}},"valueShorts":"pf"},
  "kind": {"subs":{},"valueShorts":"n"},
  "kind create": {"subs":{"cluster":{"outLong":["kubeconfig"]}}},
  "kind export": {"subs":{"logs":{"operandDir":0}}},
  "sam": {"subs":{"build":{"files":[".aws-sam/build"],"outLong":["build-dir"],"outShort":"b","overrideWith":["build-dir","b"]},"package":{"outLong":["output-template-file"]}}},
  "aws cloudformation": {"subs":{"package":{"outLong":["output-template-file"]}}},
  "cdk": {"subs":{"synth":{"files":["cdk.out"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"]}}},
  "cdktf": {"subs":{"synth":{"files":["cdktf.out"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"]},"get":{"files":[".gen"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"]}}},
  ...infraTable({"subs":{"package":{"files":[".serverless"],"outLong":["package"],"outShort":"p","overrideWith":["package","p"]},"create":{"outLong":["path"],"outShort":"p"}},"valueShorts":"ts"}, ["serverless", "sls"]),
  "ko": {"subs":{"build":{"outLong":["tarball"]}}},
  "apko": {"subs":{"build":{"operandDir":2}}},
  "melange": {"subs":{"build":{"outLong":["out-dir"]}}},
  "kbld": {"subs":{"":{"outLong":["lock-output"]}},"valueShorts":"f"},
  "imgpkg": {"subs":{"copy":{"outLong":["to-tar"]},"pull":{"outLong":["output"],"outShort":"o"}},"valueShorts":"i"},
});

const INFRA_VALUE_LONGS = new Set(["access-mode", "account-id", "additional-tag", "additional-tags", "all", "allocate-load-balancer-node-ports", "annotation", "api-version", "app-version", "architecture", "attest", "authfile", "b", "base", "bucket", "build-arg", "build-context", "build-dir", "builder", "cache", "cache-from", "cache-to", "capacity", "cert", "chart", "chart-name", "chart-version", "claim-name", "cluster", "cluster-ip", "cluster-name", "config", "configmap", "container", "containerfile", "context", "context-name", "creds", "decryption-key", "deployment", "dest", "dest-dir", "destination", "dir", "dockerfile", "encryption-key", "external-name", "external-traffic-policy", "f", "field-selector", "file", "file-output", "filename", "format", "from", "frontend", "function-name", "group", "health-check-node-port", "home", "host-path", "ignorefile", "image", "image-repository", "include", "ingress", "internal-traffic-policy", "ip-families", "ip-family-policy", "key", "key-prefix", "kind", "kube-context", "kubeconfig", "label", "language", "load", "load-balancer-ip", "local", "lock-output", "machine", "mount", "mount-path", "name", "namespace", "namespace-file", "network", "node-port", "o", "opt", "org-name", "os", "out", "out-dir", "output", "output-dir", "output-name", "output-path", "output-template-file", "override-arch", "override-os", "override-variant", "p", "package", "password", "path", "platform", "platform-arch", "platform-os", "platform-variant", "pod", "policy", "port", "prefix", "profile", "progress", "project-name", "protocol", "provenance", "provider", "publish-not-ready-addresses", "pull", "push", "region", "region-name", "registry-name", "registry-url", "release-name", "replicas", "repo", "repository", "repository-cache", "repository-config", "repository-url", "resource", "role-arn", "runtime", "runtime-name", "sbom", "secret", "secret-name", "selector", "server", "server-name", "service", "service-name", "session-affinity", "set", "set-file", "set-string", "sign-by", "sort-by", "source", "src", "ssh", "stack", "stack-name", "stage-name", "storage-class", "subresource", "tag", "tarball", "target", "target-port", "template", "template-file", "template-name", "template-path", "template-url", "tls-verify", "to-tar", "token", "traffic-policy", "type", "user", "user-name", "username", "vagrantfile", "values", "values-file", "variant", "verb", "version", "volume", "workdir"]);
const INFRA_SINGLE_VALUES = ["backend-config", "chdir", "lock-timeout", "out", "parallelism", "platform", "plugin-dir", "replace", "state", "state-out", "target", "var", "var-file"];
const INFRA_SUPPRESS = new Set(["help", "version", "dry-run", "dryrun", "print", "check", "list", "show", "validate-only"]);

interface InfraScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function infraScan(args: string[], valueShorts: string, multiOut: string[] = [], multiValues: string[] = []): InfraScan {
  const scan: InfraScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
  const put = (name: string, value: string) => {
    const list = scan.opts.get(name) ?? [];
    list.push(value);
    scan.opts.set(name, list);
  };
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (INFRA_VALUE_LONGS.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    const splitAt = body.search(/[=:]/);
    if (splitAt !== -1 && INFRA_SINGLE_VALUES.includes(body.slice(0, splitAt))) {
      put(body.slice(0, splitAt), body.slice(splitAt + 1));
      continue;
    }
    if (INFRA_SINGLE_VALUES.includes(body)) {
      if (args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(body, args[++i]!);
      else scan.flags.add(body);
      continue;
    }
    const multi = [...multiOut, ...multiValues].find((name) => body === name || body.startsWith(name + "=") || body.startsWith(name + ":"));
    if (multi) {
      const attached = body.slice(multi.length).replace(/^[:=]/, "");
      if (attached) put(multi, attached);
      else if (args[i + 1] !== undefined) put(multi, args[++i]!);
      continue;
    }
    const single = INFRA_SINGLE_VALUES.filter((name) => name.length > 1 && body.startsWith(name)).sort((a, b) => b.length - a.length)[0];
    if (single && /^(?:out|state|state-out)$/.test(single)) {
      put(single, body.slice(single.length).replace(/^[:=]/, ""));
      continue;
    }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (valueShorts.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^[:=]/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        else scan.flags.add(letter);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const infraLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/^(?:NONE|none|null|stdout|stderr|\/dev\/null|\/dev\/stdout|\/dev\/stderr)$/.test(target) && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function infraFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(infraLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}


const infraDest = (value: string): string | undefined => {
  const dest = /(?:^|,)dest=([^,]+)/.exec(value)?.[1];
  if (dest) return dest;
  if (/^type=local(?:,|$)/.test(value)) return ".";
  return value.includes("=") || value.includes(",") ? undefined : value;
};

const infraPrefixDest = (value: string): string | undefined => {
  const match = /^(docker-archive|oci-archive|oci|dir):(.+)$/.exec(value);
  if (!match) return undefined;
  const rest = match[2]!;
  return match[1] !== "dir" && rest.includes(":") ? rest.slice(0, rest.lastIndexOf(":")) : rest;
};

function infraWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? infraWrites(args.slice(at + 1)) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(INFRA, args[at]!) ? infraWrites(args.slice(at)) : [];
  }
  if (/^(?:uv|poetry|pipenv|hatch|pipx)$/.test(verb) && args[0] === "run") {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(INFRA, word) || (args[i + 1] !== undefined && Object.hasOwn(INFRA, word + " " + args[i + 1]))));
    return at === -1 ? [] : infraWrites(args.slice(at));
  }
  if (verb === "bundle" && args[0] === "exec") {
    return args[1] && Object.hasOwn(INFRA, args[1]) ? infraWrites(args.slice(1)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = {};
    const module = modules[args[1]!];
    return module ? infraWrites([module, ...args.slice(2)]) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(INFRA, word) || (args[i + 1] !== undefined && Object.hasOwn(INFRA, word + " " + args[i + 1]))));
    return at === -1 ? [] : infraWrites(args.slice(at));
  }
  const verbSpec = Object.hasOwn(INFRA, verb) ? INFRA[verb]! : undefined;
  const shortsOf = (spec: InfraSpec | undefined) => (spec?.valueShorts ?? "") +
    Object.values(spec?.subs ?? {}).map((sub) => (sub.outShort ?? "") + (sub.eqShort ?? "") + (sub.destOutShort ?? "")).join("");
  const multiOf = (spec: InfraSpec | undefined) => Object.values(spec?.subs ?? {}).flatMap((sub) => sub.multiOut ?? []);
  const first = infraScan(args, shortsOf(verbSpec), multiOf(verbSpec), verbSpec?.multiValues ?? []);
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  const threeWord = first.operands[1] ? verb + " " + first.operands[0] + " " + first.operands[1] : "";
  if (threeWord && Object.hasOwn(INFRA, threeWord)) { key = threeWord; subAt = 2; }
  else if (twoWord && Object.hasOwn(INFRA, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(INFRA, key) ? INFRA[key]! : undefined;
  if (!spec) return [];
  const named = first.operands[subAt];
  const subName = named !== undefined && Object.hasOwn(spec.subs, named) ? named : Object.hasOwn(spec.subs, "") ? "" : undefined;
  if (subName === undefined) return [];
  const sub = spec.subs[subName]!;
  const scan = infraScan(args, shortsOf(spec), multiOf(spec), spec.multiValues ?? []);
  const operands = scan.operands.slice(subAt + (subName === "" ? 0 : 1));
  if ([...scan.long].some((name) => INFRA_SUPPRESS.has(name))) return [];
  if (sub.requireShort && ![...sub.requireShort].some((letter) => scan.flags.has(letter))) {
    const explicitOnly = (sub.outLong ?? []).filter((name) => name === "log").flatMap((name) => scan.opts.get(name) ?? []);
    return infraFinish(explicitOnly);
  }
  const values = (name: string) => scan.opts.get(name) ?? [];
  const explicit: string[] = [];
  const explicitNames = new Set<string>();
  const addExplicit = (name: string, targets: (string | undefined)[]) => {
    explicitNames.add(name);
    explicit.push(...targets.filter((target): target is string => target !== undefined));
  };
  for (const name of sub.outLong ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.outShort ?? "") if (values(letter).length) addExplicit(letter, values(letter));
  for (const name of sub.outSingle ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const [name, suffixes] of Object.entries(sub.suffixSingle ?? {})) {
    for (const value of values(name)) addExplicit(name, suffixes.map((suffix) => value + suffix));
  }
  for (const name of sub.colonLong ?? []) {
    for (const value of values(name)) {
      for (const part of value.split(",")) {
        const colon = part.indexOf(":");
        if (colon !== -1) addExplicit(name, [part.slice(colon + 1)]);
      }
    }
  }
  for (const name of sub.commaEqLong ?? []) {
    for (const value of values(name)) {
      for (const part of value.split(",")) {
        const eq = part.indexOf("=");
        if (eq !== -1 && part.slice(0, eq) === "output") addExplicit(name, [part.slice(eq + 1)]);
      }
    }
  }
  for (const name of sub.eqLong ?? []) {
    for (const value of values(name)) {
      const eq = value.indexOf("=");
      if (eq !== -1) addExplicit(name, [value.slice(eq + 1)]);
    }
  }
  if (sub.eqShort) {
    for (const value of values(sub.eqShort)) {
      const eq = value.indexOf("=");
      if (eq !== -1) addExplicit(sub.eqShort, [value.slice(eq + 1)]);
    }
  }
  for (const name of sub.multiOut ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const name of sub.destOutLong ?? []) {
    for (const value of values(name)) {
      const dest = infraDest(value);
      if (dest) addExplicit(name, [dest]);
    }
  }
  for (const letter of sub.destOutShort ?? "") {
    for (const value of values(letter)) {
      const dest = infraDest(value);
      if (dest) addExplicit(letter, [dest]);
    }
  }
  for (const name of sub.destPrefixLong ?? []) {
    for (const value of values(name)) {
      const dest = infraPrefixDest(value);
      if (dest) addExplicit(name, [dest]);
    }
  }
  const overridden = (sub.overrideWith ?? []).some((name) => explicitNames.has(name));
  const joined = words.join(" ");
  explicit.sort((a, b) => (joined.indexOf(a) === -1 ? joined.length : joined.indexOf(a)) - (joined.indexOf(b) === -1 ? joined.length : joined.indexOf(b)));
  const targets: string[] = [...explicit];
  if (sub.files && !overridden) targets.push(...sub.files);
  if (sub.operandDir !== undefined) {
    const operand = operands[sub.operandDir];
    if (!infraLiteral(operand)) return [];
    targets.push(operand);
  }
  if (sub.operandDest !== undefined) {
    const dest = operands[sub.operandDest] ? infraPrefixDest(operands[sub.operandDest]!) : undefined;
    if (dest) targets.push(dest);
  }
  return infraFinish(targets);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...infraWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
