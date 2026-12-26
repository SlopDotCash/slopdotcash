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

interface MediaSpec {
  mode?: "option" | "never" | "last" | "operands" | "inplace" | "derived" | "lastOrDerived";
  subs?: Record<string, MediaSpec>;
  outLong?: string[];
  outShort?: string;
  dirLong?: string[];
  dirShort?: string;
  extraLong?: string[];
  extraShort?: string;
  longValues?: string[];
  shortValues?: string;
  singleValues?: string[];
  flagSingles?: string[];
  suppressLong?: string[];
  suppressShort?: string;
  suppressSingle?: string[];
  suppressOperands?: string[];
  defaultDir?: string;
  derivedExt?: string;
  derivedReplace?: string;
  derivedInsert?: string;
  operandAt?: number;
  minOperands?: number;
  requireAny?: string[];
}

const mediaTable = (spec: MediaSpec, names: string[]) => Object.fromEntries(names.map((name) => [name, spec]));

const FFMPEG_VALUES = ["i", "vf", "af", "acodec", "vcodec", "scodec", "filter", "filter_complex", "filter_complex_script", "lavfi", "c", "codec", "b", "maxrate", "minrate", "bufsize", "r", "s", "aspect", "ss", "t", "to", "f", "map", "preset", "tune", "crf", "pix_fmt", "ar", "ac", "ab", "g", "keyint_min", "sc_threshold", "profile", "level", "movflags", "metadata", "vframes", "frames", "q", "target", "pass", "passlogfile", "segment_time", "segment_format", "segment_list", "hls_time", "hls_segment_filename", "hls_playlist_type", "hls_flags", "hls_list_size", "dash_segment_type", "init_seg_name", "media_seg_name", "adaptation_sets", "window_size", "extra_window_size", "pattern_type", "framerate", "input_format", "video_size", "pixel_format", "sample_rate", "channels", "channel_layout", "probesize", "analyzeduration", "fflags", "flags", "thread_queue_size", "rtbufsize", "avioflags", "seek_timestamp", "timestamp", "start_time", "duration", "loglevel", "v", "stats_period", "max_muxing_queue_size", "muxrate", "muxpreload", "muxdelay", "streamid", "disposition", "program", "programid", "attachment", "attach", "dump_attachment", "map_channel", "map_meta", "map_chapters", "force_key_frames", "force_fps", "stream_loop", "fps_mode", "vsync", "async", "sample_fmt", "volume", "x264-params", "x265-params", "qp", "qmin", "qmax", "refs", "bf", "threads", "thread_type", "gop_size", "intra_refresh", "weightp", "weightb", "aq_mode", "aq_strength", "rc", "rc_max_rate", "rc_min_rate", "rc_buffer_size", "crf_max", "deblock", "partitions", "me_method", "subq", "trellis", "direct_pred", "slices", "filter_threads", "filter_complex_threads", "graph_filename", "timelimit", "cpuflags", "cpucount", "max_alloc", "sdp_file", "timecode", "enc_time_base", "copytb", "dts_delta_threshold", "dts_error_threshold", "max_error_rate", "abort_on", "guess_layout_max", "metadata_header_padding", "audio_service_type", "request_sample_fmt", "aresample", "audio_sync_method", "start_at_zero", "seekable", "ignore_unknown", "find_stream_info", "reinit_filter", "discard", "benchmark", "xerror", "recast_media", "newvideo", "newaudio", "newsubtitle", "stream_group", "stream_group_map", "filter_script", "filtergraph", "graph", "downmix", "initial_pause", "preload", "strm", "hls_segment_type", "hls_fmp4_init_filename", "hls_key_info_file", "hls_enc_key", "hls_enc_key_url", "hls_enc_iv", "use_template", "use_timeline", "remove_at_exit", "strftime", "strftime_mkdir", "update", "segment_wrap", "segment_list_size", "segment_list_flags", "segment_start_number", "segment_clocktime_offset", "reference_stream", "break_non_keyframes", "individual_header_trailer", "write_header_trailer", "reset_timestamps", "initial_offset", "segment_time_delta", "segment_format_options", "segment_list_type", "segment_list_entry_prefix", "segment_atclocktime", "segment_clocktime_wrap_duration", "segment_timeclocktime", "dash", "streaming", "ldash", "lhls", "master_m3u8_publish_rate", "http_persistent", "http_opts", "ignore_io_errors", "timeout", "listen", "listen_timeout", "send_buffer_size", "recv_buffer_size", "tcp_nodelay", "localaddr", "localport", "pkt_size", "buffer_size", "bitrate", "fifo_size", "overrun_nonfatal", "reorder_queue_size", "latency", "mode", "payload_type", "ssrc", "cname", "fec", "passphrase", "pbkeylen", "enforced_encryption", "key", "iv", "crypto_options", "srtp_out_suite", "srtp_out_params", "srtp_in_suite", "srtp_in_params", "whip_flags", "bearer_token", "authorization", "user_agent", "headers", "referer", "cookies", "http_proxy", "multiple_requests", "post_data", "mime_type", "icy", "auth_type", "tls_verify", "ca_file", "cert_file", "key_file", "listen_mode", "verifyhost", "http_version", "chunked_post", "send_expect_100", "method", "content_type", "boundary", "chunk_size", "speed", "max_delay", "skip_initial_bytes", "correct_ts_overflow", "use_wallclock_as_timestamps", "avoid_negative_ts", "ignore_editlist", "max_interleave_delta", "output_ts_offset", "chunk_duration", "frag_duration", "frag_size", "min_frag_duration", "ism_lookahead", "video_track_timescale", "brand", "use_editlist", "fragment_index", "movie_timescale", "omit_tfhd_offset", "auto_alt_ref", "arnr_max_frames", "arnr_strength", "arnr_type", "lag_in_frames", "error_resilient", "max_partition_size", "min_partition_size", "noise_sensitivity", "tile_columns", "tile_rows", "row_mt", "enable_cdef", "enable_restoration", "denoise_noise_level", "denoise_block_size", "undershoot_pct", "overshoot_pct", "minsection_pct", "maxsection_pct", "frame_parallel", "b_strategy", "bframebias", "b_sensitivity", "b_pyramid", "direct_8x8_inference", "open_gop", "bluray_compat", "constrained_intra", "x264opts", "aq-mode", "aq-strength", "psy-rd", "psy-trellis", "rc-lookahead", "sliced-threads", "sync-lookahead", "thread-lookahead", "vbv-bufsize", "vbv-maxrate", "vbv-init", "nal-hrd", "filler", "pic-struct", "crop-rect", "overscan", "videoformat", "range", "colormatrix", "transfer", "colorprim", "chromaloc", "master-display", "max-cll", "min-keyint", "scenecut", "intra-refresh", "qpfile", "stats", "slow-firstpass", "turbo", "fastfirstpass", "keyint", "bframes", "b-adapt", "b-bias", "b-pyramid", "open-gop", "bluray-compat", "avcintra-class", "avcintra-flavor", "motion-est", "subme", "partition", "direct", "me-range", "chroma-qp-offset", "deadzone-inter", "deadzone-intra", "qpmin", "qpmax", "qpstep", "ipratio", "pbratio"];
const FFMPEG_FLAGS = ["y", "n", "vn", "an", "sn", "dn", "hide_banner", "nostdin", "stats", "nostats", "copyts", "shortest", "re", "copy_unknown", "xerror", "benchmark", "benchmark_all", "dump", "hex"];
const FFMPEG_QUERY = ["version", "h", "help", "formats", "codecs", "encoders", "decoders", "filters", "pix_fmts", "layouts", "sample_fmts", "colors", "devices", "bsfs", "protocols", "buildconf", "sources", "sinks", "hwaccels", "L", "license"];
const FFMPEG: MediaSpec = { mode: "operands", longValues: FFMPEG_VALUES, flagSingles: FFMPEG_FLAGS, suppressSingle: FFMPEG_QUERY, extraLong: ["passlogfile"], minOperands: 1 };

const MAGICK_VALUES = ["resize", "crop", "quality", "format", "density", "background", "gravity", "extent", "rotate", "blur", "sharpen", "level", "gamma", "modulate", "threshold", "posterize", "colors", "depth", "define", "set", "label", "comment", "profile", "thumbnail", "sample", "scale", "chop", "splice", "border", "frame", "shadow", "fill", "stroke", "strokewidth", "font", "pointsize", "draw", "annotate", "caption", "evaluate", "function", "fx", "channel", "alpha", "compose", "geometry", "page", "repage", "fuzz", "transparent", "opaque", "contrast", "solarize", "sepia-tone", "vignette", "swirl", "wave", "implode", "spread", "noise", "paint", "charcoal", "edge", "emboss", "sketch", "ordered-dither", "random-threshold", "lat", "adaptive-resize", "adaptive-sharpen", "adaptive-blur", "distort", "morphology", "convolve", "median", "mean-shift", "kuwahara", "wavelet-denoise", "bilateral-blur", "sigmoidal-contrast", "brightness-contrast", "colorize", "tint", "shade", "path", "metric", "tile", "texture", "size", "units", "interlace", "sampling-factor", "strip", "auto-orient", "flip", "flop", "trim", "normalize", "equalize", "negate", "monochrome", "clamp", "append", "combine", "composite", "separate", "delay", "loop", "dispose", "layers", "morph", "average", "evaluate-sequence", "poly", "process", "read-mask", "write-mask", "mask", "clip-mask", "clip-path", "region", "virtual-pixel", "interpolate", "filter", "support", "attenuate", "bias", "black-point-compensation", "blue-primary", "bordercolor", "colorspace", "compress", "debug", "display", "dither", "encoding", "endian", "extract", "family", "green-primary", "highlight-color", "identify", "intensity", "intent", "kerning", "limit", "log", "mattecolor", "monitor", "origin", "precision", "preview", "quantize", "quiet", "red-primary", "regard-warnings", "render", "respect-parenthesis", "seed", "stretch", "style", "synchronize", "taint", "tile-offset", "transparent-color", "treedepth", "type", "undercolor", "verbose", "version", "view", "weight", "white-point", "window", "window-group", "write", "adjoin", "affine", "antialias", "authenticate", "auto-gamma", "auto-level", "auto-threshold", "backdrop", "bench", "black-threshold", "blue-shift", "canny", "cdl", "clahe", "clip", "clone", "clut", "coalesce", "colormap", "compare", "complex", "connected-components", "contrast-stretch", "copy", "cycle", "decipher", "deconstruct", "delete", "descend", "deskew", "despeckle", "direction", "displace", "dissolve", "duplicate", "encipher", "enhance", "features", "fft", "flatten", "floodfill", "foreground", "gaussian-blur", "grayscale", "hald-clut", "help", "hough-lines", "ift", "immutable", "insert", "interpolative-resize", "inverse", "kmeans", "level-colors", "linear-stretch", "liquid-rescale", "list", "local-contrast", "lowlight-color", "magnify", "map", "mode", "moments", "mosaic", "motion-blur", "orient", "perceptible", "ping", "polaroid", "print", "radial-blur", "raise", "range-threshold", "read", "remap", "resample", "roll", "scene", "segment", "selective-blur", "shave", "shear", "similarity-threshold", "smush", "sort-pixels", "sparse-color", "statistic", "subimage-search", "swap", "transpose", "transverse", "unique-colors", "unsharp", "white-balance", "white-threshold"];
const CONVERT: MediaSpec = { mode: "last", longValues: MAGICK_VALUES, minOperands: 2 };
const MOGRIFY: MediaSpec = { mode: "inplace", longValues: MAGICK_VALUES, dirLong: ["path"], minOperands: 1 };

const MEDIA: Record<string, MediaSpec> = Object.assign(Object.create(null), {
  ...mediaTable(FFMPEG, ["ffmpeg", "avconv"]),
  ...mediaTable({ mode: "never" }, ["ffprobe", "avprobe", "ffplay", "avplay", "identify", "mediainfo", "soxi", "sndfile-info", "opusinfo", "mkvinfo", "mp4info", "mp4dump", "webpinfo", "jxlinfo", "heif-info", "exrheader", "iinfo", "tiffinfo", "vipsheader", "fpcalc", "play", "aplay", "paplay", "pw-play", "display", "animate"]),
  ...mediaTable({ outShort: "o", longValues: ["input", "output", "preset", "encoder", "e", "quality", "q", "vb", "b", "rate", "r", "width", "w", "height", "l", "crop", "decomb", "denoise", "sharpen", "audio", "aencoder", "ab", "arate", "mixdown", "subtitle", "subtitle-burned", "chapters", "format", "f", "start-at", "stop-at", "previews", "start-at-preview", "encopts", "x264-preset", "x264-tune", "x264-profile", "h264-level", "vfr", "cfr", "pfr", "two-pass", "turbo", "maxWidth", "maxHeight", "modulus", "display-width", "pixel-aspect", "anamorphic", "custom-anamorphic", "rotate", "pad", "colorspace", "nlmeans", "nlmeans-tune", "hqdn3d", "chromasmooth", "unsharp", "lapsharp", "deblock", "deblock-tune", "subtitle-forced", "subtitle-default", "native-language", "native-dub", "first-subtitle", "all-subtitles", "srt-file", "srt-codeset", "srt-offset", "srt-lang", "ssa-file", "ssa-codeset", "ssa-offset", "ssa-lang", "audio-copy-mask", "audio-fallback", "keep-metadata", "metadata", "gain", "drc", "normalize-mix-level", "aq", "ac", "audio-lang-list", "all-audio", "first-audio", "preset-import-file", "preset-export-file", "preset-export-description", "queue-import-file", "queue-export-file", "json", "title", "min-title-duration", "main-feature", "chapter", "angle"], shortValues: "ioeqbrwl", suppressLong: ["scan", "preset-list"], outLong: ["output"], suppressSingle: ["h"] }, ["HandBrakeCLI"]),
  ...mediaTable({ outShort: "o", longValues: ["ovc", "oac", "of", "vf", "af", "ss", "endpos", "frames", "o", "ofps", "x264encopts", "xvidencopts", "lavcopts", "lameopts", "faacopts", "mp3lameopts", "twolameopts", "toolameopts", "divx4opts", "rawvideo", "rawaudio", "demuxer", "audio-demuxer", "sub-demuxer", "aid", "vid", "sid", "alang", "slang", "sub", "subfile", "font", "subfont", "subcp", "subdelay", "subfps", "subpos", "subwidth", "subalignment", "subfont-text-scale", "subfont-osd-scale", "subfont-blur", "subfont-outline", "subfont-autoscale", "ass", "ass-font", "ass-font-scale", "ass-color", "ass-border-color", "ass-font-size", "ass-line-spacing", "ass-top-margin", "ass-bottom-margin", "ass-use-margins", "ass-vsfilter-aspect-compat", "embeddedfonts", "noembeddedfonts", "ass-force-style", "ass-styles", "ass-hinting", "ass-shaper", "ass-justify"], defaultDir: "test.avi" }, ["mencoder"]),
  ...mediaTable({ outShort: "o", longValues: ["output", "title", "language", "track-name", "default-track", "forced-track", "compression", "split", "append-to", "track-order", "chapter-language", "chapter-charset", "chapters", "global-tags", "tags", "attachment-name", "attachment-mime-type", "attachment-description", "attach-file", "attach-file-once", "file-attachment", "segmentinfo", "segment-uid", "prev-segment-uid", "next-segment-uid", "timestamp-scale", "default-duration", "fix-bitstream-timing-information", "disable-language-ietf", "disable-track-statistics-tags", "generate-chapters", "generate-chapters-name-template", "generate-chapters-interval", "cue-duration", "cue-cluster-duration", "clusters-in-meta-seek"], suppressLong: ["identify", "identify-verbose", "identify-for-mmg", "list-types", "capabilities"], suppressShort: "i", outLong: ["output"] }, ["mkvmerge"]),
  ...mediaTable({ mode: "inplace", longValues: ["edit", "set", "add-attachment", "replace-attachment", "attachment-name", "attachment-mime-type", "attachment-description", "tags", "chapters", "title", "add-track-statistics-tags", "set-uid", "segment-uid", "prev-segment-uid", "next-segment-uid", "timestamp-scale", "default-duration", "fix-bitstream-timing-information", "disable-language-ietf", "disable-track-statistics-tags"], minOperands: 1 }, ["mkvpropedit"]),
  ...mediaTable({ mode: "last", longValues: ["track", "fragment-duration", "tfdt-start", "trun-flags"], minOperands: 2 }, ["mp4fragment"]),
  ...mediaTable({ mode: "last", longValues: ["method", "key", "property", "fragments-info", "global-options", "track-options", "audio-codec", "video-codec", "subtitle-codec", "encryption-mode", "encryption-algorithm", "encryption-key", "encryption-iv", "encryption-kid", "encryption-pssh", "encryption-system-id", "encryption-data", "encryption-license-url", "encryption-certificate", "encryption-certificate-url", "encryption-certificate-data", "encryption-certificate-type", "encryption-certificate-format", "encryption-certificate-encoding", "encryption-certificate-password", "encryption-certificate-key", "encryption-certificate-key-password", "encryption-certificate-key-type", "encryption-certificate-key-format", "encryption-certificate-key-encoding"], minOperands: 2 }, ["mp4encrypt", "mp4decrypt"]),
  ...mediaTable({ dirLong: ["output-dir"], longValues: ["output-dir", "mpd-name", "hls", "use-segment-timeline", "use-segment-list", "use-segment-template", "segment-duration", "min-buffer-time", "max-playout-rate", "mpd-title", "mpd-source", "mpd-copyright", "mpd-more-info-url", "mpd-lang", "mpd-profile", "mpd-type", "mpd-availability-start-time", "mpd-publish-time", "mpd-min-update-period", "mpd-time-shift-buffer-depth", "mpd-suggested-presentation-delay", "mpd-max-segment-duration", "mpd-max-subsegment-duration", "mpd-segment-alignment", "mpd-subsegment-alignment", "mpd-bitstream-switching", "mpd-segment-starts-with-sap", "mpd-subsegment-starts-with-sap", "mpd-max-playout-rate", "mpd-min-buffer-time"] }, ["mp4dash"]),
  ...mediaTable({ outShort: "o", longValues: ["output", "comment", "delay", "loopcount", "colors", "resize", "resize-width", "resize-height", "resize-fit", "resize-touch", "scale", "crop", "flip-horizontal", "flip-vertical", "rotate-90", "rotate-180", "rotate-270", "transparent", "background", "dither", "method", "lossy", "same-delay", "same-loopcount", "same-colormap", "use-colormap", "change-color", "gamma", "conserve-memory", "multifile", "warnings"], suppressLong: ["info"], requireAny: ["o", "output", "batch"], mode: "inplace", outLong: ["output"] }, ["gifsicle"]),
  ...mediaTable({ outShort: "o", longValues: ["output", "quality", "Q", "width", "W", "height", "H", "resize-width", "resize-height", "fps", "motion-quality", "lossy-quality", "repeat", "bgcolor", "dither", "gamma", "max-colors", "min-colors", "colors", "speed", "threads"], shortValues: "QWH", outLong: ["output"] }, ["gifski"]),
  ...mediaTable({ mode: "operands", operandAt: 0, longValues: ["fps", "delay", "loops", "first", "compress", "quality"], shortValues: "fdlcq" }, ["apngasm"]),
  ...mediaTable({ outShort: "o", longValues: ["i", "o", "s", "t", "q", "a", "f", "c", "w", "m", "v", "h"], shortValues: "iostq" }, ["ffmpegthumbnailer"]),
  ...mediaTable({ mode: "last", longValues: ["s", "size", "quality"], shortValues: "s", minOperands: 2 }, ["totem-video-thumbnailer"]),
  ...mediaTable({ outShort: "o", longValues: ["i", "o", "y", "x", "w", "H", "f", "e", "b", "r", "c", "k", "W", "export_asr", "export_par", "export_fps", "export_bitrate", "export_bufsize", "export_rc_maxrate", "export_rc_minrate", "export_rc_bufsize", "export_rc_initial_buffer_occupancy"], shortValues: "ioyxwHf" }, ["transcode"]),
  ...mediaTable({ longValues: ["messages", "cache", "minlength", "decrypt", "profile"], subs: {
    mkv: { mode: "operands", operandAt: 2 },
    backup: { mode: "operands", operandAt: 1 },
  } }, ["makemkvcon"]),
  ...mediaTable({ outShort: "o", longValues: ["output-name", "output-prefix", "skip", "until", "cuesheet", "tag", "tag-from-file", "picture", "padding", "seektable"], mode: "derived", derivedExt: ".srt", outLong: ["out"] }, ["ccextractor"]),
  ...mediaTable({ dirLong: ["output_dir"], dirShort: "o", longValues: ["output_dir", "output_format", "model", "language", "task", "device", "temperature", "best_of", "beam_size", "patience", "length_penalty", "suppress_tokens", "initial_prompt", "compression_ratio_threshold", "logprob_threshold", "no_speech_threshold", "prepend_punctuations", "append_punctuations", "max_line_width", "max_line_count", "max_words_per_line", "threads", "clip_timestamps", "hallucination_silence_threshold"], shortValues: "o", defaultDir: "." }, ["whisper"]),
  ...mediaTable({ outShort: "o", longValues: ["i", "o", "m", "l", "input", "output", "model", "lang", "language"], shortValues: "ioml" }, ["vosk-transcriber"]),
  ...mediaTable({ outLong: ["o", "record-file"], longValues: ["o", "record-file", "vo", "ao", "start", "end", "length", "volume", "geometry", "autofit", "window-scale", "video-zoom", "video-pan-x", "video-pan-y", "video-rotate", "video-aspect", "video-aspect-override", "panscan", "hwdec", "hwdec-codecs", "vd-lavc-threads", "vd-lavc-dr", "vd-lavc-skiploopfilter", "vd-lavc-skipidct", "vd-lavc-skipframe", "vd-lavc-fast", "vd-lavc-assume-old-x264", "vd-lavc-check-hw-profile", "vd-lavc-software-fallback", "vd-lavc-o", "vd-lavc-set-o", "vd-lavc-append-o", "vd-lavc-remove-o", "ad-lavc-threads", "ad-lavc-ac3drc", "ad-lavc-downmix", "ad-lavc-o", "ad-lavc-set-o", "ad-lavc-append-o", "ad-lavc-remove-o", "oac", "ovc", "of", "ofps", "ofopts", "oacopts", "ovcopts"], suppressLong: ["help", "version", "list-options", "list-properties", "list-protocols", "list-demuxers", "list-decoders", "list-encoders", "list-filters", "list-afilters", "list-vfilters", "list-audio-outputs", "list-video-outputs", "list-input-drivers"] }, ["mpv"]),
  ...mediaTable(CONVERT, ["convert", "composite", "montage"]),
  ...mediaTable({ mode: "last", longValues: MAGICK_VALUES, minOperands: 3 }, ["compare"]),
  ...mediaTable(MOGRIFY, ["mogrify"]),
  ...mediaTable({ mode: "last", longValues: ["window", "resize", "crop", "density", "quality", "format", "background", "gravity", "extent", "rotate", "blur", "sharpen", "level", "gamma", "modulate", "threshold", "posterize", "colors", "depth", "define", "set", "label", "comment", "profile", "thumbnail", "sample", "scale", "chop", "splice", "border", "frame", "shadow", "fill", "stroke", "strokewidth", "font", "pointsize", "draw", "annotate", "caption", "evaluate", "function", "fx", "channel", "alpha", "compose", "geometry", "page", "repage", "fuzz", "transparent", "opaque", "solarize", "sepia-tone", "vignette", "swirl", "wave", "implode", "spread", "noise", "paint", "charcoal", "edge", "emboss", "sketch", "ordered-dither", "random-threshold", "lat", "adaptive-resize", "adaptive-sharpen", "adaptive-blur", "distort", "morphology", "convolve", "median", "mean-shift", "kuwahara", "wavelet-denoise", "bilateral-blur", "sigmoidal-contrast", "brightness-contrast", "colorize", "tint", "shade", "path", "metric", "texture", "size", "units", "interlace", "sampling-factor", "composite", "delay", "loop", "dispose", "layers", "morph", "average", "evaluate-sequence", "poly", "process", "read-mask", "write-mask", "mask", "clip-mask", "clip-path", "region", "virtual-pixel", "interpolate", "filter", "support", "attenuate", "bias", "black-point-compensation", "blue-primary", "bordercolor", "colorspace", "compress", "display", "dither", "encoding", "endian", "extract", "family", "green-primary", "highlight-color", "intensity", "intent", "kerning", "limit", "log", "mattecolor", "origin", "precision", "quantize", "red-primary", "seed", "stretch", "style", "tile-offset", "transparent-color", "treedepth", "type", "undercolor", "view", "weight", "white-point", "window-group", "write"], minOperands: 1 }, ["import"]),
  ...mediaTable({ mode: "operands", operandAt: 2, longValues: ["cache-max", "cache-max-files", "cache-max-mem", "cache-max-operations", "concurrency", "disc-threshold", "tile-size", "tile-height", "tile-width", "tile-overlap"], suppressOperands: ["list", "help", "version", "classes", "operations", "enums", "flags"] }, ["vips"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "size", "s", "c", "t", "crop", "linear", "export-profile", "import-profile", "intent", "depth", "format", "quality"], shortValues: "osct" }, ["vipsthumbnail"]),
  ...mediaTable({ mode: "inplace", longValues: ["out", "dir", "simulate"], shortValues: "o", outLong: ["out"], dirLong: ["dir"], suppressLong: ["simulate"], minOperands: 1 }, ["optipng"]),
  ...mediaTable({ mode: "inplace", longValues: ["out", "pretend", "dry-run", "strip", "scale", "interlace", "bit-depth", "color-type", "compression", "filter", "threads", "timeout"], outLong: ["out"], suppressLong: ["pretend", "dry-run"], suppressShort: "p", minOperands: 1 }, ["oxipng"]),
  ...mediaTable({ mode: "inplace", longValues: ["dest", "d", "max", "m", "threshold", "t"], shortValues: "dm t".replace(" ", ""), dirLong: ["dest"], dirShort: "d", suppressLong: ["stdout", "noaction"], suppressShort: "n", minOperands: 1 }, ["jpegoptim"]),
  ...mediaTable({ mode: "last", longValues: ["quality", "iterations", "i", "lossy", "l", "transparent", "t"], shortValues: "iltkpfqvhV", minOperands: 2 }, ["zopflipng"]),
  ...mediaTable({ mode: "last", longValues: ["d", "e", "filter", "compression", "level", "strategy", "window", "memlevel"], shortValues: "de", dirShort: "d", minOperands: 1 }, ["pngcrush"]),
  ...mediaTable({ mode: "inplace", longValues: [], suppressShort: "l", minOperands: 1 }, ["advpng"]),
  ...mediaTable({ mode: "inplace", longValues: ["dry-run"], suppressLong: ["dry-run"], minOperands: 1 }, ["ect"]),
  ...mediaTable({ mode: "inplace", longValues: [], minOperands: 1 }, ["imageoptim", "wvgain"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "out", "output", "format", "quality", "resize", "crop", "rotate"], shortValues: "o", flagSingles: ["verbose", "quiet", "help", "version"] }, ["nconvert", "caesiumclt"]),
  ...mediaTable({ outShort: "o", longValues: ["near_lossless", "q", "z", "m", "size", "s", "resize", "crop", "crop_width", "crop_height", "crop_x", "crop_y", "mt", "low_memory", "af", "jpeg_like", "strong", "nostrong", "sharp_yuv", "exact", "alpha_q", "alpha_filter", "alpha_method", "alpha_cleanup", "noalpha", "hint", "metadata", "short", "o"], shortValues: "qzm s".replace(" ", "") }, ["cwebp", "gif2webp", "img2webp"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "nofancy", "nofilter", "dither", "alpha_dither", "mt", "crop", "resize", "rotate", "bmp", "tiff", "pam", "ppm", "pgm", "yuv"], shortValues: "o" }, ["dwebp"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "set", "get", "frame", "loop", "bgcolor", "duration", "mux", "demux", "animate", "blend", "dispose", "x", "y", "width", "height", "quality", "near_lossless", "q", "z", "m", "size", "s", "resize", "crop", "mt", "low_memory", "af", "jpeg_like", "strong", "nostrong", "sharp_yuv", "exact", "alpha_q", "alpha_filter", "alpha_method", "alpha_cleanup", "noalpha", "hint", "metadata", "short"], shortValues: "o", suppressLong: ["info"], suppressSingle: ["info"] }, ["webpmux"]),
  ...mediaTable({ mode: "last", longValues: ["quality", "q", "speed", "s", "jobs", "j", "depth", "d", "yuv", "range", "clap", "irot", "imir", "pasp", "colr", "pixi", "a1lx", "lsel", "min", "max", "target-usage", "codec", "end-usage", "cq-level", "near-lossless"], shortValues: "qsjd", minOperands: 2 }, ["avifenc", "avifdec", "heif-convert"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "quality", "q", "speed", "s", "jobs", "j", "depth", "d", "yuv", "range", "clap", "irot", "imir", "pasp", "colr", "pixi", "a1lx", "lsel", "min", "max", "target-usage", "codec", "end-usage", "cq-level", "near-lossless", "alpha-q", "alpha-speed", "alpha-jobs", "alpha-depth", "alpha-yuv", "alpha-range", "alpha-clap", "alpha-irot", "alpha-imir", "alpha-pasp", "alpha-colr", "alpha-pixi", "alpha-a1lx", "alpha-lsel"], shortValues: "oqsjd", mode: "derived", derivedExt: ".heic" }, ["heif-enc"]),
  ...mediaTable({ mode: "last", longValues: ["distance", "d", "effort", "e", "quality", "q", "brotli_effort", "b", "num_threads", "j"], shortValues: "deq mprfbj".replace(" ", ""), minOperands: 2 }, ["cjxl", "djxl", "cjpegli", "djpegli", "guetzli"]),
  ...mediaTable({ longValues: ["outfile", "copy", "arithmetic", "restart", "maxmemory"], outLong: ["outfile"] }, ["jpegtran", "cjpeg", "djpeg"]),
  ...mediaTable({ mode: "derived", derivedInsert: ".cleaned", longValues: ["show", "check"], suppressLong: ["show", "check"], minOperands: 1 }, ["mat2"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "b", "backend", "r", "resolution", "W", "width", "H", "height", "s", "scale", "t", "turdsize", "a", "alphamax", "O", "opttolerance", "u", "unit", "x", "blacklevel"], shortValues: "obrWHstaOux", flagSingles: ["longcoding", "opticurve", "debug", "progress", "flat", "help", "version"] }, ["potrace"]),
  ...mediaTable({ longValues: ["output-file", "input-format", "output-format", "color-count", "background-color", "corner-always-threshold", "corner-surround", "corner-threshold", "despeckle-level", "despeckle-tightness", "error-threshold", "filter-iterations", "line-reversion-threshold", "line-threshold", "log", "tangent-surround", "width-weight-factor"], outLong: ["output-file"], suppressLong: ["list-output-formats"] }, ["autotrace"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "s", "scale", "f", "filter", "t", "threshold", "b", "blur", "l", "lowpass"], shortValues: "osftbl" }, ["mkbitmap"]),
  ...mediaTable({ outShort: "o", longValues: ["i", "o", "input", "output", "indent"], shortValues: "io" }, ["scour"]),
  ...mediaTable({ mode: "last", longValues: ["indent"], minOperands: 2 }, ["svgcleaner"]),
  ...mediaTable({ mode: "derived", derivedExt: ".ppm", longValues: ["o", "q", "b", "r", "s", "H"], shortValues: "oqbrsH", suppressShort: "ci", minOperands: 1 }, ["dcraw"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "c", "p", "q", "j"], shortValues: "ocpqj" }, ["rawtherapee-cli"]),
  ...mediaTable({ mode: "last", longValues: ["width", "height", "style"], minOperands: 2 }, ["darktable-cli"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "m", "i"], shortValues: "omi" }, ["nona", "pano_modify", "pto_gen", "cpfind", "fulla", "enblend", "enfuse"]),
  ...mediaTable({ outShort: "o", extraShort: "a", longValues: ["a", "p", "o"], shortValues: "apo" }, ["align_image_stack"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "ch", "resize", "crop", "box", "text", "create", "pattern"], shortValues: "o" }, ["oiiotool"]),
  ...mediaTable({ mode: "last", longValues: ["d", "g", "compression"], shortValues: "dg", minOperands: 2 }, ["iconvert"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "fail", "warn", "hardfail"], shortValues: "o" }, ["idiff"]),
  ...mediaTable({ mode: "last", longValues: ["w", "e"], shortValues: "we", minOperands: 2 }, ["exrmakepreview"]),
  ...mediaTable({ mode: "last", longValues: ["c", "r", "w", "l", "s", "t"], shortValues: "crwlst", minOperands: 2 }, ["tiffcp", "tiff2rgba", "rgb2ycbcr", "thumbnail"]),
  ...mediaTable({ mode: "last", longValues: ["X", "Y", "Z", "m", "e", "U", "H", "V", "S", "E", "I", "J", "K", "L", "O", "P", "Q", "R", "T", "W"], shortValues: "XYZmeUHVSEIJKLOPQRTW", minOperands: 2 }, ["tiffcrop"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "x", "y", "w", "l", "r", "s", "f", "m", "c"], shortValues: "oxywlrsfmc" }, ["fax2tiff"]),
  ...mediaTable({ mode: "operands", operandAt: 1, longValues: [], defaultDir: "." }, ["tiffsplit"]),
  ...mediaTable({ outLong: ["export-filename"], longValues: ["export-filename", "file-layer"] }, ["krita"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "export-format", "D", "imgsize", "camera", "projection"], shortValues: "oD" }, ["openscad"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "D", "m", "p"], shortValues: "oDmp", mode: "derived", derivedExt: ".exr" }, ["mitsuba"]),
  ...mediaTable({ mode: "operands", operandAt: 0, longValues: ["e", "d", "q"], shortValues: "edq" }, ["scrot"]),
  ...mediaTable({ mode: "last", longValues: ["g", "t", "s", "o"], shortValues: "gtso", minOperands: 1 }, ["grim"]),
  ...mediaTable({ mode: "last", longValues: ["g", "f", "m", "d"], shortValues: "gfmd", minOperands: 1 }, ["maim"]),
  ...mediaTable({ mode: "operands", longValues: ["t", "T", "R"], shortValues: "tTR", minOperands: 1 }, ["screencapture"]),
  ...mediaTable({ outShort: "o", longValues: ["o"], shortValues: "o" }, ["spectacle"]),
  ...mediaTable({ outShort: "f", longValues: ["f", "d", "g"], shortValues: "fd" }, ["gnome-screenshot", "wf-recorder"]),
  ...mediaTable({ mode: "lastOrDerived", derivedExt: ".mp3", longValues: ["preset", "b", "V", "q", "m", "s"], shortValues: "bVqms", minOperands: 1 }, ["lame"]),
  ...mediaTable({ mode: "derived", derivedExt: ".flac", outShort: "o", outLong: ["output-name"], extraLong: ["output-prefix"], longValues: ["output-name", "output-prefix", "skip", "until", "cuesheet", "tag", "tag-from-file", "picture", "padding", "seektable"], shortValues: "o", suppressShort: "t", minOperands: 1 }, ["flac"]),
  ...mediaTable({ mode: "derived", derivedExt: ".ogg", outShort: "o", outLong: ["output"], longValues: ["output", "bitrate", "b", "min-bitrate", "m", "max-bitrate", "M", "quality", "q", "artist", "a", "title", "t", "album", "l", "genre", "G", "date", "d", "tracknum", "N", "comment", "c", "name", "n", "raw-bits", "raw-chan", "raw-rate", "raw-endianness", "resample"], shortValues: "obmMqat lGdNcn".replace(" ", ""), minOperands: 1 }, ["oggenc"]),
  ...mediaTable({ mode: "derived", derivedExt: ".wav", outShort: "o", outLong: ["output"], longValues: ["output"], shortValues: "o", minOperands: 1 }, ["oggdec", "faad"]),
  ...mediaTable({ mode: "derived", derivedExt: ".aac", outShort: "o", longValues: ["o", "b", "q"], shortValues: "obq", minOperands: 1 }, ["faac"]),
  ...mediaTable({ mode: "derived", derivedExt: ".wv", outShort: "o", longValues: ["o", "b"], shortValues: "ob", minOperands: 1 }, ["wavpack"]),
  ...mediaTable({ mode: "derived", derivedExt: ".wav", outShort: "o", longValues: ["o"], shortValues: "o", minOperands: 1 }, ["wvunpack"]),
  ...mediaTable({ mode: "last", longValues: ["bitrate", "title", "artist", "album", "genre", "date", "tracknumber", "comment"], minOperands: 2 }, ["opusenc", "opusdec"]),
  ...mediaTable({ mode: "last", longValues: ["format"], minOperands: 2 }, ["sndfile-convert", "rubberband", "shorten"]),
  ...mediaTable({ mode: "last", longValues: ["tempo", "pitch", "rate"], minOperands: 2 }, ["soundstretch"]),
  ...mediaTable({ mode: "last", longValues: ["bitrate", "quality", "q"], shortValues: "q", minOperands: 2 }, ["speexenc", "speexdec"]),
  ...mediaTable({ mode: "last", longValues: ["b", "m"], shortValues: "bm", minOperands: 2 }, ["twolame", "toolame", "mpcenc", "mpcdec"]),
  ...mediaTable({ mode: "operands", operandAt: 1, longValues: [], minOperands: 2 }, ["mac"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "V", "q"], shortValues: "oVq" }, ["qaac", "fdkaac"]),
  ...mediaTable({ longValues: ["if", "of", "br", "q"], outLong: ["of"] }, ["neroAacEnc", "neroAacDec"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "Ow", "s", "A"], shortValues: "osA" }, ["timidity", "wildmidi"]),
  ...mediaTable({ outShort: "F", longValues: ["F", "r", "g"], shortValues: "Frg" }, ["fluidsynth"]),
  ...mediaTable({ outShort: "o", longValues: ["o", "b", "B"], shortValues: "obB" }, ["csound"]),
  ...mediaTable({ outShort: "w", longValues: ["w", "b", "r"], shortValues: "wbr" }, ["mpg123", "mpg321"]),
  ...mediaTable({ mode: "operands", longValues: ["rate", "channels", "format", "f", "r", "c", "d", "D", "t"], shortValues: "frcdDt", suppressShort: "lL", minOperands: 1 }, ["arecord", "parecord", "pw-record"]),
  ...mediaTable({ mode: "operands", operandAt: 0, longValues: ["r", "c", "b"], shortValues: "rcb", minOperands: 1 }, ["rec"]),
});

interface MediaScan {
  operands: string[];
  flags: Set<string>;
  long: Set<string>;
  opts: Map<string, string[]>;
}

function mediaScan(args: string[], spec: MediaSpec): MediaScan {
  const scan: MediaScan = { operands: [], flags: new Set(), long: new Set(), opts: new Map() };
  const put = (key: string, value: string) => scan.opts.set(key, [...(scan.opts.get(key) ?? []), value]);
  const subs = Object.values(spec.subs ?? {});
  const all = [spec, ...subs];
  const longValues = new Set(all.flatMap((s) => [...(s.longValues ?? []), ...(s.outLong ?? []), ...(s.dirLong ?? []), ...(s.extraLong ?? [])]));
  const singleValues = [...new Set(all.flatMap((s) => s.singleValues ?? []))].sort((a, b) => b.length - a.length);
  const flagSingles = new Set(all.flatMap((s) => [...(s.flagSingles ?? []), ...(s.suppressSingle ?? [])]));
  const shortValues = all.map((s) => (s.shortValues ?? "") + (s.outShort ?? "") + (s.dirShort ?? "") + (s.extraShort ?? "")).join("");
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i]!;
    if (rest) { scan.operands.push(word); continue; }
    if (word === "--") { rest = true; continue; }
    if (word === "-" || !word.startsWith("-")) { scan.operands.push(word); continue; }
    if (/^-\d/.test(word)) { scan.flags.add(word[1]!); continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
      if (eq !== -1) put(name, word.slice(eq + 1));
      else if (longValues.has(name) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) put(name, args[++i]!);
      else scan.long.add(name);
      continue;
    }
    const body = word.slice(1);
    if (flagSingles.has(body)) { scan.long.add(body); continue; }
    const single = singleValues.find((name) => body === name || body.startsWith(name + "=") || body.startsWith(name + ":"));
    if (single) {
      const tail = body.slice(single.length).replace(/^[:=]/, "");
      if (tail) put(single, tail);
      else if (args[i + 1] !== undefined) put(single, args[++i]!);
      continue;
    }
    const eq = body.indexOf("=");
    if (eq !== -1 && longValues.has(body.slice(0, eq))) { put(body.slice(0, eq), body.slice(eq + 1)); continue; }
    const colon = body.indexOf(":");
    if (colon !== -1) {
      const base = body.slice(0, colon);
      const tail = body.slice(colon + 1);
      if (longValues.has(body) && args[i + 1] !== undefined) { put(body, args[++i]!); continue; }
      if (longValues.has(base) && /^[vasdtm](?::\d+)?$|^\d+$/.test(tail) && args[i + 1] !== undefined) { put(base, args[++i]!); continue; }
      if (longValues.has(base) && tail) { put(base, tail); continue; }
    }
    if (longValues.has(body) && args[i + 1] !== undefined && !args[i + 1]!.startsWith("-")) { put(body, args[++i]!); continue; }
    if (longValues.has(body)) { scan.long.add(body); for (const letter of body) scan.flags.add(letter); continue; }
    for (let j = 0; j < body.length; j++) {
      const letter = body[j]!;
      if (shortValues.includes(letter)) {
        const attached = body.slice(j + 1).replace(/^[:=]/, "");
        if (attached) put(letter, attached);
        else if (args[i + 1] !== undefined) put(letter, args[++i]!);
        break;
      }
      scan.flags.add(letter);
    }
  }
  return scan;
}

const mediaLiteral = (target: string | undefined): target is string =>
  target !== undefined && target !== "" && target !== "-" && !/[$`*?[\]]/.test(target) && !/[\u0000-\u001f\u007f-\u00a0\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\uff01-\uff5e\uffe0-\uffe6]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^(?:info|null|histogram|show|win|x|txt|fd|inline|clipboard|pipe|udp|tcp|rtmp|rtmps|rtp|srt|lavfi|testsrc|anullsrc|color|sine|aevalsrc|movie|amovie|buffer|buffersink|xc|canvas|gradient|radial-gradient|plasma|pattern|label|caption|pango|text|histogram|info|null|show|win|x|txt|fd|inline|clipboard):/i.test(target);

const mediaClean = (target: string) => target.replace(/^file:/i, "").replace(/^[a-z][a-z0-9]*:(?=[^/])/i, (m) => /^(?:png|jpg|jpeg|gif|webp|avif|heic|heif|tiff|tif|bmp|svg|pdf|mp4|mkv|webm|mov|avi|mp3|wav|flac|ogg|opus|aac|m4a):$/i.test(m) ? "" : m);
const mediaDerived = (file: string, ext: string) => file.replace(/\.[^/.]+$/, "") + ext;
const mediaInsert = (file: string, insert: string) => file.replace(/(\.[^/.]+)$/, insert + "$1");

function mediaFinish(targets: (string | undefined)[]): string[] {
  return [...new Set(targets.map((target) => target === undefined ? undefined : mediaClean(target)).filter(mediaLiteral).map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}

function mediaSpecWrites(spec: MediaSpec, args: string[]): string[] {
  const scan = mediaScan(args, spec);
  if (scan.long.has("help") || scan.long.has("version")) return [];
  let merged: MediaSpec = spec;
  let operands = scan.operands;
  if (spec.subs) {
    const sub = operands[0];
    if (!sub || !Object.hasOwn(spec.subs, sub)) return [];
    merged = { ...spec, ...spec.subs[sub]!, subs: undefined };
    operands = operands.slice(1);
  }
  if ((merged.suppressLong ?? []).some((name) => scan.long.has(name) || scan.opts.has(name))) return [];
  if ((merged.suppressSingle ?? []).some((name) => scan.long.has(name))) return [];
  if ([...(merged.suppressShort ?? "")].some((letter) => scan.flags.has(letter))) return [];
  if ((merged.suppressOperands ?? []).includes(operands[0] ?? "")) return [];
  if (merged.requireAny && !merged.requireAny.some((name) => scan.opts.has(name) || scan.long.has(name) || scan.flags.has(name))) return [];
  if (merged.minOperands !== undefined && operands.length < merged.minOperands && !(merged.outLong ?? []).some((name) => scan.opts.has(name)) && !(merged.outShort && scan.opts.has(merged.outShort)) && !(merged.dirLong ?? []).some((name) => scan.opts.has(name)) && !(merged.dirShort && scan.opts.has(merged.dirShort))) return [];
  const optValues = (names: string[] | undefined) => (names ?? []).flatMap((name) => scan.opts.get(name) ?? []);
  const outputs = [...optValues(merged.outLong), ...optValues(merged.dirLong), ...optValues(merged.extraLong),
    ...(merged.outShort ? scan.opts.get(merged.outShort) ?? [] : []),
    ...(merged.dirShort ? scan.opts.get(merged.dirShort) ?? [] : []),
    ...(merged.extraShort ? scan.opts.get(merged.extraShort) ?? [] : [])];
  const mode = merged.mode ?? "option";
  if (mode === "never") return [];
  if (outputs.length && mode === "operands") return mediaFinish([...outputs, ...(merged.operandAt !== undefined ? [operands[merged.operandAt]] : operands)]);
  if (outputs.length) return mediaFinish(outputs);
  if (mode === "option") return merged.defaultDir && operands.length ? mediaFinish([merged.defaultDir]) : [];
  if (mode === "last") return operands.length >= (merged.minOperands ?? 2) ? mediaFinish([operands.at(-1)]) : [];
  if (mode === "operands") {
    if (merged.operandAt !== undefined) return mediaFinish([operands[merged.operandAt] ?? merged.defaultDir]);
    return mediaFinish(operands);
  }
  if (mode === "inplace") return mediaFinish(operands);
  if (mode === "derived") {
    if (merged.derivedReplace) return mediaFinish(operands.map((operand) => mediaDerived(operand, merged.derivedReplace!)));
    if (merged.derivedInsert) return mediaFinish(operands.map((operand) => mediaInsert(operand, merged.derivedInsert!)));
    return mediaFinish(operands.filter((word) => word !== "-").map((operand) => mediaDerived(operand, merged.derivedExt ?? "")));
  }
  if (mode === "lastOrDerived") {
    if (operands.length >= 2) return mediaFinish([operands.at(-1)]);
    return mediaFinish(operands.map((operand) => mediaDerived(operand, merged.derivedExt ?? "")));
  }
  return [];
}

function mediaWrites(words: string[], dir: string): string[] {
  const [verb, ...args] = words;
  if (!verb) return [];
  if (verb === "timeout") {
    let at = 0;
    while (args[at]?.startsWith("-")) at += /^(?:-k|-s|--kill-after|--signal)$/.test(args[at]!) ? 2 : 1;
    return args[at + 1] ? mediaWrites(args.slice(at + 1), dir) : [];
  }
  if (/^(?:pnpm|npx|pnpx|npm|yarn|bunx)$/.test(verb)) {
    let at = 0;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--filter|-F|--filter-prod|-C|--dir|--prefix|--workspace|--cwd|--package|-p|--call|-c)$/.test(args[at]!)) at++;
    if (/^(?:exec|dlx|run|run-script|x)$/.test(args[at] ?? "")) at++;
    return args[at] ? mediaWrites(args.slice(at), dir) : [];
  }
  if (verb === "bundle" && args[0] === "exec" && args[1]) return mediaWrites(args.slice(1), dir);
  if (verb === "xcrun" && args[0]) return mediaWrites(args, dir);
  if (/^(?:poetry|uv|pipx)$/.test(verb) && args[0] === "run") {
    let at = 1;
    for (; args[at]?.startsWith("-"); at++) if (/^(?:--with|--python|-p|--extra|--group|--project|--directory|--package|--from|--index|--index-url|--find-links|--constraint|--override|--cache-dir|--config-file|--env-file|--with-editable|--with-requirements)$/.test(args[at]!)) at++;
    return args[at] ? mediaWrites(args.slice(at), dir) : [];
  }
  if (verb === "magick" || verb === "gm") {
    const sub = args[0] ?? "";
    if (["identify", "display", "animate", "conjure", "version", "help", "-version", "--version", "-help", "--help"].includes(sub)) return [];
    if (sub === "mogrify") return mediaWrites(["mogrify", ...args.slice(1)], dir);
    if (sub === "compare") {
      if (verb === "gm") {
        const at = args.findIndex((word) => word === "-file");
        return at !== -1 ? mediaFinish([args[at + 1]]) : [];
      }
      return mediaWrites(["compare", ...args.slice(1)], dir);
    }
    if (["convert", "composite", "montage", "import"].includes(sub)) return mediaWrites([sub, ...args.slice(1)], dir);
    if (verb === "gm") return [];
    return mediaSpecWrites(CONVERT, args);
  }
  if (verb === "mogrify") {
    const scan = mediaScan(args, MOGRIFY);
    const pathDir = scan.opts.get("path")?.[0];
    if (pathDir) return mediaFinish([pathDir]);
    const format = scan.opts.get("format")?.[0];
    if (format) return mediaFinish(scan.operands.map((operand) => mediaDerived(operand, "." + format.replace(/^\./, ""))));
    return mediaSpecWrites(MOGRIFY, args);
  }
  if (verb === "svgo") {
    const spec: MediaSpec = { longValues: ["i", "o", "f", "input", "output", "folder", "config", "preset", "datauri", "precision"], shortValues: "iof" };
    const scan = mediaScan(args, spec);
    const out = scan.opts.get("o")?.[0] ?? scan.opts.get("output")?.[0];
    if (out) return mediaFinish([out]);
    const folder = scan.opts.get("f")?.[0] ?? scan.opts.get("folder")?.[0];
    if (folder) return mediaFinish([folder]);
    return mediaFinish(scan.operands);
  }
  if (verb === "pngquant") {
    const spec: MediaSpec = { longValues: ["output", "ext", "quality", "speed", "posterize", "floyd"], shortValues: "s" };
    const scan = mediaScan(args, spec);
    const out = scan.opts.get("output")?.[0];
    if (out) return mediaFinish([out]);
    const ext = scan.opts.get("ext")?.[0];
    return mediaFinish(scan.operands.map((operand) => mediaDerived(operand, ext ?? "-fs8.png")));
  }
  if (verb === "mat2" && args.some((word) => word === "--inplace")) {
    const scan = mediaScan(args.filter((word) => word !== "--inplace"), { longValues: [] });
    if (scan.long.has("show") || scan.long.has("check")) return [];
    return mediaFinish(scan.operands);
  }
  if (verb === "nconvert") {
    const spec: MediaSpec = { longValues: ["o", "out", "format", "quality", "resize", "crop", "rotate"], shortValues: "o" };
    const scan = mediaScan(args, spec);
    const out = scan.opts.get("o")?.[0];
    if (out) return mediaFinish([out]);
    const format = scan.opts.get("out")?.[0];
    if (format) return mediaFinish(scan.operands.map((operand) => mediaDerived(operand, "." + format.replace(/^\./, ""))));
    return [];
  }
  if (verb === "sox") {
    if (args.some((word) => word === "--info" || word === "--help" || word === "--version" || word === "-h")) return [];
    const spec: MediaSpec = { longValues: ["v", "r", "c", "b", "e", "t", "L", "B", "buffer", "effects-file", "input-buffer", "norm", "play-rate-arg", "plot", "replay-gain", "temp"], shortValues: "vrcbetLB" };
    const scan = mediaScan(args, spec);
    const nullAt = args.findIndex((word) => word === "-n" || word === "--null");
    if (nullAt !== -1) {
      const before = args.slice(0, nullAt).filter((word) => !word.startsWith("-"));
      if (before.length === 0 && scan.operands.length) return mediaFinish([scan.operands[0]]);
      return [];
    }
    return scan.operands.length >= 2 ? mediaFinish([scan.operands[1]]) : [];
  }
  if (verb === "exiftool") {
    const outAt = args.findIndex((word) => word === "-o" || word === "-out" || word.startsWith("-o=") || word.startsWith("-out="));
    const operands = args.filter((word) => !word.startsWith("-"));
    if (outAt !== -1) {
      const word = args[outAt]!;
      const value = word.includes("=") ? word.slice(word.indexOf("=") + 1) : args[outAt + 1];
      return mediaFinish([value]);
    }
    const readOnly = /^-((csv|json|p|d|api|config|charset|lang|f|if|execute|common_args|fileOrder|progress|stay_open|overwrite_original|P|m|q|v|w|W|ext|ignore|require|srcfile|geosync|addTagsFromFile|tagsFromFile|geotag)=|overwrite_original$|tagsFromFile$|geotag$|csv$|json$|S$|s$|s\d$|G\d?$|a$|H$|D$|n$|b$|binary$|list.*$|ver$|verNum$|echo.*$|progress.*$)/;
    const assignment = args.some((word) => /^-[^=\s]+=/.test(word) && !readOnly.test(word));
    const fromFile = args.some((word) => word === "-tagsFromFile" || word.startsWith("-tagsFromFile=") || word === "-geotag" || word.startsWith("-geotag="));
    if (!assignment && !fromFile) return [];
    const overwrite = args.some((word) => word === "-overwrite_original" || word.startsWith("-overwrite_original="));
    return mediaFinish(operands.flatMap((operand) => overwrite ? [operand] : [operand, operand + "_original"]));
  }
  if (verb === "jhead") {
    const modifying = ["-autorot", "-ft", "-purejpg", "-dc", "-de", "-dt", "-mkexif", "-rgt", "-exifmap", "-nf", "-ts", "-tf", "-ta", "-te", "-tr", "-ti", "-tg", "-cl", "-ce", "-cs", "-ci", "-cu", "-cd", "-c", "-o", "-v", "-q", "-h"];
    const nfAt = args.findIndex((word) => word === "-nf" || word.startsWith("-nf"));
    const operands = args.filter((word) => !word.startsWith("-"));
    if (nfAt !== -1) {
      const word = args[nfAt]!;
      const value = word.length > 3 ? word.slice(3) : args[nfAt + 1];
      return mediaFinish([value]);
    }
    if (!args.some((word) => modifying.some((flag) => word === flag || word.startsWith(flag)) && !["-exifmap", "-o", "-v", "-q", "-h"].includes(word))) return [];
    return mediaFinish(operands);
  }
  if (verb === "vorbiscomment") {
    const spec: MediaSpec = { longValues: ["t", "c", "tag", "commentfile"], shortValues: "tc" };
    const scan = mediaScan(args, spec);
    if (!scan.flags.has("w") && !scan.flags.has("a") && !scan.long.has("write") && !scan.long.has("append")) return [];
    return mediaFinish(scan.operands);
  }
  if (verb === "metaflac") {
    const spec: MediaSpec = { longValues: ["set-tag", "set-tag-from-file", "import-picture-from", "export-picture-to", "add-seekpoint", "add-padding", "remove", "dont-use-padding", "preserve-modtime", "show-tag", "show-all-tags", "get-tag", "get-vendor-tag", "show-vendor-tag", "show-all-vendor-tags"] };
    const scan = mediaScan(args, spec);
    const exported = scan.opts.get("export-picture-to") ?? [];
    const modifying = ["set-tag", "remove-tag", "remove-all-tags", "set-tag-from-file", "import-picture-from", "remove-all-pictures", "add-seekpoint", "add-padding", "remove"].some((name) => scan.opts.has(name) || scan.long.has(name));
    if (!modifying && !exported.length) return [];
    return mediaFinish([...exported, ...(modifying ? scan.operands : [])]);
  }
  if (verb === "id3v2") {
    const spec: MediaSpec = { longValues: ["artist", "song", "album", "year", "genre", "track", "comment", "composer"], shortValues: "atAygTc" };
    const scan = mediaScan(args, spec);
    const modifying = ["a", "t", "A", "y", "g", "T", "c", "artist", "song", "album", "year", "genre", "track", "comment", "composer", "delete-all", "delete-v1", "delete-v2"].some((name) => scan.opts.has(name) || scan.long.has(name));
    if (!modifying) return [];
    return mediaFinish(scan.operands);
  }
  if (verb === "mp3gain" || verb === "aacgain") {
    const spec: MediaSpec = { longValues: ["d", "s"], shortValues: "ds" };
    const scan = mediaScan(args, spec);
    if (!scan.flags.has("r") && !scan.flags.has("a") && !scan.flags.has("k")) return [];
    return mediaFinish(scan.operands);
  }
  if (verb === "blender") {
    const spec: MediaSpec = { longValues: ["b", "o", "f", "E", "F", "render-output", "render-format", "render-engine", "python"], shortValues: "bofEF" };
    const scan = mediaScan(args, spec);
    if (!scan.flags.has("a") && !scan.opts.has("f")) return [];
    return mediaFinish([...(scan.opts.get("o") ?? []), ...(scan.opts.get("render-output") ?? [])]);
  }
  if (verb === "povray") {
    const out = args.find((word) => word.startsWith("+O") && word.length > 2)?.slice(2);
    if (out) return mediaFinish([out]);
    const input = args.find((word) => word.startsWith("+I") && word.length > 2)?.slice(2);
    if (input) return mediaFinish([mediaDerived(input, ".png")]);
    return [];
  }
  if (verb === "gst-launch-1.0" || verb === "gst-launch") {
    const targets: string[] = [];
    let element = "";
    for (let i = 0; i < args.length; i++) {
      const word = args[i]!;
      if (word === "!") { element = ""; continue; }
      if (!word.includes("=") && !word.startsWith("-")) { element = word; continue; }
      if (word.startsWith("location=") && ["filesink", "multifilesink", "splitmuxsink"].includes(element)) targets.push(word.slice("location=".length));
      if (word === "location" && args[i + 1] === "=" && args[i + 2] && ["filesink", "multifilesink", "splitmuxsink"].includes(element)) targets.push(args[i + 2]!);
    }
    return mediaFinish(targets);
  }
  if (verb === "mkvextract") {
    const operands = args.filter((word) => !word.startsWith("-"));
    if (operands.length < 2) return [];
    const mode = operands[1] ?? "";
    const specs = operands.slice(2);
    return mediaFinish(specs.map((spec) => spec.includes(":") ? spec.slice(spec.indexOf(":") + 1) : ["chapters", "tags", "cuesheet"].includes(mode) ? spec : undefined));
  }
  if (verb === "timidity") {
    const spec: MediaSpec = { outShort: "o", longValues: ["o", "s", "A"], shortValues: "osA" };
    return mediaSpecWrites(spec, args.filter((word) => !/^-[O]./.test(word)));
  }
  if (verb === "flac" && args.some((word) => word === "-a" || word === "--analyze")) {
    const spec = MEDIA["flac"]!;
    const scan = mediaScan(args, spec);
    return mediaFinish(scan.operands.map((operand) => mediaDerived(operand, ".ana")));
  }
  if (verb === "flac" && args.some((word) => word === "-d" || word === "--decode")) {
    const spec = MEDIA["flac"]!;
    const scan = mediaScan(args, spec);
    const outputs = [...(scan.opts.get("o") ?? []), ...(scan.opts.get("output-name") ?? []), ...(scan.opts.get("output-prefix") ?? [])];
    if (outputs.length && mode === "operands") return mediaFinish([...outputs, ...(merged.operandAt !== undefined ? [operands[merged.operandAt]] : operands)]);
  if (outputs.length) return mediaFinish(outputs);
    if (scan.flags.has("t")) return [];
    return mediaFinish(scan.operands.map((operand) => mediaDerived(operand, ".wav")));
  }
  if (verb === "lame" && args.some((word) => word === "--decode")) {
    const spec = MEDIA["lame"]!;
    const scan = mediaScan(args, spec);
    if (scan.operands.length >= 2) return mediaFinish([scan.operands.at(-1)]);
    return mediaFinish(scan.operands.map((operand) => mediaDerived(operand, ".wav")));
  }
  const spec = Object.hasOwn(MEDIA, verb) ? MEDIA[verb]! : undefined;
  if (!spec) return [];
  return mediaSpecWrites(spec, args);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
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
