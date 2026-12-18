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

it(`reads a project where the receipt policy binding revisions are unique still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: "2026-01" }, { policyRevision: "2026-02" }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: "2026-01" }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the receipt policy binding revisions are unique still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: "2026-01" }, { policyRevision: "2026-01" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: "2026-01" }, { policyRevision: "2026-02" }, { policyRevision: "2026-01" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{}] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: "2026-01" }, { policyRevision: "2026-01 " }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: " 2026-01" }, { policyRevision: "2026-01" }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: "   " }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ policyRevision: "" }] } } }))).toBeUndefined();
});
