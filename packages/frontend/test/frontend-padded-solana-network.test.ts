import { describe, expect, it } from "vitest";
import { solanaChainOf } from "../src/wallets/owner/solanaPlans.ts";
describe("padded solana network", () => {
  it("a solana network reads through case and surrounding space", () => {
    expect(solanaChainOf(" Solana-Mainnet ")).toBe("solana:mainnet");
    expect(solanaChainOf("solana-devnet")).toBe("solana:devnet");
    expect(solanaChainOf("ethereum")).toBeUndefined();
  });
});
