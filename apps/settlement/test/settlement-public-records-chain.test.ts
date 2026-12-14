// spec/settlement/publicRecords.md, "A paid row is published only with its finalized payment event"
import { assert, describe, it } from "@effect/vitest";
import { networkChainMatches } from "../src/public/records.vibe";

describe("networkChainMatches", () => {
  it('refuses a public payment record whose chain is not the chain of its network (spec/settlement/publicRecords.md, "A paid row is published only with its finalized payment event")', () => {
    assert.strictEqual(networkChainMatches("base-mainnet", "base"), true);
    assert.strictEqual(networkChainMatches("base-sepolia", "base"), true);
    assert.strictEqual(networkChainMatches("solana-mainnet", "solana"), true);
    assert.strictEqual(networkChainMatches("ethereum", "ethereum"), true);
    assert.strictEqual(networkChainMatches("robinhood-mainnet", "robinhood"), true);
    assert.strictEqual(networkChainMatches("base-mainnet", "solana"), false);
    assert.strictEqual(networkChainMatches("solana-mainnet", "base"), false);
    assert.strictEqual(networkChainMatches("ethereum", "base"), false);
    assert.strictEqual(networkChainMatches("unknown-network", "base"), false);
    assert.strictEqual(networkChainMatches("base-mainnet", "unknown-chain"), false);
  });
});
