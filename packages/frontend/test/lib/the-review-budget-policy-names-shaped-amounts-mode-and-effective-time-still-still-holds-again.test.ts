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

it('reads a project where the review budget policy names shaped amounts mode and effective time still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the review budget policy names shaped amounts mode and effective time still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "00", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "0100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-13-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "auto", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "x".repeat(81), monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: " ", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "\u200b", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "rollover-without-cap-increase" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "not-applicable" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$100", monthlyCapMinor: "100000000", effectiveAt: "2027-01-01T00:00:00.000Z", paymentMode: "disabled", unusedFunds: "burn" } } }))).toBeUndefined();
});
