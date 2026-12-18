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

it('reads a project where the added repositories do not repeat the authority repository identity still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "456", nodeId: "R_kgDOother" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_kgDOdemo" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo", githubId: "123", nodeId: "R_kgDOdemo" }, { id: "demo/other", githubId: "456", nodeId: "R_kgDOother" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the added repositories do not repeat the authority repository identity still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_kgDOother" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "456", nodeId: "R_kgDOdemo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: 123, repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "", repositoryNodeId: "" }, repositories: [{ id: "demo/demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "0", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "", nodeId: "R_kgDOother" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "not-a-number", nodeId: "R_kgDOother" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "456", nodeId: "" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "456", nodeId: "bad node!" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "0", nodeId: "R_kgDOother" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo", githubId: "999", nodeId: "R_kgDOdemo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123", repositoryNodeId: "R_kgDOdemo" }, repositories: [{ id: "demo/demo", githubId: "123", nodeId: "R_kgDOother" }] }))).toBeUndefined();
});
