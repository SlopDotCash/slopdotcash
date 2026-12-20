// spec/security/reportDeposit.md, "A paid deposit is sent back on a first response and kept only after a keeping close stood seven days"
import { describe, expect, it } from "vitest";
import { reportDepositStatus, reportDepositStatusText } from "../src/projections/reportDeposit.ts";

describe("report deposit state recorded padded or in another case", () => {
  it("is still shown with its canonical state", () => {
    const canonical = reportDepositStatus({ state: "refund_due", amount: "1000000", payPath: "/fee/report/sc_12345678" });
    const recorded = reportDepositStatus({ state: " REFUND_DUE ", amount: "1000000", payPath: "/fee/report/sc_12345678" });
    expect(recorded).toEqual(canonical);
    expect(recorded && reportDepositStatusText(recorded)).toBe("Deposit recorded, to be sent back");
  });

  it("is rejected for a blank or unknown state", () => {
    expect(reportDepositStatus({ state: " " })).toBeNull();
    expect(reportDepositStatus({ state: "unknown" })).toBeNull();
  });
});
