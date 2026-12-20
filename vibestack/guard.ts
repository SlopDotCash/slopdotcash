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
 * Scan a geospatial tool's arguments past its settings' values, so `gdalwarp -t_srs EPSG:3857 -te -180 -90 180 90
 * gen/in.tif gen/out.tif`, `ogr2ogr -f GPKG gen/out.gpkg gen/in.geojson` and `tippecanoe -o gen/tiles.mbtiles
 * gen/in.geojson` write only what they name: `--output=gen/x`, `--output gen/x`, `-ogen/x` and a single-dash long
 * option (`gdal_translate -of COG -srcwin 0 0 512 512 gen/in.tif gen/out.tif`, `lasground -odir gen/out`) all name
 * the same setting, an option that takes several values takes them all, and `--` ends the options. A letter's
 * meaning is the tool's: ogr2ogr's first operand is the dataset it writes where gdal_translate's last is,
 * gdal_fillnodata's `-o` names an algorithm setting where osmium's `-o` names the file, and CloudCompare's `-O`
 * opens the cloud it reads. Option tables are read with `Object.hasOwn`, so `--constructor` is an unknown flag,
 * never a setting.
 */
function geoScan(args: string[], takes: Record<string, number> = {}): GeoScan {
  const operands: string[] = [], options = new Map<string, string[]>(), flags = new Set<string>();
  const record = (name: string, value: string) => options.set(name, [...(options.get(name) ?? []), value]);
  const countOf = (name: string) => (Object.hasOwn(takes, name) ? takes[name] : undefined);
  const consume = (name: string, count: number, at: number): number => {
    if (args[at + 1] === undefined) record(name, "");
    for (let n = 0; n < count && args[at + 1] !== undefined; n++) record(name, args[++at]!);
    return at;
  };
  let optionsEnded = false;
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (optionsEnded || word === "-" || !word.startsWith("-")
      || (/^-\d/.test(word) && countOf(word[1]!) === undefined)) { operands.push(word); continue; }
    if (word === "--") { optionsEnded = true; continue; }
    if (word.startsWith("--") || (word.length > 2 && countOf(word.slice(1).split("=")[0]!) !== undefined)) {
      const body = word.slice(word.startsWith("--") ? 2 : 1), eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const count = countOf(name);
      if (count === 0) flags.add(name);
      else if (eq !== -1) record(name, body.slice(eq + 1));
      else if (count !== undefined) at = consume(name, count, at);
      else flags.add(name);
      continue;
    }
    const letters = word.slice(1);
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i]!;
      const count = countOf(letter);
      if (count === undefined || count === 0) { flags.add(letter); continue; }
      const attached = letters.slice(i + 1).replace(/^=/, "");
      if (attached) record(letter, attached);
      else at = consume(letter, count, at);
      break;
    }
  }
  return { operands, options, flags };
}

/**
 * The index of the first word after a runner's own options, read as getopt reads them: a long option that takes
 * a value takes the next word or an attached `=value`, a short one takes the rest of its cluster (`-egen/err.log`,
 * `-sKILL`, `-k5s`, `-ae gen/err.log`) or the next word, and `--` ends the options. Each value an option is
 * given is reported to `onValue`, so a runner's own error file counts as its write.
 */
function geoRunnerOptions(
  words: string[], at: number, values: Set<string>, letters: string,
  onValue?: (name: string, value: string) => void,
): number {
  for (; at < words.length; at++) {
    const word = words[at]!;
    if (word === "--") return at + 1;
    if (!word.startsWith("-") || word === "-") return at;
    if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = eq === -1 ? word : word.slice(0, eq);
      if (eq !== -1) onValue?.(name, word.slice(eq + 1));
      else if (values.has(name)) { onValue?.(name, words[at + 1] ?? ""); at++; }
      continue;
    }
    const cluster = word.slice(1);
    for (let i = 0; i < cluster.length; i++) {
      const letter = cluster[i]!;
      if (!letters.includes(letter)) continue;
      const attached = cluster.slice(i + 1).replace(/^=/, "");
      if (attached) onValue?.(`-${letter}`, attached);
      else { onValue?.(`-${letter}`, words[at + 1] ?? ""); at++; }
      break;
    }
  }
  return at;
}

/**
 * A segment's command with a delegating runner taken off its front, and a tool fetched or run by name read as
 * the tool itself: `conda run -n geo gdal_translate …`, `uvx --from rasterio rio …`, `npx mapshaper …`,
 * `python3 -m osgeo_utils.gdal_calc …`, `java -jar gen/planetiler.jar …`, `xvfb-run -egen/err.log
 * qgis_process …` (whose own error file is a write too) and `timeout -sKILL 600 ogr2ogr …`. A package script
 * (`pnpm run tiles`) is not a geospatial tool.
 */
function geoCommand(words: string[]): { words: string[]; extra: string[] } {
  const extra: string[] = [];
  let at = 0;
  for (;;) {
    const verb = words[at] ?? "";
    if (/^(?:pnpm|npx|pnpx|npm|yarn|bun|bunx)$/.test(verb)) {
      let next = at + 1;
      for (; words[next]?.startsWith("-"); next++) if (RUNNER_VALUES.has(words[next]!)) next++;
      if (/^(?:exec|dlx|x)$/.test(words[next] ?? "")) { at = next + 1; continue; }
      if (/^(?:npx|pnpx|bunx|yarn)$/.test(verb) && words[next] !== undefined && !/^(?:run|run-script)$/.test(words[next]!)) { at = next; continue; }
      break;
    }
    if (verb === "bun" && words[at + 1] === "x") { at += 2; continue; }
    if (/^(?:uv|pipx|poetry|hatch)$/.test(verb) && words[at + 1] === "run") {
      at = geoRunnerOptions(words, at + 2,
        new Set(["--with", "--python", "--project", "--directory", "--package", "--from", "--spec"]), "");
      continue;
    }
    if (verb === "uvx") {
      at = geoRunnerOptions(words, at + 1, new Set(["--from", "--with", "--python", "--package"]), "");
      continue;
    }
    if (/^(?:conda|micromamba|mamba)$/.test(verb) && words[at + 1] === "run") {
      at = geoRunnerOptions(words, at + 2, new Set(["--name", "--prefix", "--cwd"]), "np");
      continue;
    }
    if (verb === "bundle" && words[at + 1] === "exec") { at += 2; continue; }
    if (verb === "xvfb-run") {
      at = geoRunnerOptions(words, at + 1,
        new Set(["--server-num", "--server-args", "--error-file", "--auth-file", "--wait"]), "nsefw",
        (name, value) => { if (name === "-e" || name === "--error-file") extra.push(value); });
      continue;
    }
    if (verb === "timeout") {
      at = geoRunnerOptions(words, at + 1, new Set(["--kill-after", "--signal"]), "ks");
      if (/^[\d.]+[smhd]?$/.test(words[at] ?? "")) at++;
      continue;
    }
    break;
  }
  const rest = words.slice(at);
  if (rest[0]?.includes("/")) rest[0] = path.basename(rest[0]);
  if (rest[0] === "java") {
    // `java -jar gen/planetiler.jar …` runs the tool the jar is named for; `java -cp gen/geo.jar
    // com.example.Planetiler …` and `java -m gen.geo/com.example.Planetiler …` run the class they name.
    const values = new Set(["--class-path", "--classpath", "--module-path", "--upgrade-module-path",
      "--add-modules", "--add-exports", "--add-opens", "--add-reads", "--patch-module", "--limit-modules"]);
    for (let i = 1; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "-jar" && rest[i + 1] !== undefined) {
        const name = path.basename(rest[i + 1]!).replace(/\.jar$/i, "").replace(/[-_]?\d.*$/, "");
        return { words: [name, ...rest.slice(i + 2)], extra };
      }
      if (word === "-m" || word === "--module" || word.startsWith("--module=") || /^-m./.test(word)) {
        const named = word === "-m" || word === "--module" ? rest[i + 1] ?? ""
          : word.startsWith("--module=") ? word.slice("--module=".length) : word.slice(2);
        const after = word === "-m" || word === "--module" ? i + 2 : i + 1;
        const klass = named.split("/").at(-1)!.split(".").at(-1)!;
        return { words: [klass, ...rest.slice(after)], extra };
      }
      if (word === "-cp" || word === "-classpath" || values.has(word)) { i++; continue; }
      if (word.startsWith("-")) continue;
      return { words: [word.split(".").at(-1)!, ...rest.slice(i + 1)], extra };
    }
    return { words: rest, extra };
  }
  if (/^python[0-9.]*$/.test(rest[0] ?? "")) {
    // `python3 -m osgeo_utils.gdal_calc …` runs the module it names, `python3 -u gdal_calc.py …` the script;
    // `-c` code and standard input name no tool. `-W`/`-X` take a value, attached or as the next word.
    for (let i = 1; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "-m" || /^-m./.test(word)) {
        const named = word === "-m" ? rest[i + 1] ?? "" : word.slice(2);
        return { words: [named.split(".").at(-1)!, ...rest.slice(word === "-m" ? i + 2 : i + 1)], extra };
      }
      if (word === "-c" || word.startsWith("-c") || word === "-") return { words: rest, extra };
      if (/^-[WXQ]$/.test(word) || word === "--check-hash-based-pycs") { i++; continue; }
      if (word.startsWith("-")) continue;
      return { words: [path.basename(word), ...rest.slice(i + 1)], extra };
    }
    return { words: rest, extra };
  }
  if (/^(?:perl|ruby)$/.test(rest[0] ?? "")) {
    for (let i = 1; i < rest.length; i++) {
      const word = rest[i]!;
      if (word === "-e" || word.startsWith("-e")) return { words: rest, extra };
      if (word === "-I") { i++; continue; }
      if (word.startsWith("-")) continue;
      return { words: [path.basename(word), ...rest.slice(i + 1)], extra };
    }
    return { words: rest, extra };
  }
  return { words: rest, extra };
}

/** Every value an option was given, under any of its spellings. */
const geoNamed = ({ options }: GeoScan, ...names: string[]) => names.flatMap((name) => options.get(name) ?? []);

/**
 * A file a geospatial tool can be said to write: not stdout, a device stream, a URL, a GDAL virtual filesystem
 * (`/vsistdout/`, `/vsis3/…`), a driver connection string (`PG:dbname=…`, `memory:`), a QGIS temporary output, a
 * glob only the shell can expand, or a name only the shell can resolve. A `|layername=…` suffix names a layer
 * inside the dataset before it, so the dataset is the write. A `$` or backtick name is dropped even when quoted
 * (`-o 'gen/$tile.mbtiles'`): the tokenizer keeps no record of the quoting, so a literal `$` cannot be told from
 * an expansion, and the guard stays silent on a name it cannot resolve rather than refusing a write to a file
 * that may not be the one named.
 */
function geoLocal(target: string | undefined): string | undefined {
  if (target === undefined) return undefined;
  const dataset = target.split("|")[0]!;
  if (dataset === "" || dataset === "-" || dataset === "/dev/null"
    || dataset === "/dev/stdout" || dataset === "/dev/stderr" || dataset.toLowerCase() === "stdout"
    || dataset === "TEMPORARY_OUTPUT" || /[$`*?]/.test(dataset)) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(dataset) || /^\/vsi/i.test(dataset)) return undefined;
  return dataset;
}

/** The usable targets among these, in order, each once. */
const geoTargets = (targets: (string | undefined)[]) =>
  [...new Set(targets.map(geoLocal).filter((target): target is string => target !== undefined))];

/** The subcommand after a tool's global options, and the arguments after it: `osmium extract …` runs. */
function geoSub(args: string[], takes: Record<string, number> = {}): [string, string[]] {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (!word.startsWith("-") || word === "-") return [word, args.slice(at + 1)];
    if (word === "--") return [args[at + 1] ?? "", args.slice(at + 2)];
    if (word.startsWith("--")) {
      const body = word.slice(2), eq = body.indexOf("=");
      if (eq === -1) at += (Object.hasOwn(takes, body) ? takes[body]! : 0);
      continue;
    }
    const letters = word.slice(1);
    const first = [...letters].findIndex((letter) => Object.hasOwn(takes, letter));
    if (first !== -1 && first === letters.length - 1) at += takes[letters[first]!]!;
  }
  return ["", []];
}

/**
 * Settings that take the next word as their value across the geospatial family, so a `--help` or `--dry-run`
 * spelled as that value (`ogr2ogr -f --help gen/out.gpkg gen/in.geojson` names a format, `tippecanoe -o
 * --dry-run gen/in.geojson` a file of that name) is the value it names, never a request. A letter whose meaning
 * flips between tools (`-v` is verbose here and a variable there) is left out: an unknown setting's `--help`
 * still reads as asking, so the guard stays silent rather than inventing a write.
 */
const GEO_VALUE_OPTIONS = new Set([
  "o", "output", "output-file", "outfile", "out", "i", "input", "f", "format", "of", "co", "lco", "dsco", "config",
  "t", "target", "s", "source", "a", "b", "band", "l", "layer", "m", "map", "c", "config-file", "p", "profile",
  "r", "resampling", "e", "encoding", "u", "user", "d", "directory", "g", "geometry", "n", "name", "w", "where",
  "z", "zoom", "sql", "select", "nln", "nlt", "s_srs", "t_srs", "a_srs", "srcwin", "projwin", "a_ullr", "te", "tr",
  "ts", "cutline", "clipsrc", "clipdst", "spat", "mask", "ot", "oo", "doo", "mo", "wo", "wm", "et", "order",
  "srcnodata", "dstnodata", "calc", "outfile", "type", "bounds", "bbox", "crs", "dst-crs", "src-crs", "layer-name",
  "creation-option", "output-format", "input-format", "target-directory", "cachedir", "diffdir", "odir",
  "output-to-directory", "outdir", "output-dir", "writers.las.filename", "writers.gdal.filename", "filespec",
  "polygon", "tindex", "expression", "like", "geojson-mask", "dimension", "capacity", "length",
]);

/**
 * Whether a word stands where the tool reads a flag: not as the value of a setting that takes one, and not after
 * `--`, which ends the options (`gdal_translate -- --help gen/out.tif` reads a file of that name and still
 * writes its output).
 */
function geoInFlagPosition(args: string[], wanted: RegExp): boolean {
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!;
    if (word === "--") return false;
    if (wanted.test(word)) return true;
    if (!word.startsWith("-") || word.includes("=")) continue;
    const name = word.replace(/^-+/, "");
    if (GEO_VALUE_OPTIONS.has(name)) { at++; continue; }
    // A short cluster ending in a letter that takes a value takes the next word too: `osmium extract -qo
    // --help gen/in.pbf` writes a file named `--help`. Only flag letters may precede it, so a single-dash long
    // flag (`gdalwarp -multi --help`) is never read as a cluster.
    if (/^-[qv]+[oiftbsalmpcreudgnwz]$/.test(word)) at++;
  }
  return false;
}

/** Whether a command only asks for help, a version or a driver list, so it writes nothing however it is spelled. */
const geoAsking = (args: string[]) => /^(?:--help|-help|help|--version|-version|version|-h)$/.test(args[0] ?? "")
  || geoInFlagPosition(args, /^(?:--help|-help|--version|-version|--formats|--drivers|--list-commands|--json-usage|--help-general)$/);

/** Whether a command is a dry run, so it writes nothing however it is spelled. */
const geoDry = (args: string[]) => geoInFlagPosition(args, /^-{1,2}dry-run$/);

/** A file's stem: `gen/dem.tif` is `gen/dem`, and a name with no extension is itself. */
const geoStem = (file: string) => file.replace(/\.[^/.]+$/, "");

/** A tool whose named output options are the files it writes: `tippecanoe -o gen/tiles.mbtiles gen/in.geojson`. */
const geoNamedOutput = (takes: Record<string, number>, names: string[]) =>
  (args: string[]) => geoTargets(geoNamed(geoScan(args, takes), ...names));

/** A tool whose last operand is the file it writes, once it names an input too: `gdal_translate gen/in.tif gen/out.tif`. */
const geoLastOperand = (takes: Record<string, number> = {}, least = 2) =>
  (args: string[]) => {
    const { operands } = geoScan(args, takes);
    return operands.length >= least ? geoTargets([operands.at(-1)]) : [];
  };

/** A tool whose first operand is the dataset it writes: `ogr2ogr gen/out.gpkg gen/in.geojson`. */
const geoFirstOperand = (takes: Record<string, number> = {}) =>
  (args: string[]) => {
    const { operands } = geoScan(args, takes);
    // A bounding box spelled as separate numbers (`-clipsrc -10 -10 10 10`) leaves numbers among the operands;
    // the dataset a command writes is the first operand that is not one.
    return operands.length >= 2 ? geoTargets([operands.find((word) => !/^-?[\d.]+$/.test(word))]) : [];
  };

/** Settings most GDAL utilities share, so a value is never mistaken for the dataset a command writes. */
const GDAL_COMMON: Record<string, number> = {
  of: 1, f: 1, co: 1, lco: 1, dsco: 1, config: 2, oo: 1, doo: 1, mo: 1, ot: 1, a_srs: 1, s_srs: 1, t_srs: 1,
  te: 4, tr: 2, ts: 2, srcwin: 4, projwin: 4, a_ullr: 4, b: 1, mask: 1, r: 1, wm: 1, wo: 1, et: 1, order: 1,
  srcnodata: 1, dstnodata: 1, cutline: 1, cl: 1, cwhere: 1, csql: 1, expand: 1, scale: 2, gcp: 4, outsize: 2,
  a_nodata: 1, init: 1, overwrite: 0, q: 0, progress: 0, multi: 0, tap: 0, tps: 0, rpc: 0, geoloc: 0,
  srcalpha: 0, dstalpha: 0, crop_to_cutline: 0, nomd: 0, setci: 0, cvmd: 1,
};

/** gdalinfo: prints, unless `-stats`/`-hist` compute statistics into the `.aux.xml` beside the raster. */
function gdalinfoWrites(args: string[]): string[] {
  const scan = geoScan(args, { ...GDAL_COMMON, json: 0, mm: 0, stats: 0, hist: 0, checksum: 0, proj4: 0, sd: 1, "noct": 0, "nogcp": 0, "nomd": 0, "norat": 0, "nofl": 0 });
  if (!scan.flags.has("stats") && !scan.flags.has("hist")) return [];
  const input = scan.operands[0];
  return input === undefined ? [] : geoTargets([`${input}.aux.xml`]);
}

/** gdaladdo: overviews go into the raster it names (or its `.ovr`); `-ro` only reads. */
function gdaladdoWrites(args: string[]): string[] {
  const scan = geoScan(args, { r: 1, ro: 0, config: 2, oo: 1, external: 0, clean: 0, "minsize": 1 });
  if (scan.flags.has("ro")) return [];
  return geoTargets([scan.operands.find((word) => !/^\d+$/.test(word))]);
}

/** gdal2tiles: the tile directory it fills, named or the input's stem; gdal2xyz prints unless a file is named. */
function gdal2tilesWrites(args: string[]): string[] {
  const takes = {
    p: 1, profile: 1, r: 1, resampling: 1, s: 1, z: 1, zoom: 1, a: 1, w: 1, webviewer: 1, t: 1, title: 1,
    c: 1, copyright: 1, u: 1, url: 1, g: 1, googlekey: 1, b: 1, bingkey: 1, processes: 1, tilesize: 1,
    tiledriver: 1, "excluded-values": 1, e: 0, x: 0, k: 0, n: 0, v: 0, q: 0, xyz: 0, legacy: 0, mpi: 0,
    config: 2, oo: 1,
  };
  const { operands } = geoScan(args, takes);
  if (operands.length >= 2) return geoTargets([operands.at(-1)]);
  return operands[0] === undefined ? [] : geoTargets([geoStem(operands[0])]);
}

/** gdal_calc: the `--outfile` it writes; `-A`…`-Z` name the rasters it reads and `--calc` the expression. */
function gdalCalcWrites(args: string[]): string[] {
  const bands = Object.fromEntries([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => [letter, 1]));
  const takes = {
    ...bands, calc: 1, outfile: 1, out: 1, type: 1, format: 1, NoDataValue: 1, co: 1, projwin: 4, extent: 1,
    allBands: 1, overwrite: 0, debug: 0, quiet: 0, hideNoData: 0, config: 2,
  };
  return geoTargets(geoNamed(geoScan(args, takes), "outfile", "out"));
}

/** The `gdal` program: inputs first and output last (or `-o`), `info` prints, `edit` rewrites its input, and a
 * pipeline writes where its `write` step names. */
function gdalWrites(args: string[]): string[] {
  const takes: Record<string, number> = {
    i: 1, input: 1, o: 1, output: 1, f: 1, of: 1, format: 1, "output-format": 1, co: 1, "creation-option": 1,
    config: 2, overwrite: 0, q: 0, quiet: 0, json: 0, "dst-crs": 1, "src-crs": 1, resampling: 1, resolution: 1,
    size: 1, bbox: 1, layer: 1, sql: 1, where: 1, expression: 1, "input-layer": 1, "output-layer": 1,
    "dst-nodata": 1, "src-nodata": 1, crs: 1, "target-crs": 1, "output-format-driver": 1, zoom: 1, profile: 1, driver: 1,
  };
  if (args[0] === "pipeline") {
    const out: (string | undefined)[] = [];
    for (let at = 0; at < args.length; at++) {
      if (args[at] !== "write") continue;
      const scan = geoScan(args.slice(at + 1).filter((word) => word !== "!"), takes);
      out.push(...geoNamed(scan, "o", "output"), scan.operands[0]);
      break;
    }
    return geoTargets(out);
  }
  const grouped = /^(?:raster|vector|mdim)$/.test(args[0] ?? "");
  const action = grouped ? args[1] ?? "" : args[0] ?? "";
  const rest = grouped ? args.slice(2) : args.slice(1);
  if (/^(?:info|help)$/.test(action)) return [];
  const scan = geoScan(rest, takes);
  const named = geoNamed(scan, "o", "output");
  if (named.length) return geoTargets(named);
  if (/^(?:edit|overviews)$/.test(action)) {
    const operand = action === "overviews"
      ? scan.operands.find((word) => !/^(?:add|clean|refresh)$/.test(word))
      : scan.operands[0];
    return geoTargets([geoNamed(scan, "i", "input")[0] ?? operand]);
  }
  return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
}

/** rio: subcommands write their last operand (or `-o`), `edit-info` and a built overview rewrite the input, and
 * the printers (`info`, `bounds`, `sample`, …) stay silent. */
function rioWrites(args: string[]): string[] {
  const [sub, rest] = geoSub(args, { verbose: 0, quiet: 0 });
  const takes: Record<string, number> = {
    o: 1, output: 1, f: 1, format: 1, driver: 1, co: 1, "creation-option": 1, profile: 1, dtype: 1, nodata: 1,
    crs: 1, "dst-crs": 1, "src-crs": 1, resampling: 1, bounds: 4, res: 1, resolution: 1, dimensions: 2, like: 1,
    name: 1, "geojson-mask": 1, geometry: 1, pad: 1, bidx: 1, method: 1, "mem-limit": 1, count: 1, tag: 1,
    "unset-tag": 1, fill: 1, invert: 0, "all-touched": 0, crop: 0, overwrite: 0, build: 0, rebuild: 0,
    levels: 1, "overview-level": 1, indent: 1, precision: 1, aspect: 0, sequence: 0, "use-rio-overview": 0,
  };
  const scan = geoScan(rest, takes);
  const named = geoNamed(scan, "o", "output");
  if (sub === "cogeo") {
    return rest[0] === "create" && scan.operands.length >= 3 ? geoTargets([scan.operands.at(-1)]) : [];
  }
  if (/^(?:convert|translate|warp|clip|mask|rasterize|calc|merge|stack)$/.test(sub)) {
    if (named.length) return geoTargets(named);
    return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
  }
  if (sub === "create") return geoTargets([scan.operands[0]]);
  if (sub === "edit-info") return geoTargets([scan.operands[0]]);
  if (sub === "overview" && (scan.flags.has("build") || scan.flags.has("rebuild"))) {
    return geoTargets([scan.operands.find((word) => !/^\d+$/.test(word))]);
  }
  return [];
}

/** qgis_process: an algorithm's `OUTPUT=…` parameter (or a model's `step:OUTPUT=…`) is the file it writes;
 * `list` and `help` print, and a temporary output names no file. */
function qgisWrites(args: string[]): string[] {
  const [sub] = geoSub(args, { json: 0, verbose: 0, "no-python": 0, "skip-loading-plugins": 0 });
  if (sub !== "run") return [];
  const out: (string | undefined)[] = [];
  for (const word of args) {
    const match = /^([A-Za-z0-9_:]+)=(.+)$/.exec(word);
    if (match && /(?:^|:)OUTPUT(?:_[A-Z]+)?$|_OUTPUT$/.test(match[1]!)) out.push(match[2]);
  }
  return geoTargets(out);
}

/** GRASS: `-c <crs> <location>` creates the location, and an `--exec` export module's `output=` is its file;
 * a module that writes a map into the mapset names no file here. */
function grassWrites(args: string[]): string[] {
  const out: (string | undefined)[] = [];
  let execAt = args.indexOf("--exec");
  if (execAt === -1) execAt = args.length;
  for (let at = 0; at < execAt; at++) {
    if (args[at] === "-c" && args[at + 2] !== undefined) out.push(args[at + 2]);
  }
  const module = args[execAt + 1] ?? "";
  if (/\.(?:out|pack)\.|^(?:r|v|r3|db)\.pack$/.test(module)) {
    for (const word of args.slice(execAt + 2)) {
      const match = /^(?:output|out)=(.+)$/.exec(word);
      if (match) out.push(match[1]);
    }
  }
  return geoTargets(out);
}

/** GMT: `begin <name> <format>` writes `<name>.<format>`, a grid module's `-G` its grid, `grdmath … = <grid>`
 * its result, and `psconvert -F<prefix> -T<letter>` the converted figure; the printers stay silent. */
function gmtWrites(args: string[]): string[] {
  const [module, rest] = geoSub(args, {});
  if (module === "begin") {
    const name = rest.find((word) => !word.startsWith("-"));
    if (name === undefined) return [];
    const format = rest.find((word) => /^(?:pdf|png|jpg|jpeg|eps|ps|svg|tif|tiff|bmp|ppm)$/i.test(word)) ?? "pdf";
    return geoTargets([/\.[^/.]+$/.test(name) ? name : `${name}.${format}`]);
  }
  if (module === "grdmath") {
    const eq = rest.indexOf("=");
    return eq === -1 ? [] : geoTargets([rest[eq + 1]]);
  }
  if (module === "psconvert") {
    let prefix: string | undefined, letter = "f";
    for (const word of rest) {
      if (word.startsWith("-F") && word.length > 2) prefix = word.slice(2);
      if (word.startsWith("-T") && word.length > 2) letter = word[2]!;
    }
    if (prefix === undefined) return [];
    const ext: Record<string, string> = { f: "pdf", g: "png", j: "jpg", e: "eps", s: "svg", t: "tif", b: "bmp", m: "ppm" };
    return geoTargets([`${prefix}.${Object.hasOwn(ext, letter) ? ext[letter] : "pdf"}`]);
  }
  if (module === "grdedit") {
    return geoTargets([rest.find((word) => !word.startsWith("-"))]);
  }
  if (/^(?:grdcut|grdsample|grdproject|grdfilter|grdgradient|grdhisteq|grdlandmask|grdmask|grdpaste|grdclip|grdconvert|grdblend|surface|nearneighbor|triangulate|greenspline|sphinterpolate|xyz2grd)$/.test(module)) {
    const out: (string | undefined)[] = [];
    for (let at = 0; at < rest.length; at++) {
      const word = rest[at]!;
      if (word === "-G") out.push(rest[at + 1]);
      else if (word.startsWith("-G") && word.length > 2) out.push(word.slice(2));
    }
    return geoTargets(out);
  }
  return [];
}

/** PDAL: `translate`/`ground`/`density`/`sort` write their second operand (filter names follow it), `merge`
 * its last, `split`/`tile`/`random` the `-o` they name, `tindex create` the index before its inputs, and a
 * pipeline only the writer filename it is given; `info` and `pipeline <file>` alone name no file here. */
function pdalWrites(args: string[]): string[] {
  const [sub, rest] = geoSub(args, { verbose: 1, v: 1, log: 1, drivers: 0, "list-commands": 0 });
  const takes: Record<string, number> = {
    i: 1, input: 1, o: 1, output: 1, f: 1, format: 1, lyr_name: 1, t_srs: 1, capacity: 1, length: 1,
    origin_x: 1, origin_y: 1, dimension: 1, count: 1, bounds: 1, filespec: 1, polygon: 1, tindex: 1,
    stdin: 0, merge: 0, fast_boundary: 0, write_absolute_path: 0, verbose: 1, log: 1,
  };
  const scan = geoScan(rest, takes);
  const named = geoNamed(scan, "o", "output");
  if (/^(?:translate|ground|density|sort|tile)$/.test(sub)) {
    if (named.length) return geoTargets(named);
    return scan.operands.length >= 2 ? geoTargets([scan.operands[1]]) : [];
  }
  if (sub === "merge") {
    if (named.length) return geoTargets(named);
    return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
  }
  if (/^(?:split|random)$/.test(sub)) {
    if (named.length) return geoTargets(named);
    return sub === "random" && scan.operands.length === 1 ? geoTargets([scan.operands[0]]) : [];
  }
  if (sub === "tindex") {
    if (rest[0] === "create") {
      const inner = geoScan(rest.slice(1), takes);
      return geoTargets([inner.operands[0]]);
    }
    if (rest[0] === "merge") return geoTargets(geoNamed(scan, "filespec"));
    return [];
  }
  if (sub === "pipeline") {
    const out: (string | undefined)[] = [];
    for (const word of rest) {
      const match = /^--writers\.[a-z0-9_]+\.filename=(.+)$/i.exec(word);
      if (match) out.push(match[1]);
    }
    return geoTargets(out);
  }
  return [];
}

/** A LAStools tool: `-o` the file it writes, `-odir` the directory it fills, `-i` the cloud it reads. */
const lasWrites = (args: string[]) => {
  const takes: Record<string, number> = {
    i: 1, o: 1, odir: 1, olaz: 0, otxt: 0, oshp: 0, merged: 0, v: 0, quiet: 0, cores: 1, cpu64: 0,
    inside_circle: 3, inside_rectangle: 4, inside_tile: 3, inside: 4, keep_class: 1, drop_class: 1,
    keep_return: 1, drop_return: 1, step: 1, tile_size: 1, buffer: 1, ground: 0, nature: 0, city: 0,
    wilderness: 0, extra_fine: 0, fine: 0, coarse: 0, extra_coarse: 0, offset: 1, scale: 1, translate_xyz: 3,
    rotate_xyz: 3, thin_with_grid: 1, subsample: 1, grid: 1, elevation: 0, intensity: 0, rgb: 0,
  };
  const scan = geoScan(args, takes);
  return geoTargets([...geoNamed(scan, "o"), ...geoNamed(scan, "odir")]);
};

/** lasindex: the `.lax` beside each cloud it indexes, or the `-o` it names; `-append` rewrites the cloud. */
function lasindexWrites(args: string[]): string[] {
  const scan = geoScan(args, { i: 1, o: 1, append: 0, dont_reindex: 0, meta: 0, tile_size: 1, maximum: 1, v: 0 });
  const named = geoNamed(scan, "o");
  if (named.length) return geoTargets(named);
  const inputs = [...geoNamed(scan, "i"), ...scan.operands];
  if (scan.flags.has("append")) return geoTargets(inputs);
  return geoTargets(inputs.map((input) => `${geoStem(input)}.lax`));
}

/** osmium: a writing subcommand's `-o`/`--output` (an extract's `-d` directory too); without one it prints. */
function osmiumWrites(args: string[]): string[] {
  const [sub, rest] = geoSub(args, { verbose: 0, quiet: 0, progress: 0 });
  if (!/^(?:cat|merge|extract|tags-filter|renumber|sort|apply-changes|derive-changes|export|time-filter|add-locations-to-ways|getid|getparents|getchildren)$/.test(sub)) return [];
  const takes: Record<string, number> = {
    o: 1, output: 1, f: 1, "output-format": 1, F: 1, "input-format": 1, b: 1, bbox: 1, p: 1, polygon: 1,
    c: 1, config: 1, d: 1, directory: 1, s: 1, strategy: 1, t: 1, "output-header": 1, generator: 1,
    overwrite: 0, O: 0, r: 0, "remove-tags": 0, "with-history": 0, "with-nwr": 0,
  };
  const scan = geoScan(rest, takes);
  const out = geoNamed(scan, "o", "output");
  if (sub === "extract") out.push(...geoNamed(scan, "d", "directory"));
  return geoTargets(out);
}

/** NCO: two operands write the last, one operand with `-O` rewrites it in place, `ncdump` prints. */
const ncoWrites = (args: string[]) => {
  const takes: Record<string, number> = {
    v: 1, d: 1, a: 1, s: 1, S: 1, L: 1, p: 1, n: 1, w: 1, y: 1, t: 1, o: 1, x: 0, O: 0, h: 0, "4": 0,
    "3": 0, "5": 0, "7": 0, overwrite: 0, append: 0, variable: 1, dimension: 1, attribute: 1, script: 1,
    "script-file": 1, operation: 1, threads: 1, deflate: 1, history: 0, "no-history": 0, quiet: 0,
  };
  const scan = geoScan(args, takes);
  if (scan.operands.length >= 2) return geoTargets([scan.operands.at(-1)]);
  if (scan.operands.length === 1 && (scan.flags.has("O") || scan.flags.has("overwrite"))) {
    return geoTargets([scan.operands[0]]);
  }
  return [];
};

/** CloudCompare: `-SAVE_CLOUDS FILE <file>` (and meshes/polylines) writes; `-O` only opens the cloud it reads. */
function cloudCompareWrites(args: string[]): string[] {
  const out: (string | undefined)[] = [];
  for (let at = 0; at < args.length; at++) {
    if (/^-SAVE_(?:CLOUDS|MESHES|POLYLINES)$/i.test(args[at]!) && /^FILE$/i.test(args[at + 1] ?? "")) {
      out.push(args[at + 2]);
    }
  }
  return geoTargets(out);
}

const GEO_NAMED = geoNamedOutput;

/**
 * The geospatial tools whose file writes the guard counts, by the name the command runs under: GDAL/OGR raster
 * and vector conversion, the `gdal` program and its pipeline, rasterio's `rio`, QGIS/GRASS/SAGA/Whitebox
 * processing, GMT figures and grids, PDAL and LAStools point clouds, Entwine and Potree tiles, vector tiles and
 * OpenStreetMap extracts, Orfeo and SNAP remote sensing, MapServer and Mapnik rendering, PROJ data sync, and the
 * netCDF/HDF5 containers geospatial rasters live in. A null-prototype table, so `constructor` is no tool. A
 * dataset a command reads is never the file it writes: ogr2ogr's destination comes first, a `-t_srs` names a
 * projection and a `-f` a format, and an info, viewer or stdout printer writes nothing here.
 */
const GEO_TOOLS: Record<string, (args: string[]) => string[]> = Object.assign(Object.create(null), {
  // GDAL raster utilities: source first, destination last
  gdal_translate: geoLastOperand({ ...GDAL_COMMON, unscale: 0, strict: 0, a_ullr: 4, colorinterp: 1, stats: 0, approx_stats: 0 }),
  gdalwarp: geoLastOperand({ ...GDAL_COMMON, refine_gcps: 1, te_srs: 1, "xscale": 1, "yscale": 1, sshift: 1, allow_projection_difference: 0, "overwrite": 0 }),
  gdal_rasterize: geoLastOperand({ ...GDAL_COMMON, a: 1, burn: 1, add: 0, l: 1, where: 1, sql: 1, at: 0, i: 0, "3d": 0 }),
  gdal_contour: geoLastOperand({ ...GDAL_COMMON, a: 1, i: 1, off: 1, fl: 1, e: 0, p: 0, amin: 1, amax: 1, nln: 1, "3d": 0 }),
  gdal_grid: geoLastOperand({ ...GDAL_COMMON, zfield: 1, a: 1, txe: 2, tye: 2, "a_srs": 1 }),
  gdal_proximity: geoLastOperand({ ...GDAL_COMMON, values: 1, distunits: 1, maxdist: 1, nodata: 1, "fixed-buff-val": 1, use_input_nodata: 0 }),
  gdal_sieve: geoLastOperand({ ...GDAL_COMMON, st: 1, "4": 0 }),
  gdal_fillnodata: (args: string[]) => {
    const scan = geoScan(args, { md: 1, si: 1, o: 1, mask: 1, interp: 1, b: 1, of: 1, co: 1, q: 0, nomask: 0, config: 2 });
    return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)])
      : geoTargets([scan.operands[0]]);
  },
  gdaldem: (args: string[]) => {
    const scan = geoScan(args, { ...GDAL_COMMON, s: 1, z: 1, az: 1, alt: 1, alg: 1, combined: 0, multidirectional: 0, compute_edges: 0 });
    return scan.operands.length >= 3 ? geoTargets([scan.operands.at(-1)]) : [];
  },
  gdal_polygonize: (args: string[]) => {
    const scan = geoScan(args, { mask: 1, b: 1, f: 1, co: 1, lco: 1, q: 0, "8": 0, config: 2, oo: 1 });
    return scan.operands.length >= 2 ? geoTargets([scan.operands[1]]) : [];
  },
  gdal_calc: gdalCalcWrites,
  gdal_merge: GEO_NAMED({ o: 1, of: 1, co: 1, ps: 2, ul_lr: 4, init: 1, n: 1, a_nodata: 1, ot: 1, pct: 0, separate: 0, v: 0, q: 0, createonly: 0, tap: 0, config: 2 }, ["o"]),
  gdal2tiles: gdal2tilesWrites,
  gdal2xyz: (args: string[]) => {
    const scan = geoScan(args, { skip: 1, csv: 0, srcwin: 4, band: 1, config: 2 });
    return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
  },
  gdal_create: (args: string[]) => {
    const scan = geoScan(args, { ...GDAL_COMMON, bands: 1, "a_srs": 1 });
    return geoTargets([scan.operands.at(-1)]);
  },
  gdaladdo: gdaladdoWrites,
  gdal_edit: (args: string[]) => {
    const scan = geoScan(args, { ...GDAL_COMMON, unsetnodata: 0, ro: 0, "a_ullr": 4 });
    return scan.flags.has("ro") ? [] : geoTargets([scan.operands[0]]);
  },
  gdalinfo: gdalinfoWrites,
  gdalmanage: (args: string[]) => {
    const [sub, rest] = geoSub(args, { f: 1, r: 0, config: 2 });
    if (sub !== "copy" && sub !== "rename") return [];
    const scan = geoScan(rest, { f: 1, r: 0, config: 2 });
    return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
  },
  gdaltransform: () => [],
  gdalsrsinfo: () => [],
  gdalcompare: () => [],
  listgeo: (args: string[]) => {
    const scan = geoScan(args, { tfw: 0, no_norm: 0, proj4: 0, dumpppm: 1 });
    if (!scan.flags.has("tfw")) return [];
    const input = scan.operands[0];
    return input === undefined ? [] : geoTargets([`${geoStem(input)}.tfw`]);
  },
  geotifcp: geoLastOperand({ g: 1, "4": 0 }),
  // OGR vector utilities: destination first, source second
  ogr2ogr: geoFirstOperand({
    ...GDAL_COMMON, sql: 1, where: 1, select: 1, nln: 1, nlt: 1, clipsrc: 1, clipdst: 1, spat: 4, gt: 1,
    segmentize: 1, simplify: 1, zfield: 1, ct: 1, a_coord_epoch: 1, s_coord_epoch: 1, t_coord_epoch: 1,
    preserve_fid: 0, append: 0, update: 0, skipfailures: 0, makevalid: 0, wrapdateline: 0, datelineoffset: 1,
    fieldType: 1, unsetFid: 0, fid: 1, limit: 1, offset: 1, dim: 1, explodecollections: 0, fieldmap: 1,
    addfields: 0, relaxedFieldNameMatch: 0, forceNullable: 1, unsetFieldWidth: 0, unsetDefault: 0,
    resolveDomains: 0, noNativeData: 0, splitlistfields: 0, maxsubfields: 1, xyRes: 1, zRes: 1, mRes: 1,
    to: 1, l: 1, ds_transaction: 0, transaction: 0,
  }),
  ogrtindex: geoFirstOperand({ ...GDAL_COMMON, lyr_name: 1, t_srs: 1, accept_different_schemas: 0, skipfailures: 0 }),
  ogrinfo: () => [],
  ogrlineref: () => [],
  // the gdal program, rasterio and Fiona
  gdal: gdalWrites,
  rio: rioWrites,
  fio: () => [],
  // processing frameworks: the output parameter is the file
  qgis_process: qgisWrites,
  grass: grassWrites,
  saga_cmd: GEO_NAMED({ OUTPUT: 1, OUT: 1, RESULT: 1 }, ["OUTPUT", "OUT", "RESULT"]),
  whitebox_tools: GEO_NAMED({ run: 1, r: 1, input: 1, i: 1, output: 1, o: 1, wd: 1, "working-dir": 1, compress_rasters: 1, verbose: 0 }, ["output", "o"]),
  whitebox: GEO_NAMED({ run: 1, r: 1, input: 1, i: 1, output: 1, o: 1, wd: 1, "working-dir": 1, verbose: 0 }, ["output", "o"]),
  gmt: gmtWrites,
  // point clouds
  pdal: pdalWrites,
  lasindex: lasindexWrites,
  lasinfo: () => [],
  lasview: () => [],
  las2las: lasWrites,
  las2txt: lasWrites,
  txt2las: lasWrites,
  laszip: lasWrites,
  lasground: lasWrites,
  lasclassify: lasWrites,
  lasheight: lasWrites,
  lascolor: lasWrites,
  lasclip: lasWrites,
  lasmerge: lasWrites,
  lassort: lasWrites,
  lasthin: lasWrites,
  lasgrid: lasWrites,
  las2dem: lasWrites,
  las2iso: lasWrites,
  lasboundary: lasWrites,
  lascanopy: lasWrites,
  lascontrol: lasWrites,
  lascopy: lasWrites,
  lasdatum: lasWrites,
  lasduplicate: lasWrites,
  laslayers: lasWrites,
  lasnoise: lasWrites,
  lasoptimize: lasWrites,
  lasoverage: lasWrites,
  lasoverlap: lasWrites,
  lasprecision: lasWrites,
  lasprobe: lasWrites,
  laspublish: lasWrites,
  lasreturn: lasWrites,
  lassplit: lasWrites,
  lastile: lasWrites,
  lastrack: lasWrites,
  lasvalidate: lasWrites,
  lasvoxel: lasWrites,
  las2shp: lasWrites,
  lascopcindex: lasWrites,
  blast2dem: lasWrites,
  blast2iso: lasWrites,
  entwine: (args: string[]) => {
    const [sub, rest] = geoSub(args, {});
    if (sub !== "build" && sub !== "merge") return [];
    const scan = geoScan(rest, { i: 1, input: 1, o: 1, output: 1, tmp: 1, threads: 1, reprojection: 1, config: 1, force: 0, subset: 1, stats: 0 });
    return geoTargets(geoNamed(scan, "o", "output"));
  },
  potreeconverter: GEO_NAMED({ o: 1, outdir: 1, "output-dir": 1, encoding: 1, chunkMethod: 1, attributes: 1, material: 1, overwrite: 0, "generate-page": 1 }, ["o", "outdir", "output-dir"]),
  cloudcompare: cloudCompareWrites,
  // vector tiles and OpenStreetMap
  tippecanoe: GEO_NAMED({ o: 1, output: 1, e: 1, "output-to-directory": 1, z: 1, Z: 1, l: 1, layer: 1, n: 1, name: 1, A: 1, attribution: 1, s: 1, x: 1, exclude: 1, y: 1, include: 1, f: 0, force: 0, q: 0, quiet: 0, "minimum-zoom": 1, "maximum-zoom": 1, "base-zoom": 1, "simplification": 1 }, ["o", "output", "e", "output-to-directory"]),
  "tile-join": GEO_NAMED({ o: 1, e: 1, "output-to-directory": 1, f: 0, force: 0, pg: 0, pk: 0, q: 0 }, ["o", "e", "output-to-directory"]),
  tilemaker: GEO_NAMED({ output: 1, config: 1, process: 1, input: 1, store: 1, tmpdir: 1, threads: 1, verbose: 0, compact: 0 }, ["output"]),
  planetiler: GEO_NAMED({ output: 1, "osm-path": 1, "osm-url": 1, bounds: 1, area: 1, "only-layers": 1, "exclude-layers": 1, maxzoom: 1, minzoom: 1, tmpdir: 1, "data-dir": 1, "sources-dir": 1, "download-dir": 1, download: 0, force: 0, storage: 1, "nodemap-type": 1 }, ["output"]),
  "mb-util": geoLastOperand({ image_format: 1, scheme: 1, grid_callback: 1, do_compression: 0, silent: 0 }),
  mbutil: geoLastOperand({ image_format: 1, scheme: 1, grid_callback: 1, do_compression: 0, silent: 0 }),
  pmtiles: (args: string[]) => {
    const [sub, rest] = geoSub(args, {});
    const scan = geoScan(rest, { bbox: 1, minzoom: 1, maxzoom: 1, "download-threads": 1, bucket: 1, quiet: 0 });
    if (sub === "convert" || sub === "extract") {
      return scan.operands.length >= 2 ? geoTargets([scan.operands.at(-1)]) : [];
    }
    if (sub === "cluster") return geoTargets([scan.operands[0]]);
    return [];
  },
  osmium: osmiumWrites,
  mapshaper: (args: string[]) => {
    const scan = geoScan(args, { i: 1, input: 1, o: 1, output: 1, format: 1, verbose: 0, quiet: 0 });
    return geoTargets(geoNamed(scan, "o", "output").filter((value) => !value.includes("=")));
  },
  imposm: GEO_NAMED({ mapping: 1, read: 1, connection: 1, cachedir: 1, diffdir: 1, config: 1, srid: 1, limitto: 1, "expiretiles-dir": 1, write: 0, deployproduction: 0, overwritecache: 0, optimize: 0, quiet: 0 }, ["cachedir", "diffdir", "expiretiles-dir"]),
  osm2pgsql: () => [],
  // remote sensing
  gpt: (args: string[]) => {
    const scan = geoScan(args, { t: 1, c: 1, e: 0, q: 0, x: 0, progress: 0 });
    const graph = scan.operands.some((word) => /\.xml$/i.test(word))
      || args.some((word) => /^-S/.test(word));
    return graph ? geoTargets(geoNamed(scan, "t")) : [];
  },
  // rendering and databases
  shp2img: GEO_NAMED({ m: 1, map: 1, o: 1, output: 1, i: 1, e: 4, extent: 4, s: 1, size: 2 }, ["o", "output"]),
  legend: (args: string[]) => {
    const scan = geoScan(args, { m: 1, map: 1, o: 1, output: 1, i: 1 });
    return geoNamed(scan, "m", "map").length ? geoTargets(geoNamed(scan, "o", "output")) : [];
  },
  scalebar: (args: string[]) => {
    const scan = geoScan(args, { m: 1, map: 1, o: 1, output: 1, i: 1 });
    return geoNamed(scan, "m", "map").length ? geoTargets(geoNamed(scan, "o", "output")) : [];
  },
  nik2img: GEO_NAMED({ m: 1, map: 1, o: 1, output: 1, d: 2, z: 1, c: 2, s: 1, scale: 1 }, ["o", "output"]),
  pgsql2shp: GEO_NAMED({ f: 1, h: 1, p: 1, u: 1, P: 1, g: 1, b: 0, r: 0, k: 0 }, ["f"]),
  shp2pgsql: () => [],
  raster2pgsql: () => [],
  spatialite: (args: string[]) => {
    if (args[0] === undefined || args[0].startsWith("-") || args[1] === undefined || args[1].startsWith("-")) return [];
    return geoTargets([args[0]]);
  },
  // PROJ: coordinate printers stay silent, the data sync writes where it is told
  projsync: (args: string[]) => {
    const scan = geoScan(args, { "target-directory": 1, "source-id": 1, "spatial-test": 1, "list-files": 0, quiet: 0, verbose: 0, force: 0, all: 0 });
    if (scan.flags.has("list-files")) return [];
    return geoTargets(geoNamed(scan, "target-directory"));
  },
  projinfo: () => [],
  cs2cs: () => [],
  cct: () => [],
  gie: () => [],
  // netCDF and HDF5 containers
  ncks: ncoWrites,
  ncap2: ncoWrites,
  ncrename: ncoWrites,
  ncatted: ncoWrites,
  ncwa: ncoWrites,
  ncrcat: ncoWrites,
  ncecat: ncoWrites,
  ncflint: ncoWrites,
  ncdiff: ncoWrites,
  ncpdq: ncoWrites,
  ncbo: ncoWrites,
  nces: ncoWrites,
  ncge: ncoWrites,
  nclimo: ncoWrites,
  ncremap: ncoWrites,
  ncgen: GEO_NAMED({ o: 1, b: 0, k: 1, l: 1, x: 0, V: 1 }, ["o"]),
  ncgen3: GEO_NAMED({ o: 1, b: 0, k: 1, l: 1, x: 0 }, ["o"]),
  ncdump: () => [],
  h5repack: geoLastOperand({ f: 1, l: 1, m: 1, t: 1, s: 1, v: 0, n: 0, "layout": 1, "filter": 1 }),
  h5copy: GEO_NAMED({ i: 1, o: 1, s: 1, d: 1, f: 1, p: 0, v: 0 }, ["o"]),
  h5import: GEO_NAMED({ c: 1, o: 1, outfile: 1 }, ["o", "outfile"]),
  h5jam: GEO_NAMED({ i: 1, o: 1, u: 1, clobber: 0 }, ["o"]),
  h5unjam: GEO_NAMED({ i: 1, o: 1, u: 1, delete: 0 }, ["o"]),
  h5dump: () => [],
  h5diff: () => [],
  h5ls: () => [],
});

/**
 * The file a geospatial tool writes in one segment, if it is one: a dry run, help and version write nothing, a
 * delegating runner's own error file counts, an Orfeo `otbcli_<application>` writes its `-out`, and a build
 * suffix (`gdal_calc.py`, `lasindex64`, `ogr2ogr.exe`) is the tool itself.
 */
function geoWrites(words: string[]): string[] {
  const { words: command, extra } = geoCommand(words);
  const [rawVerb, ...args] = command;
  if (rawVerb === undefined) return geoTargets(extra);
  let verb = rawVerb.toLowerCase();
  for (;;) {
    const stripped = verb.replace(/\.(?:exe|py|sh|bat|cmd)$/, "");
    if (stripped === verb) break;
    verb = stripped;
  }
  if (/^las/.test(verb)) verb = verb.replace(/64$/, "");
  if (geoAsking(args) || geoDry(args)) return geoTargets(extra);
  if (verb.startsWith("otbcli_")) {
    const scan = geoScan(args, { il: 1, in: 1, out: 1, exp: 1, ram: 1, progress: 1, "io.out": 1 });
    return geoTargets([...extra, ...geoNamed(scan, "out", "io.out")]);
  }
  const tool = Object.hasOwn(GEO_TOOLS, verb) ? GEO_TOOLS[verb] : undefined;
  return geoTargets([...extra, ...(tool === undefined ? [] : tool(args))]);
}

/** The files a shell command line writes: redirect targets, the operands of `tee`, `sed -i` and `perl -i`, and the file a geospatial tool writes, each resolved where it runs. */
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
