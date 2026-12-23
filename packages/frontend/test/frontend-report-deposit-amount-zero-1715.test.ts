// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositStatus } from "../src/projections/reportDeposit.ts";
describe("report deposit amount zero", () => {
  it("shows a recorded amount of zero", () => {
    const status = reportDepositStatus({ state: "needed", amount: "0", payPath: null });
    expect(status?.amountText).not.toBeNull();
    expect(status?.amountText).toContain("SLOP");
  });
  it("still refuses a padded amount and reads a positive one as before", () => {
    expect(reportDepositStatus({ state: "needed", amount: "00", payPath: null })?.amountText).toBeNull();
    expect(reportDepositStatus({ state: "needed", amount: "01", payPath: null })?.amountText).toBeNull();
    expect(reportDepositStatus({ state: "needed", amount: "1000000", payPath: null })?.amountText).toContain("SLOP");
  });
});
