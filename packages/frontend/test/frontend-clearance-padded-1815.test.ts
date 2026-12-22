// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const assessment = (padded: boolean) =>
  ({
    state: padded ? " Incomplete " : "incomplete",
    heldArtifacts: 1,
    findingsLocation: padded ? " Repository " : "repository",
    scan: {
      flaggedChecks: [padded ? " malware " : "malware"],
      checksNotRun: [padded ? " secrets " : "secrets"],
      incompleteSurfaces: [{ surface: padded ? " dependencies " : "dependencies", state: padded ? " Partial " : "partial" }],
      visibilityGaps: [padded ? " primary:security:partial " : "primary:security:partial"],
      openFindings: [{ category: padded ? " malware " : "malware", count: 2 }],
      review: {
        primary: padded
          ? { status: " Completed ", verdict: " Findings ", risk: " High " }
          : { status: "completed", verdict: "findings", risk: "high" },
        specialist: padded
          ? { status: " Not-Started ", verdict: null, risk: null }
          : { status: "not-started", verdict: null, risk: null },
        escalated: false,
      },
    },
  }) as never;

describe("scan clearance recording spelling", () => {
  it("shows a padded scan clearance the same as an ordinary one", () => {
    expect(scanClearanceView(assessment(true))).toEqual(scanClearanceView(assessment(false)));
    const view = scanClearanceView(assessment(false));
    expect(view?.checks.map((entry) => entry.label)).toContain("malware flagged · 2 high");
    expect(view?.review.map((entry) => entry.label)).toContain("Primary: high risk");
    expect(view?.review.map((entry) => entry.label)).toContain("Specialist not run");
  });

  it("still shows no clearance view for a scan that is not incomplete", () => {
    expect(scanClearanceView({ ...(assessment(true) as object), state: " Complete " } as never)).toBeNull();
  });
});
