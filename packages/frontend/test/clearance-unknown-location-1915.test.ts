// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { type FindingsLocation, scanClearanceView } from "../src/projections/clearance.ts";

const view = (findingsLocation: FindingsLocation) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    findingsLocation,
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
    },
  });

describe("clearance findings location", () => {
  it("names an unknown findings location instead of showing no check badge", () => {
    expect(view("unknown")?.checks).toEqual([{ tone: "warning", icon: "note", label: "Findings: location unknown" }]);
  });

  it("keeps the repository and template badges as they were", () => {
    expect(view("repository")?.checks).toEqual([
      { tone: "success", icon: "pass", label: "No check flagged" },
      { tone: "warning", icon: "note", label: "Findings: repository" },
    ]);
    expect(view("template")?.checks).toEqual([{ tone: "success", icon: "pass", label: "No check flagged" }]);
  });
});
