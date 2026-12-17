import { expect, it } from "vitest";
import { reportDepositStatus, reportDepositStatusText } from "../../src/projections/reportDeposit.ts";

it("shows a report deposit of zero with its amount", () => {
  const status = reportDepositStatus({ state: "needed", amount: "0", payPath: null });
  expect(status?.amountText).toBe("0 SLOP");
  expect(status && reportDepositStatusText(status)).toBe("Deposit needed: 0 SLOP");
});
it("still refuses a non-canonical report deposit amount", () => {
  expect(reportDepositStatus({ state: "needed", amount: "001", payPath: null })?.amountText).toBeNull();
  expect(reportDepositStatus({ state: "needed", amount: "100", payPath: null })?.amountText).not.toBeNull();
});
