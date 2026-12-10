// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { paymentFacts } from "../src/screens/payouts/status.ts";

describe("payment finality", () => {
  it("does not treat a whitespace-only transaction id as finalized evidence", () => {
    const facts = paymentFacts({ deliveryState: "paid", state: "paid", transactionId: "   " });
    expect(facts.exactFinality).toBe(false);
    expect(facts.submitted).toBe(true);
  });

  it("still treats a real transaction id as finalized, padded or not", () => {
    expect(paymentFacts({ deliveryState: "paid", state: "paid", transactionId: "0xab" }).exactFinality).toBe(true);
    expect(paymentFacts({ deliveryState: "paid", state: "paid", transactionId: " 0xab " }).exactFinality).toBe(true);
  });

  it("keeps a missing transaction id unfinalized", () => {
    expect(paymentFacts({ deliveryState: "paid", state: "paid", transactionId: null }).exactFinality).toBe(false);
    expect(paymentFacts({ deliveryState: "paid", state: "paid", transactionId: "" }).exactFinality).toBe(false);
  });
});
