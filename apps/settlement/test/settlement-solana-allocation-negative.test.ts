// spec/settlement/monthlyCommitment.md, "Solana signs one freeze time and refuses a month whose source is already consumed"
import { describe, expect, it } from "vitest";
import type { Digest, U64 } from "../src/chain/solana/bytes.ts";
import { provenRoot, solanaAllocationRoot, sumNode } from "../src/chain/solana/allocationRoot.ts";

const source = "aa".repeat(32) as Digest;
const entry = (actor: bigint, gross: bigint) => ({ actor: actor as U64, gross: gross as U64, source });

describe("solanaAllocationRoot", () => {
  it("builds a tree for a positive entry", () => {
    expect(solanaAllocationRoot([entry(1n, 5n)]).kind).toBe("built");
  });

  it("refuses a negative actor or gross instead of wrapping it into u64", () => {
    expect(solanaAllocationRoot([entry(-1n, 5n)])).toEqual({ kind: "refused", issue: "invalidAward" });
    expect(solanaAllocationRoot([entry(1n, -5n)])).toEqual({ kind: "refused", issue: "invalidAward" });
    expect(provenRoot(entry(-1n, 5n), 0, 1, [])).toBeUndefined();
    expect(sumNode({ hash: source, total: -5n as U64 }, { hash: source, total: 10n as U64 })).toBeUndefined();
  });
});
