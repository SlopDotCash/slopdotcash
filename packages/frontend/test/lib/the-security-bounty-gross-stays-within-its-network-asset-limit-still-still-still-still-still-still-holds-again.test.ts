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

it(`reads a project where the security bounty gross stays within its network asset limit still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "18446744073709551615", asset: { kind: "stablecoin", symbol: "USDC", network: "solana" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "340282366920938463463374607431768211455", asset: { kind: "stablecoin", symbol: "USDC", network: "base" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "solana" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "340282366920938463463374607431768211455", asset: { kind: "stablecoin", symbol: "USDC" } }, funding: { state: "pledged" } } }))).toBeDefined();

});

it(`refuses a project where the security bounty gross stays within its network asset limit still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "18446744073709551616", asset: { kind: "stablecoin", symbol: "USDC", network: "solana" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "340282366920938463463374607431768211456", asset: { kind: "stablecoin", symbol: "USDC", network: "base" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "-5", asset: { kind: "stablecoin", symbol: "USDC", network: "solana" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1e30", asset: { kind: "stablecoin", symbol: "USDC", network: "base" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "340282366920938463463374607431768211456", asset: { kind: "stablecoin", symbol: "USDC" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "01", asset: { kind: "stablecoin", symbol: "USDC", network: "base" } }, funding: { state: "pledged" } } }))).toBeUndefined();
});
