// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const checksOf = (flaggedChecks: ReadonlyArray<string>, openFindings: ReadonlyArray<{ readonly category: string; readonly count: number }>) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    scan: {
      flaggedChecks,
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings,
      review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
    },
  })?.checks;

describe("scanClearanceView open findings", () => {
  it("counts each category once, summing repeated entries", () => {
    expect(checksOf([], [{ category: "malware", count: 2 }, { category: "malware", count: 3 }])).toEqual([{ tone: "danger", icon: "fail", label: "malware · 5 high" }]);
    expect(checksOf(["malware"], [{ category: "malware", count: 2 }, { category: "malware", count: 3 }])).toEqual([{ tone: "danger", icon: "fail", label: "malware flagged · 5 high" }]);
  });

  it("a category with zero high findings does not block a clear repository", () => {
    expect(checksOf([], [{ category: "malware", count: 0 }])).toEqual([{ tone: "success", icon: "pass", label: "No check flagged" }]);
  });

  it("a category with an unusable count blocks clearance instead of vanishing", () => {
    for (const count of [1.5, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(checksOf([], [{ category: "secrets", count }])).toEqual([{ tone: "danger", icon: "fail", label: "secrets · 1 high" }]);
    }
    expect(checksOf(["secrets"], [{ category: "secrets", count: 1.5 }])).toEqual([{ tone: "danger", icon: "fail", label: "secrets flagged · 1 high" }]);
  });
});
