// spec/points/authorship.md, "A fresh unassessed implementation is held when its acceptance repeats rewarded work or has no commit census"
import { createHash } from "node:crypto";

type Edit = { old: number; next: number; signed: string[]; before: string[]; after: string[] };
export type AcceptedPath = { path: string; identity: string; supported: boolean; edits: Edit[] };
export type ArchiveOverlap = { sha: string; path: string; excerpt: string };

const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/u;
const objectChange = /^index ([a-f0-9]{40})\.\.([a-f0-9]{40})(?: (\d{6}))?$/u;
const relevantMode = /^(100644|100755)$/u;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function requirePatch(holds: unknown): asserts holds {
  if (!holds) throw new Error("Archived accepted work has an unsupported native patch.");
}

const quotedEscapes: Readonly<Record<string, number>> = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, "\\": 92, '"': 34 };
const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true });

function quotedPath(text: string): { value: string; rest: string } | undefined {
  if (!text.startsWith('"')) return undefined;
  const bytes: number[] = [];
  let at = 1;
  while (at < text.length) {
    const char = String.fromCodePoint(text.codePointAt(at) ?? 0);
    if (char === '"') {
      try {
        return { value: strictUtf8.decode(Uint8Array.from(bytes)), rest: text.slice(at + 1) };
      } catch {
        return undefined;
      }
    }
    if (char !== "\\") {
      bytes.push(...utf8.encode(char));
      at += char.length;
      continue;
    }
    const escape = text[at + 1] ?? "";
    const octal = /^[0-7]{3}$/u.test(text.slice(at + 1, at + 4)) ? Number.parseInt(text.slice(at + 1, at + 4), 8) : undefined;
    if (octal !== undefined && octal <= 255) {
      bytes.push(octal);
      at += 4;
    } else if (quotedEscapes[escape] !== undefined) {
      bytes.push(quotedEscapes[escape]);
      at += 2;
    } else return undefined;
  }
  return undefined;
}

function plainPath(path: string, quoted = false): boolean {
  const printable = quoted || [...path].every((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code >= 0x20 && code !== 0x7f && char !== '"' && char !== "\\";
  });
  return path.length > 0 && !path.includes("\u0000") && printable &&
    path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

function sidedPath(text: string, side: string): string | undefined {
  const quoted = quotedPath(text);
  const value = quoted === undefined ? text : quoted.rest === "" ? quoted.value : undefined;
  if (value === undefined || !value.startsWith(`${side}/`)) return undefined;
  const path = value.slice(side.length + 1);
  return plainPath(path, quoted !== undefined) ? path : undefined;
}

function headerPath(line: string): string | undefined {
  const rest = line.slice("diff --git ".length);
  if (rest.startsWith('"')) {
    const before = quotedPath(rest);
    if (before === undefined || !before.rest.startsWith(' "')) return undefined;
    const after = quotedPath(before.rest.slice(1));
    if (after === undefined || after.rest !== "" || !before.value.startsWith("a/") || !after.value.startsWith("b/")) return undefined;
    const path = before.value.slice(2);
    return plainPath(path, true) && after.value.slice(2) === path ? path : undefined;
  }
  if (!rest.startsWith("a/")) return undefined;
  const candidates: string[] = [];
  for (let at = rest.indexOf(" b/"); at >= 0; at = rest.indexOf(" b/", at + 1)) {
    const path = rest.slice(2, at);
    if (path.length > 0 && rest.slice(at + 3) === path) candidates.push(path);
  }
  return candidates.length === 1 && plainPath(candidates[0] ?? "") ? candidates[0] : undefined;
}

function sideLinePath(line: string, side: string): string | undefined {
  const rest = line.slice(4).replace(/\t$/u, "");
  return rest === "/dev/null" ? rest : sidedPath(rest, side);
}

function blocks(lines: string[], oldStart: number, newStart: number): Edit[] {
  const out: Edit[] = [];
  let old = oldStart;
  let next = newStart;
  let offset = 0;
  while (offset < lines.length) {
    if (lines[offset]?.startsWith(" ")) {
      old += 1; next += 1; offset += 1;
      continue;
    }
    const start = offset;
    const edit = { old, next, signed: [] as string[], before: [] as string[], after: [] as string[] };
    while (offset < lines.length && !lines[offset]?.startsWith(" ")) {
      const line = lines[offset] ?? "";
      edit.signed.push(line);
      old += Number(line.startsWith("-"));
      next += Number(line.startsWith("+"));
      offset += 1;
    }
    for (let i = start - 1; i >= Math.max(0, start - 3); i -= 1) {
      const line = lines[i];
      if (!line?.startsWith(" ")) break;
      edit.before.unshift(line.slice(1));
    }
    for (let i = offset; i < Math.min(lines.length, offset + 3); i += 1) {
      const line = lines[i];
      if (!line?.startsWith(" ")) break;
      edit.after.push(line.slice(1));
    }
    out.push(edit);
  }
  return out;
}

export function parseArchivePatch(raw: string): ReadonlyMap<string, AcceptedPath> {
  const sections = raw.split("\n");
  requirePatch(sections.pop() === "");
  type File = AcceptedPath & { blobs: string; oldMode: string; newMode: string };
  const files = new Map<string, File>();
  let file: File | undefined;
  let region: { old: number; oldCount: number; next: number; nextCount: number; lines: string[] } | undefined;
  function ended() {
    if (region === undefined) return;
    requirePatch(file !== undefined && region.lines.filter((line) => !line.startsWith("+")).length === region.oldCount &&
      region.lines.filter((line) => !line.startsWith("-")).length === region.nextCount);
    file.edits.push(...blocks(region.lines, region.old, region.next));
    region = undefined;
  }
  for (const line of sections) {
    if (line.startsWith("diff --git ")) {
      ended();
      const found = headerPath(line);
      requirePatch(found !== undefined && !files.has(found));
      file = { path: found, identity: "", blobs: "", oldMode: "", newMode: "", supported: true, edits: [] };
      files.set(found, file);
      continue;
    }
    requirePatch(file !== undefined);
    const regionHeader = header.exec(line);
    if (regionHeader !== null) {
      ended();
      region = { old: Number(regionHeader[1]), oldCount: Number(regionHeader[2] ?? "1"), next: Number(regionHeader[3]),
        nextCount: Number(regionHeader[4] ?? "1"), lines: [] };
    } else if (region !== undefined) {
      if (line === "\\ No newline at end of file") {
        const last = region.lines.pop();
        requirePatch(last !== undefined && last.endsWith("\n"));
        region.lines.push(last.slice(0, -1));
      } else {
        requirePatch(/^[ +-]/u.test(line));
        region.lines.push(line + "\n");
      }
    } else if (line.startsWith("Binary files ")) file.supported = false;
    else if (line.startsWith("new file mode ")) file.newMode = line.slice(14);
    else if (line.startsWith("deleted file mode ")) file.oldMode = line.slice(18);
    else if (line.startsWith("old mode ")) file.oldMode = line.slice(9);
    else if (line.startsWith("new mode ")) file.newMode = line.slice(9);
    else if (line.startsWith("index ")) {
      const match = objectChange.exec(line);
      requirePatch(match !== null);
      file.blobs = (match[1] ?? "") + ":" + (match[2] ?? "");
      if (match[3] !== undefined) file.oldMode = file.newMode = match[3];
    } else if (line.startsWith("--- ")) requirePatch([file.path, "/dev/null"].includes(sideLinePath(line, "a") ?? ""));
    else if (line.startsWith("+++ ")) requirePatch([file.path, "/dev/null"].includes(sideLinePath(line, "b") ?? ""));
    else requirePatch(false);
  }
  ended();
  for (const row of files.values()) {
    row.identity = row.blobs + ":" + row.oldMode + ":" + row.newMode;
    row.supported &&= row.blobs !== "" && (row.oldMode === "" || relevantMode.test(row.oldMode)) &&
      (row.newMode === "" || relevantMode.test(row.newMode)) && row.edits.length > 0;
  }
  return files;
}

const content = (lines: readonly string[]) => lines.reduce((size, line) => size + line.replaceAll(/[^A-Za-z0-9_]/gu, "").length, 0);

function sharedContext(left: string[], right: string[]) {
  const shared: string[] = [];
  for (let i = 0; i < Math.min(left.length, right.length) && left[i] === right[i]; i += 1) shared.push(left[i] ?? "");
  return content(shared);
}

function commonRuns(left: string[], right: string[]): [number, number, number][] {
  const rightIndex = new Map<string, number[]>();
  for (const [index, line] of right.entries()) {
    const entries = rightIndex.get(line) ?? [];
    entries.push(index);
    rightIndex.set(line, entries);
  }
  const results: [number, number, number][] = [];
  const pending = [[0, left.length, 0, right.length]];
  while (pending.length > 0) {
    const [a0 = 0, a1 = 0, b0 = 0, b1 = 0] = pending.pop() ?? [];
    let bestA = a0, bestB = b0, best = 0;
    let older = new Map<number, number>();
    for (let a = a0; a < a1; a += 1) {
      const now = new Map<number, number>();
      for (const b of rightIndex.get(left[a] ?? "") ?? []) {
        if (b < b0 || b >= b1) continue;
        const length = (older.get(b - 1) ?? 0) + 1;
        now.set(b, length);
        if (length > best) { bestA = a - length + 1; bestB = b - length + 1; best = length; }
      }
      older = now;
    }
    if (best === 0) continue;
    results.push([bestA, bestB, best]);
    if (a0 < bestA && b0 < bestB) pending.push([a0, bestA, b0, bestB]);
    if (bestA + best < a1 && bestB + best < b1) pending.push([bestA + best, a1, bestB + best, b1]);
  }
  const joined: [number, number, number][] = [];
  for (const [a, b, n] of results.sort((left, right) => left[0] - right[0] || left[1] - right[1])) {
    const prior = joined.at(-1);
    if (prior !== undefined && prior[0] + prior[2] === a && prior[1] + prior[2] === b) prior[2] += n;
    else joined.push([a, b, n]);
  }
  return joined;
}

export function archiveOverlap(target: AcceptedPath, earlier: AcceptedPath, sha: string): ArchiveOverlap[] {
  requirePatch(target.path === earlier.path && target.supported && earlier.supported);
  if (target.identity === earlier.identity) throw new Error("A previously rewarded acceptance has the same archived file transition.");
  const matches: ArchiveOverlap[] = [];
  for (const a of target.edits) for (const b of earlier.edits) {
    const before = sharedContext([...a.before].reverse(), [...b.before].reverse());
    const after = sharedContext(a.after, b.after);
    for (const [i, j, n] of commonRuns(a.signed, b.signed)) {
      const chunk = a.signed.slice(i, i + n);
      const letters = content(chunk);
      const start = i === 0 && j === 0 ? before : 0;
      const end = i + n === a.signed.length && j + n === b.signed.length ? after : 0;
      const completeA = i === 0 && n === a.signed.length;
      const completeB = j === 0 && n === b.signed.length;
      const material = (completeA && completeB && letters >= 10) || ((completeA || completeB) && letters >= 24) ||
        (n >= 2 && letters >= 32) || (letters >= 8 && start >= 5 && end >= 5) ||
        (letters >= 20 && Math.max(start,end) >= 12) || (letters >= 75 && n === 1);
      if (!material) continue;
      if (start > 0 && end > 0) throw new Error("An earlier rewarded acceptance competes for an archived anchored edit.");
      const excerpt = hash(JSON.stringify([sha,target.path,a.old,a.next,b.old,b.next,i,j,n,hash(chunk.join("\0"))]));
      matches.push({ sha, path: target.path, excerpt });
    }
  }
  return matches;
}
