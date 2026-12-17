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

it(`reads a project where the repository license commit is a lowercase forty hex commit or null still still still still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { repositoryLicense: { commitSha: "a".repeat(40) } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { repositoryLicense: { commitSha: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the repository license commit is a lowercase forty hex commit or null still still still still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { repositoryLicense: { commitSha: "A".repeat(40) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { repositoryLicense: { commitSha: "a".repeat(39) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { repositoryLicense: { commitSha: "a".repeat(41) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { repositoryLicense: { commitSha: "g".repeat(40) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { repositoryLicense: { commitSha: "" } } }))).toBeUndefined();
});
