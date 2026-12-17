import { describe, expect, it } from "vitest";
import { quoteValue } from "../src/conversion/units.ts";
describe("negative quote value", () => {
  it("a negative quote value reads as zero", () => {
    expect(quoteValue(-5n)).toBe(0);
    expect(quoteValue(5n)).toBe(5);
    expect(quoteValue(9007199254740992n)).toBe(9007199254740992);
  });
});
