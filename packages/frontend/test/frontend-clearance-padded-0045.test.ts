// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";
const view = (state: string, flaggedChecks: string[], openFindings: Array<{ category: string; count: number }>) =>
  scanClearanceView({
    state,
    heldArtifacts: 0,
    scan: {
      flaggedChecks,
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings,
      review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
    },
  });
describe("clearance scan recorded padded", () => {
  it("still shows its badges, once per category", () => {
    const ordinary = view("incomplete", ["malware"], [{ category: "malware", count: 2 }]);
    expect(ordinary?.checks).toEqual([{ tone: "danger", icon: "fail", label: "malware flagged · 2 high" }]);
    expect(view(" Incomplete ", [" malware "], [{ category: " MALWARE ", count: 2 }])).toEqual(ordinary);
    expect(view("INCOMPLETE", [], [{ category: " spyware ", count: 1 }])?.checks).toEqual([{ tone: "danger", icon: "fail", label: "spyware · 1 high" }]);
  });
  it("still shows nothing for a scan in another state", () => {
    expect(view(" complete ", ["malware"], [{ category: "malware", count: 2 }])).toBeNull();
    expect(view("", [], [])).toBeNull();
  });
});
