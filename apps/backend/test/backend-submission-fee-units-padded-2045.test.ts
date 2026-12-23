// spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"
import { describe, expect, it } from "vitest";
import { digitUnits } from "../src/client/submissionFeeUnits.ts";
describe("submission fee amount recorded padded", () => {
  it("still reads a padded amount in units", () => {
    expect(digitUnits(" 0100 ")).toBe(100n);
    expect(digitUnits("\t250\n")).toBe(250n);
  });
  it("still reads a canonical amount and refuses a blank or non-digit one", () => {
    expect(digitUnits("100")).toBe(100n);
    expect(digitUnits(" ")).toBeUndefined();
    expect(digitUnits("")).toBeUndefined();
    expect(digitUnits("10.0")).toBeUndefined();
    expect(digitUnits("-5")).toBeUndefined();
    expect(digitUnits("1e3")).toBeUndefined();
  });
});
