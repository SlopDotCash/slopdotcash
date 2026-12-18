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

it('reads a project where the security bounty capacity awards count runs from one to one thousand or is unbounded still holds once more still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 1 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 1000 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the security bounty capacity awards count runs from one to one thousand or is unbounded still holds once more still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 0 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 1001 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, capacity: { closesAt: null, awards: 1.5 } } }))).toBeUndefined();
});
