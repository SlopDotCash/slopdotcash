import { describe, expect, it } from "vitest";
import { chunkLayout, isDigest, partBytes } from "../src/evidence/layout.ts";

describe("evidence chunk digest case", () => {
  it("reads a capitalised chunk digest as the same chunk", () => {
    const digest = "AB".repeat(32);
    expect(isDigest(digest)).toBe(true);
    const layout = chunkLayout([
      { index: 0, sha256: digest, sizeBytes: partBytes },
      { index: 1, sha256: digest.toLowerCase(), sizeBytes: 1 },
    ], partBytes + 1);
    expect(layout?.map((part) => part.sha256)).toEqual([digest.toLowerCase(), digest.toLowerCase()]);
    expect(isDigest("zz".repeat(32))).toBe(false);
  });
});
