// spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeAward } from "../src/chain/solana/prize/accounts.ts";

function award(fields: { actorId?: bigint; gross?: bigint; fee?: bigint; committedAt?: bigint; paid?: boolean; reclaimed?: boolean }): Uint8Array {
  const data = new Uint8Array(107);
  data.set(accountDiscriminator("Award"), 0);
  const put = (at: number, value: bigint) => {
    for (let index = 0; index < 8; index++) data[at + index] = Number((value >> BigInt(index * 8)) & 255n);
  };
  put(72, fields.actorId ?? 1n);
  put(80, fields.gross ?? 100n);
  put(88, fields.fee ?? 2n);
  put(96, fields.committedAt ?? 1000n);
  data[104] = fields.paid ? 1 : 0;
  data[105] = fields.reclaimed ? 1 : 0;
  return data;
}

describe("solana prize award decoding", () => {
  it('refuses a solana prize award the vault cannot hold (spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award\'s clock is its list\'s commit time")', () => {
    assert.strictEqual(decodeAward(award({ actorId: 0n })), undefined);
    assert.strictEqual(decodeAward(award({ gross: 0n, fee: 0n })), undefined);
    assert.strictEqual(decodeAward(award({ gross: 100n, fee: 101n })), undefined);
    assert.strictEqual(decodeAward(award({ committedAt: 0n })), undefined);
    assert.strictEqual(decodeAward(award({ paid: true, reclaimed: true })), undefined);
  });

  it('keeps a well-formed solana prize award, paid or reclaimed but not both (spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award\'s clock is its list\'s commit time")', () => {
    assert.strictEqual(decodeAward(award({}))?.gross, 100n);
    assert.strictEqual(decodeAward(award({ gross: 1n, fee: 1n, paid: true }))?.paid, true);
    assert.strictEqual(decodeAward(award({ reclaimed: true }))?.reclaimed, true);
  });
});
