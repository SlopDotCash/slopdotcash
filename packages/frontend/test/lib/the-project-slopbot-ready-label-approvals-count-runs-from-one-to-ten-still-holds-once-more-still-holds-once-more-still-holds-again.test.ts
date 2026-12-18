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

it(`reads a project where the project slopbot ready label approvals count runs from one to ten still holds once more still holds once more still holds (spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { approvals: 1 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { approvals: 10 } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project slopbot ready label approvals count runs from one to ten still holds once more still holds once more still holds does not hold (spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { approvals: 0 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { approvals: 11 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { approvals: -1 } } }))).toBeUndefined();
});
