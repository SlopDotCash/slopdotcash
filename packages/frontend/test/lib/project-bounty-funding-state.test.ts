import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const recordOf = (state: unknown) => ({
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Slop",
  status: "active",
  steward: { displayName: "Slop", github: { profileUrl: "https://github.com/SlopDotCash" } },
  links: { repository: "https://github.com/SlopDotCash/slopdotcash" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", monthlyCapDisplay: "$250" },
  ...(state === undefined ? {} : { securityBounty: { rewardMode: "separate", status: "open", eligibility: "critical-loss-of-funds", amount: { decimals: 6, grossMinor: "10000000000" }, funding: { state } } }),
});

it("reads a project whose security bounty funding names a funding state", () => {
  for (const state of ["pledged", "verified-available"]) expect(projectOf(recordOf(state))?.securityBounty?.funding.state).toBe(state);
  expect(projectOf(recordOf(undefined))?.securityBounty).toBeUndefined();
});

it("refuses a project whose security bounty funding names no funding state", () => {
  for (const state of ["Pledged", " pledged", "pledged ", "", "verified", "funded", "verified_available", "unfunded"]) {
    expect(projectOf(recordOf(state))).toBeUndefined();
  }
});
