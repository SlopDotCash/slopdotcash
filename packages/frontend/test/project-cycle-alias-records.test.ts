// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import {
  projectCycleView,
  type ProjectCycleRequest,
} from "../src/projections/projectView.ts";

const actor = {
  id: "U_kgDOAAAD6Q",
  login: "alice",
  avatarUrl: "https://avatars.githubusercontent.com/u/alice",
  url: "https://github.com/alice",
  kind: "User",
};

function aliasRequest(
  inventory: ReadonlyArray<string>,
  extraRegistered: ReadonlyArray<Record<string, unknown>> = [],
): ProjectCycleRequest {
  return {
    snapshot: {
      generatedAt: "2026-11-01T00:00:00.000Z",
      window: {
        from: "2026-09-27T00:00:00.000Z",
        to: "2026-11-01T00:00:00.000Z",
      },
      repositories: inventory.map((id) => ({ id })),
      ledger: [
        {
          id: "alias-work",
          repository: "octo/engine-old",
          actor,
          category: "merged-pull-request",
          points: 10,
          scoreThirds: 30,
          occurredAt: "2026-10-20T00:00:00.000Z",
          source: { id: "PR_1", kind: "pull-request", number: 1 },
        },
      ],
      penalties: [],
      attributions: [],
      opportunities: [],
      workQueue: { issues: [], pullRequests: [] },
    },
    registry: {
      registered: [
        {
          id: "octo/engine",
          aliases: ["octo/engine-old"],
          projectId: "engine",
        },
        ...extraRegistered,
      ],
      targets: [],
      projects: [{ id: "engine", skillSourcePath: "skills/engine" }],
    },
    project: {
      id: "engine",
      rewardStartAt: "2026-09-01T00:00:00.000Z",
      repositories: [{ id: "octo/engine" }],
      payoutExclusions: [],
      reward: {
        kind: "monthly-pool",
        currency: "USDC",
        chain: "base",
        feeBasisPoints: 200,
        monthlyCapMinor: 1_000_000n,
        cycleCaps: [],
        fundingState: "committed",
        maintainerShare: { setting: 0, history: [] },
      },
    },
    cycleId: "2026-10",
  } as unknown as ProjectCycleRequest;
}

describe("projectCycleView repository aliases", () => {
  it("counts alias-named ledger records in the project cycle", () => {
    const view = projectCycleView(aliasRequest(["octo/engine"]));
    expect(view.ledger.map((event) => event.id)).toEqual(["alias-work"]);
    expect(view.leaders.map((leader) => [leader.actor.login, leader.points])).toEqual([
      ["alice", 300],
    ]);
  });

  it("counts alias-named ledger records when the snapshot inventory uses the alias", () => {
    const view = projectCycleView(aliasRequest(["octo/engine-old"]));
    expect(view.ledger.map((event) => event.id)).toEqual(["alias-work"]);
    expect(view.leaders.map((leader) => [leader.actor.login, leader.points])).toEqual([
      ["alice", 300],
    ]);
  });

  it("does not treat another project's alias inventory as collected", () => {
    const request = aliasRequest(
      ["octo/other-old"],
      [{ id: "octo/other", aliases: ["octo/other-old"], projectId: "other" }],
    );
    expect(() => projectCycleView(request)).toThrow(
      "Snapshot has not collected activity for engine",
    );
  });

  it("does not treat an unregistered inventory entry as collected", () => {
    expect(() => projectCycleView(aliasRequest(["octo/unrelated"]))).toThrow(
      "Snapshot has not collected activity for engine",
    );
  });
});
