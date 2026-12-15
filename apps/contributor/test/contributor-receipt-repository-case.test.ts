// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { describe, expect, it } from "vitest";
import { type ReceiptRegistry, parseRunReceipt } from "../src/client/receipts/receipt.ts";

const REGISTRY: ReceiptRegistry = [
  { id: "slopdotcash", repositories: ["SlopDotCash/slopdotcash"], skillSourcePath: "skills/project-contributor-template/SKILL.md" },
];

function receipt(repositoryId: string) {
  return {
    schemaVersion: "1",
    runId: "run_01J00000000000000000000000",
    projectId: "slopdotcash",
    repositoryId,
    startedAt: "2026-12-01T00:00:00.000Z",
    completedAt: "2026-12-01T00:05:00.000Z",
    provider: "anthropic",
    model: "claude-opus-4-6",
    client: "claude-code",
    skillRevision: `SlopDotCash/slopdotcash@${"1".repeat(40)}:skills/project-contributor-template/SKILL.md`,
    skillSha256: "a".repeat(64),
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

describe("parseRunReceipt repository spelling", () => {
  it("names the registered repository however the receipt cases it", () => {
    for (const spelling of ["slopdotcash/slopdotcash", "SLOPDOTCASH/SlopDotCash", "SlopDotCash/slopdotcash"]) {
      const parsed = parseRunReceipt(receipt(spelling), REGISTRY);
      expect(parsed.kind).toBe("valid");
      if (parsed.kind === "valid") expect(parsed.value.repositoryId).toBe("SlopDotCash/slopdotcash");
    }
  });

  it("still refuses a repository the project does not register", () => {
    expect(parseRunReceipt(receipt("SlopDotCash/other"), REGISTRY).kind).toBe("invalid");
  });
});
