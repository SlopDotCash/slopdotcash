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

it('reads a project where the reward fee names the rate of its rail still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", feeBasisPoints: 100 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", feeBasisPoints: 200 }, escrow: { deployments: [{ network: "base-mainnet", vault: "0x1111111111111111111111111111111111111111" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, feeBasisPoints: 1000 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, feeBasisPoints: 100 } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", feeBasisPoints: 200 }, escrow: { deployments: [] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, feeBasisPoints: 1000 }, escrow: { deployments: [{ network: "base-mainnet", vault: "0x1111111111111111111111111111111111111111" }] } }))).toBeDefined();
});

it('refuses a project where the reward fee names the rate of its rail still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", feeBasisPoints: 200 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", feeBasisPoints: 100 }, escrow: { deployments: [{ network: "base-mainnet", vault: "0x1111111111111111111111111111111111111111" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", feeBasisPoints: 0 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, feeBasisPoints: 200 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, feeBasisPoints: 100.5 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", feeBasisPoints: 100 }, escrow: { deployments: [] } }))).toBeUndefined();
});
