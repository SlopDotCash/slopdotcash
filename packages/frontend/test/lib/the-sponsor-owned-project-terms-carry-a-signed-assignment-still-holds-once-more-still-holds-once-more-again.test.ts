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

it(`reads a project where the sponsor owned project terms carry a signed assignment still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "Demo Labs" }, assignment: { assignee: "Demo Labs", fileSha256: "a".repeat(64), instrumentUrl: "https://example.com/instrument", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "contributor-retained" }, assignment: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: null }))).toBeDefined();
});

it(`refuses a project where the sponsor owned project terms carry a signed assignment still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned" }, assignment: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: "sponsor-owned" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned" }, assignment: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "Demo Labs" }, assignment: { assignee: "Demo Labs", signedAt: "not-a-date", instrumentUrl: "not a url", fileSha256: "x", version: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: "sponsor-owned" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "Demo Labs" }, assignment: { assignee: "Demo Labs", fileSha256: "a".repeat(64), instrumentUrl: "https://user:pass@example.com/instrument", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "Demo Labs" }, assignment: { assignee: "Demo Labs", fileSha256: "a".repeat(64), instrumentUrl: "https://example.com/instrument#frag", signedAt: "2026-12-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
});
