// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { amount } from "../src/release/record/receipts.ts";

describe("receipt amount reading", () => {
  it("keeps the sign of a negative amount on the whole figure", () => {
    expect(amount(-150n, 2)).toBe("-1.50");
    expect(amount(-5n, 2)).toBe("-0.05");
    expect(amount(-100n, 2)).toBe("-1");
    expect(amount(150n, 2)).toBe("1.50");
    expect(amount(0n, 2)).toBe("0");
  });
});
