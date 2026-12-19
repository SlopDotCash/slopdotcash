import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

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

it(`reads a project where the cycle caps sit on a monthly pool still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000000" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(fundingProjectOf({ id: "demo", slug: "demo", reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "400000000" }] } })).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, cycleCaps: [] } }))).toBeDefined();
  expect(fundingProjectOf({ id: "demo", slug: "demo", reward: { kind: "external-prize-share", monthlyCapMinor: "0", cycleCaps: [] } })).toBeDefined();
});

it(`refuses a project where the cycle caps sit on a monthly pool still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000000" }] } }))).toBeUndefined();
  expect(fundingProjectOf({ id: "demo", slug: "demo", reward: { kind: "external-prize-share", monthlyCapMinor: "0", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000000" }] } })).toBeUndefined();
});
