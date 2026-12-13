import { Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRunReceipt } from "../src/client/receipts/receipt.schema.ts";

const digest = "a".repeat(64);

const receiptOf = (startedAt: string, completedAt: string) => ({
  schemaVersion: "1",
  runId: "run_0123456789ABCDEFGHJKMNPQRS",
  projectId: "eliza",
  repositoryId: "elizaOS/eliza",
  startedAt,
  completedAt,
  provider: "anthropic",
  model: "claude-sonnet-5.5",
  client: "claude-code",
  skillRevision: "elizaOS/eliza@" + "b".repeat(40) + ":skills/contribute-to-eliza",
  skillSha256: digest,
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
  deviceKeyId: digest,
  deviceSignature: "A".repeat(86),
});

it('reads a receipt whose run completes after it starts (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(ProjectRunReceipt)(receiptOf("2026-12-01T00:00:00.000Z", "2026-12-01T01:00:00.000Z"))).toBe(true);
  expect(Schema.is(ProjectRunReceipt)(receiptOf("2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"))).toBe(true);
});

it('refuses a receipt whose run completes before it starts (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(ProjectRunReceipt)(receiptOf("2026-12-01T01:00:00.000Z", "2026-12-01T00:00:00.000Z"))).toBe(false);
});
