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

it(`reads a project where the inbound terms name a bounded acceptance and version still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "Signed CLA", version: "1" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "D".repeat(240), version: "D".repeat(80) } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: null, version: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the inbound terms name a bounded acceptance and version still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "D".repeat(241), version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "Signed CLA", version: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "Signed CLA", version: "D".repeat(81) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "   ", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { acceptance: "Signed CLA", version: "   " } } }))).toBeUndefined();
});
