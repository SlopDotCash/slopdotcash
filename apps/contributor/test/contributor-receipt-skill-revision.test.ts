// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { describe, expect, it } from "vitest";
import { type ReceiptRegistry, parseRunReceipt } from "../src/client/receipts/receipt.ts";

const SHA = "a".repeat(64);
const SKILL_PATH = "skills/project-contributor-template/SKILL.md";
const REGISTRY: ReceiptRegistry = [
  {
    id: "slopdotcash",
    repositories: ["SlopDotCash/slopdotcash"],
    skillSourcePath: SKILL_PATH,
  },
];

function receipt(skillRevision: string) {
  return {
    schemaVersion: "1",
    runId: "run_01J00000000000000000000000",
    projectId: "slopdotcash",
    repositoryId: "SlopDotCash/slopdotcash",
    startedAt: "2026-12-01T00:00:00.000Z",
    completedAt: "2026-12-01T00:05:00.000Z",
    provider: "anthropic",
    model: "claude-opus-4-6",
    client: "claude-code",
    skillRevision,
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
    devicePublicKey: "A".repeat(54),
    deviceKeyId: "b".repeat(64),
    deviceSignature: "B".repeat(86),
  };
}

describe("parseRunReceipt skill revision", () => {
  it("accepts the canonical skill source revision", () => {
    const revision = `SlopDotCash/slopdotcash@${"1".repeat(40)}:${SKILL_PATH}`;
    expect(parseRunReceipt(receipt(revision), REGISTRY).kind).toBe("valid");
  });

  it("refuses a revision that only ends with the project skill path", () => {
    const sha = "1".repeat(40);
    for (const revision of [
      `evil/repo@${sha}:${SKILL_PATH}`,
      `slopdotcash/slopdotcash@${sha}:${SKILL_PATH}`,
      `SlopDotCash/slopdotcash@${"A".repeat(40)}:${SKILL_PATH}`,
      `SlopDotCash/slopdotcash@${sha}:extra:${SKILL_PATH}`,
    ]) {
      expect(parseRunReceipt(receipt(revision), REGISTRY).kind).toBe("invalid");
    }
  });
});
