// spec/security/remediation.md, "Story: Verify remediation and approve exact disclosure independently"; spec/security/remediation.md, "Only separately approved exact redacted content is disclosed, with embargo history"
import { describe, expect, it } from "vitest";
import { actionSpec, initialValues } from "../src/screens/security/cases/actionSpec.ts";
import { maintainerCase } from "../src/screens/security/cases/fixtures.ts";

describe("security case state forms open on the current state", () => {
  it("does not open remediation set to investigating on a resolved case", () => {
    const spec = actionSpec("remediation", { ...maintainerCase, remediationState: "resolved" });
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).remediationState).toBe("resolved");
  });

  it("does not open disclosure set to embargoed on a redaction-approved case", () => {
    const spec = actionSpec("disclosure", { ...maintainerCase, disclosureState: "redaction-approved" });
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).disclosureState).toBe("redaction-approved");
  });

  it("still opens on the first state before remediation starts", () => {
    const spec = actionSpec("remediation", { ...maintainerCase, remediationState: "not-started" });
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).remediationState).toBe("investigating");
  });
});
