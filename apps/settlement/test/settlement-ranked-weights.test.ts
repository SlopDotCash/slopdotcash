// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { expect, test } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

test('one actor named twice in prize weights is ranked once (spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance")', () => {
  const ranked = rankedWeights([
    { githubId: "7", login: "seven", points: 10 },
    { githubId: "7", login: "seven", points: 30 },
    { githubId: "8", login: "eight", points: 20 },
  ], new Set());
  expect(ranked.map((weight) => [weight.githubId, weight.points])).toEqual([["7", 30], ["8", 20]]);
});
