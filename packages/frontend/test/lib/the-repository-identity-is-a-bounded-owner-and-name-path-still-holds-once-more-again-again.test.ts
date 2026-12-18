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

it('reads a project where the repository identity is a bounded owner and name path still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo-org/demo_repo.js", aliases: ["acme/old-demo"] }] }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: `${"a".repeat(39)}/${"x".repeat(100)}` }] }))).toBeDefined();
});

it('refuses a project where the repository identity is a bounded owner and name path still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo/extra" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "../demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/.." }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["demo demo"] }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: `demo/${"x".repeat(200)}` }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: `${"a".repeat(40)}/demo` }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: `demo/${"x".repeat(101)}` }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "my.org/demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: ".../demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/..." }] }))).toBeUndefined();
});
