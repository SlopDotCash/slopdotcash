// spec/settlement/escrow.md, "A proven leaf reclassifies pool gross into one award without debiting free funds"
import { assert, describe, it } from "@effect/vitest";
import type { Hex } from "../src/chain/evm/abi.ts";
import { decodeMonthlyReserve } from "../src/chain/evm/monthlyRoot.ts";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const digest = "ab".repeat(32);
const reserve = (total: bigint, remaining: bigint) =>
  `0x${digest}${word(total)}${word(remaining)}${word(1n)}${word(1n)}` as Hex;
const root = `0x${digest}` as Hex;

describe("monthly reserve decoding", () => {
  it('refuses a monthly reserve whose remaining gross exceeds its total (spec/settlement/escrow.md, "A proven leaf reclassifies pool gross into one award without debiting free funds")', () => {
    assert.strictEqual(decodeMonthlyReserve({ root, reserve: reserve(10n, 11n) }), undefined);
    assert.strictEqual(decodeMonthlyReserve({ root, reserve: reserve(0n, 1n) }), undefined);
  });

  it('keeps a monthly reserve whose remaining gross is within its total (spec/settlement/escrow.md, "A proven leaf reclassifies pool gross into one award without debiting free funds")', () => {
    assert.strictEqual(decodeMonthlyReserve({ root, reserve: reserve(10n, 10n) })?.remaining, 10n);
    assert.strictEqual(decodeMonthlyReserve({ root, reserve: reserve(10n, 0n) })?.remaining, 0n);
    assert.strictEqual(decodeMonthlyReserve({ root, reserve: reserve(0n, 0n) })?.total, 0n);
  });
});
