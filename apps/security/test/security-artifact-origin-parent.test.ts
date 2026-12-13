import { expect, it } from "vitest";
import { parseResult } from "../src/admission/result.ts";

const digest = "a".repeat(64);
const parent = "b".repeat(64);
const surfaces = ["source", "manifests", "dependencies", "installScripts", "downloads", "agentInstructions"];
const threats = ["wallet-drainer", "credential-theft", "secret-exfiltration", "unsafe-execution", "prompt-injection"];

const artifactWith = (artifact: Record<string, unknown>) => ({ sha256: digest, parentSha256: null, origin: "repository", path: "payload.bin", type: "binary", state: "quarantined", analysis: "pending", requestedExecution: true, ...artifact });
const resultWithArtifacts = (artifacts: ReadonlyArray<Record<string, unknown>>) => ({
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
  artifacts,
  findings: [],
  confirmation: null,
});
const resultWithArtifact = (artifact: Record<string, unknown>) => resultWithArtifacts([artifactWith(artifact)]);

it('reads a scan result whose artifact origin names its parentage (spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets")', () => {
  expect(parseResult(resultWithArtifact({})).kind).toBe("parsed");
  expect(parseResult(resultWithArtifact({ parentSha256: parent, origin: "archive" })).kind).toBe("parsed");
});

it('refuses a scan result whose artifact origin contradicts its parent (spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets")', () => {
  expect(parseResult(resultWithArtifact({ origin: "archive" })).kind).toBe("invalid");
  expect(parseResult(resultWithArtifact({ parentSha256: parent, origin: "repository" })).kind).toBe("invalid");
  expect(parseResult(resultWithArtifact({ origin: "download" })).kind).toBe("invalid");
  expect(parseResult(resultWithArtifact({ parentSha256: digest, origin: "archive" })).kind).toBe("invalid");
});

it('refuses a scan result whose artifact parentage cycles (spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets")', () => {
  const other = "d".repeat(64);
  const third = "e".repeat(64);
  expect(parseResult(resultWithArtifacts([
    artifactWith({ sha256: digest, parentSha256: other, origin: "archive" }),
    artifactWith({ sha256: other, parentSha256: digest, origin: "archive" }),
  ])).kind).toBe("invalid");
  expect(parseResult(resultWithArtifacts([
    artifactWith({ sha256: digest, parentSha256: other, origin: "archive" }),
    artifactWith({ sha256: other, parentSha256: third, origin: "archive" }),
    artifactWith({ sha256: third, parentSha256: digest, origin: "archive" }),
  ])).kind).toBe("invalid");
  expect(parseResult(resultWithArtifacts([
    artifactWith({}),
    artifactWith({ sha256: other, parentSha256: digest, origin: "archive" }),
    artifactWith({ sha256: third, parentSha256: other, origin: "archive" }),
  ])).kind).toBe("parsed");
});
