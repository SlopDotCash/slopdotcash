// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe("rankedWeights accounts", () => {
  it("ranks one weight per GitHub account, the highest named", () => {
    const ranked = rankedWeights([
      { githubId: "7", login: "seven", points: 10 },
      { githubId: "7", login: "seven-again", points: 30 },
      { githubId: "9", login: "nine", points: 20 },
    ], new Set());
    expect(ranked).toEqual([
      { githubId: "7", login: "seven-again", points: 30 },
      { githubId: "9", login: "nine", points: 20 },
    ]);
  });
  it("still ranks distinct accounts and honours exclusions", () => {
    const ranked = rankedWeights([
      { githubId: "7", login: "seven", points: 10 },
      { githubId: "9", login: "nine", points: 20 },
      { githubId: "11", login: "eleven", points: 0 },
    ], new Set(["9"]));
    expect(ranked).toEqual([{ githubId: "7", login: "seven", points: 10 }]);
  });
});
