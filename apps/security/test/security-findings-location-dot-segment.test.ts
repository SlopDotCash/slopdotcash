import { describe, expect, it } from "vitest";
import { findingsLocationOf } from "../src/admission/summary.ts";

const finding = (evidence: string) => ({ severity: "high" as const, category: "malware", summary: "found", evidence });
const artifact = (path: string) => ({
  sha256: "a".repeat(64),
  parentSha256: null,
  origin: "repository",
  path,
  type: "binary" as const,
  state: "quarantined" as const,
  analysis: "pending" as const,
  requestedExecution: false,
});

describe("findingsLocationOf", () => {
  it('leaves a dot-segment evidence or artifact path unlocated instead of calling it repository (spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads")', () => {
    expect(findingsLocationOf({ artifacts: [], findings: [finding("../../etc/passwd:1")] })).toBe("unknown");
    expect(findingsLocationOf({ artifacts: [], findings: [finding("src/../../secret:2")] })).toBe("unknown");
    expect(findingsLocationOf({ artifacts: [artifact("../outside.bin")], findings: [] })).toBe("unknown");
    expect(findingsLocationOf({ artifacts: [], findings: [finding("./src/index.ts:3")] })).toBe("repository");
    expect(findingsLocationOf({ artifacts: [], findings: [finding("slop-skill-template/SKILL.md:1")] })).toBe("template");
  });
});
