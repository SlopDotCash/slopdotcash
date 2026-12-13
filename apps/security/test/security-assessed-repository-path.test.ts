import { expect, it } from "vitest";
import { parseResult } from "../src/admission/result.ts";

const digest = "a".repeat(64);
const review = {
  provider: "surplus",
  model: "claude-sonnet-5.5",
  promptPolicyRevision: "slop-scan-review-4",
  inputManifestSha256: digest,
  runId: "run-primary",
  status: "completed",
  verdict: "no-findings",
  risk: "low",
  findingCount: 0,
};
const surface = { state: "complete", items: 1 };

const resultWithRepository = (repository: string) => ({
  schemaVersion: "slop-vetting-result-v2",
  assessmentId: `vet_${"c".repeat(32)}`,
  projectId: "test-proj",
  revision: 1,
  manifestSha256: digest,
  disposition: "clean",
  policyVersion: "test-policy",
  assessed: {
    repository,
    commitSha: "b".repeat(40),
    templateSha256: digest,
    inputManifestSha256: digest,
    dependencyLocks: [],
  },
  scan: { runId: "scan-test", startedAt: "2026-11-19T00:00:00.000Z", completedAt: "2026-11-19T00:01:00.000Z", reportSha256: digest },
  coverage: {
    source: surface,
    manifests: surface,
    dependencies: surface,
    installScripts: surface,
    downloads: surface,
    agentInstructions: surface,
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
  primaryReview: review,
  specialistReview: null,
  artifacts: [],
  findings: [],
  confirmation: null,
});

it('reads a scan result naming the assessed repository by its owner path (spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence")', () => {
  expect(parseResult(resultWithRepository("SlopDotCash/slopdotcash")).kind).toBe("parsed");
  expect(parseResult(resultWithRepository("acme/widget.js")).kind).toBe("parsed");
  expect(parseResult(resultWithRepository("acme/.github")).kind).toBe("parsed");
});

it('refuses a scan result whose assessed repository is not an owner path (spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence")', () => {
  for (const repository of ["slopdotcash", "not a repository", "owner/repo/extra", "../repo", "owner/..", "https://github.com/owner/repo", ".../...", "-/-", "owner/...", "de--mo/repo"]) {
    expect(parseResult(resultWithRepository(repository)).kind).toBe("invalid");
  }
});

const legacyWithRepository = (repository: string) => ({
  schemaVersion: "slop-vetting-result-v1",
  assessmentId: `vet_${"c".repeat(32)}`,
  projectId: "test-proj",
  revision: 1,
  manifestSha256: digest,
  disposition: "clean",
  policyVersion: "test-policy",
  assessed: {
    repository,
    commitSha: "b".repeat(40),
    templateSha256: digest,
    inputManifestSha256: digest,
    dependencyLocks: [],
  },
  environment: {
    vmProvider: "test-vm",
    isolation: "microvm",
    imageSha256: digest,
    collectorId: "collector-1",
    runId: "run-env",
    startedAt: "2026-11-19T00:00:00.000Z",
    completedAt: "2026-11-19T00:01:00.000Z",
  },
  telemetry: {
    coverage: Object.fromEntries(
      ["process", "file", "memoryMap", "blockDevice", "privilege", "dynamicLoading", "dns", "network", "http", "artifactDiff", "canary"].map((channel) => [channel, "complete"]),
    ),
    visibilityGaps: [],
    tamperDetected: false,
    canaryAccessAttempts: 0,
    egress: "default-deny",
  },
  traceSha256: digest,
  modelReviews: ["astra", "opus"].map((reviewer) => ({
    reviewer,
    provider: "surplus",
    model: "claude-sonnet-5.5",
    promptPolicyRevision: "slop-scan-review-4",
    inputManifestSha256: digest,
    runId: `run-${reviewer}`,
    status: "completed",
    verdict: "no-findings",
    findingCount: 0,
  })),
  artifacts: [],
  findings: [],
  confirmation: null,
});

it('reads a legacy result naming the assessed repository by its owner path (spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence")', () => {
  expect(parseResult(legacyWithRepository("SlopDotCash/slopdotcash")).kind).toBe("parsed");
});

it('refuses a legacy result whose assessed repository is not an owner path (spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence")', () => {
  for (const repository of ["not a repository", ".../...", "-/-"]) {
    expect(parseResult(legacyWithRepository(repository)).kind).toBe("invalid");
  }
});
