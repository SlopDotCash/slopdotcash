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

it(`reads a project where the authority proof verified time is an exact utc timestamp or null (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ authority: { proof: { verifiedAt: "2026-01-01T00:00:00.000Z" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { proof: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the authority proof verified time is an exact utc timestamp or null does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ authority: { proof: { verifiedAt: "2026-01-01" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: { verifiedAt: "2026-01-01T00:00:00Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: { verifiedAt: "2026-01-01T00:00:00.000+00:00" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: { verifiedAt: "2026-02-30T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: { verifiedAt: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: {} } }))).toBeUndefined();
});
