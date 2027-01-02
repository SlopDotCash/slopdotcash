// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import {
  openMonthScores,
  type GlobalRequest,
} from "../src/projections/standings.ts";

describe("openMonthScores refuses a score recorded on a day that does not exist", () => {
  it("drops nonexistent-day scores and keeps ordinary and leap-day scores", () => {
    const request = {
      snapshot: {
        ledger: [
          {
            id: "feb30",
            repository: "octo/engine",
            actor: { login: "alice" },
            occurredAt: "2027-02-30T00:00:00.000Z",
            points: 1,
          },
          {
            id: "apr31",
            repository: "octo/engine",
            actor: { login: "alice" },
            occurredAt: "2027-04-31T12:00:00.000Z",
            points: 1,
          },
          {
            id: "feb29-nonleap",
            repository: "octo/engine",
            actor: { login: "alice" },
            occurredAt: "2027-02-29T00:00:00.000Z",
            points: 1,
          },
          {
            id: "mar1",
            repository: "octo/engine",
            actor: { login: "alice" },
            occurredAt: "2027-03-01T00:00:00.000Z",
            points: 1,
          },
          {
            id: "feb29-leap",
            repository: "octo/engine",
            actor: { login: "alice" },
            occurredAt: "2024-02-29T00:00:00.000Z",
            points: 1,
          },
        ],
        penalties: [],
      },
      registry: {
        registered: [
          {
            id: "octo/engine",
            aliases: [],
            projectId: "engine",
          },
        ],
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
    expect(openMonthScores(request).events.map((event) => event.id)).toEqual([
      "mar1",
      "feb29-leap",
    ]);
  });
});
