// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe("split list weights", () => {
  it("counts an actor listed twice once, at the highest weight", () => {
    const ranked = rankedWeights(
      [
        { githubId: "7", login: "ada", points: 10 },
        { githubId: "7", login: "ada", points: 30 },
        { githubId: "8", login: "bea", points: 20 },
      ],
      new Set(),
    );
    expect(ranked.map((weight) => [weight.githubId, weight.points])).toEqual([
      ["7", 30],
      ["8", 20],
    ]);
  });
  it("still ranks distinct actors by weight", () => {
    const ranked = rankedWeights(
      [
        { githubId: "8", login: "bea", points: 20 },
        { githubId: "7", login: "ada", points: 30 },
      ],
      new Set(),
    );
    expect(ranked.map((weight) => weight.githubId)).toEqual(["7", "8"]);
  });
});
