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

it(`reads a project where the authority proof url binds the repository commit and proof file or null (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ authority: { proof: { commitSha: "a".repeat(40), url: "https://github.com/demo/demo/blob/" + "a".repeat(40) + "/.github/slop-project.json" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { proof: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the authority proof url binds the repository commit and proof file or null does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ authority: { proof: { commitSha: "a".repeat(40), url: "https://github.com/other/other/blob/" + "a".repeat(40) + "/.github/slop-project.json" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: { commitSha: "a".repeat(40), url: "https://github.com/demo/demo/blob/main/.github/slop-project.json" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: { commitSha: "a".repeat(40), url: "https://github.com/demo/demo/blob/" + "a".repeat(40) + "/README.md" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: { url: "https://github.com/demo/demo/blob/" + "a".repeat(40) + "/.github/slop-project.json" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { proof: {} } }))).toBeUndefined();
});
