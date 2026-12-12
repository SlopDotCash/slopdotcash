// spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence"
import { assert, describe, it } from "@effect/vitest";
import type { ScannerEvidence } from "../src/scanner/providers/review.ts";
import { verifyCoverage } from "../src/scanner/review/coverage.ts";

function synthesisEvidence(reference: string): ScannerEvidence {
  return {
    review: {
      reviewer: "opus",
      provider: "surplus",
      model: "claude-sonnet-5.5",
      promptPolicyRevision: "slop-scan-synthesis-4",
      inputManifestSha256: "0".repeat(64),
      runId: "run-synthesis-gap",
      status: "completed",
      verdict: "no-findings",
      findingCount: 0,
    },
    promptSha256: "1".repeat(64),
    responseSha256: "2".repeat(64),
    providerRequestId: "response-1",
    returnedModel: "claude-sonnet-5.5",
    coverage: {
      "wallet-drainer": "complete",
      "credential-theft": "complete",
      "secret-exfiltration": "complete",
      "unsafe-execution": "partial",
      "prompt-injection": "complete",
    },
    coverageGaps: [{ threat: "unsafe-execution", supplied: true, reference }],
    confidence: 0.9,
    findings: [],
    usage: null,
    cost: null,
    visibilityGaps: ["opus:unsafe-execution:partial"],
  };
}

describe("Synthesis supplied coverage gaps", () => {
  it("resolves only a gap naming an item supplied to synthesis", () => {
    const scope = {
      kind: "synthesis" as const,
      supplied: new Set(["prepass", "batch-1"]),
      elsewhere: new Set<string>(),
      covered: new Set<string>(),
    };

    assert.strictEqual(
      verifyCoverage(synthesisEvidence("batch-1"), scope).verifiedCoverage?.["unsafe-execution"],
      "complete",
    );
    assert.strictEqual(
      verifyCoverage(synthesisEvidence("batch-99"), scope).verifiedCoverage?.["unsafe-execution"],
      "partial",
    );
  });
});
