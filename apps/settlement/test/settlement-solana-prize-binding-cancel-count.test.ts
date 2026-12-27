// spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeBinding } from "../src/chain/solana/prize/accounts.ts";

function binding(cancelCount: number): Uint8Array {
  const data = new Uint8Array(220);
  data.set(accountDiscriminator("Binding"), 0);
  data[218] = cancelCount;
  return data;
}

describe("solana prize binding decoding", () => {
  it('refuses a binding cancelled more times than the cap allows (spec/contracts/solanaPrize.md, "at most three counted cancels between payments")', () => {
    assert.strictEqual(decodeBinding(binding(4)), undefined);
    assert.strictEqual(decodeBinding(binding(255)), undefined);
  });

  it('keeps a binding at or below the cancel cap (spec/contracts/solanaPrize.md, "at most three counted cancels between payments")', () => {
    assert.strictEqual(decodeBinding(binding(3))?.cancelCount, 3);
    assert.strictEqual(decodeBinding(binding(0))?.cancelCount, 0);
  });
});
