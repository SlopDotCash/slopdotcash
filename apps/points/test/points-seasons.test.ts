// spec/points/seasons.md, "Story: Split a shared season pool with a per-project cap"; spec/points/seasons.md, "Each project's share is capped in basis points and excess redistributes to uncapped projects by Points"; spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, test } from "vitest";
import { cappedSeasonShares, defaultSeasonCapBasisPoints, journalRevisions, seasonOutcomes } from "../src/kernels/seasons.ts";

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
});

describe(`journal revision identity (spec/points/seasons.md, "A member's season Points are the counted accepted-work credit, less the recorded debits, of each counted project and month")`, () => {
  const revision = (id: string) => ({
    id,
    previous: null,
    recordedAt: "2026-12-01T00:00:00.000Z",
    sourceDigest: "b".repeat(64),
    sourceRule: "slop-score-v1",
    award: {
      key: "c".repeat(64),
      actor: { id: "actor-1", login: "actor" },
      projectId: "alpha",
      category: "merged-pull-request",
      amount: 10,
      occurredAt: "2026-12-01T00:00:00.000Z",
      sourceId: "pr-1",
      sourceUrl: "https://github.com/acme/a/pull/1",
      workUnitId: "pr-1",
      provisional: false,
    },
  });
  const journal = async (ids: ReadonlyArray<string>) => {
    const text = JSON.stringify(ids.map((id, sequence) => ({ sequence, revision: revision(id) })));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
    const sha256 = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const index = { schemaVersion: "1", ruleVersion: "slop-points-v1", generatedAt: "2027-01-02T00:00:00.000Z", revisionCount: ids.length, shards: [{ path: "/data/points/0.json", sha256, count: ids.length }] } as const;
    return journalRevisions(index, [text]);
  };

  test("refuses a shard set that repeats a revision id", async () => {
    await expect(journal(["a".repeat(64), "a".repeat(64)])).rejects.toThrow(RangeError);
    expect(await journal(["a".repeat(64), "d".repeat(64)])).toHaveLength(2);
  });
});
