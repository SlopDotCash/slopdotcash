import { expect, it } from "vitest";
import { parseResult } from "../src/admission/result.ts";

const digest = "a".repeat(64);
const surfaces = ["source", "manifests", "dependencies", "installScripts", "downloads", "agentInstructions"];
const threats = ["wallet-drainer", "credential-theft", "secret-exfiltration", "unsafe-execution", "prompt-injection"];

const resultWithArtifact = (state: string, analysis: string) => ({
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
    status: "completed",
    verdict: "no-findings",
    risk: "low",
    findingCount: 0,
  },
  specialistReview: null,
  artifacts: [{ sha256: digest, parentSha256: null, origin: "repository", path: "payload.bin", type: "binary", state, analysis, requestedExecution: true }],
  findings: [],
  confirmation: null,
});

it('reads a scan result whose artifact state matches its analysis (spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets")', () => {
  expect(parseResult(resultWithArtifact("blocked", "suspicious")).kind).toBe("parsed");
  expect(parseResult(resultWithArtifact("blocked", "malicious")).kind).toBe("parsed");
  expect(parseResult(resultWithArtifact("quarantined", "pending")).kind).toBe("parsed");
  expect(parseResult(resultWithArtifact("released", "detonation-clean")).kind).toBe("parsed");
});

it('refuses a scan result whose suspicious or malicious artifact is not blocked (spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets")', () => {
  expect(parseResult(resultWithArtifact("quarantined", "suspicious")).kind).toBe("invalid");
  expect(parseResult(resultWithArtifact("quarantined", "malicious")).kind).toBe("invalid");
  expect(parseResult(resultWithArtifact("released", "suspicious")).kind).toBe("invalid");
  expect(parseResult(resultWithArtifact("released", "malicious")).kind).toBe("invalid");
});
