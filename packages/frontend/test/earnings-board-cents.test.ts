import { describe, expect, it } from "vitest";
import { centsText } from "../src/screens/public/EarningsBoardPage.tsx";

describe("centsText", () => {
  it(`shows a negative amount as one signed number (spec/frontend/recordPages.md, "Story: See what members earned each month")`, () => {
    expect(centsText(-150)).toBe("-1.50");
    expect(centsText(-5)).toBe("-0.05");
    expect(centsText(0)).toBe("0");
    expect(centsText(123456)).toBe("1,234.56");
  });
});
