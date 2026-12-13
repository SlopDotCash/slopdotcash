import { Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRunReceipt, RunMarker } from "../src/client/receipts/receipt.schema.ts";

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

const digest = "a".repeat(64);
const markerWith = (usage: Record<string, unknown>) => ({
  provider: "anthropic",
  model: "claude-sonnet-5.5",
  client: "claude-code",
  skill_revision: "elizaOS/eliza@" + "b".repeat(40) + ":skills/contribute-to-eliza",
  run: {
    schema_version: "1",
    run_id: "run_0123456789ABCDEFGHJKMNPQRS",
    project: "eliza",
    repository: "elizaOS/eliza",
    started_at: "2026-12-01T00:00:00.000Z",
    completed_at: "2026-12-01T01:00:00.000Z",
    skill_sha256: digest,
    usage: {
      source: usage.source,
      confidence: usage.confidence,
      input_tokens: usage.inputTokens,
      output_tokens: usage.outputTokens,
      cache_creation_tokens: usage.cacheCreationTokens,
      cache_read_tokens: usage.cacheReadTokens,
      total_tokens: usage.totalTokens,
      cost_micro_usd: usage.costMicroUsd,
      session_count: usage.sessionCount,
    },
    trajectory_sha256: null,
    signature_algorithm: "ed25519",
    device_public_key: "A".repeat(43),
    device_key_id: digest,
    device_signature: "A".repeat(86),
  },
});

const markerOf = (startedAt: string, completedAt: string) => {
  const marker = markerWith({ source: "none", confidence: "unavailable", inputTokens: 0, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 0, costMicroUsd: "0", sessionCount: 0 });
  return { ...marker, run: { ...marker.run, started_at: startedAt, completed_at: completedAt } };
};

it('reads a run marker whose run completes after it starts (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(RunMarker)(markerOf("2026-12-01T00:00:00.000Z", "2026-12-01T01:00:00.000Z"))).toBe(true);
  expect(Schema.is(RunMarker)(markerOf("2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"))).toBe(true);
});

it('refuses a run marker whose run completes before it starts (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(RunMarker)(markerOf("2026-12-01T01:00:00.000Z", "2026-12-01T00:00:00.000Z"))).toBe(false);
});
