import { describe, expect, it } from "vitest";
import { openMonthScores, type GlobalRequest } from "../src/projections/standings.ts";

describe("open month scores bucket by the UTC month of the instant", () => {
  it("keeps December UTC work and drops November UTC work beside a closed November cycle", () => {
    const event = (id: string, occurredAt: string) => ({ id, repository: "octo/engine", actor: { login: "alice" }, occurredAt, points: 1 });
    const request = {
      snapshot: {
        ledger: [
          event("november-utc", "2026-12-01T00:30:00.000+07:00"),
          event("december-utc", "2026-11-30T23:30:00.000-02:00"),
          event("ordinary", "2026-12-15T00:00:00.000Z"),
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
          rewardStartAt: "2026-09-01T00:00:00.000Z",
          repositories: [{ id: "octo/engine" }],
          payoutExclusions: [],
          reward: { kind: "external-prize-share", basisPoints: 1000 },
        },
      ],
      views: [],
      cycles: [{ projectId: "engine", cycleId: "2026-11", contributors: [] }],
    } as unknown as GlobalRequest;
    expect(openMonthScores(request).events.map((entry) => entry.id)).toEqual(["december-utc", "ordinary"]);
  });
});
