import { describe, expect, it } from "vitest";
import { createCannedMatcher } from "../fixtures.ts";

describe("canned matcher turn", () => {
  it("reads a turn that is not a positive whole number as the call count", () => {
    const matcher = createCannedMatcher<{ turn?: number }, number>({
      rules: [{ respond: (_req, ctx) => ctx.turn }],
    });
    expect(matcher.match({ turn: 0 })).toBe(1);
    expect(matcher.match({ turn: -2 })).toBe(2);
    expect(matcher.match({ turn: 1.5 })).toBe(3);
    expect(matcher.match({ turn: Number.NaN })).toBe(4);
  });

  it("still reads a stated turn, and counts calls without one", () => {
    const matcher = createCannedMatcher<{ turn?: number }, number>({
      rules: [{ turn: 7, respond: (_req, ctx) => ctx.turn }, { respond: (_req, ctx) => ctx.turn }],
    });
    expect(matcher.match({ turn: 7 })).toBe(7);
    expect(matcher.match({})).toBe(2);
  });
});
