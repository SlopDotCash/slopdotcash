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

it('reads a project where the native reward asset is its network native coin still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "base", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "solana", address: "11111111111111111111111111111111", symbol: "SOL", decimals: 9 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the native reward asset is its network native coin still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "base", address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", symbol: "ETH", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "base", address: "0x0000000000000000000000000000000000000000", symbol: "SOL", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "solana", address: "11111111111111111111111111111111", symbol: "SOL", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "solana", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } }))).toBeUndefined();
});

it('reads a native reward asset naming the ethereum and robinhood native coin (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "ethereum", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "robinhood", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "robinhood", address: "0x0000000000000000000000000000000000000000", symbol: "SOL", decimals: 9 } }))).toBeUndefined();
});
