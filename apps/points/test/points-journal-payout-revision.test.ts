import { describe, expect, it } from "vitest";
import { revisionFault } from "../src/kernels/records/chain.ts";

const generatedAt = "2026-12-14T00:00:00.000Z";

const payout = (amount: number, previous: string | null, recordedAt: string) => ({
  id: previous === null ? "first" : "second",
  previous,
  recordedAt,
  sourceRule: "verified-payout-v1",
  award: {
    actor: { id: "U_42" },
    projectId: "eliza",
    category: "payout-received",
    amount,
    occurredAt: "2026-12-01T00:00:00.000Z",
    sourceId: "payout:2026-11:U_42",
    sourceUrl: "https://slop.cash/cycles/eliza/2026-11",
    workUnitId: "payout:2026-11:U_42",
    provisional: false,
  },
});

const merged = (amount: number, previous: string | null, recordedAt: string) => ({
  id: previous === null ? "m1" : "m2",
  previous,
  recordedAt,
  sourceRule: "slop-score-v2",
  award: {
    actor: { id: "U_42" },
    projectId: "eliza",
    category: "merged-pull-request",
    amount,
    occurredAt: "2026-12-01T00:00:00.000Z",
    sourceId: "101",
    sourceUrl: "https://github.com/elizaOS/eliza/pull/101",
    workUnitId: "101",
    provisional: false,
  },
});

describe("revisionFault payout recognition", () => {
  it('refuses a second revision of a payout recognition (spec/points/journal.md, "Payout recognition is appended once per recipient, project and cycle")', () => {
    const first = payout(25, null, "2026-12-02T00:00:00.000Z");
    expect(revisionFault(first, null, generatedAt)).toBe("");
    expect(revisionFault(payout(0, "first", "2026-12-03T00:00:00.000Z"), first, generatedAt)).toBe("payout");
    expect(revisionFault(payout(25, "first", "2026-12-03T00:00:00.000Z"), first, generatedAt)).toBe("payout");
  });

  it('keeps first payout roots and later revisions of other categories clean (spec/points/journal.md, "Payout recognition is appended once per recipient, project and cycle")', () => {
    expect(revisionFault(payout(0, null, "2026-12-02T00:00:00.000Z"), null, generatedAt)).toBe("");
    const first = merged(30, null, "2026-12-02T00:00:00.000Z");
    expect(revisionFault(merged(40, "m1", "2026-12-03T00:00:00.000Z"), first, generatedAt)).toBe("");
  });
});
