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

it('reads a project where the project steward website is a nullable allowed HTTPS URL still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://example.com/about" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project steward website is a nullable allowed HTTPS URL still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "http://example.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://exam_ple.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://-example.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://example-.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://user:secret@example.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://example.com/#team" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: 42 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://[::1]/" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://[fe80::1]/" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://127.0.0.1/" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://192.168.1.1/" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://localhost/" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://intranet/" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, website: "https://printer.local/" } }))).toBeUndefined();
});
