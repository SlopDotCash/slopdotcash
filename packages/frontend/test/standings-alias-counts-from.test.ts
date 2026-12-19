// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { describe, expect, it } from "vitest";
import {
  openMonthScores,
  type GlobalRequest,
} from "../src/projections/standings.ts";
import { projectOf } from "../src/screens/projects/project.schema.ts";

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

describe("a listed repository counts from an exact UTC month start", () => {
  const listed = (countsFrom?: string) => projectOf({
    id: "engine",
    slug: "engine",
    name: "Engine",
    description: "Engine project",
    status: "active",
    listingTier: "community",
    steward: { displayName: "Octo", github: { profileUrl: "https://github.com/octo" } },
    links: { repository: "https://github.com/octo/engine" },
    repositories: [{ id: "octo/engine" }, { id: "octo/engine-docs", ...(countsFrom === undefined ? {} : { countsFrom }) }],
    reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  });

  it("reads a project whose appended repository counts from a UTC month start", () => {
    expect(listed()).toBeDefined();
    expect(listed("2026-12-01T00:00:00.000Z")).toBeDefined();
    expect(listed("2027-01-01T00:00:00.000Z")).toBeDefined();
  });

  it("refuses a project whose appended repository counts from any other time", () => {
    for (const countsFrom of ["2026-13-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z", "2026-12-01T00:00:00Z", "2026-12-01", "2026-12-01T00:00:00.001Z", "not a date"]) {
      expect(listed(countsFrom)).toBeUndefined();
    }
  });
});
