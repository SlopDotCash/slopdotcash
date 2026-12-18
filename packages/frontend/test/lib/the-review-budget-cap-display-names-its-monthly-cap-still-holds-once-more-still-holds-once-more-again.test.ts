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

it(`reads a project where the review budget cap display names its monthly cap still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", monthlyCapMinor: "500000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$500", monthlyCapMinor: "500000000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$1,000", monthlyCapMinor: "1000000000" } } }))).toBeDefined();
});

it(`refuses a project where the review budget cap display names its monthly cap still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$500", monthlyCapMinor: "500000" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", monthlyCapMinor: "500001" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$1000", monthlyCapMinor: "1000000000" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$500.00", monthlyCapMinor: "500000000" } } }))).toBeUndefined();
});
