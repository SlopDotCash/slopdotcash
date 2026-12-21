// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { solanaChainOf } from "../src/wallets/owner/solanaPlans.ts";

describe("Solana chain network recording spelling", () => {
  it("reads a padded or differently-cased network the same as an ordinary one", () => {
    expect(solanaChainOf(" Solana-Mainnet ")).toBe("solana:mainnet");
    expect(solanaChainOf("SOLANA-DEVNET")).toBe("solana:devnet");
    expect(solanaChainOf("solana-mainnet")).toBe("solana:mainnet");
  });

  it("still reads an unrecognized or blank network as no chain", () => {
    expect(solanaChainOf("base-mainnet")).toBeUndefined();
    expect(solanaChainOf("nowhere")).toBeUndefined();
    expect(solanaChainOf("   ")).toBeUndefined();
  });
});
