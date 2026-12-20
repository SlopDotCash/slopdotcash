// spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"
import { describe, expect, it } from "vitest";
import { digitUnits } from "../src/client/submissionFeeUnits.ts";

describe("submission fee digit units", () => {
  it("reads a padded amount and refuses an unreadable one", () => {
    expect(digitUnits(" 1500000 ")).toBe(1500000n);
    expect(digitUnits("1500000")).toBe(1500000n);
    expect(digitUnits("0")).toBe(0n);
    expect(digitUnits("")).toBeUndefined();
    expect(digitUnits("1.5")).toBeUndefined();
    expect(digitUnits("-5")).toBeUndefined();
    expect(digitUnits("0x10")).toBeUndefined();
  });
});
