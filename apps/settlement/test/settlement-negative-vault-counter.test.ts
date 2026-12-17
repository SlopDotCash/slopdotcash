import { describe, expect, it } from "vitest";
import { conservedTotals } from "../src/chain/evm/totals.ts";
const read = (free: bigint) => ({ counters: { deposited: free, paid: 0n, payoutFees: 0n, grossWithdrawn: 0n, withdrawalFees: 0n, free, reservedPrincipal: 0n, reservedFees: 0n, accruedFees: 0n, balance: 0n }, asset: `0x${"1".repeat(40)}`, decimals: 6, native: false }) as never;
describe("negative vault counter",()=>{
  it("vault totals with a negative counter do not conserve",()=>{
    expect(conservedTotals(read(-5n), { pendingMonthly: undefined, nativeBalance: undefined })).toEqual({ kind: "Refused", refusal: "NotConserved" });
    expect(conservedTotals(read(0n), { pendingMonthly: undefined, nativeBalance: undefined }).kind).toBe("Totals");
  });
});
