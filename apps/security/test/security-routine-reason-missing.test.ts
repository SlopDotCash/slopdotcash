// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason needs-proof", () => {
  it("names each missing piece once and invents no deadline when none is recorded", () => {
    const reason = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: null, missing: ["reproduction-steps", "reproduction-steps"] });
    expect(reason).toContain("did not find reproduction steps in this report");
    expect(reason).not.toContain("undefined");
    const dated = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: "2027-01-02T00:00:00.000Z", missing: ["affected-code"] });
    expect(dated).toContain("by 2027-01-02 (UTC)");
  });
});
