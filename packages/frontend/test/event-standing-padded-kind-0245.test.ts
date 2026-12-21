// spec/frontend/projections.md, "An external prize's standing freezes at its deadline and gives its founder nothing"
import { describe, expect, it } from "vitest";
import { eventStandingRows } from "../src/projections/projectView.ts";

const project = (pad: boolean) =>
  ({
    id: "prize",
    rewardStartAt: "2026-12-01T00:00:00.000Z",
    repositories: [],
    payoutExclusions: [],
    reward: {
      kind: pad ? " External-Prize-Share " : "external-prize-share",
      feeBasisPoints: 0,
      event: { deadlineAt: "2026-12-31T00:00:00.000Z", founderGithubId: pad ? " 1 " : "1", pledgeBasisPoints: 10_000 },
    },
  }) as never;

const contributors = (pad: boolean) =>
  [
    { githubId: pad ? " 1 " : "1", login: pad ? " founder " : "founder", points: 10 },
    { githubId: pad ? " 2 " : "2", login: pad ? " alice " : "alice", points: 10 },
  ] as never;

describe("external prize standing spelling", () => {
  it("stands a padded prize the same as an ordinary one, and the founder still earns nothing", () => {
    expect(eventStandingRows(project(true), contributors(true))).toEqual(eventStandingRows(project(false), contributors(false)));
    const rows = eventStandingRows(project(false), contributors(false));
    expect(rows[0]?.earns).toBe(false);
    expect(rows[1]?.earns).toBe(true);
    expect((rows[1]?.sharePartsPerMillion ?? 0n) > 0n).toBe(true);
  });

  it("still produces no event rows for a monthly pool", () => {
    const pool = { id: "pool", rewardStartAt: "2026-12-01T00:00:00.000Z", repositories: [], payoutExclusions: [], reward: { kind: "monthly-pool" } } as never;
    expect(eventStandingRows(pool, contributors(false))).toEqual([]);
  });
});
