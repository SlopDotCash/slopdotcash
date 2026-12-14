// spec/points/journal.md, "History is append-only, chained and never moves an occurrence time"
import { describe, expect, it } from "vitest";
import { revisionFault } from "../src/kernels/records/chain.ts";

const revision = (amount: number) => ({
  id: "r1", previous: null, recordedAt: "2026-12-02T00:00:00.000Z", sourceRule: "slop-score-v1",
  award: { actor: { id: "701" }, projectId: "p1", category: "merged", amount, occurredAt: "2026-12-01T00:00:00.000Z", sourceId: "s1", sourceUrl: "https://example.com/s1", workUnitId: "w1", provisional: false },
});

describe("revision award amount", () => {
  it("faults a non-finite amount", () => {
    expect(revisionFault(revision(Number.POSITIVE_INFINITY), null, "2026-12-03T00:00:00.000Z")).toBe("award");
    expect(revisionFault(revision(Number.NaN), null, "2026-12-03T00:00:00.000Z")).toBe("award");
    expect(revisionFault(revision(30), null, "2026-12-03T00:00:00.000Z")).toBe("");
  });
});
