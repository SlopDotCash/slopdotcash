// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";
const assessment = (over: Record<string, unknown> = {}, review: Record<string, unknown> = {}) =>
  ({
    state: "incomplete",
    heldArtifacts: 0,
    findingsLocation: "template",
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: {
        primary: { status: "completed", verdict: "no-findings", risk: "low", ...review },
        specialist: null,
        escalated: false,
      },
    },
    ...over,
  }) as never;
describe("scan clearance recorded padded", () => {
  it("still shows its badges", () => {
    const padded = scanClearanceView(assessment({ state: " Incomplete ", findingsLocation: " Template " }, { status: " Completed ", verdict: " No-Findings ", risk: " Low " }));
    expect(padded).toEqual({
      checks: [{ tone: "success", icon: "pass", label: "No check flagged" }],
      coverage: [],
      review: [
        { tone: "success", icon: "pass", label: "Primary: clear" },
        { tone: "info", icon: "note", label: "Slop-side block" },
      ],
    });
    expect(scanClearanceView(assessment())).toEqual(padded);
  });
  it("still reads a padded malicious verdict and repository location as their own badges", () => {
    const view = scanClearanceView(assessment({ state: " INCOMPLETE ", findingsLocation: " Repository " }, { verdict: " Malicious-Suspected ", risk: " High " }));
    expect(view?.checks).toEqual([
      { tone: "success", icon: "pass", label: "No check flagged" },
      { tone: "warning", icon: "note", label: "Findings: repository" },
    ]);
    expect(view?.review).toEqual([{ tone: "danger", icon: "fail", label: "Primary: suspected malicious" }]);
  });
  it("still shows no view for a completed assessment, and a padded not-started review as not run", () => {
    expect(scanClearanceView(assessment({ state: " Complete " }))).toBeNull();
    const view = scanClearanceView(assessment({}, { status: " Not-Started ", verdict: null, risk: null }));
    expect(view?.review[0]).toEqual({ tone: "neutral", icon: "skip", label: "Primary not run" });
  });
});
