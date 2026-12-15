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

it('reads a project where a project cycle cap list names unique chronological months (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-01", monthlyCapMinor: "100" }, { cycleId: "2026-02", monthlyCapMinor: "200" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields())).toBeDefined();
});

it('refuses a project where a project cycle cap list names unique chronological months does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-01", monthlyCapMinor: "100" }, { cycleId: "2026-01", monthlyCapMinor: "200" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-02", monthlyCapMinor: "100" }, { cycleId: "2026-01", monthlyCapMinor: "200" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-13", monthlyCapMinor: "100" }] } }))).toBeUndefined();
});
