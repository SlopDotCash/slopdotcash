import { describe, expect, it } from "vitest";
import { reportDepositPathCase, reportDepositStatus, reportDepositStatusText } from "../src/projections/reportDeposit.ts";

describe("a report deposit recorded with hyphens", () => {
  it("still reads its status, amount and pay path", () => {
    const plain = reportDepositStatus({ state: "refund_due", amount: "1000000000000000000", payPath: "/fee/report/sc_abcdefgh" });
    const recorded = reportDepositStatus({ state: "Refund Due", amount: " 1000000000000000000 ", payPath: " /fee/report/sc_abcdefgh " });
    expect(recorded).toEqual(plain);
    expect(recorded?.state).toBe("refund_due");
    expect(recorded?.payPath).toBe("/fee/report/sc_abcdefgh");
    expect(reportDepositPathCase(" /fee/report/sc_abcdefgh ")).toBe("sc_abcdefgh");
  });
  it("still reads an unknown state as no status and labels a needed deposit", () => {
    expect(reportDepositStatus({ state: "something-else" })).toBeNull();
    expect(reportDepositStatusText({ state: "Needed", amountText: "5 SLOP", payPath: null } as never)).toBe("Deposit needed: 5 SLOP");
    expect(reportDepositStatusText({ state: "refund-due", amountText: null, payPath: null } as never)).toBe("Deposit recorded, to be sent back");
  });
});
