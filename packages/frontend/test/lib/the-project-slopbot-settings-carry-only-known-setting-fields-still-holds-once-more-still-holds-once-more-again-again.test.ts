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

it(`reads a project where the project slopbot settings carry only known setting fields still holds once more still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { wantedIssues: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { automaticClosure: true, closureScope: "all_prs" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: 10, seasons: false } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project slopbot settings carry only known setting fields still holds once more still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { bogus: true } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { wantedIssues: true, extra: 1 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: [] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: "on" }))).toBeUndefined();
});
