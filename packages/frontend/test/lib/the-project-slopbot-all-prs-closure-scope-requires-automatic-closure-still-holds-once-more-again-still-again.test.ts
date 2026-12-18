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

it(`reads a project where the project slopbot all prs closure scope requires automatic closure still holds once more again still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "all_prs", automaticClosure: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "slop_only" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: {} }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "slop_only", automaticClosure: false } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { wantedIssues: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { automaticClosure: false, wantedIssues: true } }))).toBeDefined();
});

it(`refuses a project where the project slopbot all prs closure scope requires automatic closure still holds once more again still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "all_prs" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "all_prs", automaticClosure: false } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "everything", automaticClosure: true } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "slop_only", automaticClosure: "yes" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "all_prs", automaticClosure: "yes" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "ALL_PRS", automaticClosure: true } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: null }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: [] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { automaticClosure: 1 } }))).toBeUndefined();
});
