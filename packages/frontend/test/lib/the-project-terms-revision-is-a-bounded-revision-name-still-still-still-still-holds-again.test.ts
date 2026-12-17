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

it(`reads a project where the project terms revision is a bounded revision name still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { revision: "2026-12" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { revision: "d".repeat(80) } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: {} }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project terms revision is a bounded revision name still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { revision: "" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { revision: "D".repeat(81) } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { revision: "-demo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { revision: "Demo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { revision: "de mo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { revision: "d".repeat(81) } }))).toBeUndefined();
});
