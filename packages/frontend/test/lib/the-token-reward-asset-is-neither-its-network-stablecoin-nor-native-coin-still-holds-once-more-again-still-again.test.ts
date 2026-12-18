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

it('reads a project where the token reward asset is neither its network stablecoin nor native coin still holds once more again still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1234567890abcdef1234567890abcdef12345678", symbol: "DEMO", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "solana", address: "DezXWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "DEMO", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the token reward asset is neither its network stablecoin nor native coin still holds once more again still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", symbol: "ETH", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "solana", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "solana", address: "11111111111111111111111111111111", symbol: "SOL", decimals: 9 } }))).toBeUndefined();
});

it('refuses a token reward asset naming its network stablecoin or native coin in any EVM hex casing (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0xEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE", symbol: "ETH", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1234567890ABCDEF1234567890abcdef12345678", symbol: "DEMO", decimals: 18 } }))).toBeDefined();
});
