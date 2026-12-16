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

it('reads a project where an escrow effective cycle is a utc month (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ escrow: { effectiveCycle: "2026-12", deployments: [] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ escrow: { effectiveCycle: "2027-01", deployments: [] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where an escrow effective cycle is a utc month does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ escrow: { effectiveCycle: "2026-13", deployments: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { effectiveCycle: "2026-1", deployments: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { effectiveCycle: "2026-12-01T00:00:00.000Z", deployments: [] } }))).toBeUndefined();
});
