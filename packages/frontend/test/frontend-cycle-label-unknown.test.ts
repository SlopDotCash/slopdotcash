// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { percentText, pointsText } from "../src/screens/cycles/labels.ts";

describe("cycle labels", () => {
  it("does not render a non-finite points or percent value", () => {
    expect(pointsText(Number.NaN)).toBe("unknown");
    expect(pointsText(Number.POSITIVE_INFINITY)).toBe("unknown");
    expect(pointsText(-3)).toBe("unknown");
    expect(pointsText(3)).toBe("30");
    expect(percentText(Number.NaN)).toBe("unknown");
    expect(percentText(Number.POSITIVE_INFINITY)).toBe("unknown");
    expect(percentText(123_456)).toBe("12.35%");
  });
});
