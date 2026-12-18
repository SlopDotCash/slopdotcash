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

it(`reads a project where the funding route histories never overlap in time still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: "2026-02-01T00:00:00.000Z" }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }, { network: "ethereum", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }, { network: "base", asset: "DAI", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", replacedAt: "2026-02-01T00:00:00.000Z" }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: "2026-02-01T00:00:00.000Z" }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
});

it(`refuses a project where the funding route histories never overlap in time still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: "2026-03-01T00:00:00.000Z" }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: "2026-02-15T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: "2026-02-15T00:00:00.000Z" }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: "2026-03-01T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T07:00:00.000+07:00", replacedAt: "2026-03-01T00:00:00.000Z" }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: "2026-02-15T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", replacedAt: null }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: "2026-03-01T00:00:00.000Z" }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "not-a-time", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: "2026-01-01T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01", replacedAt: "2026-02-01T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }, { network: "Base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }, { network: "base", asset: "usdc", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-02-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
});
