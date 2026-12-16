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

it('reads a project where a project funding policy is direct noncustodial with its own records path and disclosure (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ funding: { mode: "direct-noncustodial", recordsPath: "funding/demo", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", addresses: [] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where a project funding policy is direct noncustodial with its own records path and disclosure does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ funding: { mode: "custodial", recordsPath: "funding/demo", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", addresses: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { mode: "direct-noncustodial", recordsPath: "funding/other", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", addresses: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { mode: "direct-noncustodial", recordsPath: "funding/demo", disclosure: "Funds are held by Slop.", addresses: [] } }))).toBeUndefined();
});
