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

it('reads a project where the project slopbot catch-up history lists exact utc start times in chronological order still still still still still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-01T00:00:00.000Z" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-01T00:00:00.000Z" }, { startedAt: "2026-12-10T00:00:00.000Z" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: {} }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project slopbot catch-up history lists exact utc start times in chronological order still still still still still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-10T00:00:00.000Z" }, { startedAt: "2026-12-01T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-01T00:00:00.000Z" }, { startedAt: "2026-12-01T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-02-30T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-01" }] } }))).toBeUndefined();
});
