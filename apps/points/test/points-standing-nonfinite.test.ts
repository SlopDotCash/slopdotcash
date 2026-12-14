// spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"
import { describe, expect, it } from "vitest";
import { consume, rankOf } from "../src/score/standing.ts";

describe("standing consumption and rank", () => {
  it("applies debits up to the available credit and ranks by higher totals", () => {
    expect(consume(10, [4, 9])).toEqual({ applied: [4, 6], remaining: 0 });
    expect(rankOf([30, 20, 10], 20)).toBe(2);
  });

  it("reads a non-finite credit as no credit and a NaN total as last", () => {
    expect(consume(Number.NaN, [5])).toEqual({ applied: [0], remaining: 0 });
    expect(consume(Number.POSITIVE_INFINITY, [5])).toEqual({ applied: [0], remaining: 0 });
    expect(consume(-5, [5])).toEqual({ applied: [0], remaining: 0 });
    expect(rankOf([10, 20], Number.NaN)).toBe(3);
  });
});
