import { describe, expect, it } from "vitest";
import { scanClearanceView, type ScannedAssessment } from "../src/projections/clearance.ts";

function assessment(flaggedChecks: string[]): ScannedAssessment {
  return {
    state: "incomplete",
    heldArtifacts: 0,
    scan: {
      flaggedChecks,
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [
        { category: "malware", count: 2 },
        { category: "malware", count: 3 },
      ],
      review: {
        primary: { status: "completed", verdict: "no-findings", risk: "low" },
        specialist: null,
        escalated: false,
      },
    },
  };
}

describe("scanClearanceView", () => {
  it(`totals a repeated open-finding category instead of reading only its first entry (spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records")`, () => {
    expect(scanClearanceView(assessment(["malware"]))?.checks.map((check) => check.label)).toEqual(["malware flagged · 5 high"]);
    expect(scanClearanceView(assessment([]))?.checks.map((check) => check.label)).toEqual(["malware · 5 high"]);
  });
});
