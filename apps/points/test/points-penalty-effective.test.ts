// spec/points/journal.md, "A penalty revision records the debit applied against the month's credit"
import { describe, expect, test } from "vitest";
import { revisionFault } from "../src/kernels/records/chain.ts";

const generatedAt = "2026-12-20T00:00:00.000Z";

function penaltyRevision(effectiveAt: string, reversedAt: string | null = null) {
  return {
    id: "rev-penalty",
    previous: null,
    recordedAt: "2026-12-20T00:00:00.000Z",
    sourceRule: "slopbot-penalties-v1",
    award: {
      actor: { id: "actor-1" },
      projectId: "slopdotcash",
      category: "slopbot-penalty",
      amount: reversedAt === null ? -50 : 0,
      occurredAt: "2026-12-10T00:00:00.000Z",
      sourceId: "pr-1",
      sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1",
      workUnitId: "pr-1:penalty",
      provisional: false,
    },
    penalty: {
      category: "spam",
      debit: 50,
      reversedAt,
      reversal: reversedAt === null ? null : "appeal-upheld",
    },
    decision: {
      sourceId: "pr-1",
      effectiveAt,
      delta: reversedAt === null ? -50 : 0,
    },
  };
}

describe(`revisionFault penalty decision (spec/points/journal.md, "A penalty revision records the debit applied against the month's credit")`, () => {
  test("refuses a penalty decision effective before the penalised work occurred", () => {
    expect(revisionFault(penaltyRevision("2026-12-09T23:59:59.999Z"), null, generatedAt)).toBe("penalty");
    expect(revisionFault(penaltyRevision("2020-01-01T00:00:00.000Z"), null, generatedAt)).toBe("penalty");
    expect(revisionFault(penaltyRevision("2026-12-05T00:00:00.000Z", "2026-12-15T00:00:00.000Z"), null, generatedAt)).toBe("penalty");
  });

  test("accepts a penalty decision effective when the work occurred or when it was reversed", () => {
    expect(revisionFault(penaltyRevision("2026-12-10T00:00:00.000Z"), null, generatedAt)).toBe("");
    expect(revisionFault(penaltyRevision("2026-12-20T00:00:00.000Z"), null, generatedAt)).toBe("");
    expect(revisionFault(penaltyRevision("2026-12-15T00:00:00.000Z", "2026-12-15T00:00:00.000Z"), null, generatedAt)).toBe("");
  });
});
