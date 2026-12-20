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

it('reads a project where the active receipt policy rests on verified immutable terms still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "pending-authority-activation" }, repositoryLicense: { state: "unknown", fileSha256: null }, inbound: { mode: "unknown", fileSha256: null }, externalPrize: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: { version: "v1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the active receipt policy rests on verified immutable terms still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "unknown", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: null }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "unknown", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "not-a-digest" }, externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: { version: "unknown", rulesSha256: null, rulesCapturedAt: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: { version: "v1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: { version: "v1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-13-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: { version: "", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: { version: " unknown", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { receiptPolicy: { state: "active" }, repositoryLicense: { state: "verified", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }, inbound: { mode: "license", fileSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc" }, externalPrize: { version: "Unknown", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
});
