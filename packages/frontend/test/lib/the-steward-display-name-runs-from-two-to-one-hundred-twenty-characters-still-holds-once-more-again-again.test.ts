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

it('reads a project where the steward display name runs from two to one hundred twenty characters still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "De", github: { profileUrl: "https://github.com/demo" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "D".repeat(120), github: { profileUrl: "https://github.com/demo" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "\u{1F600}".repeat(61), github: { profileUrl: "https://github.com/demo" } } }))).toBeDefined();
});

it('refuses a project where the steward display name runs from two to one hundred twenty characters still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "D", github: { profileUrl: "https://github.com/demo" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "D".repeat(121), github: { profileUrl: "https://github.com/demo" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "", github: { profileUrl: "https://github.com/demo" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "\u{1F600}", github: { profileUrl: "https://github.com/demo" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "\u{1F600}".repeat(121), github: { profileUrl: "https://github.com/demo" } } }))).toBeUndefined();
});
