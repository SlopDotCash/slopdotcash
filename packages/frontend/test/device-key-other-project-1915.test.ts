// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import type { LeaderboardSnapshot } from "@repo/points/client";
import { projectCycleView, type ProjectTerms } from "../src/projections/projectView.ts";

const actor = (id: string, login: string) => ({ id, login, avatarUrl: `https://avatars.githubusercontent.com/${login}`, url: `https://github.com/${login}`, kind: "User" });

const attribution = (runId: string, projectId: string, who: ReturnType<typeof actor>) => ({
  id: `attribution-${runId}`,
  sourceId: `source-${runId}`,
  sourceUrl: "https://github.com/octo/engine/pull/1",
  artifactId: `artifact-${runId}`,
  actor: who,
  provider: "provider",
  model: "model",
  identifier: "provider/model",
  client: null,
  skillRevision: null,
  format: "receipt",
  status: "valid",
  run: {
    schemaVersion: "1",
    runId,
    projectId,
    repositoryId: "octo/engine",
    startedAt: "2026-11-10T00:00:00.000Z",
    completedAt: "2026-11-10T01:00:00.000Z",
    provider: "provider",
    model: "model",
    client: "client",
    skillRevision: "1",
    skillSha256: "a".repeat(64),
    usage: { source: "receipt", confidence: "exact", inputTokens: 1, outputTokens: 1, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 2, costMicroUsd: "0", sessionCount: 1 },
    trajectorySha256: null,
    signatureAlgorithm: "ed25519",
    devicePublicKey: "key",
    deviceKeyId: "shared-device-key",
    deviceSignature: "signature",
  },
});

const project: ProjectTerms = {
  id: "engine",
  rewardStartAt: "2026-11-01T00:00:00.000Z",
  repositories: [{ id: "octo/engine" }],
  payoutExclusions: [],
  reward: {
    kind: "monthly-pool",
    currency: "USDC",
    chain: "base",
    feeBasisPoints: 200,
    monthlyCapMinor: 0n,
    cycleCaps: [],
    fundingState: "pledged",
    maintainerShare: { setting: 0, history: [] },
  },
};

const view = (otherProjectId: string) => {
  const snapshot = {
    generatedAt: "2026-11-15T00:00:00.000Z",
    window: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" },
    repositories: [{ id: "octo/engine" }],
    ledger: [],
    opportunities: [],
    workQueue: { issues: [], pullRequests: [] },
    attributions: [
      attribution("run-1", "engine", actor("U_ada", "ada")),
      attribution("run-2", otherProjectId, actor("U_bob", "bob")),
    ],
  } as unknown as LeaderboardSnapshot;
  return projectCycleView({ snapshot, registry: { registered: [], targets: [], projects: [] }, project, cycleId: "2026-11" });
};

describe("device key sharing scope", () => {
  it("does not conflict this project's run over a shared key in another project", () => {
    expect(view("other-project").receiptConflicts).toEqual([]);
  });

  it("still conflicts two actors sharing a key inside the same project", () => {
    expect(view("engine").receiptConflicts).toEqual([
      { runId: "run-1", reason: "device-key-shared-between-actors" },
      { runId: "run-2", reason: "device-key-shared-between-actors" },
    ]);
  });
});
