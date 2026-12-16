import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { RunMarker } from "../src/client/receipts/receipt.schema.ts";

const decode = Schema.decodeUnknownResult(RunMarker);
const marker = (project: string, repository: string) => ({
  provider: "meta", model: "muse-spark-1.3", client: "muse",
  skill_revision: "SlopDotCash/slopdotcash@bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:skills/contribute",
  run: {
    schema_version: "1", run_id: "run_0123456789ABCDEFGHJKMNPQRS", project, repository,
    started_at: "2026-12-16T00:00:00.000Z", completed_at: "2026-12-16T00:01:00.000Z",
    skill_sha256: "a".repeat(64), usage: { source: "none", confidence: "unavailable", input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0, cost_micro_usd: "0", session_count: 0 }, trajectory_sha256: null,
    signature_algorithm: "ed25519", device_public_key: "A".repeat(43), device_key_id: "a".repeat(64), device_signature: "B".repeat(86),
  },
});
const bad = ["", " ", " named", "named "];

it("reads a run marker naming its project and repository", () => {
  expect(Result.isSuccess(decode(marker("slop", "SlopDotCash/slopdotcash")))).toBe(true);
});
it("refuses a run marker naming no project or repository, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(marker(value, "SlopDotCash/slopdotcash")))).toBe(false);
    expect(Result.isSuccess(decode(marker("slop", value)))).toBe(false);
  }
});
