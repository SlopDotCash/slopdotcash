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

it(`reads a project where the copyright model is a known ownership model still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "contributor-retained" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "mixed" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "unknown" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the copyright model is a known ownership model still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "public-domain" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "Sponsor-Owned" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: {} } }))).toBeUndefined();
});
