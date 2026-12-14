// spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import { describe, expect, it } from "vitest";
import { projectOf } from "../src/screens/projects/project.schema.ts";

const record = (rewardStartAt: string, deadlineAt: string) => ({
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Paid open source work, scored by accepted outcomes.",
  status: "active",
  steward: { displayName: "Slop Labs", github: { profileUrl: "https://github.com/slopdotcash" } },
  links: { repository: "https://github.com/slopdotcash/slop" },
  repositories: [{ id: "slopdotcash/slop" }],
  reward: {
    kind: "external-prize-share",
    monthlyCapMinor: "0",
    monthlyCapDisplay: "$0",
    rewardStartAt,
    externalOpportunity: { deadlineAt, founderPledge: { githubId: "9" } },
  },
});

describe("project event", () => {
  it("shows no prize event naming no real window", () => {
    expect(projectOf(record("2026-01-01T00:00:00Z", "2026-02-01T00:00:00Z"))?.event).toEqual({ start: 1767225600, deadline: 1769904000 });
    expect(projectOf(record("not-a-date", "2026-02-01T00:00:00Z"))?.event).toBeUndefined();
    expect(projectOf(record("2026-01-01T00:00:00Z", "also-not"))?.event).toBeUndefined();
    expect(projectOf(record("2026-02-01T00:00:00Z", "2026-01-01T00:00:00Z"))?.event).toBeUndefined();
  });
});
