// spec/contracts/evmEscrow.md, "Every credited unit stays in exactly one bucket and the asset balance covers them all"
import { describe, expect, it } from "vitest";
import type { EvmAddress } from "../src/chain/evm/abi.ts";
import { type VaultCounters, conservedTotals } from "../src/chain/evm/totals.ts";

const asset = `0x${"22".repeat(20)}` as EvmAddress;
const counters = (patch: Partial<VaultCounters>): VaultCounters => ({
  deposited: 1000n, paid: 300n, payoutFees: 6n, grossWithdrawn: 100n, withdrawalFees: 2n,
  free: 441n, reservedPrincipal: 150n, reservedFees: 3n, accruedFees: 8n, balance: 602n, ...patch,
});
const read = (value: VaultCounters) => conservedTotals({ counters: value, asset, decimals: 6, native: false }, { pendingMonthly: undefined, nativeBalance: undefined });

describe("conservedTotals", () => {
  it("accepts counters whose fees are accounted for", () => {
    expect(read(counters({})).kind).toBe("Totals");
    expect(read(counters({ accruedFees: 0n, balance: 594n })).kind).toBe("Totals");
    expect(read({ deposited: 1n, paid: 0n, payoutFees: 0n, grossWithdrawn: 1n, withdrawalFees: 1n, free: 0n, reservedPrincipal: 0n, reservedFees: 0n, accruedFees: 1n, balance: 1n }).kind).toBe("Totals");
    // The withdrawal fee is ceil(gross / 50) (EscrowMath.payoutFee), so the smallest withdrawals still
    // charge 1: gross 49 with fee 1 is holdable, gross 49 with fee 0 is not.
    expect(read({ deposited: 49n, paid: 0n, payoutFees: 0n, grossWithdrawn: 49n, withdrawalFees: 1n, free: 0n, reservedPrincipal: 0n, reservedFees: 0n, accruedFees: 1n, balance: 1n }).kind).toBe("Totals");
  });

  it("refuses fee counters the vault cannot hold", () => {
    expect(read(counters({ withdrawalFees: 101n })).kind).toBe("Refused");
    expect(read(counters({ accruedFees: 9n, balance: 603n })).kind).toBe("Refused");
    expect(read(counters({ withdrawalFees: 0n, accruedFees: 6n, balance: 600n })).kind).toBe("Refused");
    expect(read({ deposited: 49n, paid: 0n, payoutFees: 0n, grossWithdrawn: 49n, withdrawalFees: 0n, free: 0n, reservedPrincipal: 0n, reservedFees: 0n, accruedFees: 0n, balance: 0n }).kind).toBe("Refused");
  });
});
