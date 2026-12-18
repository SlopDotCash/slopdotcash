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

it(`reads a project where the unbounded security bounty capacity is funded after approval still still still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: null }, fundingPolicy: "after-approval" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 5 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null }, fundingPolicy: "after-approval" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the unbounded security bounty capacity is funded after approval still still still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: null }, fundingPolicy: "before-approval" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 0 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: -1 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 1.5 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "paused", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 1001 } } }))).toBeUndefined();
});
