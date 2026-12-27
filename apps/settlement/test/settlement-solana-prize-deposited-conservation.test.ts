// spec/contracts/solanaPrize.md, "Every credited unit stays in exactly one bucket and the vault covers them all"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodePrize } from "../src/chain/solana/prize/accounts.ts";

// free@137 reservedLists@145 reservedPrincipal@153 reservedFees@161
// totalDeposited@177 totalPaid@185 totalPayoutFees@193 totalWithdrawn@201
function prize(buckets: ReadonlyArray<bigint>, deposited: bigint): Uint8Array {
  const data = new Uint8Array(256);
  data.set(accountDiscriminator("Prize"), 0);
  const view = new DataView(data.buffer);
  const offsets = [137, 145, 153, 161, 185, 193, 201];
  buckets.forEach((value, index) => view.setBigUint64(offsets[index], value, true));
  view.setBigUint64(177, deposited, true);
  return data;
}

describe("solana prize decoding", () => {
  it(`refuses a prize whose deposited total is not the sum of its buckets (spec/contracts/solanaPrize.md, "Every credited unit stays in exactly one bucket and the vault covers them all")`, () => {
    assert.strictEqual(decodePrize(prize([100n, 0n, 0n, 0n, 0n, 0n, 0n], 99n)), undefined);
    assert.strictEqual(decodePrize(prize([40n, 20n, 10n, 1n, 20n, 1n, 8n], 101n)), undefined);
    assert.strictEqual(decodePrize(prize([0n, 0n, 0n, 0n, 0n, 0n, 5n], 0n)), undefined);
  });

  it(`keeps a prize whose buckets account for every deposited unit (spec/contracts/solanaPrize.md, "Every credited unit stays in exactly one bucket and the vault covers them all")`, () => {
    assert.strictEqual(decodePrize(prize([0n, 0n, 0n, 0n, 0n, 0n, 0n], 0n))?.totalDeposited, 0n);
    assert.strictEqual(decodePrize(prize([100n, 0n, 0n, 0n, 0n, 0n, 0n], 100n))?.free, 100n);
    assert.strictEqual(decodePrize(prize([40n, 20n, 10n, 1n, 20n, 1n, 8n], 100n))?.totalWithdrawn, 8n);
  });
});
