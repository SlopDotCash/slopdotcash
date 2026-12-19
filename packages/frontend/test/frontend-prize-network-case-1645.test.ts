// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
import { describe, expect, it } from "vitest";
import { prizeReviewed } from "../src/screens/prizes/gate.ts";

describe("prize network gate", () => {
  it("a network in another case or padded reads the same as its canonical name", () => {
    expect(prizeReviewed(" Base-Mainnet ")).toBe(prizeReviewed("base-mainnet"));
    expect(prizeReviewed("SOLANA-MAINNET")).toBe(prizeReviewed("solana-mainnet"));
    expect(prizeReviewed("anvil")).toBe(false);
  });
});
