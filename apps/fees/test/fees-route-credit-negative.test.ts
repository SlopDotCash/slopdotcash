// spec/fees/conversion.md, "A token is converted from the wallet's observed balance; native fees only from finalized receipts, and gas top-ups never are"
import { describe, expect, it } from "vitest";
import { routeTokenCredit } from "../src/kernels/routeCredit.ts";

const balance = (accountIndex: number, mint: number, amount: bigint) => ({ accountIndex, owner: 1, mint, programId: 2, amount });
const before = [balance(0, 10, 0n), balance(1, 11, 0n)];
const after = [balance(0, 10, 50n), balance(1, 11, 10n)];

describe("route token credit amounts", () => {
  it("rejects a negative amount in or minimum out", () => {
    expect(routeTokenCredit(before, after, 0, 1, 1, 10, 11, 2, 2, false, -50n, -5n)).toEqual({ error: 3, amount: 0n });
    expect(routeTokenCredit(before, after, 0, 1, 1, 10, 11, 2, 2, false, -50n, 5n).error).toBe(3);
  });
});
