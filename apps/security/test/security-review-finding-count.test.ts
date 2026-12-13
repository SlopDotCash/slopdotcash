import { expect, it } from "vitest";
import { parseResult } from "../src/admission/result.ts";

const digest = "a".repeat(64);
const surfaces = ["source", "manifests", "dependencies", "installScripts", "downloads", "agentInstructions"];
const threats = ["wallet-drainer", "credential-theft", "secret-exfiltration", "unsafe-execution", "prompt-injection"];

const resultWithReview = (verdict: string | null, findingCount: number, status = "completed", risk: string | null = "low") => ({
  schemaVersion: "slop-vetting-result-v2",
  assessmentId: `vet_${"c".repeat(32)}`,
  projectId: "test-proj",
  revision: 1,
  manifestSha256: digest,
  disposition: "incomplete",
  policyVersion: "test-policy",
  assessed: { repository: "owner/repo", commitSha: "b".repeat(40), templateSha256: digest, inputManifestSha256: digest, dependencyLocks: [] },
  scan: { runId: "scan-test", startedAt: "2026-11-19T00:00:00.000Z", completedAt: "2026-11-19T00:01:00.000Z", reportSha256: digest },
  coverage: Object.fromEntries(surfaces.map((surface) => [surface, { state: "complete", items: 1 }])),
  checks: Object.fromEntries(threats.map((threat) => [threat, "passed"])),
  visibilityGaps: [],
  execution: null,
  reusedAssessmentId: null,
  primaryReview: {
    provider: "surplus",
    model: "claude-sonnet-5.5",
    promptPolicyRevision: "slop-scan-review-4",
    inputManifestSha256: digest,
    runId: "run-primary",
    status,
    verdict,
    risk,
    findingCount,
  },
  specialistReview: null,
  artifacts: [],
  findings: [],
  confirmation: null,
});

it('reads a scan result whose review finding count matches its verdict (spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist")', () => {
  expect(parseResult(resultWithReview("no-findings", 0)).kind).toBe("parsed");
  expect(parseResult(resultWithReview("findings", 2)).kind).toBe("parsed");
  expect(parseResult(resultWithReview("malicious-suspected", 1)).kind).toBe("parsed");
});

it('refuses a scan result whose review finding count contradicts its verdict (spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist")', () => {
  expect(parseResult(resultWithReview("no-findings", 5)).kind).toBe("invalid");
  expect(parseResult(resultWithReview("findings", 0)).kind).toBe("invalid");
  expect(parseResult(resultWithReview("malicious-suspected", 0)).kind).toBe("invalid");
  expect(parseResult(resultWithReview(null, 5, "failed", null)).kind).toBe("invalid");
  expect(parseResult(resultWithReview(null, 0, "failed", null)).kind).toBe("parsed");
});
