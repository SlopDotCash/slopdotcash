// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason missing evidence", () => {
  it("names each missing item once, in the order first reported", () => {
    const reason = routineReason({
      outcome: "needs-proof",
      exclusionLine: null,
      proofDueAt: "2026-12-20T00:00:00.000Z",
      missing: ["reproduction-steps", "affected-code", "reproduction-steps"],
    });
    expect(reason).toContain("did not find reproduction steps and the affected code in this report");
    expect(reason).not.toContain("reproduction steps and the affected code and reproduction steps");
  });

  it("still falls back when nothing is named missing", () => {
    const reason = routineReason({ outcome: "needs-proof", exclusionLine: null, proofDueAt: "2026-12-20T00:00:00.000Z", missing: [] });
    expect(reason).toContain("did not find reproduction steps or a runnable proof in this report");
  });
});
