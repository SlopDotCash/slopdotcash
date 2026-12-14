// spec/slopbot/submissionFeeGate.md, "One job asks under a lease, and a failed write hands the lease back"
import { describe, expect, it } from "vitest";
import { unitsText } from "../src/fee/comments.ts";

describe("unitsText", () => {
  it("formats a whole base-unit amount at the asset decimals", () => {
    expect(unitsText("1500000", 6)).toBe("1.5");
    expect(unitsText("2000000", 6)).toBe("2");
  });

  it("refuses a negative amount or an out-of-range decimals count", () => {
    expect(() => unitsText("-1500000", 6)).toThrow(RangeError);
    expect(() => unitsText("1500000", -1)).toThrow(RangeError);
    expect(() => unitsText("1500000", 6.5)).toThrow(RangeError);
    expect(() => unitsText("1500000", 100000)).toThrow(RangeError);
  });
});
