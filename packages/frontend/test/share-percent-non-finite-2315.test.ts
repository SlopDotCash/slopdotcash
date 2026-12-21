// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { percentText } from "../src/screens/cycles/labels.ts";

describe("share percent text", () => {
  it("reads a non-finite share as zero", () => {
    expect(percentText(Number.NaN)).toBe("0.00%");
    expect(percentText(Number.POSITIVE_INFINITY)).toBe("0.00%");
    expect(percentText(Number.NEGATIVE_INFINITY)).toBe("0.00%");
  });

  it("still reads an ordinary share", () => {
    expect(percentText(0)).toBe("0.00%");
    expect(percentText(150)).toBe("0.02%");
    expect(percentText(123450)).toBe("12.35%");
    expect(percentText(1000000n)).toBe("100.00%");
  });
});
