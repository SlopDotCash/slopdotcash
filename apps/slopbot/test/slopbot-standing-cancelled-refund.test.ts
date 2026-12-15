// spec/slopbot/submissionFeeGate.md, "An ask that stops applying is taken back and its unpaid item removed"
import { describe, expect, it } from "vitest";
import { standingDepositDue } from "../src/fee/standingRules.ts";

const paidAt = "2025-01-01T00:00:00Z";
const afterWait = Date.parse(paidAt) + 400 * 24 * 60 * 60 * 1000;

describe("standingDepositDue", () => {
  it("makes no refund due for a cancelled standing deposit", () => {
    expect(
      standingDepositDue({ paidAt, withdrawRequestedAt: null, outcome: null, cancelledAt: "2025-02-01T00:00:00Z" }, ["clear"], afterWait),
    ).toBeNull();
  });

  it("keeps the refund due for an uncancelled deposit once every cover is clear", () => {
    expect(standingDepositDue({ paidAt, withdrawRequestedAt: null, outcome: null, cancelledAt: null }, ["clear"], afterWait)).toBe("refund_due");
    expect(standingDepositDue({ paidAt, withdrawRequestedAt: null, outcome: null }, ["watch"], afterWait)).toBeNull();
  });
});
