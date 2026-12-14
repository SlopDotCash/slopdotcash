// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { createHash } from "node:crypto";

export interface LineDiff {
  readonly additions: number;
  readonly deletions: number;
  readonly patch: string;
}

export interface DiffFileEntry {
  readonly sha: string | null;
  readonly filename: string;
  readonly previous_filename?: string;
  readonly status: "added" | "modified" | "removed" | "renamed";
  readonly additions: number;
  readonly deletions: number;
  readonly changes: number;
  readonly patch?: string;
}

export interface TreeChangedFile {
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
  readonly status: "added" | "modified" | "removed" | "renamed";
  readonly previousPath?: string;
  readonly patch?: string;
}

interface DiffOp {
  readonly kind: "=" | "-" | "+";
  readonly oldIndex: number;
  readonly newIndex: number;
  readonly line: string;
}

const patchContext = 3;
const myersMaxDistance = 2000;

function shaBlob(content: Uint8Array): string {
  return createHash("sha1").update(`blob ${content.length}\0`).update(content).digest("hex");
}

function terminatedLines(bytes: Uint8Array | undefined): string[] | undefined {
  if (bytes === undefined) return [];
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  return text.includes("\u0000") ? undefined : text.match(/[^\n]*\n|[^\n]+$/gu) ?? [];
}

function hunkRange(start: number, count: number): string {
  if (count === 1) return `${start + 1}`;
  return `${count === 0 ? start : start + 1},${count}`;
}

function patchLines(marker: string, values: ReadonlyArray<string>): string[] {
  return values.flatMap((line) => line.endsWith("\n") ? [`${marker}${line.slice(0, -1)}`] : [`${marker}${line}`, "\\ No newline at end of file"]);
}

function myersCore(before: ReadonlyArray<string>, after: ReadonlyArray<string>, oldOffset: number, newOffset: number): DiffOp[] {
  const n = before.length;
  const m = after.length;
  const max = Math.min(n + m, myersMaxDistance);
  const offset = max + 1;
  const v = new Int32Array(2 * offset + 1);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0))) {
        x = v[offset + k + 1] ?? 0;
      } else {
        x = (v[offset + k - 1] ?? 0) + 1;
      }
      let y = x - k;
      while (x < n && y < m && before[x] === after[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    if (found !== -1) break;
  }
  if (found === -1) {
    return [
      ...before.map((line, idx): DiffOp => ({ kind: "-", oldIndex: oldOffset + idx, newIndex: newOffset, line })),
      ...after.map((line, idx): DiffOp => ({ kind: "+", oldIndex: oldOffset + n, newIndex: newOffset + idx, line })),
    ];
  }
  const reversed: DiffOp[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d -= 1) {
    const snap = trace[d] ?? v;
    const k = x - y;
    const prevK = k === -d || (k !== d && (snap[offset + k - 1] ?? 0) < (snap[offset + k + 1] ?? 0)) ? k + 1 : k - 1;
    const prevX = snap[offset + prevK] ?? 0;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x -= 1;
      y -= 1;
      reversed.push({ kind: "=", oldIndex: oldOffset + x, newIndex: newOffset + y, line: before[x] ?? "" });
    }
    if (x === prevX) {
      y -= 1;
      reversed.push({ kind: "+", oldIndex: oldOffset + x, newIndex: newOffset + y, line: after[y] ?? "" });
    } else {
      x -= 1;
      reversed.push({ kind: "-", oldIndex: oldOffset + x, newIndex: newOffset + y, line: before[x] ?? "" });
    }
  }
  while (x > 0 && y > 0) {
    x -= 1;
    y -= 1;
    reversed.push({ kind: "=", oldIndex: oldOffset + x, newIndex: newOffset + y, line: before[x] ?? "" });
  }
  reversed.reverse();
  const normalized: DiffOp[] = [];
  let cursor = 0;
  while (cursor < reversed.length) {
    const current = reversed[cursor];
    if (current === undefined) break;
    if (current.kind === "=") {
      normalized.push(current);
      cursor += 1;
      continue;
    }
    const dels: DiffOp[] = [];
    const adds: DiffOp[] = [];
    while (cursor < reversed.length && reversed[cursor]?.kind !== "=") {
      const op = reversed[cursor];
      if (op !== undefined) (op.kind === "-" ? dels : adds).push(op);
      cursor += 1;
    }
    normalized.push(...dels, ...adds);
  }
  return normalized;
}

/** @throws {never} */
export function lineDiff(old: Uint8Array | undefined, now: Uint8Array | undefined): LineDiff | undefined {
  const before = terminatedLines(old), after = terminatedLines(now);
  if (before === undefined || after === undefined) return undefined;
  const shortest = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < shortest && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < shortest - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix += 1;
  const coreBefore = before.slice(prefix, before.length - suffix);
  const coreAfter = after.slice(prefix, after.length - suffix);
  if (coreBefore.length === 0 && coreAfter.length === 0) return { additions: 0, deletions: 0, patch: "" };
  const ops: DiffOp[] = [
    ...before.slice(0, prefix).map((line, idx): DiffOp => ({ kind: "=", oldIndex: idx, newIndex: idx, line })),
    ...myersCore(coreBefore, coreAfter, prefix, prefix),
    ...before.slice(before.length - suffix).map((line, idx): DiffOp => ({
      kind: "=",
      oldIndex: before.length - suffix + idx,
      newIndex: after.length - suffix + idx,
      line,
    })),
  ];
  const changeIndices: number[] = [];
  let additions = 0;
  let deletions = 0;
  for (const [idx, op] of ops.entries()) {
    if (op.kind === "+") {
      additions += 1;
      changeIndices.push(idx);
    } else if (op.kind === "-") {
      deletions += 1;
      changeIndices.push(idx);
    }
  }
  const ranges: Array<{ start: number; end: number }> = [];
  for (const idx of changeIndices) {
    const start = Math.max(0, idx - patchContext);
    const end = Math.min(ops.length - 1, idx + patchContext);
    const previous = ranges.at(-1);
    if (previous !== undefined && start <= previous.end + 1) previous.end = Math.max(previous.end, end);
    else ranges.push({ start, end });
  }
  const hunks = ranges.map(({ start, end }) => {
    const slice = ops.slice(start, end + 1);
    const first = slice[0];
    const oldStart = first?.oldIndex ?? 0;
    const newStart = first?.newIndex ?? 0;
    const oldCount = slice.filter((op) => op.kind !== "+").length;
    const newCount = slice.filter((op) => op.kind !== "-").length;
    const lines = slice.flatMap((op) => patchLines(op.kind === "=" ? " " : op.kind, [op.line]));
    return [`@@ -${hunkRange(oldStart, oldCount)} +${hunkRange(newStart, newCount)} @@`, ...lines].join("\n");
  });
  return { additions, deletions, patch: hunks.join("\n") };
}

function lineSimilarity(a: Uint8Array, b: Uint8Array): number {
  const left = terminatedLines(a);
  const right = terminatedLines(b);
  if (left === undefined || right === undefined || left.length < 3 || right.length < 3) return 0;
  const counts = new Map<string, number>();
  for (const line of left) counts.set(line, (counts.get(line) ?? 0) + 1);
  let shared = 0;
  for (const line of right) {
    const remaining = counts.get(line) ?? 0;
    if (remaining > 0) {
      shared += 1;
      counts.set(line, remaining - 1);
    }
  }
  return (2 * shared) / (left.length + right.length);
}

/** @throws {never} */
export function changes(before: ReadonlyMap<string, Uint8Array>, after: ReadonlyMap<string, Uint8Array>): DiffFileEntry[] {
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  const addedPaths: string[] = [];
  const removedPaths: string[] = [];
  const result: DiffFileEntry[] = [];
  for (const path of paths) {
    const old = before.get(path), now = after.get(path);
    if (old !== undefined && now !== undefined) {
      if (shaBlob(old) === shaBlob(now)) continue;
      const diff = lineDiff(old, now);
      const additions = diff?.additions ?? 0, deletions = diff?.deletions ?? 0;
      result.push({ sha: shaBlob(now), filename: path, status: "modified", additions, deletions, changes: additions + deletions, ...(diff === undefined ? {} : { patch: diff.patch }) });
    } else if (old === undefined && now !== undefined) {
      addedPaths.push(path);
    } else if (old !== undefined && now === undefined) {
      removedPaths.push(path);
    }
  }
  const matchedRemoved = new Set<string>();
  const matchedAdded = new Set<string>();
  for (const addedPath of addedPaths) {
    const now = after.get(addedPath);
    if (now === undefined) continue;
    const nowSha = shaBlob(now);
    const exact = removedPaths.find((candidate) => {
      if (matchedRemoved.has(candidate)) return false;
      const old = before.get(candidate);
      return old !== undefined && shaBlob(old) === nowSha;
    });
    if (exact !== undefined) {
      matchedRemoved.add(exact);
      matchedAdded.add(addedPath);
      result.push({ sha: nowSha, filename: addedPath, previous_filename: exact, status: "renamed", additions: 0, deletions: 0, changes: 0 });
    }
  }
  for (const addedPath of addedPaths) {
    if (matchedAdded.has(addedPath)) continue;
    const now = after.get(addedPath);
    if (now === undefined) continue;
    let bestPath: string | undefined;
    let bestScore = 0.6;
    for (const candidate of removedPaths) {
      if (matchedRemoved.has(candidate)) continue;
      const old = before.get(candidate);
      if (old === undefined) continue;
      const score = lineSimilarity(old, now);
      if (score >= bestScore) {
        bestScore = score;
        bestPath = candidate;
      }
    }
    if (bestPath !== undefined) {
      const old = before.get(bestPath);
      matchedRemoved.add(bestPath);
      matchedAdded.add(addedPath);
      const diff = lineDiff(old, now);
      const additions = diff?.additions ?? 0, deletions = diff?.deletions ?? 0;
      result.push({ sha: shaBlob(now), filename: addedPath, previous_filename: bestPath, status: "renamed", additions, deletions, changes: additions + deletions, ...(diff === undefined ? {} : { patch: diff.patch }) });
    }
  }
  for (const addedPath of addedPaths) {
    if (matchedAdded.has(addedPath)) continue;
    const now = after.get(addedPath);
    if (now === undefined) continue;
    const diff = lineDiff(undefined, now);
    const additions = diff?.additions ?? 0, deletions = diff?.deletions ?? 0;
    result.push({ sha: shaBlob(now), filename: addedPath, status: "added", additions, deletions, changes: additions + deletions, ...(diff === undefined ? {} : { patch: diff.patch }) });
  }
  for (const removedPath of removedPaths) {
    if (matchedRemoved.has(removedPath)) continue;
    const old = before.get(removedPath);
    if (old === undefined) continue;
    const diff = lineDiff(old, undefined);
    const additions = diff?.additions ?? 0, deletions = diff?.deletions ?? 0;
    result.push({ sha: null, filename: removedPath, status: "removed", additions, deletions, changes: additions + deletions, ...(diff === undefined ? {} : { patch: diff.patch }) });
  }
  return result.sort((a, b) => Buffer.compare(Buffer.from(a.filename), Buffer.from(b.filename)));
}

/** @throws {never} */
export function changedFilesFromTrees(
  before: ReadonlyMap<string, Uint8Array>,
  after: ReadonlyMap<string, Uint8Array>,
): TreeChangedFile[] {
  return changes(before, after).map((entry) => ({
    path: entry.filename,
    additions: entry.additions,
    deletions: entry.deletions,
    status: entry.status,
    ...(entry.previous_filename === undefined ? {} : { previousPath: entry.previous_filename }),
    ...(entry.patch === undefined ? {} : { patch: entry.patch }),
  }));
}
