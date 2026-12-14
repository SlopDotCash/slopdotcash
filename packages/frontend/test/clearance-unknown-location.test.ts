// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { type FindingsLocation, scanClearanceView } from "../src/projections/clearance.ts";

const viewWith = (findingsLocation: FindingsLocation | undefined, flaggedChecks: string[] = []) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    ...(findingsLocation === undefined ? {} : { findingsLocation }),
    scan: {
      flaggedChecks,
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
    },
  });

describe("scan clearance checks", () => {
  it("clean checks with an unknown findings location still show a pass and a location warning (spec/security/enforcement.md, \"Clearance and restrictions are separate dimensions with their own records\")", () => {
    expect(viewWith("unknown")?.checks).toEqual([
      { tone: "success", icon: "pass", label: "No check flagged" },
      { tone: "warning", icon: "note", label: "Findings: location unknown" },
    ]);
  });

  it("the other findings locations keep their badges", () => {
    expect(viewWith(undefined)?.checks).toEqual([{ tone: "success", icon: "pass", label: "No check flagged" }]);
    expect(viewWith("template")?.checks).toEqual([{ tone: "success", icon: "pass", label: "No check flagged" }]);
    expect(viewWith("repository")?.checks.map((check) => check.label)).toEqual(["No check flagged", "Findings: repository"]);
    expect(viewWith("both")?.checks.map((check) => check.label)).toEqual(["No check flagged", "Findings: repository + template"]);
  });

  it("flagged checks with an unknown location show no pass badge", () => {
    expect(viewWith("unknown", ["malware"])?.checks).toEqual([{ tone: "danger", icon: "fail", label: "malware flagged" }]);
  });
});
