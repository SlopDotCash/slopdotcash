// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { paymentFacts } from "../src/screens/payouts/status.ts";

describe("a paid payment is finalized only with a present transaction id", () => {
  it("does not treat control characters alone as a transaction id", () => {
    for (const transactionId of ["\u0001\u0002\u007f", "\u200b\ufeff", "\u0301\u034f", "\ufe0f", "\u20dd", "\u093e", "   ", null]) {
      const facts = paymentFacts({ deliveryState: "paid", state: "paid", transactionId });
      expect(facts.exactFinality).toBe(false);
      expect(facts.submitted).toBe(true);
    }
  });

  it("still treats a real transaction id as finalized", () => {
    const facts = paymentFacts({ deliveryState: "paid", state: "paid", transactionId: "0xabc123" });
    expect(facts.exactFinality).toBe(true);
    expect(facts.submitted).toBe(false);
  });
});
