// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import type { LeaderboardSnapshot } from "@repo/points/client";
import { projectCycleView, type ProjectTerms } from "../src/projections/projectView.ts";
const actor = (id: string, login: string) => ({ id, login, avatarUrl: `https://avatars.githubusercontent.com/${login}`, url: `https://github.com/${login}`, kind: "User" });
const ada = actor("U_ada", "ada");
const bob = actor("U_bob", "bob");
const project: ProjectTerms = {
  id: "engine",
  rewardStartAt: "2026-11-01T00:00:00.000Z",
  repositories: [{ id: "octo/engine" }],
  payoutExclusions: [],
  reward: { kind: "monthly-pool", currency: "USDC", chain: "base", feeBasisPoints: 200, monthlyCapMinor: 0n, cycleCaps: [], fundingState: "pledged", maintainerShare: { setting: 0, history: [] } },
};
const event = (id: string, category: string, points: number, sourceId = "pr-1", who = ada) => ({
  id, actor: who, category, points, occurredAt: "2026-11-10T00:00:00.000Z", repository: "octo/engine",
  source: { id: sourceId, kind: "pull-request", number: 1, title: "Work", url: "https://github.com/octo/engine/pull/1" },
  reason: "accepted",
});
const attribution = (options: { runId?: string; projectId?: string; repositoryId?: string; artifactId?: string; sourceId?: string; confidence?: string; deviceKeyId?: string; who?: ReturnType<typeof actor>; totalTokens?: number } = {}) => {
  const { runId = "run-1", projectId = "engine", repositoryId = "octo/engine", artifactId = "pr-1", sourceId = "source-1", confidence = "exact", deviceKeyId = "device-1", who = ada, totalTokens = 120 } = options;
  return {
    id: `attribution-${runId.trim()}-${who.login}`, sourceId, sourceUrl: "https://github.com/octo/engine/pull/1", artifactId, actor: who,
    provider: "provider", model: "model", identifier: "provider/model", client: null, skillRevision: null, format: "receipt", status: "valid",
    run: {
      schemaVersion: "1", runId, projectId, repositoryId, startedAt: "2026-11-10T00:00:00.000Z", completedAt: "2026-11-10T01:00:00.000Z",
      provider: "provider", model: "model", client: "client", skillRevision: "1", skillSha256: "a".repeat(64),
      usage: { source: "receipt", confidence, inputTokens: 1, outputTokens: 1, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens, costMicroUsd: "0", sessionCount: 1 },
      trajectorySha256: null, signatureAlgorithm: "ed25519", devicePublicKey: "key", deviceKeyId, deviceSignature: "signature",
    },
  };
};
const opportunity = (id: string, category: string, potentialPoints: number | null) => ({
  id, actor: ada, kind: "issue", category, potentialPoints, occurredAt: "2026-11-10T00:00:00.000Z", repository: "octo/engine",
  source: { id: "issue-1", kind: "issue", number: 2, title: "Next", url: "https://github.com/octo/engine/issues/2" },
  reason: "open", hint: "do it",
});
const view = (options: { ledger?: ReadonlyArray<unknown>; attributions?: ReadonlyArray<unknown>; opportunities?: ReadonlyArray<unknown>; workQueue?: { issues: ReadonlyArray<unknown>; pullRequests: ReadonlyArray<unknown> }; repositories?: ReadonlyArray<unknown>; project?: ProjectTerms } = {}) => {
  const snapshot = {
    generatedAt: "2026-11-15T00:00:00.000Z",
    window: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" },
    repositories: options.repositories ?? [{ id: "octo/engine" }],
    ledger: options.ledger ?? [],
    opportunities: options.opportunities ?? [],
    workQueue: options.workQueue ?? { issues: [], pullRequests: [] },
    attributions: options.attributions ?? [],
  } as unknown as LeaderboardSnapshot;
  return projectCycleView({ snapshot, registry: { registered: [], targets: [], projects: [] }, project: options.project ?? project, cycleId: "2026-11" });
};
void [ada, bob, event, attribution, opportunity, view];
describe("external prize reward kind recorded padded in a project cycle", () => {
  const prizeProject = (kind: string): ProjectTerms => ({
    ...project,
    reward: {
      kind: kind as "external-prize-share",
      feeBasisPoints: 200,
      event: { deadlineAt: "2026-11-20T00:00:00.000Z", founderGithubId: "999999", pledgeBasisPoints: 5000 },
    },
  });
  it("still projects the prize share instead of failing as a monthly pool", () => {
    const found = view({ ledger: [event("e1", "merged-pull-request", 3)], project: prizeProject(" External-Prize-Share ") });
    expect(found.kind).toBe("external-prize-share");
    if (found.kind !== "external-prize-share") throw new Error("expected an external prize projection");
    expect(found.leaders).toHaveLength(1);
    expect(found.leaders[0]?.projectedSharePartsPerMillion).toBeGreaterThan(0n);
    expect(found.reward.opportunityName).toBe("External opportunity");
  });
  it("still projects an ordinary external prize and monthly pool by their kind", () => {
    expect(view({ ledger: [event("e1", "merged-pull-request", 3)], project: prizeProject("external-prize-share") }).kind).toBe("external-prize-share");
    expect(view({ ledger: [event("e1", "merged-pull-request", 3)] }).kind).toBe("monthly-pool");
  });
});
