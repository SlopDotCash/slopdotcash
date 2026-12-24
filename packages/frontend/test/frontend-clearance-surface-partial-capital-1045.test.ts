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

describe("an incomplete surface recorded as Partial", () => {
  it("still badges as partial", () => {
    const capital = view({ incompleteSurfaces: [{ surface: "repository", state: "Partial" }] });
    expect(capital).toEqual(view({ incompleteSurfaces: [{ surface: "repository", state: "partial" }] }));
    expect(capital?.coverage.map((entry) => entry.label)).toContain("repository partial");
    expect(view({ incompleteSurfaces: [{ surface: "repository", state: "Unsupported" }] })?.coverage.map((entry) => entry.label)).toContain("repository unsupported");
    expect(view({ incompleteSurfaces: [{ surface: "repository", state: "unsupported" }] })?.coverage.map((entry) => entry.label)).toContain("repository unsupported");
  });
});
