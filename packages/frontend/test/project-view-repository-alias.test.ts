// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import {
  projectCycleView,
  type ProjectCycleRequest,
} from "../src/projections/projectView.ts";

describe("projectCycleView with repository aliases", () => {
  it("counts alias-named records under the canonical repository", () => {
    const request = {
      snapshot: {
        window: {
          from: "2026-09-01T00:00:00.000Z",
          to: "2026-11-01T00:00:00.000Z",
        },
        generatedAt: "2026-11-01T00:00:00.000Z",
        repositories: [{ id: "octo/engine" }],
        ledger: [
          {
            id: "before",
            repository: "octo/engine-old",
            actor: { id: "MDQ6VXNlcjE4NjMzMjY0", login: "alice" },
            occurredAt: "2026-09-15T00:00:00.000Z",
            category: "merged-pull-request",
            points: 1,
          },
          {
            id: "from",
            repository: "octo/engine-old",
            actor: { id: "MDQ6VXNlcjE4NjMzMjY0", login: "alice" },
            occurredAt: "2026-10-15T00:00:00.000Z",
            category: "merged-pull-request",
            points: 10,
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
        repositories: [
          { id: "octo/engine", countsFrom: "2026-10-01T00:00:00.000Z" },
        ],
        payoutExclusions: [],
        reward: { kind: "external-prize-share", basisPoints: 1000 },
      },
      cycleId: "2026-10",
    } as unknown as ProjectCycleRequest;
    const view = projectCycleView(request);
    expect(view.ledger.map((event) => event.id)).toEqual(["from"]);
    expect(view.leaders.map((leader) => [leader.actor.login, leader.points])).toEqual([
      ["alice", 10],
    ]);
  });
});
