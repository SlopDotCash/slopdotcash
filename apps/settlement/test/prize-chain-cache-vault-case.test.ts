// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prize chain cache key", () => {
  it("keys the same EVM vault alike whatever case its 0x prefix is written in", () => {
    expect(prizeChainKey("base-mainnet", "0XAbC123")).toBe(prizeChainKey("base-mainnet", "0xabc123"));
    expect(prizeChainKey("solana-mainnet", "AbC123")).toContain("/AbC123");
  });
});
