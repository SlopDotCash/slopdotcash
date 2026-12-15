import { describe, expect, it } from "vitest";
import { revisionFault } from "../src/kernels/records/chain.ts";

const maxSafe = 9007199254740991;
const generatedAt = "2026-12-14T00:00:00.000Z";

function revision(amount: number, category = "evidence") {
  return {
    id: "a".repeat(64),
    previous: null,
    recordedAt: "2026-12-10T00:00:00.000Z",
    sourceRule: "slop-score-v2",
    award: {
      actor: { id: "U_42" },
      projectId: "eliza",
      category,
      amount,
      occurredAt: "2026-12-09T00:00:00.000Z",
      sourceId: "src-1",
      sourceUrl: "https://github.com/example/repo/pull/1",
      workUnitId: "wu-1",
      provisional: false,
    },
  };
}

function penaltyRevision(amount: number) {
  const base = revision(amount, "slopbot-penalty");
  return {
    ...base,
    sourceRule: "slopbot-penalties-v1",
    award: { ...base.award, workUnitId: "src-1:penalty" },
    penalty: { category: "spam", debit: -amount, reversedAt: null, reversal: null },
    decision: { sourceId: "src-1", effectiveAt: "2026-12-10T00:00:00.000Z", delta: amount },
  };
}

describe("revisionFault amount bound", () => {
  it('faults an award amount outside the safe range (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
    expect(revisionFault(revision(maxSafe + 1), null, generatedAt)).toBe("award");
    expect(revisionFault(revision(maxSafe + 1, "merged-pull-request"), null, generatedAt)).toBe("award");
    expect(revisionFault(penaltyRevision(-(maxSafe + 1)), null, generatedAt)).toBe("award");
    expect(revisionFault(revision(maxSafe), null, generatedAt)).toBe("");
    expect(revisionFault(penaltyRevision(-maxSafe), null, generatedAt)).toBe("");
    expect(revisionFault(revision(30), null, generatedAt)).toBe("");
  });
});
