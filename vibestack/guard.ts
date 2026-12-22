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

const qgisTable = (flags: string, names: string[]) => Object.fromEntries(names.map((name) => [name, flags]));

const QGIS: Record<string, string> = Object.assign(Object.create(null), {
  ...qgisTable("OUTPUT", [
    "3d:tessellate", "gdal:aspect", "gdal:buffervectors", "gdal:buildvirtualraster",
    "gdal:buildvirtualvector", "gdal:cliprasterbyextent", "gdal:cliprasterbymasklayer", "gdal:clipvectorbyextent",
    "gdal:clipvectorbypolygon", "gdal:colorrelief", "gdal:contour", "gdal:contour_polygon",
    "gdal:convertformat", "gdal:createcog", "gdal:dataset_identify", "gdal:dissolve",
    "gdal:executesql", "gdal:fillnodata", "gdal:gdal2tiles", "gdal:gdal2xyz",
    "gdal:gdalinfo", "gdal:gridaverage", "gdal:griddatametrics", "gdal:gridinversedistance",
    "gdal:gridinversedistancenearestneighbor", "gdal:gridlinear", "gdal:gridnearestneighbor", "gdal:hillshade",
    "gdal:merge", "gdal:nearblack", "gdal:offsetcurve", "gdal:ogrinfo",
    "gdal:ogrinfojson", "gdal:onesidebuffer", "gdal:pansharp", "gdal:pcttorgb",
    "gdal:pointsalonglines", "gdal:polygonize", "gdal:proximity", "gdal:rastercalculator",
    "gdal:rasterize", "gdal:rearrange_bands", "gdal:rgbtopct", "gdal:roughness",
    "gdal:sieve", "gdal:slope", "gdal:tileindex", "gdal:tpitopographicpositionindex",
    "gdal:translate", "gdal:triterrainruggednessindex", "gdal:viewshed", "gdal:warpreproject",
    "grass:i.albedo", "grass:i.aster.toar", "grass:i.atcorr", "grass:i.biomass",
    "grass:i.cca", "grass:i.eb.eta", "grass:i.eb.hsebal01.coords", "grass:i.eb.netrad",
    "grass:i.eb.soilheatflux", "grass:i.emissivity", "grass:i.evapo.mh", "grass:i.evapo.pm",
    "grass:i.evapo.pt", "grass:i.evapo.time", "grass:i.ifft", "grass:i.image.mosaic",
    "grass:i.in.spotvgt", "grass:i.landsat.acca", "grass:i.landsat.toar", "grass:i.modis.qc",
    "grass:i.oif", "grass:i.pca", "grass:i.tasscap", "grass:i.topo.coor.ill",
    "grass:i.topo.corr", "grass:i.vi", "grass:i.zc", "grass:m.cogo",
    "grass:r.basins.fill", "grass:r.blend.combine", "grass:r.buffer", "grass:r.buffer.lowmem",
    "grass:r.category", "grass:r.circle", "grass:r.clump", "grass:r.colors.stddev",
    "grass:r.composite", "grass:r.contour", "grass:r.cross", "grass:r.fillnulls",
    "grass:r.grow", "grass:r.horizon", "grass:r.in.lidar", "grass:r.kappa",
    "grass:r.latlong", "grass:r.li.cwed", "grass:r.li.dominance", "grass:r.li.edgedensity",
    "grass:r.li.mpa", "grass:r.li.mps", "grass:r.li.padcv", "grass:r.li.padrange",
    "grass:r.li.padsd", "grass:r.li.patchdensity", "grass:r.li.patchnum", "grass:r.li.pielou",
    "grass:r.li.renyi", "grass:r.li.richness", "grass:r.li.shannon", "grass:r.li.shape",
    "grass:r.li.simpson", "grass:r.mapcalc.simple", "grass:r.mask.rast", "grass:r.mask.vect",
    "grass:r.mfilter", "grass:r.mode", "grass:r.neighbors", "grass:r.null",
    "grass:r.out.ascii", "grass:r.out.gridatb", "grass:r.out.mat", "grass:r.out.mpeg",
    "grass:r.out.png", "grass:r.out.pov", "grass:r.out.ppm", "grass:r.out.ppm3",
    "grass:r.out.vrml", "grass:r.out.vtk", "grass:r.out.xyz", "grass:r.param.scale",
    "grass:r.patch", "grass:r.plane", "grass:r.profile", "grass:r.proj",
    "grass:r.quant", "grass:r.random.cells", "grass:r.random.surface", "grass:r.reclass",
    "grass:r.reclass.area", "grass:r.recode", "grass:r.relief", "grass:r.relief.scaling",
    "grass:r.report", "grass:r.resamp.filter", "grass:r.resamp.interp", "grass:r.resamp.stats",
    "grass:r.resample", "grass:r.rescale", "grass:r.rescale.eq", "grass:r.series",
    "grass:r.series.accumulate", "grass:r.shade", "grass:r.spreadpath", "grass:r.stats.quantile.rast",
    "grass:r.stats.zonal", "grass:r.sunmask.datetime", "grass:r.sunmask.position", "grass:r.surf.contour",
    "grass:r.surf.fractal", "grass:r.surf.gauss", "grass:r.surf.idw", "grass:r.surf.random",
    "grass:r.texture", "grass:r.thin", "grass:r.tile", "grass:r.to.vect",
    "grass:r.topidx", "grass:r.topmodel", "grass:r.univar", "grass:r.uslek",
    "grass:r.usler", "grass:r.viewshed", "grass:r.water.outlet", "grass:r.what.coords",
    "grass:r.what.points", "grass:v.buffer", "grass:v.build.polylines", "grass:v.cluster",
    "grass:v.decimate", "grass:v.delaunay", "grass:v.dissolve", "grass:v.drape",
    "grass:v.edit", "grass:v.extract", "grass:v.extrude", "grass:v.hull",
    "grass:v.in.ascii", "grass:v.in.dxf", "grass:v.in.e00", "grass:v.in.geonames",
    "grass:v.in.lidar", "grass:v.in.lines", "grass:v.in.mapgen", "grass:v.in.wfs",
    "grass:v.kcv", "grass:v.kernel.rast", "grass:v.kernel.vector", "grass:v.lidar.edgedetection",
    "grass:v.lidar.growing", "grass:v.neighbors", "grass:v.net", "grass:v.net.alloc",
    "grass:v.net.allpairs", "grass:v.net.bridge", "grass:v.net.centrality", "grass:v.net.connectivity",
    "grass:v.net.distance", "grass:v.net.iso", "grass:v.net.nreport", "grass:v.net.path",
    "grass:v.net.spanningtree", "grass:v.net.steiner", "grass:v.net.timetable", "grass:v.net.visibility",
    "grass:v.out.ascii", "grass:v.out.dxf", "grass:v.out.pov", "grass:v.out.svg",
    "grass:v.out.vtk", "grass:v.overlay", "grass:v.pack", "grass:v.parallel",
    "grass:v.perturb", "grass:v.proj", "grass:v.qcount", "grass:v.random",
    "grass:v.rast.stats", "grass:v.reclass", "grass:v.sample", "grass:v.segment",
    "grass:v.select", "grass:v.split", "grass:v.surf.idw", "grass:v.to.3d",
    "grass:v.to.lines", "grass:v.to.points", "grass:v.to.rast", "grass:v.transform",
    "grass:v.type", "grass:v.vect.stats", "grass:v.voronoi", "grass:v.voronoi.skeleton",
    "grass:v.what.rast", "grass:v.what.vect", "native:addautoincrementalfield", "native:addfieldtoattributestable",
    "native:addxyfields", "native:affinetransform", "native:aggregate", "native:alignsingleraster",
    "native:angletonearest", "native:antimeridiansplit", "native:approximatemedialaxis", "native:arrayoffsetlines",
    "native:arraytranslatedfeatures", "native:aspect", "native:assignprojection", "native:atlaslayouttopdf",
    "native:b3dmtogltf", "native:batchnominatimgeocoder", "native:bookmarkstolayer", "native:boundary",
    "native:boundingboxes", "native:buffer", "native:bufferbym", "native:calculatevectoroverlaps",
    "native:cellstackpercentile", "native:cellstackpercentrankfromrasterlayer", "native:cellstackpercentrankfromvalue", "native:cellstatistics",
    "native:centroids", "native:climbalongline", "native:clip", "native:collect",
    "native:combinestyles", "native:concavehull", "native:concavehullbyfeature", "native:convertgeometrytype",
    "native:convertgpsdata", "native:convertgpxfeaturetype", "native:converttocurves", "native:convexhull",
    "native:countpointsinpolygon", "native:coverageclean", "native:coverageedges", "native:coveragesimplify",
    "native:coverageunion", "native:createconstantrasterlayer", "native:creategrid", "native:createpointslayerfromtable",
    "native:createrandombinomialrasterlayer", "native:createrandomexponentialrasterlayer", "native:createrandomgammarasterlayer", "native:createrandomgeometricrasterlayer",
    "native:createrandomnegativebinomialrasterlayer", "native:createrandomnormalrasterlayer", "native:createrandompoissonrasterlayer", "native:createrandomuniformrasterlayer",
    "native:dbscanclustering", "native:delaunaytriangulation", "native:deletecolumn", "native:deleteholes",
    "native:densifygeometries", "native:densifygeometriesgivenaninterval", "native:difference", "native:dissolve",
    "native:distancematrix", "native:downloadgpsdata", "native:downloadvectortiles", "native:dropgeometries",
    "native:dropmzvalues", "native:dxfexport", "native:equaltofrequency", "native:executesql",
    "native:explodehstorefield", "native:explodelines", "native:exportaddgeometrycolumns", "native:exportlayermetadata",
    "native:exportlayersinformation", "native:exportmeshedges", "native:exportmeshfaces", "native:exportmeshongrid",
    "native:exportmeshvertices", "native:exporttospreadsheet", "native:extendlines", "native:extenttolayer",
    "native:extractbyextent", "native:extractbylocation", "native:extractlabels", "native:extractmvalues",
    "native:extractnetworkendpoints", "native:extractspecificvertices", "native:extractvertices", "native:extractwithindistance",
    "native:extractzvalues", "native:extrude", "native:fieldcalculator", "native:filedownloader",
    "native:fillnodata", "native:filterverticesbym", "native:filterverticesbyz", "native:findprojection",
    "native:fixgeometries", "native:flattenrelationships", "native:flowconnectivity", "native:flowdirection",
    "native:forceccw", "native:forcecw", "native:forcerhr", "native:fuzzifyrastergaussianmembership",
    "native:fuzzifyrasterlargemembership", "native:fuzzifyrasterlinearmembership", "native:fuzzifyrasternearmembership", "native:fuzzifyrasterpowermembership",
    "native:fuzzifyrastersmallmembership", "native:generateelevationprofileimage", "native:generatepointspixelcentroidsinsidepolygons", "native:geometrybyexpression",
    "native:globaltpsinterpolation", "native:greaterthanfrequency", "native:heatmapkerneldensityestimation", "native:highestpositioninrasterstack",
    "native:hillshade", "native:httprequest", "native:hublines", "native:idwinterpolation",
    "native:interpolatepoint", "native:intersection", "native:joinbylocationsummary", "native:keepnbiggestparts",
    "native:kmeansclustering", "native:lessthanfrequency", "native:linedensity", "native:lineintersections",
    "native:linestopolygons", "native:linesubstring", "native:localtpsinterpolation", "native:lowestpositioninrasterstack",
    "native:meancoordinates", "native:mergelines", "native:mergevectorlayers", "native:meshexportcrosssection",
    "native:meshexporttimeseries", "native:minimumboundinggeometry", "native:minimumenclosingcircle", "native:modelerrastercalc",
    "native:multidifference", "native:multiintersection", "native:multiparttosingleparts", "native:multiringconstantbuffer",
    "native:multiunion", "native:offsetline", "native:orderbyexpression", "native:orientedminimumboundingbox",
    "native:orthogonalize", "native:package", "native:pixelstopoints", "native:pixelstopolygons",
    "native:pointonsurface", "native:pointsalonglines", "native:pointtolayer", "native:poleofinaccessibility",
    "native:polygonfromlayerextent", "native:polygonize", "native:polygonstolines", "native:printlayoutmapextenttolayer",
    "native:printlayouttoimage", "native:printlayouttopdf", "native:projectpointcartesian", "native:promotetomulti",
    "native:randomextract", "native:randomextractwithinsubsets", "native:randompointsinextent", "native:randompointsinlayerbounds",
    "native:randompointsinpolygons", "native:randompointsonlines", "native:rasterbooleanand", "native:rastercalc",
    "native:rastercellindex", "native:rasterfeaturepreservingsmoothing", "native:rastergaussianblur", "native:rasterize",
    "native:rasterlogicalor", "native:rasterminmax", "native:rasterrank", "native:rastersampling",
    "native:reclassifybylayer", "native:reclassifybytable", "native:rectanglesovalsdiamonds", "native:refactorfields",
    "native:removeduplicatevertices", "native:removepartsbyarea", "native:removepartsbylength", "native:renametablefield",
    "native:reprojectlayer", "native:rescaleraster", "native:retainfields", "native:reverselinedirection",
    "native:rotatefeatures", "native:roundness", "native:roundrastervalues", "native:ruggednessindex",
    "native:savefeatures", "native:savelog", "native:saveselectedfeatures", "native:segmentizebymaxangle",
    "native:segmentizebymaxdistance", "native:setmfromraster", "native:setmvalue", "native:setzfromraster",
    "native:setzvalue", "native:shortestline", "native:shortestpathpointtopoint", "native:simplifygeometries",
    "native:singlesidedbuffer", "native:slope", "native:smoothgeometry", "native:snapgeometries",
    "native:snappointstogrid", "native:splitfeaturesbycharacter", "native:splitlinesbylength", "native:splitvectorlayer",
    "native:splitwithlines", "native:statisticsbycategories", "native:stdbscanclustering", "native:strahlerorderfromdem",
    "native:strahlerorderfromflowdirection", "native:stylefromproject", "native:subdivide", "native:sumlinelengths",
    "native:surfacetopolygon", "native:swapxy", "native:symmetricaldifference", "native:taperedbuffer",
    "native:texttofloat", "native:tightconcavehullofpolygons", "native:topologicalcoloring", "native:totalcurvature",
    "native:transect", "native:transectfixeddistance", "native:translategeometry", "native:union",
    "native:upslopeareafromlayer", "native:upslopeareafrompoint", "native:voronoipolygons", "native:wedgebuffers",
    "native:writevectortiles_mbtiles", "native:zonalhistogram", "native:zonalminmaxpoint", "native:zonalstatisticsfb",
    "pdal:assignprojection", "pdal:boundary", "pdal:classifyground", "pdal:clip",
    "pdal:compare", "pdal:convertformat", "pdal:createcopc", "pdal:density",
    "pdal:exportraster", "pdal:exportrastertin", "pdal:exportvector", "pdal:filter",
    "pdal:filternoiseradius", "pdal:filternoisestatistical", "pdal:heightabovegroundbynearestneighbor", "pdal:heightabovegroundtriangulation",
    "pdal:info", "pdal:merge", "pdal:reproject", "pdal:thinbydecimate",
    "pdal:thinbyradius", "pdal:tile", "pdal:transformpointcloud", "pdal:virtualpointcloud",
    "qgis:advancedpythonfieldcalculator", "qgis:barplot", "qgis:boxplot", "qgis:buildvirtualvector",
    "qgis:distancetonearesthublinetohub", "qgis:distancetonearesthubpoints", "qgis:eliminateselectedpolygons", "qgis:generatepointspixelcentroidsalongline",
    "qgis:knearestconcavehull", "qgis:meanandstandarddeviationplot", "qgis:pointsdisplacement", "qgis:polarplot",
    "qgis:randompointsalongline", "qgis:randompointsinsidepolygons", "qgis:rastercalculator", "qgis:rasterlayerhistogram",
    "qgis:rectanglesovalsdiamondsfixed", "qgis:rectanglesovalsdiamondsvariable", "qgis:regularpoints", "qgis:scatter3dplot",
    "qgis:variabledistancebuffer", "qgis:vectorlayerhistogram", "qgis:vectorlayerscatterplot",
  ]),
  ...qgisTable("HTML", [
    "grass:g.extension.list", "grass:g.version", "grass:r.category.out", "grass:r.coin",
    "grass:r.covar", "grass:r.describe", "grass:r.distance", "grass:r.horizon.height",
    "grass:r.in.lidar.info", "grass:r.info", "grass:r.regression.line", "grass:r.stats",
    "grass:r.surf.area", "grass:r.tileset", "grass:r.transect", "grass:r.what.color",
    "grass:v.class", "grass:v.info", "grass:v.net.report", "grass:v.normal",
    "grass:v.report", "grass:v.univar",
  ]),
  ...qgisTable("ERRORS OUTPUT", [
    "native:checkgeometryarea", "native:checkgeometrycontained", "native:checkgeometrydangle", "native:checkgeometrydegeneratepolygon",
    "native:checkgeometryduplicate", "native:checkgeometryduplicatenodes", "native:checkgeometryfollowboundaries", "native:checkgeometryhole",
    "native:checkgeometrylineintersection", "native:checkgeometrylinelayerintersection", "native:checkgeometrymissingvertex", "native:checkgeometrymultipart",
    "native:checkgeometryoverlap", "native:checkgeometrysegmentlength", "native:checkgeometryselfcontact", "native:checkgeometryselfintersection",
    "native:checkgeometrysliverpolygon",
  ]),
  ...qgisTable("OUTPUT_TXT", [
    "grass:r.li.cwed.ascii", "grass:r.li.dominance.ascii", "grass:r.li.edgedensity.ascii", "grass:r.li.mpa.ascii",
    "grass:r.li.mps.ascii", "grass:r.li.padcv.ascii", "grass:r.li.padrange.ascii", "grass:r.li.padsd.ascii",
    "grass:r.li.patchdensity.ascii", "grass:r.li.patchnum.ascii", "grass:r.li.pielou.ascii", "grass:r.li.renyi.ascii",
    "grass:r.li.richness.ascii", "grass:r.li.shannon.ascii", "grass:r.li.shape.ascii", "grass:r.li.simpson.ascii",
  ]),
  ...qgisTable("OUTPUT REPORT", [
    "native:fixgeometryangle", "native:fixgeometryarea", "native:fixgeometrydeletefeatures", "native:fixgeometryduplicatenodes",
    "native:fixgeometrygap", "native:fixgeometryhole", "native:fixgeometrymissingvertex", "native:fixgeometrymultipart",
    "native:fixgeometryoverlap", "native:fixgeometryselfintersection",
  ]),
  ...qgisTable("FILE", [
    "grass:r.quantile", "grass:r.quantile.plain", "grass:r.stats.quantile.out", "grass:v.db.select",
  ]),
  ...qgisTable("BLUE GREEN RED", [
    "grass:i.his.rgb", "grass:r.his", "grass:r.rgb",
  ]),
  ...qgisTable("ERRORS", [
    "native:checkgeometryangle", "native:checkgeometrypointcoveredbyline", "native:checkgeometrypointinpolygon",
  ]),
  ...qgisTable("NON_MATCHING OUTPUT", [
    "native:joinattributesbylocation", "native:joinattributestable", "native:joinbynearest",
  ]),
  ...qgisTable("OUTDIR OUTPUT", [
    "grass:r.walk.coords", "grass:r.walk.points", "grass:r.walk.rast",
  ]),
  ...qgisTable("BASINS CHANNELS JUNCTIONS", [
    "native:channelnetworkfromdem", "native:channelnetworkfromflowdirandorder",
  ]),
  ...qgisTable("BLUEOUTPUT GREENOUTPUT REDOUTPUT", [
    "grass:i.colors.enhance", "grass:i.pansharpen",
  ]),
  ...qgisTable("DUPLICATES OUTPUT", [
    "native:deleteduplicategeometries", "native:removeduplicatesbyattribute",
  ]),
  ...qgisTable("ERROR OUTPUT", [
    "grass:v.clean", "grass:v.generalize",
  ]),
  ...qgisTable("FAIL_OUTPUT OUTPUT", [
    "native:extractbyattribute", "native:extractbyexpression",
  ]),
  ...qgisTable("FOLDER", [
    "native:atlaslayouttoimage", "native:extractbinary",
  ]),
  ...qgisTable("GOODNESS OUTPUT", [
    "grass:i.segment", "grass:i.smap",
  ]),
  ...qgisTable("OUTPUT OUTPUT_HTML_FILE", [
    "native:basicstatisticsforfields", "native:listuniquevalues",
  ]),
  ...qgisTable("OUTPUT OUTPUT_NON_ROUTABLE", [
    "native:shortestpathlayertopoint", "native:shortestpathpointtolayer",
  ]),
  ...qgisTable("OUTPUT_DIR", [
    "grass:r.colors", "grass:r.series.interp",
  ]),
  ...qgisTable("OUTPUT_FILE", [
    "native:tilesxyzgpkg", "native:tilesxyzmbtiles",
  ]),
  ...qgisTable("OUTPUT_HTML_FILE", [
    "native:nearestneighbouranalysis", "native:rasterlayerstatistics",
  ]),
  ...qgisTable("OUTPUT_HTML_FILE OUTPUT_TABLE", [
    "native:rasterlayeruniquevaluesreport", "native:rastersurfacevolume",
  ]),
  ...qgisTable("OUTPUT_LINES OUTPUT_POLYGONS", [
    "native:gltftovector", "native:meshcontours",
  ]),
  ...qgisTable("RASTER VECTOR", [
    "grass:r.random", "native:filterlayersbytype",
  ]),
  ...qgisTable("RASTER_PATH VECTOR_PATH", [
    "grass:r.path", "grass:r.path.coordinate.txt",
  ]),
  ...qgisTable("SIGNATUREFILE", [
    "grass:i.gensig", "grass:i.gensigset",
  ]),
  ...qgisTable("ACCUMULATION BASIN DRAINAGE HALF_BASIN LENGTH_SLOPE SLOPE_STEEPNESS SPI STREAM TCI", [
    "grass:r.watershed",
  ]),
  ...qgisTable("ACCUMULATION DIRECTION FILLED STATS SWATERSHED TCI", [
    "grass:r.terraflow",
  ]),
  ...qgisTable("ADDED CHANGED DELETED UNCHANGED", [
    "native:detectvectorchanges",
  ]),
  ...qgisTable("AREAS DIRECTION OUTPUT", [
    "grass:r.fill.dir",
  ]),
  ...qgisTable("ASPECT DEVIATIONS ELEVATION MCURVATURE OVERWIN PCURVATURE SLOPE TCURVATURE TREESEG", [
    "grass:v.surf.rst",
  ]),
  ...qgisTable("ASPECT DX DXX DXY DY DYY PCURVATURE SLOPE TCURVATURE", [
    "grass:r.slope.aspect",
  ]),
  ...qgisTable("ASPECT ELEVATION MCURVATURE PCURVATURE SLOPE TCURVATURE", [
    "grass:r.resamp.rst",
  ]),
  ...qgisTable("AZIMUTH ELEVATION SUNHOUR", [
    "grass:r.sunhours",
  ]),
  ...qgisTable("BASE_ROS DIRECTION_ROS MAX_ROS SPOTTING_DISTANCE", [
    "grass:r.ros",
  ]),
  ...qgisTable("BBOX OUTPUT", [
    "grass:v.patch",
  ]),
  ...qgisTable("BEAM_RAD DIFF_RAD GLOB_RAD INCIDOUT REFL_RAD", [
    "grass:r.sun.incidout",
  ]),
  ...qgisTable("BEAM_RAD DIFF_RAD GLOB_RAD INSOL_TIME REFL_RAD", [
    "grass:r.sun.insoltime",
  ]),
  ...qgisTable("BUDGET OUTPUT VX VY", [
    "grass:r.gwflow",
  ]),
  ...qgisTable("CENTROIDS", [
    "grass:r.volume",
  ]),
  ...qgisTable("CUT OUTPUT", [
    "grass:v.net.flow",
  ]),
  ...qgisTable("CVDEV", [
    "grass:v.surf.rst.cvdev",
  ]),
  ...qgisTable("DEPTH DISCHARGE ERROR LOGFILE WALKERS_OUTPUT", [
    "grass:r.sim.water",
  ]),
  ...qgisTable("DIRECTION STREAM_RASTER STREAM_VECTOR", [
    "grass:r.stream.extract",
  ]),
  ...qgisTable("DISTANCE VALUE", [
    "grass:r.grow.distance",
  ]),
  ...qgisTable("DRAIN OUTPUT", [
    "grass:r.drain",
  ]),
  ...qgisTable("EROSION_DEPOSITION LOGFILE SEDIMENT_CONCENTRATION SEDIMENT_FLUX TLIMIT_EROSION_DEPOSITION TRANSPORT_CAPACITY WALKERS_OUTPUT", [
    "grass:r.sim.sediment",
  ]),
  ...qgisTable("ERROR", [
    "grass:v.build.check",
  ]),
  ...qgisTable("ERRORS NEIGHBORS OUTPUT", [
    "native:checkgeometrygap",
  ]),
  ...qgisTable("ERROR_OUTPUT INVALID_OUTPUT VALID_OUTPUT", [
    "native:checkvalidity",
  ]),
  ...qgisTable("ESTIMATES HTML RESIDUALS", [
    "grass:r.regression.multi",
  ]),
  ...qgisTable("EVAPORATIVEFRACTION SOILMOISTURE", [
    "grass:i.eb.evapfr",
  ]),
  ...qgisTable("FLOWACCUMULATION FLOWLENGTH FLOWLINE", [
    "grass:r.flow",
  ]),
  ...qgisTable("FORMS", [
    "grass:r.geomorphon",
  ]),
  ...qgisTable("FREQUENCY_DISTRIBUTION OUTPUT", [
    "native:relief",
  ]),
  ...qgisTable("FROM_OUTPUT OUTPUT", [
    "grass:v.distance",
  ]),
  ...qgisTable("GRID OUTPUT", [
    "grass:r.resamp.bspline",
  ]),
  ...qgisTable("GROUP", [
    "grass:i.group",
  ]),
  ...qgisTable("HUE INTENSITY SATURATION", [
    "grass:i.rgb.his",
  ]),
  ...qgisTable("IMAGINARY REAL", [
    "grass:i.fft",
  ]),
  ...qgisTable("INVALID OUTPUT", [
    "native:importphotos",
  ]),
  ...qgisTable("INVALID_EDGES", [
    "native:coveragevalidate",
  ]),
  ...qgisTable("LAKE", [
    "grass:r.lake",
  ]),
  ...qgisTable("LINES NO_GEOMETRY POINTS POLYGONS", [
    "native:filterbygeometry",
  ]),
  ...qgisTable("MAP", [
    "grass:v.mkgrid",
  ]),
  ...qgisTable("NEAREST OUTDIR OUTPUT", [
    "grass:r.cost",
  ]),
  ...qgisTable("NON_MATCHING_CATEGORIES NON_MATCHING_SYMBOLS", [
    "native:categorizeusingstyle",
  ]),
  ...qgisTable("NULL_OUTPUT OUTPUT", [
    "native:removenullgeometries",
  ]),
  ...qgisTable("OUTLIER OUTPUT", [
    "grass:v.outlier",
  ]),
  ...qgisTable("OUTPUT OUTPUT_CSV", [
    "gdal:retile",
  ]),
  ...qgisTable("OUTPUT OUTPUT_DIRECTORY", [
    "native:hypsometriccurves",
  ]),
  ...qgisTable("OUTPUT OUTPUT_LINES", [
    "native:serviceareafrompoint",
  ]),
  ...qgisTable("OUTPUT OUTPUT_LINES OUTPUT_NON_ROUTABLE", [
    "native:serviceareafromlayer",
  ]),
  ...qgisTable("OUTPUT OUTPUT_POINT", [
    "grass:v.net.components",
  ]),
  ...qgisTable("OUTPUT OUTPUT_TEXT_DIR", [
    "native:pointstopath",
  ]),
  ...qgisTable("OUTPUT POINTS", [
    "grass:r.carve",
  ]),
  ...qgisTable("OUTPUT RASTER_OUTPUT", [
    "grass:v.surf.bspline",
  ]),
  ...qgisTable("OUTPUT REJECT", [
    "grass:i.maxlik",
  ]),
  ...qgisTable("OUTPUT RMSFILE", [
    "grass:v.rectify",
  ]),
  ...qgisTable("OUTPUT SEQUENCE", [
    "grass:v.net.salesman",
  ]),
  ...qgisTable("OUTPUT SUMMARY_OUTPUT", [
    "native:adduniquevalueindexfield",
  ]),
  ...qgisTable("OUTPUT TERRAIN", [
    "grass:v.lidar.correction",
  ]),
  ...qgisTable("OUTPUT TRIANGULATION", [
    "native:tininterpolation",
  ]),
  ...qgisTable("OUTPUT UNCERTAINTY", [
    "grass:r.fill.stats",
  ]),
  ...qgisTable("OUTPUT VX VY", [
    "grass:r.solute.transport",
  ]),
  ...qgisTable("OUTPUT X_OUTPUT Y_OUTPUT", [
    "grass:r.spread",
  ]),
  ...qgisTable("OUTPUT_BLUE OUTPUT_GREEN OUTPUT_RED", [
    "grass:r.blend.rgb",
  ]),
  ...qgisTable("OUTPUT_DIRECTORY", [
    "native:writevectortiles_xyz",
  ]),
  ...qgisTable("OUTPUT_DIRECTORY OUTPUT_HTML", [
    "native:tilesxyzdirectory",
  ]),
  ...qgisTable("OUTPUT_FILLED_DEM OUTPUT_FLOW_DIRECTIONS OUTPUT_WATERSHED_BASINS", [
    "native:fillsinkswangliu",
  ]),
  ...qgisTable("OUTPUT_FOLDER", [
    "native:atlaslayouttomultiplepdf",
  ]),
  ...qgisTable("OUTPUT_GROUND OUTPUT_NONGROUND", [
    "native:dtmslopebasedfilter",
  ]),
  ...qgisTable("OUTPUT_INVALID_NETWORK OUTPUT_INVALID_NODES", [
    "native:validatenetwork",
  ]),
  ...qgisTable("OUTPUT_LINES OUTPUT_POINTS", [
    "native:distancetonearesthub",
  ]),
  ...qgisTable("OUTPUT_MESH", [
    "native:tinmeshcreation",
  ]),
  ...qgisTable("OUTPUT_TABLE", [
    "native:rasterlayerzonalstats",
  ]),
  ...qgisTable("OUTTOPIDXSTATS", [
    "grass:r.topmodel.topidxstats",
  ]),
  ...qgisTable("PATH", [
    "native:createdirectory",
  ]),
  ...qgisTable("REPORTFILE SIGNATUREFILE", [
    "grass:i.cluster",
  ]),
  ...qgisTable("ROUTPUT", [
    "grass:r.statistics",
  ]),
  ...qgisTable("RULES", [
    "grass:r.colors.out",
  ]),
});

const qgisLiteral = (target: string | undefined): target is string =>
  !!target && !/[$`*?{}\[\]]/.test(target) && target !== "-" && target !== "/dev/null" && target !== "TEMPORARY_OUTPUT" && !/^[a-z][a-z0-9+.-]*:/i.test(target);

function qgisWrites(words: string[]): string[] {
  if (!/^qgis_process(\.exe)?$/i.test(words[0] ?? "")) return [];
  const args = words.slice(1);
  let noPython = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--") break;
    if (arg === "--json" || arg === "--verbose") { args.splice(i--, 1); continue; }
    if (arg === "--no-python" || arg === "--skip-loading-plugins") { noPython = true; args.splice(i--, 1); continue; }
    if (arg === "--profile" || arg === "--profiles-path" || arg === "-S") { args.splice(i, 2); i--; continue; }
  }
  if (args[0] !== "run" || !args[1]) return [];
  const algorithm = args[1];
  if (noPython && /^(?:gdal|qgis|grass):/.test(algorithm)) return [];
  const spec = QGIS[algorithm];
  if (!spec) return [];
  const out = new Set(spec.split(" "));
  const targets: string[] = [];
  let afterSeparator = false;
  for (const raw of args.slice(2)) {
    if (!afterSeparator && raw === "--") { afterSeparator = true; continue; }
    if (!afterSeparator && raw === "-") return [];
    const arg = !afterSeparator && raw.startsWith("--") ? raw.slice(2) : raw;
    const eq = arg.indexOf("=");
    if (eq === -1) { if (!afterSeparator) return []; continue; }
    const key = arg.slice(0, eq).toUpperCase();
    if (!out.has(key)) continue;
    let value = arg.slice(eq + 1);
    if (/^file:\/\//i.test(value)) value = value.replace(/^file:\/\//i, "");
    value = value.split("|")[0]!;
    if (qgisLiteral(value)) targets.push(value.replace(/^~(?=$|\/)/, os.homedir()));
  }
  return [...new Set(targets)];
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...qgisWrites(words)].filter(Boolean).map((target) => path.resolve(dir, target));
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
