// spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodePicksBatch } from "../src/chain/solana/prize/accounts.ts";

function batch(total: bigint, awarded: bigint): Uint8Array {
  const data = new Uint8Array(106);
  data.set(accountDiscriminator("PicksBatch"), 0);
  const put = (at: number, value: bigint) => {
    let rest = value;
    for (let index = 0; index < 8; index++) {
      data[at + index] = Number(rest & 255n);
      rest >>= 8n;
    }
  };
  put(76, total);
  put(96, awarded);
  return data;
}

describe("solana prize picks batch decoding", () => {
  it(`refuses a picks batch awarded above its total (spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time")`, () => {
    assert.strictEqual(decodePicksBatch(batch(100n, 101n)), undefined);
    assert.strictEqual(decodePicksBatch(batch(0n, 1n)), undefined);
  });

  it(`keeps a picks batch awarded at or below its total (spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time")`, () => {
    assert.strictEqual(decodePicksBatch(batch(100n, 100n))?.awarded, 100n);
    assert.strictEqual(decodePicksBatch(batch(100n, 0n))?.total, 100n);
    assert.strictEqual(decodePicksBatch(batch(0n, 0n))?.awarded, 0n);
  });
});
