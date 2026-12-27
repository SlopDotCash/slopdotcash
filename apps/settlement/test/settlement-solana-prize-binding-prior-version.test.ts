// spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeBinding } from "../src/chain/solana/prize/accounts.ts";

function binding(latest: bigint, prior: bigint): Uint8Array {
  const data = new Uint8Array(220);
  data.set(accountDiscriminator("Binding"), 0);
  const view = new DataView(data.buffer);
  view.setBigUint64(80, latest, true);
  view.setBigUint64(161, prior, true);
  return data;
}

describe("solana prize binding decoding", () => {
  it(`refuses a binding whose prior version is not below its latest (spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline")`, () => {
    assert.strictEqual(decodeBinding(binding(0n, 0n)), undefined);
    assert.strictEqual(decodeBinding(binding(1n, 1n)), undefined);
    assert.strictEqual(decodeBinding(binding(2n, 3n)), undefined);
  });

  it(`keeps a binding whose prior version is below its latest (spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline")`, () => {
    assert.strictEqual(decodeBinding(binding(1n, 0n))?.latest.version, 1n);
    assert.strictEqual(decodeBinding(binding(2n, 0n))?.prior.version, 0n);
    assert.strictEqual(decodeBinding(binding(2n, 1n))?.prior.version, 1n);
  });
});
