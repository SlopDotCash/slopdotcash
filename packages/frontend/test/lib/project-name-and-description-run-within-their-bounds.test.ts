import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project for testing",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it('reads a project where a project name and description run within their bounds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ name: "De" }))).toBeDefined();
  expect(projectOf(projectOfFields({ name: "D".repeat(80) }))).toBeDefined();
  expect(projectOf(projectOfFields({ description: "D".repeat(600) }))).toBeDefined();
});

it('refuses a project where a project name and description run within their bounds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ name: "D" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ name: "" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ name: "D".repeat(81) }))).toBeUndefined();
  expect(projectOf(projectOfFields({ description: "D".repeat(23) }))).toBeUndefined();
  expect(projectOf(projectOfFields({ description: "D".repeat(601) }))).toBeUndefined();
});
