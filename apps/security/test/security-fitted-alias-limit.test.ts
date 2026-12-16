import { describe, expect, it } from "vitest";
import { fittedAliasCount } from "../src/scanner/review/plan.ts";
describe("fitted alias count", () => {
  it("an impossible limit fits no aliases", () => {
    expect(fittedAliasCount(0, [0, 10, 20], Number.NaN)).toBe(0);
    expect(fittedAliasCount(Number.NaN, [0, 10], 100)).toBe(0);
    expect(fittedAliasCount(0, [0, Number.NaN], 100)).toBe(0);
    expect(fittedAliasCount(0, [0, -5], 100)).toBe(0);
  });
  it("a real limit still fits what fits", () => {
    expect(fittedAliasCount(0, [0, 10, 20], 25)).toBe(2);
    expect(fittedAliasCount(0, [0, 10, 20], 15)).toBe(1);
  });
});
