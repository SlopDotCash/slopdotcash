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

function zeroLineSection(section: string, resolution: Automatic, counted: ReadonlyArray<LineCount>): LineCount | null {
  const lines = section.split("\n");
  const body = lines.at(-1) === "" ? lines.slice(0, -1) : lines;
  const path = resolution.paths.find(
    (candidate) =>
      !counted.some((file) => file.path === candidate) &&
      body[0] === `${gitQuotedPath(`a/${candidate}`)} ${gitQuotedPath(`b/${candidate}`)}`,
  );
  if (path === undefined) return null;
  const emptyBlob = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391";
  const isZeroOid = (value: string) => /^0+$/u.test(value);
  const isEmptyBlob = (value: string) => value.length >= 7 && emptyBlob.startsWith(value);
  let oldMode: string | undefined;
  let newMode: string | undefined;
  let fileMode: string | undefined;
  let indexOld: string | undefined;
  let indexNew: string | undefined;
  let indexMode: string | undefined;
  let binaryBlocks = 0;
  let i = 1;
  // Metadata, in the order git emits it, each line at most once.
  for (; i < body.length; i++) {
    const line = body[i] ?? "";
    const old = /^old mode (100644|100755|120000|160000)$/u.exec(line);
    const next = /^new mode (100644|100755|120000|160000)$/u.exec(line);
    const file = /^(new file mode|deleted file mode) (100644|100755|120000|160000)$/u.exec(line);
    const index = /^index ([0-9a-f]{7,40})\.\.([0-9a-f]{7,40})(?: (100644|100755|120000|160000))?$/u.exec(line);
    if (old && oldMode === undefined && newMode === undefined && fileMode === undefined && indexOld === undefined) oldMode = old[1];
    else if (next && oldMode !== undefined && newMode === undefined && fileMode === undefined && indexOld === undefined) newMode = next[1];
    else if (file && fileMode === undefined && oldMode === undefined && indexOld === undefined) fileMode = file[1];
    else if (index && indexOld === undefined && (oldMode === undefined || newMode !== undefined)) {
      indexOld = index[1];
      indexNew = index[2];
      indexMode = index[3];
    } else break;
  }
  if (body[i] === "GIT binary patch") {
    // A binary section is only the shape git emits: an index line naming
    // the two blobs, then one or two literal/delta blocks whose base85
    // lines each carry the byte count their leading letter encodes.
    if (indexOld === undefined || indexNew === undefined) return null;
    i++;
    while (i < body.length) {
      const header = /^(?:literal|delta) ([0-9]+)$/u.exec(body[i] ?? "");
      if (!header || !Number.isSafeInteger(Number(header[1]))) return null;
      binaryBlocks++;
      if (binaryBlocks > 2) return null;
      i++;
      let payloadLines = 0;
      while (i < body.length && body[i] !== "") {
        const line = body[i] ?? "";
        const lead = line.charCodeAt(0);
        const encoded = lead >= 65 && lead <= 90 ? lead - 64 : lead >= 97 && lead <= 122 ? lead - 70 : 0;
        if (encoded === 0 || line.length !== 1 + Math.ceil(encoded / 4) * 5 || !/^[0-9A-Za-z!#$%&()*+\-;<=>?@^_`{|}~]+$/u.test(line.slice(1))) return null;
        payloadLines++;
        i++;
      }
      if (payloadLines === 0) return null;
      if (body[i] === "") i++;
    }
  }
  if (i !== body.length) return null;
  if (oldMode !== undefined || newMode !== undefined) {
    // Mode-only: the mode must actually change, the blob must not, and
    // there is no binary payload or file creation/deletion.
    if (oldMode === undefined || newMode === undefined || oldMode === newMode) return null;
    if (fileMode !== undefined) return null;
    if (binaryBlocks > 0) {
      if (indexOld === undefined || indexNew === undefined || isZeroOid(indexOld) || isZeroOid(indexNew) || indexOld === indexNew) return null;
    } else if (indexOld !== undefined && (indexOld !== indexNew || isZeroOid(indexOld))) return null;
    return { path, additions: 0, deletions: 0 };
  }
  if (indexOld === undefined || indexNew === undefined) return null;
  if (fileMode !== undefined) {
    const created = fileMode === "new file mode";
    const [absent, present] = created ? [indexOld, indexNew] : [indexNew, indexOld];
    if (!isZeroOid(absent) || isZeroOid(present)) return null;
    // Without a binary payload the created/deleted file is the empty
    // blob; anything else would have hunks or a payload attesting it.
    if (binaryBlocks === 0 && !isEmptyBlob(present)) return null;
    return { path, additions: 0, deletions: 0 };
  }
  if (binaryBlocks === 0) return null;
  if (isZeroOid(indexOld) || isZeroOid(indexNew) || indexOld === indexNew || indexMode === undefined) return null;
  return { path, additions: 0, deletions: 0 };
}

function automaticSection(section: string, resolution: Automatic, counted: ReadonlyArray<LineCount>): LineCount | null {
  const lines = section.split("\n");
  const oldPath = headerPath(lines.find((line) => line.startsWith("--- ")), "---", "a", true);
  const newPath = headerPath(lines.find((line) => line.startsWith("+++ ")), "+++", "b", true);
  if (oldPath === null && newPath === null) return zeroLineSection(section, resolution, counted);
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
