import { assert, describe, it } from "@effect/vitest";
import { wholePrizeTokens } from "../src/kernels/prizeTokens.ts";

describe("wholePrizeTokens decimals", () => {
  it('a decimals count that cannot name a token scale yields no base units (spec/settlement/prizePots.md, "A pot pays in the network\'s stablecoin or a reviewed project token")', () => {
    assert.deepStrictEqual(
      [wholePrizeTokens(2n, 6), wholePrizeTokens(2n, 0), wholePrizeTokens(2n, -1), wholePrizeTokens(2n, 1.5), wholePrizeTokens(2n, Number.NaN), wholePrizeTokens(2n, 256)],
      [2000000n, 2n, 0n, 0n, 0n, 0n],
    );
  });
});
