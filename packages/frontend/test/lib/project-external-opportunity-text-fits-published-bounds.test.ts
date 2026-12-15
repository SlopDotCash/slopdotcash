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

it('reads a project where a project external opportunity text fits its published bounds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "x".repeat(160) + " ", advertisedAmountDisplay: " $10,000 " } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" } }))).toBeDefined();
});

it('refuses a project where a project external opportunity text fits its published bounds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "", advertisedAmountDisplay: "$10,000" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "x".repeat(161), advertisedAmountDisplay: "$10,000" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "x".repeat(81) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "   ", advertisedAmountDisplay: "$10,000" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: " " } } }))).toBeUndefined();
});
