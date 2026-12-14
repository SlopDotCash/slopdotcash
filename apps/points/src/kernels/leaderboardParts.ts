// spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation"
import { type Part, type PartsManifest, type ReadPart, accepted } from "../../gen/points__ingestion.ts";

export const maxSnapshotBytes = 64 * 1024 * 1024;
export const maxPartBytes = 8 * 1024 * 1024;
export const maxFileBytes = 25 * 1024 * 1024;
export const maxIndexBytes = 64 * 1024;
export const partsFormat = "slop-leaderboard-parts-v1";
export const partsDirectory = "/data/leaderboard/";

export interface LeaderboardPart {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

export interface LeaderboardPartsManifest {
  readonly bytes: number;
  readonly sha256: string;
  readonly parts: ReadonlyArray<LeaderboardPart>;
}

export type PartsRoot =
  | { readonly kind: "single" }
  | { readonly kind: "too-large" }
  | { readonly kind: "invalid"; readonly message: string }
  | { readonly kind: "parts"; readonly manifest: LeaderboardPartsManifest };

const digestPattern = /^[a-f0-9]{64}$/u;

/** @throws {never} */
export function partPath(sha256: string): string {
  return `${partsDirectory}${sha256}.part`;
}

function hasExactKeys(value: unknown, keys: ReadonlyArray<string>): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  return JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
}

function manifestOf(value: unknown): LeaderboardPartsManifest | undefined {
  if (!hasExactKeys(value, ["format", "bytes", "sha256", "parts"])) return undefined;
  if (typeof value.bytes !== "number" || typeof value.sha256 !== "string" || !Array.isArray(value.parts)) return undefined;
  const parts: LeaderboardPart[] = [];
  for (const part of value.parts as ReadonlyArray<unknown>) {
    if (!hasExactKeys(part, ["path", "bytes", "sha256"])) return undefined;
    if (typeof part.path !== "string" || typeof part.bytes !== "number" || typeof part.sha256 !== "string") return undefined;
    parts.push({ path: part.path, bytes: part.bytes, sha256: part.sha256 });
  }
  return { bytes: value.bytes, sha256: value.sha256, parts };
}

function manifestRefusal(manifest: LeaderboardPartsManifest): string | undefined {
  if (!Number.isSafeInteger(manifest.bytes) || manifest.bytes <= maxFileBytes || manifest.bytes > maxSnapshotBytes) return "Invalid leaderboard parts manifest";
  if (!digestPattern.test(manifest.sha256) || manifest.parts.length !== Math.ceil(manifest.bytes / maxPartBytes)) return "Invalid leaderboard parts manifest";
  let total = 0;
  for (const part of manifest.parts) {
    if (!digestPattern.test(part.sha256) || part.path !== partPath(part.sha256)) return "Invalid leaderboard part";
    if (part.bytes !== Math.min(maxPartBytes, manifest.bytes - total)) return "Invalid leaderboard part";
    total += part.bytes;
  }
  return total === manifest.bytes ? undefined : "Incomplete leaderboard parts";
}

/** @throws {never} */
export function parsePartsRoot(root: Uint8Array): PartsRoot {
  if (root.length > maxSnapshotBytes) return { kind: "too-large" };
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(root)) as unknown;
  } catch {
    return { kind: "invalid", message: "Leaderboard is not UTF-8 JSON" };
  }
  const format = value !== null && typeof value === "object" ? (value as { readonly format?: unknown }).format : undefined;
  if (format !== partsFormat) return { kind: "single" };
  if (root.length > maxIndexBytes) return { kind: "invalid", message: "Invalid leaderboard parts manifest" };
  const manifest = manifestOf(value);
  if (manifest === undefined) return { kind: "invalid", message: "Invalid leaderboard parts manifest" };
  const refusal = manifestRefusal(manifest);
  return refusal === undefined ? { kind: "parts", manifest } : { kind: "invalid", message: refusal };
}

/** @throws {never} */
export function partRefusal(part: LeaderboardPart, bytes: number, sha256: string): string | undefined {
  return bytes === part.bytes && sha256 === part.sha256 ? undefined : "Leaderboard part size or digest mismatch";
}

/** @throws {never} */
export function assembledRefusal(
  manifest: LeaderboardPartsManifest,
  read: ReadonlyArray<{ readonly bytes: number; readonly sha256: string }>,
  wholeSha256: string,
): string | undefined {
  const digests = new Map<string, number>();
  const id = (sha256: string): number => {
    const known = digests.get(sha256);
    if (known !== undefined) return known;
    digests.set(sha256, digests.size + 1);
    return digests.size;
  };
  const model: PartsManifest = {
    total: manifest.bytes,
    digest: id(manifest.sha256),
    parts: manifest.parts.map((part): Part => ({ digest: id(part.sha256), bytes: part.bytes })),
  };
  const entries: ReadPart[] = read.map((entry) => {
    const digest = digests.get(entry.sha256) ?? 0;
    return { digest, bytes: entry.bytes, content: digest };
  });
  return accepted(model, maxPartBytes, entries, digests.get(wholeSha256) ?? 0) ? undefined : "Leaderboard snapshot digest mismatch";
}

/** @throws {never} */
async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** @throws {Error} */
export async function readLeaderboardParts(
  root: Uint8Array,
  readPart: (path: string, bytes: number) => Promise<Uint8Array>,
): Promise<Uint8Array> {
  const parsed = parsePartsRoot(root);
  if (parsed.kind === "too-large") throw new Error(`Leaderboard is larger than ${String(maxSnapshotBytes)} bytes`);
  if (parsed.kind === "invalid") throw new Error(parsed.message);
  if (parsed.kind === "single") return root;
  const { manifest } = parsed;
  const joined = new Uint8Array(manifest.bytes);
  const read: Array<{ readonly bytes: number; readonly sha256: string }> = [];
  let offset = 0;
  for (const part of manifest.parts) {
    const data = await readPart(part.path, part.bytes);
    const sha256 = await sha256Hex(data);
    const refusal = partRefusal(part, data.length, sha256);
    if (refusal !== undefined) throw new Error(refusal);
    read.push({ bytes: data.length, sha256 });
    joined.set(data, offset);
    offset += part.bytes;
  }
  const refusal = assembledRefusal(manifest, read, await sha256Hex(joined));
  if (refusal !== undefined) throw new Error(refusal);
  return joined;
}
