// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { sha256Of, textBytes, utf8Text } from "./bytes.ts";

const oid = /^[a-f0-9]{40}$/u;
const mergeGitVersion = "git version 2.56.0";

export interface ResolvedCommit {
  readonly sha: string;
  readonly parents: ReadonlyArray<{ readonly sha: string }>;
}

export interface Relocation {
  readonly sourceParent: string;
  readonly sourcePath: string;
  readonly path: string;
  readonly blobSha: string;
  readonly headSha: string;
  readonly sourceCommitShas: ReadonlyArray<string>;
}

export interface Automatic {
  readonly kind?: "automatic";
  readonly commitSha: string;
  readonly parents: ReadonlyArray<string>;
  readonly gitVersion: string;
  readonly automaticTree: string;
  readonly resolvedTree: string;
  readonly hadConflicts: boolean;
  readonly patch: string;
  readonly patchSha256: string;
  readonly paths: ReadonlyArray<string>;
  readonly automaticRelocations?: ReadonlyArray<Relocation>;
}

export interface Snapshot {
  readonly mode: string;
  readonly blobSha: string;
}

export interface CombinedParent {
  readonly kind: "combined-parent-delta";
  readonly commitSha: string;
  readonly parents: ReadonlyArray<string>;
  readonly parentTrees: ReadonlyArray<string>;
  readonly gitVersion: string;
  readonly resolvedTree: string;
  readonly patch: string;
  readonly patchSha256: string;
  readonly paths: ReadonlyArray<string>;
  readonly files: ReadonlyArray<{ readonly path: string; readonly parents: ReadonlyArray<Snapshot>; readonly result: Snapshot }>;
}

export type Resolution = Automatic | CombinedParent;

export interface LineCount {
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
}

/** @throws {never} */
export function mergeResolutionMatches(resolution: Resolution, commit: ResolvedCommit): boolean {
  if (resolution.kind === "combined-parent-delta") return combinedParentLineCounts(resolution, commit) !== null;
  return (
    commit.parents.length === 2 &&
    resolution.commitSha === commit.sha &&
    resolution.parents.length === 2 &&
    resolution.parents.every((parent, index) => parent === commit.parents[index]?.sha) &&
    oid.test(resolution.automaticTree) &&
    oid.test(resolution.resolvedTree) &&
    resolution.gitVersion.startsWith("git version ") &&
    typeof resolution.hadConflicts === "boolean" &&
    /^[a-f0-9]{64}$/u.test(resolution.patchSha256) &&
    new Set(resolution.paths).size === resolution.paths.length &&
    resolution.paths.every((path) => path.length > 0 && !path.includes("\0")) &&
    (resolution.automaticRelocations ?? []).every(
      (move) =>
        resolution.parents.includes(move.sourceParent) &&
        move.sourcePath.length > 0 &&
        move.path.length > 0 &&
        !move.sourcePath.includes("\0") &&
        !move.path.includes("\0") &&
        move.sourcePath !== move.path &&
        oid.test(move.blobSha) &&
        oid.test(move.headSha) &&
        move.sourceCommitShas.length > 0 &&
        new Set(move.sourceCommitShas).size === move.sourceCommitShas.length &&
        move.sourceCommitShas.every((value) => oid.test(value)),
    ) &&
    (resolution.paths.length === 0) === (resolution.patch.length === 0) &&
    (resolution.paths.length === 0) === (resolution.automaticTree === resolution.resolvedTree)
  );
}

const cEscapeByte: Readonly<Record<string, number>> = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11 };

/** @throws {never} */
export function decodeGitQuotedPath(value: string): string | null {
  if (!value.startsWith('"')) return value;
  if (value.length < 2 || !value.endsWith('"')) return null;
  const bytes: number[] = [];
  let i = 1;
  while (i < value.length - 1) {
    const code = value.charCodeAt(i);
    if (code === 92) {
      if (i + 1 >= value.length - 1) return null;
      const next = value.charCodeAt(i + 1);
      if (next === 34 || next === 92) {
        bytes.push(next);
        i += 2;
        continue;
      }
      const escaped = cEscapeByte[String.fromCharCode(next)];
      if (escaped !== undefined) {
        bytes.push(escaped);
        i += 2;
        continue;
      }
      if (next >= 48 && next <= 55) {
        let digits = 0;
        let byte = 0;
        while (digits < 3 && i + 1 + digits < value.length - 1) {
          const digit = value.charCodeAt(i + 1 + digits);
          if (digit < 48 || digit > 55) break;
          byte = byte * 8 + (digit - 48);
          digits += 1;
        }
        if (digits === 0 || byte > 255) return null;
        bytes.push(byte);
        i += 1 + digits;
        continue;
      }
      return null;
    }
    if (code === 34 || code < 32 || code > 126) return null;
    bytes.push(code);
    i += 1;
  }
  return utf8Text(new Uint8Array(bytes)) ?? null;
}

const cEscapeName: Readonly<Record<number, string>> = { 7: "a", 8: "b", 12: "f", 10: "n", 13: "r", 9: "t", 11: "v" };

/** @throws {never} */
function gitQuotedPath(path: string): string {
  const bytes = textBytes(path);
  let quoted = false;
  for (const byte of bytes) {
    if (byte < 32 || byte === 34 || byte === 92 || byte === 127 || byte >= 128) {
      quoted = true;
      break;
    }
  }
  if (!quoted) return path;
  let out = '"';
  for (const byte of bytes) {
    if (byte === 34) out += '\\"';
    else if (byte === 92) out += "\\\\";
    else if (cEscapeName[byte] !== undefined) out += `\\${cEscapeName[byte]}`;
    else if (byte < 32 || byte === 127 || byte >= 128) out += `\\${byte.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(byte);
  }
  return `${out}"`;
}

function headerPath(line: string | undefined, marker: "---" | "+++", side: "a" | "b", tabbed: boolean): string | null {
  if (line === undefined || !line.startsWith(`${marker} `)) return null;
  const rest = line.slice(4);
  if (rest === "/dev/null") return rest;
  const hasTab = rest.endsWith("\t");
  const bare = hasTab ? rest.slice(0, -1) : rest;
  const decoded = decodeGitQuotedPath(bare);
  if (decoded === null || !decoded.startsWith(`${side}/`)) return null;
  const path = decoded.slice(2);
  if (gitQuotedPath(decoded) !== bare) return null;
  if (tabbed ? hasTab !== path.includes(" ") : hasTab) return null;
  return path;
}

function exactPath(value: string | undefined, path: string): boolean {
  if (value === undefined) return false;
  const decoded = decodeGitQuotedPath(value);
  return decoded === path && gitQuotedPath(decoded) === value;
}

const fileModes: ReadonlyArray<string> = ["100644", "100755", "120000", "160000"];
const emptyBlob = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391";

// A binary change, a mode-only change, and an empty file added or deleted are
// the sections git emits without ---/+++ headers or hunks; each counts zero
// lines rather than refusing the whole resolution patch.
function zeroLineSection(lines: ReadonlyArray<string>, resolution: Automatic, counted: ReadonlyArray<LineCount>): LineCount | null {
  const path = resolution.paths.find(
    (candidate) =>
      !counted.some((file) => file.path === candidate) &&
      lines[0] === `${gitQuotedPath(`a/${candidate}`)} ${gitQuotedPath(`b/${candidate}`)}`,
  );
  if (path === undefined) return null;
  let cursor = 1;
  let modeChange = false;
  let added = false;
  let deleted = false;
  const modeLine = (prefix: string): string | null => {
    const line = lines[cursor] ?? "";
    if (!line.startsWith(`${prefix} `)) return null;
    const mode = line.slice(prefix.length + 1);
    if (!fileModes.includes(mode)) return null;
    cursor++;
    return mode;
  };
  if ((lines[cursor] ?? "").startsWith("old mode ")) {
    const oldMode = modeLine("old mode");
    const newMode = oldMode === null ? null : modeLine("new mode");
    if (oldMode === null || newMode === null || oldMode === newMode) return null;
    modeChange = true;
  } else if ((lines[cursor] ?? "").startsWith("new file mode ")) {
    if (modeLine("new file mode") === null) return null;
    added = true;
  } else if ((lines[cursor] ?? "").startsWith("deleted file mode ")) {
    if (modeLine("deleted file mode") === null) return null;
    deleted = true;
  }
  let index: RegExpExecArray | null = null;
  if ((lines[cursor] ?? "").startsWith("index ")) {
    index = /^index ([a-f0-9]{7,40})\.\.([a-f0-9]{7,40})(?: (100644|100755|120000|160000))?$/u.exec(lines[cursor] ?? "");
    if (index === null) return null;
    cursor++;
  }
  const rest = lines.slice(cursor);
  while (rest.length > 0 && rest[rest.length - 1] === "") rest.pop();
  if (rest.length === 0) {
    if (modeChange && index === null) return { path, additions: 0, deletions: 0 };
    if ((added || deleted) && index !== null) {
      const [before, after] = [index[1] ?? "", index[2] ?? ""];
      const emptySide = added ? after : before;
      const absentSide = added ? before : after;
      if (/^0+$/u.test(absentSide) && emptyBlob.startsWith(emptySide)) return { path, additions: 0, deletions: 0 };
    }
    return null;
  }
  if (index === null) return null;
  if (rest.length === 1 && rest[0] === `Binary files ${gitQuotedPath(`a/${path}`)} and ${gitQuotedPath(`b/${path}`)} differ`)
    return { path, additions: 0, deletions: 0 };
  if (rest[0] !== "GIT binary patch") return null;
  let blocks = 0;
  for (const line of rest.slice(1)) {
    if (line === "") continue;
    if (/^(?:literal|delta) \d+$/u.test(line)) {
      blocks++;
      continue;
    }
    if (blocks === 0 || !/^[!-~]+$/u.test(line)) return null;
  }
  return blocks > 0 ? { path, additions: 0, deletions: 0 } : null;
}

function automaticSection(section: string, resolution: Automatic, counted: ReadonlyArray<LineCount>): LineCount | null {
  const lines = section.split("\n");
  if (!lines.some((line) => line.startsWith("--- ")) && !lines.some((line) => line.startsWith("+++ ")))
    return zeroLineSection(lines, resolution, counted);
  const oldPath = headerPath(lines.find((line) => line.startsWith("--- ")), "---", "a", true);
  const newPath = headerPath(lines.find((line) => line.startsWith("+++ ")), "+++", "b", true);
  const path = newPath === "/dev/null" ? oldPath : newPath;
  if (
    !path ||
    !oldPath ||
    !newPath ||
    (oldPath !== "/dev/null" && newPath !== "/dev/null" && oldPath !== newPath) ||
    !resolution.paths.includes(path) ||
    counted.some((file) => file.path === path)
  )
    return null;
  let additions = 0;
  let deletions = 0;
  let oldRemaining = 0;
  let newRemaining = 0;
  let oldEnd = 0;
  let newEnd = 0;
  let hunks = 0;
  for (const line of lines.slice(1)) {
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?:.*)$/u.exec(line);
    if (hunk) {
      if (oldRemaining || newRemaining) return null;
      const oldStart = Number(hunk[1]);
      oldRemaining = Number(hunk[2] ?? 1);
      const newStart = Number(hunk[3]);
      newRemaining = Number(hunk[4] ?? 1);
      if (
        !Number.isSafeInteger(oldStart) ||
        !Number.isSafeInteger(newStart) ||
        !Number.isSafeInteger(oldStart + oldRemaining) ||
        !Number.isSafeInteger(newStart + newRemaining) ||
        (oldRemaining > 0 && oldStart < 1) ||
        (newRemaining > 0 && newStart < 1) ||
        oldStart < oldEnd ||
        newStart < newEnd ||
        !Number.isSafeInteger(oldRemaining) ||
        !Number.isSafeInteger(newRemaining) ||
        (oldPath === "/dev/null" && oldRemaining !== 0) ||
        (newPath === "/dev/null" && newRemaining !== 0)
      )
        return null;
      oldEnd = oldStart + oldRemaining;
      newEnd = newStart + newRemaining;
      hunks++;
      continue;
    }
    if (!hunks || line === "\\ No newline at end of file") continue;
    if (line === "" && oldRemaining === 0 && newRemaining === 0) continue;
    if (line.startsWith("+")) {
      additions++;
      newRemaining--;
    } else if (line.startsWith("-")) {
      deletions++;
      oldRemaining--;
    } else if (line.startsWith(" ")) {
      oldRemaining--;
      newRemaining--;
    } else return null;
    if (oldRemaining < 0 || newRemaining < 0) return null;
  }
  if (!hunks || oldRemaining || newRemaining || additions + deletions === 0) return null;
  return { path, additions, deletions };
}

/** @throws {never} */
export function mergeResolutionLineCounts(resolution: Resolution, commit: ResolvedCommit): ReadonlyArray<LineCount> | null {
  if (resolution.kind === "combined-parent-delta") return combinedParentLineCounts(resolution, commit);
  if (!mergeResolutionMatches(resolution, commit) || resolution.gitVersion !== mergeGitVersion || sha256Of(resolution.patch) !== resolution.patchSha256) return null;
  if (resolution.paths.length === 0) return [];
  const sections = resolution.patch.split(/^diff --git /mu).slice(1);
  if (sections.length !== resolution.paths.length) return null;
  const files: LineCount[] = [];
  for (const section of sections) {
    const file = automaticSection(section, resolution, files);
    if (file === null) return null;
    files.push(file);
  }
  return files;
}

interface Range {
  readonly start: number;
  readonly count: number;
}

function combinedRanges(line: string, parents: number): Range[] | null {
  const marker = "@".repeat(parents + 1);
  if (!line.startsWith(`${marker} `)) return null;
  const close = line.indexOf(` ${marker}`, marker.length);
  if (close < 0) return null;
  const fields = line.slice(marker.length + 1, close).split(" ");
  if (fields.length !== parents + 1) return null;
  const ranges: Range[] = [];
  for (const [index, field] of fields.entries()) {
    const match = (index < parents ? /^-(\d+)(?:,(\d+))?$/u : /^\+(\d+)(?:,(\d+))?$/u).exec(field);
    if (!match) return null;
    ranges.push({ start: Number(match[1]), count: Number(match[2] ?? 1) });
  }
  return ranges;
}

function combinedSection(section: string, file: CombinedParent["files"][number], path: string, parents: number): LineCount | null {
  const lines = section.split("\n");
  if (
    !path ||
    path.includes("\0") ||
    file.path !== path ||
    !exactPath(lines[0], path) ||
    file.parents.length !== parents ||
    [...file.parents, file.result].some((entry) => !["100644", "100755"].includes(entry.mode) || !oid.test(entry.blobSha))
  )
    return null;
  let cursor = 1;
  if (lines[cursor++] !== `index ${file.parents.map((parent) => parent.blobSha).join(",")}..${file.result.blobSha}`) return null;
  if (lines[cursor]?.startsWith("mode ")) {
    if (lines[cursor++] !== `mode ${file.parents.map((parent) => parent.mode).join(",")}..${file.result.mode}`) return null;
  } else if (file.parents.some((parent) => parent.mode !== file.result.mode)) return null;
  for (let index = 0; index < parents; index++) if (headerPath(lines[cursor++], "---", "a", false) !== path) return null;
  if (headerPath(lines[cursor++], "+++", "b", false) !== path) return null;
  let remaining: number[] = [];
  let hunks = 0;
  let additions = 0;
  let deletions = 0;
  let ends = Array.from({ length: parents + 1 }, () => 0);
  for (; cursor < lines.length; cursor++) {
    const line = lines[cursor] ?? "";
    if (line.startsWith(`${"@".repeat(parents + 1)} `)) {
      if (remaining.some((value) => value !== 0)) return null;
      const ranges = combinedRanges(line, parents);
      if (
        ranges === null ||
        ranges.some(
          (range, index) =>
            !Number.isSafeInteger(range.start) ||
            !Number.isSafeInteger(range.count) ||
            range.start < 0 ||
            range.count < 0 ||
            (range.count > 0 && range.start < 1) ||
            range.start < (ends[index] ?? 0) ||
            !Number.isSafeInteger(range.start + range.count),
        )
      )
        return null;
      ends = ranges.map((range) => range.start + range.count);
      remaining = ranges.map((range) => range.count);
      hunks++;
      continue;
    }
    if (line === "" && remaining.every((value) => value === 0)) continue;
    if (line === "\\ No newline at end of file") continue;
    if (!hunks || line.length < parents) return null;
    const prefix = line.slice(0, parents);
    if (!/^[ +-]+$/u.test(prefix) || (prefix.includes("+") && prefix.includes("-"))) return null;
    const removed = prefix.includes("-");
    for (let index = 0; index < parents; index++) if (removed ? prefix[index] === "-" : prefix[index] !== "+") remaining[index]--;
    if (!removed) remaining[parents]--;
    if (remaining.some((value) => value < 0)) return null;
    if (prefix === "+".repeat(parents)) additions++;
    if (prefix === "-".repeat(parents)) deletions++;
  }
  if (!hunks || remaining.some((value) => value !== 0) || additions + deletions === 0) return null;
  return { path, additions, deletions };
}

function combinedParentLineCounts(resolution: CombinedParent, commit: ResolvedCommit): ReadonlyArray<LineCount> | null {
  const parents = commit.parents.length;
  if (
    parents < 3 ||
    resolution.commitSha !== commit.sha ||
    resolution.parents.length !== parents ||
    new Set(resolution.parents).size !== parents ||
    resolution.parents.some((parent, index) => !oid.test(parent) || parent !== commit.parents[index]?.sha) ||
    resolution.parentTrees.length !== parents ||
    resolution.parentTrees.some((tree) => !oid.test(tree)) ||
    !oid.test(resolution.resolvedTree) ||
    resolution.gitVersion !== mergeGitVersion ||
    sha256Of(resolution.patch) !== resolution.patchSha256 ||
    (resolution.patch.length > 0 && !resolution.patch.endsWith("\n")) ||
    new Set(resolution.paths).size !== resolution.paths.length ||
    resolution.files.length !== resolution.paths.length
  )
    return null;
  const sections = resolution.patch.split(/^diff --combined /mu).slice(1);
  if (sections.length !== resolution.paths.length || (resolution.paths.length === 0) !== (resolution.patch.length === 0)) return null;
  const counts: LineCount[] = [];
  for (const [index, section] of sections.entries()) {
    const file = resolution.files[index];
    const path = resolution.paths[index];
    const count = file === undefined || path === undefined ? null : combinedSection(section, file, path, parents);
    if (count === null) return null;
    counts.push(count);
  }
  return counts;
}
