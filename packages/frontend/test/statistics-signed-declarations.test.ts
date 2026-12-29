// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";

const run = {
  schemaVersion: "1",
  runId: "run-1",
  projectId: "slop",
  repositoryId: "SlopDotCash/slopdotcash",
  startedAt: "2026-12-01T00:00:00.000Z",
  completedAt: "2026-12-01T01:00:00.000Z",
  provider: "Meta",
  model: "unavailable",
  client: "Muse",
  skillRevision: "N/A",
  skillSha256: "a".repeat(64),
  usage: {
    source: "reported",
    confidence: "exact",
    inputTokens: 1,
    outputTokens: 1,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
    totalTokens: 2,
    costMicroUsd: "0",
    sessionCount: 1,
  },
  trajectorySha256: null,
  signatureAlgorithm: "ed25519",
  devicePublicKey: "device-key",
  deviceKeyId: "device-1",
  deviceSignature: "signature",
};

describe("model outcome statistics", () => {
  it("does not count a signed declaration without an exact model as a signed declaration", () => {
    const summary = summarizeModelOutcomes({
      ledger: [],
      attributions: [
        {
          id: "attribution-1",
          sourceId: "source-1",
          sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1",
          artifactId: "artifact-1",
          actor: { id: "7", login: "octocat", avatarUrl: "https://github.com/octocat.png", url: "https://github.com/octocat", kind: "user" },
          provider: "Meta",
          model: "unavailable",
          identifier: "Meta/unavailable",
          client: "Muse",
          skillRevision: null,
          run,
          format: "footer",
          status: "declared",
        },
      ],
    });
    expect(summary.totals.declarations).toBe(0);
    expect(summary.totals.declarationsWithoutExactModel).toBe(1);
    expect(summary.totals.signedDeclarations).toBe(0);
    expect(summary.totals.signedContributors).toBe(0);
  });
});
