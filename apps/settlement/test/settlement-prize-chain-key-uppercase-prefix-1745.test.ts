// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { assert, describe, it } from "@effect/vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prizeChainKey", () => {
  it("gives one vault one cache key however its hex prefix is cased", () => {
    const lower = prizeChainKey("base-mainnet", "0xabcdef0000000000000000000000000000000001");
    assert.strictEqual(prizeChainKey("base-mainnet", "0XABCDEF0000000000000000000000000000000001"), lower);
    assert.strictEqual(prizeChainKey("base-mainnet", "0xABCDEF0000000000000000000000000000000001"), lower);
  });

  it("keeps a non-hex vault name as written", () => {
    assert.strictEqual(prizeChainKey("solana-mainnet", "VaultABC"), "https://prize-chain.invalid/solana-mainnet/VaultABC");
  });
});
