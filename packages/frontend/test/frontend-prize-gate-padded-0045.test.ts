// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
import { describe, expect, it } from "vitest";
import { prizeReviewed } from "../src/screens/prizes/gate.ts";

describe("prize gate recording spelling", () => {
  it("shows a padded prize network the same as an ordinary one", () => {
    expect(prizeReviewed(" Base-Mainnet ")).toBe(prizeReviewed("base-mainnet"));
    expect(prizeReviewed(" Solana-Mainnet ")).toBe(prizeReviewed("solana-mainnet"));
    expect(prizeReviewed(" Robinhood-Mainnet ")).toBe(prizeReviewed("robinhood-mainnet"));
  });

  it("still shows an ordinary prize network as before", () => {
    expect(prizeReviewed("not-a-network")).toBe(false);
    expect(prizeReviewed("  ")).toBe(false);
  });
});
