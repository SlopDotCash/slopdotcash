// spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation"
import { createHash } from "node:crypto";
import { readBytes } from "./publicRead.ts";

export const maxLeaderboardBytes = 64 * 1024 * 1024;
const maxPartBytes = 8 * 1024 * 1024;
const maxSingleFileBytes = 25 * 1024 * 1024;
const maxIndexBytes = 64 * 1024;
const digestPattern = /^[a-f0-9]{64}$/u;

interface LeaderboardPart {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function parsePart(value: unknown, bytes: number): LeaderboardPart {
  if (typeof value !== "object" || value === null || Object.keys(value).length !== 3 ||
      !("sha256" in value) || typeof value.sha256 !== "string" || !digestPattern.test(value.sha256) ||
      !("bytes" in value) || value.bytes !== bytes ||
      !("path" in value) || value.path !== `/data/leaderboard/${value.sha256}.part`) {
    throw new Error("Invalid leaderboard part in multipart manifest");
  }
  return { path: value.path, bytes, sha256: value.sha256 };
}

export async function readSeasonLeaderboard(origin: string, pathname: string): Promise<unknown> {
  const root = await readBytes(origin, pathname, maxLeaderboardBytes);
  const snapshot: unknown = JSON.parse(new TextDecoder().decode(root));
  if (typeof snapshot !== "object" || snapshot === null || !("format" in snapshot) || snapshot.format !== "slop-leaderboard-parts-v1") {
    return snapshot;
  }
  if (root.byteLength > maxIndexBytes || Object.keys(snapshot).length !== 4 ||
      !("bytes" in snapshot) || typeof snapshot.bytes !== "number" || !Number.isSafeInteger(snapshot.bytes) ||
      snapshot.bytes <= maxSingleFileBytes || snapshot.bytes > maxLeaderboardBytes ||
      !("sha256" in snapshot) || typeof snapshot.sha256 !== "string" || !digestPattern.test(snapshot.sha256) ||
      !("parts" in snapshot) || !Array.isArray(snapshot.parts) || snapshot.parts.length !== Math.ceil(snapshot.bytes / maxPartBytes)) {
    throw new Error("Invalid leaderboard multipart manifest");
  }

  const totalBytes = snapshot.bytes;
  const parts = snapshot.parts.map((part: unknown, index: number) => parsePart(part, Math.min(maxPartBytes, totalBytes - index * maxPartBytes)));
  const joined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of parts) {
    const bytes = await readBytes(origin, part.path, part.bytes);
    if (bytes.byteLength !== part.bytes || digest(bytes) !== part.sha256) {
      throw new Error(`Leaderboard part size or digest mismatch: ${part.path}`);
    }
    joined.set(bytes, offset);
    offset += part.bytes;
  }
  if (digest(joined) !== snapshot.sha256) throw new Error("Leaderboard snapshot digest mismatch");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(joined)) as unknown;
}
