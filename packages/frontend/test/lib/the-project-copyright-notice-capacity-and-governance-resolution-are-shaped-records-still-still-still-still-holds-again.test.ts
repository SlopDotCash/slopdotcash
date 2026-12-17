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

it('reads a project where the project copyright notice capacity and governance resolution are shaped records still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: "Copyright Demo Labs", legalCapacity: { entityId: "ent-1", jurisdiction: "ID", legalName: "Demo Labs" }, governanceResolution: { fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", url: "https://example.com/resolution", version: "1" } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: null, legalCapacity: null, governanceResolution: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project copyright notice capacity and governance resolution are shaped records still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: "x".repeat(501), legalCapacity: null, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: "", legalCapacity: null, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: null, legalCapacity: { entityId: "", jurisdiction: "ID", legalName: "Demo Labs" }, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: null, legalCapacity: { entityId: "ent-1", jurisdiction: "ID" }, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: null, legalCapacity: null, governanceResolution: { fileSha256: "abc", url: "https://example.com/resolution", version: "1" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: null, legalCapacity: null, governanceResolution: { fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", url: "http://example.com/resolution", version: "1" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { copyright: { notice: null, legalCapacity: null, governanceResolution: { fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", url: "https://example.com/resolution", version: "x".repeat(81) } } } }))).toBeUndefined();
});
