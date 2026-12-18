import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project for testing purposes",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it(`reads a project where the project repository integration branch is a shaped branch name still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: "develop" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: "feature/demo-1" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project repository integration branch is a shaped branch name still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: "HEAD" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: "-bad" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: "a..b" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: "a//b" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: "x.lock" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", integrationBranch: 42 }] }))).toBeUndefined();
});
