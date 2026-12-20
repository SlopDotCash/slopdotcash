import { describe, expect, it } from "vitest";
import { evidenceRunOf } from "../src/screens/admin/vetting.ts";

const run = (assessment: Record<string, unknown>, result: Record<string, unknown>) =>
  evidenceRunOf(assessment as never, result as never);

describe("vetting evidence run link", () => {
  it("links a usable scan run, preferring the reused assessment", () => {
    expect(run({ id: "a-1" }, { scan: { runId: "r-1" }, reusedAssessmentId: "a-0" })).toEqual({ assessmentId: "a-0", runId: "r-1" });
    expect(run({ id: "a-1" }, { scan: { runId: " r-1 " }, reusedAssessmentId: "  " })).toEqual({ assessmentId: "a-1", runId: "r-1" });
  });

  it("offers no link for blank identifiers", () => {
    expect(run({ id: "a-1" }, { scan: { runId: "" } })).toBeUndefined();
    expect(run({ id: "a-1" }, { scan: { runId: "   " }, environment: { runId: "" } })).toBeUndefined();
    expect(run({ id: " " }, { environment: { runId: "r-2" } })).toBeUndefined();
    expect(run({ id: "a-1" }, { scan: { runId: "" }, environment: { runId: "r-2" } })).toEqual({ assessmentId: "a-1", runId: "r-2" });
  });
});
