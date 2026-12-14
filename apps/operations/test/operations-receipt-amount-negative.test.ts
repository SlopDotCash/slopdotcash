// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { amount } from "../src/release/record/receipts.ts";

describe("operations receipt amount text", () => {
  it("a negative receipt amount reads as a negative amount", () => {
    expect(amount(-150n, 2)).toBe("-1.50");
    expect(amount(-1n, 2)).toBe("-0.01");
    expect(amount(-123456n, 2)).toBe("-1,234.56");
    expect(amount(-1n, 6)).toBe("0");
    expect(amount(150n, 2)).toBe("1.50");
  });
});
