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

it(`reads a project where the nonempty maintainer share history stays chronological whole basis points on a monthly pool still holds once more still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, maintainerShareHistory: [{ basisPoints: 0, throughCycle: "2026-01" }, { basisPoints: 3000, throughCycle: "2026-12" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" } }))).toBeDefined();
});

it(`refuses a project where the nonempty maintainer share history stays chronological whole basis points on a monthly pool still holds once more still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, maintainerShareHistory: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, maintainerShareHistory: [{ basisPoints: 3001, throughCycle: "2026-01" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, maintainerShareHistory: [{ basisPoints: -1, throughCycle: "2026-01" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, maintainerShareHistory: [{ basisPoints: 1.5, throughCycle: "2026-01" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, maintainerShareHistory: [{ basisPoints: 100, throughCycle: "2026-13" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, maintainerShareHistory: [{ basisPoints: 100, throughCycle: "2026-12" }, { basisPoints: 200, throughCycle: "2026-12" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, maintainerShareHistory: [{ basisPoints: 100, throughCycle: "2026-01" }] } }))).toBeUndefined();
});
