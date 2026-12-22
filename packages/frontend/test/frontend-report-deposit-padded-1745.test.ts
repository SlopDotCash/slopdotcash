// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositPathCase, reportDepositStatus, reportDepositStatusText } from "../src/projections/reportDeposit.ts";

describe("report deposit recording spelling", () => {
  it("shows a padded deposit the same as an ordinary one", () => {
    const plain = reportDepositStatus({ state: "paid", amount: "1000000", payPath: "/fee/report/sc_12345678" });
    expect(reportDepositStatus({ state: " Paid ", amount: " 1000000 ", payPath: " /fee/report/sc_12345678 " })).toEqual(plain);
    expect(plain?.state).toBe("paid");
    expect(plain?.amountText).toContain("SLOP");
    expect(plain?.payPath).toBe("/fee/report/sc_12345678");
    expect(reportDepositPathCase(" /fee/report/sc_12345678 ")).toBe("sc_12345678");
    expect(reportDepositStatus({ state: " unknown ", amount: "1000000", payPath: null })).toBeNull();
  });

  it("names a padded needed state the same as an ordinary one", () => {
    expect(reportDepositStatusText({ state: " Needed ", amountText: "1 SLOP", payPath: null } as never)).toBe("Deposit needed: 1 SLOP");
    expect(reportDepositStatusText({ state: " Refunded ", amountText: null, payPath: null } as never)).toBe("Deposit sent back");
  });
});
