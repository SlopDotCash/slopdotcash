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

  it("accepts valid offsets across midnight and fractional seconds", () => {
    expect(projectOf(record("2026-12-01T01:00:00.1234+01:00", "2026-12-31T19:00:00-05:00"))?.event).toEqual({
      start: 1796083200,
      deadline: 1798761600,
    });
  });

  it("does not invent an event from impossible or unreadable instants", () => {
    expect(projectOf(record("2026-02-30T00:00:00+00:00", "2027-01-01T00:00:00Z"))?.event).toBeUndefined();
    expect(projectOf(record("2026-02-30T00:00:00.0000Z", "2027-01-01T00:00:00Z"))?.event).toBeUndefined();
    expect(projectOf(record("Dec 14 2026", "2027-01-01T00:00:00Z"))?.event).toBeUndefined();
    expect(projectOf(record("2026-12-14T24:00:00Z", "2027-01-01T00:00:00Z"))?.event).toBeUndefined();
    expect(projectOf(record("2026-02-30T00:00:00.000Z", "2027-01-01T00:00:00.000Z"))?.event).toBeUndefined();
    expect(projectOf(record("2026-12-01T00:00:00.000Z", "not-a-date"))?.event).toBeUndefined();
    expect(projectOf(record("2027-01-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"))?.event).toBeUndefined();
  });
});
