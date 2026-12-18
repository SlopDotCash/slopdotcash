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

it('reads a project where the pledged review budget commits no amount still holds once more still holds once more still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "0", fundingState: "pledged", monthlyCapDisplay: "$10" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "500", fundingState: "committed", monthlyCapDisplay: "$10" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the pledged review budget commits no amount still holds once more still holds once more still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "500", fundingState: "pledged", monthlyCapDisplay: "$10" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "1", fundingState: "pledged", monthlyCapDisplay: "$10" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "00", fundingState: "pledged", monthlyCapDisplay: "$10" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "-5", fundingState: "committed", monthlyCapDisplay: "$10" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", reviewBudget: { committedMinor: "abc", fundingState: "committed", monthlyCapDisplay: "$10" } } }))).toBeUndefined();
});
