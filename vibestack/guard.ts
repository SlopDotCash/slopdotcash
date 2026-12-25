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

interface ScannerSub {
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
}

interface ScannerSpec {
  subs: Record<string, ScannerSub>;
  valueShorts?: string;
  multiValues?: string[];
}

const scannerTable = (spec: ScannerSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const SCANNERS: Record<string, ScannerSpec> = Object.assign(Object.create(null), {
  "semgrep": {"subs":{"":{"outLong":["output","sarif-output"]},"scan":{"outLong":["output","sarif-output"]},"ci":{"outLong":["output","sarif-output"]}}},
  "codeql database": {"subs":{"create":{"operandDir":0},"analyze":{"outLong":["output"],"outShort":"o"},"interpret-results":{"outLong":["output"],"outShort":"o"}}},
  "bearer": {"subs":{"scan":{"outLong":["output"]}}},
  "njsscan": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "bandit": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"f"},
  "gosec": {"subs":{"":{"outSingle":["out"],"singleValues":["fmt","exclude","include","severity","confidence","tags","exclude-dir","exclude-generated"]}}},
  "brakeman": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"f"},
  "cppcheck": {"subs":{"":{"outLong":["output-file","plist-output"]}}},
  "clang-tidy": {"subs":{"":{"outLong":["export-fixes"]}}},
  "spotbugs": {"subs":{"":{"outSingle":["output"],"singleValues":["textui","html","xml","effort","threshold","exclude","include","auxclasspath","sourcepath"]}}},
  "pmd": {"subs":{"check":{"outLong":["report-file"],"outShort":"r"}},"valueShorts":"dRf"},
  "checkstyle": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"c"},
  "detekt": {"subs":{"":{"colonLong":["report"]}}},
  "infer": {"subs":{"":{"files":["infer-out"],"outLong":["results-dir"],"overrideWith":["results-dir"]},"run":{"files":["infer-out"],"outLong":["results-dir"],"overrideWith":["results-dir"]},"capture":{"files":["infer-out"],"outLong":["results-dir"],"overrideWith":["results-dir"]},"analyze":{"files":["infer-out"],"outLong":["results-dir"],"overrideWith":["results-dir"]}}},
  "devskim": {"subs":{"analyze":{"outLong":["output-file"]}}},
  "roslynator": {"subs":{"analyze":{"outLong":["output"]}}},
  "sourceanalyzer": {"subs":{"":{"outShort":"f"}},"valueShorts":"b"},
  "cx scan": {"subs":{"create":{"outLong":["output-path"]}}},
  "scancode": {"subs":{"":{"outLong":["json-pp","json","html","csv","spdx-tv","spdx-rdf","cyclonedx","yaml"]}}},
  "ort": {"subs":{"analyze":{"outLong":["output-dir"],"outShort":"o"},"evaluate":{"outLong":["output-dir"],"outShort":"o"},"report":{"outLong":["output-dir"],"outShort":"o"}}},
  "mypy": {"subs":{"":{"outLong":["html-report","xml-report","txt-report","cobertura-xml-report"]}}},
  "flake8": {"subs":{"":{"outLong":["output-file"]}}},
  "ruff": {"subs":{"":{"outLong":["output-file"]},"check":{"outLong":["output-file"]}}},
  "pylint": {"subs":{"":{"outLong":["output"]}}},
  "golangci-lint": {"subs":{"run":{"colonLong":["out-format"],"outLong":["output.json.path","output.html.path","output.checkstyle.path","output.junit-xml.path","output.sarif.path","output.code-climate.path"]}}},
  "ktlint": {"subs":{"":{"commaEqLong":["reporter"]}}},
  "sonar-scanner": {"subs":{"":{"files":[".scannerwork"]}},"valueShorts":"D"},
  "trivy": {"subs":{"fs":{"outLong":["output"],"outShort":"o"},"image":{"outLong":["output"],"outShort":"o"},"config":{"outLong":["output"],"outShort":"o"},"repo":{"outLong":["output"],"outShort":"o"},"rootfs":{"outLong":["output"],"outShort":"o"},"sbom":{"outLong":["output"],"outShort":"o"},"vm":{"outLong":["output"],"outShort":"o"},"kubernetes":{"outLong":["output"],"outShort":"o"}}},
  "grype": {"subs":{"":{"outLong":["file"]}},"valueShorts":"o"},
  "syft": {"subs":{"":{"eqLong":["output"],"eqShort":"o"},"packages":{"eqLong":["output"],"eqShort":"o"},"scan":{"eqLong":["output"],"eqShort":"o"}}},
  "cdxgen": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"t"},
  ...scannerTable({"subs":{"convert":{"outLong":["output-file"],"outShort":"o"},"merge":{"outLong":["output-file"],"outShort":"o"}}}, ["cyclonedx", "cyclonedx-cli"]),
  "osv-scanner": {"subs":{"":{"outLong":["output"],"outShort":"o"},"scan":{"outLong":["output"],"outShort":"o"}}},
  "pip-audit": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"fr"},
  "retire": {"subs":{"":{"outLong":["outputpath"]}}},
  "dependency-check": {"subs":{"":{"files":["reports"],"outLong":["out"],"overrideWith":["out"]}}},
  "snyk": {"subs":{"test":{"outLong":["json-file-output","sarif-file-output"]}}},
  "snyk code": {"subs":{"test":{"outLong":["json-file-output","sarif-file-output"]}}},
  "snyk container": {"subs":{"test":{"outLong":["json-file-output","sarif-file-output"]}}},
  "snyk iac": {"subs":{"test":{"outLong":["json-file-output","sarif-file-output"]}}},
  "gitleaks": {"subs":{"detect":{"outLong":["report-path"]},"git":{"outLong":["report-path"]},"dir":{"outLong":["report-path"]},"protect":{"outLong":["report-path"]}}},
  "checkov": {"subs":{"":{"outLong":["output-file-path"]}},"valueShorts":"df"},
  "tfsec": {"subs":{"":{"outLong":["out"]}}},
  "kics": {"subs":{"scan":{"outLong":["output"],"outShort":"o"}},"valueShorts":"p"},
  "kubescape": {"subs":{"scan":{"outLong":["output"],"outShort":"o"}}},
  "kube-bench": {"subs":{"":{"outLong":["outputfile"]},"run":{"outLong":["outputfile"]}}},
  "polaris": {"subs":{"audit":{"outLong":["output-file"]}}},
  "infracost": {"subs":{"breakdown":{"outLong":["out-file"]},"diff":{"outLong":["out-file"]}}},
  "prowler": {"subs":{"aws":{"outLong":["output-directory"],"outShort":"o"},"azure":{"outLong":["output-directory"],"outShort":"o"},"gcp":{"outLong":["output-directory"],"outShort":"o"},"kubernetes":{"outLong":["output-directory"],"outShort":"o"}}},
  "scoutsuite": {"subs":{"aws":{"outLong":["report-dir"]},"azure":{"outLong":["report-dir"]},"gcp":{"outLong":["report-dir"]}}},
  "steampipe": {"subs":{"check":{"outLong":["export"]}}},
  "nmap": {"subs":{"":{"outSingle":["oN","oX","oG","oS"],"suffixSingle":{"oA":[".nmap",".xml",".gnmap"]},"singleValues":["p","iL","script","exclude","exclude-ports","top-ports","scan-delay","max-rate","min-rate","source-port","g","e","S","D","spoof-mac","data-length","ttl","mtu","proxies","dns-servers","servicedb","versiondb","datadir"]}}},
  "masscan": {"subs":{"":{"outSingle":["oJ","oX","oG","oL","oB"],"singleValues":["p","ports","rate","source-ip","source-port","adapter-ip","adapter-port","excludefile","includefile","banners","retries","wait","seed","shards","range"]}}},
  "nuclei": {"subs":{"":{"outLong":["output","jsonl-export","sarif-export","markdown-export"],"outShort":"o","multiOut":["se"]}},"valueShorts":"utl"},
  "ffuf": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"uw","multiValues":["of"]},
  "gobuster": {"subs":{"dir":{"outLong":["output"],"outShort":"o"},"dns":{"outLong":["output"],"outShort":"o"},"vhost":{"outLong":["output"],"outShort":"o"},"fuzz":{"outLong":["output"],"outShort":"o"},"s3":{"outLong":["output"],"outShort":"o"},"gcs":{"outLong":["output"],"outShort":"o"}},"valueShorts":"uw"},
  "feroxbuster": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"u"},
  "dirsearch": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"ue"},
  "nikto": {"subs":{"":{"outSingle":["output"],"singleValues":["h","host","Format","Tuning","port","id","useragent","proxy","Plugins","maxtime","timeout","evasion","Cgidirs","Display","ssl","nossl"]}}},
  ...scannerTable({"subs":{"":{"outLong":["output-dir"]}},"valueShorts":"u"}, ["sqlmap", "sqlmap.py"]),
  ...scannerTable({"subs":{"":{"outShort":"rJxw"}},"valueShorts":"t"}, ["zap-baseline.py", "zap-full-scan.py", "zap-api-scan.py"]),
  "zaproxy": {"subs":{"":{"outSingle":["quickout"],"singleValues":["quickurl","cmd","config","dir","newsession","session","port","host"]}}},
  "wpscan": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"e"},
  "whatweb": {"subs":{"":{"outLong":["log-json","log-xml","log-verbose","log-sql"]}}},
  "wafw00f": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"f"},
  "sslscan": {"subs":{"":{"outLong":["xml"]}}},
  ...scannerTable({"subs":{"":{"outLong":["jsonfile","htmlfile","logfile","csvfile"]}}}, ["testssl.sh", "testssl"]),
  "sslyze": {"subs":{"":{"outLong":["json_out"]}}},
  "hydra": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"lP"},
  "hashcat": {"subs":{"":{"outLong":["outfile"],"outShort":"o"}},"valueShorts":"ma"},
  "john": {"subs":{"":{"outLong":["session"]}}},
  "tshark": {"subs":{"":{"outShort":"w"}},"valueShorts":"ri"},
  "tcpdump": {"subs":{"":{"outShort":"w"}},"valueShorts":"ri"},
  "dumpcap": {"subs":{"":{"outShort":"w"}},"valueShorts":"i"},
  "mitmdump": {"subs":{"":{"outLong":["save-stream-file"],"outShort":"w"}}},
  "afl-fuzz": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"i"},
  "bulk_extractor": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "foremost": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"i"},
  "scalpel": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"c"},
  "binwalk": {"subs":{"":{"outLong":["directory","log"],"requireShort":"eM"}}},
  "clamscan": {"subs":{"":{"outLong":["log"],"outShort":"l"}}},
  "lynis": {"subs":{"audit":{"outLong":["report-file"]}}},
  "hayabusa": {"subs":{"csv-timeline":{"outLong":["output"],"outShort":"o"},"json-timeline":{"outLong":["output"],"outShort":"o"},"logon-summary":{"outLong":["output"],"outShort":"o"},"pivot-keywords-list":{"outLong":["output"],"outShort":"o"}}},
  "chainsaw": {"subs":{"hunt":{"outLong":["output"],"outShort":"o"}}},
  "suricata": {"subs":{"":{"outShort":"l"}},"valueShorts":"cr"},
  "snort": {"subs":{"":{"outShort":"l"}},"valueShorts":"cr"},
  "vol": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"f"},
  "mobsfscan": {"subs":{"":{"outLong":["output"],"outShort":"o"}}},
  "apkleaks": {"subs":{"":{"outLong":["output"],"outShort":"o"}},"valueShorts":"f"},
  "jadx": {"subs":{"":{"outLong":["output-dir"],"outShort":"d"}}},
  "apktool": {"subs":{"d":{"outLong":["output"],"outShort":"o"},"decode":{"outLong":["output"],"outShort":"o"}}},
});

const SCANNER_VALUE_LONGS = new Set(["access-token", "account", "allow-list", "api-key", "app-token", "attack-type", "audit-path", "auth", "auths", "auxclasspath", "base-commit", "baseline", "baseline-file", "benchmark", "branch", "branch-name", "ca-file", "categories", "category", "cert-file", "certs", "cgidirs", "checks", "chunk-size", "cidr", "cipher", "cobertura-xml-report", "color", "commit", "commit-hash", "commit-id", "concurrency", "confidence", "confidences", "config", "config-file", "content-type", "cookie", "cookie-file", "csv", "csvfile", "cyclonedx", "data", "dataflow-traces", "datas", "days", "delay", "delimiter", "deny-list", "deployment-id", "directory", "display", "domain", "domains", "duration", "effort", "encoding", "enumerate", "evasions", "exclude", "exclude-dir", "exclude-extensions", "exclude-rules", "exclude-tags", "exclude-templates", "export", "export-fixes", "expression", "extensions", "external-checks-dir", "fail-on", "file", "filter", "format", "fragment", "framework", "frameworks", "glob", "group", "hash-type", "head-commit", "header", "headers", "host", "hosts", "html", "html-file", "html-report", "htmlfile", "ignore-file", "image", "image-format", "include", "include-extensions", "include-rules", "include-tags", "include-templates", "input", "input-file", "interactsh-server", "interface", "interval", "ip", "ip-address", "jobs", "json", "json-file", "json-file-output", "json-pp", "json_out", "jsonfile", "jsonl-export", "key-file", "keys", "language", "languages", "level", "limit", "line", "line-exclude", "line-filter", "line-match", "list-file", "locale", "log", "log-json", "log-level", "log-sql", "log-verbose", "log-xml", "logfile", "mapping", "markdown-export", "max-severity", "max-target-bytes", "maxtime", "merge-base", "method", "methods", "metrics", "min-severity", "mode", "modes", "name", "only", "only-rules", "optimization", "org", "origin", "origins", "os", "os-family", "os-name", "os-version", "out", "out-file", "out-format", "outfile", "outfile-format", "output", "output-dir", "output-directory", "output-file", "output-file-path", "output-format", "output-formats", "output-name", "output-path", "output.checkstyle.path", "output.code-climate.path", "output.html.path", "output.json.path", "output.junit-xml.path", "output.sarif.path", "outputfile", "outputpath", "password", "passwords", "path", "paths", "pattern", "patterns", "pkg-type", "plist-output", "plugin", "plugins", "ports", "pr-id", "pr-number", "private-key", "profile", "project", "project-name", "protocol", "protocols", "proxies", "proxy", "proxy-url", "public-key", "queries", "query", "range", "rate", "referer", "referers", "regex", "regex-exclude", "regex-filter", "regex-match", "region", "registry-url", "replacement", "repo", "repo-root-id", "report", "report-dir", "report-file", "report-format", "report-formats", "report-name", "report-path", "report-type", "reporter", "reporters", "resolver", "results-dir", "retries", "rule", "rules", "ruleset", "sarif", "sarif-export", "sarif-file", "sarif-file-output", "sarif-output", "save-stream-file", "scan-id", "scan-mode", "scanners", "scheme", "schemes", "script", "service", "services", "session", "session-file", "severities", "severity", "severity-filter", "size", "size-exclude", "size-filter", "size-match", "skip", "skip-check", "skip-framework", "skip-rules", "sni", "solution", "source-code", "source-ip", "source-port", "source-root", "sourcepath", "spdx-rdf", "spdx-tv", "status-code", "status-exclude", "status-filter", "status-match", "subdomain", "subdomains", "subscription", "suppression-file", "suppressions", "tag-filter", "tags", "target", "targets", "template", "template-author", "template-branch", "template-description", "template-dir", "template-file", "template-id", "template-name", "template-path", "template-repo", "template-severity", "template-tag", "template-tags", "template-type", "template-url", "template-version", "templates", "threads", "threshold", "timeout", "timing", "title", "tls-version", "token", "tokens", "tunings", "txt-report", "type", "url", "urls", "user", "user-agent", "user-agents", "useragents", "users", "validity", "var-file", "verbosity", "version-intensity", "vuln-type", "word", "word-exclude", "word-filter", "word-match", "wordlist", "wordlists", "workers", "workspace", "xml", "xml-file", "xml-report", "yaml"]);
const SCANNER_SINGLE_VALUES = ["Cgidirs", "D", "Display", "Format", "Plugins", "S", "Tuning", "adapter-ip", "adapter-port", "auxclasspath", "banners", "cmd", "confidence", "config", "data-length", "datadir", "dir", "dns-servers", "e", "effort", "evasion", "exclude", "exclude-dir", "exclude-generated", "exclude-ports", "excludefile", "fmt", "g", "h", "host", "html", "iL", "id", "include", "includefile", "max-rate", "maxtime", "min-rate", "mtu", "newsession", "nossl", "oA", "oB", "oG", "oJ", "oL", "oN", "oS", "oX", "out", "output", "p", "port", "ports", "proxies", "proxy", "quickout", "quickurl", "range", "rate", "retries", "scan-delay", "script", "seed", "servicedb", "session", "severity", "shards", "source-ip", "source-port", "sourcepath", "spoof-mac", "ssl", "tags", "textui", "threshold", "timeout", "top-ports", "ttl", "useragent", "versiondb", "wait", "xml"];
const SCANNER_SUPPRESS = new Set(["help", "version", "dry-run", "dryrun", "list", "show", "list-rules", "list-templates", "list-checks", "list-frameworks", "list-profiles", "list-benchmarks", "list-policies", "list-controls", "list-categories", "list-types", "list-kinds", "list-groups", "list-families", "list-variants", "list-versions", "list-releases", "list-builds", "list-revisions", "list-editions", "list-flavors"]);

interface ScannerScan {
  operands: string[];
  opts: Map<string, string[]>;
  long: Set<string>;
  flags: Set<string>;
}

function scannerScan(args: string[], valueShorts: string, multiOut: string[] = [], multiValues: string[] = []): ScannerScan {
  const scan: ScannerScan = { operands: [], opts: new Map(), long: new Set(), flags: new Set() };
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
      else if (SCANNER_VALUE_LONGS.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    const splitAt = body.search(/[=:]/);
    if (splitAt !== -1 && SCANNER_SINGLE_VALUES.includes(body.slice(0, splitAt))) {
      put(body.slice(0, splitAt), body.slice(splitAt + 1));
      continue;
    }
    if (SCANNER_SINGLE_VALUES.includes(body)) {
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
    const single = SCANNER_SINGLE_VALUES.filter((name) => name.length > 1 && body.startsWith(name)).sort((a, b) => b.length - a.length)[0];
    if (single && /^(?:o[A-Z]|output|quickout|out)$/.test(single)) {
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

const scannerLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/^(?:NONE|none|null|stdout|stderr|\/dev\/null|\/dev\/stdout|\/dev\/stderr)$/.test(target) && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|stdin|stdout|stderr|fd|pipe|clipboard):/i.test(target);

function scannerFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.filter(scannerLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}

function scannerWrites(words: string[]): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? scannerWrites(args.slice(at + 1)) : [];
  }
  if (/^(?:npx|pnpx|bunx)$/.test(verb) || (/^(?:npm|pnpm|yarn|bun)$/.test(verb) && /^(?:exec|dlx|x)$/.test(args[0] ?? ""))) {
    let at = /^(?:exec|dlx|x)$/.test(args[0] ?? "") ? 1 : 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--package|-p|--call|-c)$/.test(args[at]!)) at++;
    return args[at] && Object.hasOwn(SCANNERS, args[at]!) ? scannerWrites(args.slice(at)) : [];
  }
  if (/^(?:uv|poetry|pipenv|hatch|pipx)$/.test(verb) && args[0] === "run") {
    const at = args.findIndex((word, i) => i > 0 && Object.hasOwn(SCANNERS, word));
    return at === -1 ? [] : scannerWrites(args.slice(at));
  }
  if (verb === "bundle" && args[0] === "exec") {
    return args[1] && Object.hasOwn(SCANNERS, args[1]) ? scannerWrites(args.slice(1)) : [];
  }
  if (/^(?:python|python3|py)$/.test(verb) && args[0] === "-m" && args[1]) {
    const modules: Record<string, string> = { bandit: "bandit", pip_audit: "pip-audit", sqlmap: "sqlmap", semgrep: "semgrep" };
    const module = modules[args[1]!];
    return module ? scannerWrites([module, ...args.slice(2)]) : [];
  }
  if (/^(?:volta|mise|asdf|proto|devbox|flox|direnv)$/.test(verb) && /^(?:run|exec|activate)$/.test(args[0] ?? "")) {
    const at = args.findIndex((word, i) => i > 0 && Object.hasOwn(SCANNERS, word));
    return at === -1 ? [] : scannerWrites(args.slice(at));
  }
  const verbSpec = Object.hasOwn(SCANNERS, verb) ? SCANNERS[verb]! : undefined;
  const shortsOf = (spec: ScannerSpec | undefined) => (spec?.valueShorts ?? "") +
    Object.values(spec?.subs ?? {}).map((sub) => (sub.outShort ?? "") + (sub.eqShort ?? "")).join("");
  const multiOf = (spec: ScannerSpec | undefined) => Object.values(spec?.subs ?? {}).flatMap((sub) => sub.multiOut ?? []);
  const first = scannerScan(args, shortsOf(verbSpec), multiOf(verbSpec), verbSpec?.multiValues ?? []);
  let key = verb;
  let subAt = 0;
  const twoWord = first.operands[0] ? verb + " " + first.operands[0] : "";
  const threeWord = first.operands[1] ? verb + " " + first.operands[0] + " " + first.operands[1] : "";
  if (threeWord && Object.hasOwn(SCANNERS, threeWord)) { key = threeWord; subAt = 2; }
  else if (twoWord && Object.hasOwn(SCANNERS, twoWord)) { key = twoWord; subAt = 1; }
  const spec = Object.hasOwn(SCANNERS, key) ? SCANNERS[key]! : undefined;
  if (!spec) return [];
  const named = first.operands[subAt];
  const subName = named !== undefined && Object.hasOwn(spec.subs, named) ? named : Object.hasOwn(spec.subs, "") ? "" : undefined;
  if (subName === undefined) return [];
  const sub = spec.subs[subName]!;
  const scan = scannerScan(args, shortsOf(spec), multiOf(spec), spec.multiValues ?? []);
  const operands = scan.operands.slice(subAt + (subName === "" ? 0 : 1));
  if ([...scan.long].some((name) => SCANNER_SUPPRESS.has(name))) return [];
  if (sub.requireShort && ![...sub.requireShort].some((letter) => scan.flags.has(letter))) {
    const explicitOnly = (sub.outLong ?? []).filter((name) => name === "log").flatMap((name) => scan.opts.get(name) ?? []);
    return scannerFinish(explicitOnly);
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
  const overridden = (sub.overrideWith ?? []).some((name) => explicitNames.has(name));
  const joined = words.join(" ");
  explicit.sort((a, b) => (joined.indexOf(a) === -1 ? joined.length : joined.indexOf(a)) - (joined.indexOf(b) === -1 ? joined.length : joined.indexOf(b)));
  const targets: string[] = [...explicit];
  if (sub.files && !overridden) targets.push(...sub.files);
  if (sub.operandDir !== undefined) {
    const operand = operands[sub.operandDir];
    if (!scannerLiteral(operand)) return [];
    targets.push(operand);
  }
  return scannerFinish(targets);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...scannerWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
