// spec/slopbot/submissionFeeGate.md, "One job asks under a lease, and a failed write hands the lease back"
import { describe, expect, it } from "vitest";
import { unitsText } from "../src/fee/comments.ts";
describe("fee amount recorded negative or in hex", () => {
  it("is refused instead of printing as units", () => {
    expect(() => unitsText("-1500000", 6)).toThrow(RangeError);
    expect(() => unitsText("0x10", 0)).toThrow(RangeError);
    expect(() => unitsText("", 6)).toThrow(RangeError);
    expect(() => unitsText("1.5", 6)).toThrow(RangeError);
    expect(() => unitsText("100", -1)).toThrow(RangeError);
    expect(() => unitsText("100", 1.5)).toThrow(RangeError);
    expect(() => unitsText("100", 37)).toThrow(RangeError);
  });
  it("still prints an ordinary fee amount exactly as before", () => {
    expect(unitsText("2000000", 6)).toBe("2");
    expect(unitsText("1500000", 6)).toBe("1.5");
    expect(unitsText("0", 6)).toBe("0");
    expect(unitsText(" 0100 ", 2)).toBe("1");
    expect(unitsText("75000000000000000000", 18)).toBe("75");
  });
});
