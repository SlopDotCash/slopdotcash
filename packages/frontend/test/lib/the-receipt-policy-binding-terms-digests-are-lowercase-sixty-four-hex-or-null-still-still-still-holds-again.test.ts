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

it(`reads a project where the receipt policy binding terms digests are lowercase sixty four hex or null still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ inboundTermsSha256: "a".repeat(64), prizeRulesSha256: "a".repeat(64) }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ inboundTermsSha256: null, prizeRulesSha256: null }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the receipt policy binding terms digests are lowercase sixty four hex or null still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ inboundTermsSha256: "A".repeat(64), prizeRulesSha256: null }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ inboundTermsSha256: null, prizeRulesSha256: "a".repeat(63) }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ inboundTermsSha256: "z".repeat(64), prizeRulesSha256: null }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{}] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { bindings: [{ inboundTermsSha256: null }] } } }))).toBeUndefined();
});
