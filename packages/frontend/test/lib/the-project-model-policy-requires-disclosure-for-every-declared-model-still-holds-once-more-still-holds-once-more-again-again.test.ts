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

it(`reads a project where the project model policy requires disclosure for every declared model still holds once more still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ modelPolicy: { mode: "open-declared", disclosureRequired: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project model policy requires disclosure for every declared model still holds once more still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ modelPolicy: { mode: "open-declared", disclosureRequired: false } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ modelPolicy: { mode: "closed", disclosureRequired: true } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ modelPolicy: { mode: "open-declared" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ modelPolicy: { mode: "open-declared", disclosureRequired: true, extra: 1 } }))).toBeUndefined();
});
