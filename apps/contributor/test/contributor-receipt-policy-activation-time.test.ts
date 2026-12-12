// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { type ReceiptPolicyProject, joinPolicy } from "../src/client/receipts/receipt.ts";
import type { ProjectRunReceipt } from "../src/client/receipts/receipt.schema.ts";

const SHA = "a".repeat(64);

function receipt(schemaVersion: "1" | "2"): ProjectRunReceipt {
  return {
    schemaVersion,
    runId: "run_01J00000000000000000000000",
    projectId: "slopdotcash",
    repositoryId: "SlopDotCash/slopdotcash",
    startedAt: "2026-12-01T00:00:00.000Z",
    completedAt: "2026-12-01T00:05:00.000Z",
    provider: "anthropic",
    model: "claude-opus-4-6",
    client: "claude-code",
    skillRevision: `SlopDotCash/slopdotcash@${"1".repeat(40)}:skills/project-contributor-template/SKILL.md`,
    skillSha256: SHA,
    ...(schemaVersion === "2"
      ? {
          policyAcknowledgement: {
            policyRevision: "rev-1",
            licenseSha256: SHA,
            inboundTermsSha256: null,
            prizeRulesSha256: null,
            acknowledgedAt: "2026-12-01T00:01:00.000Z",
          },
        }
      : {}),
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
    deviceKeyId: SHA,
    deviceSignature: "B".repeat(86),
  };
}

function project(activatedAt: string, bindingActivatedAt: string): ReceiptPolicyProject {
  return {
    id: "slopdotcash",
    terms: {
      revision: "rev-1",
      receiptPolicy: {
        state: "active",
        activatedAt,
        bindings: [
          {
            policyRevision: "rev-1",
            licenseSha256: SHA,
            inboundTermsSha256: null,
            prizeRulesSha256: null,
            activatedAt: bindingActivatedAt,
          },
        ],
      },
      repositoryLicense: { fileSha256: SHA },
      inbound: { fileSha256: null },
      externalPrize: null,
    },
  };
}

describe("joinPolicy activation times", () => {
  it("refuses a legacy receipt when the activation time is not a real instant", () => {
    expect(joinPolicy(receipt("1"), project("not-a-date", "2026-11-01T00:00:00.000Z")).kind).toBe("invalid");
  });

  it("refuses an acknowledged receipt when the activation or pinned binding time is not a real instant", () => {
    expect(joinPolicy(receipt("2"), project("not-a-date", "2026-11-01T00:00:00.000Z")).kind).toBe("invalid");
    expect(joinPolicy(receipt("2"), project("2026-11-01T00:00:00.000Z", "garbage")).kind).toBe("invalid");
  });

  it("still joins receipts against real activation times", () => {
    expect(joinPolicy(receipt("2"), project("2026-11-01T00:00:00.000Z", "2026-11-01T00:00:00.000Z")).kind).toBe("valid");
    expect(joinPolicy(receipt("1"), project("2027-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z")).kind).toBe("valid");
  });
});
