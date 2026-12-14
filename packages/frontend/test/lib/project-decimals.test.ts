import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const recordOf = (rewardDecimals: unknown, bountyDecimals: unknown = 6) => ({
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Slop",
  status: "active",
  steward: { displayName: "Slop", github: { profileUrl: "https://github.com/SlopDotCash" } },
  links: { repository: "https://github.com/SlopDotCash/slopdotcash" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", monthlyCapDisplay: "$250" },
  rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: rewardDecimals },
  securityBounty: {
    rewardMode: "separate",
    status: "open",
    eligibility: "in-scope-security",
    amount: { decimals: bountyDecimals, grossMinor: "1000000" },
    funding: { state: "funded" },
  },
});

it('reads a project whose asset decimals fit the asset bound (spec/frontend/presentation.md, "Amounts display exactly in their asset\'s decimals with grouped whole digits and no trailing fraction zeros")', () => {
  expect(projectOf(recordOf(0))).toBeDefined();
  expect(projectOf(recordOf(6))).toBeDefined();
  expect(projectOf(recordOf(18))).toBeDefined();
  expect(projectOf(recordOf(36))).toBeDefined();
  expect(projectOf(recordOf(6, 0))).toBeDefined();
  expect(projectOf(recordOf(6, 36))).toBeDefined();
});

it('refuses a project whose asset decimals pass the asset bound (spec/frontend/presentation.md, "Amounts display exactly in their asset\'s decimals with grouped whole digits and no trailing fraction zeros")', () => {
  expect(projectOf(recordOf(37))).toBeUndefined();
  expect(projectOf(recordOf(100))).toBeUndefined();
  expect(projectOf(recordOf(-1))).toBeUndefined();
  expect(projectOf(recordOf(6.5))).toBeUndefined();
  expect(projectOf(recordOf(6, 37))).toBeUndefined();
  expect(projectOf(recordOf(6, -1))).toBeUndefined();
  expect(projectOf(recordOf(6, 6.5))).toBeUndefined();
});
