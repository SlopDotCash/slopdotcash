import { describe, expect, it } from "vitest";
import { disclosureRelevant } from "../src/screens/security/cases/labels.ts";

const relevant = (record: Record<string, unknown>) => disclosureRelevant(record as never);

describe("security case disclosure relevance", () => {
  it("is relevant for known post-embargo states and resolved remediation", () => {
    expect(relevant({ disclosureState: "redaction-approved" })).toBe(true);
    expect(relevant({ disclosureState: "disclosed" })).toBe(true);
    expect(relevant({ disclosureState: "embargoed", remediationState: "resolved" })).toBe(true);
    expect(relevant({ disclosureState: "embargoed", remediationState: "mitigation-verified" })).toBe(true);
    expect(relevant({})).toBe(true);
  });

  it("is not relevant for an embargoed or unknown disclosure state", () => {
    expect(relevant({ disclosureState: "embargoed", remediationState: "not-started" })).toBe(false);
    for (const disclosureState of ["", " ", "unknown", "Disclosed", "lifted"]) {
      expect(relevant({ disclosureState, remediationState: "not-started" })).toBe(false);
    }
  });
});
