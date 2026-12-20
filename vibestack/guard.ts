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

/** One converter command's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface ConvertScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/** How one converter spells the options that take a value, so a setting is never mistaken for a file it writes. */
interface ConvertSpec {
  /** Long option names (without dashes) that take the next word, or `=value`, as their value. */
  values?: string[];
  /** Short option letters that take the rest of their word, or the next word, as their value. */
  short?: string;
  /** Long option names whose value is optional and only rides on `=`: `--mathjax[=URL]` never eats the next word, so `--mathjax -o gen/out.html` still names its output. */
  optional?: string[];
  /** The tool spells long options with one dash too: `ffmpeg -vf scale=…`, `pdflatex -jobname=x`, `gs -sDEVICE=pdfwrite`. */
  singleDash?: boolean;
  /** Where the converter writes, from its scan; empty when it only reads, prints, or writes somewhere unnameable. */
  writes: (scan: ConvertScan, args: string[]) => string[];
}

/**
 * Scan a converter's arguments past its settings' values, so `pandoc -f markdown -t html doc.md -o gen/doc.html`,
 * `magick in.png -resize 50% gen/out.jpg` and `ffmpeg -i in.mp4 -vf scale=640:-1 gen/out.mp4` write only what they
 * name: `--output=gen/x`, `--output gen/x` and `-ogen/x` all name the same setting, `--mathjax[=URL]` takes its
 * value only on `=` and never eats the next word, and `--` ends the options.
 * A stream specifier rides on its option (`-c:v libx264`, `-b:a 128k`) and takes a value the same way.
 */
function convertScan(args: string[], spec: ConvertSpec): ConvertScan {
  const values = new Set(spec.values ?? []), optional = new Set(spec.optional ?? []), short = spec.short ?? "";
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
      const takes = !optional.has(name) && (values.has(name) || values.has(name.split(":")[0]!) || (name.length === 1 && short.includes(name)));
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

/** A segment's command with a delegating runner taken off its front: `pnpm exec svgo`, `uv run weasyprint`, `bundle exec asciidoctor`. A package script (`pnpm run convert`) is not a converter and stays as it is. */
function convertCommand(words: string[]): string[] {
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
const convertOption = ({ options }: ConvertScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean).at(-1);

/** Every value an option was given, under any of its spellings. */
const convertOptions = ({ options }: ConvertScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/** Whether the scan carries any of these flags or valued options. */
const convertHas = ({ options, flags }: ConvertScan, ...names: string[]) => names.some((name) => flags.has(name) || options.has(name));

/** A file name a converter can be said to write: not stdout, a device, a URL, a stream, or a name only the shell can resolve. */
const convertTarget = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && target !== "/dev/null" && target !== "/dev/stdout"
  && !/[$`]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:pipe|fd|info|null|udp|tcp|rtmp|rtsp|srt|data):/i.test(target);

/** The usable targets among these, in order, each once. */
const convertTargets = (targets: (string | undefined)[]) => [...new Set(targets.filter(convertTarget))];

/** A path with its extension replaced: `gen/doc.md` and `pdf` are `gen/doc.pdf`; a name with none gains one. */
const convertStem = (file: string, extension: string) => {
  const dir = path.dirname(file), base = path.basename(file);
  const stem = base.includes(".") && !base.startsWith(".") ? base.slice(0, base.lastIndexOf(".")) : base;
  return path.join(dir, `${stem}.${extension}`);
};

/**
 * An exiftool output format string filled from one source file: `%d` its directory with a trailing slash, `%D`
 * without, `%f` its stem, `%F` its full name, `%e` its extension, `%E` the extension with its dot. Undefined
 * when the string carries none of those codes, so a bare `-w txt` reads as an extension instead. Copy-number
 * and per-tag codes (%c, %C, %t, %g, %s) stay as written; only exiftool itself could fill them.
 */
const exifName = (format: string, input: string) => {
  if (!/%[dDfFeE]/.test(format)) return undefined;
  const dir = path.dirname(input), base = path.basename(input);
  const stem = base.includes(".") && !base.startsWith(".") ? base.slice(0, base.lastIndexOf(".")) : base;
  const extension = stem === base ? "" : base.slice(stem.length + 1);
  const filled: Record<string, string> = {
    d: dir === "." ? "" : `${dir}/`, D: dir === "." ? "" : dir, f: stem, F: base,
    e: extension, E: extension ? `.${extension}` : "",
  };
  return format.replace(/%([dDfFeE%])/g, (code, letter: string) => letter === "%" ? "%" : filled[letter]!);
};

/** The last operand, when at least `least` operands stand before it as inputs: the output of `convert in out`, `qpdf in out`, `sox in out`. */
const convertLast = ({ operands }: ConvertScan, least = 1) => (operands.length > least ? [operands.at(-1)] : []);

/** The named output option, under any of its spellings: `-o`, `--output`, `--outfile`. */
const convertNamed = (scan: ConvertScan, ...names: string[]) => [convertOption(scan, ...names)];

/**
 * The media and document converters: each tool's settings that take a value, and where it writes — its named output,
 * its output operand, the file it rewrites in place, or the name it derives from its input. A form that only reads
 * (identify, ffprobe, `--check`, a dry run), prints to stdout, or names its output through the shell writes nothing
 * the guard can name.
 */
const CONVERT_TOOLS: Record<string, ConvertSpec> = {
  // Video and audio: the output is the operand the inputs and settings leave behind, or the named output.
  ...Object.fromEntries(["ffmpeg", "avconv"].map((name): [string, ConvertSpec] => [name, {
    singleDash: true,
    values: ["i", "f", "c", "codec", "vcodec", "acodec", "scodec", "map", "vf", "af", "filter", "filter_complex", "filter_complex_script", "ss", "to", "t", "r", "s", "aspect", "b", "q", "qscale", "crf", "preset", "tune", "profile", "level", "pix_fmt", "movflags", "metadata", "frames", "vframes", "aframes", "ar", "ac", "ab", "maxrate", "minrate", "bufsize", "g", "keyint_min", "sc_threshold", "pass", "passlogfile", "threads", "cpu-used", "deadline", "lag-in-frames", "tile-columns", "row-mt", "speed", "aq-mode", "x265-params", "x264opts", "vf", "af", "lavfi", "stream_loop", "itsoffset", "timestamp", "target", "vtag", "atag", "stag", "tag", "language", "disposition", "program", "streamid", "muxrate", "packetsize", "readrate", "seek_timestamp", "indexmem", "format", "sample_fmt", "channel_layout", "vol", "af", "audio_service_type", "force_key_frames", "enc_time_base", "bsf", "dframes", "sinks", "sources", "init_hw_device", "filter_hw_device", "hwaccel", "hwaccel_device", "vaapi_device", "v", "loglevel", "progress", "stats_period", "max_muxing_queue_size", "shortest_buf_duration", "fps_mode", "vsync", "async", "start_time", "recording_time", "output_ts_offset", "input_ts_offset", "itsscale", "dts_delta_threshold", "enc_time_base", "muxpreload", "muxdelay", "fpre", "pre", "vpre", "apre", "spre", "map_metadata", "map_chapters", "chapters", "attach", "dump_attachment", "scodec", "newaudio", "newvideo", "newsubtitle"],
    writes: (scan) => convertHas(scan, "h", "formats", "codecs", "encoders", "decoders", "filters", "devices", "protocols", "buildconf", "pix_fmts", "layouts", "sample_fmts", "colors", "bsfs")
      ? [] : [...scan.operands, convertOption(scan, "progress")],
  }])),
  HandBrakeCLI: {
    values: ["input", "output", "preset", "preset-import-file", "preset-import-gui", "title", "chapters", "angle", "start-at", "stop-at", "format", "encoder", "encoder-preset", "encoder-tune", "encoder-profile", "encoder-level", "quality", "vb", "width", "height", "crop", "loose-crop", "maxWidth", "maxHeight", "display-width", "pixel-aspect", "modulus", "decomb", "deinterlace", "detelecine", "denoise", "nlmeans", "nlmeans-tune", "chroma-smooth", "unsharp", "lapsharp", "deblock", "colorspace", "rotate", "pad", "scale", "audio", "aencoder", "audio-copy-mask", "audio-fallback", "ab", "aq", "ac", "mixdown", "normalize-mix", "drc", "gain", "audio-lang-list", "first-audio", "subtitle", "subtitle-forced", "subtitle-burned", "subtitle-default", "native-language", "srt-file", "srt-codeset", "srt-offset", "srt-lang", "ssa-file", "ssa-offset", "ssa-lang", "markers"],
    short: "ioZz",
    writes: (scan) => convertHas(scan, "preset-list", "title") && !convertOption(scan, "o", "output") ? [] : convertNamed(scan, "o", "output"),
  },
  mkvmerge: {
    values: ["output", "title", "default-language", "track-name", "language", "forced-display-flag", "track-enabled-flag", "default-track-flag", "hearing-impaired-flag", "visual-impaired-flag", "text-descriptions-flag", "original-flag", "commentary-flag", "sync", "cues", "default-duration", "fix-bitstream-timing-information", "compression", "attachments", "attach-file", "attachment-name", "attachment-mime-type", "attachment-description", "global-tags", "tags", "chapter-language", "chapter-charset", "chapters", "split", "link-to-previous", "link-to-next", "segmentinfo", "segment-uid", "track-order", "append-to", "timestamp-scale", "ui-language", "output-charset", "redirect-output", "command-line-charset", "priority", "probe-range-percentage", "min-timestamp", "engage", "debug", "output-format"],
    short: "o",
    writes: (scan) => convertHas(scan, "i", "identify-for-mmg", "identify-for-mkvtoolnix-gui", "list-types") ? [] : convertNamed(scan, "o", "output"),
  },
  mkvpropedit: {
    values: ["edit", "set", "delete", "add-attachment", "replace-attachment", "update-attachment", "delete-attachment", "attachment-name", "attachment-mime-type", "attachment-description", "tags", "chapters", "ui-language", "output-charset", "redirect-output", "command-line-charset", "priority"],
    writes: (scan) => convertHas(scan, "version") || !convertHas(scan, "set", "delete", "add-attachment", "replace-attachment", "update-attachment", "delete-attachment", "tags", "chapters")
      ? [] : scan.operands.slice(0, 1),
  },
  MP4Box: {
    singleDash: true,
    values: ["add", "cat", "new", "out", "brand", "rb", "ab", "created", "modified", "lang", "name", "copyright", "hint", "mtu", "rate", "scale", "single", "split", "split-size", "split-chunk", "split-ext", "dash", "dash-ctx", "segment-name", "segment-ext", "tmp", "rap", "subsegs-per-sidx", "sidx-keys", "bs-switching", "profile", "cp", "cprt", "chap", "itags", "udta", "xml", "set-meta", "rem", "raw", "raws", "dump", "dump-srt", "dump-xml", "dump-chap", "dump-udta", "dump-tx3g", "srt", "ttxt", "webvtt", "smil", "dref", "ref", "delay", "dur", "fadd", "add-image", "image", "cover", "info"],
    writes: (scan) => convertNamed(scan, "new", "out"),
  },
  sox: {
    values: ["combine", "buffer", "effects-file", "help-effect", "input-buffer", "plot", "replay-gain", "temp"],
    short: "rcebtvVo",
    writes: (scan) => {
      if (convertHas(scan, "h")) return [];
      const effects = new Set(["allpass", "band", "bandpass", "bandreject", "bass", "bend", "biquad", "channels", "chorus", "compand", "contrast", "dcshift", "deemph", "delay", "dither", "divide", "downsample", "earwax", "echo", "echos", "equalizer", "fade", "fir", "firfit", "flanger", "gain", "highpass", "hilbert", "input", "ladspa", "loudness", "lowpass", "mcompand", "mix", "noiseprof", "noisered", "norm", "oops", "output", "overdrive", "pad", "phaser", "pitch", "rate", "remix", "repeat", "reverb", "reverse", "riaa", "silence", "sinc", "spectrogram", "speed", "splice", "stat", "stats", "stretch", "swap", "synth", "tempo", "treble", "trim", "tremolo", "upsample", "vad", "vol"]);
      const at = scan.operands.findIndex((word) => effects.has(word));
      const files = at === -1 ? scan.operands : scan.operands.slice(0, at);
      const spectrogram = at !== -1 && scan.operands[at] === "spectrogram"
        ? [convertOption(scan, "o") ?? "spectrogram.png"] : [];
      return [...(files.length > 1 || (files.length === 1 && convertHas(scan, "n")) ? files.slice(-1) : []), ...spectrogram];
    },
  },
  lame: {
    values: ["preset", "tt", "ta", "tl", "ty", "tc", "tn", "tg", "ti", "tv", "pad-id3v2-size", "athaa-type", "athaa-sensitivity", "cwlimit", "comp", "scale", "scale-l", "scale-r", "gain", "out-dir"],
    short: "bBqVmfF",
    writes: (scan) => {
      if (convertHas(scan, "longhelp", "license", "genre-list")) return [];
      const [input, output] = scan.operands;
      if (!input) return [];
      const named = output ?? path.basename(convertStem(input, convertHas(scan, "decode") ? "wav" : "mp3"));
      const dir = convertOption(scan, "out-dir");
      return [dir && !output ? path.join(dir, named) : named];
    },
  },
  opusenc: {
    values: ["bitrate", "comp", "framesize", "expect-loss", "max-delay", "comment", "title", "artist", "album", "genre", "date", "tracknumber", "padding", "picture", "serial", "set-ctl-int"],
    writes: (scan) => convertHas(scan, "version") ? [] : convertLast(scan),
  },
  oggenc: {
    values: ["output", "bitrate", "min-bitrate", "max-bitrate", "quality", "resample", "advanced-encode-option", "title", "artist", "album", "tracknum", "date", "genre", "comment", "name", "serial"],
    short: "obmMq",
    writes: (scan) => {
      if (convertHas(scan, "version")) return [];
      const named = convertOption(scan, "o", "output");
      if (named) return [named];
      return scan.operands.map((input) => path.basename(convertStem(input, "ogg")));
    },
  },
  oggdec: {
    values: ["output"],
    short: "o",
    writes: (scan) => {
      if (convertHas(scan, "version")) return [];
      const named = convertOption(scan, "o", "output");
      if (named) return [named];
      return scan.operands.map((input) => path.basename(convertStem(input, "wav")));
    },
  },
  flac: {
    values: ["output-name", "output-prefix", "seekpoint", "skip", "until", "blocksize", "max-lpc-order", "qlp-coeff-precision", "rice-partition-order", "tag", "tag-from-file", "cue", "picture", "set-tag", "remove-tag", "import-tags-from", "export-tags-to", "padding"],
    short: "o",
    writes: (scan) => {
      if (convertHas(scan, "t", "test", "c", "stdout")) return [];
      const named = convertOption(scan, "o", "output-name");
      if (named) return [named];
      const prefix = convertOption(scan, "output-prefix");
      const extension = convertHas(scan, "d", "decode") ? "wav" : "flac";
      return scan.operands.map((input) => prefix ? `${prefix}${path.basename(convertStem(input, extension))}` : convertStem(input, extension));
    },
  },
  metaflac: {
    values: ["set-tag", "remove-tag", "import-tags-from", "export-tags-to", "import-picture-from", "export-picture-to", "add-seekpoint", "show-tag", "show-vc-field", "block-number", "data-format"],
    writes: (scan) => convertHas(scan, "version") || !convertHas(scan, "set-tag", "remove-tag", "remove-all-tags", "import-tags-from", "import-picture-from", "add-seekpoint", "add-replay-gain", "remove-replay-gain")
      ? convertNamed(scan, "export-tags-to", "export-picture-to") : [...scan.operands, ...convertOptions(scan, "export-tags-to", "export-picture-to")],
  },

  // Images: the last operand is the output, mogrify and the optimizers rewrite their operands, and the
  // single-purpose encoders name theirs with `-o` or a second operand.
  ...Object.fromEntries(["convert", "magick", "gm"].map((name): [string, ConvertSpec] => [name, {
    singleDash: true,
    values: ["adaptive-blur", "adaptive-resize", "adaptive-sharpen", "affine", "alpha", "annotate", "attenuate", "authenticate", "auto-threshold", "backdrop", "background", "bench", "bias", "black-point-compensation", "black-threshold", "blend", "blue-primary", "blue-shift", "blur", "border", "bordercolor", "brightness-contrast", "caption", "cdl", "channel", "channel-fx", "charcoal", "chop", "clip", "clip-mask", "clip-path", "clone", "clut", "colorize", "colormap", "colors", "colorspace", "combine", "comment", "compare", "complex", "compose", "composite", "compress", "connected-components", "contrast", "contrast-stretch", "convolve", "copy", "crop", "cycle", "decipher", "define", "delay", "delete", "density", "depth", "deskew", "direction", "displace", "dispose", "dissimilarity-threshold", "distort", "distribute-cache", "dither", "draw", "duplicate", "edge", "emboss", "encipher", "encoding", "endian", "evaluate", "evaluate-sequence", "extent", "extract", "family", "features", "fill", "filter", "font", "foreground", "format", "frame", "function", "fuzz", "fx", "gamma", "gaussian-blur", "geometry", "gravity", "green-primary", "hald-clut", "highlight-color", "hough-lines", "iconGeometry", "iconic", "implode", "insert", "intensity", "intent", "interlace", "interline-spacing", "interpolate", "interpolative-resize", "interword-spacing", "kerning", "kmeans", "label", "lat", "layers", "level", "level-colors", "limit", "linear-stretch", "linewidth", "liquid-rescale", "list", "local-contrast", "log", "loop", "lowlight-color", "map", "mask", "mattecolor", "maximum", "mean-shift", "median", "metric", "minimum", "mode", "modulate", "morph", "morphology", "motion-blur", "name", "noise", "opaque", "ordered-dither", "orient", "page", "paint", "path", "pause", "perceptible", "pointsize", "polaroid", "poly", "posterize", "precision", "preview", "print", "profile", "quality", "quantize", "raise", "random-threshold", "range-threshold", "read-mask", "red-primary", "regard-warnings", "region", "remap", "repage", "resample", "resize", "roll", "rotate", "sample", "sampling-factor", "scale", "scene", "seed", "segment", "selective-blur", "sepia-tone", "set", "shade", "shadow", "sharpen", "shave", "shear", "sigmoidal-contrast", "size", "sketch", "smush", "solarize", "sort-pixels", "splice", "spread", "statistic", "stretch", "stroke", "strokewidth", "style", "swap", "swirl", "text", "texture", "threshold", "thumbnail", "tile", "tile-offset", "tint", "title", "transparent", "transparent-color", "treedepth", "type", "undercolor", "units", "unsharp", "update", "view", "vignette", "virtual-pixel", "visual", "wave", "wavelet-denoise", "weight", "white-point", "white-threshold", "window", "window-group", "write", "write-mask"],
    writes: (scan, args) => {
      if (convertHas(scan, "list")) return [];
      const sub = scan.operands[0];
      if (name === "gm" || name === "magick") {
        if (sub === "identify" || sub === "compare" || sub === "version" || sub === "help") return [];
        if (sub === "mogrify") return mogrifyWrites(scan, args);
        if (sub !== undefined && ["convert", "composite", "montage", "animate", "display", "import", "stream", "conjure"].includes(sub)) {
          if (sub === "animate" || sub === "display" || sub === "conjure") return [];
          const rest = { ...scan, operands: scan.operands.slice(1) };
          return [...convertOptions(scan, "write"), ...convertLast(rest).map(stripFormat)];
        }
        if (name === "gm") return [];
      }
      return [...convertOptions(scan, "write"), ...convertLast(scan).map(stripFormat)];
    },
  }])),
  mogrify: {
    singleDash: true,
    values: ["format", "path", "resize", "quality", "thumbnail", "define", "set", "comment", "label", "profile", "density", "depth", "colorspace", "background", "gravity", "extent", "crop", "rotate", "alpha", "channel", "fill", "font", "pointsize", "draw", "annotate", "blur", "sharpen", "level", "gamma", "modulate", "border", "bordercolor", "frame", "shave", "scale", "sample", "resample", "units", "compress", "interlace", "sampling-factor", "type", "limit", "seed", "fuzz", "metric", "morphology", "distort", "evaluate", "fx", "function", "ordered-dither", "posterize", "quantize", "segment", "solarize", "threshold", "transparent", "unsharp", "vignette", "wave", "write"],
    writes: (scan, args) => mogrifyWrites(scan, args),
  },
  ...Object.fromEntries(["cwebp", "dwebp", "gif2webp", "img2webp", "webpmux"].map((name): [string, ConvertSpec] => [name, {
    singleDash: true,
    values: ["o", "q", "preset", "m", "size", "psnr", "sns", "f", "alpha_q", "alpha_filter", "alpha_method", "alpha_compression", "hint", "metadata", "z", "near_lossless", "set", "get", "frame", "loop", "bgcolor", "kmin", "kmax", "min_size", "mixed", "d", "resize", "crop"],
    writes: (scan) => convertHas(scan, "help", "version", "h", "V", "info") ? [] : convertNamed(scan, "o"),
  }])),
  ...Object.fromEntries(["avifenc", "avifdec", "cjxl", "djxl", "heif-convert", "heif-enc", "zopflipng"].map((name): [string, ConvertSpec] => [name, {
    values: ["output", "quality", "speed", "jobs", "depth", "min", "max", "minalpha", "maxalpha", "target-size", "target-psnr", "effort", "distance", "format", "iterations", "filters", "thumbnail", "yuv", "range", "tilerowslog2", "tilecolslog2", "autotiling", "codec", "premultiply", "grid", "clap", "irot", "imir", "pasp", "pixi", "alpha", "gainmap", "repetition", "duration", "timescale"],
    short: "oqsjde",
    writes: (scan) => {
      if (convertHas(scan, "help", "version", "h", "V", "info")) return [];
      const named = convertOption(scan, "o", "output");
      return named ? [named] : convertLast(scan);
    },
  }])),
  jpegtran: {
    singleDash: true,
    values: ["outfile", "copy", "restart", "scans", "maxmemory", "crop", "rotate", "flip", "transform", "grayscale", "arithmetic"],
    writes: (scan) => convertHas(scan, "help", "version") ? [] : convertNamed(scan, "outfile"),
  },
  "rsvg-convert": {
    values: ["output", "format", "width", "height", "background-color", "stylesheet", "zoom", "x-zoom", "y-zoom", "dpi-x", "dpi-y", "dpi", "page-width", "page-height", "left", "top", "export-id"],
    short: "ofwh",
    writes: (scan) => convertHas(scan, "help", "version") ? [] : convertNamed(scan, "o", "output"),
  },
  optipng: {
    singleDash: true,
    values: ["out", "dir", "log", "i", "o"],
    writes: (scan) => {
      if (convertHas(scan, "simulate")) return [];
      const named = convertOption(scan, "out");
      if (named) return [named];
      const dir = convertOption(scan, "dir");
      return scan.operands.map((input) => dir ? path.join(dir, path.basename(input)) : input);
    },
  },
  oxipng: {
    short: "o",
    values: ["out", "dir", "strip", "interlace", "bit-depth", "color-type", "deflate", "filters", "threads"],
    writes: (scan) => {
      if (convertHas(scan, "P", "d", "pretend", "dry-run", "stdout")) return [];
      const named = convertOption(scan, "out");
      if (named) return [named];
      const dir = convertOption(scan, "dir");
      return scan.operands.map((input) => dir ? path.join(dir, path.basename(input)) : input);
    },
  },
  jpegoptim: {
    short: "dmSt",
    values: ["dest", "max", "size", "threshold"],
    writes: (scan) => {
      if (convertHas(scan, "n", "noaction", "stdout", "h", "help", "version")) return [];
      const dir = convertOption(scan, "d", "dest");
      return scan.operands.map((input) => dir ? path.join(dir, path.basename(input)) : input);
    },
  },
  pngquant: {
    short: "o",
    values: ["output", "ext", "quality", "speed", "posterize"],
    optional: ["floyd"],
    writes: (scan) => {
      if (convertHas(scan, "version")) return [];
      const named = convertOption(scan, "o", "output");
      if (named) return [named];
      const ext = convertOption(scan, "ext") ?? "-fs8.png";
      return scan.operands.map((input) => ext.startsWith(".") ? convertStem(input, ext.slice(1)) : `${input.replace(/\.[^.]*$/, "")}${ext}`);
    },
  },
  gifsicle: {
    values: ["output", "colors", "color-method", "resize", "resize-width", "resize-height", "resize-fit", "resize-touch", "scale", "crop", "delay", "disposal", "transparent", "background", "comment", "name", "extension"],
    optional: ["dither", "lossy", "optimize", "loopcount"],
    short: "o",
    writes: (scan) => {
      if (convertHas(scan, "info", "explode", "explode-by-name")) return [];
      const named = convertOption(scan, "o", "output");
      if (named) return [named];
      return convertHas(scan, "b", "batch") ? scan.operands : [];
    },
  },
  svgo: {
    short: "iof",
    values: ["input", "output", "folder", "config", "enable", "disable", "datauri", "indent", "eol"],
    writes: (scan) => {
      if (convertHas(scan, "show-plugins")) return [];
      const named = convertOption(scan, "o", "output");
      if (named) return [named];
      const folder = convertOption(scan, "f", "folder");
      if (folder) return [folder];
      const input = convertOption(scan, "i", "input");
      return input ? [input] : scan.operands;
    },
  },
  exiftool: {
    values: ["o", "out", "ext", "extension", "if", "api", "config", "charset", "lang", "w", "w+", "w!", "w+!", "textOut", "textOut+", "textOut!", "textOut+!", "W", "W+", "W!", "W+!", "tagOut", "tagOut+", "tagOut!", "tagOut+!", "Wext", "tagOutExt", "geotag", "geotime", "fileOrder", "tagsFromFile", "srcfile", "d", "dateFormat", "sep", "echo", "echo2", "echo3", "echo4", "execute", "globalTimeShift", "stay_open"],
    singleDash: true,
    writes: (scan, args) => {
      if (convertHas(scan, "ver", "list", "listw", "listf", "listg", "listx")) return [];
      const assigns = args.some((word) => /^-[A-Za-z][\w:.-]*(?:[+-]?=|<)/.test(word) && !/^-(?:o|out|api|config|if|ext|charset|lang|d|sep|fileOrder|srcfile|tagsFromFile|geotag|geotime|w|W|textOut|tagOut|Wext|tagOutExt|echo\d?)[+!]*=/.test(word));
      const inputs = scan.operands.filter((input) => input !== "-");
      // A `-w`/`-W` sidecar name is a format string over each source file (`gen/%f.txt` beside `photo.jpg` is
      // `gen/photo.txt`); a bare `-w txt` replaces the source extension, and `-W`'s per-tag codes (%t, %g, %s)
      // stay in the name, since only the tag being written could fill them.
      const sidecars = [
        ...convertOptions(scan, "w", "w+", "w!", "w+!", "textOut", "textOut+", "textOut!", "textOut+!")
          .flatMap((format) => inputs.length ? inputs.map((input) => exifName(format, input) ?? convertStem(input, format.replace(/^\./, ""))) : format.includes("/") ? [format] : []),
        ...convertOptions(scan, "W", "W+", "W!", "W+!", "tagOut", "tagOut+", "tagOut!", "tagOut+!")
          .flatMap((format) => inputs.length ? inputs.map((input) => exifName(format, input) ?? format) : format.includes("/") ? [format] : []),
      ];
      // `-o` names one output file, a directory each source lands in, or a format string over each source.
      const named = convertOption(scan, "o", "out");
      const output = !named ? []
        : inputs.length && /%[dDfFeE]/.test(named) ? inputs.map((input) => exifName(named, input) ?? named)
        : inputs.length && named.endsWith("/") ? inputs.map((input) => path.join(named, path.basename(input)))
        : [named];
      // Renaming or moving a file writes its new name as well as touching the old one.
      const renamed = args.flatMap((word) => {
        const rename = /^-(fileName|directory)=(.+)$/i.exec(word);
        if (!rename || rename[2]!.includes("<")) return [];
        return inputs.map((input) => {
          const target = exifName(rename[2]!, input) ?? rename[2]!;
          return rename[1]!.toLowerCase() === "directory" ? path.join(target, path.basename(input))
            : target.includes("/") ? target : path.join(path.dirname(input), target);
        });
      });
      return [...sidecars, ...output, ...renamed,
        ...(named || !(assigns || convertHas(scan, "tagsFromFile", "geotag")) ? [] : scan.operands)];
    },
  },

  // Documents: a named output, a derived name beside the input or in the named directory, or stdout.
  pandoc: {
    values: ["from", "to", "output", "data-dir", "metadata", "metadata-file", "variable", "template", "css", "highlight-style", "syntax-definition", "include-in-header", "include-before-body", "include-after-body", "reference-doc", "reference-location", "pdf-engine", "pdf-engine-opt", "bibliography", "csl", "citation-abbreviations", "math-method", "syntax-highlighting", "extract-media", "resource-path", "request-header", "abbreviations", "eol", "wrap", "columns", "tab-stop", "dpi", "number-offset", "top-level-division", "slide-level", "markdown-headings", "default-image-extension", "filter", "lua-filter", "shift-heading-level-by", "base-header-level", "log", "help"],
    optional: ["mathjax", "katex", "webtex", "ignore-args"],
    short: "ftoVMHBAF",
    writes: (scan) => convertHas(scan, "dump-args")
      ? [] : [...convertNamed(scan, "o", "output"), convertOption(scan, "extract-media"), convertOption(scan, "log")],
  },
  ...Object.fromEntries(["libreoffice", "soffice"].map((name): [string, ConvertSpec] => [name, {
    values: ["convert-to", "outdir", "infilter", "convert-images-to", "accept", "unaccept", "pidfile", "language"],
    writes: (scan) => {
      const to = convertOption(scan, "convert-to");
      if (!to || convertHas(scan, "version")) return [];
      const extension = to.split(":")[0]!;
      const dir = convertOption(scan, "outdir");
      return scan.operands.map((input) => {
        const named = path.basename(convertStem(input, extension));
        return dir ? path.join(dir, named) : named;
      });
    },
  }])),
  typst: {
    values: ["root", "font-path", "input", "format", "ppi", "pages", "pdf-standard", "creation-timestamp", "features", "diagnostic-format", "color", "package-path", "package-cache-path", "cert", "field", "one", "target"],
    short: "f",
    writes: (scan) => {
      const [sub, input, output] = scan.operands;
      if (sub !== "compile" && sub !== "watch") return [];
      if (output) return [output];
      if (!input) return [];
      return [convertStem(input, convertOption(scan, "f", "format") ?? "pdf")];
    },
  },
  ...Object.fromEntries(["pdflatex", "xelatex", "lualatex", "latex", "tex", "pdftex", "luatex", "xetex", "platex", "uplatex"].map((name): [string, ConvertSpec] => [name, {
    singleDash: true,
    values: ["output-directory", "output-format", "jobname", "aux-directory", "interaction", "synctex", "fmt", "progname", "cnf-line", "translate-file", "default-translate-file", "kpathsea-debug", "mktex", "output-comment", "papersize", "enc", "src-specials"],
    writes: (scan) => {
      if (convertHas(scan, "kpathsea-version", "credits")) return [];
      const input = scan.operands[0];
      if (!input && !convertOption(scan, "jobname")) return [];
      const job = convertOption(scan, "jobname") ?? path.basename(convertStem(input!, ""));
      const stem = job.endsWith(".") ? job.slice(0, -1) : job;
      const dir = convertOption(scan, "output-directory") ?? ".";
      const auxDir = convertOption(scan, "aux-directory") ?? dir;
      const format = convertOption(scan, "output-format") ?? (name.includes("pdf") || name === "xelatex" || name === "lualatex" || name === "luatex" || name === "xetex" ? "pdf" : "dvi");
      const main = convertHas(scan, "draftmode") ? [] : [path.join(dir, `${stem}.${format}`)];
      return [...main, path.join(auxDir, `${stem}.aux`), path.join(auxDir, `${stem}.log`)];
    },
  }])),
  latexmk: {
    singleDash: true,
    values: ["output-directory", "outdir", "aux-directory", "auxdir", "jobname", "e", "r", "deps-out", "MF", "interaction", "view", "bibtex", "biber", "makeindex", "pdflatex", "lualatex", "xelatex", "latex"],
    writes: (scan) => {
      if (convertHas(scan, "c", "C", "CA", "CF", "commands", "showextraoptions")) return [];
      const dir = convertOption(scan, "output-directory", "outdir") ?? ".";
      const format = convertHas(scan, "dvi") ? "dvi" : convertHas(scan, "ps") ? "ps" : "pdf";
      return scan.operands.map((input) => path.join(dir, path.basename(convertStem(input, format))));
    },
  },
  asciidoctor: {
    short: "bdoDBar",
    values: ["backend", "doctype", "out-file", "destination-dir", "base-dir", "source-dir", "attribute", "require", "template-dir", "template-engine", "safe-mode", "failure-level", "log-level", "eruby"],
    writes: (scan) => {
      if (convertHas(scan, "version")) return [];
      const named = convertOption(scan, "o", "out-file");
      if (named) return [named];
      const dir = convertOption(scan, "D", "destination-dir");
      const backend = convertOption(scan, "b", "backend");
      const extension = backend === "docbook" ? "xml" : backend === "manpage" ? "1" : backend && backend !== "html" && backend !== "html5" ? backend : "html";
      return scan.operands.map((input) => {
        const namedFile = path.basename(convertStem(input, extension));
        return dir ? path.join(dir, namedFile) : path.join(path.dirname(input), namedFile);
      });
    },
  },
  ...Object.fromEntries(["rst2html", "rst2html4", "rst2html5", "rst2latex", "rst2xetex", "rst2odt", "rst2xml", "rst2pseudoxml", "rst2man", "rst2s5"].map((name): [string, ConvertSpec] => [name, {
    values: ["title", "source-url", "strip-elements-with-class", "strip-class", "report", "halt", "warnings", "input-encoding", "input-encoding-error-handler", "output-encoding", "output-encoding-error-handler", "language", "record-dependencies", "config", "template", "stylesheet", "stylesheet-path", "initial-header-level", "field-name-limit", "option-limit", "footnote-references", "attribution", "smartquotes-locales", "math-output", "documentoptions", "table-style", "graphicx-option", "latex-preamble", "document-class", "document-options", "hyperlink-color", "sectnum-xform", "section-prefix-for-enumerators", "section-enumerator-separator", "literal-block-env", "use-bibtex", "reference-label"],
    writes: (scan) => convertHas(scan, "version") ? [] : [...convertLast(scan), convertOption(scan, "record-dependencies"), convertOption(scan, "warnings")],
  }])),
  ...Object.fromEntries(["wkhtmltopdf", "wkhtmltoimage"].map((name): [string, ConvertSpec] => [name, {
    values: ["page-size", "page-width", "page-height", "margin-top", "margin-bottom", "margin-left", "margin-right", "orientation", "encoding", "user-style-sheet", "zoom", "dpi", "image-dpi", "image-quality", "quality", "width", "height", "crop-w", "crop-h", "crop-x", "crop-y", "format", "title", "header-left", "header-center", "header-right", "header-font-name", "header-font-size", "header-spacing", "footer-left", "footer-center", "footer-right", "footer-font-name", "footer-font-size", "footer-spacing", "header-html", "footer-html", "cover", "xsl-style-sheet", "cookie", "custom-header", "username", "password", "proxy", "bypass-proxy-for", "cache-dir", "cookie-jar", "allow", "window-status", "run-script", "javascript-delay", "viewport-size", "minimum-font-size", "outline-depth", "copies", "log-level"],
    writes: (scan) => convertHas(scan, "extended-help", "license", "manpage", "readme", "htmldoc", "pdfdoc") ? [] : convertLast(scan),
  }])),
  weasyprint: {
    short: "s",
    values: ["stylesheet", "media-type", "base-url", "attachment", "pdf-variant", "pdf-version", "pdf-identifier", "font-config", "jpeg-quality", "dpi", "cache-folder", "timeout", "allowed-protocols"],
    writes: (scan) => convertHas(scan, "info") ? [] : convertLast(scan),
  },
  qpdf: {
    values: ["password", "password-file", "encrypt", "pages", "split-pages", "overlay", "underlay", "stamp", "add-attachment", "remove-attachment", "copy-attachments-from", "stream-data", "compress-streams", "decode-level", "compression-level", "object-streams", "normalize-content", "ii-min-bytes", "keep-files-open-threshold", "job-json-file", "json-key", "json-object", "show-object", "rotate", "page-labels", "min-version", "force-version", "fallback-min-version"],
    writes: (scan) => {
      if (convertHas(scan, "license", "copyright", "check", "is-encrypted", "requires-password", "show-encryption", "show-encryption-key", "show-npages", "show-object", "show-xref", "show-linearization", "json")) return [];
      if (convertHas(scan, "replace-input")) return scan.operands.slice(0, 1);
      return scan.operands.length > 1 ? scan.operands.slice(-1) : convertHas(scan, "empty") ? scan.operands : [];
    },
  },
  gs: {
    singleDash: true,
    values: ["o", "sOutputFile", "sDEVICE", "permit-file-read", "permit-file-write", "permit-file-control", "permit-file-all"],
    writes: (scan) => convertHas(scan, "version") ? [] : convertNamed(scan, "sOutputFile", "o"),
  },
  pdftk: {
    values: ["input_pw", "output_pw", "owner_pw", "user_pw", "allow"],
    writes: (scan, args) => {
      const at = args.indexOf("output");
      return at !== -1 && args[at + 1] !== undefined ? [args[at + 1]] : [];
    },
  },
  pdfunite: { writes: (scan) => convertLast(scan, 1) },
  pdfseparate: {
    values: ["f", "l", "print-filenames"],
    short: "fl",
    writes: (scan) => scan.operands.length > 1 ? scan.operands.slice(-1) : [],
  },
  ...Object.fromEntries(["pdftoppm", "pdftocairo", "pdfimages"].map((name): [string, ConvertSpec] => [name, {
    values: ["f", "l", "r", "rx", "ry", "scale-to", "scale-to-x", "scale-to-y", "x", "y", "W", "H", "sz", "jpegopt", "tiffcompression", "aa", "aaVector", "opw", "upw", "paper", "paperw", "paperh", "sep", "icc"],
    short: "flrxyWH",
    writes: (scan) => convertHas(scan, "help", "version", "list") ? [] : scan.operands.length > 1 ? scan.operands.slice(-1) : [],
  }])),
  ...Object.fromEntries(["dot", "neato", "fdp", "twopi", "circo", "sfdp", "patchwork", "osage", "nop", "acyclic", "bcomps", "cluster", "diffimg", "dijkstra", "edgepaint", "gc", "gml2gv", "graphml2gv", "gvc", "gvcolor", "gvgen", "gvpack", "gvr", "mm2gv", "prune", "sccmap", "tred", "unflatten"].map((name): [string, ConvertSpec] => [name, {
    values: ["T", "o", "K", "G", "N", "E", "l", "v", "q", "x", "n", "s", "y", "c", "O", "P", "L", "d", "f", "i", "m", "u", "w"],
    short: "ToKGNEl",
    writes: (scan) => {
      if (convertHas(scan, "V", "help")) return [];
      const named = convertOption(scan, "o");
      if (named) return [named];
      if (!convertHas(scan, "O")) return [];
      const format = convertOption(scan, "T") ?? "dot";
      return scan.operands.map((input) => path.basename(`${input}.${format.split(":")[0]}`));
    },
  }])),
  inkscape: {
    short: "o",
    values: ["export-filename", "export-type", "export-area", "export-margin", "export-background", "export-background-opacity", "export-dpi", "export-width", "export-height", "export-id", "export-ps-level", "export-pdf-version", "export-png-color-mode", "export-png-compression", "export-png-antialias", "actions", "display", "query-id", "select"],
    writes: (scan) => convertHas(scan, "query-all", "query-x", "query-y", "query-width", "query-height") ? [] : convertNamed(scan, "o", "export-filename"),
  },
  plantuml: {
    singleDash: true,
    short: "ot",
    values: ["o", "output", "output-dir", "t", "format", "charset", "config", "nbthread", "timeout", "exclude", "pattern", "theme", "stdrpt"],
    writes: (scan) => {
      if (convertHas(scan, "checkonly", "syntax", "language", "pipe", "pipe-no-stderr", "computeurl", "decodeurl")) return [];
      const dir = convertOption(scan, "o", "output", "output-dir");
      const format = convertOption(scan, "t", "format") ?? [...scan.flags].find((flag) => /^t[a-z]+$/.test(flag))?.slice(1) ?? "png";
      return scan.operands.map((input) => {
        const named = path.basename(convertStem(input, format));
        return dir ? path.join(dir, named) : path.join(path.dirname(input), named);
      });
    },
  },
  mmdc: {
    values: ["input", "output", "theme", "width", "height", "backgroundColor", "configFile", "cssFile", "scale", "pdfFit", "puppeteerConfigFile", "outputFormat", "svgId", "iconPacks", "iconPacksNamesAndUrls"],
    short: "iotwHbcs",
    writes: (scan) => convertHas(scan, "version") ? [] : convertNamed(scan, "o", "output"),
  },
};

/** An ImageMagick output with its format prefix taken off: `png:gen/out` writes `gen/out`, `info:` and `-` write no file. */
function stripFormat(target: string): string {
  const match = /^([a-z][a-z0-9]*):(.+)$/i.exec(target);
  return match && !/^[a-z]$/i.test(match[1]!) ? match[2]! : target;
}

/** Where mogrify writes: each operand in place, or under `-path`, with `-format`'s extension. */
function mogrifyWrites(scan: ConvertScan, _args: string[]): string[] {
  if (convertHas(scan, "list")) return [];
  const dir = convertOption(scan, "path");
  const format = convertOption(scan, "format");
  const operands = scan.operands[0] === "mogrify" ? scan.operands.slice(1) : scan.operands;
  return operands.map((input) => {
    const named = format ? path.basename(convertStem(input, format)) : path.basename(input);
    return dir ? path.join(dir, named) : format ? path.join(path.dirname(input), named) : input;
  });
}

/** The files a media or document converter writes in one segment, each as named where it runs. */
function convertWrites(words: string[]): string[] {
  const [verb, ...args] = convertCommand(words);
  const spec = verb !== undefined && Object.hasOwn(CONVERT_TOOLS, verb) ? CONVERT_TOOLS[verb]! : undefined;
  if (!spec) return [];
  return convertTargets(spec.writes(convertScan(args, spec), args));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a media or document converter writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...convertWrites(words)]
      .filter(Boolean).map((target) => path.resolve(dir, target.replace(/^~(?=$|\/)/, os.homedir())));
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
