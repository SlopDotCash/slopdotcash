import { describe, expect, it } from "vitest";
import { changedAcceptedOutcome, emptyUsage, legacyAward, legacyCapReached, v2EventPoints } from "../src/kernels/scoring/legacyV2.ts";

describe("a legacy category recorded with underscores", () => {
  it("still hits its cap and scores by its category", () => {
    expect(legacyCapReached({ ...emptyUsage, resolvedIssues: 5 }, "resolved_issue" as never, 10)).toBe(true);
    expect(legacyCapReached(emptyUsage, "resolved_issue" as never, 10)).toBe(false);
    const merged = legacyAward(emptyUsage, "merged_pull_request" as never, 0);
    expect(merged.scored).toBe(true);
    expect(merged.points).toBeGreaterThanOrEqual(30);
    expect(merged.usage.mergedPullRequests).toBe(1);
    expect(v2EventPoints({ category: "resolved_issue", suppliedPoints: 50, eventThirds: 1, occurredAt: 0, scoreDecisionSourceId: "" } as never)).toEqual({ kind: "skipped" });
    expect(v2EventPoints({ category: "substantive_review", suppliedPoints: -1, eventThirds: 1, occurredAt: 0, scoreDecisionSourceId: "" } as never)).toEqual({ kind: "scored", points: 30 });
    expect(changedAcceptedOutcome("changes-requested", "abc", "def")).toBe(true);
    expect(changedAcceptedOutcome("CHANGES_REQUESTED", "abc", "ABC")).toBe(false);
  });
});
