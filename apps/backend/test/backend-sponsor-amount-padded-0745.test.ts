import { describe, expect, it } from "vitest";
import { availableMinor, parseNonNegativeMinor, parsePositiveMinor } from "../src/sponsors/amounts.ts";

describe("sponsor amounts", () => {
  it("reads a padded amount as the amount", () => {
    expect(parsePositiveMinor(" 123 ")).toBe(123n);
    expect(parseNonNegativeMinor(" 123 ")).toBe(123n);
    expect(availableMinor(" 100 ", " 30 ", "0", "0")).toBe(70n);
    expect(parsePositiveMinor("  ")).toBeUndefined();
    expect(parseNonNegativeMinor("12a")).toBe(0n);
  });
});
