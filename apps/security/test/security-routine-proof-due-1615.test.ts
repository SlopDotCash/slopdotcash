// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routine proof request reason", () => {
  it("a proof request without a readable due date names no undefined deadline", () => {
    const reason = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: null, missing: ["reproduction-steps"] });
    expect(reason).toContain("Add this to your saved report.");
    expect(reason).not.toContain("undefined");
  });

  it("a dated proof request keeps its deadline and names each missing item once", () => {
    const reason = routineReason({
      outcome: "needs-proof",
      exclusionLine: null,
      proofDueAt: "2027-01-02T00:00:00.000Z",
      missing: ["reproduction-steps", "reproduction-steps", "affected-code"],
    });
    expect(reason).toContain("reproduction steps and the affected code");
    expect(reason).toContain("by 2027-01-02 (UTC)");
  });
});
