// spec/security/evidence.md, "References, permanent admission and pending uploads are separate"
import { describe, expect, it } from "vitest";
import { chunkLayout, partBytes } from "../src/evidence/layout.ts";

const digest = "a".repeat(64);
const size = partBytes + 1;
const layout = [
  { index: 0, sha256: digest, sizeBytes: partBytes },
  { index: 1, sha256: digest, sizeBytes: 1 },
];

describe("chunkLayout", () => {
  it("accepts the layout that matches the chunked size", () => {
    expect(chunkLayout(layout, size)).toEqual(layout);
  });

  it("refuses a part whose fields throw when read, instead of throwing", () => {
    const hostile = [
      Object.defineProperty({ sha256: digest, sizeBytes: partBytes }, "index", {
        enumerable: true,
        get() {
          throw new Error("boom");
        },
      }),
      layout[1],
    ];
    expect(chunkLayout(hostile, size)).toBeUndefined();
  });
});
