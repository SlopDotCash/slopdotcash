import { describe, expect, it } from "vitest";
import { paymentFacts } from "../src/screens/payouts/status.ts";

const facts = (deliveryState: string, state: string, transactionId: string | null) =>
  paymentFacts({ deliveryState, state, transactionId } as never);

describe("payment delivery states in capitals or with hyphens", () => {
  it("still reads as the state it names", () => {
    expect(facts("Needs-Wallet", "reserved", null).wallet).toBe(false);
    expect(facts("needs_wallet", "reserved", null).wallet).toBe(false);
    expect(facts("PAID", "Paid", "0xabc").exactFinality).toBe(true);
    expect(facts("PAID", "Paid", "0xabc").submitted).toBe(false);
    expect(facts("paid", "paid", null).submitted).toBe(true);
    expect(facts("paid", "paid", null).exactFinality).toBe(false);
    expect(facts(" Held ", "reserved", null).held).toBe(true);
    expect(facts("SUBMITTED", "reserved", null).submitted).toBe(true);
  });
});
