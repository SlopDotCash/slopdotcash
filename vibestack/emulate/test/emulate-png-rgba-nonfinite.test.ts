import { describe, expect, it } from "vitest";
import { createPngFixture } from "../fixtures.ts";

describe("createPngFixture", () => {
  it("refuses a colour channel that is not a finite number", () => {
    expect(() => createPngFixture({ rgba: [Number.NaN, 0, 0, 255] })).toThrow(/finite/);
    expect(() => createPngFixture({ rgba: [0, Number.POSITIVE_INFINITY, 0, 255] })).toThrow(/finite/);
    expect(createPngFixture({ width: 1, height: 1, rgba: [300, -5, 12.6, 255] }).byteLength).toBeGreaterThan(0);
    expect(createPngFixture({ width: 1, height: 1 }).byteLength).toBeGreaterThan(0);
  });
});
