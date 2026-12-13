// spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist"
import { assert, it } from "@effect/vitest";
import { type ScanResult, type ScanReview, resultProblems } from "../src/admission/result.ts";

const digest = "0".repeat(64);
const review = (runId: string, verdict: ScanReview["verdict"], risk: ScanReview["risk"], findingCount: number): ScanReview => ({
  provider: "provider", model: "model", promptPolicyRevision: "policy-1", inputManifestSha256: digest, runId,
  status: "completed", verdict, risk, findingCount,
});
const clean = (specialistReview: ScanReview | null): ScanResult => ({
  schemaVersion: "slop-vetting-result-v2", assessmentId: "vet_" + "0".repeat(32), projectId: "project", revision: 1,
  manifestSha256: digest, disposition: "clean", policyVersion: "policy-1",
  assessed: { repository: "owner/repo", commitSha: "0".repeat(40), templateSha256: digest, inputManifestSha256: digest, dependencyLocks: [] },
  scan: { runId: "scan-1", startedAt: "2026-12-13T00:00:00Z", completedAt: "2026-12-13T00:01:00Z", reportSha256: digest },
  coverage: {
    source: { state: "complete", items: 1 }, manifests: { state: "complete", items: 1 },
    dependencies: { state: "complete", items: 1 }, installScripts: { state: "complete", items: 1 },
    downloads: { state: "complete", items: 1 }, agentInstructions: { state: "complete", items: 1 },
  },
  checks: { "wallet-drainer": "passed", "credential-theft": "passed", "secret-exfiltration": "passed", "unsafe-execution": "passed", "prompt-injection": "passed" },
  visibilityGaps: [], execution: null, reusedAssessmentId: null,
  primaryReview: review("primary-1", "no-findings", "low", 0), specialistReview, artifacts: [],
  findings: [{ severity: "low", category: "other", summary: "low finding", evidence: "src/index.ts:1" }], confirmation: null,
});

it('a specialist review left ambiguous or high risk does not clear a clean scan (spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist")', () => {
  assert.deepStrictEqual(resultProblems(clean(null)), []);
  assert.deepStrictEqual(resultProblems(clean(review("specialist-1", "findings", "low", 1))), []);
  assert.deepStrictEqual(
    [review("specialist-1", "findings", "ambiguous", 1), review("specialist-1", "findings", "high", 1)].map((specialist) => resultProblems(clean(specialist))),
    [["The specialist review left the result ambiguous or high risk"], ["The specialist review left the result ambiguous or high risk"]],
  );
});
