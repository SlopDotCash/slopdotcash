// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe("rankedWeights duplicate actors", () => {
  it("sums one actor's rows into one ranked weight", () => {
    const ranked = rankedWeights(
      [
        { githubId: "42", login: "alice", points: 30 },
        { githubId: "7", login: "bob", points: 50 },
        { githubId: "42", login: "alice-renamed", points: 40 },
      ],
      new Set(),
    );
    expect(ranked).toEqual([
      { githubId: "42", login: "alice-renamed", points: 70 },
      { githubId: "7", login: "bob", points: 50 },
    ]);
  });

  it("keeps exclusion, invalid rows and tie order", () => {
    const ranked = rankedWeights(
      [
        { githubId: "9", login: "nine", points: 10 },
        { githubId: "3", login: "three", points: 10 },
        { githubId: "5", login: "excluded", points: 99 },
        { githubId: "0", login: "zero", points: 99 },
        { githubId: "5", login: "excluded-again", points: 1 },
      ],
      new Set(["5"]),
    );
    expect(ranked.map((weight) => weight.githubId)).toEqual(["3", "9"]);
  });
});
