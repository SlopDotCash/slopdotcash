// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositPathCase, reportDepositStatus } from "../src/projections/reportDeposit.ts";

describe("reportDepositStatus", () => {
  it("a status recorded with surrounding space or capitals still reads as its status", () => {
    const status = reportDepositStatus({ state: " Needed ", amount: " 1000000 ", payPath: " /fee/report/sc_abcdefgh " });
    expect(status?.state).toBe("needed");
    expect(status?.amountText).toContain("SLOP");
    expect(status?.payPath).toBe("/fee/report/sc_abcdefgh");
    expect(reportDepositPathCase(" /fee/report/sc_abcdefgh ")).toBe("sc_abcdefgh");
  });
});
