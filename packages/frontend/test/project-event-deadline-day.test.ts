// spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import { describe, expect, it } from "vitest";
import { projectOf } from "../src/screens/projects/project.schema.ts";

describe("projectOf event deadline day", () => {
  const record = (deadlineAt: string) => ({
    id: "engine",
    slug: "engine",
    name: "Engine",
    description: "Engine",
    status: "active",
    steward: { displayName: "Octo", github: { profileUrl: "https://github.com/octo" } },
    links: { repository: "https://github.com/octo/engine" },
    repositories: [{ id: "octo/engine" }],
    reward: {
      kind: "external-prize-share",
      monthlyCapMinor: "1000",
      monthlyCapDisplay: "10",
      rewardStartAt: "2024-01-01T00:00:00.000Z",
      externalOpportunity: { deadlineAt, founderPledge: { githubId: "42" } },
    },
  });
  it("names no event for a deadline on a day that does not exist", () => {
    expect(projectOf(record("2027-02-30T00:00:00.000Z"))?.event).toBeUndefined();
    expect(projectOf(record("2027-04-31T00:00:00.000Z"))?.event).toBeUndefined();
    expect(projectOf(record("2027-02-29T00:00:00.000Z"))?.event).toBeUndefined();
  });
  it("still names a leap-day deadline", () => {
    expect(projectOf(record("2024-02-29T00:00:00.000Z"))?.event?.deadline).toBe(Date.parse("2024-02-29T00:00:00.000Z") / 1000);
  });
});
