// spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeSplit } from "../src/chain/solana/prize/accounts.ts";

function split(total: bigint, awarded: bigint): Uint8Array {
  const data = new Uint8Array(117);
  data.set(accountDiscriminator("Split"), 0);
  const put = (at: number, value: bigint) => {
    let rest = value;
    for (let index = 0; index < 8; index++) {
      data[at + index] = Number(rest & 255n);
      rest >>= 8n;
    }
  };
  put(72, total);
  put(104, awarded);
  return data;
}

describe("solana prize split decoding", () => {
  it('refuses a split awarded above its total (spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer\'s attestation, as the split once the window has ended and at least 72 hours before the backstop")', () => {
    assert.strictEqual(decodeSplit(split(100n, 101n)), undefined);
    assert.strictEqual(decodeSplit(split(0n, 1n)), undefined);
  });

  it('keeps a split awarded at or below its total (spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer\'s attestation, as the split once the window has ended and at least 72 hours before the backstop")', () => {
    assert.strictEqual(decodeSplit(split(100n, 100n))?.awarded, 100n);
    assert.strictEqual(decodeSplit(split(100n, 0n))?.total, 100n);
    assert.strictEqual(decodeSplit(split(0n, 0n))?.awarded, 0n);
  });
});
