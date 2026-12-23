// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { standingDepositItem } from "../src/kernels/standingDepositItem.ts";
describe("standing deposit recording spelling", () => {
  it("names a padded account the same as an ordinary one", () => {
    expect(standingDepositItem(" 123 ", 1)).toBe(standingDepositItem("123", 1));
    expect(standingDepositItem(" 123 ", 1)).toMatch(/^0x[0-9a-f]{64}$/u);
    expect(standingDepositItem(" 456 ", 2)).toBe(standingDepositItem("456", 2));
  });
  it("still names an ordinary account as before", () => {
    expect(standingDepositItem("123", 1)).toMatch(/^0x[0-9a-f]{64}$/u);
    expect(standingDepositItem("123", 1)).not.toBe(standingDepositItem("123", 2));
    expect(standingDepositItem("0", 1)).toBe("");
    expect(standingDepositItem("abc", 1)).toBe("");
    expect(standingDepositItem("123", 0)).toBe("");
  });
});
