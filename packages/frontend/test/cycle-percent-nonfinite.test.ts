// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { percentText } from "../src/screens/cycles/labels.ts";

describe("cycle percent text", () => {
  it("shows no percent for a non-finite share", () => {
    expect(percentText(Number.NaN)).toBe("—");
    expect(percentText(Number.POSITIVE_INFINITY)).toBe("—");
    expect(percentText(Number.NEGATIVE_INFINITY)).toBe("—");
    expect(percentText(123450)).toBe("12.35%");
    expect(percentText(150n)).toBe("0.02%");
  });
});
