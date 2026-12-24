import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const view = (scan: Record<string, unknown>) =>
  scanClearanceView({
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
        primary: { status: "completed", verdict: "no-findings", risk: "low" },
        specialist: { status: "not-started", verdict: null, risk: null },
        escalated: false,
      },
      ...scan,
    },
  } as never);

describe("a review area gap recorded in capitals", () => {
  it("still names its missing coverage", () => {
    const capital = view({ visibilityGaps: ["Primary:repository:partial", "specialist:template:Partial"] });
    expect(capital?.coverage.map((entry) => entry.label)).toContain("Primary: repository partial");
    expect(capital?.coverage.map((entry) => entry.label)).toContain("Specialist: template partial");
    expect(view({ visibilityGaps: ["Primary:repository:partial"] })).toEqual(view({ visibilityGaps: ["primary:repository:partial"] }));
    expect(view({ visibilityGaps: ["other:thing"] })?.coverage.map((entry) => entry.label)).toContain("other:thing");
  });
});
