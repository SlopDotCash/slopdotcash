import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRunReceipt } from "../../../../apps/contributor/src/client/receipts/receipt.schema.ts";

const decodeReceipt = Schema.decodeUnknownResult(ProjectRunReceipt);

const SHA = "a".repeat(64);

const receiptOfFields = (fields: Record<string, unknown> = {}) => ({
  schemaVersion: "1",
  runId: "run_01J00000000000000000000000",
  projectId: "slopdotcash",
  repositoryId: "SlopDotCash/slopdotcash",
  startedAt: "2026-12-01T00:00:00.000Z",
  completedAt: "2026-12-01T00:05:00.000Z",
  provider: "anthropic",
  model: "claude-opus-4-6",
  client: "claude-code",
  skillRevision: `SlopDotCash/slopdotcash@${"1".repeat(40)}:skills/project-contributor-template/SKILL.md`,
  skillSha256: SHA,
  usage: {
    source: "none",
    confidence: "unavailable",
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
    totalTokens: 0,
    costMicroUsd: "0",
    sessionCount: 0,
  },
  trajectorySha256: null,
  traceUpload: null,
  signatureAlgorithm: "ed25519",
  devicePublicKey: "A".repeat(43),
  deviceKeyId: SHA,
  deviceSignature: "B".repeat(86),
  ...fields,
});

it(`reads a receipt where the run receipt completes no earlier than it starts still holds once more still holds once more (spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace")`, () => {
  expect(Result.isSuccess(decodeReceipt(receiptOfFields()))).toBe(true);
  expect(Result.isSuccess(decodeReceipt(receiptOfFields({ completedAt: "2026-12-01T00:00:00.000Z" })))).toBe(true);
});

it(`refuses a receipt where the run receipt completes no earlier than it starts still holds once more still holds once more does not hold (spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace")`, () => {
  expect(Result.isSuccess(decodeReceipt(receiptOfFields({ startedAt: "2026-12-01T00:05:00.000Z", completedAt: "2026-12-01T00:00:00.000Z" })))).toBe(false);
});
