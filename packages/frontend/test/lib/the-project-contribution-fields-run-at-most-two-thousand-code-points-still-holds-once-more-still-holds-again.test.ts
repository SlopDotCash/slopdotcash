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

it(`reads a project where the project contribution fields run at most two thousand code points still holds once more still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ contribution: { approvedScope: "scope text" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ contribution: null }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ contribution: { approvedScope: "\u{1F600}".repeat(2000) } }))).toBeDefined();
});

it(`refuses a project where the project contribution fields run at most two thousand code points still holds once more still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ contribution: { approvedScope: "x".repeat(2001) } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ contribution: { approvedScope: 42 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ contribution: { approvedScope: "\uD800scope text" } }))).toBeUndefined();
});
