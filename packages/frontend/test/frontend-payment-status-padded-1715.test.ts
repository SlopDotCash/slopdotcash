// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { awardStatus, paymentFacts } from "../src/screens/payouts/status.ts";

describe("payment status recording spelling", () => {
  it("shows a padded payment status the same as an ordinary one", () => {
    expect(paymentFacts({ deliveryState: " Paid ", state: " PAID ", transactionId: "tx-1" } as never)).toEqual(
      paymentFacts({ deliveryState: "paid", state: "paid", transactionId: "tx-1" } as never),
    );
    expect(paymentFacts({ deliveryState: " Paid ", state: " PAID ", transactionId: "tx-1" } as never).exactFinality).toBe(true);
    expect(paymentFacts({ deliveryState: " Needs_Wallet ", state: " reserved ", transactionId: null } as never).wallet).toBe(false);
    expect(paymentFacts({ deliveryState: " Held ", state: " reserved ", transactionId: null } as never).held).toBe(true);
    expect(paymentFacts({ deliveryState: " Submitted ", state: " reserved ", transactionId: null } as never).submitted).toBe(true);
  });

  it("shows a padded award status the same as an ordinary one", () => {
    expect(awardStatus({ state: " Underfunded " } as never)).toEqual(awardStatus({ state: "underfunded" }));
    expect(awardStatus({ state: " Awaiting-Reservation " } as never).title).toBe("Approved, awaiting reservation");
    expect(awardStatus({ state: " Conflict " } as never).title).toBe("Approved, conflict: cannot be reserved");
  });
});
