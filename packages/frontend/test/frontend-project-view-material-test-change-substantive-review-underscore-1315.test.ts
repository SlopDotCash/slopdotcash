import { describe, expect, it } from "vitest";
import type { LeaderboardSnapshot } from "@repo/points/client";
import { projectCycleView, type ProjectTerms } from "../src/projections/projectView.ts";

const ada = { id: "U_ada", login: "ada", avatarUrl: "https://avatars.githubusercontent.com/ada", url: "https://github.com/ada", kind: "User" };
const project: ProjectTerms = {
  id: "engine",
  rewardStartAt: "2026-11-01T00:00:00.000Z",
  repositories: [{ id: "octo/engine" }],
  payoutExclusions: [],
  reward: { kind: "monthly-pool", currency: "USDC", chain: "base", feeBasisPoints: 200, monthlyCapMinor: 0n, cycleCaps: [], fundingState: "pledged", maintainerShare: { setting: 0, history: [] } },
};
const event = (id: string, category: string, points: number) => ({
  id, actor: ada, category, points, occurredAt: "2026-11-10T00:00:00.000Z", repository: "octo/engine",
  source: { id: `src-${id}`, kind: "pull-request", number: 1, title: "Work", url: "https://github.com/octo/engine/pull/1" },
  reason: "accepted",
});
const view = (ledger: ReadonlyArray<unknown>, opportunities: ReadonlyArray<unknown> = []) => {
  const snapshot = {
    generatedAt: "2026-11-15T00:00:00.000Z",
    window: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" },
    repositories: [{ id: "octo/engine" }],
    ledger, opportunities,
    workQueue: { issues: [], pullRequests: [] },
    attributions: [],
  } as unknown as LeaderboardSnapshot;
  return projectCycleView({ snapshot, registry: { registered: [], targets: [], projects: [] }, project, cycleId: "2026-11" });
};

describe("a score category recorded with underscores", () => {
  it("still uses its own cap bucket and category points", () => {
    const found = view([
      event("e1", "material_test_change", 3),
      event("e2", "Substantive_Review", 2),
      event("e3", "merged_pull_request", 4),
      event("e4", "trace_doubling", 1),
    ]);
    const leader = found.leaders[0];
    expect(leader?.capUsage.materialTestChanges.used).toBe(1);
    expect(leader?.capUsage.substantiveReviews.used).toBe(1);
    expect(leader?.capUsage.mergedPullRequests.used).toBe(1);
    expect(leader?.capUsage.evaluatedContributions.used).toBe(0);
    expect(leader?.categoryPoints["material-test-change"]).toBe(3);
    expect(leader?.categoryPoints["substantive-review"]).toBe(2);
    expect(leader?.categoryPoints["merged-pull-request"]).toBe(4);
    expect(leader?.acceptedOutcomeCount).toBe(3);
  });
  it("still leaves an evidence opportunity out and tallies an unknown category as evaluated", () => {
    const opportunity = {
      id: "opp-evidence", actor: ada, kind: "issue", category: "EVIDENCE", potentialPoints: 5,
      occurredAt: "2026-11-10T00:00:00.000Z", repository: "octo/engine",
      source: { id: "issue-1", kind: "issue", number: 2, title: "Next", url: "https://github.com/octo/engine/issues/2" },
      reason: "open", hint: "do it",
    };
    const found = view([event("e1", "mystery_category", 3)], [opportunity]);
    expect(found.opportunities).toEqual([]);
    expect(found.leaders[0]?.capUsage.evaluatedContributions.used).toBe(1);
  });
});
