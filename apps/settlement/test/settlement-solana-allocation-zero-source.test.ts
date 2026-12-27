// spec/settlement/monthlyCommitment.md, "Solana signs one freeze time and refuses a month whose source is already consumed"
import { assert, describe, it } from "@effect/vitest";
import { solanaAllocationRoot, type MonthlyEntry } from "../src/chain/solana/allocationRoot.ts";
import { digestOf, type U64 } from "../src/chain/solana/bytes.ts";

const source = (byte: number) => digestOf(new Uint8Array(32).fill(byte))!;
const entry = (actor: bigint, gross: bigint, byte: number): MonthlyEntry => ({ actor: actor as U64, gross: gross as U64, source: source(byte) });

describe("solana monthly allocation leaves", () => {
  it(`refuses a leaf naming no source (spec/settlement/monthlyCommitment.md, "Solana signs one freeze time and refuses a month whose source is already consumed")`, () => {
    assert.deepStrictEqual(solanaAllocationRoot([entry(1n, 100n, 0)]), { kind: "refused", issue: "invalidAward" });
    assert.deepStrictEqual(solanaAllocationRoot([entry(1n, 100n, 7), entry(2n, 50n, 0)]), { kind: "refused", issue: "invalidAward" });
  });

  it(`keeps leaves naming a source (spec/settlement/monthlyCommitment.md, "Solana signs one freeze time and refuses a month whose source is already consumed")`, () => {
    const built = solanaAllocationRoot([entry(1n, 100n, 7), entry(2n, 50n, 9)]);
    assert.strictEqual(built.kind, "built");
    if (built.kind === "built") {
      assert.strictEqual(built.tree.count, 2);
      assert.strictEqual(built.tree.total, 150n);
    }
  });
});
