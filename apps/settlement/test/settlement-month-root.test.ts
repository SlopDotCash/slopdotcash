import { expect, it } from "vitest";
import type { Bytes32 } from "../src/chain/evm/abi.ts";
import { allocationRoot, sumTree } from "../src/chain/evm/monthlyRoot.ts";
import { solanaAllocationRoot } from "../src/chain/solana/allocationRoot.ts";
import { type Digest, type U64, u64 } from "../src/chain/solana/bytes.ts";

const month = [
  [1001n, 1_250_000n],
  [20_240n, 730_500_000n],
  [202_660_855n, 88n],
  [340_747_008n, 41_000_007n],
  [361_448_107n, 9_999_999n],
] as const;

function sourceOf(index: number): string {
  return (index + 1).toString(16).padStart(2, "0").repeat(32);
}

function amount(value: bigint): U64 {
  const found = u64(value);
  if (found === undefined) throw new Error("not a u64");
  return found;
}

it(`A month with nobody held keeps the root it had before parts could be closed, on EVM and Solana (spec/settlement/payoutHoldGate.md, "A signed month is published with a held account's part closed")`, () => {
  const evm = month.map(([actor, gross], index) => ({ actor, gross, sourceDigest: `0x${sourceOf(index)}` as Bytes32 }));
  const solana = month.map(([actor, gross], index) => ({ actor: amount(actor), gross: amount(gross), source: sourceOf(index) as Digest }));
  expect(allocationRoot(evm)).toBe("0x04aa02ce13cc79624fe709d8a7553067adc237202fda68bac9fcf868e1b0d62e");
  expect(sumTree(evm).root).toStrictEqual({ hash: "0x7dd9aec86a368a7c200df1e519b71c9be467c353962710dae5ed8bd7f5daaec8", total: 782_750_094n });
  expect(solanaAllocationRoot(solana)).toMatchObject({ kind: "built", tree: { root: "f74f738d619e650d6752e4ed5d4444f2488166a41107b1e16f939abb0ab1e362", total: 782_750_094n, count: 5 } });
});
