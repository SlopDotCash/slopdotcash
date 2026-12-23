// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { pointsText } from "../src/screens/cycles/labels.ts";
describe("non-finite points total", () => {
  it("reads as a bounded total instead of NaN or Infinity", () => {
    expect(pointsText(Number.NaN)).toBe("0");
    expect(pointsText(Number.POSITIVE_INFINITY)).toBe("0");
    expect(pointsText(Number.NEGATIVE_INFINITY)).toBe("0");
  });
  it("still reads an ordinary score exactly as before", () => {
    expect(pointsText(0)).toBe("0");
    expect(pointsText(1)).toBe("10");
    expect(pointsText(123.4)).toBe("1,234");
    expect(pointsText(-1.5)).toBe("-15");
  });
});
