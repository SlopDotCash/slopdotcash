// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { openMonthScores, type GlobalRequest } from "../src/projections/standings.ts";

describe("openMonthScores occurred day", () => {
  it("does not count a score recorded on a day that does not exist", () => {
    const event = (id: string, occurredAt: string) => ({ id, repository: "octo/engine", actor: { login: "alice" }, occurredAt, points: 1 });
    const request = {
      snapshot: {
        ledger: [
          event("feb30", "2027-02-30T00:00:00.000Z"),
          event("apr31", "2027-04-31T00:00:00.000Z"),
          event("feb29-nonleap", "2027-02-29T00:00:00.000Z"),
          event("leap", "2024-02-29T00:00:00.000Z"),
          event("ordinary", "2026-12-10T00:00:00.000Z"),
        ],
        penalties: [],
      },
      registry: {
        registered: [{ id: "octo/engine", aliases: [], projectId: "engine" }],
        targets: [],
        projects: [{ id: "engine", skillSourcePath: "skills/engine" }],
      },
      projects: [
        {
          id: "engine",
          rewardStartAt: "2024-01-01T00:00:00.000Z",
          repositories: [{ id: "octo/engine" }],
          payoutExclusions: [],
          reward: { kind: "external-prize-share", basisPoints: 1000 },
        },
      ],
      views: [],
      cycles: [],
    } as unknown as GlobalRequest;
    expect(openMonthScores(request).events.map((entry) => entry.id)).toEqual(["leap", "ordinary"]);
  });
});
