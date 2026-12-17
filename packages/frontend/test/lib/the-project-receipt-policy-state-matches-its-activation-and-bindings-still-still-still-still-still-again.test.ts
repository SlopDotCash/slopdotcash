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

it('reads a project where the project receipt policy state matches its activation and bindings still still still still still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z", bindings: [{ policyRevision: "rev-1", activatedAt: "2026-12-01T00:00:00.000Z", licenseSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", inboundTermsSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc", prizeRulesSha256: null }, { policyRevision: "rev-2", activatedAt: "2026-12-02T00:00:00.000Z", licenseSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", inboundTermsSha256: null, prizeRulesSha256: null }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project receipt policy state matches its activation and bindings still still still still still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "pending-authority-activation", activatedAt: "2026-12-01T00:00:00.000Z", bindings: [] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z", bindings: [{ policyRevision: "rev-2", activatedAt: "2026-12-02T00:00:00.000Z", licenseSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", inboundTermsSha256: null, prizeRulesSha256: null }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z", bindings: [null] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z", bindings: [{ policyRevision: "rev-1", activatedAt: "2026-12-01T00:00:00.000Z", licenseSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", inboundTermsSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc", prizeRulesSha256: null }, { policyRevision: "rev-1", activatedAt: "2026-12-02T00:00:00.000Z", licenseSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", inboundTermsSha256: null, prizeRulesSha256: null }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z", bindings: [{ policyRevision: "rev-1", activatedAt: "2026-12-01T00:00:00.000Z", licenseSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", inboundTermsSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc", prizeRulesSha256: null }, { policyRevision: "rev-2", activatedAt: "2026-12-01T00:00:00.000Z", licenseSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", inboundTermsSha256: null, prizeRulesSha256: null }] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [{}] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: null, bindings: [{}] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z", bindings: [] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "paused", activatedAt: null, bindings: [] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01", bindings: [{}] } } }))).toBeUndefined();
});
