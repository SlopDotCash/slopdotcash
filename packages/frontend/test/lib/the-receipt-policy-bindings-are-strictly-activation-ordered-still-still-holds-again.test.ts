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

it(`reads a project where the receipt policy bindings are strictly activation ordered still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "2026-01-01T00:00:00.000Z" }, { activatedAt: "2026-02-01T00:00:00.000Z" }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the receipt policy bindings are strictly activation ordered still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "2026-02-01T00:00:00.000Z" }, { activatedAt: "2026-01-01T00:00:00.000Z" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "2026-01-01T00:00:00.000Z" }, { activatedAt: "2026-01-01T00:00:00.000Z" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{}] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "not-a-time" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "2026-01-01" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "01/01/2026" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "2026-01-01T00:00:00Z" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "2026-01-01T00:00:00.000+00:00" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ activatedAt: "2026-01-01T00:00:00.000Z" }, { activatedAt: "2026-02-01" }] } } }))).toBeUndefined();
});
