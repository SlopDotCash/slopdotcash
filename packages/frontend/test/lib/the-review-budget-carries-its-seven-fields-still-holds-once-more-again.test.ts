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

it(`reads a project where the review budget carries its seven fields still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", effectiveAt: "2027-01-01T00:00:00.000Z", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the review budget carries its seven fields still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", effectiveAt: "2027-01-01T00:00:00.000Z", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", paymentMode: "disabled" } } }))).toBeUndefined();
});
