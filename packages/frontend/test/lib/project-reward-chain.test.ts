import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const recordOf = (chain: unknown) => ({
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Slop",
  status: "active",
  steward: { displayName: "Slop", github: { profileUrl: "https://github.com/SlopDotCash" } },
  links: { repository: "https://github.com/SlopDotCash/slopdotcash" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", monthlyCapDisplay: "$250", ...(chain === undefined ? {} : { chain }) },
});

it("reads a project whose reward chain names a settlement chain", () => {
  for (const chain of ["base", "ethereum", "robinhood", "solana"]) expect(projectOf(recordOf(chain))?.reward.chain).toBe(chain);
  expect(projectOf(recordOf(null))?.reward.chain).toBeUndefined();
  expect(projectOf(recordOf(undefined))?.reward.chain).toBeUndefined();
});

it("refuses a project whose reward chain names no settlement chain", () => {
  for (const chain of ["Base", "base-mainnet", "ethereum-mainnet", "solana-mainnet", " base", "base ", "", "polygon", "mainnet"]) {
    expect(projectOf(recordOf(chain))).toBeUndefined();
  }
});
