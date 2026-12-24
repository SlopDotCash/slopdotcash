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

const wbTable = (flags: string, names: string[]) => Object.fromEntries(names.map((name) => [name.toLowerCase().replace(/_/g, ""), flags]));

const WHITEBOX: Record<string, string> = Object.assign(Object.create(null), {
  ...wbTable("o output", [
    "CleanVector", "ConvertNodataToZero", "ConvertRasterFormat", "CsvPointsToVector", "ExportTableToCsv", "LinesToPolygons",
    "MergeVectors", "MultiPartToSinglePart", "NewRasterFromBase", "PolygonsToLines", "RasterToVectorLines", "RasterToVectorPoints",
    "RasterToVectorPolygons", "RemovePolygonHoles", "SetNodataValue", "SinglePartToMultiPart", "VectorLinesToRaster", "VectorPointsToRaster",
    "VectorPolygonsToRaster", "AggregateRaster", "AverageOverlay", "BlockMaximumGridding", "BlockMinimumGridding", "BoundaryShapeComplexity",
    "BufferRaster", "Centroid", "CentroidVector", "Clip", "ClipRasterToPolygon", "Clump",
    "ConstructVectorTIN", "CountIf", "CostAllocation", "CostPathway", "CreateHexagonalVectorGrid", "CreatePlane",
    "CreateRectangularVectorGrid", "Difference", "Dissolve", "EdgeProportion", "EliminateCoincidentPoints", "Erase",
    "ErasePolygonFromRaster", "EuclideanAllocation", "EuclideanDistance", "ExtendVectorLines", "ExtractNodes", "FilterRasterFeaturesByArea",
    "FindLowestOrHighestPoints", "FindPatchOrClassEdgeCells", "HighestPosition", "IdwInterpolation", "Intersect", "LayerFootprint",
    "LineIntersections", "LowestPosition", "MaxAbsoluteOverlay", "MaxOverlay", "Medoid", "MergeLineSegments",
    "MinAbsoluteOverlay", "MinimumBoundingBox", "MinimumBoundingCircle", "MinimumBoundingEnvelope", "MinimumConvexHull", "MultiplyOverlay",
    "NarrownessIndex", "NaturalNeighbourInterpolation", "NearestNeighbourGridding", "MinOverlay", "PercentEqualTo", "PercentGreaterThan",
    "PercentLessThan", "PickFromList", "PolygonLongAxis", "PolygonShortAxis", "Polygonize", "RadialBasisFunctionInterpolation",
    "RadiusOfGyration", "RasterArea", "RasterCellAssignment", "RasterPerimeter", "Reclass", "ReclassEqualInterval",
    "ReclassFromFile", "ShapeComplexityIndexRaster", "SmoothVectors", "SplitWithLines", "SumOverlay", "SymmetricalDifference",
    "TINGridding", "Union", "UpdateNodataCells", "VectorHexBinning", "VoronoiDiagram", "WeightedOverlay",
    "WeightedSum", "AverageFlowpathSlope", "AverageUpslopeFlowpathLength", "Basins", "BreachDepressions", "BreachDepressionsLeastCost",
    "BreachSingleCellPits", "BurnStreamsAtRoads", "D8FlowAccumulation", "D8MassFlux", "D8Pointer", "DepthInSink",
    "DInfFlowAccumulation", "DInfMassFlux", "DInfPointer", "DownslopeDistanceToStream", "DownslopeFlowpathLength", "ElevationAboveStream",
    "ElevationAboveStreamEuclidean", "FD8FlowAccumulation", "FD8Pointer", "FillBurn", "FillDepressions", "FillDepressionsPlanchonAndDarboux",
    "FillDepressionsWangAndLiu", "FillSingleCellPits", "FindNoFlowCells", "FindParallelFlow", "FlattenLakes", "FloodOrder",
    "FlowLengthDiff", "Hillslopes", "InsertDams", "Isobasins", "JensonSnapPourPoints", "LongestFlowpath",
    "MaxUpslopeFlowpathLength", "MDInfFlowAccumulation", "NumInflowingNeighbours", "RaiseWalls", "Rho8Pointer", "Sink",
    "SnapPourPoints", "StochasticDepressionAnalysis", "StrahlerOrderBasins", "Subbasins", "TraceDownslopeFlowpaths", "UnnestBasins",
    "UpslopeDepressionStorage", "Watershed", "AdaptiveFilter", "BalanceContrastEnhancement", "BilateralFilter", "Closing",
    "ConservativeSmoothingFilter", "CornerDetection", "CorrectVignetting", "CreateColourComposite", "DirectDecorrelationStretch", "DiversityFilter",
    "DiffOfGaussianFilter", "EdgePreservingMeanFilter", "EmbossFilter", "FastAlmostGaussianFilter", "FlipImage", "GammaCorrection",
    "GaussianContrastStretch", "GaussianFilter", "HighPassBilateralFilter", "HighPassFilter", "HighPassMedianFilter", "HistogramEqualization",
    "HistogramMatching", "HistogramMatchingTwoImages", "ImageStackProfile", "IntegralImage", "KNearestMeanFilter", "LaplacianFilter",
    "LaplacianOfGaussianFilter", "LeeSigmaFilter", "LineDetectionFilter", "LineThinning", "MajorityFilter", "MaximumFilter",
    "MeanFilter", "MedianFilter", "MinMaxContrastStretch", "MinimumFilter", "Mosaic", "MosaicWithFeathering",
    "NormalizedDifferenceIndex", "OlympicFilter", "Opening", "PanchromaticSharpening", "PercentageContrastStretch", "PercentileFilter",
    "PrewittFilter", "RangeFilter", "RemoveSpurs", "Resample", "RobertsCrossFilter", "ScharrFilter",
    "SigmoidalContrastStretch", "SobelFilter", "StandardDeviationContrastStretch", "StandardDeviationFilter", "ThickenRasterLine", "TophatTransform",
    "TotalFilter", "UnsharpMasking", "UserDefinedWeightsFilter", "WriteFunctionMemoryInsertion", "LidarBlockMaximum", "LidarBlockMinimum",
    "ClassifyBuildingsInLidar", "ClassifyOverlapPoints", "ClipLidarToPolygon", "ErasePolygonFromLidar", "FilterLidarClasses", "FilterLidarScanAngles",
    "FindFlightlineEdgePoints", "FlightlineOverlap", "HeightAboveGround", "LidarClassifySubset", "LidarColourize", "LidarDigitalSurfaceModel",
    "LidarElevationSlice", "LidarGroundPointFilter", "LidarHexBinning", "LidarHillshade", "LidarHistogram", "LidarIdwInterpolation",
    "LidarInfo", "LidarJoin", "LidarNearestNeighbourGridding", "LidarPointDensity", "LidarRbfInterpolation", "LidarRansacPlanes",
    "LidarRemoveDuplicates", "LidarRemoveOutliers", "LidarRooftopAnalysis", "LidarSegmentation", "LidarSegmentationBasedFilter", "LidarThin",
    "LidarThinHighDensity", "LidarTileFootprint", "LidarTINGridding", "LidarTophatTransform", "NormalVectors", "AbsoluteValue",
    "Add", "And", "Anova", "ArcCos", "ArcSin", "ArcTan",
    "Atan2", "Arcosh", "Arsinh", "Artanh", "AttributeCorrelation", "AttributeHistogram",
    "AttributeScattergram", "Ceil", "Cos", "Cosh", "CrispnessIndex", "CrossTabulation",
    "CumulativeDistribution", "Decrement", "Divide", "EqualTo", "Exp", "Exp2",
    "Floor", "GreaterThan", "ImageAutocorrelation", "ImageCorrelation", "Increment", "IntegerDivision",
    "IsNoData", "KappaIndex", "KsTestForNormality", "LessThan", "ListUniqueValues", "Log10",
    "Log2", "Ln", "Max", "Min", "Modulo", "Multiply",
    "Negate", "Not", "NotEqualTo", "Or", "PairedSampleTTest", "Power",
    "Quantiles", "RandomField", "RandomSample", "RasterHistogram", "Reciprocal", "RescaleValueRange",
    "Round", "Sin", "Sinh", "Square", "SquareRoot", "Subtract",
    "Tan", "Tanh", "ToDegrees", "ToRadians", "TrendSurface", "TrendSurfaceVectorPoints",
    "Truncate", "TurningBandsSimulation", "TwoSampleKsTest", "WilcoxonSignedRankTest", "Xor", "ZScores",
    "DistanceToOutlet", "ExtractStreams", "ExtractValleys", "FarthestChannelHead", "FindMainStem", "HackStreamOrder",
    "HortonStreamOrder", "LengthOfUpstreamChannels", "LongProfile", "LongProfileFromPoints", "RasterizeStreams", "RasterStreamsToVector",
    "RemoveShortStreams", "ShreveStreamMagnitude", "StrahlerStreamOrder", "StreamLinkClass", "StreamLinkIdentifier", "StreamLinkLength",
    "StreamLinkSlope", "StreamSlopeContinuous", "TopologicalStreamOrder", "TributaryIdentifier", "Aspect", "ContoursFromPoints",
    "ContoursFromRaster", "DevFromMeanElev", "DiffFromMeanElev", "DirectionalRelief", "DownslopeIndex", "EdgeDensity",
    "ElevAbovePit", "ElevPercentile", "ElevRelativeToMinMax", "ElevRelativeToWatershedMinMax", "EmbankmentMapping", "FeaturePreservingSmoothing",
    "FetchAnalysis", "FillMissingData", "FindRidges", "GaussianCurvature", "Geomorphons", "Hillshade",
    "HorizonAngle", "HypsometricAnalysis", "HypsometricallyTintedHillshade", "MapOffTerrainObjects", "MaxAnisotropyDevSignature", "MaxBranchLength",
    "MaxDownslopeElevChange", "MaxElevDevSignature", "MaxUpslopeElevChange", "MaximalCurvature", "MeanCurvature", "MinDownslopeElevChange",
    "MinimalCurvature", "MultidirectionalHillshade", "MultiscaleStdDevNormalsSignature", "MultiscaleRoughnessSignature", "MultiscaleTopographicPositionImage", "NumDownslopeNeighbours",
    "NumUpslopeNeighbours", "PennockLandformClass", "PercentElevRange", "PlanCurvature", "ProfileCurvature", "Profile",
    "RelativeAspect", "StreamPowerIndex", "RelativeTopographicPosition", "RemoveOffTerrainObjects", "RuggednessIndex", "TimeInDaylight",
    "TopographicHachures", "SedimentTransportIndex", "Slope", "SlopeVsElevationPlot", "StandardDeviationOfSlope", "SurfaceAreaRatio",
    "TangentialCurvature", "TotalCurvature", "Viewshed", "VisibilityIndex", "WetnessIndex",
  ]),
  ...wbTable("out_mag out_scale", [
    "MaxAnisotropyDev", "MaxDifferenceFromMean", "MaxElevationDeviation", "MultiscaleElevationPercentile", "MultiscaleRoughness", "MultiscaleStdDevNormals",
  ]),
  ...wbTable("outdir", [
    "LasToZlidar", "SelectTilesByPolygon", "ZlidarToLas",
  ]),
  ...wbTable("output", [
    "AverageNormalVectorAngularDeviation", "CircularVarianceOfAspect", "SphericalStdDevOfNormals",
  ]),
  ...wbTable("o out_html output", [
    "KMeansClustering", "ModifiedKMeansClustering",
  ]),
  ...wbTable("out_accum out_backlink", [
    "CostDistance",
  ]),
  ...wbTable("out_accum out_dem out_pntr", [
    "FlowAccumulationFullWorkflow",
  ]),
  ...wbTable("out_area out_dam_height out_max out_mean out_volume", [
    "ImpoundmentSizeIndex",
  ]),
  ...wbTable("direction magnitude", [
    "ChangeVectorAnalysis",
  ]),
  ...wbTable("blue green o output red", [
    "IhsToRgb",
  ]),
  ...wbTable("hue intensity saturation", [
    "RgbToIhs",
  ]),
  ...wbTable("blue green red", [
    "SplitColourComposite",
  ]),
  ...wbTable("class_accuracy o output", [
    "LidarKappaIndex",
  ]),
  ...wbTable("o out_table output", [
    "ZonalStatistics",
  ]),
  ...wbTable("o1 o2 output1 output2", [
    "ImageCorrelationNeighbourhoodAnalysis",
  ]),
  ...wbTable("o out_residuals output", [
    "ImageRegression",
  ]),
  ...wbTable("out_html output", [
    "PrincipalComponentAnalysis",
  ]),
});

const whiteboxLiteral = (target: string | undefined): target is string =>
  !!target && !/[$`*?{}[\]]/.test(target) && target !== "-" && !/^~[^/]/.test(target) &&
  !/^\/dev\/(null|stdout|stderr|tty|fd\/|pts\/)/.test(target);

const WB_WRAPPERS: Record<string, { values: string; skip?: number; sub?: string }> = {
  timeout: { values: "k s kill-after signal", skip: 1 },
  taskset: { values: "c cpu-list" },
  strace: { values: "o e p s u E b a P X output attach expr stringsize user env inject fault trace" },
  ltrace: { values: "o e p l s u x output expr library stringsize user" },
  valgrind: { values: "tool log-file suppressions gen-suppressions xml-file" },
  stdbuf: { values: "i o e input output error" },
  ionice: { values: "c n p class level pid" },
  chrt: { values: "p pid" },
  setsid: { values: "" },
  doas: { values: "u C user config" },
  flock: { values: "w timeout" },
  xargs: { values: "I i L l n P s E a d replace max-lines max-args max-procs max-chars eof delimiter arg-file" },
  perf: { values: "o e p t C I output event pid tid cpu interval", sub: "stat record" },
  conda: { values: "n p name prefix cwd", sub: "run" },
  uv: { values: "p with python directory project cache-dir", sub: "run" },
  poetry: { values: "C directory", sub: "run" },
  pipx: { values: "spec python", sub: "run" },
  pnpm: { values: "F C filter dir prefix workspace cwd", sub: "exec dlx x" },
  npm: { values: "prefix workspace cwd", sub: "exec x" },
  yarn: { values: "cwd", sub: "exec dlx" },
  bun: { values: "cwd", sub: "x" },
  npx: { values: "p c package call" },
  bunx: { values: "p package" },
};

function whiteboxDirect(words: string[]): string[] {
  const args = words.slice(1);
  let tool = "";
  let run = false;
  let wd = "";
  let findingWd = false;
  const keywords: string[] = [];
  const toolArgs: string[] = [];
  for (const arg of args) {
    const flag = arg.toLowerCase().replace(/^--/, "-");
    if (flag === "-h" || flag === "-help") return [];
    if (/^-(cd|wd|working_directory)/.test(flag)) {
      wd = arg.replace(/^--?(cd|wd|working_directory)/i, "").replace(/^=/, "");
      findingWd = wd === "";
    } else if (/^--?run/.test(arg) || (arg.startsWith("-r") && !arg.startsWith("--"))) {
      tool = arg.replace(/^--?run/, "").replace(/^-r/, "").replace(/^=/, "");
      run = true;
    } else if (/^--?(toolhelp|toolparameters|toolbox|viewcode)/.test(arg)) {
      tool = arg.replace(/^--?(toolhelp|toolparameters|toolbox|viewcode)/, "").replace(/^=/, "");
    } else if (/^--?list_?tools/.test(arg)) {
      continue;
    } else if (/^--?licen[cs]e/.test(arg) || (arg.startsWith("-l") && !arg.startsWith("--"))) {
      return [];
    } else if (/^--?version/.test(arg)) {
      return [];
    } else if (/^--?(compress_rasters?|verbose|max_procs)/.test(arg) || (arg.startsWith("-v") && !arg.startsWith("--"))) {
      continue;
    } else if (arg.startsWith("-")) {
      toolArgs.push(arg);
    } else {
      keywords.push(arg);
      if (findingWd) {
        wd = arg;
        findingWd = false;
      } else if (toolArgs.length) {
        toolArgs.push(arg);
      }
    }
  }
  if (!run) return [];
  const spec = WHITEBOX[(tool || keywords[0] || "").toLowerCase().replace(/_/g, "")];
  if (!spec) return [];
  const out = spec.split(" ");
  const slots = new Map<string, string>();
  for (let at = 0; at < toolArgs.length; at++) {
    const arg = toolArgs[at]!;
    const eq = arg.indexOf("=");
    const name = (eq === -1 ? arg : arg.slice(0, eq)).toLowerCase().replace(/^--?/, "");
    if (!out.includes(name)) continue;
    const slot = name === "o" ? "output" : name === "o1" ? "output1" : name === "o2" ? "output2" : name;
    const target = eq === -1 ? toolArgs[at + 1] : arg.slice(eq + 1);
    slots.delete(slot);
    if (!whiteboxLiteral(target)) continue;
    const bare = !target.includes("/") && name !== "outdir" && wd !== "";
    if (bare && !whiteboxLiteral(wd)) continue;
    slots.set(slot, bare ? `${wd.replace(/\/?$/, "/")}${target}` : target);
  }
  return [...slots.values()].map((target) => target.replace(/^~(?=$|\/)/, os.homedir()));
}

function whiteboxWrites(words: string[], dir: string): string[] {
  const verb = path.basename(words[0] ?? "");
  if (/^whitebox_tools(\.exe)?$/i.test(verb)) return whiteboxDirect(words).map((target) => path.resolve(dir, target));
  if (/^(bash|sh|zsh|dash|ksh)$/.test(verb)) {
    const at = words.findIndex((word) => /^-[a-z]*c$/.test(word));
    if (at === -1 || words[at + 1] === undefined) return [];
    return segments(words[at + 1]!, dir).flatMap((segment) => whiteboxWrites(segment.words, segment.dir));
  }
  if (verb === "eval") {
    return segments(words.slice(1).join(" "), dir).flatMap((segment) => whiteboxWrites(segment.words, segment.dir));
  }
  if (verb === "find") {
    const found: string[] = [];
    for (let at = 1; at < words.length; at++) {
      if (!/^-(exec|execdir|ok|okdir)$/.test(words[at]!)) continue;
      const end = words.findIndex((word, i) => i > at && (word === ";" || word === "+"));
      found.push(...whiteboxWrites(words.slice(at + 1, end === -1 ? undefined : end), dir));
      if (end === -1) break;
      at = end;
    }
    return found;
  }
  const spec = WB_WRAPPERS[verb];
  if (!spec) return [];
  if (verb === "doas" && words.slice(1).some((word) => /^-[a-z]*s/.test(word))) return [];
  if (verb === "flock") {
    const cAt = words.findIndex((word) => word === "-c" || word === "--command");
    if (cAt !== -1 && words[cAt + 1] !== undefined) {
      return segments(words[cAt + 1]!, dir).flatMap((segment) => whiteboxWrites(segment.words, segment.dir));
    }
  }
  const values = new Set(spec.values.split(" ").filter(Boolean));
  const seen = new Set<string>();
  const parseOptions = (from: number): number => {
    let at = from;
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") return at + 1;
      if (!word.startsWith("-") || word === "-") break;
      if (/^--?(help|version)(=|$)/.test(word)) return -1;
      const eq = word.indexOf("=");
      const name = (eq === -1 ? word : word.slice(0, eq)).replace(/^--?/, "");
      seen.add(name);
      if (values.has(name)) { if (eq === -1) at++; continue; }
      if (!word.startsWith("--") && eq === -1) {
        const letters = [...word.slice(1)];
        letters.forEach((letter) => seen.add(letter));
        const valueAt = letters.findIndex((letter) => values.has(letter));
        if (valueAt === letters.length - 1 && valueAt !== -1) at++;
      }
    }
    return at;
  };
  let at = parseOptions(1);
  if (at === -1) return [];
  if (spec.sub) {
    if (!spec.sub.split(" ").includes(words[at] ?? "")) return [];
    at = parseOptions(at + 1);
    if (at === -1) return [];
    return whiteboxWrites(words.slice(at), dir);
  }
  let skip = spec.skip ?? 0;
  if (verb === "taskset") skip = seen.has("c") || seen.has("cpu-list") ? 0 : 1;
  if (verb === "chrt") skip = seen.has("p") || seen.has("pid") ? 0 : 1;
  if (verb === "flock") skip = 1;
  return whiteboxWrites(words.slice(at + skip), dir);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const base = [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : [])].filter(Boolean).map((target) => path.resolve(dir, target));
    const extra = [...new Set(whiteboxWrites(words, dir))].filter((target) => !base.includes(target));
    return [...base, ...extra];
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
