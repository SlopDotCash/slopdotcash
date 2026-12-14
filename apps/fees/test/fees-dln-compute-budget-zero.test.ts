// spec/fees/buyback.md, "An EVM order first approves exactly its amount to the pinned bridge"
import { describe, expect, it } from "vitest";
import { computeBudgetWithin } from "../src/dln/solanaArgs.ts";

const computeBudget = "ComputeBudget111111111111111111111111111111";
const instruction = (tag: number, value: bigint, size: number) => {
  const data = new Uint8Array(1 + size);
  data[0] = tag;
  let rest = value;
  for (let i = 0; i < size; i += 1) {
    data[1 + i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return { program: computeBudget, accounts: [], data };
};

describe("computeBudgetWithin zero compute-unit limit", () => {
  it("refuses an order whose compute-unit limit is zero", () => {
    expect(computeBudgetWithin([instruction(2, 0n, 4), instruction(3, 1000n, 8)], computeBudget)).toEqual({
      kind: "Refused",
      issue: "DLN order sets a zero compute-unit limit",
    });
  });

  it("still accepts a positive limit and an absent limit", () => {
    expect(computeBudgetWithin([instruction(2, 200_000n, 4), instruction(3, 1000n, 8)], computeBudget)).toEqual({ kind: "Within" });
    expect(computeBudgetWithin([instruction(3, 1000n, 8)], computeBudget)).toEqual({ kind: "Within" });
  });
});
