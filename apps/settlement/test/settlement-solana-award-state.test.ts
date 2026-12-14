// spec/contracts/solanaEscrow.md, "Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards"
import { describe, expect, it } from "vitest";
import type { Address } from "@repo/platform/chain/solanaWire";
import { AWARD_SIZE, accountDiscriminator, decodeAward } from "../src/chain/solana/accounts.ts";
import { i64le, u64le, type I64, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards"';
const program = "7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ" as Address;

function award(fields: { readonly gross?: bigint; readonly actor?: bigint; readonly principal?: bigint; readonly fee?: bigint; readonly paid?: number; readonly committedAt?: bigint }) {
  const data = new Uint8Array(AWARD_SIZE);
  data.set(accountDiscriminator("Obligation"), 0);
  data.set(u64le((fields.gross ?? 100n) as U64), 8);
  data.set(u64le((fields.actor ?? 7n) as U64), 112);
  data.set(u64le((fields.principal ?? 98n) as U64), 120);
  data.set(u64le((fields.fee ?? 2n) as U64), 128);
  data[136] = fields.paid ?? 0;
  data.set(i64le((fields.committedAt ?? 1700000000n) as I64), 137);
  return decodeAward({ owner: program, lamports: 1n, executable: false, data }, program);
}

describe("solana award state", () => {
  it(`decodes the obligations the escrow can hold (${citation})`, () => {
    expect(award({}).kind).toBe("decoded");
    expect(award({ gross: 1n, principal: 0n, fee: 1n }).kind).toBe("decoded");
    expect(award({ principal: 75n, fee: 25n }).kind).toBe("decoded");
    expect(award({ gross: 115n, principal: 100n, fee: 15n }).kind).toBe("decoded");
    expect(award({ gross: 40n, principal: 40n, fee: 0n }).kind).toBe("decoded");
    expect(award({ paid: 1 }).kind).toBe("decoded");
  });

  it(`refuses obligations the escrow cannot hold (${citation})`, () => {
    expect(award({ gross: 0n, principal: 0n, fee: 0n })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ actor: 0n })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ principal: 90n })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ principal: 99n })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ principal: 0n, fee: 101n })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ committedAt: 0n })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ committedAt: -5n })).toEqual({ kind: "malformed", issue: "invalidAward" });
  });
});
