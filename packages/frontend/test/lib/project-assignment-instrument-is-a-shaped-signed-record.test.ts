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

it('reads a project where a project assignment instrument is a shaped signed record (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: "Demo Labs", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", instrumentUrl: "https://example.com/assignment", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { assignment: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where a project assignment instrument is a shaped signed record does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: " ", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", instrumentUrl: "https://example.com/assignment", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: "Demo Labs", fileSha256: "abc", instrumentUrl: "https://example.com/assignment", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: "Demo Labs", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", instrumentUrl: "http://example.com/assignment", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: "Demo Labs", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", instrumentUrl: "https://exam_ple.com/assignment", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: "Demo Labs", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", instrumentUrl: "https://example.com/assignment", signedAt: "2026-12-01", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: "Demo Labs", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", instrumentUrl: "https://example.com/assignment", signedAt: "2026-12-01T00:00:00.000Z", version: "x".repeat(81) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { assignment: { assignee: "Demo Labs" } } }))).toBeUndefined();
});
