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

describe('supplied review gap references (spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist")', () => {
  it("refuses a gap claiming a supplied item it does not name, and keeps exact and unsupplied gaps", () => {
    const text = "x";
    const evidence = JSON.stringify({ items: [{ id: "src/index.ts", text, sha256: sha256Of(text) }], visibilityGaps: [] });
    const bundle = preparedBundle(evidence, sha256Of(evidence));
    assert.isDefined(bundle);
    if (bundle === undefined) return;
    const started = startedEvidence({ profile, inputSha256: sha256Of(evidence), runId: "run-supplied-gap", synthesis: false, gaps: [] });
    const replyWithGap = (gap: unknown) => {
      const replyText = JSON.stringify({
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
        gaps: [gap],
      });
      return reviewedReply(started, profile, bundle, {
        text: replyText,
        model: profile.model,
        usage: { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 },
        responseId: "resp-gap",
        responseSha256: sha256Of(replyText),
      });
    };
    const bogus = replyWithGap({ threat: "unsafe-execution", supplied: true, reference: "batch-99" });
    assert.strictEqual(bogus.review.status, "failed");
    assert.strictEqual(bogus.failure, "invalid-review");
    const exact = replyWithGap({ threat: "unsafe-execution", supplied: true, reference: "src/index.ts" });
    assert.strictEqual(exact.review.status, "completed");
    assert.strictEqual(exact.coverageGaps?.[0]?.supplied, true);
    const unsupplied = replyWithGap({ threat: "unsafe-execution", supplied: false, reference: "https://example.com/tool" });
    assert.strictEqual(unsupplied.review.status, "completed");
    assert.strictEqual(unsupplied.coverageGaps?.[0]?.supplied, false);
  });
});
