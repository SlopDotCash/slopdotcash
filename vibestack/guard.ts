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

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
interface MediaSpec {
  mode?: "outputs" | "last" | "option" | "gui" | "never" | "download" | "defaultDir" | "sox" | "extract" | "sink";
  ext?: string;
  decodeExt?: string;
  defaultDir?: string;
  values?: string[];
  writes?: string[];
  inputs?: string[];
  query?: string[];
}

const mediaTable = (spec: MediaSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const MEDIA: Record<string, MediaSpec> = {
  ...mediaTable({
    inputs: ["i", "attach", "filter_complex_script", "filter_script", "vf_script", "af_script"],
    writes: ["progress", "passlogfile", "dump_attachment", "sdp_file", "hls_segment_filename", "segment_list", "f", "tee"],
    values: ["c", "codec", "acodec", "vcodec", "scodec", "b", "ab", "vb", "crf", "qp", "preset", "tune", "profile", "level", "vf", "af", "filter", "filter_complex", "filter_threads", "lavfi", "map", "map_metadata", "map_chapters", "ss", "to", "t", "r", "s", "aspect", "ar", "ac", "q", "qscale", "maxrate", "minrate", "bufsize", "g", "keyint_min", "sc_threshold", "pix_fmt", "sample_fmt", "movflags", "metadata", "fs", "frames", "vframes", "aframes", "loglevel", "v", "stream_loop", "thread_queue_size", "hwaccel", "hwaccel_device", "vaapi_device", "init_hw_device", "filter_hw_device", "format", "target", "pass", "vtag", "atag", "stag", "tag", "disposition", "language", "channel_layout", "audio_service_type", "fps_mode", "vsync", "async", "shortest_buf_duration", "enc_time_base", "timecode", "timestamp", "start_number", "hls_time", "hls_list_size", "hls_flags", "segment_time", "segment_format", "gop_size", "bf", "refs", "trellis", "cmp", "subcmp", "mbd", "flags", "flags2", "x264opts", "x264-params", "x265-params", "svtav1-params", "aom-params", "cpu-used", "deadline", "row-mt", "tile-columns", "tile-rows", "lag-in-frames", "auto-alt-ref", "arnr-maxframes", "arnr-strength", "aq-mode", "denoise-noise-level", "tbr", "abr", "vbr", "compression_level", "application", "frame_duration", "packet_size", "payload_type", "ssrc", "dts_delta_threshold", "muxrate", "muxpreload", "muxdelay", "preload", "chunk_size", "frag_duration", "frag_size", "min_frag_duration", "dash_segment_type", "window_size", "extra_window_size", "adaptation_sets", "use_template", "use_timeline", "seg_duration", "frag_type", "remove_at_exit", "http_persistent", "listen", "timeout", "reconnect", "reconnect_delay_max", "user_agent", "headers", "referer", "cookies", "proxy", "rtsp_transport", "allowed_media_types", "fflags", "probesize", "analyzeduration", "max_delay", "thread_queue_size", "draw_mouse", "framerate", "video_size", "pixel_format", "input_format", "use_wallclock_as_timestamps", "sync", "copytb", "dts_error_threshold", "fpsprobesize", "seek_timestamp", "max_streams", "readrate", "readrate_initial_burst", "max_alloc", "filter_complex_threads", "filter_buffered_frames", "stats_period", "abort_on", "max_error_rate", "vf", "af", "display_rotation", "display_hflip", "display_vflip", "dct", "idct", "ec", "err_detect", "max_muxing_queue_size", "muxing_queue_data_threshold", "dts_delta_threshold", "fps_mode", "enc_time_base"],
    query: ["h", "help", "version", "encoders", "decoders", "formats", "codecs", "filters", "pix_fmts", "layouts", "sample_fmts", "colors", "devices", "protocols", "bsfs", "buildconf", "sources", "sinks", "muxers", "demuxers", "parsers", "indevs", "outdevs"],
  }, ["ffmpeg", "avconv"]),
  ...mediaTable({ mode: "never" }, ["ffprobe", "ffplay", "mediainfo", "soxi", "mkvinfo", "mp4info", "gst-inspect-1.0", "gst-inspect", "aplay", "play", "totem", "celluloid", "smplayer", "kodi", "pw-play", "paplay", "avprobe", "mediainfo-gui"]),
  ...mediaTable({
    mode: "sox",
    values: ["t", "type", "r", "rate", "c", "channels", "bits", "e", "encoding", "v", "volume", "V", "replay-gain", "guard", "combine", "input-buffer", "buffer", "clobber", "no-clobber", "temp", "plot", "effects-file", "single-threaded", "multi-threaded"],
    query: ["help", "version", "help-effect", "help-format"],
  }, ["sox"]),
  ...mediaTable({
    values: ["t", "type", "r", "rate", "c", "channels", "bits", "e", "encoding", "v", "volume", "V", "d", "duration", "f", "format", "D", "device", "buffer", "period-size", "buffer-size", "avail-min", "start-delay", "stop-delay", "separate-channels", "disable-resample", "disable-channels", "disable-format", "disable-softvol", "test-position", "test-nowait", "test-coef", "test", "mmap", "nonblock", "quiet", "verbose", "list-devices", "list-pcms", "dump-hw-params", "process-id-file", "use-strftime", "max-file-time", "wait-prepare", "file-type", "signal", "trap", "separate-channels"],
    query: ["help", "version"],
  }, ["rec", "arecord", "pw-record", "parecord"]),
  ...mediaTable({
    mode: "last", ext: ".mp3",
    values: ["b", "preset", "V", "q", "m", "lowpass", "highpass", "resample", "scale", "tt", "ta", "tl", "ty", "tc", "tg", "tn", "tv", "ti", "tl", "abr", "cbr", "vbr-new", "vbr-old", "bitwidth", "out-dir", "log-file"],
    query: ["help", "version", "longhelp", "license"],
  }, ["lame"]),
  ...mediaTable({
    mode: "last",
    values: ["bitrate", "vbr", "cvbr", "hard-cbr", "comp", "framesize", "expect-loss", "downmix-mono", "downmix-stereo", "max-delay", "comment", "artist", "title", "album", "genre", "date", "tracknumber", "picture"],
    query: ["help", "version"],
  }, ["opusenc", "opusdec"]),
  ...mediaTable({
    ext: ".flac", decodeExt: ".wav",
    values: ["compression-level-0", "compression-level-1", "compression-level-2", "compression-level-3", "compression-level-4", "compression-level-5", "compression-level-6", "compression-level-7", "compression-level-8", "lax", "blocksize", "max-lpc-order", "qlp-coeff-precision", "rice-partition-order", "apodization", "tag", "T", "picture", "cuesheet", "seekpoint", "skip", "until", "channel-map", "force-raw-format", "endian", "sign", "channels", "bps", "sample-rate", "input-size", "output-prefix"],
    writes: ["o", "output-name", "output-prefix"],
    query: ["help", "version", "explain", "t", "test"],
  }, ["flac"]),
  ...mediaTable({
    ext: ".ogg",
    values: ["b", "bitrate", "m", "min-bitrate", "M", "max-bitrate", "q", "quality", "r", "resample", "downmix", "s", "serial", "c", "comment", "artist", "t", "title", "l", "album", "G", "genre", "d", "date", "N", "tracknum", "raw", "raw-bits", "raw-chan", "raw-rate", "raw-endianness", "quiet", "k", "skeleton"],
    writes: ["o", "output", "output-dir"],
    query: ["help", "version"],
  }, ["oggenc"]),
  ...mediaTable({
    values: ["t", "tag", "d", "delete-tag", "c", "commentfile"],
    writes: ["c", "commentfile"],
    query: ["help", "version", "l", "list"],
  }, ["vorbiscomment"]),
  ...mediaTable({
    values: ["set-tag", "remove-tag", "import-tags-from", "export-tags-to", "import-cuesheet-from", "export-cuesheet-to", "import-picture-from", "export-picture-to", "add-seekpoint", "add-replay-gain", "remove-replay-gain", "set-md5sum", "set-padding", "show-tag", "get-tag", "remove-tag", "remove-all-tags", "set-tag-from-file"],
    writes: ["export-tags-to", "export-cuesheet-to", "export-picture-to"],
    query: ["help", "version", "show-all-tags", "show-tag", "get-tag", "show-md5sum", "show-min-blocksize", "show-max-blocksize", "show-min-framesize", "show-max-framesize", "show-sample-rate", "show-channels", "show-bps", "show-total-samples", "list"],
  }, ["metaflac"]),
  ...mediaTable({
    values: ["t", "title", "a", "artist", "A", "album", "y", "year", "c", "comment", "g", "genre", "T", "track", "total", "composer", "disc", "publisher", "isrc", "lyrics", "picture", "set-text-frame", "set-url-frame", "set-comment-frame", "set-lyrics-frame", "set-user-text-frame"],
    query: ["help", "version", "l", "list", "list-genres"],
  }, ["id3v2", "eyeD3", "id3tag", "kid3-cli"]),
  ...mediaTable({
    values: ["title", "artist", "album", "albumArtist", "composer", "genre", "tracknum", "disk", "year", "comment", "artwork", "lyrics", "copyright", "encoder", "isrc", "bpm", "compilation", "advisory", "stik", "metaEnema", "freeform", "rDNSatom", "data", "udta", "uuid", "keyChain", "overWrite", "preventOptimizing", "noOptimizing", "outputDir", "encodingTool", "description", "longDescription", "TVShowName", "TVEpisode", "TVSeason", "TVEpisodeNum", "TVNetwork", "category", "keyword", "podcastFlag", "podcastGUID", "podcastURL", "purchaseDate", "apID", "cnID", "geID", "xID", "encodingParams"],
    writes: ["outputDir"],
    query: ["help", "version", "t", "test", "T", "textdata", "details", "brands"],
  }, ["AtomicParsley"]),
  ...mediaTable({
    mode: "option",
    inputs: ["i", "input"],
    writes: ["o", "output"],
    values: ["preset", "preset-import-file", "preset-export-file", "encoder", "e", "q", "quality", "vb", "2", "two-pass", "T", "turbo", "audio", "E", "aencoder", "B", "ab", "6", "mixdown", "R", "arate", "D", "drc", "gain", "audio-copy-mask", "audio-fallback", "s", "subtitle", "subtitle-burned", "subtitle-default", "subtitle-forced", "native-language", "first-subtitle", "all-subtitles", "srt-file", "srt-codeset", "srt-offset", "srt-lang", "srt-default", "ssa-file", "ssa-lang", "ssa-offset", "ssa-default", "f", "format", "m", "markers", "O", "optimize", "align-av-start", "inline-parameter-sets", "no-comb-detect", "comb-detect", "no-decomb", "decomb", "no-detelecine", "detelecine", "no-deinterlace", "deinterlace", "no-bwdif", "bwdif", "no-deblock", "deblock", "no-denoise", "denoise", "no-nlmeans", "nlmeans", "no-chroma-smooth", "chroma-smooth", "no-unsharp", "unsharp", "no-lapsharp", "lapsharp", "no-grayscale", "grayscale", "rotate", "pad", "crop", "width", "w", "height", "l", "maxWidth", "maxHeight", "minWidth", "minHeight", "crop-mode", "keep-display-aspect", "display-width", "pixel-aspect", "modulus", "itu-par", "custom-anamorphic", "loose-anamorphic", "strict-anamorphic", "auto-anamorphic", "non-anamorphic", "x", "encopts", "encoder-preset", "encoder-tune", "encoder-profile", "encoder-level", "h264-profile", "h264-level", "start-at", "stop-at", "c", "chapters", "angle", "t", "title", "main-feature", "min-duration", "previews", "seek-points", "scan", "json", "queue-import-file", "queue-export-file", "cpu", "opencl", "gpu", "nvdec", "qsv", "vce", "mf", "vaapi", "v", "verbose", "progress", "no-dvdnav", "dvdnav", "keep-duplicate-titles", "metadata", "native-dub", "all-audio", "first-audio", "audio-lang-list", "subtitle-lang-list", "subtitle-burned", "subtitle-forced", "subtitle-default", "burn-subtitle", "srt-burn", "ssa-burn", "pgs-burn", "vobsub-burn"],
    query: ["help", "version", "h", "preset-list", "preset-export", "scan", "json"],
  }, ["HandBrakeCLI", "handbrake-cli"]),
  ...mediaTable({
    mode: "option",
    writes: ["o", "output"],
    values: ["title", "default-language", "track-order", "cluster-length", "clusters-in-meta-seek", "timestamp-scale", "enable-legacy-font-mime-types", "disable-lacing", "disable-language-ietf", "disable-track-statistics-tags", "disable-language-ietf", "normalize-language-ietf", "chapter-language", "chapter-charset", "cue-chapter-name-format", "generate-chapters", "chapters", "chapter-sync", "attachment-name", "attachment-mime-type", "attachment-description", "attach-file", "attach-file-once", "split", "split-size", "split-duration", "split-timestamps", "split-parts", "split-parts-frames", "split-max-files", "link", "link-to-previous", "link-to-next", "append-mode", "append-to", "track-tags", "global-tags", "segmentinfo", "segment-uid", "segment-family-uid", "previous-segment-uid", "next-segment-uid", "compression", "default-track", "forced-display-flag", "hearing-impaired-flag", "visual-impaired-flag", "text-descriptions-flag", "original-flag", "commentary-flag", "track-name", "language", "aac-is-sbr", "cues", "default-duration", "fix-bitstream-timing-information", "timestamps", "sync", "fourcc", "stereo-mode", "display-dimensions", "display-unit", "aspect-ratio", "aspect-ratio-factor", "cropping", "colour-matrix-coefficients", "colour-bits-per-channel", "chroma-subsample", "cb-subsample", "chroma-siting", "range", "transfer-characteristics", "primaries", "max-content-light", "max-frame-light", "projection-type", "projection-private", "projection-pose-yaw", "projection-pose-pitch", "projection-pose-roll", "field-order", "pixel-width", "pixel-height", "display-width", "display-height", "alpha-mode", "video-track", "audio-track", "subtitle-track", "button-track", "track-track", "no-video", "no-audio", "no-subtitles", "no-buttons", "no-chapters", "no-global-tags", "no-attachments", "no-track-tags", "audio-charset", "subtitle-charset", "chapter-charset", "recurse", "priority", "ui-language", "command-line-charset", "output-charset", "redirect-output", "flush-on-close", "abort-on-warnings", "deterministic", "engage", "debug", "gui-mode"],
    query: ["help", "version", "V", "list-types", "identify", "identify-for-mmg", "probe-range-percentage"],
  }, ["mkvmerge"]),
  ...mediaTable({
    values: ["edit", "set", "add", "replace", "delete", "attachment-name", "attachment-mime-type", "attachment-description", "add-attachment", "replace-attachment", "delete-attachment", "update-attachment", "tags", "chapters", "segmentinfo", "ui-language", "command-line-charset", "output-charset", "redirect-output", "priority", "abort-on-warnings", "deterministic", "engage", "debug"],
    query: ["help", "version", "V", "list-property-names"],
  }, ["mkvpropedit"]),
  ...mediaTable({
    mode: "extract",
    values: ["parse-fully", "ui-language", "command-line-charset", "output-charset", "redirect-output", "priority", "abort-on-warnings", "deterministic", "engage", "debug", "chapters", "tags", "attachments", "track-tags", "segmentinfo", "cuesheet", "timecodes_v2", "timestamps", "cues", "tracks"],
    query: ["help", "version", "V"],
  }, ["mkvextract"]),
  ...mediaTable({
    mode: "option",
    writes: ["o"],
    values: ["oac", "ovc", "of", "ofopts", "ofps", "of-lavf", "lavfopts", "x264encopts", "x265encopts", "xvidencopts", "lavcopts", "lameopts", "faacopts", "twolameopts", "toolameopts", "ss", "endpos", "frames", "srate", "af", "vf", "aid", "vid", "sid", "alang", "slang", "sub", "subcp", "subfont", "font", "fontconfig", "spuaa", "spugauss", "forceidx", "idx", "noidx", "ni", "mc", "noskip", "skip", "hr-mp3-seek", "audiofile", "audio-demuxer", "audiofile-cache", "demuxer", "rawaudio", "rawvideo", "tv", "radio", "dvd-device", "cdrom-device", "bluray-device", "channels", "aspect", "monitoraspect", "monitorpixelaspect", "geometry", "screenw", "screenh", "bpp", "brightness", "contrast", "hue", "saturation", "gamma", "colorkey", "ontop", "fs", "vm", "zoom", "flip", "panscan", "panscanrange", "noaspect", "aspect", "hardframedrop", "framedrop", "noframedrop", "autoq", "vfm", "afm", "vfm", "afm", "ac", "vc", "vtag", "atag", "fourcc", "info", "oac", "ovc", "of", "x264encopts", "lavcopts"],
    query: ["help", "version"],
  }, ["mencoder"]),
  ...mediaTable({
    mode: "download",
    writes: ["o", "output", "P", "paths", "download-archive", "cookies"],
    values: ["f", "format", "S", "format-sort", "format-sort-force", "video-multistreams", "audio-multistreams", "prefer-free-formats", "no-prefer-free-formats", "check-formats", "check-all-formats", "ignore-no-formats-error", "no-ignore-no-formats-error", "merge-output-format", "remux-video", "recode-video", "postprocessor-args", "ppa", "audio-format", "audio-quality", "remux-video", "recode-video", "postprocessor-args", "convert-subs", "convert-thumbnails", "split-chapters", "remove-chapters", "force-keyframes-at-cuts", "use-postprocessor", "postprocessor", "exec", "exec-before-download", "convert-subs", "convert-thumbnails", "sponsorblock-mark", "sponsorblock-remove", "sponsorblock-chapter-title", "sponsorblock-api", "extractor-args", "ies", "extractor-retries", "allow-dynamic-mpd", "no-allow-dynamic-mpd", "hls-split-discontinuity", "no-hls-split-discontinuity", "username", "u", "password", "p", "twofactor", "2", "video-password", "ap-mso", "ap-username", "ap-password", "ap-list-mso", "netrc", "netrc-location", "netrc-cmd", "video-password", "batch-file", "config-location", "config", "ignore-config", "no-config-locations", "plugin-dirs", "no-plugin-dirs", "proxy", "socket-timeout", "source-address", "impersonate", "list-impersonate-targets", "force-ipv4", "4", "force-ipv6", "6", "enable-file-urls", "geo-verification-proxy", "xff", "http-chunk-size", "playlist-items", "I", "min-filesize", "max-filesize", "date", "datebefore", "dateafter", "match-filters", "match-filter", "no-match-filters", "no-match-filter", "break-match-filters", "break-match-filter", "no-break-match-filters", "no-break-match-filter", "download-sections", "downloader", "external-downloader", "downloader-args", "external-downloader-args", "concurrent-fragments", "N", "limit-rate", "r", "throttled-rate", "retries", "R", "file-access-retries", "fragment-retries", "skip-unavailable-fragments", "abort-on-unavailable-fragment", "keep-fragments", "buffer-size", "resize-buffer", "no-resize-buffer", "http-chunk-size", "playlist-reverse", "playlist-random", "lazy-playlist", "no-lazy-playlist", "xattr-set-filesize", "hls-use-mpegts", "hls-use-mpegts", "no-hls-use-mpegts", "fixup", "ffmpeg-location", "no-post-overwrites", "post-overwrites", "no-keep-video", "keep-video", "no-embed-subs", "embed-subs", "no-embed-thumbnail", "embed-thumbnail", "no-embed-metadata", "embed-metadata", "no-embed-chapters", "embed-chapters", "no-embed-info-json", "embed-info-json", "parse-metadata", "replace-in-metadata", "xattrs", "concat-playlist", "no-concat-playlist", "sub-langs", "sub-format", "sub-langs", "write-subs", "write-auto-subs", "all-subs", "list-subs", "sub-format", "thumbnail", "all-thumbnails", "list-thumbnails", "write-thumbnail", "write-all-thumbnails", "compat-options", "alias", "preset-alias", "no-alias", "no-preset-alias", "verbose", "v", "dump-pages", "write-pages", "print-traffic", "list-extractors", "extractor-descriptions", "force-write-archive", "break-on-existing", "break-per-input", "skip-playlist-after-errors", "age-limit", "max-downloads", "no-playlist", "yes-playlist", "age-limit", "download-archive", "max-downloads", "break-on-existing", "break-per-input", "skip-playlist-after-errors", "no-abort-on-error", "abort-on-error", "no-abort-on-error", "dump-user-agent", "extractor-args", "ies", "extractor-retries", "allow-dynamic-mpd", "hls-split-discontinuity", "username", "password", "twofactor", "video-password", "ap-mso", "ap-username", "ap-password", "ap-list-mso", "netrc-location", "batch-file", "config-location", "plugin-dirs", "proxy", "socket-timeout", "source-address", "impersonate", "xff", "http-chunk-size", "playlist-items", "min-filesize", "max-filesize", "date", "datebefore", "dateafter", "match-filters", "download-sections", "downloader", "downloader-args", "concurrent-fragments", "limit-rate", "throttled-rate", "retries", "file-access-retries", "fragment-retries", "buffer-size", "playlist-reverse", "playlist-random", "xattr-set-filesize", "fixup", "ffmpeg-location", "parse-metadata", "replace-in-metadata", "concat-playlist", "sub-langs", "sub-format", "compat-options", "alias", "verbose", "dump-pages", "write-pages", "print-traffic", "age-limit", "max-downloads"],
    query: ["help", "version", "h", "j", "dump-json", "J", "dump-single-json", "g", "get-url", "e", "get-title", "get-id", "get-thumbnail", "get-description", "get-duration", "get-filename", "F", "list-formats", "list-subs", "list-thumbnails", "list-extractors", "extractor-descriptions", "ap-list-mso", "list-impersonate-targets", "dump-user-agent", "s", "simulate", "print", "O", "print-to-file", "skip-download", "no-download", "quiet", "q", "no-warnings", "flat-playlist", "no-flat-playlist"],
  }, ["yt-dlp", "youtube-dl", "yt-dlp_x86", "youtube-dlc"]),
  ...mediaTable({
    mode: "option",
    writes: ["o", "output", "r", "record", "record-and-play", "record-and-pipe"],
    values: ["p", "player", "player-args", "player-passthrough", "player-fifo", "player-http", "player-external-http", "player-external-http-interface", "player-external-http-port", "player-external-http-continuous", "fifo", "http-host", "http-port", "http-continuous", "http-disable-host-header", "http-disable-path-prefix", "http-path-prefix", "http-static-dir", "http-static-dir-index", "http-root", "interface", "ipv4", "ipv6", "http-proxy", "https-proxy", "proxy", "stream-segment-attempts", "stream-segment-threads", "stream-segment-timeout", "stream-timeout", "stream-segment-queue-deadline", "hls-segment-stream-data", "hls-segment-ignore-names", "hls-segment-key-uri", "hls-segment-threads", "hls-segment-timeout", "hls-segment-queue-deadline", "hls-playlist-reload-attempts", "hls-playlist-reload-time", "hls-playlist-reload-time-segment", "hls-playlist-reload-time-default", "hls-start-offset", "hls-duration", "hls-live-edge", "hls-segment-ignore-names", "hls-segment-key-uri", "hls-segment-threads", "hls-segment-timeout", "hls-segment-queue-deadline", "dash-segment-stream-data", "dash-segment-ignore-names", "dash-segment-threads", "dash-segment-timeout", "dash-segment-queue-deadline", "ffmpeg-ffmpeg", "ffmpeg-video-transcode", "ffmpeg-audio-transcode", "ffmpeg-copyts", "ffmpeg-start-at-zero", "ffmpeg-loglevel", "ffmpeg-out", "ffmpeg-fout", "ffmpeg-verbose", "ffmpeg-verbose-path", "retry-streams", "retry-open", "retry-max", "default-stream", "stream-sorting-excludes", "stream-sorting", "url", "plugin-dirs", "plugin", "plugins", "config", "loglevel", "l", "json", "stream-url", "show-matchers", "can-handle-url", "resolve-url", "plugins", "plugin", "plugin-dirs", "config", "loglevel", "retry-streams", "retry-open", "retry-max", "default-stream", "stream-sorting-excludes", "stream-sorting", "url"],
    query: ["help", "version", "h", "json", "stream-url", "show-matchers", "can-handle-url", "resolve-url", "plugins", "V"],
  }, ["streamlink", "livestreamer"]),
  ...mediaTable({
    mode: "option",
    writes: ["record-file", "stream-record", "screenshot-dir", "log-file", "watch-later-directory"],
    values: ["vo", "ao", "vf", "af", "start", "end", "length", "speed", "volume", "mute", "fullscreen", "fs", "window-scale", "geometry", "autofit", "autofit-larger", "autofit-smaller", "title", "force-window", "idle", "pause", "loop", "loop-file", "loop-playlist", "shuffle", "playlist-start", "playlist", "external-file", "sub-file", "audio-file", "cover-art-file", "input-ipc-server", "input-terminal", "input-cursor", "input-vo-keyboard", "osc", "osd-level", "osd-duration", "osd-font", "osd-font-size", "osd-color", "osd-border-color", "osd-border-size", "osd-shadow-offset", "osd-shadow-color", "osd-back-color", "osd-bar-align-x", "osd-bar-align-y", "osd-bar-w", "osd-bar-h", "osd-bar-outline-size", "osd-bar-outline-color", "sub", "sid", "secondary-sid", "sub-visibility", "sub-delay", "sub-speed", "sub-pos", "sub-scale", "sub-font", "sub-font-size", "sub-color", "sub-border-color", "sub-border-size", "sub-shadow-offset", "sub-shadow-color", "sub-back-color", "sub-bold", "sub-italic", "sub-justify", "sub-align-x", "sub-align-y", "sub-margin-x", "sub-margin-y", "sub-ass-override", "sub-ass-force-style", "sub-ass-styles", "sub-ass-scale-with-window", "sub-ass-vsfilter-blur-compat", "sub-ass-vsfilter-aspect-compat", "sub-ass-video-aspect-override", "sub-ass-use-video-data", "sub-auto", "sub-file-paths", "sub-codepage", "sub-fps", "sub-gauss", "sub-gray", "sub-fix-timing", "sub-fix-timing-threshold", "sub-fix-timing-keep", "sub-use-margins", "sub-ass-force-margins", "sub-ass-justify", "audio", "aid", "audio-delay", "audio-pitch-correction", "audio-normalize-downmix", "audio-channels", "audio-samplerate", "audio-format", "audio-buffer", "audio-device", "audio-exclusive", "audio-spdif", "audio-client-name", "audio-set-media-role", "audio-stream-silence", "audio-wait-open", "audio-fallback-to-null", "video", "vid", "video-rotate", "video-aspect-override", "video-aspect-method", "video-unscaled", "video-zoom", "video-pan-x", "video-pan-y", "video-align-x", "video-align-y", "video-margin-ratio-left", "video-margin-ratio-right", "video-margin-ratio-top", "video-margin-ratio-bottom", "brightness", "contrast", "saturation", "gamma", "hue", "sharpen", "deinterlace", "deinterlace-field-parity", "hwdec", "hwdec-codecs", "hwdec-image-format", "vd-lavc-threads", "vd-lavc-dr", "vd-lavc-fast", "vd-lavc-skiploopfilter", "vd-lavc-skipidct", "vd-lavc-skipframe", "vd-lavc-framedrop", "vd-lavc-show-all", "vd-lavc-assume-old-x264", "vd-lavc-bitexact", "vd-lavc-software-fallback", "ad-lavc-threads", "ad-lavc-ac3drc", "ad-lavc-downmix", "ad-spdif-dtshd", "ad-lavc-o", "vd-lavc-o", "demuxer", "demuxer-lavf-format", "demuxer-lavf-o", "demuxer-lavf-analyzeduration", "demuxer-lavf-probesize", "demuxer-lavf-probe-info", "demuxer-lavf-allow-mimetype", "demuxer-lavf-buffersize", "demuxer-lavf-propagate-opts", "demuxer-lavf-hacks", "demuxer-mkv-subtitle-preroll", "demuxer-mkv-subtitle-preroll-secs", "demuxer-mkv-subtitle-preroll-secs-index", "demuxer-mkv-probe-start-time", "demuxer-mkv-probe-video-duration", "demuxer-mkv-timestamp-tolerance", "demuxer-rawvideo-codec", "demuxer-rawvideo-w", "demuxer-rawvideo-h", "demuxer-rawvideo-fps", "demuxer-rawvideo-format", "demuxer-rawvideo-mp-format", "demuxer-rawvideo-size", "demuxer-rawaudio-format", "demuxer-rawaudio-rate", "demuxer-rawaudio-channels", "demuxer-rawaudio-mp-format", "cache", "cache-secs", "cache-pause", "cache-pause-initial", "cache-pause-wait", "demuxer-max-bytes", "demuxer-max-back-bytes", "demuxer-seekable-cache", "demuxer-cache-wait", "demuxer-donate-buffer", "demuxer-termination-timeout", "stream-buffer-size", "network-timeout", "tls-verify", "tls-ca-file", "tls-cert-file", "tls-key-file", "http-header-fields", "user-agent", "referrer", "cookies", "cookies-file", "http-proxy", "ytdl", "ytdl-path", "ytdl-format", "ytdl-raw-options", "load-scripts", "scripts", "script", "script-opts", "lua", "lua-load", "javascript", "js", "js-load", "profile", "profiles", "show-profile", "use-filedir-conf", "config", "config-dir", "input-conf", "input-commands", "input-keylist", "input-key-fifo-size", "input-ar-delay", "input-ar-rate", "input-doubleclick-time", "input-right-alt-gr", "input-test", "input-file", "terminal", "force-window", "idle", "pause", "keep-open", "keep-open-pause", "snap-window", "ontop", "border", "window-dragging", "window-minimized", "window-maximized", "fullscreen", "fs-screen", "fs-screen-name", "screen", "screen-name", "current-window-scale", "hidpi-window-scale", "native-fs", "native-keyrepeat", "macos-app-activation-policy", "macos-title-bar-appearance", "macos-title-bar-material", "macos-fs-animation-duration", "macos-geometry-calculation", "cocoa-force-dedicated-gpu", "vo", "ao", "vf", "af", "start", "end", "length", "speed", "volume", "mute", "fullscreen", "window-scale", "geometry", "title", "idle", "pause", "loop", "shuffle", "playlist-start", "playlist", "external-file", "sub-file", "audio-file", "input-ipc-server", "osc", "osd-level", "sub", "sid", "audio", "aid", "video", "vid", "brightness", "contrast", "saturation", "gamma", "hue", "hwdec", "demuxer", "cache", "cache-secs", "network-timeout", "user-agent", "referrer", "cookies-file", "http-proxy", "ytdl-format", "profile", "config", "config-dir", "input-conf", "script", "scripts"],
    query: ["help", "version", "h", "list-options", "list-properties", "list-protocols"],
  }, ["mpv"]),
  ...mediaTable({
    mode: "option",
    writes: ["sout", "record-directory", "snapshot-path", "input-record-path", "sout-standard-dst"],
    values: ["vout", "aout", "codec", "demux", "stream-filter", "video-filter", "audio-filter", "sub-filter", "text-renderer", "vcodec", "acodec", "scodec", "vb", "ab", "channels", "samplerate", "width", "height", "fps", "deinterlace", "deinterlace-mode", "aspect-ratio", "crop", "zoom", "fullscreen", "embedded-video", "video-title-show", "video-title-position", "video-title-timeout", "mouse-hide-timeout", "snapshot-path", "snapshot-prefix", "snapshot-format", "snapshot-sequential", "snapshot-width", "snapshot-height", "volume", "volume-save", "volume-step", "audio-device", "audio-channels", "audio-resampler", "audio-replay-gain-mode", "audio-replay-gain-preamp", "audio-replay-gain-default", "audio-time-stretch", "spdif", "force-dolby-surround", "audio-desync", "audio-visual", "audio-visual-80-bands", "audio-visual-peaks", "audio-visual-amp", "audio-visual-window", "audio-visual-fft-window", "audio-visual-fft-overlap", "audio-visual-fft-size", "sub-track", "sub-track-id", "sub-file", "sub-autodetect-file", "sub-autodetect-fuzzy", "sub-autodetect-path", "sub-margin", "sub-text-scale", "sub-source", "sub-filter", "freetype-font", "freetype-fontsize", "freetype-color", "freetype-opacity", "freetype-background-color", "freetype-background-opacity", "freetype-outline-color", "freetype-outline-opacity", "freetype-outline-thickness", "freetype-shadow-color", "freetype-shadow-opacity", "freetype-shadow-angle", "freetype-shadow-distance", "freetype-yuvp", "freetype-text-direction", "freetype-fullwidth", "freetype-relative-fontsize", "freetype-fontsize", "freetype-color", "freetype-opacity", "input-slave", "input-record-path", "input-timeshift-path", "input-timeshift-granularity", "clock-jitter", "clock-synchro", "network-caching", "live-caching", "file-caching", "disc-caching", "sout-mux-caching", "sout-caching", "sout-all", "sout-display", "sout-keep", "sout-mux-caching", "sout", "sout-all", "sout-display", "sout-keep", "vout", "aout", "codec", "demux", "stream-filter", "video-filter", "audio-filter", "sub-filter", "text-renderer", "volume", "audio-device", "sub-track", "sub-file", "input-slave", "network-caching", "file-caching"],
    query: ["help", "version", "h", "list", "list-verbose", "module", "advanced-help", "full-help", "help-verbose", "longhelp", "version", "H"],
  }, ["vlc", "cvlc", "nvlc", "qvlc", "svlc", "rvlc"]),
  ...mediaTable({
    mode: "option",
    writes: ["dumpfile", "edlout", "edl-out"],
    values: ["vo", "ao", "vf", "af", "ss", "endpos", "frames", "srate", "aid", "vid", "sid", "alang", "slang", "sub", "subcp", "subfont", "font", "fontconfig", "spuaa", "spugauss", "forceidx", "idx", "noidx", "ni", "mc", "noskip", "skip", "hr-mp3-seek", "audiofile", "audio-demuxer", "audiofile-cache", "demuxer", "rawaudio", "rawvideo", "tv", "radio", "dvd-device", "cdrom-device", "bluray-device", "channels", "aspect", "monitoraspect", "monitorpixelaspect", "geometry", "screenw", "screenh", "bpp", "brightness", "contrast", "hue", "saturation", "gamma", "colorkey", "ontop", "fs", "vm", "zoom", "flip", "panscan", "panscanrange", "noaspect", "hardframedrop", "framedrop", "noframedrop", "autoq", "vfm", "afm", "ac", "vc", "vtag", "atag", "fourcc", "info", "playlist", "input", "mouse-movements", "joystick", "lirc", "lircconf", "ar", "key-fifo-size", "doubleclick-time", "noconsolecontrols", "consolecontrols", "slave", "input", "conf", "use-stdin", "v", "quiet", "really-quiet", "msglevel", "msgcolor", "msgmodule", "identify", "noslices", "slices", "dr", "nodr", "double", "nodouble", "direct-rendering", "nodirect-rendering", "colorkey", "ontop", "fs", "vm", "zoom", "flip", "panscan", "aspect", "monitoraspect", "geometry", "screenw", "screenh", "bpp", "brightness", "contrast", "hue", "saturation", "gamma", "vo", "ao", "vf", "af", "ss", "endpos", "frames", "aid", "vid", "sid", "sub", "font", "playlist", "input", "conf"],
    query: ["help", "version", "h", "list-options"],
  }, ["mplayer", "gmplayer"]),
  ...mediaTable({
    mode: "defaultDir", defaultDir: ".",
    writes: ["output_dir", "output-dir", "o"],
    values: ["model", "model_dir", "device", "output_format", "f", "task", "language", "temperature", "best_of", "beam_size", "patience", "length_penalty", "suppress_tokens", "initial_prompt", "condition_on_previous_text", "fp16", "temperature_increment_on_fallback", "compression_ratio_threshold", "logprob_threshold", "no_speech_threshold", "word_timestamps", "prepend_punctuations", "append_punctuations", "highlight_words", "max_line_width", "max_line_count", "max_words_per_line", "threads", "clip_timestamps", "hallucination_silence_threshold"],
    query: ["help", "version", "h"],
  }, ["whisper", "faster-whisper", "whisper-ctranslate2"]),
  ...mediaTable({
    mode: "option",
    writes: ["of", "output-file"],
    values: ["m", "model", "f", "file", "t", "threads", "p", "processors", "ot", "offset-t", "on", "offset-n", "d", "duration", "mc", "max-context", "ml", "max-len", "sow", "split-on-word", "bo", "best-of", "bs", "beam-size", "ac", "audio-ctx", "wt", "word-thold", "et", "entropy-thold", "lpt", "logprob-thold", "nth", "no-speech-thold", "tp", "temperature", "tpi", "temperature-inc", "debug-mode", "debug", "tr", "translate", "di", "diarize", "tdrz", "tinydiarize", "nf", "no-fallback", "ps", "print-special", "pc", "print-colors", "pp", "print-progress", "nt", "no-timestamps", "l", "language", "dl", "detect-language", "prompt", "carry-initial-prompt", "ov-e-device", "dtw", "log-score", "no-gpu", "fa", "flash-attn", "sns", "suppress-nst", "grammar", "grammar-rule", "grammar-penalty"],
    query: ["help", "version", "h"],
  }, ["whisper-cli", "whisper.cpp", "main-whisper"]),
  ...mediaTable({
    mode: "defaultDir", defaultDir: "separated",
    writes: ["o", "out", "output"],
    values: ["name", "repo", "d", "device", "shifts", "overlap", "split", "segment", "jobs", "j", "mp3", "mp3-bitrate", "mp3-preset", "float32", "int24", "clip-mode", "two-stems", "other-method", "filename", "model", "bag", "inference", "training", "evaluate", "test", "valid", "seed", "epochs", "batch-size", "lr", "weight-decay", "momentum", "optimizer", "scheduler", "loss", "metrics", "log", "checkpoint", "resume", "pretrained", "finetune", "freeze", "unfreeze", "distill", "quantize", "prune", "sparsify"],
    query: ["help", "version", "h", "list-models"],
  }, ["demucs"]),
  ...mediaTable({
    mode: "defaultDir", defaultDir: "output",
    writes: ["o", "output"],
    values: ["p", "params_filename", "i", "input", "c", "codec", "bitrate", "f", "filename_format", "d", "duration", "s", "offset", "mwf", "mask_extension", "stems", "filename_format", "codec", "bitrate", "duration", "offset"],
    query: ["help", "version", "h"],
  }, ["spleeter"]),
  ...mediaTable({
    mode: "gui",
    writes: ["o", "output", "render-output"],
    values: ["profile", "session", "project", "config", "geometry", "display", "screen", "style", "stylesheet", "platform", "platformpluginpath", "plugin", "restore", "debug", "verbose", "log", "logfile", "tempdir", "datadir", "configdir", "cachedir", "plugindir", "presetdir", "sampledir", "soundfont", "midi", "audio", "jack", "alsa", "pulse", "oss", "dummy", "file", "render", "mixdown", "bounce", "freeze", "thaw", "record", "play", "stop", "pause", "rewind", "fastforward", "loop", "metronome", "countin", "punchin", "punchout", "f", "frame", "s", "start-frame", "e", "end-frame", "j", "render-threads", "t", "threads", "E", "engine", "F", "render-format", "x", "use-extension", "P", "python", "python-expr", "python-text", "addons", "setaudio", "render-anim"],
    query: ["help", "version", "h", "v"],
  }, ["audacity", "tenacity", "ocenaudio", "kdenlive", "shotcut", "openshot-qt", "openshot", "pitivi", "flowblade", "olive-editor", "olive", "aegisub", "gaupol", "subtitleeditor", "ardour8", "ardour7", "ardour6", "ardour", "reaper", "lmms", "hydrogen", "rosegarden", "mixxx", "blender", "natron"]),
  ...mediaTable({
    mode: "option",
    inputs: ["i", "input"],
    writes: ["o", "output", "f", "file", "output-file"],
    values: ["s", "size", "t", "time", "q", "quality", "aspect", "w", "workaround", "c", "config", "p", "profile", "preset", "codec", "format", "bitrate", "fps", "width", "height", "geometry", "display", "screen", "style", "platform"],
    query: ["help", "version", "h", "v"],
  }, ["ffmpegthumbnailer", "wf-recorder", "gpu-screen-recorder", "simplescreenrecorder", "vokoscreenNG", "vokoscreen", "kazam", "peek", "kooha", "obs", "obs-studio"]),
  ...mediaTable({
    mode: "sink",
    values: ["gst-debug", "gst-debug-level", "gst-debug-no-color", "gst-debug-disable", "gst-plugin-path", "gst-plugin-load", "gst-registry", "gst-registry-fork", "gst-registry-update", "gst-disable-registry-fork", "gst-disable-registry-update", "gst-disable-segtrap", "gst-disable-fault-handler", "gst-fault-handler", "gst-segtrap", "gst-plugin-spew", "gst-plugin-scanner", "gst-plugin-scanner-disable", "gst-plugin-scanner-helper", "gst-plugin-scanner-helper-disable"],
    query: ["help", "version", "h", "gst-version", "gst-debug-help", "gst-plugin-path", "gst-registry"],
  }, ["gst-launch-1.0", "gst-launch"]),
  ...mediaTable({
    mode: "last",
    values: ["encryption-key", "key", "kid", "iv", "pssh", "license-url", "widevine", "playready", "fairplay", "marlin", "clearkey", "drm", "encryption-mode", "encryption-scheme", "encryption-iv-size", "encryption-kid", "encryption-key", "encryption-pssh", "encryption-license-url", "fragment-duration", "segment-duration", "timescale", "track-id", "language", "name", "role", "bandwidth", "codecs", "width", "height", "framerate", "samplerate", "channels", "bitrate", "profile", "level", "tier", "color-primaries", "color-transfer", "color-matrix", "color-range", "chroma-location", "field-order", "pixel-format", "sample-format", "channel-layout", "audio-service-type", "video-format", "audio-format", "subtitle-format", "text-format", "image-format", "font-format", "application-format", "data-format", "metadata-format", "chapter-format", "attachment-format"],
    query: ["help", "version", "h"],
  }, ["mp4fragment", "mp4encrypt", "mp4decrypt", "mp4split", "mp4compact", "mp4track", "mp4edit", "mp4tag", "mp4extract", "mp4mux", "mp4demux", "mp4info-edit"]),
  ...mediaTable({
    mode: "option",
    writes: ["output-dir", "o", "output", "mpd-name", "hls-master-playlist-name", "hls-media-playlist-name", "hls-iframe-playlist-name", "hls-subtitle-playlist-name", "hls-audio-playlist-name", "hls-video-playlist-name", "hls-text-playlist-name", "hls-image-playlist-name", "hls-font-playlist-name", "hls-application-playlist-name", "hls-data-playlist-name", "hls-metadata-playlist-name", "hls-chapter-playlist-name", "hls-attachment-playlist-name"],
    values: ["profile", "profiles", "use-segment-list", "use-segment-template", "use-segment-timeline", "segment-template", "segment-list", "segment-timeline", "segment-duration", "fragment-duration", "timescale", "track-id", "language", "name", "role", "bandwidth", "codecs", "width", "height", "framerate", "samplerate", "channels", "bitrate", "profile", "level", "tier", "color-primaries", "color-transfer", "color-matrix", "color-range", "chroma-location", "field-order", "pixel-format", "sample-format", "channel-layout", "audio-service-type", "video-format", "audio-format", "subtitle-format", "text-format", "image-format", "font-format", "application-format", "data-format", "metadata-format", "chapter-format", "attachment-format", "mpd-name", "hls-master-playlist-name", "hls-media-playlist-name", "hls-iframe-playlist-name", "hls-subtitle-playlist-name", "hls-audio-playlist-name", "hls-video-playlist-name", "hls-text-playlist-name", "hls-image-playlist-name", "hls-font-playlist-name", "hls-application-playlist-name", "hls-data-playlist-name", "hls-metadata-playlist-name", "hls-chapter-playlist-name", "hls-attachment-playlist-name", "output-dir", "encryption-key", "key", "kid", "iv", "pssh", "license-url", "widevine", "playready", "fairplay", "marlin", "clearkey", "drm", "encryption-mode", "encryption-scheme", "encryption-iv-size", "encryption-kid", "encryption-key", "encryption-pssh", "encryption-license-url"],
    query: ["help", "version", "h"],
  }, ["mp4dash", "mp4hls"]),
  ...mediaTable({ values: ["segment_duration", "fragment_duration", "mpd_output", "hls_master_playlist_output", "min_buffer_time", "minimum_update_period", "suggested_presentation_delay", "time_shift_buffer_depth", "preserved_segments_outside_live_window", "default_language", "default_text_language", "default_audio_language", "default_video_language", "generate_static_live_mpd", "allow_codec_switching", "allow_approximate_segment_timeline", "dump_stream_info", "test_packager_version", "licenses", "version", "help", "helpon", "helpfull", "helpshort", "helpmatch", "only_check_args", "tryfromenv", "undefok", "flagfile", "fromenv", "flagfile"], writes: ["mpd_output", "hls_master_playlist_output"], query: ["help", "version", "licenses", "helpon", "helpfull", "helpshort"] }, ["packager", "shaka-packager"]),
  ...mediaTable({
    writes: ["out", "output", "o"],
    values: ["add", "cat", "rem", "extract", "info", "print", "list", "tag", "untag", "set", "get", "del", "new", "old", "width", "height", "fps", "bitrate", "samplerate", "channels", "language", "name", "role", "bandwidth", "codecs", "profile", "level", "tier", "color-primaries", "color-transfer", "color-matrix", "color-range", "chroma-location", "field-order", "pixel-format", "sample-format", "channel-layout", "audio-service-type", "video-format", "audio-format", "subtitle-format", "text-format", "image-format", "font-format", "application-format", "data-format", "metadata-format", "chapter-format", "attachment-format", "encryption-key", "key", "kid", "iv", "pssh", "license-url", "widevine", "playready", "fairplay", "marlin", "clearkey", "drm", "encryption-mode", "encryption-scheme", "encryption-iv-size", "encryption-kid", "encryption-key", "encryption-pssh", "encryption-license-url", "fragment-duration", "segment-duration", "timescale", "track-id", "dash", "dash-ctx", "dash-live", "dash-profile", "dash-seg-dur", "dash-frag-dur", "dash-timescale", "dash-track-id", "dash-language", "dash-name", "dash-role", "dash-bandwidth", "dash-codecs", "dash-width", "dash-height", "dash-framerate", "dash-samplerate", "dash-channels", "dash-bitrate", "dash-profile", "dash-level", "dash-tier"],
    query: ["help", "version", "h", "info", "print", "list", "extract"],
  }, ["MP4Box", "gpac"]),
};

const SOX_EFFECTS = new Set(["allpass", "band", "bandpass", "bandreject", "bass", "bend", "biquad", "chorus", "channels", "compand", "contrast", "dcshift", "deemph", "delay", "dither", "divide", "downsample", "earwax", "echo", "echos", "equalizer", "fade", "fir", "firfit", "flanger", "gain", "highpass", "hilbert", "input", "ladspa", "loudness", "lowpass", "mcompand", "mix", "noiseprof", "noisered", "norm", "oops", "output", "overdrive", "pad", "phaser", "pitch", "rate", "remix", "repeat", "reverb", "reverse", "riaa", "silence", "sinc", "spectrogram", "speed", "splice", "stat", "stretch", "swap", "synth", "tempo", "treble", "tremolo", "trim", "upsample", "vad", "vol"]);

function mediaWrites(words: string[], dir: string): string[] {
  let at = 0;
  if (/^(?:busybox|toybox|coreutils)$/.test(words[at] ?? "") && words[at + 1] !== undefined && !words[at + 1]!.startsWith("-")) at++;
  else if (words[at] === "timeout") {
    at++;
    const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
    for (; words[at]?.startsWith("-"); at++) {
      if (words[at] === "--") { at++; break; }
      if (!words[at]!.includes("=") && values.has(words[at]!)) at++;
    }
    if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
  }
  const verb = path.basename(words[at] ?? "");
  const spec = Object.hasOwn(MEDIA, verb) ? MEDIA[verb]! : undefined;
  if (!spec || spec.mode === "never") return [];
  const args = words.slice(at + 1);
  const operands: string[] = [], written: string[] = [];
  let query = false, ended = false, decode = false, stdoutOut = false, hasOutput = false;
  const clean = (target: string) => target.replace(/^~(?=$|\/)/, os.homedir());
  const usable = (target: string | undefined): target is string =>
    target !== undefined && target !== "" && target !== "-" && target !== "/dev/null" && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:pipe|fd):/i.test(target);
  const addWritten = (target: string | undefined) => {
    if (target === "-") { stdoutOut = true; return; }
    if (!usable(target)) return;
    const dst = /(?:^|[,{])dst=([^,}]+)/.exec(target)?.[1];
    written.push(clean(dst ?? target.replace(/^file\/(?:\w+:)?/, "").replace(/^file:/, "")));
  };
  const named = (list: string[] | undefined, name: string) => list?.includes(name) ?? false;
  const baseName = (name: string) => name.split(":")[0]!;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (!ended && word === "--") { ended = true; continue; }
    if (ended || word === "-" || !word.startsWith("-") || /^-\d/.test(word)) { operands.push(word); continue; }
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const attached = eq === -1 ? undefined : body.slice(eq + 1);
      const take = () => attached ?? args[++i];
      if (name === "help" || name === "version" || named(spec.query, name) || named(spec.query, baseName(name))) { query = true; continue; }
      if (name === "decode" || name === "d") decode = true;
      if (named(spec.writes, name) || named(spec.writes, baseName(name))) {
        if (["o", "output", "P", "paths"].includes(name)) hasOutput = true;
        if (verb === "ffmpeg" || verb === "avconv") {
          if (name === "f" || name === "tee") { take(); continue; }
        }
        addWritten(take()); continue;
      }
      if (named(spec.inputs, name) || named(spec.values, name) || named(spec.values, baseName(name))) { take(); continue; }
      continue;
    }
    const body = word.slice(1);
    if (named(spec.query, body) || named(spec.query, baseName(body))) { query = true; continue; }
    if (body === "d" && spec.decodeExt) decode = true;
    if (named(spec.writes, body) || named(spec.inputs, body) || named(spec.values, body) || named(spec.values, baseName(body))) {
      if ((verb === "ffmpeg" || verb === "avconv") && (body === "f" || body === "tee")) { i++; continue; }
      const value = args[++i];
      if (["o", "output", "P", "paths"].includes(body)) hasOutput = true;
      if (named(spec.writes, body)) addWritten(value);
      continue;
    }
    const first = body[0]!;
    if (body.length > 1 && (named(spec.writes, first) || named(spec.inputs, first) || named(spec.values, first))) {
      if (named(spec.writes, first)) addWritten(body.slice(1).replace(/^=/, ""));
      continue;
    }
    if (body === "h" && named(spec.query, "h")) query = true;
  }
  if (query) return [];
  let targets: string[] = [];
  const files = operands.filter(usable);
  if (spec.mode === "option") targets = written;
  else if (spec.mode === "gui") targets = [...files, ...written];
  else if (spec.mode === "download") targets = [...written, ...(operands.length && !hasOutput && !stdoutOut ? ["."] : [])];
  else if (spec.mode === "defaultDir") targets = written.length ? written : files.length ? [spec.defaultDir ?? "."] : written;
  else if (spec.mode === "sox") {
    const effectAt = files.findIndex((file, index) => index > 0 && SOX_EFFECTS.has(file));
    const before = effectAt === -1 ? files : files.slice(0, effectAt);
    targets = [...(before.length ? [before.at(-1)!] : []), ...written];
    if (operands.includes("-") && before.length === 0) targets = written;
  } else if (spec.mode === "extract") {
    for (const file of files.slice(1)) {
      if (/^(?:tracks|chapters|tags|attachments|track-tags|segmentinfo|cuesheet|timecodes_v2|timestamps|cues)$/.test(file)) continue;
      const colon = file.indexOf(":");
      if (colon !== -1 && /^\d+$/.test(file.slice(0, colon)) && usable(file.slice(colon + 1))) targets.push(file.slice(colon + 1));
      else targets.push(file);
    }
    targets.push(...written);
  } else if (spec.mode === "sink") {
    let sink = false;
    for (const file of operands) {
      if (/^(?:multi)?filesink$/.test(file)) { sink = true; continue; }
      if (!sink) continue;
      const location = /^location=(\S+)$/.exec(file)?.[1];
      if (usable(location)) targets.push(location);
      sink = false;
    }
    targets.push(...written);
  } else if (spec.mode === "last") {
    if (written.length) targets = written;
    else if (files.length >= 2) targets = [files.at(-1)!];
    else if (files.length === 1 && spec.ext) targets = [files[0]!.replace(/\.[^/.]+$/, "") + spec.ext];
  } else if (spec.ext) {
    if (written.length) targets = written;
    else {
      const ext = decode && spec.decodeExt ? spec.decodeExt : spec.ext;
      targets = files.map((file) => file.replace(/\.[^/.]+$/, "") + ext);
    }
  } else {
    targets = [...written];
    for (const file of files) {
      const out = /(?:^|,)out=([^,]+)/.exec(file)?.[1];
      if (out && usable(out)) targets.push(out);
      else if (!/(?:^|,)(?:in|stream)=/.test(file)) targets.push(file);
    }
  }
  return [...new Set(targets.map((target) => path.resolve(dir, clean(target))))];
}

export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...mediaWrites(words, dir)].filter(Boolean).map((target) => path.resolve(dir, target));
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
