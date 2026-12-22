// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
import { describe, expect, it } from "vitest";
import { prizeReviewed } from "../src/screens/prizes/gate.ts";

describe("prize network recording spelling", () => {
  it("reads a padded prize network the same as an ordinary one", () => {
    expect(prizeReviewed(" Solana-Mainnet ")).toBe(true);
    expect(prizeReviewed(" Base-Mainnet ")).toBe(prizeReviewed("base-mainnet"));
    expect(prizeReviewed(" Robinhood-Mainnet ")).toBe(prizeReviewed("robinhood-mainnet"));
    expect(prizeReviewed(" not-a-network ")).toBe(false);
  });
});
