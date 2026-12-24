// spec/security/evidence.md, "References, permanent admission and pending uploads are separate"
import { describe, expect, it } from "vitest";
import { chunkLayout, isDigest } from "../src/evidence/layout.ts";

const partBytes = 8 * 1024 * 1024;

describe("an evidence chunk digest recorded in uppercase", () => {
  it("still lays out and is stored lowercase", () => {
    const layout = chunkLayout(
      [
        { index: 0, sha256: "A".repeat(64), sizeBytes: partBytes },
        { index: 1, sha256: "B".repeat(64), sizeBytes: 1 },
      ],
      partBytes + 1,
    );
    expect(layout).toEqual([
      { index: 0, sha256: "a".repeat(64), sizeBytes: partBytes },
      { index: 1, sha256: "b".repeat(64), sizeBytes: 1 },
    ]);
    expect(isDigest("C".repeat(64))).toBe(true);
  });

  it("still lays out a lowercase digest and refuses a non-hex one", () => {
    expect(
      chunkLayout(
        [
          { index: 0, sha256: "a".repeat(64), sizeBytes: partBytes },
          { index: 1, sha256: "b".repeat(64), sizeBytes: 1 },
        ],
        partBytes + 1,
      ),
    ).toEqual([
      { index: 0, sha256: "a".repeat(64), sizeBytes: partBytes },
      { index: 1, sha256: "b".repeat(64), sizeBytes: 1 },
    ]);
    expect(isDigest("g".repeat(64))).toBe(false);
  });
});
