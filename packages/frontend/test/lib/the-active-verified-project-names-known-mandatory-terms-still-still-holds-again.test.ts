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

it('reads a project where the active verified project names known mandatory terms still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({ status: "paused", authority: { state: "verified" }, terms: { inbound: { mode: "unknown" }, repositoryLicense: { state: "unknown" }, externalPrize: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ status: "paused", authority: { state: "verified" }, terms: {} }))).toBeDefined();
});

it('refuses a project where the active verified project names known mandatory terms still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, terms: { inbound: { mode: "unknown" }, repositoryLicense: { state: "verified" }, externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "unknown" }, externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: { version: "unknown" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, terms: {} }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: { version: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: { version: " unknown" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: { version: "Unknown" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: { version: "\u200B\u2060" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: { version: "unknown\u200B" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified" }, reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { inbound: { mode: "license" }, repositoryLicense: { state: "verified" }, externalPrize: { version: "\u200BUnknown\u2060" } } }))).toBeUndefined();
});
