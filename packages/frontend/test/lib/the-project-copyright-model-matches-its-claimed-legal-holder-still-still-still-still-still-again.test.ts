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

it('reads a project where the project copyright model matches its claimed legal holder still still still still still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "Demo Labs Inc" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "contributor-retained", claimedLegalHolder: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "mixed", claimedLegalHolder: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: {} }))).toBeDefined();
});

it('refuses a project where the project copyright model matches its claimed legal holder still still still still still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "contributor-retained", claimedLegalHolder: "Demo Labs Inc" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "unknown", claimedLegalHolder: "Demo Labs Inc" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "public-domain", claimedLegalHolder: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: " " } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "\t" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "x".repeat(241) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "\u200B" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "\u2060" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { model: "sponsor-owned", claimedLegalHolder: "\u200B \u200B" } } }))).toBeUndefined();
});
