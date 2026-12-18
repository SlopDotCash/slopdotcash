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

it(`reads a project where the sponsor owned dao project names its legal capacity and governance resolution still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: "demo-1" }, governanceResolution: { version: "1" } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "organization", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: null, governanceResolution: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "contributor-retained", legalCapacity: null, governanceResolution: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "DAO", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "Sponsor-Owned", legalCapacity: { entityId: "demo-1" }, governanceResolution: { version: "1" } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: " demo-1 " }, governanceResolution: { version: " 1 " } } } }))).toBeDefined();
});

it(`refuses a project where the sponsor owned dao project names its legal capacity and governance resolution still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: null, governanceResolution: { version: "1" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: "demo-1" }, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: null, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: {}, governanceResolution: { version: "1" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: "demo-1" }, governanceResolution: {} } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: "" }, governanceResolution: { version: "1" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: "demo-1" }, governanceResolution: { version: "" } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "DAO", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "Sponsor-Owned", legalCapacity: null, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao ", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: " sponsor-owned ", legalCapacity: null, governanceResolution: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: " " }, governanceResolution: { version: " " } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", kind: "dao", github: { profileUrl: "https://github.com/demo" } }, terms: { copyright: { model: "sponsor-owned", legalCapacity: { entityId: "demo-1" }, governanceResolution: { version: "  " } } } }))).toBeUndefined();
});
