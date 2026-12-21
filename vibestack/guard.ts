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

interface CodegenSub {
  files?: string[];
  outLong?: string[];
  outShort?: string;
  multiOut?: string[];
  overrideWith?: string[];
  operandDir?: number;
  colonShort?: string;
}

interface CodegenSpec {
  subs: Record<string, CodegenSub>;
  valueShorts?: string;
  multiValues?: string[];
  knownFlags?: string[];
}

const codegenTable = (spec: CodegenSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const CODEGEN: Record<string, CodegenSpec> = Object.assign(Object.create(null), {
  "protoc": {"subs":{"":{"outLong":["cpp_out","csharp_out","java_out","kotlin_out","js_out","objc_out","php_out","python_out","pyi_out","ruby_out","rust_out","go_out","grpc_out","descriptor_set_out","dependency_out"]}},"valueShorts":"I"},
  "buf": {"subs":{"generate":{"outLong":["output"],"outShort":"o"},"build":{"outLong":["output"],"outShort":"o"},"export":{"outLong":["output"],"outShort":"o"}}},
  "thrift": {"subs":{"":{"outLong":["out"],"outShort":"o"}},"valueShorts":"I"},
  "thriftgo": {"subs":{"":{"outLong":["output-path"],"outShort":"o"}},"valueShorts":"g"},
  "flatc": {"subs":{"":{"outLong":["output-path"],"outShort":"o"}},"valueShorts":"I"},
  "capnp": {"subs":{"compile":{"colonShort":"o"}},"valueShorts":"I"},
  "avro-tools": {"subs":{"compile":{"operandDir":2},"idl2schemata":{"operandDir":1}}},
  ...codegenTable({"subs":{"generate":{"outLong":["output"],"outShort":"o"}},"valueShorts":"gitcpa"}, ["openapi-generator", "openapi-generator-cli"]),
  "swagger-codegen": {"subs":{"generate":{"outLong":["output"],"outShort":"o"}},"valueShorts":"lic"},
  "oapi-codegen": {"subs":{"":{"outShort":"o"}},"multiValues":["config","package","generate","exclude-tags","exclude-schemas","include-tags"],"knownFlags":["-old-config-style","-version"]},
  "openapi-typescript": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "openapi-ts": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"ic"},
  "kiota": {"subs":{"generate":{"outLong":["output"],"outShort":"o"}},"valueShorts":"ldnc"},
  "autorest": {"subs":{"":{"outLong":["output-folder"]}}},
  "redocly": {"subs":{"bundle":{"outLong":["output"],"outShort":"o"}}},
  "swagger-cli": {"subs":{"bundle":{"outLong":["outfile"],"outShort":"o"}},"valueShorts":"t"},
  "asyncapi generate": {"subs":{"fromTemplate":{"outLong":["output"],"outShort":"o"},"models":{"outLong":["output"],"outShort":"o"}}},
  "refitter": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "openapi-zod-client": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "relay-compiler": {"subs":{"":{"outLong":["artifactDirectory"]}}},
  "gqlgen": {"subs":{"init":{"files":["gqlgen.yml"]}}},
  "ent": {"subs":{"generate":{"files":["ent"],"outLong":["target"],"overrideWith":["target"]}}},
  "sqlc": {"subs":{"init":{"files":["sqlc.yaml"]}}},
  "mockgen": {"subs":{"":{"multiOut":["destination"]}},"multiValues":["source","package","imports","build_flags","self_package","copyright_file","aux_files"],"knownFlags":["-write_package_comment","-prog_only"]},
  "mockery": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "moq": {"subs":{"":{"multiOut":["out"]}},"multiValues":["pkg","formatter","dot-import"],"knownFlags":["-skip-ensure","-rm","-stub"]},
  "counterfeiter": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "stringer": {"subs":{"":{"multiOut":["output"]}},"multiValues":["type","trimprefix","tags"],"knownFlags":["-linecomment"]},
  "enumer": {"subs":{"":{"multiOut":["output"]}},"multiValues":["type","transform","trimprefix"],"knownFlags":["-json","-text","-yaml","-sql","-gqlgen","-values","-nocase","-force-lower"]},
  "go-bindata": {"subs":{"":{"outShort":"o"}},"multiValues":["pkg","prefix","tags","ignore","modtime","mode"],"knownFlags":["-nomemcopy","-nocompress","-debug","-dev","-memcopy"]},
  "statik": {"subs":{"":{"multiOut":["dest"]}},"multiValues":["src","p","ns","include","exclude","tags"],"knownFlags":["-f"]},
  ...codegenTable({"subs":{"":{"outLong":["output-base","output-dir"]}}}, ["deepcopy-gen", "client-gen", "lister-gen", "informer-gen"]),
  ...codegenTable({"subs":{"":{"outShort":"o"}},"valueShorts":"D","multiValues":["package","lib","encoding","message-format"],"knownFlags":["-visitor","-no-visitor","-listener","-no-listener","-atn","-long-messages","-depend"]}, ["antlr", "antlr4"]),
  "bison": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"bpLW"},
  "byacc": {"subs":{"":{"outShort":"o"}},"valueShorts":"bp"},
  "goyacc": {"subs":{"":{"outShort":"o"}},"valueShorts":"p"},
  "flex": {"subs":{"":{"outLong":["outfile"],"outShort":"o"}}},
  "re2c": {"subs":{"":{"outLong":["output","type-header"],"outShort":"ot"}}},
  "ragel": {"subs":{"":{"outShort":"o"}},"valueShorts":"IM"},
  "peggy": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "nearleyc": {"subs":{"":{"outShort":"o"}}},
  "jison": {"subs":{"":{"outShort":"o"}},"valueShorts":"m"},
  ...codegenTable({"subs":{"":{"multiOut":["OUTPUT_DIRECTORY"]}},"multiValues":["JDK_VERSION","GRAMMAR_ENCODING","STATIC","DEBUG_PARSER","DEBUG_LOOKAHEAD","DEBUG_TOKEN_MANAGER"]}, ["javacc", "jjtree"]),
  "tree-sitter": {"subs":{"generate":{"files":["src"],"outLong":["output"],"outShort":"o","overrideWith":["output","o"]},"build":{"outLong":["output"],"outShort":"o"}}},
  "pbjs": {"subs":{"":{"outLong":["out"],"outShort":"o"}},"valueShorts":"twp"},
  "pbts": {"subs":{"":{"outLong":["out"],"outShort":"o"}}},
  "quicktype": {"subs":{"":{"outLong":["out"],"outShort":"o"}}},
  "json2ts": {"subs":{"":{"operandDir":1}}},
  "datamodel-codegen": {"subs":{"":{"outLong":["output"]}}},
  "jsonschema2pojo": {"subs":{"":{"outLong":["target"],"outShort":"t"}},"valueShorts":"sp"},
  "go-jsonschema": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"p"},
  "ts-json-schema-generator": {"subs":{"":{"outLong":["out"]}}},
  "typescript-json-schema": {"subs":{"":{"outLong":["out"],"outShort":"o"}}},
  "ts-to-zod": {"subs":{"":{"operandDir":1}}},
  "bindgen": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "cbindgen": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"cl"},
  "uniffi-bindgen": {"subs":{"generate":{"outLong":["out-dir"]}}},
  "stubgen": {"subs":{"":{"outLong":["output-dir"],"outShort":"o"}},"valueShorts":"mp"},
  "swig": {"subs":{"":{"outShort":"o","multiOut":["outdir"]}},"valueShorts":"ID","multiValues":["module","package"],"knownFlags":["-python","-go","-javascript","-ruby","-java","-csharp","-lua","-perl","-php","-tcl","-ocaml","-r","-d","-xml","-c++","-c"]},
  "wasm-bindgen": {"subs":{"":{"outLong":["out-dir"]}}},
  "wit-bindgen": {"subs":{"":{"outLong":["out-dir"]}}},
  "rcc": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"n"},
  "uic": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "moc": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"IDf"},
  "glib-compile-resources": {"subs":{"":{"outLong":["target","dependency-file"]}}},
  "glib-compile-schemas": {"subs":{"":{"operandDir":0}}},
  "windres": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"iO"},
  "pkl": {"subs":{"eval":{"outLong":["output-path","multiple-output-dir"],"outShort":"om"}},"valueShorts":"f"},
  "jsonnet": {"subs":{"":{"outLong":["output-file","multi"],"outShort":"om"}},"valueShorts":"VAJ"},
  "nickel": {"subs":{"export":{"outLong":["output"],"outShort":"o"}}},
  "ytt": {"subs":{"":{"outLong":["output-files"]}},"valueShorts":"f"},
  "gomplate": {"subs":{"":{"outLong":["out","output-dir"],"outShort":"o"}},"valueShorts":"f"},
  "jinja2": {"subs":{"":{"outLong":["outfile"],"outShort":"o"}}},
  "handlebars": {"subs":{"":{"outLong":["output"],"outShort":"f"}},"valueShorts":"k"},
  "nunjucks-precompile": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"n"},
});

const CODEGEN_VALUE_LONGS = new Set(["abi", "acronym-style", "additional-namespace", "allowed-start-rules", "allowlist-function", "allowlist-type", "annotation-style", "api-client-name", "api-package", "artifact-id", "artifactDirectory", "async", "base-class", "blocklist-type", "c-name", "case", "class-name", "client", "compiler-flavor", "compress", "config", "connections", "context", "cpp_out", "crate", "csharp_out", "ctypes-prefix", "data-value", "data-value-file", "datasource", "default-enum-style", "define", "dependency", "dependency-file", "dependency_out", "description", "descriptor_set_out", "dir", "encoding", "expose", "expression", "ext", "ext-code", "ext-var", "extensions", "feature", "field", "file-prefix", "filename", "filename-ext", "filename-suffix", "format", "format-version", "gen", "generate", "generator-name", "global-property", "go-header-file", "go_out", "group-id", "group-strategy", "group-version", "grpc_out", "header-file", "id", "identifier", "import-path", "include", "include-dir", "input", "input-base", "input-dir", "input-dirs", "input-file", "input-file-type", "invoker-package", "java_out", "jpath", "js_out", "known", "kotlin_out", "lang", "language", "left-delim", "libdir", "library", "max-stack", "model-package", "module", "module-path", "module-type", "multi", "multiple-output-dir", "name", "name-prefix", "namespace", "o", "objc_out", "out", "out-dir", "out-name", "outfile", "outpkg", "output", "output-base", "output-dir", "output-file", "output-files", "output-folder", "output-format", "output-model-type", "output-package", "output-path", "output-pkg", "ownership", "package", "param", "pass", "path", "php_out", "plugin", "preprocessor", "project-dir", "proto_path", "pyi_out", "python_out", "raw-line", "renderer-options", "report", "report-states-for-rule", "resolve-extension", "right-delim", "root", "ruby_out", "rust-target", "rust_out", "schema", "search-path", "source", "source-type", "sourcedir", "src", "src-lang", "src-prefix", "storage", "structured-mime-types", "style", "tags", "target", "template", "threshold", "tla-code", "tla-var", "top-level", "translate-function", "tsconfig", "type", "type-header", "undefined", "version", "warnings", "wrap"]);
const CODEGEN_SUPPRESS = new Set(["help", "version", "dry-run", "dryrun", "print", "check", "list", "show", "validate-only"]);

interface CodegenScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function codegenScan(args: string[], valueShorts: string, multiOut: string[] = [], multiValues: string[] = [], knownFlags: string[] = []): CodegenScan {
  const scan: CodegenScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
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
      else if (CODEGEN_VALUE_LONGS.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    if (knownFlags.includes(word)) continue;
    const body = word.slice(1);
    const multi = [...multiOut, ...multiValues].find((name) => body === name || body.startsWith(name + "=") || body.startsWith(name + ":"));
    if (multi) {
      const attached = body.slice(multi.length).replace(/^[:=]/, "");
      if (attached) put(multi, attached);
      else if (args[i + 1] !== undefined) put(multi, args[++i]!);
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

const codegenLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/^(?:NONE|none|null|stdout|stderr|\/dev\/null|\/dev\/stdout|\/dev\/stderr)$/.test(target) && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function codegenFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(codegenLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}




function codegenWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? codegenWrites(args.slice(at + 1)) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(CODEGEN, args[at]!) ? codegenWrites(args.slice(at)) : [];
  }
  if (/^(?:uv|poetry|pipenv|hatch|pipx)$/.test(verb) && args[0] === "run") {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(CODEGEN, word) || (args[i + 1] !== undefined && Object.hasOwn(CODEGEN, word + " " + args[i + 1]))));
    return at === -1 ? [] : codegenWrites(args.slice(at));
  }
  if (verb === "bundle" && args[0] === "exec") {
    return args[1] && Object.hasOwn(CODEGEN, args[1]) ? codegenWrites(args.slice(1)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { "grpc_tools.protoc": "protoc", datamodel_code_generator: "datamodel-codegen" };
    const module = modules[args[1]!];
    return module ? codegenWrites([module, ...args.slice(2)]) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && (Object.hasOwn(CODEGEN, word) || (args[i + 1] !== undefined && Object.hasOwn(CODEGEN, word + " " + args[i + 1]))));
    return at === -1 ? [] : codegenWrites(args.slice(at));
  }
  const verbSpec = Object.hasOwn(CODEGEN, verb) ? CODEGEN[verb]! : undefined;
  const shortsOf = (spec: CodegenSpec | undefined) => (spec?.valueShorts ?? "") +
    Object.values(spec?.subs ?? {}).map((sub) => (sub.outShort ?? "") + (sub.colonShort ?? "")).join("");
  const multiOf = (spec: CodegenSpec | undefined) => Object.values(spec?.subs ?? {}).flatMap((sub) => sub.multiOut ?? []);
  const first = codegenScan(args, shortsOf(verbSpec), multiOf(verbSpec), verbSpec?.multiValues ?? [], verbSpec?.knownFlags ?? []);
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  const threeWord = first.operands[1] ? verb + " " + first.operands[0] + " " + first.operands[1] : "";
  if (threeWord && Object.hasOwn(CODEGEN, threeWord)) { key = threeWord; subAt = 2; }
  else if (twoWord && Object.hasOwn(CODEGEN, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(CODEGEN, key) ? CODEGEN[key]! : undefined;
  if (!spec) return [];
  const named = first.operands[subAt];
  const subName = named !== undefined && Object.hasOwn(spec.subs, named) ? named : Object.hasOwn(spec.subs, "") ? "" : undefined;
  if (subName === undefined) return [];
  const sub = spec.subs[subName]!;
  const scan = codegenScan(args, shortsOf(spec), multiOf(spec), spec.multiValues ?? [], spec.knownFlags ?? []);
  const operands = scan.operands.slice(subAt + (subName === "" ? 0 : 1));
  if ([...scan.long].some((name) => CODEGEN_SUPPRESS.has(name))) return [];
  const values = (name: string) => scan.opts.get(name) ?? [];
  const explicit: string[] = [];
  const explicitNames = new Set<string>();
  const addExplicit = (name: string, targets: (string | undefined)[]) => {
    explicitNames.add(name);
    explicit.push(...targets.filter((target): target is string => target !== undefined));
  };
  for (const name of sub.outLong ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.outShort ?? "") if (values(letter).length) addExplicit(letter, values(letter));
  for (const name of sub.multiOut ?? []) if (values(name).length) addExplicit(name, values(name));
  for (const letter of sub.colonShort ?? "") {
    for (const value of values(letter)) {
      const colon = value.indexOf(":");
      if (colon !== -1) addExplicit(letter, [value.slice(colon + 1)]);
    }
  }
  const overridden = (sub.overrideWith ?? []).some((name) => explicitNames.has(name));
  const joined = words.join(" ");
  explicit.sort((a, b) => (joined.indexOf(a) === -1 ? joined.length : joined.indexOf(a)) - (joined.indexOf(b) === -1 ? joined.length : joined.indexOf(b)));
  const targets: string[] = [...explicit];
  if (sub.files && !overridden) targets.push(...sub.files);
  if (sub.operandDir !== undefined) {
    const operand = operands[sub.operandDir];
    if (!codegenLiteral(operand)) return [];
    targets.push(operand);
  }
  return codegenFinish(targets);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...codegenWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
