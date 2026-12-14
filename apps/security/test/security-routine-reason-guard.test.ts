// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason", () => {
  it("names the missing proof and its deadline", () => {
    const text = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: "2026-12-28T00:00:00.000Z", missing: ["reproduction-steps"] });
    expect(text).toContain("reproduction steps");
    expect(text).toContain("by 2026-12-28 (UTC)");
  });

  it("never prints undefined or an empty quote for missing facts", () => {
    const noDue = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: null, missing: [] });
    expect(noDue).not.toContain("undefined");
    expect(noDue).toContain("before the proof deadline");
    const unknown = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: "2026-12-28", missing: ["bogus" as never] });
    expect(unknown).toContain("reproduction steps or a runnable proof");
    const noLine = routineReason({ outcome: "does-not-qualify", exclusionLine: null, proofDueAt: null, missing: [] });
    expect(noLine).not.toContain('""');
  });
});
