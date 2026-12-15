// spec/slopbot/submissionFeeGate.md, "An ask that stops applying is taken back and its unpaid item removed"
import { describe, expect, it } from "vitest";
import { unitsText } from "../src/fee/comments.ts";

describe("unitsText sign", () => {
  it("reads a negative amount as one signed number", () => {
    expect(unitsText("-1500000", 6)).toBe("-1.5");
    expect(unitsText("-1", 6)).toBe("-0.000001");
    expect(unitsText("-2000000", 6)).toBe("-2");
  });
  it("still reads positive and zero amounts", () => {
    expect(unitsText("1500000", 6)).toBe("1.5");
    expect(unitsText("0", 6)).toBe("0");
    expect(unitsText("1000001", 6)).toBe("1.000001");
  });
});
