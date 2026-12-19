// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { latestRevisions } from "../src/kernels/acceptedWork.ts";
import type { Revision } from "../src/kernels/records/canonical.ts";

const revision = (id: string, key: string, amount: number): Revision => ({
  id,
  previous: null,
  recordedAt: "2026-12-01T00:00:00.000Z",
  sourceDigest: "digest",
  sourceRule: "rule",
  award: {
    key,
    actor: { id: "1", login: "one" },
    projectId: "project",
    category: "merged-pull-request",
    amount,
    occurredAt: "2026-11-01T00:00:00.000Z",
    sourceId: id,
    sourceUrl: "https://github.com/Owner/repo/pull/1",
    workUnitId: id,
    provisional: false,
  },
});

describe("latest revisions", () => {
  it("orders a revised key by its latest occurrence, not its first", () => {
    const rows = [revision("a1", "a", 1), revision("b1", "b", 2), revision("a2", "a", 3)];
    expect(latestRevisions(rows).map((row) => row.id)).toEqual(["b1", "a2"]);
    expect(latestRevisions(rows).map((row) => row.award.amount)).toEqual([2, 3]);
  });
});
