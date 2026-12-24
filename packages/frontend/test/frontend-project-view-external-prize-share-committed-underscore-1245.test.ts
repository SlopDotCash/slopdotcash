import { describe, expect, it } from "vitest";
import { eventStandingRows, fundedMinor } from "../src/projections/projectView.ts";

const project = (kind: string) =>
  ({
    id: "project",
    rewardStartAt: "2026-12-01T00:00:00.000Z",
    repositories: [],
    payoutExclusions: [],
    reward: {
      kind,
      feeBasisPoints: 0,
      event: { deadlineAt: "2027-01-01T00:00:00.000Z", founderGithubId: "999", pledgeBasisPoints: 10000 },
    },
  }) as never;
const contributors = [{ githubId: "123", login: "alice", points: 10 }] as never;
const basis = (fundingState: string) => ({ fundingState, committedMinor: 500n, monthlyCapMinor: 300n }) as never;

describe("a project recorded in another spelling", () => {
  it("still stands its external prize contributors", () => {
    expect(eventStandingRows(project("external_prize_share"), contributors)).toEqual(eventStandingRows(project("external-prize-share"), contributors));
    expect(eventStandingRows(project("external_prize_share"), contributors)).toHaveLength(1);
    expect(eventStandingRows(project("monthly_pool"), contributors)).toEqual([]);
  });
  it("still reads its committed funding", () => {
    expect(fundedMinor(basis("Committed"))).toBe(300n);
    expect(fundedMinor(basis("COMMITTED"))).toBe(fundedMinor(basis("committed")));
    expect(fundedMinor(basis("Pledged"))).toBe(0n);
  });
});
