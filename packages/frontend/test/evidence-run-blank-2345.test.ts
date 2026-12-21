// spec/security/evidence.md, "Successful admission stays permanent and ordinary evidence waits ninety days"
import { describe, expect, it } from "vitest";
import { evidenceRunOf } from "../src/screens/admin/vetting.ts";

describe("evidence run link", () => {
  it("falls back from a blank reused id and offers no link for a blank run", () => {
    const assessment = { id: "assessment-1" } as never;
    expect(evidenceRunOf(assessment, { scan: { runId: " run-1 " }, reusedAssessmentId: "  " } as never)).toEqual({ assessmentId: "assessment-1", runId: "run-1" });
    expect(evidenceRunOf(assessment, { scan: { runId: " " } } as never)).toBeUndefined();
    expect(evidenceRunOf(assessment, { environment: { runId: "" } } as never)).toBeUndefined();
  });

  it("still links an ordinary reused run", () => {
    const assessment = { id: "assessment-1" } as never;
    expect(evidenceRunOf(assessment, { scan: { runId: "run-2" }, reusedAssessmentId: "assessment-0" } as never)).toEqual({ assessmentId: "assessment-0", runId: "run-2" });
    expect(evidenceRunOf(assessment, { environment: { runId: "run-3" } } as never)).toEqual({ assessmentId: "assessment-1", runId: "run-3" });
  });
});
