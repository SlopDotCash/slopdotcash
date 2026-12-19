// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { assert, describe, it } from "@effect/vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prizeChainKey", () => {
  it("a lone surrogate in the network or vault names a key instead of throwing", () => {
    assert.strictEqual(
      prizeChainKey("base\uD800", "0xABC"),
      "https://prize-chain.invalid/base%EF%BF%BD/0xabc",
    );
    assert.strictEqual(
      prizeChainKey("solana-mainnet", "vault\uD800"),
      "https://prize-chain.invalid/solana-mainnet/vault%EF%BF%BD",
    );
    assert.strictEqual(
      prizeChainKey("base-mainnet", "0xABC"),
      "https://prize-chain.invalid/base-mainnet/0xabc",
    );
  });
});
