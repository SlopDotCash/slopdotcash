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

it(`reads a project where the external opportunity carries its name and advertised amount still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "https://example.com/prize" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the external opportunity carries its name and advertised amount still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { advertisedAmountDisplay: "$10,000", url: "https://example.com/prize" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo Prize", url: "https://example.com/prize" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "", advertisedAmountDisplay: "$10,000" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "  " } } }))).toBeUndefined();
});
