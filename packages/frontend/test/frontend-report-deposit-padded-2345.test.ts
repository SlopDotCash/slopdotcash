// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositPathCase, reportDepositStatus } from "../src/projections/reportDeposit.ts";
describe("report deposit recorded padded", () => {
  it("still shows its state, amount and pay path", () => {
    const ordinary = reportDepositStatus({ state: "paid", amount: "1000000", payPath: "/fee/report/sc_abcd1234" });
    expect(ordinary?.state).toBe("paid");
    expect(ordinary?.amountText).not.toBeNull();
    expect(ordinary?.payPath).toBe("/fee/report/sc_abcd1234");
    expect(reportDepositStatus({ state: " Paid ", amount: " 1000000 ", payPath: " /fee/report/sc_abcd1234 " })).toEqual(ordinary);
    expect(reportDepositStatus({ state: "REFUND_DUE", amount: "1000000", payPath: "/fee/report/sc_abcd1234" })?.state).toBe("refund_due");
    expect(reportDepositPathCase(" /fee/report/sc_abcd1234 ")).toBe("sc_abcd1234");
  });
  it("still reads an unknown or malformed recording as before", () => {
    expect(reportDepositStatus({ state: " pending ", amount: "1000000", payPath: "/fee/report/sc_abcd1234" })).toBeNull();
    expect(reportDepositStatus({ state: "paid", amount: " 10.5 ", payPath: "/fee/report/sc_abcd1234" })?.amountText).toBeNull();
    expect(reportDepositStatus({ state: "paid", amount: "1000000", payPath: " /fee/report/nope " })?.payPath).toBeNull();
    expect(reportDepositPathCase("/fee/report/nope")).toBeNull();
    expect(reportDepositStatus(null)).toBeNull();
  });
});
