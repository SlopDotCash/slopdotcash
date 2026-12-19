// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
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

const withoutListingTier = (status: string) => {
  const { listingTier: _listingTier, ...rest } = projectOfFields({ status });
  return rest;
};

it("reads a retired project that stays paused, and a project with no listing tier that stays paused", () => {
  expect(projectOf(projectOfFields({ listingTier: "retired", status: "paused" }))).toBeDefined();
  expect(projectOf(withoutListingTier("paused"))).toBeDefined();
  expect(projectOf(projectOfFields({ listingTier: "featured", status: "active" }))).toBeDefined();
  expect(projectOf(projectOfFields({ listingTier: "community", status: "paused" }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it("refuses a retired project that is active, and a project with no listing tier that is active", () => {
  expect(projectOf(projectOfFields({ listingTier: "retired", status: "active" }))).toBeUndefined();
  expect(projectOf(withoutListingTier("active"))).toBeUndefined();
});
