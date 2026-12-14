// spec/contracts/evmEscrow.md, "A version-2 reservation reserves the unfunded remainder against the current source sequence"; spec/contracts/evmEscrow.md, "Each period has one root, its gross stays within the cap at admission, and the pending reserve is the sum of remainders"
import { describe, expect, it } from "vitest";
import { decodeMonthlyReserve } from "../src/chain/evm/monthlyRoot.ts";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const ROOT = `0x${"aa".repeat(32)}`;
const DIGEST = `0x${"bb".repeat(32)}`;
const ZERO = `0x${"00".repeat(32)}`;
const answers = (patch: { readonly root?: string; readonly digest?: string; readonly total?: bigint; readonly remaining?: bigint; readonly count?: bigint; readonly admittedAt?: bigint }) => ({
  root: patch.root ?? ROOT,
  reserve: `0x${(patch.digest ?? DIGEST).slice(2)}${word(patch.total ?? 100n)}${word(patch.remaining ?? 100n)}${word(patch.count ?? 2n)}${word(patch.admittedAt ?? 123n)}`,
});

describe("monthly reserve state", () => {
  it("decodes the states the vault can hold", () => {
    expect(decodeMonthlyReserve(answers({ root: ZERO, digest: ZERO, total: 0n, remaining: 0n, count: 0n, admittedAt: 0n }))).toEqual({ root: ZERO, allocationDigest: ZERO, total: 0n, remaining: 0n, count: 0, admittedAt: 0n });
    expect(decodeMonthlyReserve(answers({ digest: ZERO, total: 0n, remaining: 0n, count: 0n, admittedAt: 0n }))).toEqual({ root: ROOT, allocationDigest: ZERO, total: 0n, remaining: 0n, count: 0, admittedAt: 0n });
    expect(decodeMonthlyReserve(answers({}))).toEqual({ root: ROOT, allocationDigest: DIGEST, total: 100n, remaining: 100n, count: 2, admittedAt: 123n });
    expect(decodeMonthlyReserve(answers({ remaining: 40n }))?.remaining).toBe(40n);
    expect(decodeMonthlyReserve(answers({ remaining: 0n }))?.remaining).toBe(0n);
    expect(decodeMonthlyReserve(answers({ total: 0n, remaining: 0n, count: 0n }))?.total).toBe(0n);
    expect(decodeMonthlyReserve(answers({ total: 1n, remaining: 1n }))?.total).toBe(1n);
  });

  it("refuses reserve states the vault cannot hold", () => {
    expect(decodeMonthlyReserve(answers({ remaining: 101n }))).toBeUndefined();
    expect(decodeMonthlyReserve(answers({ digest: ZERO }))).toBeUndefined();
    expect(decodeMonthlyReserve(answers({ root: ZERO, digest: ZERO, total: 0n, remaining: 0n, count: 0n }))).toBeUndefined();
    expect(decodeMonthlyReserve(answers({ root: ZERO }))).toBeUndefined();
    expect(decodeMonthlyReserve(answers({ admittedAt: 0n }))).toBeUndefined();
    expect(decodeMonthlyReserve(answers({ count: 0n }))).toBeUndefined();
    expect(decodeMonthlyReserve(answers({ total: 0n, remaining: 0n }))).toBeUndefined();
  });
});
