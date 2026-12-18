// spec/security/routineDecisions.md, "Duplicates, published lines and the proof clock close; a report on GitHub and every hold go to the owner"
import { describe, expect, it } from "vitest";
import { routineReason } from "../src/routine/reasons.ts";

describe("routineReason needs-proof missing list", () => {
  it("lists each missing item once, in order", () => {
    const text = routineReason({
      outcome: "needs-proof",
      exclusionLine: null,
      proofDueAt: "2026-12-20T00:00:00.000Z",
      missing: ["reproduction-steps", "reproduction-steps", "affected-code", "affected-code"],
    });
    expect(text).toContain("did not find reproduction steps and affected code in this report");
    expect(text).not.toContain("reproduction steps and reproduction steps");
  });

  it("keeps a single distinct item as before", () => {
    const text = routineReason({
      outcome: "needs-proof",
      exclusionLine: null,
      proofDueAt: "2026-12-20T00:00:00.000Z",
      missing: ["runnable-proof", "runnable-proof"],
    });
    expect(text).toContain("did not find a runnable proof (a test, a script or exact commands) in this report");
  });
});
