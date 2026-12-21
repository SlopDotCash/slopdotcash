// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { percentText } from "../src/screens/cycles/labels.ts";

describe("percentText fractional parts per million", () => {
  it("rounds a fractional share once, directly to hundredths of a percent", () => {
    expect(percentText(49.5)).toBe("0.00%");
    expect(percentText(149.5)).toBe("0.01%");
    expect(percentText(-49.5)).toBe("0.00%");
  });
  it("still rounds whole shares halfway up, as before", () => {
    expect(percentText(50)).toBe("0.01%");
    expect(percentText(150)).toBe("0.02%");
    expect(percentText(150n)).toBe("0.02%");
    expect(percentText(1000000)).toBe("100.00%");
  });
});
