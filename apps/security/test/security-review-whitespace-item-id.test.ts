import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "@repo/platform/git/bytes";
import { treeEntries } from "../src/scanner/acquire/objects.ts";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import type { ScanInputFile } from "../src/scanner/inspect/model.ts";
import {
  PINNED_SCANNER_PROFILES,
  type ScannerProfile,
  preparedBundle,
  reviewedReply,
  startedEvidence,
} from "../src/scanner/providers/review.ts";
import { planReview } from "../src/scanner/review/batches.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

const profile: ScannerProfile = {
  transport: "anthropic-messages",
  ...PINNED_SCANNER_PROFILES["anthropic-messages"],
  maxOutputTokens: 4096,
  rateCard: {
    uncachedInputNanoUsdPerToken: "3000",
    cachedInputNanoUsdPerToken: "300",
    cacheCreationNanoUsdPerToken: "3750",
    outputNanoUsdPerToken: "15000",
  },
};

describe('Review evidence bundle item IDs (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("accepts Git-valid whitespace-only text file paths in preparedBundle and supplied review gaps", () => {
    const files: ScanInputFile[] = [
      { path: " ", bytes: utf8("export const space = 1;\n") },
      { path: "   ", bytes: utf8("export const spaces = 3;\n") },
      { path: "\u3000", bytes: utf8("export const ideographic = 1;\n") },
      { path: "slop-skill-template/SKILL.md", bytes: utf8("# template\n"), templateInput: true },
    ];
    const lsTree = files
      .filter((file) => !file.templateInput)
      .map((file, index) => `100644 blob ${String(index + 1).padStart(40, "0")}\t${file.path}\0`)
      .join("");
    const listed = treeEntries(utf8(lsTree));
    assert.strictEqual(listed.kind, "entries");

    const inspection = inspectRepository({ files });
    const plan = planReview(inspection);
    if (plan.mode !== "single") assert.fail("expected single review plan");

    const bundle = preparedBundle(plan.call.evidence, plan.call.inputSha256);
    assert.isDefined(bundle);
    if (bundle === undefined) return;
    assert.deepStrictEqual(
      bundle.items.map((item) => item.id),
      ["/slop-scan/deterministic-coverage", " ", "   ", "\u3000"],
    );

    const started = startedEvidence({
      profile,
      inputSha256: plan.call.inputSha256,
      runId: "run-whitespace-id",
      synthesis: false,
      gaps: bundle.visibilityGaps,
    });
    const replyText = JSON.stringify({
      verdict: "findings",
      confidence: 0.9,
      coverage: {
        "wallet-drainer": "complete",
        "credential-theft": "complete",
        "secret-exfiltration": "complete",
        "unsafe-execution": "partial",
        "prompt-injection": "complete",
      },
      findings: [
        {
          severity: "low",
          impact: "product",
          summary: "Whitespace-only filename reviewed",
          evidenceIds: ["   "],
        },
      ],
      gaps: [
        {
          threat: "unsafe-execution",
          supplied: true,
          reference: "   ",
        },
      ],
    });
    const reviewed = reviewedReply(started, profile, bundle, {
      text: replyText,
      model: profile.model,
      usage: { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 },
      responseId: "resp-1",
      responseSha256: sha256Of(replyText),
    });
    assert.strictEqual(reviewed.review.status, "completed");
    assert.strictEqual(reviewed.findings[0]?.evidenceIds[0], "   ");
    assert.strictEqual(reviewed.coverageGaps?.[0]?.reference, "   ");
  });

  it("keeps inventory item IDs unique when a real path matches a generated part ID", () => {
    const files: ScanInputFile[] = [
      { path: "a", bytes: utf8("x".repeat(300 * 1024)) },
      { path: "a#part-1-of-2", bytes: utf8("export const part = 1;\n") },
    ];
    const inspection = inspectRepository({ files });
    const ids = inspection.items.map((item) => item.id);
    assert.strictEqual(new Set(ids).size, ids.length);
    const plan = planReview(inspection);
    if (plan.mode !== "single") assert.fail("expected single review plan");
    assert.isDefined(preparedBundle(plan.call.evidence, plan.call.inputSha256));
  });

  it("still rejects empty, control-character, and over-length item IDs and blank unsupplied gap references", () => {
    const makeEvidence = (id: string) => {
      const text = "x";
      const evidence = JSON.stringify({
        items: [{ id, text, sha256: sha256Of(text) }],
        visibilityGaps: [],
      });
      return { evidence, sha: sha256Of(evidence) };
    };
    for (const badId of ["", "\n", "\t", "a\x00b", "a\x7fb", "x".repeat(1101)]) {
      const { evidence, sha } = makeEvidence(badId);
      assert.isUndefined(preparedBundle(evidence, sha));
    }

    const valid = makeEvidence("src/index.ts");
    const bundle = preparedBundle(valid.evidence, valid.sha);
    assert.isDefined(bundle);
    if (bundle === undefined) return;
    const started = startedEvidence({
      profile,
      inputSha256: valid.sha,
      runId: "run-bad-gap",
      synthesis: false,
      gaps: [],
    });
    const badGapReply = JSON.stringify({
      verdict: "no-findings",
      confidence: 0.9,
      coverage: {
        "wallet-drainer": "complete",
        "credential-theft": "complete",
        "secret-exfiltration": "complete",
        "unsafe-execution": "partial",
        "prompt-injection": "complete",
      },
      findings: [],
      gaps: [{ threat: "unsafe-execution", supplied: false, reference: "   " }],
    });
    const reviewed = reviewedReply(started, profile, bundle, {
      text: badGapReply,
      model: profile.model,
      usage: { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 },
      responseId: "resp-2",
      responseSha256: sha256Of(badGapReply),
    });
    assert.strictEqual(reviewed.review.status, "failed");
    assert.strictEqual(reviewed.failure, "invalid-review");
  });
});
