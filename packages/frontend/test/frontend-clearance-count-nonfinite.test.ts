// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

describe("clearance finding counts", () => {
  it("keeps the category badge without a count for a count that is not a positive whole number", () => {
    const view = scanClearanceView({
      state: "incomplete",
      heldArtifacts: 1.5,
      scan: {
        flaggedChecks: [],
        checksNotRun: [],
        incompleteSurfaces: [],
        visibilityGaps: [],
        openFindings: [
          { category: "x", count: Number.NaN },
          { category: "y", count: 0 },
          { category: "z", count: -2 },
          { category: "w", count: 1.5 },
          { category: "v", count: 3 },
        ],
        review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
      },
    });
    expect(view?.checks.map((check) => check.label)).toEqual(["x", "y", "z", "w", "v · 3 high"]);
    expect(view?.coverage).toEqual([]);
  });
});
