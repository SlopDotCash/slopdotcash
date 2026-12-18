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

it(`reads a project where the security bounty asset address is canonical for its network still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "solana", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the security bounty asset address is canonical for its network still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "base", address: "0x833589FcD6eDb6E08f4c7C32D4f71b54bdA02913" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "base", address: "833589fcd6edb6e08f4c7c32d4f71b54bda02913" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "solana", address: "EPjFWdd5" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "solana", address: "0PjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" } }, funding: { state: "pledged" } } }))).toBeUndefined();
});
