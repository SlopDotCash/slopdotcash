import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

describe("scan clearance counts", () => {
  it("reads fractional and negative counts as whole counts", () => {
    const view = scanClearanceView({
      state: "incomplete",
      heldArtifacts: 1.9,
      scan: {
        flaggedChecks: [],
        checksNotRun: [],
        incompleteSurfaces: [],
        visibilityGaps: [],
        openFindings: [
          { category: "malware", count: 1.9 },
          { category: "spam", count: -2 },
        ],
        review: {
          primary: { status: "completed", verdict: "no-findings", risk: "low" },
          specialist: null,
          escalated: false,
        },
      },
    });
    expect(view?.checks.map((entry) => entry.label)).toEqual(["malware · 1 high"]);
    expect(view?.coverage.map((entry) => entry.label)).toEqual(["1 artifact held"]);
  });
});
