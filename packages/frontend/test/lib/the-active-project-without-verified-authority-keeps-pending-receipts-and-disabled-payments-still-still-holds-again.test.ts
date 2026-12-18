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

it('reads a project where the active project without verified authority keeps pending receipts and disabled payments still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "unverified" }, terms: { receiptPolicy: { state: "pending-authority-activation" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "disabled" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ status: "paused", authority: { state: "unverified" }, terms: { receiptPolicy: { state: "active" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "enabled" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "pending-authority-activation" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "disabled" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the active project without verified authority keeps pending receipts and disabled payments still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "unverified" }, terms: { receiptPolicy: { state: "active" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "disabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "unverified" }, terms: { receiptPolicy: { state: "pending-authority-activation" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "enabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "unverified" }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "disabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "unverified" }, terms: { receiptPolicy: { state: "pending-authority-activation" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "disabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "pending-authority-activation" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "enabled" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" } }, reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", paymentMode: "enabled" } }))).toBeUndefined();
});
