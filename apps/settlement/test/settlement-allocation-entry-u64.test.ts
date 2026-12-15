// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { solanaAllocationRoot } from "../src/chain/solana/allocationRoot.ts";
const entry = (gross: bigint) => ({ actor: 1n as never, gross: gross as never, source: "aa".repeat(32) as never });
describe("allocation entry u64", () => {
  it("a gross past u64 is an invalid award, not a built root", () => {
    expect(solanaAllocationRoot([entry((1n << 64n) + 5n)])).toEqual({ kind: "refused", issue: "invalidAward" });
    expect(solanaAllocationRoot([entry(-1n)])).toEqual({ kind: "refused", issue: "invalidAward" });
  });
  it("a gross inside u64 still builds", () => {
    const built = solanaAllocationRoot([entry(5n)]);
    expect(built.kind).toBe("built");
    if (built.kind === "built") expect(built.tree.total).toBe(5n);
  });
});
