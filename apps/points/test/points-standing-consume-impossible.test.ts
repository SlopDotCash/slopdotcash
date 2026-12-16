import { describe, expect, it } from "vitest";
import { consume } from "../src/score/standing.ts";
describe("standing consume", () => {
  it("impossible standing or debits apply nothing", () => {
    expect(consume(Number.POSITIVE_INFINITY, [5])).toEqual({ applied: [0], remaining: 0 });
    expect(consume(Number.NaN, [5])).toEqual({ applied: [0], remaining: 0 });
    expect(consume(10, [Number.POSITIVE_INFINITY, 2.5, 3])).toEqual({ applied: [0, 0, 3], remaining: 7 });
  });
  it("whole debits still consume the standing", () => {
    expect(consume(10, [4, 9])).toEqual({ applied: [4, 6], remaining: 0 });
  });
});
