// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { changedAcceptedOutcome, emptyUsage, isRecognizedTestFile, isValueDecisionSourceId, legacyAward, legacyCapReached, v2EventPoints } from "../src/kernels/scoring/legacyV2.ts";

describe("legacy category recording spelling", () => {
  it("names a padded legacy category the same as an ordinary one", () => {
    expect(legacyCapReached({ ...emptyUsage, resolvedIssues: 5 }, " Resolved-Issue " as never, 120)).toBe(true);
    expect(legacyAward(emptyUsage, " Resolved-Issue " as never, 120).usage.resolvedIssues).toBe(1);
    expect(v2EventPoints({ category: " Evidence ", suppliedPoints: 10, eventThirds: 1, occurredAt: 0, scoreDecisionSourceId: "" } as never)).toEqual({ kind: "skipped" });
    expect(isValueDecisionSourceId(" value:" + "a".repeat(64) + " ")).toBe(true);
    expect(changedAcceptedOutcome(" changes_requested ", " abc ", " def ")).toBe(true);
    expect(isRecognizedTestFile(" SRC/Foo.Test.TS ")).toBe(true);
  });

  it("still names an ordinary legacy category as before", () => {
    expect(legacyCapReached({ ...emptyUsage, resolvedIssues: 5 }, "resolved-issue", 120)).toBe(true);
    expect(legacyAward(emptyUsage, "resolved-issue", 120).usage.resolvedIssues).toBe(1);
    expect(v2EventPoints({ category: "evidence", suppliedPoints: 10, eventThirds: 1, occurredAt: 0, scoreDecisionSourceId: "" })).toEqual({ kind: "skipped" });
    expect(isRecognizedTestFile("src/foo.ts")).toBe(false);
  });
});
