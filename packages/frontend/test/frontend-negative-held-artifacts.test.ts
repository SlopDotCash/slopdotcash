import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";
const facts = {
  flaggedChecks: [], checksNotRun: [], incompleteSurfaces: [], visibilityGaps: [], openFindings: [],
  review: { primary: { status: "completed" as const, verdict: "no-findings" as const, risk: "low" as const }, specialist: null, escalated: false },
};
describe("negative held artifacts", () => {
  it("a negative held count does not silently suppress the clear badge", () => {
    const view = scanClearanceView({ state: "incomplete", heldArtifacts: -2, scan: facts });
    expect(view?.checks.map((badge) => badge.label)).toContain("No check flagged");
    expect(view?.coverage).toEqual([]);
    const held = scanClearanceView({ state: "incomplete", heldArtifacts: 1, scan: facts });
    expect(held?.coverage.map((badge) => badge.label)).toContain("1 artifact held");
  });
});
