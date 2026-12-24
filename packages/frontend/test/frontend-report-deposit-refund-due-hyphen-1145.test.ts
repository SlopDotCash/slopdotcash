import { describe, expect, it } from "vitest";
import { reportDepositStatus, reportDepositStatusText } from "../src/projections/reportDeposit.ts";

const status = (state: string, amountText: string | null = null) => ({ state, amountText, payPath: null }) as never;

describe("a report deposit recorded with hyphens", () => {
  it("still shows its state", () => {
    expect(reportDepositStatus({ state: "refund-due", amount: null, payPath: null })).toEqual({
      state: "refund_due",
      amountText: null,
      payPath: null,
    });
    expect(reportDepositStatus({ state: "Kept Due", amount: null, payPath: null })?.state).toBe("kept_due");
    expect(reportDepositStatusText(status("refund-due"))).toBe("Deposit recorded, to be sent back");
    expect(reportDepositStatusText(status("refund_due"))).toBe("Deposit recorded, to be sent back");
    expect(reportDepositStatusText(status("Needed", "1 SLOP"))).toBe("Deposit needed: 1 SLOP");
  });
  it("still rejects an unknown state", () => {
    expect(reportDepositStatus({ state: "mystery", amount: null, payPath: null })).toBeNull();
  });
});
