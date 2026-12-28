// spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import { describe, expect, it } from "vitest";
import { projectOf } from "../src/screens/projects/project.schema.ts";

function manifest(rewardStartAt: string, deadlineAt: string) {
  return {
    id: "eventprize",
    slug: "eventprize",
    name: "Event Prize",
    description: "An external prize over an event window.",
    status: "active",
    steward: { displayName: "Steward", github: { profileUrl: "https://github.com/steward" } },
    links: { repository: "https://github.com/steward/eventprize" },
    repositories: [{ id: "steward/eventprize" }],
    reward: {
      kind: "external-prize-share",
      monthlyCapMinor: "0",
      monthlyCapDisplay: "$0",
      rewardStartAt,
      externalOpportunity: { deadlineAt, founderPledge: { githubId: "123" } },
    },
  };
}

describe("external prize event window", () => {
  it(`an unreadable or inverted event window is no event, not a NaN window the prize page renders (spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event")`, () => {
    expect(projectOf(manifest("not-a-date", "2027-01-31T00:00:00.000Z"))?.event).toBeUndefined();
    expect(projectOf(manifest("2027-01-01T00:00:00.000Z", "not-a-date"))?.event).toBeUndefined();
    expect(projectOf(manifest("2027-01-31T00:00:00.000Z", "2027-01-01T00:00:00.000Z"))?.event).toBeUndefined();
    expect(projectOf(manifest("2027-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"))?.event).toBeUndefined();
    expect(projectOf(manifest("2027-01-01T00:00:00.000Z", "2027-01-31T00:00:00.000Z"))?.event).toEqual({
      start: Date.parse("2027-01-01T00:00:00.000Z") / 1000,
      deadline: Date.parse("2027-01-31T00:00:00.000Z") / 1000,
    });
  });
});
