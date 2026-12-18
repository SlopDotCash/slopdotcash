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

it(`reads a project where the security bounty amount currency names its asset or a legacy currency still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", currency: "USDC", asset: { kind: "stablecoin", symbol: "USDC" } }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 2, grossMinor: "1000000", currency: "USD" }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the security bounty amount currency names its asset or a legacy currency still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", currency: "USD", asset: { kind: "stablecoin", symbol: "USDC" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", currency: "EUR" }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 18, grossMinor: "1000000", currency: "USDC", asset: { kind: "native", symbol: "ETH" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", currency: "", asset: { kind: "token", symbol: "" } }, funding: { state: "pledged" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000", currency: " ", asset: { kind: "token", symbol: " " } }, funding: { state: "pledged" } } }))).toBeUndefined();
});
