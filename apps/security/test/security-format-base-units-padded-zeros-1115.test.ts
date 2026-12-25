// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { formatBaseUnits } from "../src/program/amounts.ts";

describe("base-unit formatting spelling reading", () => {
  it("formats a padded or zero-prefixed amount as its value", () => {
    expect(formatBaseUnits("1234500", 3)).toBe("1,234.5");
    expect(formatBaseUnits(" 0001234500 ", 3)).toBe("1,234.5");
    expect(formatBaseUnits("0", 6)).toBe("0");
    expect(formatBaseUnits("1.5", 6)).toBeUndefined();
    expect(formatBaseUnits("100", 37)).toBeUndefined();
  });
});
