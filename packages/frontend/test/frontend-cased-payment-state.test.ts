import { describe, expect, it } from "vitest";
import { paymentFacts } from "../src/screens/payouts/status.ts";
describe("cased payment state", () => {
  it("a cased paid state still reads as paid", () => {
    const paid = paymentFacts({ deliveryState: " Paid ", state: "PAID", transactionId: "tx-1" } as never);
    expect(paid.exactFinality).toBe(true);
    expect(paid.submitted).toBe(false);
    const waiting = paymentFacts({ deliveryState: " Needs_Wallet ", state: "reserved", transactionId: null } as never);
    expect(waiting.wallet).toBe(false);
    expect(paymentFacts({ deliveryState: "held", state: "reserved", transactionId: null } as never).held).toBe(true);
  });
});
