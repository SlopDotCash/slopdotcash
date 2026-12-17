// spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"
import { describe, expect, it } from "vitest";
import { digitUnits } from "../src/client/submissionFeeUnits.ts";

describe("digitUnits whitespace", () => {
  it("reads digit units spelled with surrounding whitespace as the same units", () => {
    expect(digitUnits("  12345\n")).toBe(12345n);
    expect(digitUnits("12345")).toBe(12345n);
    expect(digitUnits("   ")).toBeUndefined();
    expect(digitUnits(" 12x ")).toBeUndefined();
  });
});
