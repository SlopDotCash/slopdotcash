// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { standingHistory, type JournalRow } from "../src/screens/points/standings.ts";

const row = (actorId: string, key: string, category: string, amount: number, extra: Partial<JournalRow["award"]>): JournalRow => ({
  recordedAt: "2026-12-10T00:00:00.000Z",
  award: {
    key,
    actor: { id: actorId, login: actorId },
    projectId: "slop",
    category,
    amount,
    occurredAt: "2026-12-10T00:00:00.000Z",
    ...extra,
  },
});

describe("standings with blank source identifiers", () => {
  it("counts distinct awards whose source identifiers are blank", () => {
    const history = standingHistory({
      generatedAt: "2026-12-10T00:00:00.000Z",
      revisions: [
        row("a", "k1", "substantive-review", 10, { sourceUrl: "", sourceId: "s1" }),
        row("a", "k2", "substantive-review", 20, { sourceUrl: "  ", sourceId: "s2" }),
        row("b", "k3", "merged-pull-request", 5, { workUnitId: "", sourceId: "s3" }),
        row("b", "k4", "merged-pull-request", 7, { workUnitId: "", sourceId: "s4" }),
      ],
    });
    expect(history.entries.reduce((sum, entry) => sum + entry.points, 0)).toBe(42);
  });
});
