// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { crc32 } from "node:zlib";

/** @throws {never} */
export function chunkCrc(bytes: Uint8Array, start: number, end: number): number {
  const bound = (value: number) => (Number.isNaN(value) ? 0 : Math.min(Math.max(Math.trunc(value), 0), bytes.length));
  const from = bound(start);
  const to = Math.max(from, bound(end));
  return crc32(bytes.subarray(from, to));
}
