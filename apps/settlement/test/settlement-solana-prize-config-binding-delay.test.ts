// spec/contracts/solanaPrize.md, "The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeConfig } from "../src/chain/solana/prize/accounts.ts";

const maxBindingDelay = 14n * 86400n;

function config(bindingDelay: bigint): Uint8Array {
  const data = new Uint8Array(298);
  data.set(accountDiscriminator("Config"), 0);
  let rest = bindingDelay < 0n ? bindingDelay + (1n << 64n) : bindingDelay;
  for (let index = 0; index < 8; index++) {
    data[168 + index] = Number(rest & 255n);
    rest >>= 8n;
  }
  return data;
}

describe("solana prize config decoding", () => {
  it(`refuses a binding delay outside zero to fourteen days (spec/contracts/solanaPrize.md, "The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct")`, () => {
    assert.strictEqual(decodeConfig(config(-1n)), undefined);
    assert.strictEqual(decodeConfig(config(maxBindingDelay + 1n)), undefined);
  });

  it(`keeps a binding delay from zero to fourteen days (spec/contracts/solanaPrize.md, "The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct")`, () => {
    assert.strictEqual(decodeConfig(config(0n))?.bindingDelay, 0n);
    assert.strictEqual(decodeConfig(config(86400n))?.bindingDelay, 86400n);
    assert.strictEqual(decodeConfig(config(maxBindingDelay))?.bindingDelay, maxBindingDelay);
  });
});
