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

it(`reads a project where the external prize rules url is an allowed https url still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "https://example.com/rules.pdf" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the external prize rules url is an allowed https url still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "http://example.com/rules.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "https://user:secret@example.com/rules.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "https://example.com/rules.pdf#page" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "https://.example.com/rules.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "https://example.com/my rules.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "https://exam ple.com/rules.pdf" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: { rulesUrl: "https://example.com\\rules.pdf" } } }))).toBeUndefined();
});
