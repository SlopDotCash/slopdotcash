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

it(`reads a project where the legal capacity names bounded entity jurisdiction and legal name still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { legalCapacity: { entityId: "demo-1", jurisdiction: "ID", legalName: "Demo Labs" } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { legalCapacity: { entityId: "D".repeat(240), jurisdiction: "ID", legalName: "Demo Labs" } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { legalCapacity: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the legal capacity names bounded entity jurisdiction and legal name still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { legalCapacity: { entityId: "", jurisdiction: "ID", legalName: "Demo Labs" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { legalCapacity: { entityId: "demo-1", jurisdiction: "D".repeat(241), legalName: "Demo Labs" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { legalCapacity: { entityId: "demo-1", jurisdiction: "ID", legalName: "" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { legalCapacity: { entityId: "   ", jurisdiction: "ID", legalName: "Demo Labs" } } } }))).toBeUndefined();
});
