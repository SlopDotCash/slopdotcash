// spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation"
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { maxPartBytes, partPath, partsFormat, readLeaderboardParts } from "../src/kernels/leaderboardParts.ts";

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

function multipart() {
  const whole = new TextEncoder().encode(`{"members":[]}${" ".repeat(26 * 1024 * 1024)}`);
  const bodies = new Map<string, Uint8Array>();
  const parts = [];
  for (let offset = 0; offset < whole.length; offset += maxPartBytes) {
    const body = whole.subarray(offset, offset + maxPartBytes);
    const digest = sha256(body);
    parts.push({ path: partPath(digest), bytes: body.length, sha256: digest });
    bodies.set(partPath(digest), body);
  }
  const index = { format: partsFormat, bytes: whole.length, sha256: sha256(whole), parts };
  return { whole, bodies, index, root: new TextEncoder().encode(JSON.stringify(index)) };
}

test('a multi-part leaderboard is read as one content-addressed generation (spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation")', async () => {
  const { whole, bodies, index, root } = multipart();
  const read = (path: string): Promise<Uint8Array> => Promise.resolve(bodies.get(path) ?? new Uint8Array());
  expect(await readLeaderboardParts(root, read)).toEqual(whole);
  expect(await readLeaderboardParts(whole.subarray(0, 14), read)).toEqual(whole.subarray(0, 14));

  let reads = 0;
  const counting = (path: string): Promise<Uint8Array> => {
    reads += 1;
    return read(path);
  };
  const invalid = { ...index, parts: index.parts.map((part, i) => (i === 0 ? { ...part, bytes: part.bytes - 1 } : part)) };
  await expect(readLeaderboardParts(new TextEncoder().encode(JSON.stringify(invalid)), counting)).rejects.toThrow("Invalid leaderboard part");
  expect(reads).toBe(0);

  const first = index.parts[0];
  if (first === undefined) throw new Error("Expected a multipart fixture");
  const tampered = new Uint8Array(bodies.get(first.path) ?? []);
  tampered[0] = 0x09;
  bodies.set(first.path, tampered);
  await expect(readLeaderboardParts(root, read)).rejects.toThrow("Leaderboard part size or digest mismatch");

  const wrongWhole = { ...index, sha256: "0".repeat(64) };
  const restored = multipart();
  await expect(
    readLeaderboardParts(new TextEncoder().encode(JSON.stringify(wrongWhole)), (path) => Promise.resolve(restored.bodies.get(path) ?? new Uint8Array())),
  ).rejects.toThrow("Leaderboard snapshot digest mismatch");
});
