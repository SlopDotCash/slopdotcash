// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { type GlobalRequest, openMonthScores } from "../src/projections/standings.ts";
const request = (repository: string, projectRepository: string) =>
  ({
    snapshot: {
      ledger: [
        { id: "before", repository, actor: { login: "alice" }, occurredAt: "2026-09-15T00:00:00.000Z", points: 1 },
        { id: "from", repository, actor: { login: "alice" }, occurredAt: "2026-10-01T00:00:00.000Z", points: 1 },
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
        repositories: [{ id: projectRepository, countsFrom: "2026-10-01T00:00:00.000Z" }],
        payoutExclusions: [],
        reward: { kind: "external-prize-share", basisPoints: 1000 },
      },
    ],
    views: [],
    cycles: [],
  }) as unknown as GlobalRequest;
describe("score recorded against a padded repository", () => {
  it("still counts, and only from its counts-from date", () => {
    expect(openMonthScores(request("octo/engine", "octo/engine")).events.map((event) => event.id)).toEqual(["from"]);
    expect(openMonthScores(request(" Octo/Engine ", "octo/engine")).events.map((event) => event.id)).toEqual(["from"]);
    expect(openMonthScores(request("octo/engine", " Octo/Engine ")).events.map((event) => event.id)).toEqual(["from"]);
    expect(openMonthScores(request("\tocto/engine\n", " OCTO/ENGINE ")).events.map((event) => event.id)).toEqual(["from"]);
  });
  it("still throws for an unregistered repository", () => {
    expect(() => openMonthScores(request(" nowhere/engine ", "octo/engine"))).toThrow(RangeError);
  });
});
