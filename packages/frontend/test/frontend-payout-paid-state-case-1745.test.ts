// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { paymentFacts } from "../src/screens/payouts/status.ts";

describe("payout payment states", () => {
  it("reads a paid payment recorded in another case as finalized", () => {
    const facts = paymentFacts({ deliveryState: " Paid ", state: "PAID", transactionId: "0xabc" } as never);
    expect(facts.exactFinality).toBe(true);
    expect(facts.submitted).toBe(false);
    expect(facts.wallet).toBe(true);
    expect(facts.held).toBe(false);
  });
});
