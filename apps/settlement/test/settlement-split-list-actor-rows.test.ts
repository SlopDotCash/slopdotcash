// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe("split list actor weights", () => {
  it("ranks one actor once, with the points of its rows summed", () => {
    const ranked = rankedWeights(
      [
        { githubId: "2", login: "sixty", points: 60 },
        { githubId: "1", login: "first-fifty", points: 50 },
        { githubId: "1", login: "second-fifty", points: 50 },
      ],
      new Set(),
    );
    expect(ranked).toEqual([
      { githubId: "1", login: "first-fifty", points: 100 },
      { githubId: "2", login: "sixty", points: 60 },
    ]);
  });
});
