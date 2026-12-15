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

it('reads a project where an enabled review budget payment requires an enabled pool payment (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" }, paymentMode: "enabled" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "disabled" }, paymentMode: "disabled" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50" } } }))).toBeDefined();
});

it('refuses a project where an enabled review budget payment requires an enabled pool payment does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" }, paymentMode: "disabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" }, paymentMode: "enabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "on" }, paymentMode: "enabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, reviewBudget: { committedMinor: "500000", fundingState: "committed", monthlyCapDisplay: "$0.50", paymentMode: "enabled" }, paymentMode: "on" } }))).toBeUndefined();
});
