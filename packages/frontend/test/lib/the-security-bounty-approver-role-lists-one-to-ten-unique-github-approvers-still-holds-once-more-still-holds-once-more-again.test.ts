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

it('reads a project where the security bounty approver role lists one to ten unique github approvers still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, approvers: { technical: [{ githubId: "1", githubLogin: "hubot" }], financial: [{ githubId: "2", githubLogin: "monalisa" }], dispute: [{ githubId: "3", githubLogin: "defunkt" }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the security bounty approver role lists one to ten unique github approvers still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, approvers: { technical: [], financial: [{ githubId: "2", githubLogin: "monalisa" }], dispute: [{ githubId: "3", githubLogin: "defunkt" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, approvers: { technical: [{ githubId: "1", githubLogin: "hubot" }, { githubId: "1", githubLogin: "monalisa" }], financial: [{ githubId: "2", githubLogin: "monalisa" }], dispute: [{ githubId: "3", githubLogin: "defunkt" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, approvers: { technical: [{ githubId: "1", githubLogin: "hubot" }, { githubId: "2", githubLogin: "hubot" }, { githubId: "3", githubLogin: "hubot" }, { githubId: "4", githubLogin: "hubot" }, { githubId: "5", githubLogin: "hubot" }, { githubId: "6", githubLogin: "hubot" }, { githubId: "7", githubLogin: "hubot" }, { githubId: "8", githubLogin: "hubot" }, { githubId: "9", githubLogin: "hubot" }, { githubId: "10", githubLogin: "hubot" }, { githubId: "11", githubLogin: "hubot" }], financial: [{ githubId: "2", githubLogin: "monalisa" }], dispute: [{ githubId: "3", githubLogin: "defunkt" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, approvers: { technical: [{ githubId: "0", githubLogin: "hubot" }], financial: [{ githubId: "2", githubLogin: "monalisa" }], dispute: [{ githubId: "3", githubLogin: "defunkt" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, approvers: { technical: [{ githubId: "1", githubLogin: "-hubot" }], financial: [{ githubId: "2", githubLogin: "monalisa" }], dispute: [{ githubId: "3", githubLogin: "defunkt" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "pledged" }, approvers: { technical: [{ githubId: "1", githubLogin: "hubot" }, { githubId: "2", githubLogin: "Hubot" }], financial: [{ githubId: "2", githubLogin: "monalisa" }], dispute: [{ githubId: "3", githubLogin: "defunkt" }] } } }))).toBeUndefined();
});
