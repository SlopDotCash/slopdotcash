import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { chunkCrc } from "../src/collect/evidence/crc.ts";
describe("chunk crc range", () => {
  it("a range outside the bytes counts nothing", () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(chunkCrc(bytes, -2, 4)).toBe(0);
    expect(chunkCrc(bytes, 0, 99)).toBe(0);
    expect(chunkCrc(bytes, 1, 3)).toBe(crc32(bytes.subarray(1, 3)));
  });
});
