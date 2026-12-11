// spec/security/remediation.md, "Story: Verify remediation and approve exact disclosure independently"; spec/security/remediation.md, "Only separately approved exact redacted content is disclosed, with embargo history"
import { describe, expect, it } from "vitest";
import { type ActionSpec, actionFields } from "../src/screens/security/cases/actionSpec.ts";

const remediation: ActionSpec = {
  title: "Remediation",
  submit: "Save remediation state",
  fields: [
    {
      name: "remediationState",
      label: "Remediation state",
      kind: "select",
      options: [
        ["investigating", "Investigating"],
        ["resolved", "Resolved"],
        ["mitigation-verified", "Mitigated"],
      ],
    },
    { name: "evidenceReference", label: "Evidence ref", kind: "text", optional: true, requiredWhen: { field: "remediationState", values: ["resolved", "mitigation-verified"] } },
    { name: "reason", label: "Reason", kind: "textarea", optional: true },
  ],
};

const disclosure: ActionSpec = {
  title: "Disclosure",
  submit: "Save disclosure decision",
  fields: [
    {
      name: "disclosureState",
      label: "Disclosure state",
      kind: "select",
      options: [
        ["embargoed", "Embargoed"],
        ["redaction-approved", "Redaction approved"],
        ["disclosed", "Disclosed"],
      ],
    },
    { name: "redactedContentDigest", label: "Redacted SHA-256", kind: "text", optional: true, requiredWhen: { field: "disclosureState", values: ["redaction-approved", "disclosed"] } },
  ],
};

describe("security case conditionally required fields", () => {
  it("rejects a whitespace-only evidence reference once remediation is resolved (spec/security/remediation.md, \"Verify remediation and approve exact disclosure independently\")", () => {
    expect(actionFields("remediation", remediation, { remediationState: "resolved", evidenceReference: "   ", reason: "" })).toEqual({
      ok: false,
      message: "Enter the evidence ref.",
    });
    expect(actionFields("remediation", remediation, { remediationState: "mitigation-verified", evidenceReference: "", reason: "" })).toEqual({
      ok: false,
      message: "Enter the evidence ref.",
    });
  });

  it("still omits the evidence reference before it is required and keeps a supplied one", () => {
    expect(actionFields("remediation", remediation, { remediationState: "investigating", evidenceReference: "   ", reason: "  " })).toEqual({
      ok: true,
      fields: { remediationState: "investigating" },
    });
    expect(actionFields("remediation", remediation, { remediationState: "resolved", evidenceReference: "evidence-1", reason: "" })).toEqual({
      ok: true,
      fields: { remediationState: "resolved", evidenceReference: "evidence-1" },
    });
  });

  it("rejects a whitespace-only redacted digest once disclosure needs exact content (spec/security/remediation.md, \"Only separately approved exact redacted content is disclosed, with embargo history\")", () => {
    expect(actionFields("disclosure", disclosure, { disclosureState: "disclosed", redactedContentDigest: " \t " })).toEqual({
      ok: false,
      message: "Enter the redacted sha-256.",
    });
    expect(actionFields("disclosure", disclosure, { disclosureState: "embargoed", redactedContentDigest: "   " })).toEqual({
      ok: true,
      fields: { disclosureState: "embargoed" },
    });
  });
});
