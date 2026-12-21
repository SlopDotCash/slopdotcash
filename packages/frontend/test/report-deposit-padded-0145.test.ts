// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositPathCase, reportDepositStatus, reportDepositStatusText } from "../src/projections/reportDeposit.ts";

describe("report deposit padding", () => {
  it("reads a padded deposit status, amount and pay path", () => {
    const status = reportDepositStatus({ state: " Needed ", amount: " 1000000 ", payPath: " /fee/report/sc_12345678 " });
    expect(status?.state).toBe("needed");
    expect(status?.amountText).toContain("SLOP");
    expect(status?.payPath).toBe("/fee/report/sc_12345678");
    expect(reportDepositPathCase(" /fee/report/sc_12345678 ")).toBe("sc_12345678");
    expect(status === null ? "" : reportDepositStatusText(status)).toContain("Deposit needed");
  });

  it("still reads an ordinary status and refuses an unknown state", () => {
    expect(reportDepositStatus({ state: "paid", amount: "1000000", payPath: "/fee/report/sc_12345678" })?.state).toBe("paid");
    expect(reportDepositStatus({ state: "mystery", amount: "1000000", payPath: "/fee/report/sc_12345678" })).toBeNull();
  });
});
