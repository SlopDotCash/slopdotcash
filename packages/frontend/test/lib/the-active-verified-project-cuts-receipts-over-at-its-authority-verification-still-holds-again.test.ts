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

it('reads a project where the active verified project cuts receipts over at its authority verification still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "verified", proof: { verifiedAt: "2026-12-01T00:00:00.000Z" } }, terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ status: "paused", authority: { state: "verified", proof: { verifiedAt: "2026-12-01T00:00:00.000Z" } }, terms: { receiptPolicy: { state: "pending-authority-activation", activatedAt: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ status: "paused", authority: { state: "verified" }, terms: {} }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { state: "unverified" }, terms: {} }))).toBeDefined();
});

it('refuses a project where the active verified project cuts receipts over at its authority verification still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "verified", proof: { verifiedAt: "2026-12-01T00:00:00.000Z" } }, terms: { receiptPolicy: { state: "pending-authority-activation", activatedAt: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", proof: { verifiedAt: "2026-12-01T00:00:00.000Z" } }, terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-02T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", proof: { verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", proof: null }, terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", proof: { verifiedAt: "2026-12-01" } }, terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, terms: { receiptPolicy: { state: "active", activatedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", proof: { verifiedAt: "2026-12-01T00:00:00.000Z" } }, terms: {} }))).toBeUndefined();
});
