import { describe, expect, it } from "vitest";
import { eventStandingRows, prizeEventIn } from "../src/projections/projectView.ts";

const project = (kind: string) =>
  ({
    id: "prize-project",
    rewardStartAt: "2026-12-01T00:00:00.000Z",
    repositories: [],
    payoutExclusions: [],
    reward: {
      kind,
      feeBasisPoints: 0,
      event: { deadlineAt: "2026-12-20T00:00:00.000Z", founderGithubId: "99", pledgeBasisPoints: 10_000 },
    },
  }) as never;

const contributors = [
  { githubId: "1", login: "alice", points: 10 },
  { githubId: "99", login: "founder", points: 10 },
] as never;

describe("an external prize kind recorded with underscores", () => {
  it("still stands its contributors", () => {
    const event = prizeEventIn(project("external_prize_share"), "2026-12");
    expect(event).toEqual(prizeEventIn(project("external-prize-share"), "2026-12"));
    expect(event?.founder).toBe("99");
    const rows = eventStandingRows(project("external_prize_share"), contributors);
    expect(rows).toEqual(eventStandingRows(project("external-prize-share"), contributors));
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.login === "alice")?.earns).toBe(true);
    expect(rows.find((row) => row.login === "founder")?.earns).toBe(false);
    expect(eventStandingRows(project("monthly-pool"), contributors)).toEqual([]);
  });
});
