import { describe, expect, it } from "vitest";
import { percentText } from "../src/screens/cycles/labels.ts";

describe("frontend share percent text", () => {
  it("a non-finite share is a dash, not NaN percent", () => {
    expect(percentText(Number.NaN)).toBe("—");
    expect(percentText(Number.POSITIVE_INFINITY)).toBe("—");
    expect(percentText(Number.NEGATIVE_INFINITY)).toBe("—");
    expect(percentText(123450)).toBe("12.35%");
  });
});
