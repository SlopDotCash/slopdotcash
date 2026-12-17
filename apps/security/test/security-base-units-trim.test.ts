// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { formatBaseUnits } from "../src/program/amounts.ts";

describe("formatBaseUnits whitespace", () => {
  it("formats base units spelled with surrounding whitespace as the same amount", () => {
    expect(formatBaseUnits("  1234500\n", 6)).toBe("1.2345");
    expect(formatBaseUnits("1234500", 6)).toBe("1.2345");
    expect(formatBaseUnits("   ", 6)).toBeUndefined();
    expect(formatBaseUnits(" 0123 ", 6)).toBeUndefined();
  });
});
