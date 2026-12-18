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

it(`reads a project where the project external opportunity link stays clean https without credentials or a fragment still holds once more still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "https://example.com/prize" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" } }))).toBeDefined();
});

it(`refuses a project where the project external opportunity link stays clean https without credentials or a fragment still holds once more still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "http://example.com/prize" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "https://user:pass@example.com/prize" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "https://example.com/prize#terms" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "https://example.com/" + "x".repeat(500) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "not a url" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "https://example.com/a b" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, externalOpportunity: { name: "Demo Prize", advertisedAmountDisplay: "$10,000", url: "https://example.com\\prize" } } }))).toBeUndefined();
});
