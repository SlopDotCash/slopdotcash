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

it(`reads a project where the project issues link is a clean https url still holds once more still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project issues link is a clean https url still holds once more still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "http://github.com/demo/demo/issues" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://user:pass@github.com/demo/demo/issues" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues#top" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: 42 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues " } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo\t/issues" } }))).toBeUndefined();
});
