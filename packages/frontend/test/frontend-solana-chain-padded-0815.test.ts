// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { solanaChainOf } from "../src/wallets/owner/solanaPlans.ts";

describe("Solana chains", () => {
  it("reads a padded network name as its chain", () => {
    expect(solanaChainOf(" Solana-Mainnet ")).toBe("solana:mainnet");
    expect(solanaChainOf("solana-devnet")).toBe("solana:devnet");
    expect(solanaChainOf(" ethereum ")).toBeUndefined();
    expect(solanaChainOf(" constructor ")).toBeUndefined();
    expect(solanaChainOf("  ")).toBeUndefined();
  });
});
