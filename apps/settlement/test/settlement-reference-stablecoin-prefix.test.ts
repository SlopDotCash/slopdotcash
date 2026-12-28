// spec/settlement/publicRecords.md, "The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart"
import { assert, describe, it } from "@effect/vitest";
import { referenceStablecoin } from "../src/public/records.vibe";

describe("referenceStablecoin", () => {
  it('a reference stablecoin recorded with an uppercase 0X prefix is still the reference stablecoin (spec/settlement/publicRecords.md, "The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart")', () => {
    assert.strictEqual(referenceStablecoin("base-mainnet", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6), true);
    assert.strictEqual(referenceStablecoin("base-mainnet", "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", 6), true);
    assert.strictEqual(referenceStablecoin("base-mainnet", "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", 18), false);
    assert.strictEqual(referenceStablecoin("solana-mainnet", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6), true);
    assert.strictEqual(referenceStablecoin("solana-mainnet", "epjfWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6), false);
  });
});
