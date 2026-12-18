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

it(`reads a project where the project slopbot ready label max changed lines count is a whole number still holds once more still holds once more still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: 1 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: 20 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: {} }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: {} } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { enabled: true, maxChangedLines: 1 } } }))).toBeDefined();
});

it(`refuses a project where the project slopbot ready label max changed lines count is a whole number still holds once more still holds once more still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: 1.5 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: "2" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: true } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: 0 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: -1 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: Number.NaN } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { maxChangedLines: Number.POSITIVE_INFINITY } } }))).toBeUndefined();
});
