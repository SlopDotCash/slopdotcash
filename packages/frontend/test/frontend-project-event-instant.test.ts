// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { projectOf } from "../src/screens/projects/project.schema.ts";

function record(rewardStartAt: string, deadlineAt: string) {
  return {
    id: "prize",
    slug: "prize",
    name: "Prize",
    description: "Prize",
    status: "active",
    steward: { displayName: "Owner", github: { profileUrl: "https://github.com/owner" } },
    links: { repository: "https://github.com/owner/prize" },
    repositories: [],
    reward: {
      kind: "external-prize-share",
      monthlyCapMinor: "0",
      monthlyCapDisplay: "0",
      rewardStartAt,
      externalOpportunity: { deadlineAt, founderPledge: { githubId: "1" } },
    },
  };
}

describe("projectOf", () => {
  it("reads a real external prize event", () => {
    expect(projectOf(record("2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"))?.event).toEqual({
      start: 1796083200,
      deadline: 1798761600,
    });
  });

  it("does not invent an event from impossible or unreadable instants", () => {
    expect(projectOf(record("2026-02-30T00:00:00.000Z", "2027-01-01T00:00:00.000Z"))?.event).toBeUndefined();
    expect(projectOf(record("2026-12-01T00:00:00.000Z", "not-a-date"))?.event).toBeUndefined();
    expect(projectOf(record("2027-01-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"))?.event).toBeUndefined();
  });
});
