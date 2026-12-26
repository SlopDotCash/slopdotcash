// spec/frontend/projections.md, "An external prize's standing freezes at its deadline and gives its founder nothing"
import { describe, expect, it } from "vitest";
import { prizeEventIn, type ProjectTerms } from "../src/projections/projectView.ts";

describe("prizeEventIn deadline day", () => {
  const project = (deadlineAt: string): ProjectTerms => ({
    id: "engine",
    rewardStartAt: "2024-01-01T00:00:00.000Z",
    repositories: [{ id: "octo/engine" }],
    payoutExclusions: [],
    reward: { kind: "external-prize-share", feeBasisPoints: 1000, event: { deadlineAt, founderGithubId: "42", pledgeBasisPoints: 1000 } },
  });
  it("names no prize event for a deadline on a day that does not exist", () => {
    expect(prizeEventIn(project("2027-02-30T00:00:00.000Z"), "2027-03")).toBeUndefined();
    expect(prizeEventIn(project("2027-04-31T00:00:00.000Z"), "2027-05")).toBeUndefined();
    expect(prizeEventIn(project("2027-02-29T00:00:00.000Z"), "2027-03")).toBeUndefined();
  });
  it("still names a leap-day deadline", () => {
    expect(prizeEventIn(project("2024-02-29T00:00:00.000Z"), "2024-02")?.deadline).toBe(Date.parse("2024-02-29T00:00:00.000Z"));
  });
});
