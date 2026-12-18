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

it(`reads a project where the direct funding route never settles on robinhood still still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "solana", asset: "USDC", address: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "robinhood", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: "2026-02-01T00:00:00.000Z" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "robinhood-chain", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: "2026-02-01T00:00:00.000Z" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the direct funding route never settles on robinhood still still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "robinhood", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "Robinhood", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: " robinhood ", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "robinhood-chain", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "Robinhood-Mainnet", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
});
