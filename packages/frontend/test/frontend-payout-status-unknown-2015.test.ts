// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { awardStatus, formatCycleMonth, paymentRowStatus } from "../src/screens/payouts/status.ts";

describe("payout status", () => {
  it("reads an unknown or prototype award state as unknown, not as a function", () => {
    const status = awardStatus({ state: "toString" } as never);
    expect(status.title).toBe("Approved, status unknown");
    expect(typeof status.presentation.label).toBe("string");
    expect(awardStatus({ state: "underfunded" }).title).toBe("Approved, underfunded");
  });

  it("does not name an unknown chain as undefined in the wallet title", () => {
    const payment = { deliveryState: "needs_wallet", state: "reserved", transactionId: null, walletAuthorization: "manual", vault: "", network: "base-mainnet", chain: "toString" } as never;
    expect(paymentRowStatus(payment, []).statusTitle).toBe("Awaiting wallet: add or confirm your wallet");
  });

  it("reads an impossible cycle month as unknown instead of throwing", () => {
    expect(formatCycleMonth("2026-13")).toBe("Unknown month");
    expect(formatCycleMonth(" 2026-12 ")).toBe("December 2026");
  });
});
