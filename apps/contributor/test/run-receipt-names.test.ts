import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRunReceipt } from "../src/client/receipts/receipt.schema.ts";

const decode = Schema.decodeUnknownResult(ProjectRunReceipt);
const receipt = (projectId: string, repositoryId: string) => ({
  schemaVersion: "1", runId: "run_0123456789ABCDEFGHJKMNPQRS", projectId, repositoryId,
  startedAt: "2026-12-16T00:00:00.000Z", completedAt: "2026-12-16T00:01:00.000Z",
  provider: "meta", model: "muse-spark-1.3", client: "muse",
  skillRevision: "SlopDotCash/slopdotcash@bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:skills/contribute", skillSha256: "a".repeat(64),
  usage: { source: "none", confidence: "unavailable", inputTokens: 0, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 0, costMicroUsd: "0", sessionCount: 0 }, trajectorySha256: null, traceUpload: null,
  signatureAlgorithm: "ed25519", devicePublicKey: "A".repeat(43), deviceKeyId: "a".repeat(64), deviceSignature: "B".repeat(86),
});
const bad = ["", " ", " named", "named "];

it("reads a project run receipt naming its project and repository", () => {
  expect(Result.isSuccess(decode(receipt("slop", "123456")))).toBe(true);
});
it("refuses a project run receipt naming no project or repository, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(receipt(value, "123456")))).toBe(false);
    expect(Result.isSuccess(decode(receipt("slop", value)))).toBe(false);
  }
});
