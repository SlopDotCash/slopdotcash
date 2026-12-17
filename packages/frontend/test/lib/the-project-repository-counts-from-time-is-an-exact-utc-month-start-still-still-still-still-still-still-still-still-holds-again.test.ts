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

it('reads a project where the project repository counts-from time is an exact utc month start still still still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_1", countsFrom: "2026-12-01T00:00:00.000Z" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_1", countsFrom: "2027-02-01T00:00:00.000Z" }] }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project repository counts-from time is an exact utc month start still still still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_1", countsFrom: "2026-13-01T00:00:00.000Z" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_1", countsFrom: "2026-12-02T00:00:00.000Z" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_1", countsFrom: "2026-12-01T00:00:00Z" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "demo/other", githubId: "123", nodeId: "R_1", countsFrom: "2026-12-01" }] }))).toBeUndefined();
});
