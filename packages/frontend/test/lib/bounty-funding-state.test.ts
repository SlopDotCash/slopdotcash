// spec/security/program.md, "Receipt terms come only from the open published revision"
import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const recordOf = (state: unknown) => ({
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Paid open source work, scored by accepted outcomes.",
  status: "active",
  steward: { displayName: "Slop Labs", github: { profileUrl: "https://github.com/slopdotcash" } },
  links: { repository: "https://github.com/slopdotcash/slop" },
  repositories: [{ id: "slopdotcash/slop" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500" },
  securityBounty: {
    rewardMode: "separate",
    status: "open",
    eligibility: "critical-loss-of-funds",
    amount: { decimals: 6, grossMinor: "10000000000" },
    funding: { state },
  },
});

it("reads a bounty whose funding is pledged or verified available", () => {
  expect(projectOf(recordOf("pledged"))?.securityBounty?.funding.state).toBe("pledged");
  expect(projectOf(recordOf("verified-available"))?.securityBounty?.funding.state).toBe("verified-available");
});

it("refuses a bounty whose funding state names no funding state", () => {
  for (const state of ["Pledged", "PLEDGED", " pledged", "pledged ", "", "verified", "funded", "committed"]) {
    expect(projectOf(recordOf(state))).toBeUndefined();
  }
});
