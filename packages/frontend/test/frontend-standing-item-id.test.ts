// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit items", () => {
  it("refuses an item naming its id with leading zeros", () => {
    expect(standingDepositItem("001", 1)).toBe("");
    expect(standingDepositItem("01", 1)).toBe("");
    expect(standingDepositItem("0", 1)).toBe("");
    expect(standingDepositItem("1", 1)).toMatch(/^0x[0-9a-f]{64}$/u);
    expect(standingDepositItem("1", 1)).not.toBe(standingDepositItem("1", 2));
  });
});
