// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const assessment = (pad: boolean) =>
  ({
    state: pad ? " Incomplete " : "incomplete",
    heldArtifacts: 0,
    findingsLocation: pad ? " Repository " : "repository",
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: {
        primary: { status: pad ? " Completed " : "completed", verdict: pad ? " Findings " : "findings", risk: pad ? " HIGH " : "high" },
        specialist: null,
        escalated: false,
      },
    },
  }) as never;

describe("clearance recording spelling", () => {
  it("shows the same badges for a padded scan as for an ordinary one", () => {
    expect(scanClearanceView(assessment(true))).toEqual(scanClearanceView(assessment(false)));
    expect(scanClearanceView(assessment(false))?.review[0]?.label).toContain("high risk");
  });

  it("still shows no view for a scan that is not incomplete", () => {
    expect(scanClearanceView({ state: "complete", heldArtifacts: 0 } as never)).toBeNull();
  });
});
