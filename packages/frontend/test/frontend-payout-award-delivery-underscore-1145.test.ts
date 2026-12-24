import { describe, expect, it } from "vitest";
import { awardStatus, paymentFacts } from "../src/screens/payouts/status.ts";

const award = (state: string) => ({ state }) as never;
const payment = (deliveryState: string, state: string, transactionId: string | null) =>
  ({ deliveryState, state, transactionId }) as never;

describe("an award or delivery recorded with the other separator", () => {
  it("still shows the award status", () => {
    expect(awardStatus(award("awaiting_reservation")).title).toBe("Approved, awaiting reservation");
    expect(awardStatus(award("Awaiting Reservation"))).toEqual(awardStatus(award("awaiting-reservation")));
    expect(awardStatus(award("Underfunded")).title).toBe("Approved, underfunded");
  });
  it("still reads a needs-wallet delivery as awaiting a wallet", () => {
    expect(paymentFacts(payment("needs-wallet", "reserved", null)).wallet).toBe(false);
    expect(paymentFacts(payment("needs_wallet", "reserved", null)).wallet).toBe(false);
    expect(paymentFacts(payment("Held", "reserved", null)).held).toBe(true);
  });
  it("still reads a paid delivery as final only with a transaction", () => {
    expect(paymentFacts(payment("Paid", "paid", "tx-1")).exactFinality).toBe(true);
    expect(paymentFacts(payment("paid", "paid", null)).submitted).toBe(true);
  });
});
