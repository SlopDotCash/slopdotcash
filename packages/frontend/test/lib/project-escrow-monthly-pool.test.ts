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
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500" },
  ...fields,
});

it('reads a project where a project escrow accompanies a monthly-pool reward (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "base-mainnet", vault: "0xvault" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields())).toBeDefined();
});

it('refuses a project where a project escrow accompanies a monthly-pool reward does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, escrow: { deployments: [{ network: "base-mainnet", vault: "0xvault" }] } }))).toBeUndefined();
});
