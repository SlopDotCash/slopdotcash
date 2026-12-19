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

it(`reads a project where the governance resolution url is an allowed https url still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "https://example.com/resolution.pdf" } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the governance resolution url is an allowed https url still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "http://example.com/resolution.pdf" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "https://user:secret@example.com/resolution.pdf" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "https://example.com/resolution.pdf#page" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "https://.example.com/resolution.pdf" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: {} } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "https://example.com/" + "a".repeat(490) } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "https:///resolution.pdf" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { governanceResolution: { url: "https://exam ple.com/resolution.pdf" } } } }))).toBeUndefined();
});
