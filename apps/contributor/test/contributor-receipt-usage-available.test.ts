import { Schema } from "effect";
import { expect, it } from "vitest";
import { RunMarker, RunUsage } from "../src/client/receipts/receipt.schema.ts";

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

const measured = {
  source: "ccusage-session-v20",
  confidence: "exact",
  inputTokens: 4,
  outputTokens: 6,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 10,
  costMicroUsd: "12",
  sessionCount: 1,
};

it('reads available receipt usage measured from a session (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(RunUsage)(measured)).toBe(true);
  expect(Schema.is(RunUsage)({ ...measured, confidence: "bounded" })).toBe(true);
  expect(Schema.is(RunUsage)({ ...measured, inputTokens: 0, outputTokens: 0 })).toBe(true);
  expect(Schema.is(RunMarker)(markerWith(measured))).toBe(true);
});

it('refuses available receipt usage with no measurement behind it (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  for (const usage of [
    { ...measured, source: "none" },
    { ...measured, totalTokens: 0 },
    { ...measured, sessionCount: 0 },
  ]) {
    expect(Schema.is(RunUsage)(usage)).toBe(false);
    expect(Schema.is(RunMarker)(markerWith(usage))).toBe(false);
  }
});
