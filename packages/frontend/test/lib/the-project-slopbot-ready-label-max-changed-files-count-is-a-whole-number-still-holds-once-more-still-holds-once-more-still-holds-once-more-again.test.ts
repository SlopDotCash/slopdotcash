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

it(`reads a project where the project slopbot ready label max changed files count is a whole number still holds once more still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: 1 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: 20 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: 300 } } }))).toBeDefined();
});

it(`refuses a project where the project slopbot ready label max changed files count is a whole number still holds once more still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: 1.5 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: "2" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: true } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: 0 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: -1 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedFiles: 301 } } }))).toBeUndefined();
});
