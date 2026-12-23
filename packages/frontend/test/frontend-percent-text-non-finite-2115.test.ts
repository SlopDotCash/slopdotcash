// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { percentText } from "../src/screens/cycles/labels.ts";
describe("non-finite share percent", () => {
  it("reads as a bounded percent instead of NaN or Infinity", () => {
    expect(percentText(Number.NaN)).toBe("0.00%");
    expect(percentText(Number.POSITIVE_INFINITY)).toBe("0.00%");
    expect(percentText(Number.NEGATIVE_INFINITY)).toBe("0.00%");
  });
  it("still reads an ordinary share exactly as before", () => {
    expect(percentText(0)).toBe("0.00%");
    expect(percentText(50)).toBe("0.01%");
    expect(percentText(123450)).toBe("12.35%");
    expect(percentText(1000000)).toBe("100.00%");
    expect(percentText(150n)).toBe("0.02%");
  });
});
