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

it('reads a project where the token reward asset carries a bounded ticker symbol still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO$1", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "D".repeat(16), decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "NOT A TICKER!", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: ".", decimals: 18 } }))).toBeDefined();
});

it('refuses a project where the token reward asset carries a bounded ticker symbol still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "D".repeat(17), decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO TOKEN", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO!", decimals: 18 } }))).toBeUndefined();
});
