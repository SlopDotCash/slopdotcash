// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"; an UnusedWithdrawn event's net and fee sum to its gross, so cumulative withdrawal fees are included within cumulative gross withdrawn
import { assert, describe, it } from "@effect/vitest";
import type { EvmAddress } from "../src/chain/evm/abi.ts";
import { type VaultTotalsRead, conservedTotals } from "../src/chain/evm/totals.ts";

const readWith = (withdrawalFees: bigint): VaultTotalsRead => ({
  counters: {
    deposited: 100n,
    paid: 0n,
    payoutFees: 0n,
    grossWithdrawn: 100n,
    withdrawalFees,
    free: 0n,
    reservedPrincipal: 0n,
    reservedFees: 0n,
    accruedFees: 0n,
    balance: 0n,
  },
  asset: "0x0000000000000000000000000000000000000001" as EvmAddress,
  decimals: 6,
  native: false,
});

describe("vault totals withdrawal fees", () => {
  it("refuses withdrawal fees above the gross they were taken from", () => {
    assert.deepStrictEqual(conservedTotals(readWith(101n), { pendingMonthly: undefined, nativeBalance: undefined }), { kind: "Refused", refusal: "NotConserved" });
  });

  it("still accepts withdrawal fees within the gross withdrawn", () => {
    assert.strictEqual(conservedTotals(readWith(25n), { pendingMonthly: undefined, nativeBalance: undefined }).kind, "Totals");
    assert.strictEqual(conservedTotals(readWith(100n), { pendingMonthly: undefined, nativeBalance: undefined }).kind, "Totals");
    assert.strictEqual(conservedTotals(readWith(0n), { pendingMonthly: undefined, nativeBalance: undefined }).kind, "Totals");
  });
});
