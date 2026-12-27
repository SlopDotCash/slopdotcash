// spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeStaging } from "../src/chain/solana/prize/accounts.ts";

function staging(count: number): Uint8Array {
  const data = new Uint8Array(437);
  data.set(accountDiscriminator("Staging"), 0);
  new DataView(data.buffer).setUint32(72, count, true);
  return data;
}

describe("solana prize staging decoding", () => {
  it(`refuses a staging account holding more than five hundred entries (spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before")`, () => {
    assert.strictEqual(decodeStaging(staging(501)), undefined);
    assert.strictEqual(decodeStaging(staging(1000)), undefined);
  });

  it(`keeps a staging account holding at most five hundred entries (spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before")`, () => {
    assert.strictEqual(decodeStaging(staging(0))?.count, 0);
    assert.strictEqual(decodeStaging(staging(500))?.count, 500);
  });
});
