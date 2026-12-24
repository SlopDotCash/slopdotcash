import { assert, describe, it } from "@effect/vitest";
import { executionItem } from "../src/admission/binding.ts";
import type { ScanResult } from "../src/admission/result.ts";

const artifactSha256 = "a".repeat(64);
const imageSha256 = "b".repeat(64);

const result = {
  execution: {
    isolation: "microvm",
    imageSha256,
    runId: "123e4567-e89b-12d3-a456-426614174000",
    reason: "risky artifact",
    startedAt: "2026-12-24T00:00:00.000Z",
    completedAt: "2026-12-24T01:00:00.000Z",
    secretsProvided: false,
    egress: "default-deny",
  },
} as unknown as ScanResult;

function evidenceBytes(runId: string): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({
    schema: "slop-isolated-artifact-v1",
    runId,
    startedAt: "2026-12-24T00:10:00.000Z",
    completedAt: "2026-12-24T00:11:00.000Z",
    imageSha256,
    sourceSha: "c".repeat(40),
    artifactSha256,
    interpreter: "binary",
    internetEnabled: false,
    status: "exited",
    exitCode: 0,
    stdoutBase64: btoa("ok"),
    stderrBase64: btoa(""),
    outputComplete: true,
  }));
}

describe("isolated execution evidence run id", () => {
  it('accepts only a UUID-shaped run id, not hyphens alone (spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets")', () => {
    const requested = new Set([artifactSha256]);
    assert.strictEqual(executionItem(evidenceBytes("-".repeat(36)), requested, result), undefined);
    assert.strictEqual(executionItem(evidenceBytes("123e4567e89b-12d3-a456-42661417400-"), requested, result), undefined);
    assert.strictEqual(
      executionItem(evidenceBytes("223e4567-e89b-42d3-a456-426614174000"), requested, result)?.runId,
      "223e4567-e89b-42d3-a456-426614174000",
    );
  });
});
