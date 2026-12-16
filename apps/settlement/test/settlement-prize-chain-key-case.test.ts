import { describe, expect, it } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prize chain cache key", () => {
  it("one EVM vault in any hex case is one key, a base58 vault keeps its case", () => {
    const vault = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    expect(prizeChainKey("base-mainnet", `0X${vault.slice(2)}`)).toBe(prizeChainKey("base-mainnet", vault));
    expect(prizeChainKey("solana-mainnet", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).toContain("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  });
});
