// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { chunkCrc } from "../src/collect/evidence/crc.ts";

describe("chunk crc span", () => {
  it("refuses a span that wraps or truncates instead of naming bytes", () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(chunkCrc(bytes, 0, 4)).toBe(chunkCrc(bytes, 0, 4));
    expect(chunkCrc(bytes, -2, 4)).toBe(-1);
    expect(chunkCrc(bytes, Number.NaN, 4)).toBe(-1);
    expect(chunkCrc(bytes, 0.5, 4)).toBe(-1);
    expect(chunkCrc(bytes, 3, 2)).toBe(-1);
    expect(chunkCrc(bytes, 0, 5)).toBe(-1);
  });
});
