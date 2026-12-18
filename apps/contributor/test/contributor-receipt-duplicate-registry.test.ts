import { describe, expect, it } from "vitest";
import { parseRunMarker } from "../src/client/receipts/receipt.ts";
const project = (skillSourcePath: string) => ({ id: "proj", repositories: ["owner/repo"], skillSourcePath });
const marker = {
  client: "client",
  model: "model",
  provider: "provider",
  skill_revision: "rev:skills/SKILL.md",
  run: {
    completed_at: "2026-01-01T00:01:00.000Z",
    device_key_id: "a".repeat(64),
    device_public_key: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    device_signature: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    project: "proj",
    repository: "owner/repo",
    run_id: "run-1",
    schema_version: "1",
    signature_algorithm: "ed25519",
    skill_sha256: "b".repeat(64),
    started_at: "2026-01-01T00:00:00.000Z",
    trajectory_sha256: null,
    usage: {
      cache_creation_tokens: 0,
      cache_read_tokens: 0,
      confidence: "unavailable",
      cost_micro_usd: "0",
      input_tokens: 0,
      output_tokens: 0,
      session_count: 0,
      source: "none",
      total_tokens: 0,
    },
  },
};
describe("receipt duplicate registry", () => {
  it("a project named twice in the registry does not silently pick the last", () => {
    const duplicate = parseRunMarker(marker, [project("other/SKILL.md"), project("skills/SKILL.md")]);
    expect(duplicate).toEqual({ kind: "invalid", reason: "run marker project is not registered" });
    const single = parseRunMarker(marker, [project("skills/SKILL.md")]);
    expect(single.kind === "invalid" ? single.reason : "valid").not.toBe("run marker project is not registered");
  });
});
