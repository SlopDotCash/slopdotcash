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

it(`reads a project where the project steward github login is a bounded github login still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "demo" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "a-b" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project steward github login is a bounded github login still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "-demo" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "demo-" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "de mo" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", login: "a--b" } } }))).toBeUndefined();
});
