// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { prizeLimitsOf, type ProjectTerms } from "../src/projections/projectView.ts";

function project(deadlineAt: string): ProjectTerms {
  return {
    id: "engine",
    rewardStartAt: "2024-01-01T00:00:00.000Z",
    repositories: [{ id: "octo/engine" }],
    payoutExclusions: [],
    reward: {
      kind: "external-prize-share",
      basisPoints: 1000,
      event: { deadlineAt, founderGithubId: 1 },
    },
  } as unknown as ProjectTerms;
}

describe("prizeLimitsOf refuses a prize deadline on a day that does not exist", () => {
  it("names no prize event for a nonexistent-day deadline", () => {
    for (const deadlineAt of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(prizeLimitsOf(project(deadlineAt))).toBeUndefined();
    }
  });

  it("still names a prize event for an ordinary deadline and a leap-day deadline", () => {
    expect(prizeLimitsOf(project("2027-03-01T00:00:00.000Z"))?.deadline).toBe(Date.parse("2027-03-01T00:00:00.000Z"));
    expect(prizeLimitsOf(project("2024-02-29T00:00:00.000Z"))?.deadline).toBe(Date.parse("2024-02-29T00:00:00.000Z"));
  });
});
