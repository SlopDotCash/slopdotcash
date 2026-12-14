// spec/security/admission.md, "A reused clean result cites one original clean scan of the same repository and commit"
import { describe, expect, it } from "vitest";
import { sameEvidence } from "../src/admission/gates.ts";

const evidence = (patch: Record<string, unknown> = {}) => ({
  inputManifestSha256: "a".repeat(64), sourceInventorySha256: "b".repeat(64), templateSha256: "c".repeat(64),
  hasExecution: false, artifactCount: 0, policyVersion: "v1", runId: "run-1", reportSha256: "d".repeat(64), ...patch,
});

describe("reused clean evidence identity", () => {
  it("does not match on blank identity fields", () => {
    expect(sameEvidence(evidence({ inputManifestSha256: "", templateSha256: "", policyVersion: "", runId: "", reportSha256: "" }), evidence({ inputManifestSha256: "", templateSha256: "", policyVersion: "", runId: "", reportSha256: "" }), "", "")).toBe(false);
    expect(sameEvidence(evidence(), evidence(), "example/repo", "example/repo")).toBe(true);
  });
});
