// spec/frontend/recordPages.md, "Story: See what members earned each month"
import { describe, expect, it } from "vitest";
import { centsText } from "../src/screens/public/EarningsBoardPage.tsx";
describe("earnings cents whole", () => {
  it("impossible cents read as a dash, not garbled money", () => {
    expect(centsText(-150)).toBe("—");
    expect(centsText(150.5)).toBe("—");
    expect(centsText(Number.NaN)).toBe("—");
  });
  it("whole cents still read as money", () => {
    expect(centsText(0)).toBe("0");
    expect(centsText(150)).toBe("1.50");
    expect(centsText(123456)).toBe("1,234.56");
  });
});
