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

/** One geospatial tool's arguments read as the tool reads them: operands, each option's values, and its flags. */
interface GeoScan {
  operands: string[];
  options: Map<string, string[]>;
  flags: Set<string>;
}

/**
 * Scan a geospatial tool's arguments past its settings' values, so `gdal_translate -of GTiff gen/in.tif gen/out.tif`,
 * `ogr2ogr gen/out.gpkg gen/in.geojson` and `osmium cat gen/in.osm.pbf -o gen/out.osm.pbf` write only what they
 * name: `--output=gen/x`, `--output gen/x` and `-ogen/x` all name the same setting, single-dash long options
 * (`gdalwarp -t_srs EPSG:3857`, `wgrib2 gen/in.grb -grib gen/out.grb`) read that way too, an option that takes
 * several values (`-te 0 0 1 1`) takes them all, and `--` ends the options.
 */
/**
 * How many values a named setting takes, read only from the table itself: an option spelled `--constructor`
 * or `--toString` is a flag the tool does not name, never a member inherited through the prototype.
 */
const geoTakes = (takes: Record<string, number>, name: string): number | undefined =>
  Object.hasOwn(takes, name) ? takes[name] : undefined;

function geoScan(args: string[], takes: Record<string, number> = {}, singleDash = false, knownFlags?: Set<string>): GeoScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-") || /^-\d/.test(word)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || (singleDash && word.length > 2)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = geoTakes(takes, name) ?? (knownFlags !== undefined && !knownFlags.has(name) ? 1 : undefined);
      if (eq !== -1) record(name, body.slice(eq + 1));
      else if (count !== undefined) {
        if (args[at + 1] === undefined) record(name, "");
        for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(name, args[++at]!);
      } else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = geoTakes(takes, letter)
        ?? (knownFlags !== undefined && letters.length === 1 && !knownFlags.has(letter) ? 1 : undefined);
      if (count === undefined) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else if (args[at + 1] !== undefined) {
        for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(letter, args[++at]!);
      } else record(letter, "");
      break;
    }
  }
  return { operands, options, flags };
}

/**
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `pnpm exec tippecanoe`, `uvx --from osmium osmium`, `conda run -n geo gdal_translate`,
 * `grass gen/loc --exec r.out.gdal …`, `python3 gdal_calc.py …`, and the plain delegating forms
 * `env GDAL_DATA=… gdal_translate …`, `sudo gdal_translate …`, `timeout 60 gdal_translate …` and
 * `python3 -m osgeo_utils.gdal_translate …`. A package script (`pnpm run gis`) is not a
 * geospatial tool.
 */
function geoCommand(words: string[]): string[] {
  let at = 0;
  for (;;) {
    const verb = path.basename(words[at] ?? "");
    if (/^[A-Za-z_]\w*=/.test(words[at] ?? "")) { at++; continue; }
    const wrapper = Object.hasOwn(WRAPPERS, verb) ? WRAPPERS[verb]! : undefined;
    if (wrapper !== undefined) {
      for (at++; at < words.length; at++) {
        const word = words[at]!;
        if (/^[A-Za-z_]\w*=/.test(word)) continue;
        if (!wrapper.options || !word.startsWith("-")) break;
        if (word === "--") { at++; break; }
        if (takesValue(word, wrapper)) at++;
      }
      continue;
    }
    if (verb === "timeout") {
      at++;
      const values = new Set(["-k", "--kill-after", "-s", "--signal"]);
      for (; words[at]?.startsWith("-") && words[at] !== "--"; at++) {
        const word = words[at]!;
        if (values.has(word) || (/^-[ks]$/.test(word))) at++;
      }
      if (words[at] === "--") at++;
      at++; // the duration: `timeout 60 gdal_translate ...` runs the command after it
      continue;
    }
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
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
    if (/^(?:conda|micromamba|mamba)$/.test(verb) && words[at + 1] === "run") {
      at += 2;
      const values = new Set(["-n", "--name", "-p", "--prefix", "--cwd"]);
      for (; words[at]?.startsWith("-"); at++) if (values.has(words[at]!)) at++;
      continue;
    }
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    if (verb === "grass") {
      const exec = words.indexOf("--exec", at);
      if (exec !== -1 && words[exec + 1] !== undefined) { at = exec + 1; continue; }
    }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (/^python[0-9.]*$/.test(rest[0] ?? "")) {
    // `python3 -m osgeo_utils.gdal_translate ...` runs that module as the tool, past python's own
    // options (`-u`, `-W ignore`, `-X dev`); a script path is the tool by its file name.
    for (let next = 1; next < rest.length; next++) {
      const word = rest[next]!;
      if (word === "--") return rest[next + 1] === undefined ? rest : [path.basename(rest[next + 1]!), ...rest.slice(next + 2)];
      if (word === "-m" || /^-m\S/.test(word)) {
        const module = word === "-m" ? rest[next + 1] : word.slice(2);
        if (module === undefined) return rest;
        return [module.split(".").at(-1)!, ...rest.slice(word === "-m" ? next + 2 : next + 1)];
      }
      if (word === "-c" || word === "-") return rest; // code or stdin, not a named tool
      if (/^-[WX]$/.test(word)) { next++; continue; }
      if (word.startsWith("-")) continue;
      return [path.basename(word), ...rest.slice(next + 1)];
    }
  }
  return rest;
}

/** Every value an option was given, under any of its spellings. */
const geoNamed = ({ options }: GeoScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []).filter(Boolean);

/**
 * A file a geospatial tool can be said to write: not stdout, a device stream, a URL, a database connection or a
 * remote virtual filesystem (`PG:dbname=…`, `/vsis3/…`), or a name only the shell can resolve. A file driver
 * prefix (`GPKG:gen/out.gpkg`) names the file after it.
 */
function geoLocal(target: string | undefined): string | undefined {
  if (target === undefined || target === "" || target === "-" || target === "stdout"
    || target === "/dev/null" || target === "/dev/stdout" || target.toLowerCase() === "stdout" || /[$`]/.test(target)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return undefined;
  if (/^\/(?:vsis3|vsigs|vsiaz|vsicurl|vsihttp|vsiswift|vsiadls|vsioss|vsihdfs|vsimem)\//i.test(target)) return undefined;
  const driver = /^([A-Za-z][\w ]*):(.+)$/.exec(target);
  if (driver && !/^[a-z]:[\\/]/i.test(target)) {
    if (/^(?:GPKG|SQLite|GeoJSON|FlatGeobuf|Parquet)$/i.test(driver[1]!)) return geoLocal(driver[2]);
    if (/^(?:PG|MySQL|MSSQL|OCI|ODBC|CouchDB|Elasticsearch|MongoDB|WFS|WMS|WMTS|XYZ|TileJSON)$/i.test(driver[1]!)
      || driver[2]!.includes("=")) return undefined;
  }
  return target;
}

/** The usable targets among these, in order, each once. */
const geoTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(geoLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `osmium cat …` cats. */
function geoSub(args: string[], takes: Record<string, number> = {}, singleDash = false): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--") || (singleDash && word.length > 2)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      if (eq === -1) at += geoTakes(takes, body) ?? 0;
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => geoTakes(takes, letter) !== undefined);
    if (first !== -1 && first === letters.length - 1) at += geoTakes(takes, letters[first]!)!;
  }
  return ["", []];
}

/** Whether a command only asks for help or a version, so it writes nothing however it is spelled. */
const geoAsking = (args: string[]) => /^(?:--help|--version|-help|-version)$/.test(args[0] ?? "") || args.some((word) => /^(?:--help|-help)$/.test(word));

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const geoDry = (args: string[]) => args.some((word) => /^-{1,2}dry-run$/.test(word));

/** GDAL's own settings that take values, read with a single dash as GDAL reads them. */
const GDAL_VALUES: Record<string, number> = {
  of: 1, f: 1, ot: 1, b: 1, mask: 1, expand: 1, outsize: 2, tr: 2, ts: 2, te: 4, te_srs: 1, srcwin: 4,
  projwin: 4, projwin_srs: 1, a_srs: 1, s_srs: 1, t_srs: 1, a_ullr: 4, a_nodata: 1, a_scale: 1, a_offset: 1,
  scale: 2, exponent: 1, co: 1, mo: 1, gcp: 3, colorinterp: 1, r: 1, wm: 1, wo: 1, oo: 1, doo: 1, config: 2,
  dstnodata: 1, srcnodata: 1, cutline: 1, cl: 1, cwhere: 1, csql: 1, cblend: 1, order: 1, et: 1, select: 1,
  where: 1, sql: 1, dialect: 1, spat: 4, spat_srs: 1, lco: 1, dsco: 1, nln: 1, nlt: 1, gt: 1, clipsrc: 1,
  clipsrclayer: 1, clipsrcwhere: 1, clipsrcsql: 1, clipdst: 1, datelineoffset: 1, segmentize: 1, simplify: 1,
  fieldType: 1, fieldSubType: 1, fid: 1, limit: 1, offset: 1, resolution: 1, input_file_list: 1, vrtnodata: 1,
  s: 1, az: 1, alt: 1, alg: 1, a: 1, inodata: 1, snodata: 1, i: 1, off: 1, fl: 1, e: 1, amin: 1, amax: 1,
  txe: 2, tye: 2, l: 1, burn: 1, init: 1, optim: 1, srcband: 1, dstband: 1, values: 1, nodata: 1, maxdist: 1,
  distunits: 1, st: 1, md: 1, si: 1, targetDir: 1, ps: 2, overlap: 1, levels: 1, tileIndex: 1,
  tileIndexField: 1, csv: 1, csvDelim: 1, outfile: 1, calc: 1, type: 1, NoDataValue: 1, format: 1,
  dim: 1, mapFieldType: 1, fieldmap: 1, s_coord_epoch: 1, t_coord_epoch: 1, a_coord_epoch: 1,
  clipdstlayer: 1, clipdstwhere: 1, clipdstsql: 1, zfield: 1, forceNullable: 1, gcp_srs: 1,
  creation_option: 1, o: 1, p: 1, z: 1, g: 1, t: 1, c: 1, w: 1, u: 1, x: 1, y: 1, k: 1, n: 1,
};

/**
 * gdal2tiles' own settings: the GDAL table without `e`, `k`, `n` and `x`, which other utilities read as
 * settings taking a value but gdal2tiles reads as the boolean flags resume, force-kml, no-kml and
 * exclude-transparent, so `gdal2tiles.py -e gen/in.tif gen/tiles` writes the tile directory it names last.
 */
const GDAL2TILES_VALUES: Record<string, number> = Object.fromEntries(
  Object.entries(GDAL_VALUES).filter(([name]) => !["e", "k", "n", "x"].includes(name)));

/** GDAL's boolean settings, so an option in neither table is read as taking a value (see `gdalFirst`). */
const GDAL_FLAGS = new Set([
  "append", "update", "overwrite", "progress", "skipfailures", "explodecollections", "preserve_fid",
  "unsetFid", "unsetFieldWidth", "relaxedFieldNameMatch", "addfields", "unsetDefault", "resolveDomains",
  "wrapdateline", "nomd", "separate", "tap", "allow_projection_difference", "addalpha", "hidenodata",
  "write_absolute_path", "accept_different_schemas", "crop_to_cutline", "multi", "ro", "clean", "q",
  "quiet", "strict", "stats", "approx_stats", "norat", "unscale", "tps", "rpc", "geoloc", "makevalid",
  "simplifyPreserveTopology", "preserveMetadata", "checkXY", "help", "version", "constructor", "toString",
  "hasOwnProperty",
]);

/** A GDAL utility whose last operand is the dataset it writes: `gdal_translate gen/in.tif gen/out.tif`. */
const gdalLast = (args: string[]) => {
  const { operands } = geoScan(args, GDAL_VALUES, true);
  return operands.length >= 2 ? geoTargets([operands.at(-1)]) : [];
};

/** A GDAL utility whose first operand is the dataset it writes: `ogr2ogr gen/out.gpkg gen/in.geojson`. */
const gdalFirst = (args: string[]) => {
  // The output is the first operand, so an option the tables do not name cannot be read as a flag: its
  // value would become that operand and the write would be reported on the value instead of the output.
  // An unnamed option is therefore read as taking one value, past the known boolean settings above.
  const scan = geoScan(args, GDAL_VALUES, true, GDAL_FLAGS);
  const listed = geoNamed(scan, "input_file_list").length > 0;
  return scan.operands.length >= 2 || (listed && scan.operands.length >= 1)
    ? geoTargets([scan.operands[0]]) : [];
};

/**
 * The GDAL utilities with a shape of their own: polygonize's output before its layer name, overviews written
 * into a dataset or its `.ovr`, a tile pyramid's directory, a merge or calculation's named output, a retile
 * directory and index, and a dataset copy, rename or delete. Info, transform and SRS utilities print.
 */
function gdalOwn(verb: string, args: string[]): string[] {
  const scan = geoScan(args, verb.startsWith("gdal2tiles") ? GDAL2TILES_VALUES : GDAL_VALUES, true);
  if (verb.startsWith("gdal_polygonize")) return scan.operands.length >= 2 ? geoTargets([scan.operands[1]]) : [];
  if (verb === "gdaladdo") {
    const dataset = scan.operands[0];
    if (dataset === undefined) return [];
    return geoTargets([scan.flags.has("ro") ? `${dataset}.ovr` : dataset]);
  }
  if (verb.startsWith("gdal2tiles")) return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
  if (verb.startsWith("gdal_merge")) return geoTargets(geoNamed(scan, "o"));
  if (verb.startsWith("gdal_calc")) return geoTargets(geoNamed(scan, "outfile"));
  if (verb.startsWith("gdal_retile")) return geoTargets(geoNamed(scan, "targetDir", "tileIndex", "csv"));
  if (verb === "gdalmanage") {
    const [mode, rest] = geoSub(args, GDAL_VALUES, true);
    const operands = geoScan(rest, GDAL_VALUES, true).operands;
    if (/^(?:copy|rename)$/.test(mode)) return geoTargets([operands[1]]);
    if (mode === "delete") return geoTargets([operands[0]]);
    return [];
  }
  if (verb === "shptree") {
    const shapefile = scan.operands[0];
    return shapefile === undefined ? [] : geoTargets([shapefile.replace(/\.shp$/i, "") + ".qix"]);
  }
  return [];
}

/**
 * The unified `gdal` command: a raster, vector or multidimensional convert or warp writes its last operand, an
 * edit or overview rewrites its dataset, a calculation writes its named output, and a pipeline writes what its
 * `write` step names. Info and check print.
 */
function gdalUnified(args: string[]): string[] {
  const takes = { format: 1, "creation-option": 1, "open-option": 1, config: 2, output: 1, calc: 1, type: 1, overwrite: 0 };
  const [domain, rest] = geoSub(args, takes);
  if (domain === "pipeline") {
    const at = args.indexOf("write");
    return at === -1 ? [] : geoTargets([args[at + 1]]);
  }
  const [verb, more] = geoSub(rest, takes);
  const scan = geoScan(more, takes);
  if (/^(?:convert|warp|reproject|clip|mosaic|stack|blend|fill-nodata|sieve|proximity|grid|contour|rasterize|polygonize)$/.test(verb)) {
    const named = geoNamed(scan, "output");
    if (named.length) return geoTargets(named);
    return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
  }
  if (verb === "calc") return geoTargets(geoNamed(scan, "output"));
  if (verb === "edit") return geoTargets([scan.operands[0]]);
  if (verb === "overview") {
    const [mode, inner] = geoSub(more, takes);
    return /^(?:add|refresh|delete)$/.test(mode) ? geoTargets([geoScan(inner, takes).operands[0]]) : [];
  }
  return [];
}

/**
 * Osmium: the output a cat, extract, merge, sort, filter, export, diff, renumber or change application names,
 * or the directory an extract writes its extracts under. Fileinfo, show and check-refs read.
 */
function osmiumWrites(args: string[]): string[] {
  const takes = { output: 1, o: 1, directory: 1, d: 1, format: 1, f: 1, config: 1, c: 1, bbox: 1, b: 1, polygon: 1, p: 1, strategy: 1, s: 1, "output-format": 1, "input-format": 1, generator: 1, header: 1 };
  const [sub, rest] = geoSub(args, takes);
  if (!/^(?:cat|extract|merge|sort|tags-filter|getid|add-locations-to-ways|export|time-filter|renumber|apply-changes|diff|changeset-filter|create-changes)$/.test(sub)) return [];
  const scan = geoScan(rest, takes);
  return geoTargets([...geoNamed(scan, "output", "o"), ...geoNamed(scan, "directory", "d")]);
}

/**
 * Osmosis: the file a `--write-…` task names. A `--read-…` task reads its file, and a database write task
 * names no local file.
 */
function osmosisWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    if (!/^--(?:write|wx|wp|wb|wpc|wd|wapi)/.test(args[at]!)) continue;
    for (let next = at + 1; next < args.length && !args[next]!.startsWith("--"); next++) {
      const file = /^file=(.+)$/.exec(args[next]!);
      if (file) out.push(file[1]!);
    }
  }
  return geoTargets(out);
}

/** An OSRM preprocessor: the `.osrm` dataset beside its input that extract, contract and their kin rewrite. */
function osrmWrites(args: string[]): string[] {
  const takes = { profile: 1, p: 1, threads: 1, t: 1, "small-component-size": 1, "max-matching-radius": 1, algorithm: 1, a: 1 };
  const { operands } = geoScan(args, takes);
  const input = operands[0];
  if (input === undefined) return [];
  return geoTargets([input.replace(/\.(?:osm\.pbf|osm|pbf|osrm)$/i, "") + ".osrm"]);
}

/**
 * Mapshaper: the file each `-o` names, past its `format=…` settings. Without `-o` it prints or serves, and a
 * shapefile's sidecars beside the named file are not guessed.
 */
function mapshaperWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    if (args[at] !== "-o" && args[at] !== "--output") continue;
    for (let next = at + 1; next < args.length; next++) {
      const word = args[next]!;
      if (/^(?:format|precision|encoding|delimiter|field-order|id-field|geojson-type|topology|cut-table|drop-table|bbox|width|height|svg-scale|point-radius|name|target|snap-interval|rounding|combine-layers|force|gj2008|prettify|reverse-direction|single|multi|no-repair|extension)=/.test(word)) continue;
      if (!word.startsWith("-")) out.push(word);
      break;
    }
  }
  return geoTargets(out);
}

/**
 * PDAL: the output a translate, merge, split, tile or ground classification names last, a faux cloud's named
 * output, or a writer's `filename=` setting. Info and hausdorff read, and a pipeline's output lives in its
 * JSON, so it is not guessed.
 */
function pdalWrites(args: string[]): string[] {
  const takes = { output: 1, o: 1, length: 1, buffer: 1, origin_x: 1, origin_y: 1, mode: 1, count: 1, seed: 1, mean: 1, stdev: 1, bounds: 1 };
  const [sub, rest] = geoSub(args, takes);
  const writers = args.flatMap((word) => {
    const match = /^--writers\.[\w.]+\.filename=(.+)$/.exec(word);
    return match ? [match[1]!] : [];
  });
  if (writers.length) return geoTargets(writers);
  if (sub === "faux") return geoTargets(geoNamed(geoScan(rest, takes), "output", "o"));
  if (!/^(?:translate|merge|split|tile|ground)$/.test(sub)) return [];
  const { operands } = geoScan(rest, takes);
  return operands.length >= 2 ? geoTargets([operands.at(-1)]) : [];
}

/**
 * A LAStools utility: its named `-o` output or `-odir` directory, and the `.lax` index lasindex writes beside
 * each input. Info and diff print unless they name a report.
 */
function lasWrites(verb: string, args: string[]): string[] {
  const takes = { i: 1, o: 1, odir: 1, oext: 1, odix: 1, cores: 1, tile_size: 1, buffer: 1, step: 1, keep_class: 1, drop_class: 1, keep_z_above: 1, keep_z_below: 1, thin_with_grid: 1, merged: 1, split_by_class: 1 };
  const scan = geoScan(args, takes, true);
  const named = geoNamed(scan, "o", "odir");
  if (verb === "lasindex") {
    return geoTargets(geoNamed(scan, "i").map((input) => input.replace(/\.(?:las|laz)$/i, "") + ".lax"));
  }
  return geoTargets(named);
}

/** CloudCompare: the file a `-SAVE_CLOUDS FILE …` or `-SAVE_MESHES FILE …` step names. */
function cloudCompareWrites(args: string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < args.length; at++) {
    if (/^-SAVE_(?:CLOUDS|MESHES)$/.test(args[at]!) && args[at + 1] === "FILE") out.push(args[at + 2] ?? "");
  }
  return geoTargets(out);
}

/**
 * CDO: the last operand of an operator chain that names an input and an output. An information operator names
 * only its input and prints.
 */
function cdoWrites(args: string[]): string[] {
  const takes = { b: 1, f: 1, P: 1, t: 1, z: 1, g: 1, grid: 1, remap: 1, history: 1 };
  const { operands } = geoScan(args, takes);
  if (operands.length < 2) return [];
  if (/^(?:sinfo|sinfon|showname|showvar|showlevel|showyear|showmon|showday|showtime|showtimestamp|showcode|ntime|griddes|pardes|vardes|zaxisdes|sell|diff|diffn|info|infon|map|output|outputtab|outputf|outputint)$/.test(operands[0]!)) return [];
  return geoTargets([operands.at(-1)]);
}

/**
 * An NCO operator: its named `-o` output, the last of its input and output operands, or the file an
 * overwrite-in-place form rewrites. A lone input with no `-o` is dumped to stdout.
 */
function ncoWrites(verb: string, args: string[]): string[] {
  const takes = { o: 1, a: 1, v: 1, d: 1, p: 1, s: 1, S: 1, F: 1, l: 1, n: 1, w: 1, y: 1, x: 1, "output": 1, "script": 1, "variable": 1, "dimension": 1, "attribute": 1, "path": 1, "fl_fmt": 1, "grd": 1, "gaa": 1 };
  const scan = geoScan(args, takes);
  const named = geoNamed(scan, "o", "output");
  if (named.length) return geoTargets(named);
  if (scan.operands.length >= 2) return geoTargets([scan.operands.at(-1)]);
  if (scan.operands.length === 1 && scan.flags.has("O")
    && /^(?:ncatted|ncrename|ncap2|ncwa|ncks)$/.test(verb)) return geoTargets([scan.operands[0]]);
  return [];
}

/**
 * wgrib2: each file a `-grib`, `-csv`, `-netcdf`, `-bin`, `-text` or `-spread` step names. Inventory and
 * verbose forms print.
 */
function wgribWrites(args: string[]): string[] {
  const takes = { grib: 1, csv: 1, netcdf: 1, bin: 1, text: 1, spread: 1, d: 1, match: 1, for: 1, lev: 1, var: 1, level: 1, ens: 1, not: 1, not_lev: 1, not_var: 1, if: 1, "if_reg": 1, "if_rec": 1, "if_FT": 1, new_grid: 1, new_grid_winds: 1, regrid: 1, set_grib_type: 1, set_date: 1, set_lev: 1, set_var: 1, set_ens_num: 1, limit: 1 };
  const scan = geoScan(args, takes, true);
  return geoTargets(geoNamed(scan, "grib", "csv", "netcdf", "bin", "text", "spread"));
}

/** A tool whose named output option is the file it writes: `tippecanoe -o gen/out.mbtiles gen/in.geojson`. */
const geoNamedOutput = (takes: Record<string, number>, names: string[], singleDash = false) =>
  (args: string[]) => geoTargets(geoNamed(geoScan(args, takes, singleDash), ...names));

/** A tool whose last operand is the file it writes, once it names an input too. */
const geoLastOperand = (takes: Record<string, number> = {}, singleDash = false) =>
  (args: string[]) => {
    const { operands } = geoScan(args, takes, singleDash);
    return operands.length >= 2 ? geoTargets([operands.at(-1)]) : [];
  };

/**
 * The geospatial and earth-science tools, each with where its output goes: the dataset, tile archive,
 * point cloud, grid or index it writes. One table, so a source a command reads is never mistaken for the
 * file it writes.
 */
const GEO_TOOLS: Record<string, (args: string[]) => string[]> = {
  gdal_translate: gdalLast, gdalwarp: gdalLast, gdaldem: gdalLast, gdal_contour: gdalLast,
  gdal_grid: gdalLast, gdal_rasterize: gdalLast, gdal_proximity: gdalLast, gdal_sieve: gdalLast,
  gdal_fillnodata: gdalLast, gdalattachpct: gdalLast,
  ogr2ogr: gdalFirst, gdalbuildvrt: gdalFirst, ogrtindex: gdalFirst,
  "gdal_polygonize.py": (args) => gdalOwn("gdal_polygonize.py", args),
  gdal_polygonize: (args) => gdalOwn("gdal_polygonize", args),
  gdaladdo: (args) => gdalOwn("gdaladdo", args),
  "gdal2tiles.py": (args) => gdalOwn("gdal2tiles.py", args),
  gdal2tiles: (args) => gdalOwn("gdal2tiles", args),
  "gdal_merge.py": (args) => gdalOwn("gdal_merge.py", args),
  gdal_merge: (args) => gdalOwn("gdal_merge", args),
  "gdal_calc.py": (args) => gdalOwn("gdal_calc.py", args),
  gdal_calc: (args) => gdalOwn("gdal_calc", args),
  "gdal_retile.py": (args) => gdalOwn("gdal_retile.py", args),
  gdal_retile: (args) => gdalOwn("gdal_retile", args),
  gdalmanage: (args) => gdalOwn("gdalmanage", args),
  shptree: (args) => gdalOwn("shptree", args),
  gdal: gdalUnified,
  osmium: osmiumWrites,
  osmconvert: geoNamedOutput({ o: 1, b: 1, "out-pbf": 0, "drop-version": 0, "complete-ways": 0 }, ["o"]),
  osmfilter: geoNamedOutput({ o: 1, keep: 1, drop: 1, "keep-nodes": 1, "keep-ways": 1, "keep-relations": 1 }, ["o"]),
  osmupdate: geoLastOperand({ "max-days": 1, "max-merge": 1, "base-url": 1, "compression-level": 1, "keep-tempfiles": 0 }),
  osmosis: osmosisWrites,
  "osrm-extract": osrmWrites, "osrm-contract": osrmWrites, "osrm-customize": osrmWrites,
  "osrm-partition": osrmWrites, "osrm-prepare": osrmWrites,
  tilemaker: geoNamedOutput({ output: 1, config: 1, process: 1, store: 1, "bbox": 1, "input": 1 }, ["output"]),
  planetiler: (args) => {
    const named = geoNamed(geoScan(args, { output: 1, area: 1, "osm-path": 1, "download-dir": 1, "bounds": 1, "storage": 1, "threads": 1 }), "output");
    return geoTargets(named.length ? named : ["data/output.pmtiles"]);
  },
  tippecanoe: geoNamedOutput(
    { o: 1, output: 1, e: 1, "output-to-directory": 1, l: 1, layer: 1, L: 1, "named-layer": 1, z: 1, Z: 1, B: 1, r: 1, y: 1, x: 1, S: 1, s: 1, "minimum-zoom": 1, "maximum-zoom": 1, "base-zoom": 1, "simplification": 1, "buffer": 1, "maximum-tile-bytes": 1, "maximum-tile-features": 1, "exclude": 1, "include": 1, "attribute-type": 1, "postfilter": 1, "prefilter": 1, "tile-compression": 1 },
    ["o", "output", "e", "output-to-directory"]),
  "tile-join": geoNamedOutput(
    { o: 1, output: 1, e: 1, "output-to-directory": 1, l: 1, layer: 1, z: 1, Z: 1, y: 1, x: 1, "minimum-zoom": 1, "maximum-zoom": 1, "exclude": 1, "include": 1, "attribute-type": 1 },
    ["o", "output", "e", "output-to-directory"]),
  "mb-util": geoLastOperand({ image_format: 1, scheme: 1, "image-format": 1 }),
  pmtiles: (args) => {
    const takes = { bbox: 1, region: 1, "maxzoom": 1, "minzoom": 1, "download-threads": 1 };
    const [sub, rest] = geoSub(args, takes);
    const { operands } = geoScan(rest, takes);
    if (/^(?:convert|extract)$/.test(sub)) return operands.length >= 2 ? geoTargets([operands[1]]) : [];
    if (sub === "cluster") return geoTargets([operands[0]]);
    return [];
  },
  mapshaper: mapshaperWrites,
  geo2topo: geoNamedOutput({ o: 1, out: 1, "out-dir": 1, q: 1, quantization: 1 }, ["o", "out"]),
  topoquantize: geoNamedOutput({ o: 1, out: 1 }, ["o", "out"]),
  topomerge: geoNamedOutput({ o: 1, out: 1 }, ["o", "out"]),
  toposimplify: geoNamedOutput({ o: 1, out: 1, p: 1, s: 1, f: 1, planar: 0, spherical: 0 }, ["o", "out"]),
  topo2geo: (args) => geoTargets(args.flatMap((word) => {
    const match = /^[\w-]+=(.+)$/.exec(word);
    return match && !word.startsWith("-") ? [match[1]!] : [];
  })),
  pdal: pdalWrites,
  entwine: (args) => {
    const takes = { i: 1, input: 1, o: 1, output: 1, tmp: 1, threads: 1, depth: 1 };
    const [sub, rest] = geoSub(args, takes);
    return /^(?:build|merge)$/.test(sub)
      ? geoTargets(geoNamed(geoScan(rest, takes), "o", "output")) : [];
  },
  untwine: geoNamedOutput(
    { files: 1, output_dir: 1, temp_dir: 1, level: 1, "output-dir": 1, "temp-dir": 1 },
    ["output_dir", "output-dir"]),
  CloudCompare: cloudCompareWrites,
  meshlabserver: geoNamedOutput({ i: 1, o: 1, s: 1, l: 1 }, ["o", "l"]),
  assimp: (args) => {
    const takes = { o: 1, format: 1 };
    const [sub, rest] = geoSub(args, takes);
    const scan = geoScan(rest, takes);
    if (sub === "export") return scan.operands.length >= 2 ? geoTargets([scan.operands[1]]) : [];
    if (sub === "dump") return geoTargets(geoNamed(scan, "o"));
    return [];
  },
  gltfpack: geoNamedOutput({ i: 1, o: 1, s: 1, tc: 1, tq: 1, tn: 1, tp: 1, tv: 1, ts: 1, sl: 1, si: 1 }, ["o"]),
  "gltf-pipeline": geoNamedOutput({ i: 1, input: 1, o: 1, output: 1 }, ["o", "output"]),
  obj2gltf: geoNamedOutput({ i: 1, input: 1, o: 1, output: 1 }, ["o", "output"]),
  collada2gltf: geoNamedOutput({ i: 1, o: 1 }, ["o"]),
  "3d-tiles-tools": (args) => {
    const takes = { i: 1, input: 1, o: 1, output: 1, f: 1, force: 0 };
    const [sub, rest] = geoSub(args, takes);
    return /^(?:convert|merge|upgrade|combine|gzip|ungzip)$/.test(sub)
      ? geoTargets(geoNamed(geoScan(rest, takes), "o", "output")) : [];
  },
  cdo: cdoWrites,
  ncks: (args) => ncoWrites("ncks", args), ncatted: (args) => ncoWrites("ncatted", args),
  ncrename: (args) => ncoWrites("ncrename", args), ncap2: (args) => ncoWrites("ncap2", args),
  ncwa: (args) => ncoWrites("ncwa", args), ncbo: (args) => ncoWrites("ncbo", args),
  ncea: (args) => ncoWrites("ncea", args), ncrcat: (args) => ncoWrites("ncrcat", args),
  ncecat: (args) => ncoWrites("ncecat", args), ncpdq: (args) => ncoWrites("ncpdq", args),
  ncflint: (args) => ncoWrites("ncflint", args), ncjoin: (args) => ncoWrites("ncjoin", args),
  wgrib2: wgribWrites,
  grib_copy: geoLastOperand({ w: 1, B: 1 }),
  bufr_copy: geoLastOperand({ w: 1, B: 1 }),
  grib_set: geoLastOperand({ s: 1, w: 1, B: 1 }),
  grib_to_netcdf: geoNamedOutput({ o: 1, D: 1, S: 1, u: 1, k: 1 }, ["o"]),
  h5repack: (args) => {
    const takes = { f: 1, l: 1, t: 1, m: 1, e: 1, i: 1, o: 1, input: 1, output: 1 };
    const scan = geoScan(args, takes);
    const named = geoNamed(scan, "o", "output");
    if (named.length) return geoTargets(named);
    return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
  },
  h5copy: geoNamedOutput({ i: 1, input: 1, o: 1, output: 1, s: 1, d: 1, f: 1, p: 1 }, ["o", "output"]),
  h5jam: geoNamedOutput({ i: 1, u: 1, o: 1 }, ["o"]),
  h5unjam: geoNamedOutput({ i: 1, o: 1 }, ["o"]),
  ncgen: geoNamedOutput({ o: 1, k: 1, l: 1, d: 1, V: 1 }, ["o"]),
  ncgen3: geoNamedOutput({ o: 1, b: 1, c: 1, f: 1, n: 1, v: 1 }, ["o"]),
  qgis_process: (args) => geoTargets(args.flatMap((word) => {
    const match = /^--?OUTPUT(?:_\w+)?=(.+)$/.exec(word);
    return match && match[1] !== "TEMPORARY_OUTPUT" ? [match[1]!] : [];
  })),
  whitebox_tools: geoNamedOutput(
    { r: 1, run: 1, i: 1, input: 1, o: 1, output: 1, wd: 1 }, ["o", "output"], true),
  whitebox: geoNamedOutput(
    { r: 1, run: 1, i: 1, input: 1, o: 1, output: 1, wd: 1 }, ["o", "output"], true),
  saga_cmd: (args) => geoTargets(geoNamed(
    geoScan(args, { INPUT: 1, OUTPUT: 1, RESULT: 1, OUT: 1, GRID: 1, SHAPES: 1, TABLE: 1, POINTS: 1, LINES: 1, POLYGONS: 1, DEM: 1, ELEVATION: 1, TARGET: 1, FILE: 1 }, true),
    "OUTPUT", "RESULT", "OUT")),
  pgsql2shp: geoNamedOutput({ f: 1, h: 1, u: 1, P: 1, p: 1, b: 1, g: 1 }, ["f"]),
  shp2img: geoNamedOutput({ m: 1, o: 1, e: 4, s: 2, l: 1, i: 1, d: 1 }, ["o"]),
};

/** The LAStools utilities, read through the same named-output rule. */
const LAS_TOOLS = new Set([
  "las2las", "las2dem", "las2iso", "las2txt", "lasboundary", "lascanopy", "lasclassify", "lasclip",
  "lascolor", "lascontrol", "lasdatum", "lasdiff", "lasdivide", "lasduplicate", "lasgrid", "lasground",
  "lasheight", "lasindex", "lasinfo", "laslayers", "lasmerge", "lasnoise", "lasoptimize", "lasoverage",
  "lasprecision", "lasprobe", "lasreturn", "lassort", "lassplit", "lastile", "laszip", "txt2las",
]);

/**
 * The file a geospatial or earth-science tool writes in one segment, if it is one: a dry run, help and
 * version write nothing, and a GRASS export module writes its `output=` dataset.
 */
function geoWrites(words: string[]): string[] {
  const [verb, ...args] = geoCommand(words);
  if (verb === undefined || geoAsking(args) || geoDry(args)) return [];
  if (/^[rv]3?\.out\./.test(verb)) {
    return geoTargets(args.flatMap((word) => {
      const match = /^output=(.+)$/.exec(word);
      return match ? [match[1]!] : [];
    }));
  }
  if (LAS_TOOLS.has(verb)) return lasWrites(verb, args);
  const tool = Object.hasOwn(GEO_TOOLS, verb) ? GEO_TOOLS[verb] : undefined;
  return tool === undefined ? [] : geoTargets(tool(args));
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a geospatial or earth-science tool writes, each resolved where it runs. */
export function shellWrites(line: string, cwd: string): string[] {
  return segments(line, cwd).flatMap(({ words, dir, writes }) => {
    const [verb, ...rest] = words;
    const edits = verb === "tee" || ((verb === "sed" || verb === "perl") && rest.some(inPlace));
    return [...writes, ...(edits ? rest.filter((word) => !word.startsWith("-")) : []), ...geoWrites(words)]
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
