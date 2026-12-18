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

it(`reads a project where the assignment inbound terms carry a signed assignment still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" }, assignment: { assignee: "Demo Labs" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "license" }, assignment: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: null }))).toBeDefined();
});

it(`refuses a project where the assignment inbound terms carry a signed assignment still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" }, assignment: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: "assignment" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" }, assignment: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" }, assignment: { assignee: "   " } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: "assignment", assignment: null } }))).toBeUndefined();
});
