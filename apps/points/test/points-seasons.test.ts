// spec/points/seasons.md, "Story: Split a shared season pool with a per-project cap"; spec/points/seasons.md, "Each project's share is capped in basis points and excess redistributes to uncapped projects by Points"
import { describe, expect, test } from "vitest";
import { cappedSeasonShares, defaultSeasonCapBasisPoints } from "../src/kernels/seasons.ts";

describe('cappedSeasonShares (spec/points/seasons.md, "Each project\'s share is capped in basis points and excess redistributes to uncapped projects by Points")', () => {
  test("redistributes excess across multiple passes without any project exceeding the cap", () => {
    const result = cappedSeasonShares({
      pool: 1_000,
      capBasisPoints: 4_000,
      projects: [
        { projectId: "alpha", points: 70 },
        { projectId: "beta", points: 25 },
        { projectId: "gamma", points: 5 },
      ],
    });
    expect(result).toEqual({
      pool: 1_000,
      capBasisPoints: 4_000,
      projectCap: 400,
      allocated: 1_000,
      unallocated: 0,
      shares: [
        { projectId: "alpha", points: 70, share: 400, capped: true },
        { projectId: "beta", points: 25, share: 400, capped: true },
        { projectId: "gamma", points: 5, share: 200, capped: false },
      ],
    });
  });

  test("defaults to a 10% per-project cap and leaves excess unallocated when too few projects participate", () => {
    expect(defaultSeasonCapBasisPoints).toBe(1_000);
    const result = cappedSeasonShares({
      pool: 10_000,
      projects: [
        { projectId: "alpha", points: 900 },
        { projectId: "beta", points: 100 },
        { projectId: "gamma", points: 0 },
      ],
    });
    expect(result).toEqual({
      pool: 10_000,
      capBasisPoints: 1_000,
      projectCap: 1_000,
      allocated: 2_000,
      unallocated: 8_000,
      shares: [
        { projectId: "alpha", points: 900, share: 1_000, capped: true },
        { projectId: "beta", points: 100, share: 1_000, capped: true },
        { projectId: "gamma", points: 0, share: 0, capped: false },
      ],
    });
  });

  test("breaks equal remainders deterministically by ascending project id regardless of input order", () => {
    const result = cappedSeasonShares({
      pool: 101,
      capBasisPoints: 4_000,
      projects: [
        { projectId: "zeta", points: 10 },
        { projectId: "alpha", points: 70 },
        { projectId: "beta", points: 10 },
        { projectId: "delta", points: 10 },
      ],
    });
    expect(result.allocated).toBe(101);
    expect(result.unallocated).toBe(0);
    expect(result.shares).toEqual([
      { projectId: "zeta", points: 10, share: 20, capped: false },
      { projectId: "alpha", points: 70, share: 40, capped: true },
      { projectId: "beta", points: 10, share: 21, capped: false },
      { projectId: "delta", points: 10, share: 20, capped: false },
    ]);
  });

  test("refuses invalid pools, caps, duplicate project ids and negative points", () => {
    expect(() => cappedSeasonShares({ pool: -1, projects: [] })).toThrow(RangeError);
    expect(() => cappedSeasonShares({ pool: 100, capBasisPoints: 0, projects: [] })).toThrow(RangeError);
    expect(() => cappedSeasonShares({ pool: 100, capBasisPoints: 10_001, projects: [] })).toThrow(RangeError);
    expect(() => cappedSeasonShares({ pool: 100, projects: [{ projectId: "alpha", points: 10 }, { projectId: "alpha", points: 20 }] })).toThrow(RangeError);
    expect(() => cappedSeasonShares({ pool: 100, projects: [{ projectId: "alpha", points: -5 }] })).toThrow(RangeError);
  });
});
