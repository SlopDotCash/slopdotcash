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

it(`reads a project where the receipt policy state is a known receipt state still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "pending-authority-activation" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the receipt policy state is a known receipt state still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "paused" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "Active" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: {} } }))).toBeUndefined();
});
