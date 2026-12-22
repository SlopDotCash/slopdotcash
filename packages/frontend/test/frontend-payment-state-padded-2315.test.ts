// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { awardStatus, formatCycleMonth, paymentFacts } from "../src/screens/payouts/status.ts";

describe("payment state recording spelling", () => {
  it("reads a padded payment state the same as an ordinary one", () => {
    expect(paymentFacts({ deliveryState: " Paid " as never, state: "PAID" as never, transactionId: "tx-1" })).toEqual(paymentFacts({ deliveryState: "paid", state: "paid", transactionId: "tx-1" }));
    expect(paymentFacts({ deliveryState: " Paid " as never, state: "PAID" as never, transactionId: "tx-1" }).exactFinality).toBe(true);
    expect(paymentFacts({ deliveryState: " Needs_Wallet " as never, state: "reserved" as never, transactionId: null }).wallet).toBe(false);
    expect(paymentFacts({ deliveryState: " HELD " as never, state: "reserved" as never, transactionId: null }).held).toBe(true);
    expect(paymentFacts({ deliveryState: " Submitted " as never, state: "reserved" as never, transactionId: null }).submitted).toBe(true);
    expect(awardStatus({ state: " Conflict " as never })).toEqual(awardStatus({ state: "conflict" }));
    expect(formatCycleMonth(" 2026-12 ")).toBe(formatCycleMonth("2026-12"));
  });

  it("still reads an ordinary payment state as before", () => {
    expect(paymentFacts({ deliveryState: "paid", state: "paid", transactionId: null }).submitted).toBe(true);
    expect(awardStatus({ state: "underfunded" }).title).toBe("Approved, underfunded");
  });
});
