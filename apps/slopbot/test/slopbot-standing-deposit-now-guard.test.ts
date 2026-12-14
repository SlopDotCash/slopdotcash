// spec/slopbot/submissionFeeGate.md, "A paid fee runs the held review, and Slopbot sets only a due outcome on a paid row"
import { describe, expect, it } from "vitest";
import { standingDepositDue } from "../src/fee/standingRules.ts";

const deposit = { paidAt: "2026-01-01T00:00:00.000Z", withdrawRequestedAt: null, outcome: null };
const paid = Date.parse(deposit.paidAt);
const day = 86_400_000;

describe("standing deposit due", () => {
  it("waits out the cover and withdraw wait before a refund is due", () => {
    expect(standingDepositDue(deposit, ["clear"], paid + 10 * day)).toBeNull();
    expect(standingDepositDue(deposit, ["clear"], paid + 400 * day)).toBe("refund_due");
  });

  it("does not make a refund due against an unmeasurable now", () => {
    expect(standingDepositDue(deposit, ["clear"], Number.NaN)).toBeNull();
    expect(standingDepositDue(deposit, ["clear"], Number.POSITIVE_INFINITY)).toBeNull();
  });
});
