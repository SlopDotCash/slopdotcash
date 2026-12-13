import { Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRunReceipt, RunMarker } from "../src/client/receipts/receipt.schema.ts";

const digest = "a".repeat(64);
const otherDigest = "b".repeat(64);

const receiptOf = (overrides: Record<string, unknown>) => ({
  schemaVersion: "2",
  runId: "run_0123456789ABCDEFGHJKMNPQRS",
  projectId: "slopdotcash",
  repositoryId: "SlopDotCash/slopdotcash",
  startedAt: "2026-12-01T00:00:00.000Z",
  completedAt: "2026-12-01T01:00:00.000Z",
  provider: "anthropic",
  model: "claude-sonnet-5.5",
  client: "claude-code",
  skillRevision: "SlopDotCash/slopdotcash@" + "c".repeat(40) + ":skills/contribute",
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
  trajectorySha256: digest,
  traceUpload: { authority: "https://api.slop.cash", serverRunId: "server-run-1", objectId: `sha256:${digest}`, sha256: digest },
  signatureAlgorithm: "ed25519",
  devicePublicKey: "A".repeat(43),
  deviceKeyId: digest,
  deviceSignature: "A".repeat(86),
  ...overrides,
});

const markerOf = (runOverrides: Record<string, unknown>) => ({
  provider: "anthropic",
  model: "claude-sonnet-5.5",
  client: "claude-code",
  skill_revision: "SlopDotCash/slopdotcash@" + "c".repeat(40) + ":skills/contribute",
  run: {
    schema_version: "2",
    run_id: "run_0123456789ABCDEFGHJKMNPQRS",
    project: "slopdotcash",
    repository: "SlopDotCash/slopdotcash",
    started_at: "2026-12-01T00:00:00.000Z",
    completed_at: "2026-12-01T01:00:00.000Z",
    skill_sha256: digest,
    usage: {
      source: "none",
      confidence: "unavailable",
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_tokens: 0,
      cache_read_tokens: 0,
      total_tokens: 0,
      cost_micro_usd: "0",
      session_count: 0,
    },
    trajectory_sha256: digest,
    trace_upload: { authority: "https://api.slop.cash", server_run_id: "server-run-1", object_id: `sha256:${digest}`, sha256: digest },
    signature_algorithm: "ed25519",
    device_public_key: "A".repeat(43),
    device_key_id: digest,
    device_signature: "A".repeat(86),
    ...runOverrides,
  },
});

const acknowledgementOf = (acknowledgedAt: string) => ({ policyRevision: "policy-1", licenseSha256: null, inboundTermsSha256: null, prizeRulesSha256: null, acknowledgedAt });
const markerAcknowledgementOf = (acknowledged_at: string) => ({ policy_revision: "policy-1", license_sha256: null, inbound_terms_sha256: null, prize_rules_sha256: null, acknowledged_at });

it('reads a receipt whose policy acknowledgement falls within the run (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(ProjectRunReceipt)(receiptOf({ policyAcknowledgement: acknowledgementOf("2026-12-01T00:30:00.000Z") }))).toBe(true);
  expect(Schema.is(ProjectRunReceipt)(receiptOf({ policyAcknowledgement: acknowledgementOf("2026-12-01T00:00:00.000Z") }))).toBe(true);
  expect(Schema.is(ProjectRunReceipt)(receiptOf({ policyAcknowledgement: acknowledgementOf("2026-12-01T01:00:00.000Z") }))).toBe(true);
  expect(Schema.is(RunMarker)(markerOf({ policy_acknowledgement: markerAcknowledgementOf("2026-12-01T00:30:00.000Z") }))).toBe(true);
});

it('refuses a receipt whose policy acknowledgement falls outside the run (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(ProjectRunReceipt)(receiptOf({ policyAcknowledgement: acknowledgementOf("2026-11-30T23:59:59.000Z") }))).toBe(false);
  expect(Schema.is(ProjectRunReceipt)(receiptOf({ policyAcknowledgement: acknowledgementOf("2026-12-01T01:00:01.000Z") }))).toBe(false);
  expect(Schema.is(RunMarker)(markerOf({ policy_acknowledgement: markerAcknowledgementOf("2026-12-01T02:00:00.000Z") }))).toBe(false);
});
