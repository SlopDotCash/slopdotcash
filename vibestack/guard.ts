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
  env: { options: true, values: new Set(["--unset", "--chdir", "--split-string", "--argv0"]), letters: "uCS" },
  sudo: { options: true, values: new Set(["--user", "--group", "--prompt", "--host", "--chdir", "--other-user", "--role", "--type", "--close-from", "--command-timeout"]), letters: "ugphCUrtDT" },
  nice: { options: true, values: new Set(["--adjustment"]), letters: "n" },
  exec: { options: true, values: new Set(), letters: "a" },
  time: { options: true, values: new Set(["--format", "--output"]), letters: "fo" },
  ...Object.fromEntries(["command", "builtin", "nohup"].map((name) => [name, { options: true, values: new Set<string>(), letters: "" }])),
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

const splitStringWords = (value: string): string[] => {
  const inner: string[] = [];
  let current = "", quote = "", started = false;
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) { if (c === quote) quote = ""; else current += c; }
    else if (c === "#" && !started) { while (i + 1 < value.length && value[i + 1] !== "\n") i++; }
    else if (c === "'" || c === '"') { quote = c; started = true; }
    else if (c === "\\" && i + 1 < value.length) { current += value[++i]; started = true; }
    else if (/\s/.test(c)) { if (started) inner.push(current); current = ""; started = false; }
    else { current += c; started = true; }
  }
  if (started) inner.push(current);
  return inner;
};

/** A simple command as it runs: leading assignments, wrappers such as `sudo`, `/usr/bin/env` and `time -p`, and keywords such as `then` taken off, and a path verb (`/bin/rm`) by its name. */
export function simple(words: string[]): string[] {
  let at = 0;
  for (;;) {
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { at++; continue; }
    const name = path.basename(words[at] ?? "");
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name]! : undefined;
    if (!wrapper) break;
    for (at++; at < words.length; at++) {
      const word = words[at]!;
      if (/^[A-Za-z_]\w*=/.test(word)) continue;
      if (!wrapper.options || !word.startsWith("-")) break;
      if (word === "--") { at++; break; }
      if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
      if (name === "time" && /^--(?:h|he|hel|vers|versi|versio)(?:=|$)/.test(word)) return [];
      if (name === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
      if (name === "sudo" && /^--(?:list|remove-timestamp)(?:=|$)/.test(word)) return [];
      if ((name === "sudo" || name === "time") && /^-[^-]/.test(word)) {
        for (const letter of word.slice(1)) {
          if (letter === "V" || (name === "sudo" && (letter === "l" || letter === "K"))) return [];
          if (wrapper.letters.includes(letter)) break;
        }
      }
      if (name === "env") {
        let split: string | undefined, splitAt = -1;
        const attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
        if (attached !== undefined) { split = attached; splitAt = at + 1; }
        else if (/^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word)) { split = words[at + 1]; splitAt = at + 2; }
        else if (/^-[^-]/.test(word)) {
          for (let i = 1; i < word.length; i++) {
            if (word[i] === "C") break;
            if (word[i] === "S") { split = i + 1 < word.length ? word.slice(i + 1) : words[at + 1]; splitAt = i + 1 < word.length ? at + 1 : at + 2; break; }
            if (word[i] === "u") break;
          }
        }
        if (split !== undefined) {
          const inner = splitStringWords(split);
          return simple([...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)]);
        }
      }
      if (takesValue(word, wrapper)) at++;
    }
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  return rest;
}

/** One simple command of a shell line: its words with quotes taken off, where it runs, and the files its redirections write. */
export interface Segment { words: string[]; raw: string[]; dir: string; dirKnown: boolean; writes: string[]; depth: number }

const plainVerbAt = (raw: string[], verbs: string[]): number => {
  let at = 0;
  while (/^[A-Za-z_]\w*=/.test(raw[at] ?? "") || ["!", "then", "do", "else", "elif", "if", "while", "until", "{"].includes(raw[at] ?? "")) at++;
  const head = path.basename(raw[at] ?? "");
  if (head === "builtin") at++;
  else if (head === "command") { at++; if (raw[at] === "-p") at++; while (raw[at] === "--") at++; }
  else if (head === "time") { at++; while (raw[at] === "-p") at++; }
  if (head === "builtin") while (raw[at] === "--") at++;
  return verbs.includes(raw[at] ?? "") ? at : -1;
};

interface DirEntry { dir: string; known: boolean }

const moveDir = (state: { dir: string; known: boolean; pushed: DirEntry[] }, verb: string, args: string[]): void => {
  let operand: string | undefined, noMove = false, dashed = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { operand = args[at + 1]; dashed = true; break; }
    if (verb !== "cd" && /^-[LPe@n]+$/.test(word)) { if (word.includes("n")) noMove = true; continue; }
    if (verb === "cd" && /^-[LPe@]+$/.test(word)) continue;
    operand = word;
    break;
  }
  if (!dashed && (operand === "--help" || operand === "--version")) return;
  const indexed = operand !== undefined && /^[+-]\d+$/.test(operand) ? Number(operand) : undefined;
  const drop = (n: number) => { const at = state.pushed.length - n; if (at >= 0 && at < state.pushed.length) state.pushed.splice(at, 1); };
  if (verb === "popd") {
    if (noMove) {
      if (operand === undefined) state.pushed.pop();
      else if (indexed !== undefined && indexed > 0) drop(indexed);
      else { state.known = false; state.pushed.length = 0; }
      return;
    }
    if (operand === undefined || operand === "+0") {
      const back = state.pushed.pop();
      if (back) ({ dir: state.dir, known: state.known } = back); else state.known = false;
    } else if (indexed !== undefined && indexed > 0) drop(indexed);
    else { state.known = false; state.pushed.length = 0; }
    return;
  }
  if (verb === "pushd" && indexed !== undefined) {
    if (noMove) { state.known = false; state.pushed.length = 0; return; }
    const stack: DirEntry[] = [{ dir: state.dir, known: state.known }, ...state.pushed.slice().reverse()];
    const by = operand!.startsWith("+") ? indexed : stack.length - ((Math.abs(indexed) + 1) % stack.length);
    if (by < 0 || by >= stack.length) return;
    const rotated = [...stack.slice(by), ...stack.slice(0, by)];
    state.dir = rotated[0]!.dir; state.known = rotated[0]!.known;
    state.pushed.length = 0; state.pushed.push(...rotated.slice(1).reverse());
    return;
  }
  if (verb === "pushd" && noMove) {
    if (operand === undefined) return;
    const target = operand.replace(/^~(?=$|\/)/, os.homedir());
    if (/[$`]/.test(target) || target === "-" || target === "" || /^~[^/]/.test(operand)) state.pushed.push({ dir: state.dir, known: false });
    else if (path.isAbsolute(target)) state.pushed.push({ dir: target, known: true });
    else state.pushed.push({ dir: state.known ? path.resolve(state.dir, target) : state.dir, known: state.known });
    return;
  }
  if (verb === "pushd") state.pushed.push({ dir: state.dir, known: state.known });
  const target = operand === undefined ? os.homedir() : operand.replace(/^~(?=$|\/)/, os.homedir());
  if (verb === "pushd" && operand === undefined) state.known = false;
  else if (/[$`]/.test(target) || target === "-" || target === "" || /^~[^/]/.test(operand ?? "")) state.known = false;
  else if (path.isAbsolute(target)) { state.dir = target; state.known = true; }
  else if (state.known) state.dir = path.resolve(state.dir, target);
};


/**
 * The simple commands of a shell line, split only on operators outside quotes, with heredoc bodies left out, `$(…)`
 * and backticks kept inside their word, and each command's directory after the `cd`s before it, a subshell's `cd` kept inside it.
 */
export function segments(command: string, cwd: string): Segment[] {
  const out: Segment[] = [];
  let dir: string = cwd, known = true, words: string[] = [], writes: string[] = [], word = "", quoted = false, redirect = false, heredocs: string[] = [];
  const pushed: DirEntry[] = [];
  const subshells: Array<{ dir: string; known: boolean; pushed: DirEntry[] }> = [];
  const endWord = () => {
    if (word !== "" || quoted) {
      if (redirect) { writes.push(word); redirect = false; } else words.push(word);
    }
    word = ""; quoted = false;
  };
  const endSegment = () => {
    endWord();
    const raw = words;
    words = simple(words);
    if (words.length || raw.length || writes.length) out.push({ words, raw, dir, dirKnown: known, writes, depth: subshells.length });
    const dirVerb = plainVerbAt(raw, ["cd", "pushd", "popd"]);
    if (dirVerb !== -1 && raw[dirVerb] === words[0]) {
      const state = { dir, known, pushed };
      moveDir(state, words[0]!, words.slice(1));
      dir = state.dir; known = state.known;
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
    if (c === "(" && word === "" && !quoted) { endSegment(); subshells.push({ dir, known, pushed: pushed.slice() }); continue; }
    if (c === ")" && subshells.length) { endSegment(); const back = subshells.pop()!; dir = back.dir; known = back.known; pushed.length = 0; pushed.push(...back.pushed); continue; }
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
  !!target && !/[$`*?{}[\]]/.test(target) && target !== "-" && !/^~[^/]/.test(target) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(target) &&
  !/^\/dev\/(null|stdout|stderr|tty|fd\/|pts\/)/.test(target);

interface WhiteboxWrapper { values: string; skip?: number; sub?: string; query?: string; dir?: string; require?: string; call?: string; dash?: string; dashDir?: string }

const WB_WRAPPERS: Record<string, WhiteboxWrapper> = {
  timeout: { values: "k s kill-after signal", skip: 1, query: "V" },
  taskset: { values: "c cpu-list", query: "p pid V" },
  strace: { values: "o e s u E b a P X output expr stringsize user env inject fault trace", query: "p attach V" },
  ltrace: { values: "o e l s u x output expr library stringsize user", query: "p attach V" },
  valgrind: { values: "tool log-file suppressions gen-suppressions xml-file", query: "V" },
  stdbuf: { values: "i o e input output error", query: "V" },
  ionice: { values: "c n class classdata level", query: "p pid u uid h V" },
  chrt: { values: "T P D sched-runtime sched-period sched-deadline", query: "p pid m max V" },
  setsid: { values: "", query: "h V" },
  doas: { values: "u C user config", query: "L V" },
  flock: { values: "w E timeout conflict-exit-code", query: "V", skip: 1 },
  xargs: { values: "I i L l n P s E a d replace max-lines max-args max-procs max-chars eof delimiter arg-file process-slot-var", query: "V" },
  perf: { values: "o e C I output event cpu interval", sub: "stat record", query: "p t pid tid" },
  numactl: { values: "i p N C m interleave preferred cpunodebind physcpubind membind offset shm shmmode file length", query: "H s V hardware show statistics" },
  watch: { values: "n interval", query: "v" },
  prlimit: { values: "", query: "p o V pid output json" },
  pkexec: { values: "user", require: "keep-cwd" },
  setpriv: { values: "reuid regid groups securebits inh-caps ambient-caps bounding-set selinux-label apparmor-profile", query: "V dump" },
  unshare: { values: "S G propagation setuid setgid map-user map-group map-users map-groups", query: "V", dir: "R w root wd" },
  "systemd-run": { values: "p E property setenv uid gid slice unit description nice", require: "scope", dir: "M H working-directory machine host" },
  "dbus-run-session": { values: "config-file dbus-daemon" },
  busybox: { values: "", query: "h list list-full install" },
  toybox: { values: "", query: "h" },
  fakeroot: { values: "l i f s lib load save faked", query: "h v" },
  eatmydata: { values: "", query: "h v" },
  catchsegv: { values: "", query: "h" },
  chronic: { values: "", query: "h" },
  ifne: { values: "", query: "h" },
  unbuffer: { values: "", query: "h" },
  proxychains: { values: "f config-file", query: "h" },
  proxychains4: { values: "f config-file", query: "h" },
  torsocks: { values: "u p c user pass config", query: "h v s shell" },
  tsocks: { values: "", query: "h" },
  "aa-exec": { values: "p profile", query: "h V" },
  cgexec: { values: "g", query: "h" },
  runcon: { values: "t u r l type user role range" },
  setarch: { values: "", skip: 1 },
  linux32: { values: "" },
  linux64: { values: "" },
  mpirun: { values: "np n host hostfile machinefile map-by rank-by bind-to prefix", dash: "np n host hostfile machinefile x prefix map-by rank-by bind-to", dashDir: "wdir wd", dir: "wdir wd", query: "h V" },
  mpiexec: { values: "np n host hostfile machinefile map-by rank-by bind-to prefix", dash: "np n host hostfile machinefile x prefix map-by rank-by bind-to", dashDir: "wdir wd", dir: "wdir wd", query: "h V" },
  srun: { values: "n c N p t A J o e w x d m ntasks cpus-per-task nodes partition time account job-name output error mem gres qos constraint reservation nodelist exclude cpu-bind mem-bind distribution hint", dir: "D chdir" },
  conda: { values: "n p name prefix", sub: "run", dir: "cwd" },
  mamba: { values: "n p name prefix", sub: "run", dir: "cwd" },
  micromamba: { values: "n p r name prefix root-prefix rc-file", sub: "run", dir: "cwd" },
  uv: { values: "p with with-editable with-requirements from python project package extra group index default-index index-url extra-index-url find-links constraints overrides exclude-newer env-file config-file cache-dir color link-mode", sub: "run", dir: "directory" },
  pixi: { values: "e environment manifest-path", sub: "run" },
  poetry: { values: "", sub: "run", dir: "C directory" },
  pipenv: { values: "", sub: "run" },
  hatch: { values: "e env", sub: "run" },
  pdm: { values: "p G venv group project", sub: "run" },
  rye: { values: "", sub: "run" },
  pipx: { values: "spec python", sub: "run" },
  volta: { values: "node npm yarn pnpm", sub: "run" },
  foreman: { values: "e p env port formation concurrency timeout", sub: "run", dir: "d root" },
  honcho: { values: "e p env port formation concurrency timeout", sub: "run", dir: "d root" },
  dotenvx: { values: "f e env-file env", sub: "run" },
  doppler: { values: "p c project config token api-host fallback name-transformer mount", sub: "run", call: "command" },
  infisical: { values: "e env projectId token path domain tags", sub: "run", call: "command" },
  op: { values: "env-file account cache-dir", sub: "run" },
  bundle: { values: "", sub: "exec" },
  fnm: { values: "using", sub: "exec" },
  asdf: { values: "", sub: "exec" },
  pyenv: { values: "", sub: "exec" },
  rbenv: { values: "", sub: "exec" },
  nodenv: { values: "", sub: "exec" },
  pnpm: { values: "F p filter filter-prod workspace package", sub: "exec dlx x", dir: "C dir prefix cwd", query: "v" },
  pnpx: { values: "F p filter filter-prod workspace package", dir: "C dir", query: "v" },
  npm: { values: "p workspace package", sub: "exec x", dir: "prefix cwd", call: "c call", query: "v" },
  yarn: { values: "p package", sub: "exec dlx", dir: "cwd", query: "v" },
  bun: { values: "", sub: "x", dir: "cwd", query: "v" },
  npx: { values: "p w package workspace cache registry userconfig globalconfig shell node-options", query: "h v", call: "c call", dir: "prefix" },
  bunx: { values: "p package", query: "h v" },
  dotenv: { values: "e c v path encoding" },
};

function whiteboxSetNoexec(words: string[], current: boolean): boolean | undefined {
  const lead = ["}", "coproc"].includes(words[0] ?? "") ? words.slice(1) : words;
  const setAt = plainVerbAt(lead, ["set"]);
  const bare = setAt === -1 ? [] : lead.slice(setAt);
  if (bare[0] !== "set") return undefined;
  let state = current;
  for (let at = 1; at < bare.length; at++) {
    const word = bare[at]!;
    if (word === "--") break;
    if (!/^[+-]./.test(word)) continue;
    const on = word[0] === "-";
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "n") state = on;
      if (letter === "o") {
        const value = (bare[at + 1] ?? "").toLowerCase().replace(/_/g, "");
        if (value === "noexec") state = on;
        at++;
        break;
      }
    }
  }
  return state;
}

function whiteboxCdTarget(words: string[], dir: string): string | undefined {
  let operand: string | undefined;
  for (let at = 1; at < words.length; at++) {
    if (words[at] === "--") { operand = words[at + 1]; break; }
    if (/^-[LPe@]+$/.test(words[at]!)) continue;
    operand = words[at];
    break;
  }
  if (operand === "--help" || operand === "--version") return undefined;
  const target = operand === undefined ? os.homedir() : operand.replace(/^~(?=$|\/)/, os.homedir());
  return /[$`]/.test(target) || target === "-" || target === "" ? undefined : path.resolve(dir, target);
}

const UNKNOWN_DIR = "/\u0000unknown";

function whiteboxCall(call: string, dir: string): string[] {
  const stack: boolean[] = [false];
  let ignored: { from: string; to: string } | undefined;
  let ignoredPop: { to: string; depth: number } | undefined;
  const effective = (at: string): string => ignored && (at === ignored.from || at.startsWith(`${ignored.from}/`)) ? ignored.to + at.slice(ignored.from.length) : at;
  return segments(call, dir).flatMap(({ words, raw, dir: segmentDir, dirKnown, writes, depth }) => {
    while (stack.length <= depth) stack.push(stack[stack.length - 1]!);
    stack.length = depth + 1;
    if (ignoredPop && depth === ignoredPop.depth) { ignored = { from: segmentDir, to: ignoredPop.to }; ignoredPop = undefined; }
    const here = effective(segmentDir);
    const base = writes.filter(Boolean).map((target) => path.resolve(here, target));
    const setState = whiteboxSetNoexec(raw, stack[depth]!);
    if (setState !== undefined) { stack[depth] = setState; return base; }
    if (stack[depth]) {
      const dirAt = plainVerbAt(raw, ["cd", "pushd", "popd"]);
      if (dirAt !== -1 && raw[dirAt] === words[0] && words[0] === "popd" && !words.slice(1).some((word) => word.includes("n") && /^-[LPe@n]+$/.test(word))) ignoredPop = { to: here, depth };
      else if (dirAt !== -1 && raw[dirAt] === words[0] && words[0] !== "popd") {
        const target = whiteboxCdTarget(words, segmentDir);
        if (target !== undefined) ignored = { from: target, to: here };
      }
      return [];
    }
    return [...base, ...whiteboxWrites(raw, dirKnown ? here : UNKNOWN_DIR).filter((target) => !target.startsWith(`${UNKNOWN_DIR}/`))];
  });
}

function whiteboxSu(words: string[], dir: string): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  let login = false, call: string | undefined, user = false, viaUser = false, bare: string | undefined;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") {
      if (head === "runuser" && !login && at + 1 < args.length) return whiteboxWrites(args.slice(at + 1), dir);
      break;
    }
    if (word === "-") { login = true; continue; }
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (name === "--help" || name === "--version") return [];
      if (name === "--login") login = true;
      else if (name === "--command" || name === "--session-command") call = eq === -1 ? args[++at] : word.slice(eq + 1);
      else if (["--shell", "--group", "--supp-group", "--user", "--whitelist-environment"].includes(name)) {
        if (!(eq === -1 ? args[at + 1] : word.slice(eq + 1))) return [];
        if (name === "--user") viaUser = true;
        if (eq === -1) at++;
      }
      continue;
    }
    if (/^-[^-]/.test(word)) {
      let consumed = false;
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if (letter === "h" || (letter === "V" && head !== "sg")) return [];
        if (letter === "l" || (head === "runuser" && letter === "f")) login = true;
        else if (letter === "c") {
          call = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1];
          consumed = j === word.length - 1;
          break;
        } else if ("sgGuw".includes(letter)) {
          if (!(j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : args[at + 1])) return [];
          if (letter === "u") viaUser = true;
          consumed = j === word.length - 1;
          break;
        }
      }
      if (consumed) at++;
      continue;
    }
    if (call !== undefined) continue;
    if (head === "runuser" && viaUser) return login ? [] : whiteboxWrites(args.slice(at), dir);
    if (!user) { user = true; continue; }
    if (head === "sg" && bare === undefined) bare = word;
  }
  if (login) return [];
  if (call !== undefined) return whiteboxCall(call, dir);
  return bare !== undefined ? whiteboxCall(bare, dir) : [];
}

function whiteboxSessionLauncher(words: string[], dir: string): string[] {
  const head = path.basename(words[0] ?? "");
  const args = words.slice(1);
  if (head === "dtach" || head === "abduco") {
    let mode = "", socket = "";
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (!word.startsWith("-") || word === "-") {
        if (!mode) return [];
        if (!socket) { socket = word; continue; }
        return whiteboxWrites(args.slice(at), dir);
      }
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if (letter === "h" || letter === "a" || letter === "p" || (head === "abduco" && letter === "l")) return [];
        if (letter === "n" || letter === "c") mode = letter;
        if (letter === "e") { if (j === word.length - 1) at++; break; }
      }
    }
    return [];
  }
  if (head === "screen") {
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!;
      if (!word.startsWith("-") || word === "-") return whiteboxWrites(args.slice(at), dir);
      if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
      let consumed = false;
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if ("vlwrRxX".includes(letter)) return [];
        if ("Scehpst".includes(letter)) { consumed = j === word.length - 1; break; }
      }
      if (consumed) at++;
    }
    return [];
  }
  let at = 0;
  for (; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") break;
    if (word === "-V" || word === "-h") return [];
    if (/^-[LSfTc]$/.test(word)) at++;
  }
  if (args[at] !== "new" && args[at] !== "new-session") return [];
  for (at++; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    let consumed = false;
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "c") return [];
      if ("snetxyFt".includes(letter)) { consumed = j === word.length - 1; break; }
    }
    if (consumed) at++;
  }
  const rest = args.slice(at);
  if (!rest.length) return [];
  return rest.length === 1 && rest[0]!.includes(" ") ? whiteboxCall(rest[0]!, dir) : whiteboxWrites(rest, dir);
}

function whiteboxParallel(words: string[], dir: string): string[] {
  const values = new Set(["--jobs", "--delay", "--timeout", "--retries", "--halt", "--env", "--arg-file", "--colsep", "--header", "--delimiter", "--max-args", "--max-procs", "--lines", "--tagstring", "--results", "--joblog", "--resume-failed", "--sshloginfile", "--transferfile", "--return", "--cleanup", "--basefile", "--trc", "--workdir", "--sshlogin"]);
  let at = 1, currentDir = dir;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") break;
    if (/^--(?:help|version|dry-run|citation)(?:=|$)/.test(word) || word === "-h") return [];
    if (/^--sshlogin(?:=|$)/.test(word) || /^-[^-]*S/.test(word)) return [];
    if (/^--(?:workdir|wd)(?:=|$)/.test(word)) {
      const value = word.includes("=") ? word.slice(word.indexOf("=") + 1) : words[at + 1];
      if (!value || /[$`*?{}[\]]/.test(value) || /^~[^/]/.test(value)) return [];
      currentDir = path.resolve(currentDir, value.replace(/^~(?=$|\/)/, os.homedir()));
      if (!word.includes("=")) at++;
      continue;
    }
    const eq = word.indexOf("=");
    const name = eq === -1 ? word : word.slice(0, eq);
    if (eq === -1 && values.has(name)) { at++; continue; }
    if (/^-[^-]*[jaPndL]$/.test(word)) at++;
  }
  const command: string[] = [];
  for (; at < words.length; at++) {
    if (words[at] === ":::" || words[at] === "::::" || words[at] === "::+") break;
    command.push(words[at]!);
  }
  if (command.some((word) => /\{[^}]*\}/.test(word) && !/^\{[^}]*\}$/.test(word))) return [];
  const filtered = command.filter((word) => !/^\{[^}]*\}$/.test(word));
  return filtered.length ? whiteboxWrites(filtered, currentDir) : [];
}

function whiteboxOperandRunner(words: string[], dir: string): string[] {
  const head = path.basename(words[0] ?? "");
  if (head === "mise") {
    let start = 1, currentDir = dir;
    for (; start < words.length; start++) {
      const word = words[start]!;
      const value = word === "-C" || word === "--cd" ? words[start + 1]
        : word.startsWith("--cd=") ? word.slice(5)
        : /^-[^-]*C/.test(word) ? word.slice(word.indexOf("C") + 1).replace(/^=/, "") : undefined;
      if (value === undefined) break;
      if (!value || /[$`*?{}[\]]/.test(value) || /^~[^/]/.test(value)) return [];
      currentDir = path.resolve(currentDir, value.replace(/^~(?=$|\/)/, os.homedir()));
      if (word === "-C" || word === "--cd") start++;
    }
    if (words[start] !== "exec" && words[start] !== "x") return [];
    for (let at = start + 1; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") return words[at + 1] ? whiteboxWrites(words.slice(at + 1), currentDir) : [];
      if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h" || word === "-V") return [];
      if (word === "-C" || word === "--cd" || word.startsWith("--cd=") || /^-[^-]*C/.test(word)) return [];
      if (word === "-c" || word === "--command") return whiteboxCall(words[at + 1] ?? "", currentDir);
      if (word.startsWith("--command=")) return whiteboxCall(word.slice(10), currentDir);
      if (/^-[^-]*c/.test(word)) return whiteboxCall(word.slice(word.indexOf("c") + 1).replace(/^=/, "") || (words[at + 1] ?? ""), currentDir);
      if (word === "-j" || word === "--jobs") at++;
    }
    return [];
  }
  if (head === "sops") {
    if (words[1] !== "exec-env" && words[1] !== "exec-file") return [];
    let at = 2, operand = false;
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") { at++; break; }
      if (!word.startsWith("-") || word === "-") {
        if (operand) break;
        operand = true;
        continue;
      }
      if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h") return [];
    }
    const rest = words.slice(at);
    if (!rest.length) return [];
    return rest.length === 1 ? whiteboxCall(rest[0]!, dir) : whiteboxWrites(rest, dir);
  }
  const values = head === "aws-vault" ? new Set(["--duration", "--mfa-token", "--region", "--session-ttl", "--assume-role-ttl", "--source-profile", "--backend", "--prompt"]) : new Set<string>();
  if (words[1] !== "exec") return [];
  let at = 2, operand = false;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") { at++; break; }
    if (!word.startsWith("-") || word === "-") {
      if (head === "direnv") {
        if (word !== "." && word !== "./") return [];
        at++;
        break;
      }
      if (operand) break;
      operand = true;
      continue;
    }
    if (/^--(?:help|version)(?:=|$)/.test(word) || word === "-h") return [];
    const eq = word.indexOf("=");
    if (eq === -1 && values.has(word)) at++;
  }
  return words[at] ? whiteboxWrites(words.slice(at), dir) : [];
}

const whiteboxFlag = (arg: string, names: string[]): string | undefined => {
  for (const name of names) {
    const match = new RegExp(`^--?${name}(?:=(.*))?$`).exec(arg);
    if (match) return match[1] ?? "";
  }
  return undefined;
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
    const wdValue = whiteboxFlag(arg, ["cd", "wd", "working_directory"]);
    const runValue = whiteboxFlag(arg, ["run"]);
    const infoValue = whiteboxFlag(arg, ["toolhelp", "toolparameters", "toolbox", "viewcode"]);
    if (arg === "-h" || arg === "-help" || arg === "--help") return [];
    if (wdValue !== undefined) {
      wd = wdValue;
      findingWd = wd === "";
    } else if (runValue !== undefined || arg === "-r" || arg.startsWith("-r=") || /^-r[^=]+$/.test(arg)) {
      tool = runValue ?? arg.slice(2).replace(/^=/, "");
      run = true;
    } else if (infoValue !== undefined) {
      tool = infoValue;
    } else if (whiteboxFlag(arg, ["listtools", "list_tools"]) !== undefined) {
      continue;
    } else if (whiteboxFlag(arg, ["license", "licence"]) !== undefined || arg === "-l" || arg.startsWith("-l=")) {
      return [];
    } else if (whiteboxFlag(arg, ["version"]) !== undefined) {
      return [];
    } else if (whiteboxFlag(arg, ["compress_raster", "compress_rasters", "verbose", "max_procs"]) !== undefined || arg === "-v" || arg.startsWith("-v=")) {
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

function whiteboxCore(words: string[], dir: string): string[] {
  const verb = path.basename(words[0] ?? "");
  const wrapper = WRAPPERS[verb]!;
  let chdir: string | undefined;
  const runDir = () => chdir === undefined ? dir : path.resolve(dir, chdir.replace(/^~(?=$|\/)/, os.homedir()));
  const unreadableDir = (value: string | undefined) =>
    !value || /[$`*?{}[\]]/.test(value) || /^~[^/]/.test(value) || /^\/dev\//.test(value);
  let at = 1;
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (/^[A-Za-z_]\w*=/.test(word)) continue;
    if (!word.startsWith("-") || word === "-") break;
    if (word === "--") { at++; break; }
    if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
    if (verb === "command" && /^-[a-zA-Z]*[vV]/.test(word)) return [];
    if (verb === "sudo" && /^--(?:list|remove-timestamp|edit|login)(?:=|$)/.test(word)) return [];
    if ((verb === "sudo" || verb === "time") && /^-[^-]/.test(word)) {
      for (const letter of word.slice(1)) {
        if (letter === "V" || (verb === "sudo" && (letter === "l" || letter === "K" || letter === "e" || letter === "i"))) return [];
        if (wrapper.letters.includes(letter)) break;
      }
    }
    const emptyOk = (verb === "sudo" && word.startsWith("--prompt=")) || (verb === "time" && /^--(?:f|fo|for|form|forma|format)=$/.test(word));
    if (!emptyOk && word.includes("=") && word.slice(0, word.indexOf("=")) !== "--argv0" && wrapper.values.has(word.slice(0, word.indexOf("="))) && word.slice(word.indexOf("=") + 1) === "") return [];
    const emptyNextOk = (verb === "sudo" && (word === "--prompt" || /^-[^-]*p$/.test(word))) ||
      (verb === "time" && (/^--(?:f|fo|for|form|forma|format)$/.test(word) || /^-[^-]*f$/.test(word))) ||
      (verb === "exec" && /^-[^-]*a$/.test(word));
    if (!emptyNextOk && verb !== "env" && takesValue(word, wrapper) && words[at + 1] === "") return [];
    if (verb === "env" && /^--(?:a|ar|arg|argv|argv0)(?:=|$)/.test(word)) {
      if (!word.includes("=")) at++;
      continue;
    }
    if (verb === "env" && /^--(?:u|un|uns|unse|unset)(?:=|$)/.test(word)) {
      const value = word.includes("=") ? word.slice(word.indexOf("=") + 1) : words[at + 1];
      if (!value) return [];
      if (!word.includes("=")) at++;
      continue;
    }
    if (verb === "env" || verb === "sudo") {
      const long = verb === "env"
        ? /^--(?:c|ch|chd|chdi|chdir)(?:=(.*))?$/.exec(word)
        : /^--(?:chd|chdi|chdir)(?:=(.*))?$/.exec(word);
      if (long) {
        chdir = long[1] ?? words[at + 1];
        if (unreadableDir(chdir)) return [];
        if (long[1] === undefined) at++;
        continue;
      }
      if (verb === "sudo" && (/^--(?:ch|chr|chro|chroot)(?:=|$)/.test(word))) return [];
      if (/^-[^-]/.test(word)) {
        const valueLetters = verb === "env" ? "uCS" : "ugphCUrtDRT";
        let handled = false;
        for (let i = 1; i < word.length; i++) {
          const letter = word[i]!;
          if (!valueLetters.includes(letter)) continue;
          const rest = word.slice(i + 1);
          if (verb === "sudo" && letter === "R") return [];
          if (letter === (verb === "env" ? "C" : "D")) {
            chdir = rest || words[at + 1];
            if (unreadableDir(chdir)) return [];
            if (!rest) at++;
            handled = true;
          } else if (verb === "env" && letter === "u" && !(rest || words[at + 1])) return [];
          break;
        }
        if (handled) continue;
      }
    }
    if (verb === "env") {
      let split: string | undefined, splitAt = -1;
      const attached = /^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)=(.*)$/.exec(word)?.[1];
      if (attached !== undefined) { split = attached; splitAt = at + 1; }
      else if (/^--(?:s|sp|spl|spli|split|split-|split-s|split-st|split-str|split-stri|split-strin|split-string)$/.test(word)) { split = words[at + 1]; splitAt = at + 2; }
      else if (/^-[^-]/.test(word)) {
        for (let i = 1; i < word.length; i++) {
          if (word[i] === "C") break;
          if (word[i] === "S") { split = i + 1 < word.length ? word.slice(i + 1) : words[at + 1]; splitAt = i + 1 < word.length ? at + 1 : at + 2; break; }
          if (word[i] === "u") break;
        }
      }
      if (split !== undefined) {
        const inner = splitStringWords(split);
        return whiteboxWrites([...(/^-/.test(inner[0] ?? "") ? ["env"] : []), ...inner, ...words.slice(splitAt)], runDir());
      }
    }
    if (verb === "time" && /^--(?:o|ou|out|outp|outpu|output)$/.test(word) && words[at + 1] === "") return [];
    else if (verb === "time" && /^--(?:o|ou|out|outp|outpu|output)=$/.test(word)) return [];
    else if (verb === "time" && /^--(?:f|fo|for|form|forma|format|o|ou|out|outp|outpu|output)$/.test(word)) at++;
    else if (takesValue(word, wrapper)) at++;
  }
  return words[at] ? whiteboxWrites(words.slice(at), runDir()) : [];
}

function whiteboxShellWrites(words: string[], dir: string): string[] {
  const shell = path.basename(words[0] ?? "").replace(/^-/, "");
  let noexec = false;
  for (let i = 1; i < words.length; i++) {
    const word = words[i]!;
    if (word === "--") return [];
    if (/^--(?:help|version)(?:=|$)/.test(word)) return [];
    if (shell === "fish" && word === "--no-execute") { noexec = true; continue; }
    if (shell === "fish" && (word === "--command" || word.startsWith("--command="))) {
      const call = word === "--command" ? words[i + 1] ?? "" : word.slice("--command=".length);
      return noexec ? [] : whiteboxCall(call, dir);
    }
    if (shell === "fish" && /^-[a-zA-Z]*[hv]/.test(word)) return [];
    if (shell === "zsh" && /^--no-?exec$/.test(word)) { noexec = true; continue; }
    if (/^--(?:rcfile|init-file|emulate)$/.test(word)) { i++; continue; }
    if (word.startsWith("--")) {
      if (shell === "bash" && !/^--(?:debug|debugger|dump-po-strings|dump-strings|emulate|init-file|login|noediting|noprofile|norc|posix|pretty-print|rcfile|restricted|verbose)(?:=|$)/.test(word)) return [];
      continue;
    }
    if (!/^[+-]./.test(word)) return [];
    const on = word[0] === "-";
    for (let j = 1; j < word.length; j++) {
      const letter = word[j]!;
      if (letter === "c" && on) {
        for (let k = j + 1; k < word.length; k++) {
          if (word[k] === "n") noexec = true;
          if (word[k] === "o" || word[k] === "O") return [];
        }
        return noexec ? [] : whiteboxCall(words[i + 1] ?? "", dir);
      }
      if (letter === "n" && shell !== "fish") noexec = on;
      if (letter === "n" && shell === "fish" && on) noexec = true;
      if (letter === "o") {
        const value = (words[i + 1] ?? "").toLowerCase().replace(/_/g, "");
        if (value === "noexec") noexec = on;
        i++;
        break;
      }
      if (letter === "O") { i++; break; }
    }
  }
  return [];
}

function whiteboxWrites(words: string[], dir: string): string[] {
  if (["!", "then", "do", "else", "elif", "if", "while", "until", "{", "}", "coproc"].includes(words[0] ?? "")) return whiteboxWrites(words.slice(1), dir);
  const verb = path.basename(words[0] ?? "");
  if (/^[A-Za-z_]\w*=/.test(words[0] ?? "")) return whiteboxWrites(words.slice(1), dir);
  if (/^whitebox_tools(\.exe)?$/i.test(verb)) return whiteboxDirect(words).map((target) => path.resolve(dir, target));
  if (verb === "env" || verb === "sudo" || verb === "nice" || verb === "exec" || verb === "command" || verb === "builtin" || verb === "time" || verb === "nohup") {
    return whiteboxCore(words, dir);
  }
  if (/^-?(bash|sh|zsh|dash|ash|ksh|mksh|fish|csh|tcsh)$/.test(verb)) return whiteboxShellWrites(words, dir);
  if (verb === "eval") {
    if (/^--(?:help|version)(?:=|$)/.test(words[1] ?? "")) return [];
    return whiteboxCall(words.slice(words[1] === "--" ? 2 : 1).join(" "), dir);
  }
  if (verb === "find") {
    const found: string[] = [];
    const values = new Set(["-name", "-iname", "-path", "-ipath", "-regex", "-iregex", "-lname", "-ilname", "-printf", "-fprintf", "-fprint", "-fprint0", "-fls", "-newer", "-user", "-group", "-uid", "-gid", "-perm", "-size", "-maxdepth", "-mindepth", "-D", "-files0-from", "-context"]);
    for (let at = 1; at < words.length; at++) {
      const word = words[at]!;
      if (word === "-help" || word === "--help" || word === "--version") return [];
      if (values.has(word)) { at += word === "-fprintf" ? 2 : 1; continue; }
      if (!/^-(exec|execdir|ok|okdir)$/.test(word)) continue;
      const end = words.findIndex((w, i) => i > at && (w === ";" || w === "+"));
      if (word === "-exec" || word === "-ok") found.push(...whiteboxWrites(words.slice(at + 1, end === -1 ? undefined : end), dir));
      if (end === -1) break;
      at = end;
    }
    return found;
  }
  if (verb === "su" || verb === "sg" || verb === "runuser") return whiteboxSu(words, dir);
  if (verb === "screen" || verb === "tmux" || verb === "dtach" || verb === "abduco") return whiteboxSessionLauncher(words, dir);
  if (verb === "parallel") return whiteboxParallel(words, dir);
  if (verb === "mise" || verb === "direnv" || verb === "chamber" || verb === "aws-vault" || verb === "sops") return whiteboxOperandRunner(words, dir);
  if (verb === "script" || verb === "entr" || verb === "watchexec") {
    const values = verb === "watchexec" ? new Set(["e", "f", "w", "i", "d", "s", "o", "exts", "filter", "watch", "ignore", "debounce", "delay", "signal", "shell", "env", "project-origin", "filter-file", "ignore-file", "fs-events", "poll", "emit-events-to", "stop-signal", "stop-timeout", "on-busy-update"])
      : verb === "script" ? new Set(["O", "I", "B", "T", "output-file", "input-file", "log-io", "log-timing", "log-out", "log-in", "flush-time"]) : new Set<string>();
    let call: string | undefined;
    let at = 1, currentDir = dir;
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") { at++; break; }
      if (!word.startsWith("-") || word === "-") {
        if (verb !== "script") break;
        continue;
      }
      if (word.startsWith("--")) {
        const eq = word.indexOf("=");
        const name = eq === -1 ? word.slice(2) : word.slice(2, eq);
        if (name === "help" || name === "version" || (verb === "watchexec" && name === "only-emit-events")) return [];
        if (verb === "watchexec" && name === "workdir") {
          const value = eq === -1 ? words[at + 1] : word.slice(eq + 1);
          if (!value || /[$`*?{}[\]]/.test(value) || /^~[^/]/.test(value)) return [];
          currentDir = path.resolve(currentDir, value.replace(/^~(?=$|\/)/, os.homedir()));
          if (eq === -1) at++;
          continue;
        }
        if (verb === "script" && name === "command") { call = eq === -1 ? words[++at] : word.slice(eq + 1); continue; }
        if (eq === -1 && values.has(name)) at++;
        continue;
      }
      let consumed = false;
      for (let j = 1; j < word.length; j++) {
        const letter = word[j]!;
        if (letter === "h" || (verb === "watchexec" && letter === "V")) return [];
        if ((verb === "script" && letter === "c") || (verb === "entr" && letter === "s")) {
          call = j + 1 < word.length ? word.slice(j + 1).replace(/^=/, "") : words[at + 1];
          consumed = j === word.length - 1;
          break;
        }
        if (values.has(letter)) { consumed = j === word.length - 1; break; }
      }
      if (consumed) at++;
    }
    if (verb === "script") return call === undefined ? [] : whiteboxCall(call, currentDir);
    if (call !== undefined) return whiteboxCall(call, currentDir);
    const rest = words.slice(at);
    if (verb === "watchexec" && rest.length === 1 && rest[0]!.includes(" ")) return whiteboxCall(rest[0]!, currentDir);
    return rest.length ? whiteboxWrites(rest, currentDir) : [];
  }
  const spec = WB_WRAPPERS[verb];
  if (!spec) return [];
  if (verb === "doas" && words.slice(1).some((word) => /^-[a-z]*s/.test(word))) return [];
  if (verb === "flock") {
    const cAt = words.findIndex((word) => word === "-c" || word === "--command");
    if (cAt !== -1 && words[cAt + 1] !== undefined && !words.slice(1, cAt).some((word) => word === "-V" || /^--(?:help|version)(?:=|$)/.test(word))) {
      return whiteboxCall(words[cAt + 1]!, dir);
    }
  }
  const values = new Set(spec.values.split(" ").filter(Boolean));
  const query = new Set((spec.query ?? "").split(" ").filter(Boolean));
  const dirOpts = new Set((spec.dir ?? "").split(" ").filter(Boolean));
  const callOpts = new Set((spec.call ?? "").split(" ").filter(Boolean));
  const dash = new Set((spec.dash ?? "").split(" ").filter(Boolean));
  const dashDir = new Set((spec.dashDir ?? "").split(" ").filter(Boolean));
  const seen = new Set<string>(); let call: string | undefined, currentDir = dir;
  const applyDir = (value: string | undefined): boolean => {
    if (!value || /[$`*?{}[\]]/.test(value) || /^~[^/]/.test(value) || /^\/dev\//.test(value)) return false;
    currentDir = path.resolve(currentDir, value.replace(/^~(?=$|\/)/, os.homedir())); return true;
  };
  const abbrevLongs: Record<string, string[]> = {
    stdbuf: ["input", "output", "error", "help", "version"], ionice: ["class", "classdata", "pid", "uid", "help", "version", "verbose", "tolerant"],
    xargs: ["replace", "max-lines", "max-args", "max-procs", "max-chars", "delimiter", "eof", "arg-file", "process-slot-var", "null", "verbose", "interactive", "exit", "no-run-if-empty", "open-tty", "show-limits", "help", "version"],
    setsid: ["wait", "ctty", "help", "version"], timeout: ["foreground", "kill-after", "signal", "preserve-status", "verbose", "help", "version"],
    conda: ["name", "prefix", "cwd", "help", "version"], mamba: ["name", "prefix", "cwd", "help", "version"],
    micromamba: ["name", "prefix", "root-prefix", "rc-file", "cwd", "help", "version"],
    foreman: ["env", "port", "formation", "concurrency", "timeout", "root", "help", "version"],
    honcho: ["env", "port", "formation", "concurrency", "timeout", "root", "help", "version"],
  };
  const resolveDirs = (phase: number): Set<string> => new Set(
    verb === "poetry" ? (phase === 0 ? ["C", "directory"] : []) : verb === "pnpm" || verb === "pnpx" ? (phase === 0 ? ["C", "dir"] : [])
    : verb === "yarn" || verb === "bun" ? (phase === 0 ? ["cwd"] : [])
    : verb === "npm" || verb === "npx" ? (phase === 0 ? ["prefix"] : [])
    : verb === "conda" || verb === "mamba" || verb === "micromamba" ? (phase === 1 ? ["cwd"] : [])
    : verb === "uv" ? ["directory"] : verb === "foreman" || verb === "honcho" ? ["d", "root"]
    : verb === "srun" ? ["D", "chdir"] : verb === "mpirun" || verb === "mpiexec" ? ["wdir", "wd"]
    : verb === "unshare" ? ["w", "wd"] : verb === "systemd-run" ? ["working-directory"] : []);
  const parseOptions = (from: number, phase: number): number => {
    const dirs = resolveDirs(phase);
    let at = from;
    for (; at < words.length; at++) {
      const word = words[at]!;
      if (word === "--") return at + 1;
      if (!word.startsWith("-") || word === "-") break;
      if (/^--?(help|version)(=|$)/.test(word)) return -1;
      if (dashDir.has(word.slice(1)) || [...dashDir].some((d) => word.startsWith(`-${d}=`))) {
        const name = word.slice(1).split("=")[0]!;
        if (!dirs.has(name)) return -1;
        if (!applyDir(word.includes("=") ? word.slice(word.indexOf("=") + 1) : words[at + 1])) return -1;
        if (!word.includes("=")) at++;
        continue;
      }
      if (dash.has(word.slice(1))) { if (words[at + 1] === "") return -1; at++; continue; }
      if ([...dash].some((d) => word.startsWith(`-${d}`) && /^(?:=|\d)/.test(word.slice(d.length + 1)))) continue;
      if (word === "-mca" || word === "--mca") { at += 2; continue; }
      const eq = word.indexOf("=");
      let name = (eq === -1 ? word : word.slice(0, eq)).replace(/^--?/, "");
      if (word.startsWith("--") && abbrevLongs[verb]) {
        const known = abbrevLongs[verb]!;
        if (!known.includes(name)) {
          const hits = known.filter((long) => long.startsWith(name));
          if (hits.length === 1) name = hits[0]!;
          else if (name.length >= 3 && ("help".startsWith(name) || "version".startsWith(name))) return -1;
        }
      }
      if (name === "h" || name === "help" || name === "version" || query.has(name)) return -1;
      if (verb === "systemd-run" && (name === "p" || name === "property" || /^pWorkingDirectory$/.test(name))) {
        const value = name === "pWorkingDirectory" ? `WorkingDirectory=${word.slice(eq + 1)}` : eq === -1 ? words[at + 1] : word.slice(eq + 1);
        if (value?.startsWith("WorkingDirectory=")) {
          if (!applyDir(value.slice("WorkingDirectory=".length))) return -1;
          seen.add("working-directory");
        } else if (!value) return -1;
        if (eq === -1) at++;
        continue;
      }
      if (dirOpts.has(name)) {
        if (!dirs.has(name)) return -1;
        if (!applyDir(eq === -1 ? words[at + 1] : word.slice(eq + 1))) return -1;
        seen.add(name);
        if (eq === -1) at++;
        continue;
      }
      seen.add(name);
      if (callOpts.has(name)) { call = eq === -1 ? words[++at] : word.slice(eq + 1); continue; }
      if (values.has(name)) {
        if ((eq === -1 ? words[at + 1] : word.slice(eq + 1)) === "") return -1;
        if (eq === -1) at++;
        continue;
      }
      if (!word.startsWith("--") && eq === -1) {
        const letters = [...word.slice(1)];
        let dirAt = -1;
        for (let i = 0; i < letters.length; i++) {
          const letter = letters[i]!;
          if (letter === "h" || query.has(letter)) return -1;
          if (dirOpts.has(letter)) {
            if (!dirs.has(letter)) return -1;
            dirAt = i;
            break;
          }
          seen.add(letter);
          if (callOpts.has(letter)) break;
          if (values.has(letter)) break;
        }
        if (dirAt !== -1) {
          const rest = word.slice(dirAt + 2).replace(/^=/, "");
          if (!applyDir(rest || words[at + 1])) return -1;
          seen.add(letters[dirAt]!);
          if (!rest) at++;
          continue;
        }
        const callAt = letters.findIndex((letter) => callOpts.has(letter));
        if (callAt !== -1) {
          call = callAt + 1 < letters.length ? word.slice(callAt + 2).replace(/^=/, "") : words[at + 1];
          if (callAt === letters.length - 1) at++;
          continue;
        }
        const valueAt = letters.findIndex((letter) => values.has(letter));
        if (valueAt === letters.length - 1 && valueAt !== -1) {
          if (words[at + 1] === "") return -1;
          at++;
        }
      }
    }
    return at;
  };
  let at = parseOptions(1, 0);
  if (at === -1) return [];
  if (call !== undefined && spec.sub && !spec.sub.split(" ").includes(words[at] ?? "")) return whiteboxCall(call, currentDir);
  if (verb === "uv" && words[at] === "tool") at++;
  if (spec.sub) {
    if (!spec.sub.split(" ").includes(words[at] ?? "")) return [];
    at = parseOptions(at + 1, 1);
    if (at === -1) return [];
  }
  if (call !== undefined) return whiteboxCall(call, currentDir);
  if (spec.require && !seen.has(spec.require)) return [];
  let skip = spec.skip ?? 0;
  if (verb === "taskset") skip = seen.has("c") || seen.has("cpu-list") ? 0 : 1;
  if (verb === "chrt") skip = 1;
  if (verb === "flock") skip = 1;
  if (verb === "setarch") {
    if (words[at] === "") return [];
    let rest = words.slice(at + skip);
    while (rest[0]?.startsWith("-") && rest[0] !== "--") rest = rest.slice(1);
    if (rest[0] === "--") rest = rest.slice(1);
    return rest.length ? whiteboxWrites(rest, currentDir) : [];
  }
  if (verb === "runcon") {
    let rest = words.slice(at);
    if (rest.length > 1 && rest[0]!.includes(":")) rest = rest.slice(1);
    return rest.length ? whiteboxWrites(rest, currentDir) : [];
  }
  if (verb === "watch") {
    const rest = words.slice(at);
    return rest.length ? whiteboxCall(rest.join(" "), currentDir) : [];
  }
  if (words.slice(at, at + skip).some((word) => word === "")) return [];
  return whiteboxWrites(words.slice(at + skip), currentDir);
}

/** The files a shell command line writes: redirect targets, and the operands of `tee`, `sed -i` and `perl -i`, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  const stack: boolean[] = [false];
  let ignored: { from: string; to: string } | undefined;
  let ignoredPop: { to: string; depth: number } | undefined;
  const effective = (at: string): string => ignored && (at === ignored.from || at.startsWith(`${ignored.from}/`)) ? ignored.to + at.slice(ignored.from.length) : at;
  return segments(line, cwd).flatMap(({ words, raw, dir, dirKnown, writes, depth }) => {
    while (stack.length <= depth) stack.push(stack[stack.length - 1]!);
    stack.length = depth + 1;
    if (ignoredPop && depth === ignoredPop.depth) { ignored = { from: dir, to: ignoredPop.to }; ignoredPop = undefined; }
    const here = effective(dir);
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    const base = [...writes, ...(edits ? rest.filter((word) => word !== "" && !word.startsWith("-")) : [])].filter(Boolean).map((target) => path.resolve(here, target));
    const setState = whiteboxSetNoexec(raw, stack[depth]!);
    if (setState !== undefined) { stack[depth] = setState; return base; }
    if (stack[depth]) {
      const dirAt = plainVerbAt(raw, ["cd", "pushd", "popd"]);
      if (dirAt !== -1 && raw[dirAt] === verb && verb === "popd" && !rest.some((word) => word.includes("n") && /^-[LPe@n]+$/.test(word))) ignoredPop = { to: here, depth };
      else if (dirAt !== -1 && raw[dirAt] === verb && verb !== "popd") {
        const target = whiteboxCdTarget(words, dir);
        if (target !== undefined) ignored = { from: target, to: here };
      }
      return [];
    }
    const extra = [...new Set(whiteboxWrites(raw, dirKnown ? here : UNKNOWN_DIR))].filter((target) => !target.startsWith(`${UNKNOWN_DIR}/`) && !base.includes(target));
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
