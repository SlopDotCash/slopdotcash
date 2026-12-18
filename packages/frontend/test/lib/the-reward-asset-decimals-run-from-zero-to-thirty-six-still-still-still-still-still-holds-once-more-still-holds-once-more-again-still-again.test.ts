import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it(`reads a project where the reward asset decimals run from zero to thirty six still still still still still holds once more still holds once more again still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 0 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 36 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the reward asset decimals run from zero to thirty six still still still still still holds once more still holds once more again still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: -1 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 37 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 6.5 } }))).toBeUndefined();
});
