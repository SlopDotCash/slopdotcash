// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prize chain cache key", () => {
  it("keys one EVM vault once whatever case its prefix and digits arrive in", () => {
    const lower = prizeChainKey("base-mainnet", "0xabcdef0000000000000000000000000000000001");
    expect(prizeChainKey("base-mainnet", "0XABCDEF0000000000000000000000000000000001")).toBe(lower);
    expect(prizeChainKey("base-mainnet", "0xABCDEF0000000000000000000000000000000001")).toBe(lower);
  });

  it("keeps a non-EVM vault spelling case-sensitive", () => {
    expect(prizeChainKey("solana-mainnet", "AbC")).not.toBe(prizeChainKey("solana-mainnet", "abc"));
  });
});
