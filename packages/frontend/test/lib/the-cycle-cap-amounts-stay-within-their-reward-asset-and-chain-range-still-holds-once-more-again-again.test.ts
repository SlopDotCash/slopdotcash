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

it('reads a project where the cycle cap amounts stay within their reward asset and chain range still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000000" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "1500000000", monthlyCapDisplay: "1.5 SOL", chain: "solana", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "18446744073709551615" }] }, rewardAsset: { kind: "native", network: "solana", address: "11111111111111111111111111111111", symbol: "SOL", decimals: 9 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the cycle cap amounts stay within their reward asset and chain range still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000001" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "1500000000", monthlyCapDisplay: "1.5 SOL", chain: "solana", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "18446744073709551616" }] }, rewardAsset: { kind: "native", network: "solana", address: "11111111111111111111111111111111", symbol: "SOL", decimals: 9 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "0500000000" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000000" }] }, rewardAsset: { kind: "token", network: "base", address: "0x1234567890abcdef1234567890abcdef12345678", symbol: "DEMO", decimals: 37 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000000" }] }, rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 37 } }))).toBeUndefined();
});
