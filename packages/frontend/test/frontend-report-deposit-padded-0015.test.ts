// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositPathCase, reportDepositStatus, reportDepositStatusText } from "../src/projections/reportDeposit.ts";

describe("report deposit recording spelling", () => {
  it("shows a padded report deposit the same as an ordinary one", () => {
    const padded = reportDepositStatus({ state: " Paid ", amount: " 1000000 ", payPath: " /fee/report/sc_12345678 " });
    expect(padded).toEqual(reportDepositStatus({ state: "paid", amount: "1000000", payPath: "/fee/report/sc_12345678" }));
    expect(padded?.state).toBe("paid");
    expect(padded?.amountText).toContain("SLOP");
    expect(reportDepositPathCase(" /fee/report/sc_12345678 ")).toBe("sc_12345678");
    expect(reportDepositStatusText({ state: " Needed ", amountText: " 5 SLOP ", payPath: null } as never)).toBe("Deposit needed: 5 SLOP");
  });

  it("still shows an ordinary report deposit as before", () => {
    expect(reportDepositStatus({ state: "needed", amount: "  ", payPath: null })).toEqual({ state: "needed", amountText: null, payPath: null });
    expect(reportDepositStatus({ state: "unknown", amount: "100", payPath: null })).toBeNull();
    expect(reportDepositPathCase("/fee/report/nope")).toBeNull();
  });
});
