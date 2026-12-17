// spec/security/evidence.md, "References, permanent admission and pending uploads are separate"
import { assert, describe, it } from "@effect/vitest";
import { chunkLayout, partBytes } from "../src/evidence/layout.ts";

const digest = "a".repeat(64);
const other = "b".repeat(64);

describe("chunkLayout", () => {
  it("refuses one digest naming parts of two different sizes", () => {
    const size = partBytes + 1;
    const layout = [
      { index: 0, sha256: digest, sizeBytes: partBytes },
      { index: 1, sha256: digest, sizeBytes: 1 },
    ];
    assert.strictEqual(chunkLayout(layout, size), undefined);
  });

  it("still accepts a repeated digest at the same part size and distinct digests", () => {
    const size = partBytes * 2 + 1;
    const repeated = [
      { index: 0, sha256: digest, sizeBytes: partBytes },
      { index: 1, sha256: digest, sizeBytes: partBytes },
      { index: 2, sha256: other, sizeBytes: 1 },
    ];
    assert.deepStrictEqual(chunkLayout(repeated, size), repeated);
  });
});
