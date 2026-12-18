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

it('reads a project where the project X link is an X profile URL still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/demo_1" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/a" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project X link is an X profile URL still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "http://x.com/demo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://twitter.com/demo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/demo/status/1" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/demo?ref=1" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/demo#top" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/thishandleiswaytoolong" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/" } }))).toBeUndefined();
});
