import { Schema } from "effect";
import { expect, it } from "vitest";
import { RunMarker, RunUsage } from "../src/client/receipts/receipt.schema.ts";

const digest = "a".repeat(64);
const zero = {
  source: "none",
  confidence: "unavailable",
  inputTokens: 0,
  outputTokens: 0,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 0,
  costMicroUsd: "0",
  sessionCount: 0,
};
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

it('reads unavailable receipt usage that reports no figures (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  expect(Schema.is(RunUsage)(zero)).toBe(true);
  expect(Schema.is(RunUsage)({ ...zero, source: "ccusage-session-v20", confidence: "exact", totalTokens: 10, sessionCount: 1 })).toBe(true);
  expect(Schema.is(RunUsage)({ ...zero, source: "ccusage-session-v20" })).toBe(true);
  expect(Schema.is(RunMarker)(markerWith(zero))).toBe(true);
  expect(Schema.is(RunMarker)(markerWith({ ...zero, source: "ccusage-session-v20" }))).toBe(true);
});

it('refuses unavailable receipt usage that still reports figures (spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key")', () => {
  for (const figures of [{ inputTokens: 1 }, { outputTokens: 1 }, { cacheCreationTokens: 1 }, { cacheReadTokens: 1 }, { totalTokens: 1 }, { costMicroUsd: "1" }, { sessionCount: 1 }]) {
    expect(Schema.is(RunUsage)({ ...zero, ...figures })).toBe(false);
    expect(Schema.is(RunMarker)(markerWith({ ...zero, ...figures }))).toBe(false);
  }
});
