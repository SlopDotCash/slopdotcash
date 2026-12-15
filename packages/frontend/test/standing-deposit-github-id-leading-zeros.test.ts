// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit item GitHub id", () => {
  it("does not mint the same item for a GitHub id spelled with leading zeros", () => {
    expect(standingDepositItem("00123", 1)).toBe("");
    expect(standingDepositItem("0123", 1)).toBe("");
    expect(standingDepositItem("0", 1)).toBe("");
  });

  it("still mints an item for a canonically spelled GitHub id", () => {
    expect(standingDepositItem("123", 1)).toMatch(/^0x[0-9a-f]{64}$/u);
    expect(standingDepositItem("18446744073709551615", 1)).toMatch(/^0x[0-9a-f]{64}$/u);
    expect(standingDepositItem("18446744073709551616", 1)).toBe("");
  });
});
