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

it(`reads a project where the external prize rules capture pairs its digest time and version still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: "a".repeat(64), rulesCapturedAt: "2026-01-01T00:00:00.000Z", version: "1" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: null, rulesCapturedAt: null, version: "unknown" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the external prize rules capture pairs its digest time and version still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: "a".repeat(64), rulesCapturedAt: null, version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: null, rulesCapturedAt: "2026-01-01T00:00:00.000Z", version: "unknown" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: null, rulesCapturedAt: null, version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: "a".repeat(64), rulesCapturedAt: "2026-01-01", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: "a".repeat(64), rulesCapturedAt: "2026-02-30T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: "x", rulesCapturedAt: "2026-01-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: "A".repeat(64), rulesCapturedAt: "2026-01-01T00:00:00.000Z", version: "1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesSha256: "a".repeat(64), rulesCapturedAt: "2026-01-01T00:00:00.000Z", version: "unknown" } } }))).toBeUndefined();
});
