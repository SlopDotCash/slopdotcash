// spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodePrize } from "../src/chain/solana/prize/accounts.ts";

const DAY = 86400n;

function prize(windowStart: bigint, windowEnd: bigint, payoutDeadline: bigint, statedAmount: bigint): Uint8Array {
  const data = new Uint8Array(256);
  data.set(accountDiscriminator("Prize"), 0);
  const put = (at: number, value: bigint) => {
    for (let index = 0; index < 8; index++) data[at + index] = Number((value >> BigInt(index * 8)) & 255n);
  };
  put(105, windowStart);
  put(113, windowEnd);
  put(121, payoutDeadline);
  put(129, statedAmount);
  return data;
}

describe("solana prize decoding", () => {
  it('refuses a solana prize whose window, stated amount or payout deadline is impossible (spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it")', () => {
    assert.strictEqual(decodePrize(prize(100n, 100n, 100n + 14n * DAY, 1n)), undefined);
    assert.strictEqual(decodePrize(prize(100n, 99n, 99n + 14n * DAY, 1n)), undefined);
    assert.strictEqual(decodePrize(prize(100n, 200n, 200n + 14n * DAY, 0n)), undefined);
    assert.strictEqual(decodePrize(prize(100n, 200n, 200n + 14n * DAY - 1n, 1n)), undefined);
    assert.strictEqual(decodePrize(prize(100n, 200n, 200n + 90n * DAY + 1n, 1n)), undefined);
  });

  it('keeps a solana prize inside the window and deadline bounds (spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it")', () => {
    assert.strictEqual(decodePrize(prize(100n, 200n, 200n + 14n * DAY, 1n))?.payoutDeadline, 200n + 14n * DAY);
    assert.strictEqual(decodePrize(prize(100n, 200n, 200n + 90n * DAY, 1n))?.statedAmount, 1n);
  });
});
