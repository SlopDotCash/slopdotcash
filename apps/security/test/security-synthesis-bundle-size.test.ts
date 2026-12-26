import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "@repo/platform/git/bytes";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import { SCAN_THREATS } from "../src/scanner/inspect/model.ts";
import { SCAN_PROMPT_REVISION, type ScannerEvidence, preparedBundle } from "../src/scanner/providers/review.ts";
import { type PlannedCall, synthesisCall } from "../src/scanner/review/batches.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('Synthesis evidence stays a sendable bundle (spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence")', () => {
  it("summarizes large batch findings instead of exceeding the bundle limit", () => {
    const inspection = inspectRepository({ files: [{ path: "README.md", bytes: utf8("Hello.\n") }] });
    const coverage = Object.fromEntries(SCAN_THREATS.map((threat) => [threat, "complete"])) as NonNullable<ScannerEvidence["coverage"]>;
    const batches: PlannedCall[] = [];
    const results: ScannerEvidence[] = [];
    for (let batch = 0; batch < 40; batch += 1) {
      const evidence = JSON.stringify({ items: [{ id: `src/file-${batch}.ts`, text: "x", sha256: sha256Of("x") }], visibilityGaps: [] });
      batches.push({ evidence, inputSha256: sha256Of(evidence), items: 1, estimatedTokens: 10 });
      const findings = Array.from({ length: 20 }, (_, index) => ({
        severity: index === 0 ? "critical" : "low",
        impact: "deliberate-harm" as const,
        summary: `batch ${batch} finding ${index} ${"detail ".repeat(280)}`,
        evidenceIds: [`src/file-${batch}.ts`],
        needs: "context ".repeat(120),
      }));
      results.push({
        review: {
          reviewer: "opus",
          provider: "surplus",
          model: "claude-sonnet-5.5",
          promptPolicyRevision: SCAN_PROMPT_REVISION,
          inputManifestSha256: inspection.inventorySha256,
          runId: `run-${batch}`,
          status: "completed",
          verdict: "findings",
          findingCount: findings.length,
        },
        promptSha256: "a".repeat(64),
        responseSha256: "a".repeat(64),
        providerRequestId: null,
        returnedModel: null,
        coverage,
        confidence: 0.9,
        findings,
        matches: [],
        usage: null,
        cost: null,
        visibilityGaps: [],
      });
    }
    const call = synthesisCall(inspection, batches, results, 150_000, []);
    assert.isAtMost(utf8(call.evidence).byteLength, 1024 * 1024);
    const bundle = preparedBundle(call.evidence, call.inputSha256);
    assert.isDefined(bundle);
    if (bundle === undefined) return;
    assert.strictEqual(bundle.items.length, 41);
    assert.strictEqual(bundle.items[0]?.id, "prepass");
    assert.strictEqual(bundle.items[40]?.id, "batch-40");
    for (const item of bundle.items.slice(1)) {
      assert.include(item.text, '"verdict":"findings"');
      assert.include(item.text, '"severity":"critical"');
      assert.include(item.text, "finding 0");
    }
  });
});
