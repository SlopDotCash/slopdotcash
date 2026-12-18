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

it(`reads a project where the project slopbot catch-up history entries carry exactly their start time field still holds once more still holds once more again (spec/backend/backlogRule.md, "A catch-up pause keeps a project in rotation for at most fourteen days")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-01T00:00:00.000Z" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-01T00:00:00.000Z" }, { startedAt: "2026-12-15T00:00:00.000Z" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project slopbot catch-up history entries carry exactly their start time field still holds once more still holds once more again does not hold (spec/backend/backlogRule.md, "A catch-up pause keeps a project in rotation for at most fourteen days")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-01T00:00:00.000Z", endedAt: "2026-12-15T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{}] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: ["2026-12-01T00:00:00.000Z"] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: 42 }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "not-a-date" }] } }))).toBeUndefined();
});
