// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prizeChainKey", () => {
  it("an EVM vault spelled with a 0X prefix keys like the 0x spelling", () => {
    expect(prizeChainKey("base-mainnet", "0XAbC123")).toBe(prizeChainKey("base-mainnet", "0xabc123"));
  });

  it("a Solana vault keeps its case", () => {
    expect(prizeChainKey("solana-mainnet", "AbC123")).toBe("https://prize-chain.invalid/solana-mainnet/AbC123");
  });
});
