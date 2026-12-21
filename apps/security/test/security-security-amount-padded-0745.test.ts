import { describe, expect, it } from "vitest";
import { formatBaseUnits } from "../src/program/amounts.ts";

describe("base-unit amounts", () => {
  it("formats a padded amount as the amount", () => {
    expect(formatBaseUnits(" 1500000 ", 6)).toBe("1.5");
    expect(formatBaseUnits(" 0 ", 6)).toBe("0");
    expect(formatBaseUnits("  ", 6)).toBeUndefined();
    expect(formatBaseUnits("001", 6)).toBeUndefined();
  });
});
