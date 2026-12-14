// spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"
import { describe, expect, it } from "vitest";
import { digitUnits } from "../src/client/submissionFeeUnits.ts";

describe("digit units", () => {
  it("refuses digit units past the published amount length", () => {
    expect(digitUnits("9".repeat(40))).toBeUndefined();
    expect(digitUnits("9".repeat(100))).toBeUndefined();
    expect(digitUnits("9".repeat(39))).toBe(BigInt("9".repeat(39)));
    expect(digitUnits("001000000000000000")).toBe(1000000000000000n);
    expect(digitUnits("0")).toBe(0n);
  });
});
