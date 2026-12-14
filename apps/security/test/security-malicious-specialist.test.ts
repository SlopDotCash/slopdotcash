// spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist"; spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence"
import { assert, describe, it } from "@effect/vitest";
import { type ScanResult, type ScanReview, resultProblems, resultProven, scanSchema } from "../src/admission/result.ts";

const inventory = "b".repeat(64);

const review = (overrides: Partial<ScanReview>): ScanReview => ({
  provider: "surplus",
  model: "review-model",
  promptPolicyRevision: "slop-scan-review-4",
  inputManifestSha256: inventory,
  runId: "run-review",
  status: "completed",
  verdict: "malicious-suspected",
  risk: "high",
  findingCount: 1,
  ...overrides,
});

const malicious = (overrides: Partial<ScanResult>): ScanResult => ({
  schemaVersion: scanSchema,
  assessmentId: `vet_${"c".repeat(32)}`,
  projectId: "test-proj",
  revision: 1,
  manifestSha256: "a".repeat(64),
  disposition: "malicious",
  policyVersion: "slop-scan-policy-v2",
  assessed: {
    repository: "owner/repo",
    commitSha: "d".repeat(40),
    templateSha256: "a".repeat(64),
    inputManifestSha256: inventory,
    dependencyLocks: [],
  },
  scan: { runId: "scan_test", startedAt: "2026-11-19T00:00:00.000Z", completedAt: "2026-11-19T00:10:00.000Z", reportSha256: "e".repeat(64) },
  coverage: {
    source: { state: "complete", items: 1 },
    manifests: { state: "complete", items: 1 },
    dependencies: { state: "complete", items: 1 },
    installScripts: { state: "complete", items: 1 },
    downloads: { state: "complete", items: 1 },
    agentInstructions: { state: "complete", items: 1 },
  },
  checks: {
    "wallet-drainer": "passed",
    "credential-theft": "passed",
    "secret-exfiltration": "passed",
    "unsafe-execution": "passed",
    "prompt-injection": "passed",
  },
  visibilityGaps: [],
  execution: null,
  reusedAssessmentId: null,
  primaryReview: review({}),
  specialistReview: null,
  artifacts: [],
  findings: [{ severity: "high", category: "wallet-drainer", summary: "drains wallets", evidence: "src/drain.ts" }],
  confirmation: { basis: "verified-source-evidence", rule: "wallet-drainer", evidence: ["src/drain.ts"] },
  ...overrides,
});

describe('Confirmed malice needs the completed specialist review it escalated to (spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence")', () => {
  it("refuses a malicious disposition whose high-risk primary review never reached the specialist", () => {
    const result = malicious({});
    assert.deepStrictEqual(resultProblems(result), ["An ambiguous or high-risk result needs a specialist review"]);
    assert.strictEqual(resultProven(result), false);
  });

  it("refuses a malicious disposition whose specialist review did not complete", () => {
    const result = malicious({ specialistReview: review({ status: "failed", verdict: null, risk: null }) });
    assert.deepStrictEqual(resultProblems(result), ["The specialist review did not complete"]);
    assert.strictEqual(resultProven(result), false);
  });

  it("accepts a malicious disposition once the specialist review completed on the assessed inventory", () => {
    const result = malicious({ specialistReview: review({ verdict: "findings" }) });
    assert.deepStrictEqual(resultProblems(result), []);
    assert.strictEqual(resultProven(result), true);
  });

  it("still accepts a malicious disposition that never escalated, on trusted confirmation alone", () => {
    const result = malicious({
      primaryReview: review({ verdict: "no-findings", risk: "low", findingCount: 0 }),
      findings: [],
    });
    assert.deepStrictEqual(resultProblems(result), []);
    assert.strictEqual(resultProven(result), true);
  });
});
