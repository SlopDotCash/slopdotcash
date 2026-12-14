// spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { describe, expect, it } from "vitest";
import type { EvmAddress } from "../src/chain/evm/abi.ts";
import { type VaultCounters, conservedTotals } from "../src/chain/evm/totals.ts";

const asset = `0x${"22".repeat(20)}` as EvmAddress;
const counters = (patch: Partial<VaultCounters>): VaultCounters => ({
  deposited: 10n, paid: 0n, payoutFees: 0n, grossWithdrawn: 0n, withdrawalFees: 0n,
  free: 10n, reservedPrincipal: 0n, reservedFees: 0n, accruedFees: 0n, balance: 10n, ...patch,
});
const read = (value: VaultCounters) => conservedTotals({ counters: value, asset, decimals: 6, native: false }, { pendingMonthly: undefined, nativeBalance: undefined });

describe("conservedTotals", () => {
  it("accepts counters that conserve", () => {
    expect(read(counters({})).kind).toBe("Totals");
  });

  it("refuses negative counters even when they balance", () => {
    expect(read(counters({ deposited: -10n, free: -10n, balance: 0n })).kind).toBe("Refused");
    expect(read(counters({ accruedFees: -1n })).kind).toBe("Refused");
  });
});
