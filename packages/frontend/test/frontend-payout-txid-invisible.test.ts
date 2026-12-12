// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { paymentFacts } from "../src/screens/payouts/status.ts";

const paid = (transactionId: string | null) => paymentFacts({ deliveryState: "paid", state: "paid", transactionId });

describe("payout payment facts", () => {
  it("does not treat an invisible-only transaction id as finalized evidence", () => {
    for (const transactionId of ["\u200b", "\ue000", "\u2800", "\u0001", " \u202e "]) {
      expect(paid(transactionId).exactFinality).toBe(false);
      expect(paid(transactionId).submitted).toBe(true);
    }
    expect(paid(null).exactFinality).toBe(false);
  });

  it("keeps a real transaction id finalized", () => {
    expect(paid("0xabc123").exactFinality).toBe(true);
    expect(paid("0xabc123").submitted).toBe(false);
  });
});
