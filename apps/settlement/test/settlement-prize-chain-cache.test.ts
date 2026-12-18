// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prize chain cache key", () => {
  it("names one EVM vault the same whatever case its prefix and digits arrive in", () => {
    expect(prizeChainKey("base-mainnet", "0XABCDEF00000000000000000000000000000000AB")).toBe(
      prizeChainKey("base-mainnet", "0xabcdef00000000000000000000000000000000ab"),
    );
  });

  it("keeps a case-sensitive Solana vault exactly as written", () => {
    expect(prizeChainKey("solana-mainnet", "AbC1111111111111111111111111111111111111")).toContain("AbC1111111111111111111111111111111111111");
  });
});
