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

it(`reads a project where the project slopbot submission fee enabled setting is a boolean still holds once more still holds once more again (spec/backend/submissionFeeSettings.md, "Submission fee settings are exact, bounded and off unless enabled with a valid amount")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "2000000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: false } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { wantedIssues: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project slopbot submission fee enabled setting is a boolean still holds once more still holds once more again does not hold (spec/backend/submissionFeeSettings.md, "Submission fee settings are exact, bounded and off unless enabled with a valid amount")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: "yes" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: 1 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: "on" } }))).toBeUndefined();
});
