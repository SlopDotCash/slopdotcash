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

it('reads a project where project terms that require a signed assignment carry its instrument (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "license" }, copyright: { model: "contributor-retained", legalCapacity: null, governanceResolution: null }, assignment: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" }, copyright: { model: "sponsor-owned", legalCapacity: null, governanceResolution: null }, assignment: {} } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, kind: "dao" }, terms: { inbound: { mode: "license" }, copyright: { model: "sponsor-owned", legalCapacity: {}, governanceResolution: {} }, assignment: {} } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where project terms that require a signed assignment carry its instrument does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" }, copyright: { model: "contributor-retained", legalCapacity: null, governanceResolution: null }, assignment: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "license" }, copyright: { model: "sponsor-owned", legalCapacity: null, governanceResolution: null }, assignment: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, kind: "dao" }, terms: { inbound: { mode: "license" }, copyright: { model: "sponsor-owned", legalCapacity: null, governanceResolution: {} }, assignment: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" }, kind: "dao" }, terms: { inbound: { mode: "license" }, copyright: { model: "sponsor-owned", legalCapacity: {}, governanceResolution: null }, assignment: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { mode: "assignment" }, copyright: { model: "contributor-retained", legalCapacity: null, governanceResolution: null }, assignment: "signed" } }))).toBeUndefined();
});
