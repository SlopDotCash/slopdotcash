// spec/contracts/evmEscrow.md, "Reserved principal and fees are exactly the unpaid awards, and paid totals are exactly the paid awards"; spec/contracts/evmEscrow.md, "Block time is positive"
import { describe, expect, it } from "vitest";
import { decodeAward } from "../src/chain/evm/abi.ts";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const SOURCE = `0x${"cc".repeat(32)}`;
const ZERO = `0x${"00".repeat(32)}`;
const answer = (patch: { readonly actor?: bigint; readonly gross?: bigint; readonly fee?: bigint; readonly source?: string; readonly committedAt?: bigint; readonly paid?: boolean }) =>
  `0x${word(patch.actor ?? 7n)}${word(patch.gross ?? 100n)}${word(patch.fee ?? 2n)}${(patch.source ?? SOURCE).slice(2)}${word(patch.committedAt ?? 123n)}${word(patch.paid === true ? 1n : 0n)}`;
const empty = { actor: 0n, gross: 0n, fee: 0n, source: ZERO, committedAt: 0n, paid: false };

describe("award state", () => {
  it("decodes the states the vault can hold", () => {
    expect(decodeAward(answer(empty))).toEqual({ actor: 0n, gross: 0n, fee: 0n, sourceDigest: ZERO, committedAt: 0n, paid: false });
    expect(decodeAward(answer({}))).toEqual({ actor: 7n, gross: 100n, fee: 2n, sourceDigest: SOURCE, committedAt: 123n, paid: false });
    expect(decodeAward(answer({ gross: 1n, fee: 1n }))?.fee).toBe(1n);
    expect(decodeAward(answer({ gross: 49n, fee: 0n }))?.fee).toBe(0n);
    expect(decodeAward(answer({ fee: 25n }))?.fee).toBe(25n);
    expect(decodeAward(answer({ gross: 115n, fee: 15n }))?.gross).toBe(115n);
    expect(decodeAward(answer({ paid: true }))?.paid).toBe(true);
  });

  it("refuses partial award states the vault cannot hold", () => {
    expect(decodeAward(answer({ ...empty, gross: 100n }))).toBeUndefined();
    expect(decodeAward(answer({ ...empty, fee: 2n }))).toBeUndefined();
    expect(decodeAward(answer({ ...empty, source: SOURCE }))).toBeUndefined();
    expect(decodeAward(answer({ ...empty, committedAt: 123n }))).toBeUndefined();
    expect(decodeAward(answer({ ...empty, paid: true }))).toBeUndefined();
    expect(decodeAward(answer({ gross: 0n, fee: 0n }))).toBeUndefined();
    expect(decodeAward(answer({ source: ZERO }))).toBeUndefined();
    expect(decodeAward(answer({ committedAt: 0n }))).toBeUndefined();
    expect(decodeAward(answer({ fee: 101n }))).toBeUndefined();
  });
});
