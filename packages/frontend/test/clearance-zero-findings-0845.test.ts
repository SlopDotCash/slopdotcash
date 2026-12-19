// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { type ScannedAssessment, scanClearanceView } from "../src/projections/clearance.ts";

const assessment = (count: number): ScannedAssessment => ({
  state: "incomplete",
  heldArtifacts: 0,
  scan: {
    flaggedChecks: [],
    checksNotRun: [],
    incompleteSurfaces: [],
    visibilityGaps: [],
    openFindings: [{ category: "malware", count }],
    review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
  },
});

describe("scan clearance checks", () => {
  it("does not badge a zero finding count as danger", () => {
    const view = scanClearanceView(assessment(0));
    expect(view?.checks.map((check) => check.label)).toEqual(["No check flagged"]);
  });

  it("still badges a positive finding count", () => {
    const view = scanClearanceView(assessment(2));
    expect(view?.checks.map((check) => check.label)).toEqual(["malware · 2 high"]);
  });
});
