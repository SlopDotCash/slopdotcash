import { describe, expect, it } from "vitest";
import { solanaChainOf } from "../src/wallets/owner/solanaPlans.ts";

describe("a Solana network recorded with underscores", () => {
  it("still names its chain", () => {
    expect(solanaChainOf("solana_mainnet")).toBe("solana:mainnet");
    expect(solanaChainOf("solana_devnet")).toBe("solana:devnet");
    expect(solanaChainOf("Solana Testnet")).toBe("solana:testnet");
    expect(solanaChainOf("solana-mainnet")).toBe("solana:mainnet");
  });
  it("still names no chain for another network", () => {
    expect(solanaChainOf("base_mainnet")).toBeUndefined();
    expect(solanaChainOf("solana")).toBeUndefined();
  });
});
