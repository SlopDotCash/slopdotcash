import { describe, expect, it } from "vitest";
import { maxCoresOf } from "../../action.ts";

describe("maxCoresOf", () => {
  it("a non-finite core request holds one slot", () => {
    expect(maxCoresOf({ maxCores: Number.NaN })).toBe(1);
    expect(maxCoresOf({ maxCores: Number.POSITIVE_INFINITY })).toBe(1);
    expect(maxCoresOf()).toBe(1);
  });

  it("finite requests keep their whole core count, at least one", () => {
    expect(maxCoresOf({ maxCores: 4 })).toBe(4);
    expect(maxCoresOf({ maxCores: 2.9 })).toBe(2);
    expect(maxCoresOf({ maxCores: 0 })).toBe(1);
  });
});
