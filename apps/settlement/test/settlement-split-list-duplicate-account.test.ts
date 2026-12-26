// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe('split list duplicate accounts (spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance")', () => {
  it("ranks one account once with its weights summed", () => {
    const ranked = rankedWeights(
      [
        { githubId: "42", login: "ada", points: 30 },
        { githubId: "7", login: "bob", points: 50 },
        { githubId: "42", login: "ada", points: 30 },
      ],
      new Set(),
    );
    expect(ranked).toEqual([
      { githubId: "42", login: "ada", points: 60 },
      { githubId: "7", login: "bob", points: 50 },
    ]);
  });
});
