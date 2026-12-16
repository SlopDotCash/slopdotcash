import { describe, expect, it } from "vitest";
import { amount } from "../src/release/record/receipts.ts";
describe("receipt amount", () => {
  it("a negative amount formats with one sign", () => {
    expect(amount(-150, 2)).toBe("-1.50");
    expect(amount("-123456", 2)).toBe("-1,234.56");
    expect(amount(-1, 2)).toBe("-0.01");
  });
  it("an impossible amount reads as zero", () => {
    expect(amount(1.5, 2)).toBe("0");
    expect(amount("1.5", 2)).toBe("0");
    expect(amount(100, -1)).toBe("0");
    expect(amount(100, 2.5)).toBe("0");
  });
  it("a real amount still formats", () => {
    expect(amount(123456, 2)).toBe("1,234.56");
    expect(amount(100, 2)).toBe("1");
  });
});
