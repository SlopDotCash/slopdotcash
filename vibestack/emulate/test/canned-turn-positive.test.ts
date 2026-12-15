import { describe, expect, it } from "vitest";
import { createCannedMatcher } from "../fixtures.ts";

describe("createCannedMatcher turn", () => {
  it("a turn that is not a positive integer falls back to the call count", () => {
    for (const turn of [0, -2, 1.5]) {
      const matcher = createCannedMatcher<{ turn: number }, string>({
        rules: [{ turn: 1, respond: "first" }],
      });
      expect(matcher.match({ turn })).toBe("first");
    }
    const matcher = createCannedMatcher<{ turn: number }, string>({
      rules: [{ turn: 2, respond: "second" }],
    });
    expect(matcher.match({ turn: 2 })).toBe("second");
  });
});
