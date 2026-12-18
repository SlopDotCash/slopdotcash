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

it(`reads a project where the project slopbot ready label setting carries exactly its five fields still holds once more still holds once more still holds (spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { enabled: true, approvals: 1, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: [] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { enabled: false, approvals: 10, maxChangedLines: 5000, maxChangedFiles: 300, protectedPaths: ["src/**"] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project slopbot ready label setting carries exactly its five fields still holds once more still holds once more still holds does not hold (spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { enabled: true, approvals: 1, maxChangedLines: 400, maxChangedFiles: 20 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { enabled: true, approvals: 1, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: [], extra: true } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: "on" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { "approvals,enabled,maxChangedFiles,maxChangedLines,protectedPaths": true } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { "approvals,enabled": 1, "maxChangedFiles,maxChangedLines,protectedPaths": 2 } } }))).toBeUndefined();
});
