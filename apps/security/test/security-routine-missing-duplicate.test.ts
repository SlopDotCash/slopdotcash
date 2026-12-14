// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("security routine close reason", () => {
  it("the same missing evidence twice is named once", () => {
    const reason = routineReason({
      outcome: "needs-proof",
      exclusionLine: null,
      proofDueAt: "2026-12-20T00:00:00.000Z",
      missing: ["reproduction-steps", "reproduction-steps", "affected-code"],
    });
    expect(reason).toContain("reproduction steps and the affected code");
    expect(reason.match(/reproduction steps/gu)).toHaveLength(1);
    const single = routineReason({
      outcome: "needs-proof",
      exclusionLine: null,
      proofDueAt: "2026-12-20T00:00:00.000Z",
      missing: ["affected-code", "affected-code"],
    });
    expect(single).toContain("did not find the affected code in this report");
  });
});
