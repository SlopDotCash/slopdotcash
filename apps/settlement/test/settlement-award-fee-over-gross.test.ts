import { describe, expect, it } from "vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeAward } from "../src/chain/solana/prize/accounts.ts";
function awardBytes(gross: bigint, fee: bigint): Uint8Array {
  const data = new Uint8Array(107);
  data.set(accountDiscriminator("Award"), 0);
  const view = new DataView(data.buffer);
  view.setBigUint64(80, gross, true);
  view.setBigUint64(88, fee, true);
  return data;
}
describe("award fee over gross", () => {
  it("an award whose fee exceeds its gross does not decode", () => {
    expect(decodeAward(awardBytes(10n, 11n))).toBeUndefined();
    expect(decodeAward(awardBytes(10n, 1n))?.gross).toBe(10n);
  });
});
