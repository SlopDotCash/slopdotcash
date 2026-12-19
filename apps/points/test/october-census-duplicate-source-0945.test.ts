// spec/points/rewardWeights.md, "A month's net weight is its accepted-work credit less its applied debits"
import { describe, expect, it } from "vitest";
import type { Revision } from "../src/kernels/records/canonical.ts";
import { slopOctoberCensusText } from "../src/rewardWeights/slopOctoberCensus.ts";

const winning = (id: string, key: string): Revision => ({
  id,
  previous: null,
  recordedAt: "2026-11-01T00:00:00.000Z",
  sourceDigest: "digest",
  sourceRule: "rule",
  award: {
    key,
    actor: { id: "1", login: "one" },
    projectId: "slop",
    category: "merged-pull-request",
    amount: 10,
    occurredAt: "2026-10-05T00:00:00.000Z",
    sourceId: "PR_1",
    sourceUrl: "https://github.com/Owner/repo/pull/1",
    workUnitId: id,
    provisional: false,
  },
});

const observed = [{ id: "PR_1", number: 1, headSha: "head", mergedAt: "2026-10-05T00:00:00.000Z", acceptedSha: "accepted" }];

describe("Slop October census", () => {
  it("pays one award per official source", () => {
    const census = (rows: readonly Revision[]) =>
      slopOctoberCensusText("Owner/repo", "R_1", "2026-10-01T00:00:00.000Z", "2026-11-01T00:00:00.000Z", observed, rows);
    expect(JSON.parse(census([winning("r1", "k1")])).paying).toHaveLength(1);
    expect(() => census([winning("r1", "k1"), winning("r2", "k2")])).toThrow("awarded more than once");
  });
});
