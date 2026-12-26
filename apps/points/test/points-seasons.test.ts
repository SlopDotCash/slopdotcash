// spec/points/seasons.md, "Story: Split a shared season pool with a per-project cap"; spec/points/seasons.md, "Each project's share is capped in basis points and excess redistributes to uncapped projects by Points"; spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, test } from "vitest";
import { cappedSeasonShares, defaultSeasonCapBasisPoints, parseSeasons, revisionsToRead, seasonOutcomes } from "../src/kernels/seasons.ts";

describe(`cappedSeasonShares (spec/points/seasons.md, "Each project's share is capped in basis points and excess redistributes to uncapped projects by Points")`, () => {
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

describe(`seasonOutcomes (spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in")`, () => {
  const snapshot = (outcomeAt: string) => ({
    generatedAt: "2027-01-02T00:00:00.000Z",
    window: { from: "2026-12-01T00:00:00.000Z", to: "2027-01-02T00:00:00.000Z" },
    repositories: [{ id: "repo-1", projectId: "alpha" }],
    pullRequestOutcomes: [
      { id: "pull-1", repository: "repo-1", state: "merged", openedAt: "2026-12-20T00:00:00.000Z", outcomeAt, models: [], clients: [] },
    ],
  });
  const keys = { model: (identifier: string) => identifier, client: (value: string) => value };

  test("buckets an offset outcome instant by its UTC month, not its local-date prefix", () => {
    expect(seasonOutcomes(snapshot("2027-01-01T00:30:00+02:00"), keys).pulls?.[0]?.month).toBe(202612);
    expect(seasonOutcomes(snapshot("2026-12-31T23:30:00-02:00"), keys).pulls?.[0]?.month).toBe(202701);
    expect(seasonOutcomes(snapshot("2026-12-15T12:00:00.000Z"), keys).pulls?.[0]?.month).toBe(202612);
  });

  test("refuses an outcome instant that is not an instant", () => {
    expect(() => seasonOutcomes(snapshot("2026-12garbage"), keys)).toThrow(RangeError);
  });

  test("refuses a snapshot that names one pull request or one repository twice (spec/points/seasons.md, \"The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients\")", () => {
    const honest = snapshot("2026-12-15T12:00:00.000Z");
    expect(seasonOutcomes(honest, keys).pulls).toHaveLength(1);
    expect(() => seasonOutcomes({ ...honest, pullRequestOutcomes: [...honest.pullRequestOutcomes, ...honest.pullRequestOutcomes] }, keys)).toThrow(/names pull request pull-1 twice/);
    expect(() => seasonOutcomes({ ...honest, repositories: [...honest.repositories, { id: "repo-1", projectId: "beta" }] }, keys)).toThrow(/names repository repo-1 twice/);
  });
});

describe(`revisionsToRead (spec/points/seasons.md, "A project counts in a season month only while its latest revision since the named one opts in")`, () => {
  const season = parseSeasons({ schemaVersion: "1", seasons: [{ id: "s1", theme: "t", fromMonth: "2026-12", throughMonth: "2026-12", projects: [{ projectId: "alpha", revision: 1 }] }] })[0]!;
  const row = (manifestSha256: string, createdAt: string) => ({ projectId: "alpha", revision: 1, manifestSha256, createdAt });

  test("refuses a revision list that names one immutable revision twice with conflicting digests and recorded months", () => {
    const honest = { schemaVersion: "1", revisions: [row("a".repeat(64), "2026-11-15T00:00:00.000Z")] };
    expect(revisionsToRead(season, honest)).toHaveLength(1);
    const duplicated = { schemaVersion: "1", revisions: [...honest.revisions, row("b".repeat(64), "2026-12-15T00:00:00.000Z")] };
    expect(() => revisionsToRead(season, duplicated)).toThrow(/names alpha revision 1 twice/);
  });
});
