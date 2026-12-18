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

it('reads a project where the project issues link is an allowed HTTPS URL still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://example.com/issues?state=open" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project issues link is an allowed HTTPS URL still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "http://github.com/demo/demo/issues" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues#top" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://user@example.com/issues" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://example.com/" + "x".repeat(490) } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues#" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://git\thub.com/demo/demo/issues" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/iss\nues" } }))).toBeUndefined();
});
