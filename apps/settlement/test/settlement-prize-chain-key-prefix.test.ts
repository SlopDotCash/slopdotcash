// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prize chain cache key", () => {
  it("keys a vault recorded with an uppercase 0X prefix like its 0x spelling", () => {
    expect(prizeChainKey("base-mainnet", "0X4F891B8C3D3FAB9150FCDC94176B96863CD02899")).toBe(
      prizeChainKey("base-mainnet", "0x4f891b8c3d3fab9150fcdc94176b96863cd02899"),
    );
  });

  it("keeps Solana vault spellings case-sensitive", () => {
    expect(prizeChainKey("solana-mainnet", "AbC")).not.toBe(prizeChainKey("solana-mainnet", "aBc"));
  });
});
