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

it('reads a project where the monthly pool cap display spells its monthly cap still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "1500000000", monthlyCapDisplay: "1.5 SOL", chain: "solana" }, rewardAsset: { kind: "native", network: "solana", address: "11111111111111111111111111111111", symbol: "SOL", decimals: 9 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000000000000", monthlyCapDisplay: "0.5 DEMO", chain: "base" }, rewardAsset: { kind: "token", network: "base", address: "0x1234567890abcdef1234567890abcdef12345678", symbol: "DEMO", decimals: 18 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null } }))).toBeDefined();
});

it('refuses a project where the monthly pool cap display spells its monthly cap still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$501", chain: "base" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500001000", monthlyCapDisplay: "$500.00", chain: "base" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "1500000000", monthlyCapDisplay: "$1.50", chain: "solana" }, rewardAsset: { kind: "native", network: "solana", address: "11111111111111111111111111111111", symbol: "SOL", decimals: 9 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "0500000000", monthlyCapDisplay: "$500", chain: "base" } }))).toBeUndefined();
});
