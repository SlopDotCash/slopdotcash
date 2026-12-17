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

it('reads a project where the project slopbot settings name at least one setting still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { seasons: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { automaticClosure: false } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: 10 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project slopbot settings name at least one setting still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: {} }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { unknownSetting: true } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { seasons: "yes" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: "ten" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "everything" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: null } }))).toBeUndefined();
});
