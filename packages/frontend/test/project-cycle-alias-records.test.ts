// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import {
  projectCycleView,
  type ProjectCycleRequest,
} from "../src/projections/projectView.ts";

describe("projectCycleView repository aliases", () => {
  it("counts alias-named ledger records in the project cycle", () => {
    const actor = {
      id: "U_kgDOAAAD6Q",
      login: "alice",
      avatarUrl: "https://avatars.githubusercontent.com/u/alice",
      url: "https://github.com/alice",
      kind: "User",
    };
    const request = {
      snapshot: {
        generatedAt: "2026-11-01T00:00:00.000Z",
        window: {
          from: "2026-09-27T00:00:00.000Z",
          to: "2026-11-01T00:00:00.000Z",
        },
        repositories: [{ id: "octo/engine" }],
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
    const view = projectCycleView(request);
    expect(view.ledger.map((event) => event.id)).toEqual(["alias-work"]);
    expect(view.leaders.map((leader) => [leader.actor.login, leader.points])).toEqual([
      ["alice", 300],
    ]);
  });
});
