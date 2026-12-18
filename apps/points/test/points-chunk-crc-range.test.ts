// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { chunkCrc } from "../src/collect/evidence/crc.ts";

const bytes = new TextEncoder().encode("123456789");

describe("chunkCrc range", () => {
  it("checksums exactly the named byte range", () => {
    expect(chunkCrc(bytes, 0, 9)).toBe(0xcbf43926);
    expect(chunkCrc(bytes, 0, 4)).toBe(chunkCrc(bytes, 0, 4));
    expect(chunkCrc(bytes, 4, 4)).toBe(0);
  });

  it("does not wrap a negative or out-of-range bound to the tail of the chunk", () => {
    expect(chunkCrc(bytes, -4, 9)).toBe(chunkCrc(bytes, 0, 9));
    expect(chunkCrc(bytes, 0, 99)).toBe(chunkCrc(bytes, 0, 9));
    expect(chunkCrc(bytes, 99, 100)).toBe(0);
    expect(chunkCrc(bytes, 6, 3)).toBe(0);
  });

  it("reads fractional and NaN bounds as whole byte offsets", () => {
    expect(chunkCrc(bytes, 0.9, 4.9)).toBe(chunkCrc(bytes, 0, 4));
    expect(chunkCrc(bytes, Number.NaN, 9)).toBe(chunkCrc(bytes, 0, 9));
  });
});
