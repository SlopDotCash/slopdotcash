// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe("split list weights", () => {
  it('ranks one actor once with their weights summed (spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance")', () => {
    const ranked = rankedWeights(
      [
        { githubId: "7", login: "ada", points: 30 },
        { githubId: "8", login: "bea", points: 40 },
        { githubId: "7", login: "ada-renamed", points: 20 },
        { githubId: "9", login: "cy", points: 10 },
      ],
      new Set(["9"]),
    );
    expect(ranked).toEqual([
      { githubId: "7", login: "ada", points: 50 },
      { githubId: "8", login: "bea", points: 40 },
    ]);
  });
});
