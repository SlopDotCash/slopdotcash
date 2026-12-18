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

it(`reads a project where the assignment instrument url is an allowed https url still still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://example.com/assignment.pdf" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { assignment: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the assignment instrument url is an allowed https url still still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "http://example.com/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://user:secret@example.com/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://example.com/assignment.pdf#page" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://.example.com/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://exa_mple.com/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://-example.com/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://[::1]/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://[fe80::1]/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://127.0.0.1/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://10.0.0.5/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://localhost/assignment.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { instrumentUrl: "https://intranet/assignment.pdf" } } }))).toBeUndefined();
});
