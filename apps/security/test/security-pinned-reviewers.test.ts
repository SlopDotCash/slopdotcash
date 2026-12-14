import { assert, describe, it } from "@effect/vitest";
import { parseResult, resultProblems, resultProven } from "../src/admission/result.ts";

const inventory = "a".repeat(64);

function review(provider: string, model: string, runId = "review-1", promptPolicyRevision = "slop-scan-review-4") {
  return { provider, model, promptPolicyRevision, inputManifestSha256: inventory, runId, status: "completed", verdict: "no-findings", risk: "low", findingCount: 0 };
}

function clean(primaryReview: ReturnType<typeof review>, specialistReview: ReturnType<typeof review> | null = null) {
  return {
    schemaVersion: "slop-vetting-result-v2",
    assessmentId: `vet_${"c".repeat(32)}`,
    projectId: "test-proj",
    revision: 1,
    manifestSha256: inventory,
    disposition: "clean",
    policyVersion: "test-policy",
    assessed: { repository: "owner/repo", commitSha: "b".repeat(40), templateSha256: inventory, inputManifestSha256: inventory, dependencyLocks: [] },
    scan: { runId: "run-1", startedAt: "2026-11-19T00:00:00.000Z", completedAt: "2026-11-19T00:01:00.000Z", reportSha256: inventory },
    coverage: Object.fromEntries(["source", "manifests", "dependencies", "installScripts", "downloads", "agentInstructions"].map((surface) => [surface, { state: "complete", items: 1 }])),
    checks: Object.fromEntries(["wallet-drainer", "credential-theft", "secret-exfiltration", "unsafe-execution", "prompt-injection"].map((threat) => [threat, "passed"])),
    visibilityGaps: [],
    execution: null,
    reusedAssessmentId: null,
    primaryReview,
    specialistReview,
    artifacts: [],
    findings: [],
    confirmation: null,
  };
}

function proven(wire: ReturnType<typeof clean>) {
  const parsed = parseResult(wire);
  if (parsed.kind !== "parsed") assert.fail(parsed.message);
  return { proven: resultProven(parsed.result), problems: resultProblems(parsed.result) };
}

describe('Pinned scan reviewers (spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist")', () => {
  it("proves a clean result only from the pinned Surplus primary and specialist profiles", () => {
    assert.deepStrictEqual(proven(clean(review("surplus", "claude-sonnet-5.5"))), { proven: true, problems: [] });
    assert.deepStrictEqual(proven(clean(review("surplus", "claude-sonnet-5.5"), review("surplus", "gpt-6.1-terra", "review-2"))), { proven: true, problems: [] });
    assert.deepStrictEqual(proven(clean(review("surplus", "claude-sonnet-5.5", "review-1", "slop-scan-synthesis-4"), review("surplus", "gpt-6.1-terra", "review-2", "slop-scan-synthesis-4"))), { proven: true, problems: [] });
    for (const primary of [review("unapproved", "claude-sonnet-5.5"), review("orbio", "claude-sonnet-5.5"), review("surplus", "gpt-6.1-terra"), review("surplus", "claude-sonnet-5.5", "review-1", "weakened-prompts-1")]) {
      const result = proven(clean(primary));
      assert.strictEqual(result.proven, false);
      assert.deepStrictEqual(result.problems, ["The primary review was not the pinned Surplus claude-sonnet-5.5 profile"]);
    }
    for (const specialist of [review("unapproved", "gpt-6.1-terra", "review-2"), review("surplus", "claude-sonnet-5.5", "review-2"), review("surplus", "gpt-6.1-terra", "review-2", "weakened-prompts-1")]) {
      const result = proven(clean(review("surplus", "claude-sonnet-5.5"), specialist));
      assert.strictEqual(result.proven, false);
      assert.deepStrictEqual(result.problems, ["The specialist review was not the pinned Surplus gpt-6.1-terra profile"]);
    }
  });
});
