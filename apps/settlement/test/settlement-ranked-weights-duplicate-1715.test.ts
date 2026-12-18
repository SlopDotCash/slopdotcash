// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe("rankedWeights", () => {
  it("ranks a duplicated actor once, at its highest weight", () => {
    const ranked = rankedWeights(
      [
        { githubId: "42", login: "dup-low", points: 10 },
        { githubId: "7", login: "other", points: 20 },
        { githubId: "42", login: "dup-high", points: 30 },
      ],
      new Set(),
    );
    expect(ranked.map((weight) => [weight.githubId, weight.login, weight.points])).toEqual([
      ["42", "dup-high", 30],
      ["7", "other", 20],
    ]);
  });
});
