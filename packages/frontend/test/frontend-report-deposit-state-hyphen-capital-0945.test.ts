import { describe, expect, it } from "vitest";
import { reportDepositStatus, reportDepositStatusText } from "../src/projections/reportDeposit.ts";

describe("a report deposit state written with hyphens or capitals", () => {
  it("still reads as its state", () => {
    expect(reportDepositStatus({ state: "refund-due", payPath: "/fee/report/sc_12345678" })).toEqual({
      state: "refund_due",
      amountText: null,
      payPath: "/fee/report/sc_12345678",
    });
    expect(reportDepositStatus({ state: "Paid" })?.state).toBe("paid");
    expect(reportDepositStatus({ state: "kept_due" })?.state).toBe("kept_due");
    expect(reportDepositStatus({ state: "whatever" })).toBeNull();
    expect(reportDepositStatusText({ state: "kept-due", amountText: null, payPath: null } as never)).toBe(
      "Deposit recorded, to be kept",
    );
    expect(reportDepositStatusText({ state: "refunded", amountText: null, payPath: null })).toBe("Deposit sent back");
  });
});
