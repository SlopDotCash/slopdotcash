import { Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRunReceipt } from "../src/client/receipts/receipt.schema.ts";

const receipt = (schemaVersion: string, policyAcknowledgement?: object) => ({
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
  skillSha256: "a".repeat(64),
  ...(policyAcknowledgement === undefined ? {} : { policyAcknowledgement }),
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
  devicePublicKey: `MCowBQYDK2VwAyEA${"A".repeat(43)}`,
  deviceKeyId: "b".repeat(64),
  deviceSignature: `${"B".repeat(82)}BBBA`,
});

const acknowledgement = {
  policyRevision: "rev-1",
  licenseSha256: "a".repeat(64),
  inboundTermsSha256: null,
  prizeRulesSha256: null,
  acknowledgedAt: "2026-12-01T00:01:00.000Z",
};

it('reads a receipt whose policy acknowledgement matches its schema version (spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace")', () => {
  expect(Schema.is(ProjectRunReceipt)(receipt("1"))).toBe(true);
  expect(Schema.is(ProjectRunReceipt)(receipt("2", acknowledgement))).toBe(true);
});

it('refuses a receipt whose policy acknowledgement contradicts its schema version (spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace")', () => {
  expect(Schema.is(ProjectRunReceipt)(receipt("2"))).toBe(false);
  expect(Schema.is(ProjectRunReceipt)(receipt("1", acknowledgement))).toBe(false);
});
