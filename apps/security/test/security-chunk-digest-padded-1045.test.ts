// spec/security/evidence.md, "References, permanent admission and pending uploads are separate"
import { describe, expect, it } from "vitest";
import { chunkLayout, partBytes } from "../src/evidence/layout.ts";

describe("chunk layout reading", () => {
  it("reads a padded chunk digest as that digest", () => {
    const digest = "a".repeat(64);
    const other = "b".repeat(64);
    expect(
      chunkLayout(
        [
          { index: 0, sha256: ` ${digest} `, sizeBytes: partBytes },
          { index: 1, sha256: other, sizeBytes: 1 },
        ],
        partBytes + 1,
      ),
    ).toEqual([
      { index: 0, sha256: digest, sizeBytes: partBytes },
      { index: 1, sha256: other, sizeBytes: 1 },
    ]);
    expect(
      chunkLayout(
        [
          { index: 0, sha256: ` ${"A".repeat(64)} `, sizeBytes: partBytes },
          { index: 1, sha256: other, sizeBytes: 1 },
        ],
        partBytes + 1,
      ),
    ).toBeUndefined();
  });
});
