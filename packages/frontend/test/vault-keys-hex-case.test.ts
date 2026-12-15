// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { vaultKeys } from "../src/screens/funding/vault/savedPlans.ts";

const deployment = (vault: string, asset: string) => ({ network: "base-mainnet", vault, asset, owner: vault });

describe("vault storage keys", () => {
  it("names one EVM vault and asset the same in either hex case", () => {
    const checksummed = vaultKeys("project", deployment("0xAbC0000000000000000000000000000000000001", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"), "2026-12");
    const lower = vaultKeys("project", deployment("0xabc0000000000000000000000000000000000001", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"), "2026-12");
    expect(checksummed).toEqual(lower);
  });

  it("keeps a Solana vault and mint case-sensitive", () => {
    const keys = vaultKeys("project", deployment("AbC1111111111111111111111111111111111111", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), "2026-12");
    expect(keys.transfer).toContain("AbC1111111111111111111111111111111111111");
    expect(keys.transfer).toContain("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  });
});
