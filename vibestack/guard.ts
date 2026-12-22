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

const sagaTable = (flags: string, names: string[]) => Object.fromEntries(names.map((name) => [name, flags]));

const SAGA: Record<string, string> = Object.assign(Object.create(null), {
  ...sagaTable("RESULT", [
    "climate_tools 0", "climate_tools 1", "climate_tools 6", "climate_tools Multi Level to Points Interpolation",
    "climate_tools Multi Level to Surface Interpolation", "contrib_perego 0", "contrib_perego 1", "contrib_perego 2",
    "contrib_perego 3", "contrib_perego 4", "contrib_perego 7", "contrib_perego Average With Mask 1",
    "contrib_perego Average With Mask 2", "contrib_perego Average With Threshold 1", "contrib_perego Average With Threshold 2", "contrib_perego Average With Threshold 3",
    "contrib_perego Directional Average", "garden_fractals 1", "garden_fractals 3", "garden_fractals Fractal Dimension of Grid Surface",
    "garden_fractals Pythagoras' Tree", "grid_analysis 12", "grid_analysis 7", "grid_analysis 9",
    "grid_analysis Aggregation Index", "grid_analysis Covered Distance", "grid_analysis Layer of extreme value", "grid_calculus 1",
    "grid_calculus 20", "grid_calculus 8", "grid_calculus 9", "grid_calculus Grid Calculator",
    "grid_calculus Grid Collection Calculator", "grid_calculus Grids Product", "grid_calculus Grids Sum", "grid_filter 0",
    "grid_filter 1", "grid_filter 18", "grid_filter 19", "grid_filter 2",
    "grid_filter 4", "grid_filter 6", "grid_filter 8", "grid_filter 9",
    "grid_filter Gaussian Filter", "grid_filter Laplacian Filter", "grid_filter Majority/Minority Filter", "grid_filter Morphological Filter",
    "grid_filter Rank Filter", "grid_filter Sharpening Filter", "grid_filter Simple Filter", "grid_filter Simple Filter (Restricted to Polygons)",
    "grid_filter User Defined Filter", "grid_tools 15", "grid_tools 20", "grid_tools 28",
    "grid_tools 29", "grid_tools 41", "grid_tools 6", "grid_tools 7",
    "grid_tools Close Gaps", "grid_tools Close Gaps with Stepwise Resampling", "grid_tools Close One Cell Gaps", "grid_tools Combine Grids",
    "grid_tools Reclassify Grid Values", "grid_tools Shrink and Expand", "grid_tools Shrink and Expand (Grid Collection)", "pointcloud_tools 6",
    "pointcloud_tools 9", "pointcloud_tools Point Cloud Reclassifier / Subset Extractor", "pointcloud_tools Point Cloud Thinning (Simple)", "shapes_grid 0",
    "shapes_grid 1", "shapes_grid 18", "shapes_grid 2", "shapes_grid 8",
    "shapes_grid Add Grid Values to Points", "shapes_grid Add Grid Values to Shapes", "shapes_grid Grid Classes Area for Polygons", "shapes_grid Grid Statistics for Points",
    "shapes_grid Grid Statistics for Polygons", "shapes_points 7", "shapes_points Remove Duplicate Points", "shapes_polygons 14",
    "shapes_polygons 15", "shapes_polygons 16", "shapes_polygons 17", "shapes_polygons 18",
    "shapes_polygons 19", "statistics_grid 2", "statistics_grid 3", "statistics_grid 7",
    "statistics_grid Global Moran's I for Grids", "statistics_grid Radius of Variance (Grid)", "statistics_grid Representativeness (Grid)", "ta_morphometry 1",
    "ta_morphometry 3", "ta_morphometry Convergence Index", "ta_morphometry Surface Specific Points", "ta_profiles 5",
    "ta_profiles Profile from Points",
  ]),
  ...sagaTable("OUTPUT", [
    "grid_analysis 10", "grid_analysis 11", "grid_analysis Analytical Hierarchy Process", "grid_analysis Ordered Weighted Averaging",
    "grid_calculus 0", "grid_calculus 10", "grid_calculus 11", "grid_calculus Fuzzify",
    "grid_calculus Grid Normalization", "grid_calculus Grid Standardization", "grid_filter 10", "grid_filter 15",
    "grid_filter 5", "grid_filter Filter Clumps", "grid_filter Mesh Denoise", "grid_filter Sieve Classes",
    "grid_tools 1", "grid_tools 11", "grid_tools 12", "grid_tools 18",
    "grid_tools 36", "grid_tools Aggregate", "grid_tools Change Data Storage", "grid_tools Change Grid Values",
    "grid_tools Change a Grid's No-Data Value", "grid_tools Invert Data/No-Data", "imagery_opencv 0", "imagery_opencv 2",
    "imagery_opencv Morphological Filter (OpenCV)", "imagery_opencv Single Value Decomposition (OpenCV)", "imagery_segmentation 5", "imagery_segmentation Connected Component Labeling",
    "imagery_vigra 0", "imagery_vigra 1", "imagery_vigra 2", "imagery_vigra 3",
    "imagery_vigra 4", "imagery_vigra 6", "imagery_vigra 8", "imagery_vigra Distance (ViGrA)",
    "imagery_vigra Edge Detection (ViGrA)", "imagery_vigra Fourier Filter (ViGrA)", "imagery_vigra Fourier Transform Inverse (ViGrA)", "imagery_vigra Morphological Filter (ViGrA)",
    "imagery_vigra Smoothing (ViGrA)", "imagery_vigra Watershed Segmentation (ViGrA)", "io_gps 1", "io_gps GPSBabel",
    "pj_georeference 2", "pj_georeference Warping Shapes", "pointcloud_tools 7", "pointcloud_tools Drop Point Cloud Attributes",
    "shapes_grid 11", "shapes_grid Clip Grid with Rectangle", "shapes_lines 2", "shapes_lines 4",
    "shapes_lines Line Properties", "shapes_lines Line Simplification", "shapes_points 10", "shapes_points 6",
    "shapes_points Add Coordinates to Points", "shapes_points Add Polygon Attributes to Points", "shapes_polygons 2", "shapes_polygons 20",
    "shapes_polygons 21", "shapes_polygons Add Point Attributes to Polygons", "shapes_polygons Flatten Polygon Layer", "shapes_polygons Polygon Properties",
    "shapes_tools 11", "shapes_tools 22", "shapes_tools 23", "shapes_tools 6",
    "shapes_tools Convert Vertex Type (2D/3D)", "shapes_tools Copy Selection to New Shapes Layer", "shapes_tools Create Chart Layer (Bars/Sectors)", "shapes_tools Generate Shapes",
    "sim_rivflow 3", "sim_rivflow RiverGridGeneration",
  ]),
  ...sagaTable("FILE", [
    "io_gdal 2", "io_gdal 4", "io_gdal 5", "io_gdal Export GeoTIFF",
    "io_gdal Export Shapes", "io_gdal Export Shapes to KML", "io_grid 0", "io_grid 10",
    "io_grid 14", "io_grid 2", "io_grid Export ESRI Arc/Info Grid", "io_grid Export Surfer Grid",
    "io_grid Export True Color Bitmap", "io_grid Export WRF Geogrid Binary Format", "io_grid_image 0", "io_grid_image 2",
    "io_grid_image 4", "io_grid_image Export Animated GIF File", "io_grid_image Export Grid to KML", "io_grid_image Export to Image File",
    "io_shapes 12", "io_shapes 14", "io_shapes 17", "io_shapes 18",
    "io_shapes 20", "io_shapes 22", "io_shapes 5", "io_shapes 7",
    "io_shapes 9", "io_shapes Export Atlas Boundary File", "io_shapes Export GPX", "io_shapes Export Point Cloud to Text File",
    "io_shapes Export Polygons to HTML Image Map", "io_shapes Export Scalable Vector Graphics (SVG) File", "io_shapes Export Simple Features to Well Known Text", "io_shapes Export Surfer Blanking File",
    "io_shapes Export TIN to Stereo Lithography File (STL)", "io_shapes Export WASP terrain map file",
  ]),
  ...sagaTable("POINTS", [
    "io_shapes 15", "io_shapes 16", "io_shapes 23", "io_shapes 24",
    "io_shapes 3", "io_shapes Import ASEG-GDF", "io_shapes Import Point Cloud from PTS File", "io_shapes Import Point Cloud from Shape File",
    "io_shapes Import Point Cloud from Text File", "io_shapes Import Shapes from XYZ", "pointcloud_tools 2", "pointcloud_tools 3",
    "pointcloud_tools Point Cloud from Grid Points", "pointcloud_tools Point Cloud from Shapes", "shapes_grid 4", "shapes_grid Grid Values to Points (randomly)",
    "shapes_points 0", "shapes_points 15", "shapes_points 2", "shapes_points 21",
    "shapes_points 4", "shapes_points 5", "shapes_points Construct Points from Table", "shapes_points Convert Line/Polygon Vertices to Points",
    "shapes_points Convert Multipoints to Points", "shapes_points Create Point Grid", "shapes_points Create Random Points", "shapes_points Populate Polygons with Points",
    "shapes_polygons 6", "shapes_polygons Convert Polygon/Line Vertices to Points",
  ]),
  ...sagaTable("GRID", [
    "db_pgsql 33", "db_pgsql Import Single Raster Band", "garden_fractals 5", "garden_fractals Gaussian Landscapes",
    "grid_tools 23", "grid_tools 32", "grid_tools Create Grid System", "grid_tools Select Grid from List",
    "grid_visualisation 5", "grid_visualisation Color Triangle Composite", "imagery_opencv 13", "imagery_opencv Inverse Fourier Transformation",
    "io_grid 1", "io_grid 12", "io_grid 3", "io_grid 4",
    "io_grid 8", "io_grid 9", "io_grid Import Binary Raw Data", "io_grid Import ESRI Arc/Info Grid",
    "io_grid Import Grid from Table", "io_grid Import MOLA Grid (MEGDR)", "io_grid Import SRTM30 DEM", "io_grid Import Surfer Grid",
    "shapes_grid 20", "shapes_grid Line Direction",
  ]),
  ...sagaTable("TABLE", [
    "climate_tools 33", "climate_tools Solar Position", "db_odbc 5", "db_odbc 8",
    "db_odbc Import Table", "db_odbc Import Table from Query", "db_pgsql 11", "db_pgsql 12",
    "db_pgsql 15", "db_pgsql Import Table", "db_pgsql Import Table from Query", "db_pgsql List Table Fields",
    "garden_fractals 0", "garden_fractals Bifurcation", "grid_visualisation 11", "grid_visualisation Create a Table from Look-up Table",
    "io_table 1", "io_table 3", "io_table Import Text Table", "io_table Import Text Table (Fixed Column Sizes)",
    "sim_ecosystems_hugget 0", "sim_ecosystems_hugget 1", "sim_ecosystems_hugget A Simple Litter System", "sim_ecosystems_hugget Carbon Cycle Simulation for Terrestrial Biomass",
    "ta_morphometry 5", "ta_morphometry Hypsometry",
  ]),
  ...sagaTable("GRIDS;", [
    "db_pgsql 30", "db_pgsql Import Raster", "grid_tools 22", "grid_tools Grids from Classified Grid and Table",
    "io_gdal 0", "io_gdal 13", "io_gdal Import Raster", "io_gdal Import from Virtual Raster (VRT)",
    "io_grid 11", "io_grid 13", "io_grid 16", "io_grid 17",
    "io_grid 19", "io_grid 7", "io_grid Import CRU Grids", "io_grid Import Erdas LAN/GIS",
    "io_grid Import RADOLAN", "io_grid Import USGS SRTM Grid", "io_grid Import WRF Geogrid Binary Format", "io_grid Import, Clip and Resample Grids",
    "io_grid_image 3", "io_grid_image Import Grids from KML", "statistics_grid 10", "statistics_grid Inverse Principal Components Rotation",
  ]),
  ...sagaTable("TARGET_OUT_GRID", [
    "grid_calculus 6", "grid_calculus Random Terrain", "grid_gridding 6", "grid_gridding Kernel Density Estimation",
    "grid_spline 1", "grid_spline 2", "grid_spline 3", "grid_spline 4",
    "grid_spline 5", "grid_spline 6", "grid_spline B-Spline Approximation", "grid_spline Cubic Spline Approximation",
    "grid_spline Multilevel B-Spline", "grid_spline Multilevel B-Spline from Grid Points", "grid_spline Thin Plate Spline", "grid_spline Thin Plate Spline (TIN)",
    "grid_tools 3", "grid_tools Mosaicking", "shapes_lines 15", "shapes_lines Line Density",
  ]),
  ...sagaTable("SHAPES", [
    "db_pgsql 23", "db_pgsql 24", "db_pgsql Import Shapes with Joined Data", "db_pgsql Import Shapes with Joined Data (GUI)",
    "io_grid_image 5", "io_grid_image Extract Image GPS Tags", "io_shapes 1", "io_shapes 10",
    "io_shapes Import GStat Shapes", "io_shapes Import WASP terrain map file", "pointcloud_tools 5", "pointcloud_tools Point Cloud to Shapes",
    "shapes_tools 0", "shapes_tools 26", "shapes_tools Create New Shapes Layer", "shapes_tools Select Shapes from List",
  ]),
  ...sagaTable("FILENAME", [
    "docs_html 1", "docs_html SVG Interactive Map", "docs_pdf 0", "docs_pdf Shapes Report",
    "io_grid 5", "io_grid Export Grid to XYZ", "io_shapes 0", "io_shapes 2",
    "io_shapes Export GStat Shapes", "io_shapes Export Shapes to XYZ", "io_table 0", "io_table Export Text Table",
    "io_virtual 0", "io_virtual Create Virtual Point Cloud Dataset",
  ]),
  ...sagaTable("OUTPUT;", [
    "grid_calculus_bsl 0", "grid_calculus_bsl 1", "grid_tools 0", "grid_tools 17",
    "grid_tools Crop to Data", "grid_tools Resampling", "pj_georeference 7", "pj_georeference Georeference with Coordinate Grids",
    "pj_proj4 13", "pj_proj4 Change Longitudinal Range for Grids", "shapes_grid 7", "shapes_grid Clip Grid with Polygon",
    "shapes_points 9", "shapes_points Separate points by direction",
  ]),
  ...sagaTable("CV_RESIDUALS CV_SUMMARY TARGET_OUT_GRID", [
    "grid_gridding 1", "grid_gridding 2", "grid_gridding 3", "grid_gridding 4",
    "grid_gridding 5", "grid_gridding 7", "grid_gridding Angular Distance Weighted", "grid_gridding Inverse Distance Weighted",
    "grid_gridding Modified Quadratic Shepard", "grid_gridding Natural Neighbour", "grid_gridding Nearest Neighbour", "grid_gridding Triangulation",
  ]),
  ...sagaTable("FLOW", [
    "sim_qm_of_esp 2", "sim_qm_of_esp 3", "sim_qm_of_esp Flow Accumulation (QM of ESP)", "sim_qm_of_esp Successive Flow Routing",
    "ta_hydrology 26", "ta_hydrology 29", "ta_hydrology Flow Accumulation (Parallelizable)", "ta_hydrology Slope Limited Flow Accumulation",
    "tin_tools 5", "tin_tools 6", "tin_tools Flow Accumulation (Parallel)", "tin_tools Flow Accumulation (Trace)",
  ]),
  ...sagaTable("PC_OUT", [
    "imagery_photogrammetry 1", "imagery_photogrammetry Colorisation (PC)", "pointcloud_tools 10", "pointcloud_tools 12",
    "pointcloud_tools 13", "pointcloud_tools 15", "pointcloud_tools 16", "pointcloud_tools Ground Classification",
    "pointcloud_tools Isolated Points Filter", "pointcloud_tools Merge Point Clouds", "pointcloud_tools Point Cloud Attribute Calculator", "pointcloud_tools Point Cloud from Table",
  ]),
  ...sagaTable("COPY", [
    "grid_tools 33", "grid_tools Copy Grid", "shapes_points 23", "shapes_points 3D Points Selection",
    "shapes_tools 28", "shapes_tools 3", "shapes_tools 4", "shapes_tools Copy Shapes",
    "shapes_tools Select by Attributes... (Numerical Expression)", "shapes_tools Select by Attributes... (String Expression)",
  ]),
  ...sagaTable("CV_RESIDUALS CV_SUMMARY PREDICTION VARIANCE", [
    "statistics_kriging 0", "statistics_kriging 1", "statistics_kriging 2", "statistics_kriging 5",
    "statistics_kriging 6", "statistics_kriging Ordinary Kriging", "statistics_kriging Ordinary Kriging (3D)", "statistics_kriging Simple Kriging",
    "statistics_kriging Simple Kriging (3D)", "statistics_kriging Universal Kriging",
  ]),
  ...sagaTable("POLYGONS", [
    "grid_analysis 20", "grid_analysis Soil Texture Classification for Tables", "shapes_grid 19", "shapes_grid 6",
    "shapes_grid Boundary Cells to Polygons", "shapes_grid Vectorizing Grid Classes", "shapes_points 16", "shapes_points Thiessen Polygons",
    "shapes_polygons 3", "shapes_polygons Convert Lines to Polygons",
  ]),
  ...sagaTable("C", [
    "grid_calculus 18", "grid_calculus 22", "grid_calculus 23", "grid_calculus 3",
    "grid_calculus Grid Addition", "grid_calculus Grid Difference", "grid_calculus Grid Division", "grid_calculus Grid Multiplication",
  ]),
  ...sagaTable("CLASSES CLASSES_LUT MODEL_SAVE PROBABILITY", [
    "imagery_opencv 10", "imagery_opencv 11", "imagery_opencv 12", "imagery_opencv 5",
    "imagery_opencv 6", "imagery_opencv 7", "imagery_opencv 8", "imagery_opencv 9",
  ]),
  ...sagaTable("INTERSECT", [
    "shapes_lines 6", "shapes_lines 8", "shapes_lines Split Lines at Points", "shapes_lines Split Lines with Lines",
    "shapes_polygons 12", "shapes_polygons 8", "shapes_polygons Polygon Self-Intersection", "shapes_polygons Polygon-Line Intersection",
  ]),
  ...sagaTable("SOLARRAD", [
    "climate_tools 3", "climate_tools 31", "climate_tools 4", "climate_tools 5",
    "climate_tools Annual Course of Daily Insolation", "climate_tools Daily Insolation over Latitude", "climate_tools Daily Solar Radiation", "climate_tools Monthly Global by Latitude",
  ]),
  ...sagaTable("AREA", [
    "grid_gridding 8", "grid_gridding Grid Cell Area Covered by Polygons", "ta_hydrology 4", "ta_hydrology Upslope Area",
    "ta_morphometry 6", "ta_morphometry Real Surface Area",
  ]),
  ...sagaTable("BUFFER", [
    "grid_tools 8", "grid_tools 9", "grid_tools Grid Buffer", "grid_tools Threshold Buffer",
    "shapes_tools 18", "shapes_tools Shapes Buffer",
  ]),
  ...sagaTable("CONNECTIVITY DENSITY FRAGMENTATION FRAGSTATS", [
    "grid_analysis 15", "grid_analysis 16", "grid_analysis 17", "grid_analysis Fragmentation (Alternative)",
    "grid_analysis Fragmentation (Standard)", "grid_analysis Fragmentation Classes from Density and Connectivity",
  ]),
  ...sagaTable("LINES", [
    "shapes_lines 0", "shapes_lines 1", "shapes_lines 14", "shapes_lines Convert Points to Line(s)",
    "shapes_lines Convert Polygons to Lines", "shapes_lines Merge Line Parts to Lines",
  ]),
  ...sagaTable("MOVES OUTPUT", [
    "shapes_points 18", "shapes_points 19", "shapes_points 20", "shapes_points 22",
    "shapes_points Snap Points to Grid", "shapes_points Snap Points to Points",
  ]),
  ...sagaTable("OUT", [
    "grid_tools 42", "grid_tools Change Grid System", "pointcloud_tools 8", "pointcloud_tools Transform Point Cloud",
    "shapes_tools 32", "shapes_tools Vertex Difference",
  ]),
  ...sagaTable("OUT_GRID", [
    "grid_calculus 17", "grid_calculus 7", "grid_calculus Fractal Brownian Noise", "grid_calculus Random Field",
    "grid_tools 4", "grid_tools Constant Grid",
  ]),
  ...sagaTable("SHAPES;", [
    "io_gdal 3", "io_gdal Import Shapes", "io_shapes 13", "io_shapes 19",
    "io_shapes Import GPX", "io_shapes Import Simple Features from Well Known Text",
  ]),
  ...sagaTable("STATS", [
    "statistics_grid 11", "statistics_grid 12", "statistics_grid 13", "statistics_grid Longitudinal Grid Statistics",
    "statistics_grid Meridional Grid Statistics", "statistics_grid Save Grid Statistics to Table",
  ]),
  ...sagaTable("TIN", [
    "tin_tools 0", "tin_tools 1", "tin_tools 2", "tin_tools Grid to TIN",
    "tin_tools Grid to TIN (Surface Specific Points)", "tin_tools Shapes to TIN",
  ]),
  ...sagaTable("ACCU_LEFT ACCU_RIGHT ACCU_TOTAL FLOW FLOW_LENGTH VAL_MEAN WEIGHT_LOSS", [
    "ta_hydrology 0", "ta_hydrology 1", "ta_hydrology Flow Accumulation (Recursive)", "ta_hydrology Flow Accumulation (Top-Down)",
  ]),
  ...sagaTable("CATALOGUE", [
    "io_gdal 14", "io_gdal 7", "io_gdal Create Raster Catalogue from Files", "io_gdal Create Raster Catalogue from Virtual Raster (VRT)",
  ]),
  ...sagaTable("CLASSES", [
    "climate_tools 19", "climate_tools Climate Classification", "ta_morphometry 4", "ta_morphometry Curvature Classification",
  ]),
  ...sagaTable("CLUSTER STATISTICS", [
    "imagery_classification 1", "imagery_classification K-Means Clustering for Grids", "imagery_isocluster 0", "imagery_isocluster ISODATA Clustering for Grids",
  ]),
  ...sagaTable("CONC GRAD SURF", [
    "sim_hydrology 6", "sim_hydrology 7", "sim_hydrology Concentration", "sim_hydrology Surface, Gradient and Concentration",
  ]),
  ...sagaTable("COUNT GRID", [
    "grid_gridding 0", "grid_gridding Shapes to Grid", "io_grid 6", "io_grid Import Grid from XYZ",
  ]),
  ...sagaTable("COUNT INDEX", [
    "grid_analysis 23", "grid_analysis 24", "grid_analysis Rao's Q Diversity Index (Classic)", "grid_analysis Simpson Index",
  ]),
  ...sagaTable("CUT;", [
    "pointcloud_tools 0", "pointcloud_tools Point Cloud Cutter", "shapes_tools 13", "shapes_tools Copy Shapes from Region",
  ]),
  ...sagaTable("DIFF MODEL", [
    "sim_qm_of_esp 0", "sim_qm_of_esp 4", "sim_qm_of_esp Diffusive Hillslope Evolution (ADI)", "sim_qm_of_esp Diffusive Hillslope Evolution (FTCS)",
  ]),
  ...sagaTable("DISSOLVED", [
    "shapes_lines 5", "shapes_lines Line Dissolve", "shapes_polygons 5", "shapes_polygons Polygon Dissolve",
  ]),
  ...sagaTable("FORMATS", [
    "io_gdal 10", "io_gdal GDAL Formats", "pj_proj4 19", "pj_proj4 Coordinate Reference System Format Conversion",
  ]),
  ...sagaTable("G H", [
    "ta_slope_stability 0", "ta_slope_stability 2", "ta_slope_stability SAFETYFACTOR", "ta_slope_stability SHALSTAB",
  ]),
  ...sagaTable("GRID GRIDS; OUT_X OUT_Y", [
    "pj_proj4 23", "pj_proj4 24", "pj_proj4 3", "pj_proj4 4",
  ]),
  ...sagaTable("INDEX", [
    "grid_analysis 25", "grid_analysis Rao's Q Diversity Index", "grid_tools 21", "grid_tools Grid Cell Index",
  ]),
  ...sagaTable("LANDFORMS", [
    "ta_morphometry 19", "ta_morphometry 22", "ta_morphometry TPI Based Landform Classification", "ta_morphometry Terrain Surface Classification (Iwahashi and Pike)",
  ]),
  ...sagaTable("LENGTH", [
    "ta_hydrology 6", "ta_hydrology 7", "ta_hydrology Flow Path Length", "ta_hydrology Slope Length",
  ]),
  ...sagaTable("LINES_OUT", [
    "shapes_lines 10", "shapes_lines 7", "shapes_lines Extract Closed Lines", "shapes_lines Line Smoothing",
  ]),
  ...sagaTable("LST", [
    "climate_tools 28", "climate_tools Land Surface Temperature", "ta_morphometry 13", "ta_morphometry Land Surface Temperature (Lapse Rates)",
  ]),
  ...sagaTable("MERGED", [
    "shapes_tools 2", "shapes_tools 24", "shapes_tools Merge Layers", "shapes_tools Merge Tables",
  ]),
  ...sagaTable("OUTPUT_GRID", [
    "grid_calculus 19", "grid_calculus Spherical Harmonic Synthesis", "grid_filter 13", "grid_filter Binary Erosion-Reconstruction",
  ]),
  ...sagaTable("PARTS", [
    "shapes_lines 12", "shapes_lines Line Parts to Separate Lines", "shapes_polygons 10", "shapes_polygons Polygon Parts to Separate Polygons",
  ]),
  ...sagaTable("RESULT1 RESULT2 RESULT3 STRIPES", [
    "contrib_perego 5", "contrib_perego 6", "contrib_perego Destriping", "contrib_perego Destriping with Mask",
  ]),
  ...sagaTable("TABLES", [
    "db_odbc 10", "db_odbc List Tables", "db_pgsql 10", "db_pgsql List Tables",
  ]),
  ...sagaTable("TABLES;", [
    "db_pgsql 6", "db_pgsql Execute SQL", "io_table 2", "io_table Import Text Table with Numbers only",
  ]),
  ...sagaTable("TARGET", [
    "pj_geotrans 0", "pj_geotrans GeoTrans (Shapes)", "pj_proj4 16", "pj_proj4 Tissot's Indicatrix",
  ]),
  ...sagaTable("TARGET; TARGET_PC", [
    "pj_proj4 1", "pj_proj4 2", "pj_proj4 25", "pj_proj4 26",
  ]),
  ...sagaTable("TPI", [
    "ta_morphometry 18", "ta_morphometry 28", "ta_morphometry Multi-Scale Topographic Position Index (TPI)", "ta_morphometry Topographic Position Index (TPI)",
  ]),
  ...sagaTable("TREND", [
    "statistics_regression 10", "statistics_regression 11", "statistics_regression Trend Analysis", "statistics_regression Trend Analysis (Shapes)",
  ]),
  ...sagaTable("VECTORS", [
    "shapes_grid 15", "shapes_grid 16", "shapes_grid 17", "shapes_grid Gradient Vectors from Surface",
  ]),
  ...sagaTable("FC PWP THETA_S", [
    "grid_analysis 27", "grid_analysis 28", "grid_analysis User Defined Coefficients",
  ]),
  ...sagaTable("A B", [
    "shapes_tools 16", "shapes_tools Split Shapes Layer Randomly",
  ]),
  ...sagaTable("A B G R", [
    "grid_visualisation 9", "grid_visualisation Split RGB Composite",
  ]),
  ...sagaTable("ACCUMULATED ALLOCATION", [
    "grid_analysis 0", "grid_analysis Accumulated Cost",
  ]),
  ...sagaTable("ACCU_LEFT ACCU_RIGHT ACCU_TOTAL FLOW VAL_MEAN", [
    "ta_hydrology 2", "ta_hydrology Flow Accumulation (Flow Tracing)",
  ]),
  ...sagaTable("ADJECANT_EDGES UPSTREAM_EDGES", [
    "shapes_lines 17", "shapes_lines Upstream Edges",
  ]),
  ...sagaTable("AFH", [
    "ta_morphometry 11", "ta_morphometry Effective Air Flow Heights",
  ]),
  ...sagaTable("AFH EFFECT", [
    "ta_morphometry 15", "ta_morphometry Wind Effect (Windward / Leeward Index)",
  ]),
  ...sagaTable("AGGREGATED", [
    "shapes_points 17", "shapes_points Aggregate Point Observations",
  ]),
  ...sagaTable("AIR GLUGLA", [
    "sim_hydrology 12", "sim_hydrology Glugla Coefficient",
  ]),
  ...sagaTable("ALLOC BUFFER DISTANCE", [
    "grid_tools 10", "grid_tools Grid Proximity Buffer",
  ]),
  ...sagaTable("ALLOCATION DIRECTION DISTANCE", [
    "grid_tools 26", "grid_tools Proximity Grid",
  ]),
  ...sagaTable("AND", [
    "grid_calculus 12", "grid_calculus Fuzzy Intersection (AND)",
  ]),
  ...sagaTable("AREA AREA_MOD SLOPE TWI", [
    "ta_hydrology 15", "ta_hydrology SAGA Wetness Index",
  ]),
  ...sagaTable("AREA FLOW_LINES QUARTERS_GRIDS;", [
    "ta_hydrology 18", "ta_hydrology Flow Accumulation (Mass-Flux Method)",
  ]),
  ...sagaTable("AREA MRN ZMAX", [
    "ta_hydrology 23", "ta_hydrology Melton Ruggedness Number",
  ]),
  ...sagaTable("ASPECT BASINS CHANNELS CHNL_BASE CHNL_DIST CONVERGENCE FLOW HCURV LSFACTOR RSP SHADE SINKS SLOPE VALL_DEPTH VCURV WETNESS", [
    "ta_compound 0", "ta_compound Compound Basic Terrain Analysis",
  ]),
  ...sagaTable("ASPECT CELL_BALANCE CONVERGENCE CURVE_CROSS CURVE_DOWNSLOPE CURVE_LONGITUDE CURVE_PLAN CURVE_PROFILE CURVE_UPSLOPE EASTNESS MASS_BALANCE NORTHNESS OPENNESS_NEG OPENNESS_POS PROTECTION SLOPE SURFACE_AREA TERRAIN_CONVEXITY TERRAIN_TEXTURE TPI TRI VRM", [
    "ta_compound 1", "ta_compound Compound Morphometric Terrain Analysis",
  ]),
  ...sagaTable("ASPECT CROSC ELEVATION FEATURES LONGC MAXIC MINIC PLANC PROFC SLOPE", [
    "ta_morphometry 23", "ta_morphometry Morphometric Features",
  ]),
  ...sagaTable("ASPECT C_CROS C_GENE C_LONG C_MAXI C_MINI C_PLAN C_PROF C_ROTO C_TANG C_TOTA EASTNESS NORTHNESS SLOPE", [
    "ta_morphometry 0", "ta_morphometry Slope, Aspect, Curvature",
  ]),
  ...sagaTable("ASPECT_SLOPE LUT", [
    "grid_visualisation 7", "grid_visualisation Aspect-Slope Grid",
  ]),
  ...sagaTable("ATB", [
    "climate_tools 15", "climate_tools Thermic Belt Classification",
  ]),
  ...sagaTable("BALANCE", [
    "ta_hydrology 10", "ta_hydrology Cell Balance",
  ]),
  ...sagaTable("BALANCE LS_FACTOR STATISTICS UPSLOPE_AREA UPSLOPE_LENGTH UPSLOPE_SLOPE", [
    "ta_hydrology 25", "ta_hydrology LS-Factor, Field Based",
  ]),
  ...sagaTable("BANDS; METADATA SWIR TIR VNIR", [
    "io_gdal 11", "io_gdal Import ASTER Scene",
  ]),
  ...sagaTable("BASE; EIGEN PCA;", [
    "statistics_grid 15", "statistics_grid Focal PCA on a Grid",
  ]),
  ...sagaTable("BASELEVEL DISTANCE", [
    "ta_channels 3", "ta_channels Vertical Distance to Channel Network",
  ]),
  ...sagaTable("BASIN BASINS CONNECTION DIRECTION NODES ORDER SEGMENTS", [
    "ta_channels 5", "ta_channels Channel Network and Drainage Basins",
  ]),
  ...sagaTable("BASINS", [
    "ta_channels 1", "ta_channels Watershed Basins",
  ]),
  ...sagaTable("BASINS CHANNELS CHNL_BASE CHNL_DIST FLOW_DISTANCE FLOW_DISTHORZ FLOW_DISTVERT HEADS MOUTHS SUBBASINS", [
    "ta_compound 3", "ta_compound Compound Channel Network Analysis",
  ]),
  ...sagaTable("BASINS HEADS MOUTHS SUBBASINS V_BASINS V_SUBBASINS", [
    "ta_channels 2", "ta_channels Watershed Basins (Extended)",
  ]),
  ...sagaTable("BLOCKS COVER", [
    "climate_tools 25", "climate_tools Cloud Overlap",
  ]),
  ...sagaTable("BORDERS SEEDS SEGMENTS", [
    "imagery_segmentation 0", "imagery_segmentation Watershed Segmentation",
  ]),
  ...sagaTable("BOXES HULLS", [
    "shapes_points 12", "shapes_points Convex Hull",
  ]),
  ...sagaTable("BUILDINGS", [
    "io_shapes 21", "io_shapes Import Building Sketches from CityGML",
  ]),
  ...sagaTable("B_GRID WINDCORR", [
    "climate_tools 13", "climate_tools Wind Effect Correction",
  ]),
  ...sagaTable("C DIR DIST", [
    "grid_analysis 6", "grid_analysis Change Vector Analysis",
  ]),
  ...sagaTable("CARTES", [
    "shapes_tools 21", "shapes_tools Polar to Cartesian Coordinates",
  ]),
  ...sagaTable("CATALOGUES; CATALOGUE_GCS CATALOGUE_UKN", [
    "io_gdal 8", "io_gdal Create Raster Catalogues from Directory",
  ]),
  ...sagaTable("CATEGORIES COINCIDENCE MAJ_COUNT MAJ_VALUE", [
    "statistics_grid 14", "statistics_grid Categorical Coincidence",
  ]),
  ...sagaTable("CATEGORIES PROBABILITY", [
    "grid_spline 7", "grid_spline Multilevel B-Spline for Categories",
  ]),
  ...sagaTable("CATEGORY CLASSES COVERAGE", [
    "grid_gridding 10", "grid_gridding Polygon Categories to Grid",
  ]),
  ...sagaTable("CELLS POINTS", [
    "shapes_grid 3", "shapes_grid Grid Cells to Points/Polygons",
  ]),
  ...sagaTable("CENTER EDGES POINTS POLYGONS TRIANGLES", [
    "tin_tools 3", "tin_tools TIN to Shapes",
  ]),
  ...sagaTable("CENTROIDS", [
    "shapes_polygons 1", "shapes_polygons Polygon Centroids",
  ]),
  ...sagaTable("CHNLNTWRK CHNLROUTE SHAPES", [
    "ta_channels 0", "ta_channels Channel Network",
  ]),
  ...sagaTable("CI ENTROPY FORM MEM", [
    "ta_morphometry 25", "ta_morphometry Fuzzy Landform Element Classification",
  ]),
  ...sagaTable("CIRCLES", [
    "imagery_opencv 16", "imagery_opencv Hough Circle Transformation",
  ]),
  ...sagaTable("CIT", [
    "ta_hydrology 31", "ta_hydrology CIT Index",
  ]),
  ...sagaTable("CIT LS SCA SINKS SPI TCA TWI TWI_SAGA", [
    "ta_compound 2", "ta_compound Compound Hydrologic Terrain Analysis",
  ]),
  ...sagaTable("CLASSES CLASSES_LUT FILE_SAVE QUALITY", [
    "imagery_classification 0", "imagery_classification Supervised Image Classification",
  ]),
  ...sagaTable("CLASSES CLASSES_LUT MODEL_SAVE", [
    "imagery_svm 0", "imagery_svm SVM Classification",
  ]),
  ...sagaTable("CLASSES CLASSES_LUT PROB PROBS; YT_FILE_SAVE", [
    "imagery_maxent 0", "imagery_maxent Maximum Entropy Classification",
  ]),
  ...sagaTable("CLASSES COMBINED CONFUSION SUMMARY", [
    "imagery_classification 2", "imagery_classification Confusion Matrix (Two Grids)",
  ]),
  ...sagaTable("CLASSES CONFUSION SUMMARY", [
    "imagery_classification 6", "imagery_classification Confusion Matrix (Polygons / Grid)",
  ]),
  ...sagaTable("CLASSES IMPORTANCES PROBABILITIES; PROBABILITY RF_EXPORT", [
    "imagery_vigra 9", "imagery_vigra Random Forest Classification (ViGrA)",
  ]),
  ...sagaTable("CLIPPED;", [
    "grid_tools 31", "grid_tools Clip Grids",
  ]),
  ...sagaTable("CLIPS;", [
    "shapes_points 8", "shapes_points Clip Points with Polygons",
  ]),
  ...sagaTable("CLOSED", [
    "grid_tools 25", "grid_tools Close Gaps with Spline",
  ]),
  ...sagaTable("COEFF; P R R2 R2ADJ STDERR", [
    "statistics_regression 9", "statistics_regression Cellwise Trend for Grids",
  ]),
  ...sagaTable("COLLECTION; SHAPES", [
    "db_pgsql 20", "db_pgsql Import Shapes",
  ]),
  ...sagaTable("COMPLETED", [
    "grid_tools 5", "grid_tools Patching",
  ]),
  ...sagaTable("COMPPROB DANGER PRIORITY", [
    "sim_fire_spreading 0", "sim_fire_spreading Fire Risk Analysis",
  ]),
  ...sagaTable("CONNECTEDAVG CONNECTIVITY COUNT DIVERSITY", [
    "grid_analysis 21", "grid_analysis Diversity of Categories",
  ]),
  ...sagaTable("CONNECTIONS", [
    "db_pgsql 0", "db_pgsql List Connections",
  ]),
  ...sagaTable("CONTAMINATION", [
    "ta_hydrology 13", "ta_hydrology Edge Contamination",
  ]),
  ...sagaTable("CONTOUR POLYGONS", [
    "shapes_grid 5", "shapes_grid Contour Lines from Grid",
  ]),
  ...sagaTable("CONTOURS OPENNESS SHADE SLOPE", [
    "grid_visualisation 8", "grid_visualisation Terrain Map View",
  ]),
  ...sagaTable("CONV", [
    "grid_calculus 14", "grid_calculus Metric Conversions",
  ]),
  ...sagaTable("CONVERGENCE", [
    "ta_morphometry 2", "ta_morphometry Convergence Index (Search Radius)",
  ]),
  ...sagaTable("CONVEXITY", [
    "ta_morphometry 21", "ta_morphometry Terrain Surface Convexity",
  ]),
  ...sagaTable("COORDS GRATICULE", [
    "pj_proj4 14", "pj_proj4 Latitude/Longitude Graticule",
  ]),
  ...sagaTable("CORRLINES CORRPOINTS", [
    "grid_analysis 19", "grid_analysis IMCORR - Feature Tracking",
  ]),
  ...sagaTable("COUNT EVENNESS INDEX", [
    "grid_analysis 22", "grid_analysis Shannon Index",
  ]),
  ...sagaTable("COUNT GRID GRIDS;", [
    "pointcloud_tools 4", "pointcloud_tools Point Cloud to Grid",
  ]),
  ...sagaTable("COUNT HISTOGRAM MAX MEAN MIN QUANTILES; RANGE STDDEV SUM SUM2 VAR", [
    "statistics_grid 16", "statistics_grid Statistics for Grids from Files",
  ]),
  ...sagaTable("COUNT HISTOGRAM MAX MIN SUM SUM2", [
    "statistics_grid 17", "statistics_grid Build Statistics for Grids",
  ]),
  ...sagaTable("COVERAGE GRID", [
    "grid_gridding 9", "grid_gridding Polygons to Grid",
  ]),
  ...sagaTable("COVERAGES;", [
    "grid_analysis 26", "grid_analysis Coverage of Categories",
  ]),
  ...sagaTable("CROSSINGS", [
    "shapes_lines 9", "shapes_lines Line Crossings",
  ]),
  ...sagaTable("CURVATURE FUZZY GEOMORPHONS MORPHOMETRIC SPECPOINTS TERRAINSURF TPI", [
    "ta_compound 4", "ta_compound Compound Terrain Classification",
  ]),
  ...sagaTable("CUTS;", [
    "shapes_tools 17", "shapes_tools Split Table/Shapes by Attribute",
  ]),
  ...sagaTable("CUTS; EXTENT", [
    "shapes_tools 15", "shapes_tools Split Shapes Layer",
  ]),
  ...sagaTable("CVN DIVERSITY DOMINANCE FRAGMENTATION NDC RELATIVE", [
    "grid_analysis 8", "grid_analysis Pattern Analysis",
  ]),
  ...sagaTable("C_DOWN C_DOWN_LOCAL C_LOCAL C_UP C_UP_LOCAL", [
    "ta_morphometry 26", "ta_morphometry Upslope and Downslope Curvature",
  ]),
  ...sagaTable("DAH", [
    "ta_morphometry 12", "ta_morphometry Diurnal Anisotropic Heat",
  ]),
  ...sagaTable("DAYS MAXIMUM MEAN QUANTILE", [
    "climate_tools 17", "climate_tools Snow Cover",
  ]),
  ...sagaTable("DELIVERY RISK_DIFFUSE RISK_POINT", [
    "sim_hydrology 4", "sim_hydrology Diffuse Pollution Risk",
  ]),
  ...sagaTable("DEM_FLOODED WATER_BODY", [
    "ta_hydrology 32", "ta_hydrology Terrain Flooding",
  ]),
  ...sagaTable("DEPOSITION HAZARD_PATHS HAZARD_SOURCES HAZARD_SOURCES_MATERIAL MATERIAL_FLUX MAX_VELOCITY PROCESS_AREA STOP_POSITIONS", [
    "sim_geomorphology 0", "sim_geomorphology Gravitational Process Path Model",
  ]),
  ...sagaTable("DEVMEAN DIFMEAN MAX MEAN MIN PERCENT POINTS_OUT RANGE STDDEV STDDEVHI STDDEVLO VAR", [
    "statistics_grid 6", "statistics_grid Directional Statistics for Single Grid",
  ]),
  ...sagaTable("DFT DFT_OPT", [
    "imagery_opencv 1", "imagery_opencv Fourier Transformation",
  ]),
  ...sagaTable("DIFF MEAN STDDEV", [
    "statistics_grid 9", "statistics_grid Multi-Band Variation",
  ]),
  ...sagaTable("DIFFERENCE GRADIENT", [
    "ta_morphometry 9", "ta_morphometry Downslope Distance Gradient",
  ]),
  ...sagaTable("DIFFERENCE INTERSECT", [
    "shapes_lines 3", "shapes_lines Line-Polygon Intersection",
  ]),
  ...sagaTable("DIFFERENCE_GRID OBJECT_GRID", [
    "grid_filter 12", "grid_filter Geodesic Morphological Reconstruction",
  ]),
  ...sagaTable("DIR LEN", [
    "grid_calculus 15", "grid_calculus Gradient Vector from Cartesian to Polar Coordinates",
  ]),
  ...sagaTable("DIR RESULT STDDEV", [
    "grid_filter 3", "grid_filter Multi Direction Lee Filter",
  ]),
  ...sagaTable("DISPARITY POINTS", [
    "imagery_opencv 4", "imagery_opencv Stereo Match (OpenCV)",
  ]),
  ...sagaTable("DISTANCE", [
    "ta_hydrology 27", "ta_hydrology Maximum Flow Path Length",
  ]),
  ...sagaTable("DISTANCE DISTHORZ DISTVERT PASSES SDR TIME", [
    "ta_channels 4", "ta_channels Overland Flow Distance to Channel Network",
  ]),
  ...sagaTable("DISTANCE SIMPLE SVF TERRAIN VISIBLE", [
    "ta_lighting 3", "ta_lighting Sky View Factor",
  ]),
  ...sagaTable("DISTANCES", [
    "pj_proj4 21", "pj_proj4 Geographic Distances (Pair of Coordinates)",
  ]),
  ...sagaTable("DISTANCES LINES", [
    "shapes_points 3", "shapes_points Point to Point Distances",
  ]),
  ...sagaTable("DISTANCES RESULT", [
    "shapes_points 24", "shapes_points Point to Line Distances",
  ]),
  ...sagaTable("DMAX INDEX", [
    "shapes_polygons 7", "shapes_polygons Polygon Shape Indices",
  ]),
  ...sagaTable("DT_MAX DT_MEAN DT_STDV FREQUENCY TMIN_MEAN TMIN_MIN", [
    "climate_tools 14", "climate_tools Frost Change Frequency",
  ]),
  ...sagaTable("DX DY", [
    "grid_calculus 16", "grid_calculus Gradient Vector from Polar to Cartesian Coordinates",
  ]),
  ...sagaTable("DYN_W", [
    "sim_hydrology 0", "sim_hydrology Top Soil Water Content",
  ]),
  ...sagaTable("E F", [
    "ta_slope_stability 1", "ta_slope_stability TOBIA",
  ]),
  ...sagaTable("E F G", [
    "ta_slope_stability 5", "ta_slope_stability ANGMAP",
  ]),
  ...sagaTable("EDGES", [
    "shapes_polygons 22", "shapes_polygons Shared Polygon Edges",
  ]),
  ...sagaTable("EDGES EDGE_LINES", [
    "imagery_opencv 15", "imagery_opencv Canny Edge Detection",
  ]),
  ...sagaTable("EDGES NODES", [
    "shapes_polygons 9", "shapes_polygons Polygons to Edges and Nodes",
  ]),
  ...sagaTable("EDGE_CELLS; OUTPUT;", [
    "grid_filter 17", "grid_filter Wombling for Multiple Features (Edge Detection)",
  ]),
  ...sagaTable("EDGE_LINES EDGE_POINTS GRADIENTS;", [
    "grid_filter 16", "grid_filter Wombling (Edge Detection)",
  ]),
  ...sagaTable("EIGEN PCA;", [
    "statistics_grid 8", "statistics_grid Principal Component Analysis",
  ]),
  ...sagaTable("ETP SNOW SW_0 SW_1", [
    "climate_tools 20", "climate_tools Soil Water Balance (Annual)",
  ]),
  ...sagaTable("EVAL_OUTPUT_GRID_CERTAINTY EVAL_OUTPUT_GRID_CLASSES EVAL_OUTPUT_TABLE", [
    "imagery_opencv 3", "imagery_opencv [deprecated] Neural Networks (OpenCV)",
  ]),
  ...sagaTable("EXPOSITION", [
    "ta_morphometry 27", "ta_morphometry Wind Exposition Index",
  ]),
  ...sagaTable("EXTENT", [
    "shapes_grid 10", "shapes_grid Grid System Extent",
  ]),
  ...sagaTable("EXTENT FILE", [
    "pj_georeference 6", "pj_georeference World File from Flight and Camera Settings",
  ]),
  ...sagaTable("EXTENT OUTPUT;", [
    "pj_georeference 4", "pj_georeference Direct Georeferencing of Airborne Photographs",
  ]),
  ...sagaTable("EXTENT TARGET;", [
    "pj_proj4 18", "pj_proj4 Rotated to Regular Grid",
  ]),
  ...sagaTable("EXTENTS", [
    "shapes_tools 19", "shapes_tools Get Shapes Extents",
  ]),
  ...sagaTable("EXTENTS OBJECTS SUMMARY", [
    "grid_analysis 30", "grid_analysis Object Enumeration",
  ]),
  ...sagaTable("F", [
    "ta_slope_stability 4", "ta_slope_stability WEDGEFAIL",
  ]),
  ...sagaTable("F G", [
    "ta_slope_stability 3", "ta_slope_stability WETNESS",
  ]),
  ...sagaTable("FIELDS", [
    "db_odbc 4", "db_odbc List Table Fields",
  ]),
  ...sagaTable("FILE FOLDER", [
    "io_gdal 1", "io_gdal Export Raster",
  ]),
  ...sagaTable("FILENAME_TILE_INFO FILEPATH PC_OUT;", [
    "io_virtual 1", "io_virtual Get Subset from Virtual Point Cloud",
  ]),
  ...sagaTable("FILEPATH", [
    "io_virtual 6", "io_virtual Remove Overlap from Virtual Point Cloud Tiles",
  ]),
  ...sagaTable("FILEPATH GRID_OUT;", [
    "io_virtual 4", "io_virtual Get Grid from Virtual Point Cloud",
  ]),
  ...sagaTable("FILLED SINKS", [
    "sim_qm_of_esp 1", "sim_qm_of_esp Fill Sinks (QM of ESP)",
  ]),
  ...sagaTable("FILTER", [
    "shapes_points 11", "shapes_points Points Filter",
  ]),
  ...sagaTable("FILTERED", [
    "imagery_opencv 14", "imagery_opencv Frequency Domain Filter",
  ]),
  ...sagaTable("FILTERED_MASK OUTLINES SYMBOLIC_IMAGE", [
    "grid_filter 14", "grid_filter Connectivity Analysis",
  ]),
  ...sagaTable("FIRST LAST LGS SMP SMT TLH", [
    "climate_tools 11", "climate_tools Tree Growth Season",
  ]),
  ...sagaTable("FIRST LAST NGDD TARGET TSUM", [
    "climate_tools 18", "climate_tools Growing Degree Days",
  ]),
  ...sagaTable("FLAME INTENSITY TIME", [
    "sim_fire_spreading 1", "sim_fire_spreading Simulation",
  ]),
  ...sagaTable("FLIPPED", [
    "shapes_lines 13", "shapes_lines Flip Line Direction",
  ]),
  ...sagaTable("FLOW FLOW_ACC TIME_CONC TIME_MEAN VELOCITY", [
    "sim_hydrology 8", "sim_hydrology Quasi-Dynamic Flow Accumulation",
  ]),
  ...sagaTable("FLOW INFILTRAT INTERCEPT MONITOR_SERIES PONDING SUMMARY VELOCITY", [
    "sim_hydrology 9", "sim_hydrology Overland Flow",
  ]),
  ...sagaTable("FLOW UPAREA", [
    "ta_hydrology 28", "ta_hydrology Flow between fields",
  ]),
  ...sagaTable("FLUX STATE_OUT", [
    "grid_analysis 18", "grid_analysis Accumulation Functions",
  ]),
  ...sagaTable("FUNCTION", [
    "grid_calculus 4", "grid_calculus Function Plotter",
  ]),
  ...sagaTable("GENERALIZED", [
    "shapes_polygons 23", "shapes_polygons Polygon Generalization",
  ]),
  ...sagaTable("GEOMORPHONS", [
    "ta_lighting 8", "ta_lighting Geomorphons",
  ]),
  ...sagaTable("GORES", [
    "pj_proj4 32", "pj_proj4 Globe Gores",
  ]),
  ...sagaTable("GRAD SURF", [
    "sim_hydrology 5", "sim_hydrology Surface and Gradient",
  ]),
  ...sagaTable("GRADIENT", [
    "tin_tools 4", "tin_tools Gradient",
  ]),
  ...sagaTable("GRADIENTS TARGETS", [
    "shapes_tools 30", "shapes_tools Gradient Lines from Points",
  ]),
  ...sagaTable("GRATICULE_LINE GRATICULE_RECT", [
    "shapes_tools 12", "shapes_tools Create Graticule",
  ]),
  ...sagaTable("GRD_DIFFUS GRD_DIRECT GRD_DURATION GRD_FLAT GRD_RATIO GRD_SUNRISE GRD_SUNSET GRD_TOTAL", [
    "ta_lighting 2", "ta_lighting Potential Incoming Solar Radiation",
  ]),
  ...sagaTable("GRID POINTS POLYGONS TIN", [
    "io_shapes 11", "io_shapes Import Stereo Lithography File (STL)",
  ]),
  ...sagaTable("GRIDS", [
    "grid_spline 8", "grid_spline Multilevel B-Spline (3D)",
  ]),
  ...sagaTable("GRIDS; LAYERS POINTS TABLE", [
    "io_grid 18", "io_grid Import Regular SubsurfaceViewer Grid",
  ]),
  ...sagaTable("GRIDS; SAVE_PATH", [
    "io_gdal 6", "io_gdal Import NetCDF",
  ]),
  ...sagaTable("GRIDS; SHAPES; TABLES;", [
    "io_esri_e00 0", "io_esri_e00 Import ESRI E00 File",
  ]),
  ...sagaTable("GRIDS_MASKED; MASKED", [
    "grid_tools 24", "grid_tools Grid Masking",
  ]),
  ...sagaTable("GRIDS_OUT; SHAPES_OUT;", [
    "pj_proj4 0", "pj_proj4 Set Coordinate Reference System",
  ]),
  ...sagaTable("GRID_OUT", [
    "grid_tools 39", "grid_tools Change Grid Values - Flood Fill",
  ]),
  ...sagaTable("GROUND NONGROUND", [
    "grid_filter 7", "grid_filter DTM Filter (slope-based)",
  ]),
  ...sagaTable("Gc Gs Gz IF KE OUT_PATH Q Rc Rf SL SLc SLs SLz TCONDc TCONDs TCONDz TCc TCs TCz W_up", [
    "sim_erosion 0", "sim_erosion MMF-SAGA Soil Erosion Model",
  ]),
  ...sagaTable("HILL HILL_IDX SLOPE_IDX VALLEY VALLEY_IDX", [
    "ta_morphometry 24", "ta_morphometry Valley and Ridge Detection (Top Hat Approach)",
  ]),
  ...sagaTable("HIPASS LOPASS", [
    "grid_filter 11", "grid_filter Resampling Filter",
  ]),
  ...sagaTable("HIRES_T LORES_SLT REGRS_SUMMARY", [
    "climate_tools 30", "climate_tools Lapse Rate Based Temperature Downscaling",
  ]),
  ...sagaTable("HIST", [
    "grid_visualisation 6", "grid_visualisation Histogram Surface",
  ]),
  ...sagaTable("HISTOGRAM", [
    "statistics_grid 21", "statistics_grid Grid Histogram",
  ]),
  ...sagaTable("HO HU MS NH SH", [
    "ta_morphometry 14", "ta_morphometry Relative Heights and Slope Positions",
  ]),
  ...sagaTable("HOURS", [
    "climate_tools 7", "climate_tools Daily to Hourly Evapotranspiration",
  ]),
  ...sagaTable("IMAG REAL", [
    "imagery_vigra 5", "imagery_vigra Fourier Transform (ViGrA)",
  ]),
  ...sagaTable("IMPORTANCES RF_EXPORT", [
    "imagery_vigra 11", "imagery_vigra Random Forest Table Classification (ViGrA)",
  ]),
  ...sagaTable("INFO_COEFF INFO_MODEL INFO_STEPS PREDICTION REGRESSION RESIDUALS VARIANCE", [
    "statistics_kriging 3", "statistics_kriging Regression Kriging",
  ]),
  ...sagaTable("INFO_COEFF INFO_MODEL INFO_STEPS REGRESCORR REGRESSION RESIDUALS", [
    "statistics_regression 1", "statistics_regression Multiple Regression Analysis (Points and Predictor Grids)",
  ]),
  ...sagaTable("INFO_COEFF INFO_MODEL INFO_STEPS REGRESSION RESIDUALS", [
    "statistics_regression 8", "statistics_regression Multiple Regression Analysis (Grid and Predictor Grids)",
  ]),
  ...sagaTable("INFO_COEFF INFO_MODEL INFO_STEPS RESULTS", [
    "statistics_regression 12", "statistics_regression 13",
  ]),
  ...sagaTable("INSOLATION", [
    "ta_lighting 7", "ta_lighting Potential Annual Insolation",
  ]),
  ...sagaTable("INS_POINTS OUTPUT", [
    "shapes_lines 11", "shapes_lines Split Lines",
  ]),
  ...sagaTable("INTERCEPT QUALITY REGRESSION RESIDUALS SLOPE", [
    "statistics_regression 4", "statistics_regression GWR for Single Predictor Grid",
  ]),
  ...sagaTable("INTERCEPT QUALITY REGRESSION SLOPES;", [
    "statistics_regression 5", "statistics_regression GWR for Multiple Predictors (Gridded Model Output)",
  ]),
  ...sagaTable("INTERCEPT QUALITY SLOPE TARGET_OUT_GRID", [
    "statistics_regression 3", "statistics_regression GWR for Single Predictor (Gridded Model Output)",
  ]),
  ...sagaTable("INVERSE", [
    "grid_tools 34", "grid_tools Invert Grid",
  ]),
  ...sagaTable("INVERTED", [
    "shapes_polygons 24", "shapes_polygons Invert Ring Ordering",
  ]),
  ...sagaTable("LAPSE TEXTREME TIME", [
    "climate_tools 26", "climate_tools Temperature Lapse Rates",
  ]),
  ...sagaTable("LAT LON", [
    "pj_proj4 17", "pj_proj4 Geographic Coordinate Grids",
  ]),
  ...sagaTable("LEGENDS; MAP", [
    "garden_webservices 0", "garden_webservices Import a Map via Web Map Service (WMS)",
  ]),
  ...sagaTable("LENGTH SUNRISE SUNSET", [
    "climate_tools 9", "climate_tools Sunrise and Sunset",
  ]),
  ...sagaTable("LINE; POINTS;", [
    "grid_analysis 5", "grid_analysis Least Cost Paths",
  ]),
  ...sagaTable("LINES POINTS POLYGONS", [
    "shapes_tools 20", "shapes_tools QuadTree Structure to Shapes",
  ]),
  ...sagaTable("LIST", [
    "db_pgsql 7", "db_pgsql List Databases",
  ]),
  ...sagaTable("LIST;", [
    "shapes_tools 9", "shapes_tools Split Shapes Layer Completely",
  ]),
  ...sagaTable("LOXODROME ORTHODROME", [
    "pj_proj4 20", "pj_proj4 Geographic Distances",
  ]),
  ...sagaTable("LS", [
    "ta_hydrology 22", "ta_hydrology LS Factor",
  ]),
  ...sagaTable("MAJORITY MAJORITY_COUNT MINORITY MINORITY_COUNT NUNIQUES", [
    "statistics_grid 20", "statistics_grid Unique Value Statistics for Grids",
  ]),
  ...sagaTable("MATCHED", [
    "grid_calculus 21", "grid_calculus Histogram Matching",
  ]),
  ...sagaTable("MAX MEAN MIN PCTL RANGE STDDEV STDDEVHI STDDEVLO SUM SUM2 VAR", [
    "statistics_grid 4", "statistics_grid Statistics for Grids",
  ]),
  ...sagaTable("MAXIMA MINIMA", [
    "shapes_grid 9", "shapes_grid Local Minima and Maxima",
  ]),
  ...sagaTable("MBI", [
    "ta_morphometry 10", "ta_morphometry Mass Balance Index",
  ]),
  ...sagaTable("MEAN QUANTILES; RANGE STDDEV VAR", [
    "statistics_grid 18", "statistics_grid Evaluate Statistics for Grids",
  ]),
  ...sagaTable("MIRROR", [
    "grid_tools 35", "grid_tools Mirror Grid",
  ]),
  ...sagaTable("MODEL; QUALITY REGRESSION REG_RESCORR RESIDUALS", [
    "statistics_regression 14", "statistics_regression GWR for Grid Downscaling",
  ]),
  ...sagaTable("MODEL; QUALITY REGRESSION RESIDUALS", [
    "statistics_regression 6", "statistics_regression GWR for Multiple Predictor Grids",
  ]),
  ...sagaTable("MOIST TABLE", [
    "sim_hydrology 2", "sim_hydrology TOPMODEL",
  ]),
  ...sagaTable("MOSAIC", [
    "grid_tools 38", "grid_tools Mosaicking (Grid Collections)",
  ]),
  ...sagaTable("MRRTF MRVBF", [
    "ta_morphometry 8", "ta_morphometry Multiresolution Index of Valley Bottom Flatness (MRVBF)",
  ]),
  ...sagaTable("M_OUTPUT; S_OUTPUT", [
    "shapes_polygons 11", "shapes_polygons Polygon Clipping",
  ]),
  ...sagaTable("NEG POS", [
    "ta_lighting 5", "ta_lighting Topographic Openness",
  ]),
  ...sagaTable("NSTORE", [
    "sim_ecosystems_hugget 2", "sim_ecosystems_hugget Spatially Distributed Simulation of Soil Nitrogen Dynamics",
  ]),
  ...sagaTable("OR", [
    "grid_calculus 13", "grid_calculus Fuzzy Union (OR)",
  ]),
  ...sagaTable("ORBPAR", [
    "climate_tools 2", "climate_tools Earth's Orbital Parameters",
  ]),
  ...sagaTable("OUTPUT OUTPUT2 OUTPUT3 OUTPUT4 OUTPUT5 OUTPUT6", [
    "sim_rivflow 1", "sim_rivflow LandFlow Version 1.0 (build 3.5.1b)",
  ]),
  ...sagaTable("OUTPUT REMOVED", [
    "grid_analysis 29", "grid_analysis Iterative Truncation",
  ]),
  ...sagaTable("OUTPUT RETENTION", [
    "sim_hydrology 3", "sim_hydrology Water Retention Capacity",
  ]),
  ...sagaTable("OUTPUT2 OUTPUT3 OUTPUT4 OUTPUT5 OUTPUT6 OUTPUT7 OUTPUT8 OUTPUT9", [
    "sim_rivflow 0", "sim_rivflow RiverBasin",
  ]),
  ...sagaTable("OUTPUTLINES OUTPUTPOINTS", [
    "shapes_lines 16", "shapes_lines Topologize Polylines",
  ]),
  ...sagaTable("OUTPUTPATH SECTIONS", [
    "docs_pdf 2", "docs_pdf Terrain Path Cross Sections",
  ]),
  ...sagaTable("OUTPUTPATH TABLE", [
    "docs_pdf 1", "docs_pdf Shapes Summary Report",
  ]),
  ...sagaTable("OUTPUT_FILE", [
    "imagery_photogrammetry 0", "imagery_photogrammetry Resection (Terrestrial)",
  ]),
  ...sagaTable("OUTTAB UCU", [
    "statistics_grid 5", "statistics_grid Zonal Grid Statistics",
  ]),
  ...sagaTable("OUT_BLUE OUT_GREEN OUT_GRID OUT_RED", [
    "io_grid_image 1", "io_grid_image Import Image File",
  ]),
  ...sagaTable("OUT_DP OUT_DPDIF OUT_RH OUT_SH OUT_VP OUT_VPDIF OUT_VPSAT", [
    "climate_tools 29", "climate_tools Air Humidity Conversions",
  ]),
  ...sagaTable("OUT_GRID X Y", [
    "pj_geotrans 1", "pj_geotrans GeoTrans (Grid)",
  ]),
  ...sagaTable("PC", [
    "pointcloud_tools 14", "pointcloud_tools Select Point Cloud from List",
  ]),
  ...sagaTable("PC_OUT STATISTICS", [
    "pointcloud_tools 11", "pointcloud_tools Cluster Analysis for Point Clouds",
  ]),
  ...sagaTable("PLOTS", [
    "shapes_tools 29", "shapes_tools Focal Mechanism (Beachball Plots)",
  ]),
  ...sagaTable("POLYGONS SEGMENTS", [
    "imagery_opencv 17", "imagery_opencv Watershed Image Segmentation",
  ]),
  ...sagaTable("POLYGONS SUM TEXTURE", [
    "grid_analysis 14", "grid_analysis Soil Texture Classification",
  ]),
  ...sagaTable("POLYGONS SUPERPIXELS;", [
    "imagery_segmentation 4", "imagery_segmentation Superpixel Segmentation",
  ]),
  ...sagaTable("PREDICTION PROBABILITY RF_EXPORT", [
    "imagery_vigra 10", "imagery_vigra Random Forest Presence Prediction (ViGrA)",
  ]),
  ...sagaTable("PREDICTION PROBABILITY YT_FILE_SAVE", [
    "imagery_maxent 1", "imagery_maxent Maximum Entropy Presence Prediction",
  ]),
  ...sagaTable("PROFILE PROFILES;", [
    "ta_profiles 4", "ta_profiles Profiles from Lines",
  ]),
  ...sagaTable("PROFILES", [
    "ta_profiles 3", "ta_profiles Cross Profiles",
  ]),
  ...sagaTable("PROTECTION", [
    "ta_morphometry 7", "ta_morphometry Morphometric Protection Index",
  ]),
  ...sagaTable("P_ADJ", [
    "climate_tools 27", "climate_tools Air Pressure Adjustment",
  ]),
  ...sagaTable("REFERENCED;", [
    "pj_georeference 5", "pj_georeference Define Georeference for Grids",
  ]),
  ...sagaTable("REGRESSION", [
    "statistics_regression 7", "statistics_regression GWR for Multiple Predictors (Shapes)",
  ]),
  ...sagaTable("REGRESSION RESIDUAL", [
    "statistics_regression 0", "statistics_regression Regression Analysis (Points and Predictor Grid)",
  ]),
  ...sagaTable("REGRESSION RESIDUALS", [
    "statistics_regression 15", "statistics_regression Zonal Multiple Regression Analysis (Points and Predictor Grids)",
  ]),
  ...sagaTable("REGRS_SUMMARY SLT TEMPERATURE", [
    "climate_tools 32", "climate_tools Lapse Rate Based Temperature Interpolation",
  ]),
  ...sagaTable("RESIDUALS TARGET_OUT_GRID", [
    "statistics_regression 2", "statistics_regression Polynomial Regression",
  ]),
  ...sagaTable("RESULT RESULT_LOD SEEDS", [
    "statistics_grid 0", "statistics_grid Fast Representativeness",
  ]),
  ...sagaTable("RESULT VECTOR", [
    "imagery_segmentation 1", "imagery_segmentation Grid Skeletonization",
  ]),
  ...sagaTable("RESULT;", [
    "grid_calculus 5", "grid_calculus Geometric Figures",
  ]),
  ...sagaTable("RESULTGRID RESULTTABLE", [
    "grid_analysis 13", "grid_analysis Cross-Classification and Tabulation",
  ]),
  ...sagaTable("RGB", [
    "grid_visualisation 3", "grid_visualisation RGB Composite",
  ]),
  ...sagaTable("RGB RGB_Z", [
    "grid_visualisation 4", "grid_visualisation Create 3D Image",
  ]),
  ...sagaTable("RIDGE_LEVEL VALLEY_DEPTH", [
    "ta_channels 7", "ta_channels Valley Depth",
  ]),
  ...sagaTable("SCA WIDTH", [
    "ta_hydrology 19", "ta_hydrology Flow Width and Specific Catchment Area",
  ]),
  ...sagaTable("SCENARIO", [
    "shapes_tools 25", "shapes_tools Land Use Scenario Generator",
  ]),
  ...sagaTable("SEED_GRID SEED_POINTS VARIANCE", [
    "imagery_segmentation 2", "imagery_segmentation Seed Generation",
  ]),
  ...sagaTable("SEGMENTS SIMILARITY TABLE", [
    "imagery_segmentation 3", "imagery_segmentation Seeded Region Growing",
  ]),
  ...sagaTable("SHADE", [
    "ta_lighting 0", "ta_lighting Analytical Hillshading",
  ]),
  ...sagaTable("SHAPES TABLE", [
    "io_shapes 6", "io_shapes Import Surfer Blanking Files",
  ]),
  ...sagaTable("SHELTER", [
    "ta_morphometry 29", "ta_morphometry Wind Shelter Index",
  ]),
  ...sagaTable("SNOW SW_0 SW_1", [
    "climate_tools 24", "climate_tools Soil Water Balance (Days)",
  ]),
  ...sagaTable("SOURCES", [
    "db_odbc 9", "db_odbc List Data Sources",
  ]),
  ...sagaTable("SPEED TIME", [
    "ta_hydrology 30", "ta_hydrology Isochrones Variable Speed",
  ]),
  ...sagaTable("SPI", [
    "ta_hydrology 21", "ta_hydrology Stream Power Index",
  ]),
  ...sagaTable("SQLData", [
    "db_mysql 0", "db_mysql Import DB Table from MySQL",
  ]),
  ...sagaTable("STATISTICS", [
    "shapes_polygons 4", "shapes_polygons Point Statistics for Polygons",
  ]),
  ...sagaTable("STRAHLER", [
    "ta_channels 6", "ta_channels Strahler Order",
  ]),
  ...sagaTable("SUMMARY", [
    "statistics_regression 16", "statistics_regression Global Spatial Autocorrelation for Shapes",
  ]),
  ...sagaTable("TARGET_GRID TARGET_GRIDS;", [
    "pj_georeference 1", "pj_georeference 10",
  ]),
  ...sagaTable("TARGET_MAP", [
    "io_gdal 9", "io_gdal Import TMS Image",
  ]),
  ...sagaTable("TARGET_X TARGET_Y", [
    "pj_proj4 30", "pj_proj4 Coordinate Conversion (Grids)",
  ]),
  ...sagaTable("TCILOW", [
    "ta_hydrology 24", "ta_hydrology TCI Low",
  ]),
  ...sagaTable("TEXTURE", [
    "ta_morphometry 20", "ta_morphometry Terrain Surface Texture",
  ]),
  ...sagaTable("THINNED THINNED_PC", [
    "shapes_points 14", "shapes_points Point Thinning",
  ]),
  ...sagaTable("TILES; TILES_PATH", [
    "grid_tools 27", "grid_tools Tiling",
  ]),
  ...sagaTable("TILE_SHP", [
    "io_virtual 2", "io_virtual Create Tileshape from Virtual Point Cloud",
  ]),
  ...sagaTable("TRANSECT_RESULT", [
    "shapes_transect 0", "shapes_transect Transect through polygon shapefile",
  ]),
  ...sagaTable("TRANSFORM", [
    "shapes_tools 10", "shapes_tools Transform Shapes",
  ]),
  ...sagaTable("TRANSPOSED;", [
    "grid_tools 30", "grid_tools Transpose Grids",
  ]),
  ...sagaTable("TRI", [
    "ta_morphometry 16", "ta_morphometry Terrain Ruggedness Index (TRI)",
  ]),
  ...sagaTable("TWI", [
    "ta_hydrology 20", "ta_hydrology Topographic Wetness Index",
  ]),
  ...sagaTable("VALUES", [
    "shapes_grid 21", "shapes_grid Collect Grid Values for Points",
  ]),
  ...sagaTable("VARIOGRAM", [
    "statistics_kriging 4", "statistics_kriging Variogram (Dialog)",
  ]),
  ...sagaTable("VISIBILITY", [
    "ta_lighting 6", "ta_lighting Visibility Analysis",
  ]),
  ...sagaTable("VRM", [
    "ta_morphometry 17", "ta_morphometry Vector Ruggedness Measure (VRM)",
  ]),
  ...sagaTable("VRT_NAME", [
    "io_gdal 12", "io_gdal Create Virtual Raster (VRT)",
  ]),
  ...sagaTable("ATSUM_EFF GENERATIONS ONSET RISK", [
    "climate_tools 23",
  ]),
  ...sagaTable("ET", [
    "climate_tools 8",
  ]),
  ...sagaTable("GENERATIONS ONSET", [
    "climate_tools 22",
  ]),
  ...sagaTable("LITTER RECHARGE RECHARGE_SUM SOIL_WATER;", [
    "sim_hydrology 11",
  ]),
  ...sagaTable("PHENOLOGY SUMMARY", [
    "climate_tools 21",
  ]),
  ...sagaTable("SIMULATION", [
    "sim_hydrology 10",
  ]),
});

const sagaLiteral = (target: string | undefined): target is string =>
  !!target && !/[$`*?{}\[\]]/.test(target) && target !== "-" && target !== "/dev/null" && target !== "null" && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target);

function sagaWrites(words: string[]): string[] {
  if (!/^saga_cmd(\.exe)?$/i.test(words[0] ?? "")) return [];
  const args = words.slice(1);
  const first = args[0] ?? "";
  if (/^-h$|^--help$|^-v$|^--version$/.test(first)) return [];
  const create = /^--create-(?:config|batch|docs)(?:=(.*))?$/.exec(first);
  if (create) return sagaLiteral(create[1]) ? [create[1].replace(/^~(?=$|\/)/, os.homedir())] : [];
  let at = 0;
  while (at < args.length && /^(?:-f|--flags|-c|--cores|-s|--story|-C|--config|-u|--utf8)(?:=|$)/.test(args[at]!)) at++;
  const library = args[at];
  const tool = args[at + 1];
  if (!library || !tool || library.startsWith("-")) return [];
  const spec = SAGA[`${library} ${tool}`];
  if (!spec) return [];
  const out = new Map(spec.split(" ").map((token) => [token.replace(/;$/, ""), token.endsWith(";")]));
  const targets: string[] = [];
  const rest = args.slice(at + 2);
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (!arg.startsWith("-") || arg === "-") continue;
    const eq = arg.indexOf("=");
    const key = eq === -1 ? arg.slice(1) : arg.slice(1, eq);
    const value = eq === -1 ? rest[++i] : arg.slice(eq + 1);
    if (!out.has(key) || value === undefined) continue;
    const parts = out.get(key) ? value.split(";") : [value];
    for (const part of parts) if (sagaLiteral(part.trim())) targets.push(part.trim());
  }
  return [...new Set(targets.map((target) => target.replace(/^~(?=$|\/)/, os.homedir())))];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...sagaWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
