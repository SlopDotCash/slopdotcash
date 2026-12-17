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

it(`reads a project where the non native reward asset address is canonical for its network still still still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "solana", address: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", symbol: "DEMO", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "base", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the non native reward asset address is canonical for its network still still still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x1234", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x0000000000000000000000000000000000000000", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "solana", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "solana", address: "abc", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "USDC", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "base", address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "solana", address: "not-an-address", symbol: "SOL", decimals: 9 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "native", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "ETH", decimals: 18 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "token", network: "solana", address: "11111111111111111111111111111111", symbol: "DEMO", decimals: 6 } }))).toBeUndefined();
});
