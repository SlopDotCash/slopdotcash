import { describe, expect, it } from "vitest";
import { sharePercent } from "../src/screens/checks/text.ts";

describe("sharePercent", () => {
  it("an unusable share reads as a dash and a usable one stays within the whole award", () => {
    expect(sharePercent(Number.NaN)).toBe("—");
    expect(sharePercent(Number.POSITIVE_INFINITY)).toBe("—");
    expect(sharePercent(Number.NEGATIVE_INFINITY)).toBe("—");
    expect(sharePercent(-500)).toBe("0%");
    expect(sharePercent(15_000)).toBe("100%");
    expect(sharePercent(0)).toBe("0%");
    expect(sharePercent(1_234)).toBe("12.34%");
    expect(sharePercent(10_000)).toBe("100%");
  });
});
