// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
import { describe, expect, it } from "vitest";
import { prizeNetworkOf, prizeReviewed } from "../src/screens/prizes/gate.ts";

describe("prize network recording spelling", () => {
  it("names a padded prize network the same as an ordinary one", () => {
    expect(prizeNetworkOf(" Base_Mainnet ")).toBe("base-mainnet");
    expect(prizeNetworkOf("SOLANA MAINNET")).toBe("solana-mainnet");
    expect(prizeReviewed(" Robinhood_Mainnet ")).toBe(prizeReviewed("robinhood-mainnet"));
  });

  it("still names an ordinary prize network as before", () => {
    expect(prizeNetworkOf("base-mainnet")).toBe("base-mainnet");
    expect(prizeNetworkOf("mystery-mainnet")).toBeUndefined();
    expect(prizeReviewed("")).toBe(false);
  });
});
