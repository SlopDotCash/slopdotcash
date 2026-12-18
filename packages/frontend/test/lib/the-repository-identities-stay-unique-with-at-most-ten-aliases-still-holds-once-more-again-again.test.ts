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

it('reads a project where the repository identities stay unique with at most ten aliases still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["demo/old-demo", "acme/demo"] }] }))).toBeDefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["demo/old-0", "demo/old-1", "demo/old-2", "demo/old-3", "demo/old-4", "demo/old-5", "demo/old-6", "demo/old-7", "demo/old-8", "demo/old-9"] }] }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["demo/old-demo"] }, { id: "acme/demo", aliases: ["acme/old-demo"] }] }))).toBeDefined();
});

it('refuses a project where the repository identities stay unique with at most ten aliases still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["demo/old-0", "demo/old-1", "demo/old-2", "demo/old-3", "demo/old-4", "demo/old-5", "demo/old-6", "demo/old-7", "demo/old-8", "demo/old-9", "demo/old-10"] }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["Demo/Demo"] }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["demo/old-demo", "DEMO/OLD-DEMO"] }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: "Demo/Demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["acme/demo"] }, { id: "acme/demo" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: ["shared/old"] }, { id: "acme/demo", aliases: ["SHARED/OLD"] }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "" }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo", aliases: [" demo/demo "] }] }))).toBeUndefined();
  expect(projectOf(projectOfFields({ repositories: [{ id: "demo/demo" }, { id: " demo/demo " }] }))).toBeUndefined();
});
