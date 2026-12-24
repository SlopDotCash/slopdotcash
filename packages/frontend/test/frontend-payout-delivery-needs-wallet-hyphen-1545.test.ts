import { describe, expect, it } from "vitest";
import { awardStatus, paymentFacts, paymentRowStatus } from "../src/screens/payouts/status.ts";

const payment = (deliveryState: string, state: string, transactionId: string | null = null) =>
  ({ deliveryState, state, transactionId }) as never;

describe("a payout recorded with hyphens", () => {
  it("still reads its delivery facts", () => {
    expect(paymentFacts(payment("needs-wallet", "reserved")).wallet).toBe(false);
    expect(paymentFacts(payment("Held", "reserved")).held).toBe(true);
    const paid = paymentFacts(payment("Paid", "paid", "0xabc"));
    expect(paid.exactFinality).toBe(true);
    expect(paid.submitted).toBe(false);
    expect(paymentFacts(payment("needs_wallet", "reserved")).wallet).toBe(false);
  });
  it("still shows its award and wallet status", () => {
    expect(awardStatus({ state: "awaiting_reservation" } as never).title).toBe("Approved, awaiting reservation");
    expect(awardStatus({ state: "Underfunded" } as never).title).toBe("Approved, underfunded");
    const row = paymentRowStatus(
      { deliveryState: "needs-wallet", state: "reserved", transactionId: null, walletAuthorization: "manual", vault: "", network: "base-mainnet", chain: "Base" } as never,
      [],
    );
    expect(row.statusTitle).toBe("Awaiting wallet: add or confirm your Base wallet");
    expect(row.statusHref).toBe("/account#wallets");
  });
});
