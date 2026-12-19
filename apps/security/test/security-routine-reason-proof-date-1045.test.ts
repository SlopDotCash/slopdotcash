// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason needs-proof", () => {
  it("names the proof date when one is set", () => {
    const reason = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: "2027-01-04T00:00:00.000Z", missing: [] });
    expect(reason).toContain("Add this to your saved report by 2027-01-04 (UTC).");
  });

  it("does not print undefined when no proof date is set", () => {
    const reason = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: null, missing: ["reproduction-steps"] });
    expect(reason).toContain("did not find reproduction steps in this report.");
    expect(reason).toContain("Add this to your saved report.");
    expect(reason).not.toContain("undefined");
  });
});
