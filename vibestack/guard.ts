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
 * A media converter's options: the short letters, `--long` names and single-dash `-long` names (ImageMagick,
 * optipng, MP4Box) whose value is a file or directory it writes, the options whose value is an input or a
 * setting to skip over, so `cwebp -resize 640 480 in.png -o gen/out.webp` and `optipng -o2 gen/in.png` (where
 * `-o` is the optimisation level, not an output) write only what they name, and option values worth capturing
 * because a default output is derived from them (a destination directory, a format, an extension).
 */
interface MediaSpec {
  short?: string; long?: string[]; single?: string[];
  skipShort?: string; skipLong?: string[]; skipSingle?: string[];
  captureShort?: string; captureLong?: string[]; captureSingle?: string[];
  pairsShort?: string; quadsShort?: string; pairsSingle?: string[]; quadsSingle?: string[]; flagSingle?: string[];
}
const MEDIA_OUTPUTS: Record<string, MediaSpec> = {
  lame: { skipShort: "bBqVms", skipLong: ["--preset", "--abr", "--tt", "--ta", "--tl", "--ty", "--tc", "--tn", "--tg", "--ti", "--tv", "--scale", "--resample", "--bitwidth"] },
  flac: { short: "o", long: ["--output-name"], captureLong: ["--output-prefix"], skipShort: "bST", skipLong: ["--blocksize", "--seekpoint", "--tag", "--tag-from-file", "--picture", "--cuesheet", "--serial-number", "--until", "--skip", "--cue", "--compression-level", "--max-lpc-order", "--qlp-coeff-precision", "--min-residual-partition-order", "--max-residual-partition-order", "--rice-partition-order", "--apodization", "--limit-min-bitrate", "--input-size", "--padding"] },
  oggenc: { short: "o", long: ["--output"], skipShort: "qbmMtaldcNG", skipLong: ["--quality", "--bitrate", "--min-bitrate", "--max-bitrate", "--title", "--artist", "--album", "--date", "--comment", "--tracknum", "--genre", "--raw-bits", "--raw-rate", "--raw-chan", "--raw-endianness", "--serial", "--resample", "--advanced-encode-option"] },
  oggdec: { short: "o", long: ["--output"] },
  opusenc: { skipLong: ["--bitrate", "--framesize", "--comp", "--expect-loss", "--max-delay", "--title", "--artist", "--album", "--comment", "--picture", "--raw-rate", "--raw-chan", "--raw-endianness", "--serial", "--padding", "--save-range"] },
  opusdec: { skipLong: ["--rate", "--gain", "--save-range"] },
  speexenc: { skipLong: ["--bitrate", "--abr", "--comp", "--nframes", "--title", "--author", "--comment"] },
  speexdec: {},
  mpg123: { short: "w", long: ["--wav", "--au", "--cdr", "--f32", "--s32"], skipShort: "boagfrnk", skipLong: ["--buffer", "--output", "--dev", "--audiodev", "--gain", "--scale", "--rate", "--skip", "--frames", "--encoding", "--list"] },
  mpg321: { short: "w", skipShort: "boa" },
  faad: { short: "o", skipShort: "sf" },
  fdkaac: { short: "o", long: ["--output"], skipShort: "bp", skipLong: ["--bitrate", "--bitrate-mode", "--profile", "--title", "--artist", "--album", "--genre", "--date", "--track", "--comment", "--composer", "--grouping", "--artwork", "--gapless-mode", "--bandwidth", "--raw-channels", "--raw-rate", "--raw-format"] },
  wavpack: { skipShort: "bw", skipLong: ["--bitrate", "--blocksize", "--bytes-per-sample", "--channel-mask", "--chunk-size", "--extra-mode", "--gain", "--predefined-tag", "--raw-pcm", "--sample-rate", "--skip", "--until", "--write-binary-tag", "--write-tag"] },
  wvunpack: { short: "o", long: ["--output"], skipLong: ["--bits-per-sample", "--raw-pcm", "--skip", "--until"] },
  twolame: { skipShort: "bm", skipLong: ["--bitrate", "--mode", "--preset", "--psymodel", "--ath", "--padding", "--scale", "--scale-l", "--scale-r"] },
  aften: { skipShort: "bq", skipLong: ["--bitrate", "--quality", "--acmod"] },
  cwebp: { short: "o", skipShort: "qmz", skipSingle: ["preset", "metadata", "alpha_q", "alpha_method", "alpha_filter", "filter", "sharpness", "near_lossless", "size", "psnr", "pass", "segments", "sns", "partition_limit", "pre", "blend_alpha", "hint"], flagSingle: ["lossless", "sharp_yuv", "strong", "nostrong", "mt", "exact", "af", "jpeg_like", "alpha_cleanup", "progress", "short", "quiet"], pairsSingle: ["resize"], quadsSingle: ["crop"] },
  dwebp: { short: "o", skipSingle: ["alpha"] },
  gif2webp: { short: "o", skipShort: "qm", skipSingle: ["metadata"] },
  img2webp: { short: "o", skipShort: "qm", skipSingle: ["d", "loop", "kmin", "kmax", "f", "metadata"] },
  webpmux: { short: "o", skipSingle: ["frame", "loop", "bgcolor", "dispose", "blend", "set", "get", "strip"], flagSingle: ["info"] },
  avifenc: { skipShort: "qsj", skipLong: ["--min", "--max", "--speed", "--quality", "--depth", "--yuv", "--cicp", "--range", "--tilerows", "--tilecols", "--jobs", "--exif", "--xmp", "--icc", "--codec", "--clap", "--pasp", "--irot", "--imir"] },
  avifdec: { skipShort: "j", skipLong: ["--jobs", "--depth", "--upscaling"] },
  cjxl: { skipShort: "qde", skipLong: ["--quality", "--distance", "--effort", "--num_threads", "--photon_noise", "--dec-hints", "--brotli_effort", "--iterations"] },
  djxl: { skipLong: ["--num_threads", "--output_format"] },
  "heif-enc": { short: "o", long: ["--output"], skipShort: "qp", skipLong: ["--quality", "--encoder", "--encoder-params", "--bit-depth", "--compression", "--thumbnail"] },
  "heif-convert": { skipLong: ["--quality"] },
  "heif-dec": { skipLong: ["--quality"] },
  jpegtran: { single: ["outfile"], skipSingle: ["copy", "rotate", "crop", "scale", "restart", "smooth", "sample", "dct", "maxmemory", "memdst"] },
  cjpeg: { single: ["outfile"], skipSingle: ["quality", "restart", "smooth", "sample", "dct", "maxmemory"] },
  djpeg: { single: ["outfile"], skipSingle: ["scale", "crop", "maxmemory"] },
  optipng: { captureSingle: ["out", "dir", "log"], skipShort: "o", skipSingle: ["strip", "keep"] },
  pngquant: { long: ["--output"], captureLong: ["--ext", "--output-dir"], skipLong: ["--quality", "--speed", "--posterize", "--map", "--remap"] },
  jpegoptim: { short: "d", long: ["--dest"], skipShort: "mS", skipLong: ["--max", "--size", "--threshold"] },
  pngcrush: { captureShort: "de", skipShort: "cglmwz", skipSingle: ["rem", "bkgd", "trns", "max", "gamma"], flagSingle: ["reduce", "brute", "fix", "force", "new", "noreduce", "oldtimestamp", "rle", "save", "speed", "srgb", "ow", "double_gamma", "huffman_only", "loco", "no_limits", "old", "pplt", "replace_gamma", "splt", "ster", "time_stamp", "version"], pairsSingle: ["res", "text"] },
  zopflipng: { skipLong: ["--iterations", "--splitting", "--filters"] },
  gifsicle: { short: "o", long: ["--output"], skipLong: ["--colors", "--resize", "--resize-width", "--resize-height", "--resize-touch", "--scale", "--crop", "--delay", "--loopcount", "--disposal", "--transparent", "--background", "--comment", "--extension", "--gamma", "--lossy", "--resize-method", "--dither", "--resize-colors"] },
  gifski: { short: "o", long: ["--output"], skipLong: ["--fps", "--quality", "--width", "--height", "--repeat", "--resize-w", "--resize-h", "--motion-quality", "--lossy-quality"] },
  potrace: { short: "o", long: ["--output"], skipShort: "brxWHaOtu", skipLong: ["--backend", "--resolution", "--xscale", "--yscale", "--width", "--height", "--alphamax", "--opttolerance", "--turdsize", "--unit", "--color", "--fillcolor"] },
  autotrace: { single: ["output-file"], skipSingle: ["output-format", "input-format", "color-count", "background-color", "corner-always-threshold", "corner-surround", "corner-threshold", "despeckle-level", "despeckle-tightness", "error-threshold", "filter-iterations", "line-reversion-threshold", "line-threshold", "tangent-surround"], flagSingle: ["centerline", "preserve-thin-lines", "remove-adjacent-corners"] },
  "rsvg-convert": { short: "o", long: ["--output"], skipShort: "whdpxyzfb", skipLong: ["--width", "--height", "--dpi-x", "--dpi-y", "--x-zoom", "--y-zoom", "--zoom", "--format", "--background-color", "--stylesheet", "--top", "--left", "--page-width", "--page-height"] },
  cairosvg: { short: "o", long: ["--output"], skipShort: "fWHsdb", skipLong: ["--format", "--output-width", "--output-height", "--scale", "--dpi", "--background", "--url"] },
  resvg: { skipShort: "whz", skipLong: ["--width", "--height", "--zoom", "--dpi", "--background", "--fit-to", "--resources-dir", "--font-family", "--font-size", "--serif-family", "--sans-serif-family", "--cursive-family", "--fantasy-family", "--monospace-family", "--use-fonts-dir", "--export-id", "--shape-rendering", "--text-rendering", "--image-rendering", "--stylesheet"] },
  inkscape: { short: "o", long: ["--export-filename"], captureLong: ["--export-type"], skipLong: ["--export-area", "--export-width", "--export-height", "--export-dpi", "--export-background", "--export-background-opacity", "--export-id", "--export-margin", "--actions", "--action-list", "--verb", "--select", "--export-css"] },
  svgo: { short: "o", long: ["--output"], captureShort: "fi", skipShort: "p", skipLong: ["--config", "--precision", "--datauri", "--eol", "--indent", "--exclude"] },
  scour: { short: "o", long: ["--out"], skipShort: "i", skipLong: ["--in", "--indent-type", "--indent-depth"] },
  HandBrakeCLI: { short: "o", long: ["--output"], skipShort: "ieqbwhas", skipLong: ["--input", "--preset", "--encoder", "--quality", "--vb", "--ab", "--arate", "--mixdown", "--encoder-preset", "--encoder-tune", "--encoder-profile", "--encoder-level", "--maxWidth", "--maxHeight", "--crop", "--modulus", "--display-width", "--par", "--rotate", "--denoise", "--sharpen", "--deblock", "--decomb", "--subtitle", "--subname", "--chapter", "--angle", "--title", "--format", "--start-at", "--stop-at", "--previews"] },
  mkvmerge: { short: "o", long: ["--output"], skipLong: ["--title", "--language", "--track-name", "--default-track", "--forced-track", "--compression", "--split", "--ui-language", "--command-line-charset", "--output-charset", "--priority", "--deterministic", "--link-to-previous", "--link-to-next", "--append-to", "--chapter-language", "--chapters", "--global-tags", "--tags", "--attachment-name", "--attachment-mime-type", "--attachment-description", "--attach-file", "--attach-file-once", "--split-duration", "--sync", "--default-duration", "--fix-bitstream-timing-information", "--nalu-size-length", "--blockadd", "--max-blockadd-id", "--reduce-to-core", "--remove-dialog-normalization-gain", "--timestamp-scale", "--cluster-length", "--meta-seek-size", "--seek-head-size", "--segment-uid", "--segment-filename", "--segment-title", "--previous-segment-uid", "--next-segment-uid", "--segmentinfo", "--max-audio-sync"] },
  ffmpegthumbnailer: { short: "o", skipShort: "isqt" },
  "darktable-cli": { skipLong: ["--width", "--height", "--core", "--configdir", "--library", "--tmpdir", "--cachedir", "--datadir", "--moduledir", "--localedir", "--luacmd", "--noiseprofiles"] },
  "rawtherapee-cli": { short: "o", skipShort: "cpj" },
  dcraw: { skipShort: "qHostbkSnm", pairsShort: "gC", quadsShort: "Ar", skipSingle: ["P", "K"] },
};

/** One converter command read as getopt reads it: `--output=x`, `--output x`, `-ox`, `-o x`, `-outfile x`, past the input options' values. */
function mediaScan(rest: string[], spec: MediaSpec): { values: string[]; operands: string[]; captured: Record<string, string[]> } {
  const { short = "", long = [], single = [], skipShort = "", skipLong = [], skipSingle = [], captureShort = "", captureLong = [], captureSingle = [], pairsShort = "", quadsShort = "", pairsSingle = [], quadsSingle = [], flagSingle = [] } = spec;
  const values: string[] = [], operands: string[] = [], captured: Record<string, string[]> = {};
  const capture = (name: string, value: string) => { (captured[name] ??= []).push(value); };
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--") { operands.push(...rest.slice(at + 1)); break; }
    if (word.startsWith("--") && word.length > 2) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      const value = eq === -1 ? rest[at + 1] : word.slice(eq + 1);
      if (long.includes(name)) { if (value) values.push(value); if (eq === -1) at++; }
      else if (captureLong.includes(name)) { if (value) capture(name, value); if (eq === -1) at++; }
      else if (skipLong.includes(name) && eq === -1) at++;
      continue;
    }
    if (word.startsWith("-") && word.length > 2) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(1) : word.slice(1, eq);
      if (flagSingle.includes(name)) continue;
      if (single.includes(name) || captureSingle.includes(name) || skipSingle.includes(name) || pairsSingle.includes(name) || quadsSingle.includes(name)) {
        const value = eq === -1 ? rest[at + 1] : word.slice(eq + 1);
        if (single.includes(name) && value) values.push(value);
        if (captureSingle.includes(name) && value) capture(name, value);
        if (eq === -1) at += quadsSingle.includes(name) ? 4 : pairsSingle.includes(name) ? 2 : 1;
        continue;
      }
    }
    if (word.startsWith("-") && word.length > 1) {
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        const tail = word.slice(j + 1);
        if (short.includes(letter) || captureShort.includes(letter) || skipShort.includes(letter) || pairsShort.includes(letter) || quadsShort.includes(letter)) {
          const value = tail.startsWith("=") ? tail.slice(1) : tail || rest[at + 1];
          if (short.includes(letter) && value) values.push(value);
          if (captureShort.includes(letter) && value) capture(letter, value);
          if (!tail) at += quadsShort.includes(letter) ? 4 : pairsShort.includes(letter) ? 2 : 1;
          break;
        }
      }
      continue;
    }
    operands.push(word);
  }
  return { values: values.filter((value) => value && value !== "-"), operands, captured };
}

/** A converter's input with its extension swapped for the output's: `media/in.wav` encoded as MP3 is `media/in.mp3`. */
const mediaDerived = (input: string, extension: string) => input.replace(/\.[^/.]+$/, "") + `.${extension}`;
/** The first captured value under any of `names`. */
const mediaFirst = (captured: Record<string, string[]>, ...names: string[]) => names.map((name) => captured[name]?.[0]).find(Boolean);

/** An ImageMagick output operand as the file it names: `png:gen/out.png` is `gen/out.png`; `null:`, `info:` and `-` name no file. */
const magickOutput = (operand: string): string | undefined => {
  if (!operand || operand === "-" || /^(?:null|info|fd|txt|histogram|preview|show|win|x):/.test(operand)) return undefined;
  const prefixed = /^([a-z][a-z0-9]*):(.+)$/i.exec(operand);
  if (prefixed && /^(?:png|jpg|jpeg|gif|webp|avif|tiff?|bmp|svg|pdf|ico|ppm|pgm|pnm|pam|heic|jxl|mp4|mov|avi|mkv|webm|ps|eps|miff|magick)$/i.test(prefixed[1]!)) return prefixed[2];
  return operand;
};

/** ImageMagick's options: single-dash names, most taking a value, `-write` naming an extra file and `-path`/`-format` where mogrify puts its output. */
const MAGICK_SPEC: MediaSpec = {
  captureSingle: ["write", "path", "format"],
  flagSingle: ["append", "average", "clamp", "contrast", "identify", "ping", "quiet", "regard-warnings", "render", "respect-parenthesis", "silent", "synchronize", "taint", "unique", "verbose", "version", "monitor", "moments", "features", "mosaic", "negate", "normalize", "strip", "flip", "flop", "transpose", "transverse", "monochrome", "auto-orient", "equalize", "enhance", "despeckle", "antialias", "fft", "ift"],
  skipSingle: ["resize", "quality", "density", "font", "pointsize", "fill", "stroke", "strokewidth", "background", "gravity", "crop", "rotate", "extent", "thumbnail", "define", "set", "label", "comment", "profile", "depth", "colorspace", "units", "compress", "sampling-factor", "interlace", "type", "alpha", "channel", "evaluate", "function", "level", "gamma", "brightness-contrast", "modulate", "sharpen", "blur", "gaussian-blur", "unsharp", "scale", "sample", "liquid-rescale", "distort", "morphology", "convolve", "limit", "size", "geometry", "page", "border", "frame", "raise", "shave", "chop", "splice", "roll", "swirl", "implode", "wave", "spread", "noise", "paint", "charcoal", "edge", "emboss", "sepia-tone", "solarize", "threshold", "posterize", "ordered-dither", "remap", "debug", "clone", "delete", "insert", "duplicate", "sigmoidal-contrast", "contrast-stretch", "linear-stretch", "adaptive-resize", "adaptive-sharpen", "adaptive-blur", "adaptive-threshold", "lat", "canny", "hough-lines", "mean-shift", "mode", "median", "statistic", "evaluate-sequence", "complex", "fx", "window", "map", "storage-type", "metric", "tile", "mode", "virtual-pixel", "option", "caption", "kerning", "interline-spacing", "interword-spacing", "style", "stretch", "weight", "family", "encoding", "direction", "align", "undercolor", "box", "draw", "annotate", "background", "blend", "blue-primary", "bordercolor", "borderwidth", "brightness", "channel-fx", "colorize", "colors", "compose", "cycle", "decipher", "encipher", "endian", "extract", "family", "filter", "floodfill", "foreground", "frame", "fuzz", "green-primary", "highlight-color", "implode", "intensity", "intent", "lat", "mattecolor", "opaque", "ordered-dither", "orient", "paint", "point", "polaroid", "preview", "print", "process", "quantize", "raise", "red-primary", "region", "repage", "roll", "rotate", "sampling-factor", "scene", "seed", "segment", "selective-blur", "sepia-tone", "set", "shade", "shadow", "shared-memory", "shear", "sigmoidal-contrast", "sketch", "solarize", "sparse-color", "splice", "spread", "statistic", "stretch", "stroke", "strokewidth", "style", "support", "swap", "texture", "threshold", "thumbnail", "tile", "tint", "transparent", "transparent-color", "treedepth", "type", "units", "unsharp", "verbose", "view", "vignette", "virtual-pixel", "visual", "wave", "weight", "white-point", "window", "window-group", "write-mask", "read-mask", "mask", "morph", "motion-blur", "opaque", "ordered-dither", "orient", "paint", "ping", "point", "polaroid", "preview", "print", "process", "quantize", "quiet", "raise", "red-primary", "regard-warnings", "region", "render", "repage", "respect-parenthesis", "roll", "rotate", "sampling-factor", "scene", "seed", "segment", "selective-blur", "sepia-tone", "set", "shade", "shadow", "shared-memory", "shear", "sigmoidal-contrast", "silent", "sketch", "solarize", "sparse-color", "splice", "spread", "statistic", "stretch", "stroke", "strokewidth", "style", "support", "swap", "synchronize", "taint", "texture", "threshold", "thumbnail", "tile", "tint", "transparent", "transparent-color", "treedepth", "type", "unique", "units", "unsharp", "verbose", "version", "view", "vignette", "virtual-pixel", "visual", "wave", "weight", "white-point", "window", "window-group", "write-mask", "read-mask", "mask", "morph", "mosaic", "motion-blur"],
};

/** The files an ImageMagick or GraphicsMagick command writes: the last operand, the `-write` files, and mogrify's operands rewritten in place, under `-path` or with `-format`'s extension. */
function magickWrites(verb: string, rest: string[]): string[] {
  if (verb === "magick" || verb === "gm") {
    const sub = rest[0] ?? "";
    if (/^(?:convert|mogrify|composite|montage|compare|stream|import|identify|animate|display|conjure|batch)$/.test(sub)) return magickWrites(sub, rest.slice(1));
    if (verb === "gm") return [];
    return magickWrites("convert", rest);
  }
  if (/^(?:identify|animate|display|conjure|batch)$/.test(verb)) return [];
  const { operands, captured } = mediaScan(rest, MAGICK_SPEC);
  const written = (captured.write ?? []).map(magickOutput).filter((file): file is string => Boolean(file));
  if (verb === "mogrify") {
    const dir = mediaFirst(captured, "path");
    const format = mediaFirst(captured, "format");
    return [...written, ...operands.filter((input) => input !== "-").map((input) => {
      const named = format ? mediaDerived(input, format) : input;
      return dir ? path.posix.join(dir, path.basename(named)) : named;
    })];
  }
  const least = verb === "import" ? 1 : verb === "composite" || verb === "compare" ? 3 : 2;
  if (operands.length < least) return written;
  const output = magickOutput(operands.at(-1)!);
  return output ? [...written, output] : written;
}

/** ffmpeg's options that take a value (the name before any `:stream` suffix), and the ones whose value is itself a file ffmpeg writes. */
const FFMPEG_VALUES = new Set(["f", "c", "codec", "vcodec", "acodec", "scodec", "b", "ab", "vb", "r", "s", "aspect", "ss", "t", "to", "vf", "af", "filter", "filter_complex", "filter_complex_script", "filter_script", "map", "metadata", "preset", "crf", "maxrate", "minrate", "bufsize", "g", "movflags", "pix_fmt", "ar", "ac", "q", "qscale", "frames", "vframes", "aframes", "dframes", "target", "profile", "level", "threads", "loglevel", "v", "pass", "x264-params", "x265-params", "tune", "bf", "refs", "keyint_min", "scenecut", "vsync", "fps_mode", "start_number", "itsoffset", "timestamp", "disposition", "streamid", "program", "channel_layout", "sample_fmt", "tag", "attach", "stream_loop", "loop", "framerate", "video_size", "input_format", "avioflags", "probesize", "analyzeduration", "fflags", "flags", "flags2", "cpuflags", "hwaccel", "hwaccel_device", "init_hw_device", "filter_hw_device", "vaapi_device", "qsv_device", "bsf", "absf", "vbsf", "sbsf", "shortest_buf_duration", "muxrate", "muxpreload", "muxdelay", "packetsize", "frag_duration", "frag_size", "min_frag_duration", "moov_size", "rtsp_transport", "user_agent", "headers", "http_proxy", "timeout", "listen_timeout", "protocol_whitelist", "whitelist", "blacklist", "allowed_extensions", "seekable", "chunk_size", "rw_timeout", "stimeout", "buffer_size", "max_delay", "err_detect", "hls_time", "hls_list_size", "hls_flags", "segment_time", "segment_format", "segment_list_size", "segment_list_type", "segment_list_flags", "segment_clocktime_offset", "segment_clocktime_wrap_duration", "segment_time_delta", "segment_start_number", "segment_wrap", "reference_stream", "map_channel", "map_metadata", "map_chapters", "stats_period", "timelimit", "max_alloc", "frame_drop_threshold", "max_error_rate", "bits_per_raw_sample", "vol", "async", "dts_delta_threshold", "dts_error_threshold", "indexmem", "itsscale", "max_muxing_queue_size", "muxing_queue_data_threshold", "readrate", "readrate_catchup", "readrate_initial_burst", "start_time", "thread_queue_size", "ts_offset", "aq-mode", "gop", "keyint", "min-keyint", "forced-idr", "rc-lookahead", "mbtree", "weightp", "psy-rd", "deblock", "slices", "slice-max-size", "nal-hrd", "aud", "pic-struct", "bluray-compat", "intra-refresh", "constrained-intra", "cabac", "8x8dct", "b-pyramid", "b-adapt", "direct", "me", "subme", "trellis", "fast-pskip", "mixed-refs", "chroma-qp-offset", "ipratio", "pbratio", "qcomp", "qpmin", "qpmax", "qpstep", "vbv-maxrate", "vbv-bufsize", "vbv-init", "crf-max", "zones", "qpfile", "cplxblur", "partitions", "intra", "inter", "global-header", "level-idc", "profile:v", "forced_subs_only", "canvas_size", "sub_charenc", "sub_charenc_mode", "fix_sub_duration", "premultiply", "sub_text_format", "default_mode", "text_format", "keep_ass_markup", "stream_group", "stream_group_map", "map_stream_group", "lavfi", "graph", "graph_desc", "sinks", "sources", "color_primaries", "color_trc", "color_transfer", "colorspace", "color_range", "chroma_sample_location", "field_order", "master_display", "max_cll", "display_rotation", "hwaccel_output_format", "filter_threads", "filter_complex_threads", "codec_whitelist", "format_whitelist", "decryption_key", "encryption_key", "encryption_scheme", "seek_timestamp", "use_wallclock_as_timestamps", "max_interleave_delta", "metadata_header_padding", "id3v2_version", "hls_key_info_file", "hls_init_filename", "seg_duration", "window_size", "extra_window_size", "adaptation_sets", "frag_type", "frag_interval", "dash_segment_type", "spatial_aq", "temporal_aq", "aq_strength", "rc", "lookahead", "vbr_quality", "compression_level", "sample_rate", "audio_sample_rate", "video_track_timescale", "movie_timescale", "brand", "use_editlist", "gamma", "alpha_mode", "strict", "strict_std_compliance", "max_streams", "dither", "color_space", "color_matrix", "range", "primaries", "transfer", "matrix"]);
const FFMPEG_WRITES = new Set(["passlogfile", "segment_list", "hls_segment_filename", "hls_fmp4_init_filename", "dump_attachment", "sdp_file", "progress", "init_seg_name", "media_seg_name"]);
const FFMPEG_INFO = new Set(["-version", "-h", "-help", "--help", "-formats", "-codecs", "-encoders", "-decoders", "-filters", "-devices", "-protocols", "-muxers", "-demuxers", "-bsfs", "-pix_fmts", "-sample_fmts", "-layouts", "-colors", "-hwaccels", "-buildconf", "-sources", "-sinks"]);

/** The files ffmpeg or avconv writes: every operand that is not an `-i` input or an option's value, and the list, segment, progress and pass-log files its options name. `-` and stream URLs name no file. An option missing from the value table has its bare value counted as an output operand: that over-counts, deliberately, in the fail-closed direction for a write guard, so a new converter option needs a table entry rather than silently opening a hole. */
function ffmpegWrites(rest: string[]): string[] {
  if (rest.some((word) => FFMPEG_INFO.has(word))) return [];
  const out: string[] = [];
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word.startsWith("-") && word.length > 1) {
      const eq = word.indexOf("=");
      const name = (eq === -1 ? word.slice(1) : word.slice(1, eq)).split(":")[0]!;
      const value = eq === -1 ? rest[at + 1] : word.slice(eq + 1);
      if (name === "i") { if (eq === -1) at++; continue; }
      if (FFMPEG_WRITES.has(name)) { if (value && value !== "-") out.push(value); if (eq === -1) at++; continue; }
      if (FFMPEG_VALUES.has(name) && eq === -1) at++;
      continue;
    }
    if (word !== "-" && word !== "/dev/null" && !/^(?:[a-z][a-z0-9+.-]*):\/\//i.test(word) && !/^(?:pipe|fd):/.test(word)) out.push(word);
  }
  return out;
}

/** SoX's effects: the first one ends the file operands, so the operand before it is the output. */
const SOX_EFFECTS = new Set(["allpass", "band", "bandpass", "bandreject", "bass", "bend", "biquad", "channels", "chorus", "compand", "contrast", "dcshift", "deemph", "delay", "dither", "divide", "downsample", "earwax", "echo", "echos", "equalizer", "fade", "fir", "flanger", "gain", "highpass", "hilbert", "ladspa", "loudness", "lowpass", "mcompand", "noisered", "norm", "oops", "overdrive", "pad", "phaser", "pitch", "rate", "remix", "repeat", "reverb", "reverse", "riaa", "silence", "sinc", "spectrogram", "speed", "splice", "stat", "stats", "stretch", "swap", "synth", "tempo", "treble", "tremolo", "trim", "upsample", "vad", "vibro", "vol"]);

/** The file SoX or rec writes: the last operand before the effects (the only one for `rec`, or after a null `-n` input), plus a spectrogram effect's `-o` file or its default `spectrogram.png`. A `-n`, `-d` or `-p` output names no file. */
function soxWrites(verb: string, rest: string[]): string[] {
  const operands: string[] = [];
  let nullInput = false, nullOutput = false, spectrogram: string | undefined;
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (SOX_EFFECTS.has(word) && operands.length) {
      if (word === "spectrogram") {
        spectrogram = "spectrogram.png";
        for (let j = at + 1; j < rest.length; j++) if (rest[j] === "-o" && rest[j + 1]) spectrogram = rest[j + 1];
      }
      break;
    }
    if (word === "-n" || word === "--null") { if (operands.length) nullOutput = true; else nullInput = true; continue; }
    if ((word === "-d" || word === "-p") && operands.length) { nullOutput = true; continue; }
    if (word.startsWith("--")) {
      if (/^--(?:combine|buffer|temp|play-rate-arg)=/.test(word)) continue;
      if (/^--(?:combine|buffer|temp)$/.test(word)) at++;
      continue;
    }
    if (word.startsWith("-") && word.length > 1) {
      const letter = [...word.slice(1)].find((ch) => "rcbetv".includes(ch));
      if (letter && word.endsWith(letter)) at++;
      continue;
    }
    operands.push(word);
  }
  const out: string[] = [];
  const output = verb === "rec" || nullInput ? operands[0] : operands.length >= 2 ? operands.at(-1) : undefined;
  if (output && output !== "-" && !nullOutput) out.push(output);
  if (spectrogram) out.push(spectrogram);
  return out;
}

/** The files a metadata editor writes: exiftool's, exiv2's, metaflac's and mkvpropedit's operands when the command modifies them, and the copy or export file it names. Reading tags writes nothing. */
function metadataWrites(verb: string, rest: string[]): string[] {
  if (verb === "metaflac") {
    const exports: string[] = [], operands: string[] = [];
    let modifies = false;
    for (const word of rest) {
      const exported = /^--export-(?:picture|tags|cuesheet)-to=(.+)$/.exec(word);
      if (exported) exports.push(exported[1]!);
      else if (/^--(?:set-tag|remove-tag|remove-all-tags|import-picture-from|import-tags-from|import-cuesheet-from|add-replay-gain|remove-replay-gain|set-tag-from-file|append|add-seekpoint|add-padding)(?:=|$)/.test(word)) modifies = true;
      else if (!word.startsWith("-")) operands.push(word);
    }
    return [...exports, ...(modifies ? operands : [])];
  }
  if (verb === "mkvpropedit") {
    const operands: string[] = [];
    let modifies = false;
    for (let at = 0; at < rest.length; at++) {
      const word = rest[at]!;
      if (/^--(?:edit|set|add-attachment|replace-attachment|delete-attachment|tags|chapters|attachment-name|attachment-mime-type|attachment-description|delete-track-statistics-tags|add-track-statistics-tags)(?:=|$)/.test(word)) {
        modifies = true;
        if (!word.includes("=")) at++;
        continue;
      }
      if (!word.startsWith("-")) operands.push(word);
    }
    return modifies && operands[0] ? [operands[0]] : [];
  }
  if (verb === "exiv2") {
    const operands: string[] = [];
    let modifies = false, extract: string | undefined, dir: string | undefined;
    for (let at = 0; at < rest.length; at++) {
      const word = rest[at]!;
      if (/^-[Madcir]$/.test(word)) { modifies = word !== "-e"; if (word === "-e") extract = rest[at + 1]; at++; continue; }
      if (word === "-e") { extract = rest[at + 1]; at++; continue; }
      if (word === "-l") { dir = rest[at + 1]; at++; continue; }
      if (/^-[QgKpSn]$/.test(word)) { at++; continue; }
      if (word === "-T") { modifies = true; continue; }
      if (!word.startsWith("-")) operands.push(word);
    }
    if (extract) return operands.map((input) => {
      const named = mediaDerived(input, extract === "x" ? "xmp" : "exv");
      return dir ? path.posix.join(dir, path.basename(named)) : named;
    });
    return modifies ? operands : [];
  }
  // exiftool: `-srcfile` only selects which file is processed, so it is consumed like the other
  // read-side selectors and never makes the command a write on its own; a tag assignment, a
  // `-tagsFromFile`/`-geotag` copy, an output option or a backup utility is what writes.
  const operands: string[] = [], named: string[] = [];
  let modifies = false, copy: string | undefined, textOut: string | undefined;
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (/^-o-?$/.test(word)) { copy = rest[at + 1]; at++; continue; }
    const tagOut = /^-W[+!]?(?:=(.+))?$/.exec(word);
    if (tagOut && !/^-Wext$/i.test(word)) { named.push(tagOut[1] ?? rest[at + 1]!); if (!tagOut[1]) at++; continue; }
    if (/^-w[+!]?$/.test(word)) { textOut = rest[at + 1]; at++; continue; }
    if (/^-efile\d*!?$/i.test(word)) { if (rest[at + 1]) named.push(rest[at + 1]!); at++; continue; }
    if (/^-(?:p-?|@|config|ext\+?|d|c|api|sep|separator|charset|lang|srcfile|x|exclude|csvDelim|listItem|fileOrder\d*|i|ignore|password|wm|writeMode|echo\d*|stay_open|use|globalTimeShift|diff|file\d+|userParam|Wext|tagOutExt|if\d*)$/i.test(word)) { at++; continue; }
    if (/^-(?:tagsFromFile|geotag)(?:=|$)/i.test(word)) { modifies = true; if (!word.includes("=")) at++; continue; }
    if (/^-(?:delete_original!?|restore_original)$/i.test(word)) { modifies = true; continue; }
    if (/^-(?:api|charset|lang|ext\+?|d|c|sep|separator|csvDelim|listItem|fileOrder\d*|wm|writeMode|userParam|config|srcfile|if\d*|globalTimeShift|password|stay_open|echo\d*|Wext|tagOutExt)=/i.test(word)) continue;
    const exported = /^-(?:csv|j|json)\+?=(.+)$/i.exec(word);
    if (exported) { named.push(exported[1]!); continue; }
    if (!word.startsWith("--") && /^-\+?[\w:*-]+#?(?:[-+^<]?=|<|>)/.test(word)) { modifies = true; continue; }
    if (!word.startsWith("-")) operands.push(word);
  }
  const written = copy
    ? operands.length > 1 || copy.endsWith("/") ? operands.map((input) => path.posix.join(copy!, path.basename(input))) : [copy]
    : textOut
      ? operands.map((input) => /[%/]/.test(textOut!) ? textOut! : mediaDerived(input, textOut!.replace(/^\./, "")))
      : modifies ? operands : [];
  return [...named.filter(Boolean), ...written];
}

/** The file mkvextract writes for each track or attachment spec (`1:gen/subs.srt`) and for its chapters or tags operand. */
function mkvextractWrites(rest: string[]): string[] {
  const out: string[] = [];
  for (let at = 2; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--parse-mode") { at++; continue; }
    if (word.startsWith("-")) continue;
    const spec = /^\d+:(.+)$/.exec(word);
    if (spec) out.push(spec[1]!);
    else if (/^(?:chapters|tags|timestamps|cuesheet)$/.test(rest[1] ?? "")) out.push(word);
  }
  return out;
}

/** The file MP4Box writes: its `-new` or `-out` target, the manifest a `-dash` run derives, or the operand an edit option rewrites in place. */
function mp4boxWrites(rest: string[]): string[] {
  const { values, operands, captured } = mediaScan(rest, {
    single: ["new", "out"],
    captureSingle: ["dash"],
    skipSingle: ["add", "cat", "rem", "set-meta", "itags", "brand", "ab", "inter", "fps", "split", "split-size", "splitx", "splits", "frag", "rap", "bs-switching", "profile", "single", "segment-name", "segment-ext", "segment-duration", "timescale", "lang", "name", "udta", "meta", "info", "set", "del", "addi", "remi", "m3u8", "dash-profile", "init-segment", "subsegs-per-sidx"],
  });
  if (values.length) return values;
  if (captured.dash && operands[0]) return [mediaDerived(operands[0], "mpd").replace(/\.mpd$/, "_dash.mpd")];
  const edits = rest.some((word) => /^-(?:add|cat|rem|set-meta|itags|brand|ab|inter|hint|isma|isom|3gp|split|split-size|splitx|splits|frag|rap|set|del|addi|remi)(?:=|$)/.test(word));
  return edits && operands[0] ? [operands[0]] : [];
}

/** The files macOS `sips` writes: its `--out` target, or its operands when a modifying option rewrites them in place. */
function sipsWrites(rest: string[]): string[] {
  const operands: string[] = [];
  let out: string | undefined, modifies = false;
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at]!;
    if (word === "--out") { out = rest[at + 1]; at++; continue; }
    if (/^-(?:s|z|c)$/.test(word) || /^--(?:setProperty|cropToHeightWidth|padToHeightWidth|resampleHeightWidth)$/.test(word)) { modifies = true; at += 2; continue; }
    if (/^-(?:r|f)$/.test(word) || /^--(?:rotate|flip|resampleWidth|resampleHeight|resampleHeightWidthMax|matchTo|embedProfile|padColor)$/.test(word)) { modifies = true; at++; continue; }
    if (/^--(?:addIcon|deleteColorManagementProperties)$/.test(word)) { modifies = true; continue; }
    if (/^-(?:g)$/.test(word) || /^--(?:getProperty|verify|help|version)$/.test(word)) { at++; continue; }
    if (!word.startsWith("-")) operands.push(word);
  }
  if (out) return [out];
  return modifies ? operands : [];
}

/** libvips operations whose output is the operand at the named index: `vips copy in out`, `vips thumbnail in out 200`, `vips join a b out`. */
const VIPS_OUTPUTS: Record<string, number> = {
  copy: 1, thumbnail: 1, dzsave: 1, resize: 1, crop: 1, extract_area: 1, embed: 1, flip: 1, rot: 1,
  invert: 1, gamma: 1, gaussblur: 1, sharpen: 1, shrink: 1, zoom: 1, affine: 1, similarity: 1,
  smartcrop: 1, extract_band: 1, bandmean: 1, cast: 1, colourspace: 1, falsecolour: 1, flatten: 1,
  join: 2, insert: 2, composite: 2, bandjoin: 2, ifthenelse: 3,
};

/**
 * The files a media converter writes, through one output-option table plus one predicate per command-line
 * shape: the output ffmpeg and ImageMagick name last, the file an encoder derives beside its input, the
 * operands an optimiser or metadata editor rewrites in place, and the target an `-o`/`--output`/`-outfile`
 * option names. Probing, identifying, version and stdout forms write nothing the guard can name.
 */
function mediaWrites(verb: string, rest: string[]): string[] {
  if (rest.some((word) => /^(?:--version|--help|-version|-help)$/.test(word))) return [];
  switch (verb) {
    case "ffmpeg": case "avconv":
      return ffmpegWrites(rest);
    case "convert": case "magick": case "gm": case "mogrify": case "composite": case "montage": case "compare": case "stream": case "import": case "identify":
      return magickWrites(verb, rest);
    case "sox": case "rec":
      return soxWrites(verb, rest);
    case "exiftool": case "exiv2": case "metaflac": case "mkvpropedit":
      return metadataWrites(verb, rest);
    case "mkvextract":
      return mkvextractWrites(rest);
    case "MP4Box":
      return mp4boxWrites(rest);
    case "sips":
      return sipsWrites(rest);
    case "vips": {
      const at = VIPS_OUTPUTS[rest[0] ?? ""];
      if (at === undefined) return [];
      const { operands } = mediaScan(rest.slice(1), { skipLong: ["--vips-concurrency", "--vips-cache-max", "--vips-cache-max-memory", "--vips-cache-max-files"] });
      const output = operands[at];
      return output && output !== "-" ? [output] : [];
    }
    case "inkscape": {
      const { values, operands, captured } = mediaScan(rest, MEDIA_OUTPUTS.inkscape!);
      const old = rest.map((word) => /^--export-(?:png|pdf|ps|eps|svg|emf|wmf)=(.+)$/.exec(word)?.[1]).filter((file): file is string => Boolean(file));
      if (values.length || old.length) return [...values, ...old];
      const type = mediaFirst(captured, "--export-type");
      return type && operands[0] ? [mediaDerived(operands[0], type)] : [];
    }
    case "flac": {
      if (rest.some((word) => /^(?:-t|--test|-c|--stdout)$/.test(word))) return [];
      const { values, operands, captured } = mediaScan(rest, MEDIA_OUTPUTS.flac!);
      if (values.length) return values;
      const prefix = mediaFirst(captured, "--output-prefix");
      const extension = rest.some((word) => /^(?:-d|--decode)$/.test(word)) ? "wav" : "flac";
      return operands.filter((input) => input !== "-").map((input) =>
        prefix ? path.posix.join(prefix, path.basename(mediaDerived(input, extension))) : mediaDerived(input, extension));
    }
    case "lame": case "twolame": {
      const { operands } = mediaScan(rest, MEDIA_OUTPUTS[verb]!);
      if (operands.length >= 2) return operands[1] === "-" ? [] : [operands[1]!];
      if (!operands[0] || operands[0] === "-") return [];
      const extension = verb === "lame" && rest.includes("--decode") ? "wav" : verb === "lame" ? "mp3" : "mp2";
      return [mediaDerived(operands[0], extension)];
    }
    case "oggenc": case "oggdec": case "faad": case "fdkaac": case "heif-enc": {
      const { values, operands } = mediaScan(rest, MEDIA_OUTPUTS[verb]!);
      if (values.length) return values;
      const extension = { oggenc: "ogg", oggdec: "wav", faad: "wav", fdkaac: "m4a", "heif-enc": "heic" }[verb]!;
      return operands.filter((input) => input !== "-").map((input) => mediaDerived(input, extension));
    }
    case "wavpack": case "wvunpack": {
      if (verb === "wvunpack" && rest.some((word) => /^(?:-c|--stdout|-t|--test)$/.test(word))) return [];
      const { values, operands } = mediaScan(rest, MEDIA_OUTPUTS[verb]!);
      if (values.length) return values;
      if (operands.length >= 2) return operands[1] === "-" ? [] : [operands[1]!];
      return operands[0] && operands[0] !== "-" ? [mediaDerived(operands[0], verb === "wavpack" ? "wv" : "wav")] : [];
    }
    case "opusenc": case "speexenc": case "aften": case "avifenc": case "avifdec": case "cjxl": case "djxl":
    case "heif-convert": case "heif-dec": case "resvg": case "zopflipng": case "darktable-cli": {
      if (verb === "resvg" && rest.some((word) => /^(?:--query-all|--list-fonts)$/.test(word))) return [];
      const { operands } = mediaScan(rest, MEDIA_OUTPUTS[verb]!);
      const output = operands[1];
      return output && output !== "-" ? [output] : [];
    }
    case "opusdec": case "speexdec": {
      const { operands } = mediaScan(rest, MEDIA_OUTPUTS[verb]!);
      if (operands.length >= 2) return operands[1] === "-" ? [] : [operands[1]!];
      return verb === "opusdec" && operands[0] && operands[0] !== "-" ? [mediaDerived(operands[0], "wav")] : [];
    }
    case "optipng": {
      const { operands, captured } = mediaScan(rest, MEDIA_OUTPUTS.optipng!);
      const log = captured.log ?? [];
      if (rest.some((word) => /^-(?:simulate|s)$/.test(word))) return log;
      const out = mediaFirst(captured, "out");
      if (out) return [out, ...log];
      const dir = mediaFirst(captured, "dir");
      return [...operands.filter((input) => input !== "-").map((input) => dir ? path.posix.join(dir, path.basename(input)) : input), ...log];
    }
    case "pngquant": {
      const { values, operands, captured } = mediaScan(rest, MEDIA_OUTPUTS.pngquant!);
      if (values.length) return values;
      const ext = mediaFirst(captured, "--ext") ?? "-fs8.png";
      const dir = mediaFirst(captured, "--output-dir");
      return operands.filter((input) => input !== "-").map((input) => {
        const named = input.replace(/\.[^/.]+$/, "") + ext;
        return dir ? path.posix.join(dir, path.basename(named)) : named;
      });
    }
    case "jpegoptim": {
      if (rest.some((word) => /^(?:-n|--noaction|--stdout)$/.test(word))) return [];
      const { values, operands } = mediaScan(rest, MEDIA_OUTPUTS.jpegoptim!);
      const dir = values[0];
      return operands.filter((input) => input !== "-").map((input) => dir ? path.posix.join(dir, path.basename(input)) : input);
    }
    case "pngcrush": {
      const { operands, captured } = mediaScan(rest, MEDIA_OUTPUTS.pngcrush!);
      const dir = mediaFirst(captured, "d");
      const ext = mediaFirst(captured, "e");
      if (rest.includes("-ow")) return operands;
      if (dir || ext) return operands.filter((input) => input !== "-").map((input) => {
        const named = ext ? input.replace(/\.[^/.]+$/, "") + ext : input;
        return dir ? path.posix.join(dir, path.basename(named)) : named;
      });
      if (operands.length >= 2) return operands[1] === "-" ? [] : [operands[1]!];
      return operands[0] ? ["pngout.png"] : [];
    }
    case "gifsicle": {
      const { values, operands } = mediaScan(rest, MEDIA_OUTPUTS.gifsicle!);
      if (values.length) return values;
      if (rest.includes("--batch")) return operands.filter((input) => input !== "-");
      if (rest.includes("--explode")) return operands.filter((input) => input !== "-").map((input) => `${input}.000`);
      return [];
    }
    case "svgo": {
      if (rest.includes("--show-plugins")) return [];
      const { values, operands, captured } = mediaScan(rest, MEDIA_OUTPUTS.svgo!);
      if (values.length) return values;
      const folder = mediaFirst(captured, "f");
      if (folder) return [folder];
      return [...(captured.i ?? []), ...operands].filter((input) => input !== "-");
    }
    case "dcraw": {
      if (rest.some((word) => /^-(?:i|c)$/.test(word) || /^-[a-zA-Z]*[ic][a-zA-Z]*$/.test(word) && !/^-[qHos tbkSnm]/.test(word))) return [];
      const { operands } = mediaScan(rest, MEDIA_OUTPUTS.dcraw!);
      const extension = rest.some((word) => /^-[a-zA-Z]*e/.test(word)) ? "thumb.jpg" : rest.some((word) => /^-[a-zA-Z]*T/.test(word)) ? "tiff" : rest.some((word) => /^-[a-zA-Z]*[Dd]/.test(word)) ? "pgm" : "ppm";
      return operands.filter((input) => input !== "-").map((input) => mediaDerived(input, extension));
    }
    case "mkvmerge": {
      if (rest.some((word) => word === "-i" || word.startsWith("--identify"))) return [];
      return mediaScan(rest, MEDIA_OUTPUTS.mkvmerge!).values;
    }
    case "HandBrakeCLI": {
      if (rest.some((word) => /^(?:--scan|--preset-list)$/.test(word))) return [];
      return mediaScan(rest, MEDIA_OUTPUTS.HandBrakeCLI!).values;
    }
    case "cwebp": case "dwebp": case "gif2webp": case "img2webp": case "webpmux": case "jpegtran": case "cjpeg":
    case "djpeg": case "gifski": case "potrace": case "autotrace": case "rsvg-convert": case "cairosvg":
    case "scour": case "ffmpegthumbnailer": case "rawtherapee-cli": case "mpg123": case "mpg321":
      return mediaScan(rest, MEDIA_OUTPUTS[verb]!).values;
    default:
      return [];
  }
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the output a media converter names or derives, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const [mediaVerb, ...mediaRest] = command(words);
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...mediaWrites(mediaVerb ?? "", mediaRest)]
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
