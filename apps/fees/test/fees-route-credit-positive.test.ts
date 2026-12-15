// spec/fees/conversion.md, "A token is converted from the wallet's observed balance; native fees only from finalized receipts, and gas top-ups never are"
import { describe, expect, it } from "vitest";
import { routeTokenCredit } from "../src/kernels/routeCredit.ts";

const balance = (accountIndex: number, mint: number, amount: bigint) => ({ accountIndex, owner: 1, mint, programId: 7, amount });
const before = [balance(0, 2, 10n), balance(1, 3, 10n)];

describe("route token credit", () => {
  it("refuses a negative credit under a negative minimum out", () => {
    const after = [balance(0, 2, 0n), balance(1, 3, 5n)];
    expect(routeTokenCredit(before, after, 0, 1, 1, 2, 3, 7, 7, false, 10n, -10n)).toEqual({ error: 3, amount: 0n });
    expect(routeTokenCredit(before, after, 0, 1, 1, 2, 3, 7, 7, false, -10n, 1n)).toEqual({ error: 3, amount: 0n });
  });
  it("still credits a positive amount out", () => {
    const after = [balance(0, 2, 0n), balance(1, 3, 15n)];
    expect(routeTokenCredit(before, after, 0, 1, 1, 2, 3, 7, 7, false, 10n, 5n)).toEqual({ error: 0, amount: 5n });
  });
});
