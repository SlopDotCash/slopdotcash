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

it('reads a project where the review budget payment mode is enabled only on an enabled pool still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, paymentMode: "enabled", reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, paymentMode: "disabled", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$0.50", paymentMode: "disabled" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the review budget payment mode is enabled only on an enabled pool still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, paymentMode: "disabled", reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, paymentMode: "enabled", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$0.50", paymentMode: "enabled" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, paymentMode: "enabled", reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "on" } } }))).toBeUndefined();
});
