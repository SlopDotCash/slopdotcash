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

it(`reads a project where the security bounty asset chain identity matches its network still still still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "base", chainId: "8453", cluster: null } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "solana", chainId: null, cluster: "mainnet-beta" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "ethereum", chainId: "1", cluster: null } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDG", network: "robinhood", chainId: "4663", cluster: null } }, funding: { state: "pledged" } } }))).toBeDefined();
});

it(`refuses a project where the security bounty asset chain identity matches its network still still still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "base", chainId: "1", cluster: null } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "solana", chainId: "8453", cluster: null } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", network: "robinhood", chainId: "4663", cluster: "mainnet-beta" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", chainId: "1", cluster: "mainnet-beta" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC", chainId: "8453" } }, funding: { state: "pledged" } } }))).toBeUndefined();
});
