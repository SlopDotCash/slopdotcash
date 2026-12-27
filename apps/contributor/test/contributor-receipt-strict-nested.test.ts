// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { describe, expect, it } from "vitest";
import { type ReceiptRegistry, parseRunReceipt } from "../src/client/receipts/receipt.ts";
import { TRACE_AUTHORITY } from "../src/client/receipts/receipt.schema.ts";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const SHA_C = "c".repeat(64);
const PUBKEY = "A".repeat(59);
const SIG = `${"B".repeat(85)}A`;

const REGISTRY: ReceiptRegistry = [
  {
    id: "slopdotcash",
    repositories: ["SlopDotCash/slopdotcash"],
    skillSourcePath: "skills/project-contributor-template/SKILL.md",
  },
];

function validV1Receipt(overrides: Record<string, unknown> = {}) {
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
    skillRevision: `SlopDotCash/slopdotcash@${"1".repeat(40)}:skills/project-contributor-template/SKILL.md`,
    skillSha256: SHA_A,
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
    devicePublicKey: PUBKEY,
    deviceKeyId: SHA_B,
    deviceSignature: SIG,
    ...overrides,
  };
}

function validV2Receipt(overrides: Record<string, unknown> = {}) {
  return validV1Receipt({
    schemaVersion: "2",
    policyAcknowledgement: {
      policyRevision: "rev-1",
      licenseSha256: SHA_A,
      inboundTermsSha256: null,
      prizeRulesSha256: null,
      acknowledgedAt: "2026-12-01T00:01:00.000Z",
    },
    ...overrides,
  });
}

describe("parseRunReceipt strict nested object validation", () => {
  it("accepts valid v1 and v2 receipts", () => {
    expect(parseRunReceipt(validV1Receipt(), REGISTRY).kind).toBe("valid");
    expect(parseRunReceipt(validV2Receipt(), REGISTRY).kind).toBe("valid");
  });

  it("rejects non-object non-null traceUpload values instead of silently coercing to null", () => {
    for (const bad of ["not-an-object", 123, true, []]) {
      const result = parseRunReceipt(validV1Receipt({ traceUpload: bad }), REGISTRY);
      expect(result.kind).toBe("invalid");
    }
  });

  it("rejects unexpected extra fields inside traceUpload", () => {
    const result = parseRunReceipt(
      validV1Receipt({
        trajectorySha256: SHA_C,
        traceUpload: {
          authority: TRACE_AUTHORITY,
          serverRunId: "srv-1",
          objectId: `sha256:${SHA_C}`,
          sha256: SHA_C,
          extraField: "unexpected",
        },
      }),
      REGISTRY,
    );
    expect(result.kind).toBe("invalid");
  });

  it("rejects unexpected extra fields inside policyAcknowledgement and non-object values", () => {
    const withExtra = parseRunReceipt(
      validV2Receipt({
        policyAcknowledgement: {
          policyRevision: "rev-1",
          licenseSha256: SHA_A,
          inboundTermsSha256: null,
          prizeRulesSha256: null,
          acknowledgedAt: "2026-12-01T00:01:00.000Z",
          extraField: "unexpected",
        },
      }),
      REGISTRY,
    );
    expect(withExtra.kind).toBe("invalid");

    for (const bad of [null, "bogus", 42, []]) {
      const v1WithBadAck = parseRunReceipt(validV1Receipt({ policyAcknowledgement: bad }), REGISTRY);
      expect(v1WithBadAck.kind).toBe("invalid");
    }
  });
});

describe("parseRunReceipt device key and signature spelling", () => {
  it("refuses non-canonical device public key spellings while keeping the DER SPKI form", () => {
    // 44-byte DER SPKI Ed25519 key: exactly 59 unpadded base64url chars.
    expect(parseRunReceipt(validV1Receipt(), REGISTRY).kind).toBe("valid");
    for (const bad of ["A".repeat(43), "A".repeat(54), "A".repeat(58), "A".repeat(60), `${"A".repeat(58)}B`, "A".repeat(4096)]) {
      expect(parseRunReceipt(validV1Receipt({ devicePublicKey: bad }), REGISTRY).kind).toBe("invalid");
    }
  });

  it("refuses non-canonical device signature spellings while keeping the 64-byte form", () => {
    // 64-byte Ed25519 signature: exactly 86 unpadded base64url chars.
    for (const bad of ["B".repeat(64), "B".repeat(85), "B".repeat(87), "B".repeat(86), "B".repeat(4096)]) {
      expect(parseRunReceipt(validV1Receipt({ deviceSignature: bad }), REGISTRY).kind).toBe("invalid");
    }
  });
});
