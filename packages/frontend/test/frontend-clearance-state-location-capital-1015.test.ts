import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const view = (state: string, findingsLocation: string) =>
  scanClearanceView({
    state,
    heldArtifacts: 0,
    findingsLocation,
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: {
        primary: { status: "completed", verdict: "no-findings", risk: "low" },
        specialist: { status: "not-started", verdict: null, risk: null },
        escalated: false,
      },
    },
  } as never);

describe("a scan state or findings location written in capitals", () => {
  it("still shows its clearance", () => {
    const capital = view("Incomplete", "Template");
    expect(capital).toEqual(view("incomplete", "template"));
    expect(capital?.review.map((entry) => entry.label)).toContain("Slop-side block");
    expect(capital?.checks.map((entry) => entry.label)).toContain("No check flagged");
    expect(view("incomplete", "Repository")?.checks.map((entry) => entry.label)).toContain("Findings: repository");
    expect(view("complete", "template")).toBeNull();
  });
});
