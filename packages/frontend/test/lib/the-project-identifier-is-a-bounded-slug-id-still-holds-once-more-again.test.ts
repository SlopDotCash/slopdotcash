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

it('reads a project where the project identifier is a bounded slug id still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ id: "demo" }))).toBeDefined();
  expect(projectOf(projectOfFields({ id: "a" }))).toBeDefined();
  expect(projectOf(projectOfFields({ id: "a".repeat(43) }))).toBeDefined();
  expect(projectOf(projectOfFields({ id: "demo-2" }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project identifier is a bounded slug id still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ id: "Demo" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ id: "-demo" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ id: "demo-" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ id: "demo_2" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ id: "a".repeat(44) }))).toBeUndefined();
  expect(projectOf(projectOfFields({ id: "" }))).toBeUndefined();
});
