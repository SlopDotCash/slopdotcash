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

it(`reads a project where the project slopbot catch-up until is an exact utc timestamp still holds once more still holds once more again (spec/backend/backlogRule.md, "A catch-up pause keeps a project in rotation for at most fourteen days")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: "2026-12-31T00:00:00.000Z" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { wantedIssues: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project slopbot catch-up until is an exact utc timestamp still holds once more still holds once more again does not hold (spec/backend/backlogRule.md, "A catch-up pause keeps a project in rotation for at most fourteen days")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: "2026-12-31" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: "2026-12-31T00:00:00Z" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: "2026-02-31T00:00:00.000Z" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: 1767139200000 } }))).toBeUndefined();
});
