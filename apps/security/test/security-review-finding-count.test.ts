
import { describe, expect, it } from "vitest";
import { parseResult } from "../src/admission/result.ts";
const digest = "a".repeat(64);
const review = (findingCount: number) => ({
  provider: "provider",
  model: "model",
  promptPolicyRevision: "v1",
  inputManifestSha256: digest,
  runId: "run-1",
  status: "completed",
  verdict: "no-findings",
  risk: "low",
  findingCount,
});
const result = (findingCount: number) => ({
  schemaVersion: "slop-vetting-result-v2",
  assessmentId: `vet_${"b".repeat(32)}`,
  projectId: "project",
  revision: 1,
  manifestSha256: digest,
  disposition: "clean",
  policyVersion: "v1",
  assessed: {
    repository: "owner/repo",
    commitSha: "c".repeat(40),
    templateSha256: digest,
    inputManifestSha256: digest,
    dependencyLocks: [],
  },
  scan: { runId: "scan-1", startedAt: "2026-01-01T00:00:00Z", completedAt: "2026-01-01T00:01:00Z", reportSha256: digest },
  coverage: Object.fromEntries(["source", "manifests", "dependencies", "installScripts", "downloads", "agentInstructions"].map((surface) => [surface, { state: "complete", items: 1 }])),
  checks: Object.fromEntries(["wallet-drainer", "credential-theft", "secret-exfiltration", "unsafe-execution", "prompt-injection"].map((threat) => [threat, "passed"])),
  visibilityGaps: [],
  execution: null,
  reusedAssessmentId: null,
  primaryReview: review(findingCount),
  specialistReview: null,
  artifacts: [],
  findings: [],
  confirmation: null,
});
describe("review finding count", () => {
  it("a no-findings review carrying findings does not parse", () => {
    expect(parseResult(result(5)).kind).toBe("invalid");
    expect(parseResult(result(0)).kind).toBe("parsed");
  });
});
