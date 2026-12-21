import { describe, expect, it } from "vitest";
import { reportDepositStatus } from "../src/projections/reportDeposit.ts";

describe("reportDepositStatus", () => {
  it("shows a recorded amount of exactly zero", () => {
    expect(reportDepositStatus({ state: "paid", amount: "0", payPath: null })?.amountText).toBe("0 SLOP");
  });
  it("still refuses a non-canonical amount and shows a whole token", () => {
    expect(reportDepositStatus({ state: "paid", amount: "00", payPath: null })?.amountText).toBeNull();
    expect(reportDepositStatus({ state: "paid", amount: "1000000000000000000", payPath: null })?.amountText).toBe("1 SLOP");
  });
});
