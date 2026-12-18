// spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"
import { describe, expect, it } from "vitest";
import { digitUnits } from "../src/client/submissionFeeUnits.ts";

describe("digitUnits canonical amount", () => {
  it("reads only the canonical spelling of a submission-fee amount", () => {
    expect(digitUnits("001")).toBeUndefined();
    expect(digitUnits("0")).toBe(0n);
    expect(digitUnits("1000000")).toBe(1000000n);
  });
});
