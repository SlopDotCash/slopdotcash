// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const assessment = (padded: boolean) => ({
  state: padded ? " Incomplete " : "incomplete",
  heldArtifacts: 0,
  findingsLocation: padded ? " Template " : "template",
  scan: {
    flaggedChecks: padded ? [" malware "] : ["malware"],
    checksNotRun: [],
    incompleteSurfaces: [{ surface: padded ? " history " : "history", state: padded ? " Partial " : "partial" }],
    visibilityGaps: [padded ? " primary:history:partial " : "primary:history:partial"],
    openFindings: [{ category: padded ? " malware " : "malware", count: 2 }],
    review: {
      primary: { status: padded ? " Completed " : "completed", verdict: padded ? " Findings " : "findings", risk: padded ? " Ambiguous " : "ambiguous" },
      specialist: null,
      escalated: false,
    },
  },
});

describe("clearance recording spelling", () => {
  it("shows a padded scan the same as an ordinary one", () => {
    expect(scanClearanceView(assessment(true) as never)).toEqual(scanClearanceView(assessment(false) as never));
    expect(scanClearanceView(assessment(false) as never)?.checks.map((check) => check.label)).toContain("malware flagged · 2 high");
  });

  it("still yields no view once the assessment is not incomplete", () => {
    expect(scanClearanceView({ ...assessment(true), state: " Complete " } as never)).toBeNull();
  });
});
