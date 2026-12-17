import { describe, expect, it } from "vitest";
import { reportDepositStatus } from "../src/projections/reportDeposit.ts";
describe("report deposit zero amount", () => {
  it("a zero report deposit amount still reads as an amount", () => {
    expect(reportDepositStatus({ state: "needed", amount: "0", payPath: null })?.amountText).toBe("0 SLOP");
    expect(reportDepositStatus({ state: "needed", amount: "1000000000000000000", payPath: null })?.amountText).toBe("1 SLOP");
    expect(reportDepositStatus({ state: "needed", amount: "01", payPath: null })?.amountText).toBeNull();
  });
});
