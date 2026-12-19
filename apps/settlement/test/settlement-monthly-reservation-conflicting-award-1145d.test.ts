import { assert, describe, it } from "@effect/vitest";
import type { AwardState, Bytes32 } from "../src/chain/evm/abi.ts";
import { type MonthlyEntry, monthlyReservation } from "../src/chain/evm/monthlyRoot.ts";
import { ordinaryFeeBase } from "../src/kernels/fees.ts";

const word = (value: bigint): Bytes32 => `0x${value.toString(16).padStart(64, "0")}` as Bytes32;
const allocationDigest = word(0xd2n);
const entries: ReadonlyArray<MonthlyEntry> = [
  { actor: 11n, gross: 10_000n, sourceDigest: word(0xa1n) },
  { actor: 22n, gross: 20_000n, sourceDigest: word(0xb2n) },
];
const empty: AwardState = { actor: 0n, gross: 0n, fee: 0n, sourceDigest: word(0n), committedAt: 0n, paid: false };
const identical = (entry: MonthlyEntry): AwardState => ({
  actor: entry.actor,
  gross: entry.gross,
  fee: ordinaryFeeBase(entry.gross),
  sourceDigest: entry.sourceDigest,
  committedAt: 1n,
  paid: false,
});
const plan = (awards: ReadonlyArray<AwardState>) => monthlyReservation({ allocationDigest, entries, awards, sourceSequence: 0n });
const refused = (awards: ReadonlyArray<AwardState>): boolean => {
  try {
    plan(awards);
    return false;
  } catch (error) {
    return error instanceof RangeError && /differs from the frozen entry/u.test(error.message);
  }
};

describe("monthlyReservation existing awards", () => {
  it("excludes only an identical existing award and refuses a conflicting one for the same source", () => {
    const first = entries[0] as MonthlyEntry;
    const second = entries[1] as MonthlyEntry;
    const planned = plan([identical(first), empty]);
    assert.deepStrictEqual(
      {
        remaining: planned.remaining,
        count: planned.reservation.count,
        wholeGross: planned.reservation.wholeGross,
        remainingGross: planned.reservation.remainingGross,
        conflictingActor: refused([{ ...identical(first), actor: 99n }, empty]),
        conflictingGross: refused([{ ...identical(first), gross: first.gross + 1n, fee: ordinaryFeeBase(first.gross + 1n) }, empty]),
        conflictingSource: refused([{ ...identical(first), sourceDigest: word(0xc3n) }, empty]),
        conflictingFee: refused([{ ...identical(first), fee: ordinaryFeeBase(first.gross) + 1n }, empty]),
        partialAward: refused([{ ...empty, gross: first.gross }, empty]),
        secondIdentical: plan([empty, identical(second)]).remaining,
      },
      {
        remaining: [second],
        count: 1,
        wholeGross: 30_000n,
        remainingGross: 20_000n,
        conflictingActor: true,
        conflictingGross: true,
        conflictingSource: true,
        conflictingFee: true,
        partialAward: true,
        secondIdentical: [first],
      },
    );
  });
});
