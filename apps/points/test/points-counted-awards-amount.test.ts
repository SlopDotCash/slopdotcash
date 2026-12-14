import { describe, expect, it } from "vitest";
import { countedAwards } from "../src/kernels/acceptedWork.ts";
import type { Revision } from "../src/kernels/records/canonical.ts";

const revision = (amount: number, sourceId: string): Revision => ({
  id: sourceId,
  previous: null,
  recordedAt: "2026-01-01T00:00:00.000Z",
  sourceDigest: "digest",
  sourceRule: "rule",
  award: {
    key: sourceId,
    actor: { id: "1", login: "actor" },
    projectId: "project",
    category: "merged-pull-request",
    amount,
    occurredAt: "2026-01-01T00:00:00.000Z",
    sourceId,
    sourceUrl: "https://github.com/example/project/pull/1",
    workUnitId: "wu_1",
    provisional: false,
  },
});

describe("countedAwards", () => {
  it('counts only a positive whole amount, so an unmeasurable amount cannot win its group (spec/points/journal.md, "Story: Preserve accepted work and correct unpaid attribution")', () => {
    const counted = countedAwards(
      [revision(Number.NaN, "a"), revision(5, "b"), revision(Number.POSITIVE_INFINITY, "c"), revision(-3, "d"), revision(1.5, "e")],
      () => undefined,
    );
    expect(counted.map((row) => row.award.amount)).toEqual([5]);
  });
});
