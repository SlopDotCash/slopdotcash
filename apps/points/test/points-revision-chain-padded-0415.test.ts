// spec/points/journal.md, "History is append-only, chained and never moves an occurrence time"
import { describe, expect, it } from "vitest";
import { coverageOrdered, revisionFault } from "../src/kernels/records/chain.ts";

const award = (category: string, amount = 10) => ({
  actor: { id: "1" }, projectId: "alpha", category, amount,
  occurredAt: "2026-12-01T00:00:00.000Z", sourceId: "s1",
  sourceUrl: "https://github.com/alpha/beta/pull/1", workUnitId: "wu_1", provisional: false,
});
const revision = (category: string, sourceRule: string, amount = 10) => ({
  id: "r1", previous: null, recordedAt: "2026-12-01T01:00:00.000Z", sourceRule, award: award(category, amount),
});

describe("revision chain recording spelling", () => {
  it("names a padded revision the same as an ordinary one", () => {
    expect(revisionFault(revision(" Micro ", " Slop-Score-V2 "), null, " 2026-12-02T00:00:00.000Z ")).toBe("");
    const penalty = {
      ...revision(" Slopbot-Penalty ", " Slopbot-Penalties-V1 ", -5),
      award: { ...award(" Slopbot-Penalty ", -5), workUnitId: " s1:penalty " },
      penalty: { category: "penalty", debit: 5, reversedAt: null, reversal: null },
      decision: { sourceId: " s1 ", effectiveAt: "2026-12-01T01:00:00.000Z", delta: -5 },
    };
    expect(revisionFault(penalty, null, "2026-12-02T00:00:00.000Z")).toBe("");
    expect(coverageOrdered({ from: " 2026-12-01 ", to: " 2026-12-02 " })).toBe(true);
  });

  it("still names an ordinary revision as before", () => {
    expect(revisionFault(revision("micro", "slop-score-v2"), null, "2026-12-02T00:00:00.000Z")).toBe("");
    expect(revisionFault(revision("slopbot-penalty", "slopbot-penalties-v1", -5), null, "2026-12-02T00:00:00.000Z")).toBe("penalty");
    expect(coverageOrdered({ from: "2026-12-02", to: "2026-12-01" })).toBe(false);
  });
});
