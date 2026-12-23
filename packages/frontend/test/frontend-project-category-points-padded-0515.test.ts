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
const view = (options: { ledger?: ReadonlyArray<unknown>; attributions?: ReadonlyArray<unknown>; opportunities?: ReadonlyArray<unknown> } = {}) => {
  const snapshot = {
    generatedAt: "2026-11-15T00:00:00.000Z",
    window: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" },
    repositories: [{ id: "octo/engine" }],
    ledger: options.ledger ?? [],
    opportunities: options.opportunities ?? [],
    workQueue: { issues: [], pullRequests: [] },
    attributions: options.attributions ?? [],
  } as unknown as LeaderboardSnapshot;
  return projectCycleView({ snapshot, registry: { registered: [], targets: [], projects: [] }, project, cycleId: "2026-11" });
};
void [ada, bob, event, attribution, opportunity, view];
describe("score category recorded padded in category points", () => {
  const leader = (merged: string, trace: string, review: string) =>
    view({ ledger: [event("e1", merged, 3), event("e2", trace, 1, "trace-1"), event("e3", review, 2, "review-1")] }).leaders[0];
  it("still lands each event's points in its category and leaves trace-doubling uncounted", () => {
    for (const found of [leader(" Merged-Pull-Request ", "\tTRACE-DOUBLING\n", " Substantive-Review "), leader("merged-pull-request", "trace-doubling", "substantive-review")]) {
      expect(found?.categoryPoints).toEqual({
        "merged-pull-request": 3, "trace-doubling": 1, "resolved-issue": 0, "material-test-change": 0,
        evidence: 0, "substantive-review": 2, "evaluated-contribution": 0,
      });
      expect(found?.acceptedOutcomeCount).toBe(2);
    }
  });
  it("still adds no category points for an unrecognised category", () => {
    const found = view({ ledger: [event("e1", " mystery ", 5)] }).leaders[0];
    expect(Object.values(found?.categoryPoints ?? {})).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(found?.acceptedOutcomeCount).toBe(1);
  });
});
