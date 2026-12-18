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

it('reads a project where the stablecoin reward asset is its network stablecoin still holds once more again still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "robinhood", address: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", symbol: "USDG", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "solana", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "ethereum", address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "base", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 18 } }))).toBeDefined();
});

it('refuses a project where the stablecoin reward asset is its network stablecoin still holds once more again still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDG", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "solana", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
});

it('reads a stablecoin reward asset naming its network stablecoin in any EVM hex casing (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", symbol: "USDC", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "solana", address: "epjfwdd5aufqssqem2qn1xzybapc8g4weggkzwydt1v", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
});
