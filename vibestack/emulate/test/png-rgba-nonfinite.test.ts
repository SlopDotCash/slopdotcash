import { describe, expect, it } from "vitest";
import { createPngFixture } from "../fixtures.ts";

describe("createPngFixture rgba", () => {
  it("a non-finite colour channel is refused, not written as zero", () => {
    expect(() => createPngFixture({ rgba: [Number.NaN, 0, 0, 255] })).toThrow(/rgba/);
    expect(() => createPngFixture({ rgba: [0, Number.POSITIVE_INFINITY, 0, 255] })).toThrow(/rgba/);
    expect(createPngFixture({ rgba: [300, -5, 12.4, 255] }).byteLength).toBeGreaterThan(0);
  });
});
