// spec/security/enforcement.md, "Clearance and restrictions are separate dimensions with their own records"
import { describe, expect, it } from "vitest";
import { scanClearanceView } from "../src/projections/clearance.ts";

const view = (category: string) =>
  scanClearanceView({
    state: "incomplete",
    heldArtifacts: 0,
    scan: {
      flaggedChecks: [category],
      checksNotRun: [],
      incompleteSurfaces: [],
      visibilityGaps: [],
      openFindings: [],
      review: { primary: { status: "completed", verdict: "no-findings", risk: "low" }, specialist: null, escalated: false },
    },
  });

describe("clearance category words", () => {
  it("reads a category starting with an acronym as words", () => {
    expect(view("SSRFCheck")?.checks.map((badge) => badge.label)).toEqual(["SSRF check flagged"]);
  });
  it("still reads an ordinary camel-case category as words", () => {
    expect(view("maliciousCode")?.checks.map((badge) => badge.label)).toEqual(["malicious code flagged"]);
  });
});
