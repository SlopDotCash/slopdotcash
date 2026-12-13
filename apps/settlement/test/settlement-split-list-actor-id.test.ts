// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { rankedWeights } from "../src/prizes/splitList.ts";

describe('split list actor ids (spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance")', () => {
  it("keeps only actor ids the allocation can name exactly", () => {
    const ranked = rankedWeights(
      [
        { githubId: "9007199254740991", login: "largest-safe", points: 30 },
        { githubId: "9007199254740992", login: "first-unsafe", points: 20 },
        { githubId: "9007199254740993", login: "collides-with-unsafe", points: 10 },
        { githubId: "12345678901234567890", login: "twenty-digits", points: 5 },
      ],
      new Set(),
    );
    expect(ranked.map((weight) => weight.githubId)).toEqual(["9007199254740991"]);
    });
    it("merges duplicate rows for one account into a single weight", () => {
      const ranked = rankedWeights(
        [
          { githubId: "42", login: "a", points: 100 },
          { githubId: "7", login: "b", points: 100 },
          { githubId: "42", login: "a", points: 100 },
        ],
        new Set(),
      );
      expect(ranked).toEqual([
        { githubId: "42", login: "a", points: 200 },
        { githubId: "7", login: "b", points: 100 },
      ]);
    });
  });
