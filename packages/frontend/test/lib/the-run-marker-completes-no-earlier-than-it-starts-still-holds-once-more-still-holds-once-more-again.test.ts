import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { RunMarker } from "../../../../apps/contributor/src/client/receipts/receipt.schema.ts";

const decodeMarker = Schema.decodeUnknownResult(RunMarker);

const SHA = "a".repeat(64);

const markerOfFields = (runFields: Record<string, unknown> = {}) => ({
  provider: "anthropic",
  model: "claude-opus-4-6",
  client: "claude-code",
  skill_revision: `SlopDotCash/slopdotcash@${"1".repeat(40)}:skills/project-contributor-template/SKILL.md`,
  run: {
    schema_version: "1",
    run_id: "run_01J00000000000000000000000",
    project: "slopdotcash",
    repository: "SlopDotCash/slopdotcash",
    started_at: "2026-12-01T00:00:00.000Z",
    completed_at: "2026-12-01T00:05:00.000Z",
    skill_sha256: SHA,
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
    trajectory_sha256: null,
    signature_algorithm: "ed25519",
    device_public_key: "A".repeat(43),
    device_key_id: SHA,
    device_signature: "B".repeat(86),
    ...runFields,
  },
});

it(`reads a marker where the run marker completes no earlier than it starts still holds once more still holds once more (spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace")`, () => {
  expect(Result.isSuccess(decodeMarker(markerOfFields()))).toBe(true);
  expect(Result.isSuccess(decodeMarker(markerOfFields({ completed_at: "2026-12-01T00:00:00.000Z" })))).toBe(true);
});

it(`refuses a marker where the run marker completes no earlier than it starts still holds once more still holds once more does not hold (spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace")`, () => {
  expect(Result.isSuccess(decodeMarker(markerOfFields({ started_at: "2026-12-01T00:05:00.000Z", completed_at: "2026-12-01T00:00:00.000Z" })))).toBe(false);
});
