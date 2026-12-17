// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { Arbitrary } from "effect";
import { contract } from "vibestack/testing";
import { wholePrizeTokens } from "./prizeTokens.ts";

const cases: ReadonlyArray<readonly [bigint, number, bigint]> = [
  [100n, 6, 100_000_000n],
  [1n, 18, 1_000_000_000_000_000_000n],
  [0n, 6, 0n],
  [-5n, 6, 0n],
  [5n, -1, 0n],
  [5n, 1.5, 0n],
  [5n, 37, 0n],
  [5n, Number.NaN, 0n],
];

export const wholePrizeTokensRefuseAnUnreadableScale = contract({
  input: Arbitrary.Constant(cases),
  run: (all) => all.map(([count, decimals]) => wholePrizeTokens(count, decimals)),
  invariant: (all, outcomes) => all.every(([, , expected], index) => outcomes[index] === expected),
});
