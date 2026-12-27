// spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeBinding } from "../src/chain/solana/prize/accounts.ts";

function binding(actorId: bigint, activatesAt: bigint, claimByte: number): Uint8Array {
  const data = new Uint8Array(220);
  data.set(accountDiscriminator("Binding"), 0);
  const view = new DataView(data.buffer);
  view.setBigUint64(40, actorId, true);
  view.setBigUint64(80, 1n, true);
  data[88] = claimByte;
  view.setBigInt64(120, activatesAt, true);
  return data;
}

describe("solana prize binding decoding", () => {
  it(`refuses a binding with no actor, no activation time, or no claim digest (spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline")`, () => {
    assert.strictEqual(decodeBinding(binding(0n, 1_000n, 1)), undefined);
    assert.strictEqual(decodeBinding(binding(9n, 0n, 1)), undefined);
    assert.strictEqual(decodeBinding(binding(9n, -1n, 1)), undefined);
    assert.strictEqual(decodeBinding(binding(9n, 1_000n, 0)), undefined);
  });

  it(`keeps a binding the program can hold (spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline")`, () => {
    assert.strictEqual(decodeBinding(binding(9n, 1_000n, 1))?.actorId, 9n);
    assert.strictEqual(decodeBinding(binding(1n, 1n, 1))?.latest.activatesAt, 1n);
  });
});
