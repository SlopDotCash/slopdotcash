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

it(`reads a project where the project repositories list runs from one to twenty entries still holds once more again still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ repositories: Array.from({ length: 20 }, (_, index) => ({ id: `demo/repo-${index}` })) }))).toBeDefined();
});

it(`refuses a project where the project repositories list runs from one to twenty entries still holds once more again still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ repositories: [] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: Array.from({ length: 21 }, (_, index) => ({ id: `demo/repo-${index}` })) }))).toBeUndefined();
});
