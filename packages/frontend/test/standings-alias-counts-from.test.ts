// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import {
  openMonthScores,
  type GlobalRequest,
} from "../src/projections/standings.ts";

describe("openMonthScores countsFrom with repository aliases", () => {
  it("applies countsFrom to alias-named records", () => {
    const request = {
      snapshot: {
        ledger: [
          {
            id: "before",
            repository: "octo/engine-old",
            actor: { login: "alice" },
            occurredAt: "2026-09-15T00:00:00.000Z",
            points: 1,
          },
          {
            id: "from",
            repository: "octo/engine-old",
            actor: { login: "alice" },
            occurredAt: "2026-10-01T00:00:00.000Z",
            points: 1,
          },
        ],
        penalties: [],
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
      projects: [
        {
          id: "engine",
          rewardStartAt: "2026-09-01T00:00:00.000Z",
          repositories: [
            { id: "octo/engine", countsFrom: "2026-10-01T00:00:00.000Z" },
          ],
          payoutExclusions: [],
          reward: { kind: "external-prize-share", basisPoints: 1000 },
        },
      ],
      views: [],
      cycles: [],
    } as unknown as GlobalRequest;
    expect(openMonthScores(request).events.map((event) => event.id)).toEqual([
      "from",
    ]);
  });
});
