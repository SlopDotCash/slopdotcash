import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const view = (primary: object, specialist: object) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    scan: {
      flaggedChecks: [],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: { primary, specialist, escalated: false },
    },
  } as never);

describe("a scan review outcome recorded with underscores", () => {
  it("still badges by its outcome", () => {
    const underscored = view(
      { status: "completed", verdict: "malicious_suspected", risk: "low" },
      { status: "not_started", verdict: null, risk: null },
    );
    expect(underscored?.review.map((entry) => entry.label)).toContain("Primary: suspected malicious");
    expect(underscored?.review.map((entry) => entry.label)).toContain("Specialist not run");
    const ordinary = view(
      { status: "completed", verdict: "no-findings", risk: "low" },
      { status: "not-started", verdict: null, risk: null },
    );
    expect(ordinary?.review.map((entry) => entry.label)).toContain("Primary: clear");
    expect(ordinary?.review.map((entry) => entry.label)).toContain("Specialist not run");
    // A blank recorded verdict is no verdict, never a clear pass; a blank status is not run.
    const blank = view(
      { status: "completed", verdict: "   ", risk: "low" },
      { status: "  ", verdict: null, risk: null },
    );
    expect(blank?.review.map((entry) => entry.label)).toContain("Primary: no verdict");
    expect(blank?.review.map((entry) => entry.label)).toContain("Specialist not run");
    // An unrecognized recorded verdict or risk fails closed, never to clear.
    for (const primary of [
      { status: "completed", verdict: "failed", risk: "low" },
      { status: "completed", verdict: "no-findings", risk: "critical" },
    ]) {
      const unknown = view(primary, { status: "not-started", verdict: null, risk: null });
      expect(unknown?.review.map((entry) => entry.label)).toContain("Primary: unrecognized outcome");
      expect(unknown?.review.map((entry) => entry.label)).not.toContain("Primary: clear");
    }
  });
});
