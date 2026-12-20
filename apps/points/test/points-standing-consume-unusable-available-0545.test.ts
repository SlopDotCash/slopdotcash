// spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"
import { describe, expect, it } from "vitest";
import { consume } from "../src/score/standing.ts";

describe("consuming debits", () => {
  it("applies debits up to a real balance", () => {
    expect(consume(10, [4, 9])).toEqual({ applied: [4, 6], remaining: 0 });
  });
  it("applies nothing from an unusable balance", () => {
    expect(consume(Number.NaN, [4])).toEqual({ applied: [0], remaining: 0 });
    expect(consume(Number.POSITIVE_INFINITY, [4])).toEqual({ applied: [0], remaining: 0 });
  });
});
