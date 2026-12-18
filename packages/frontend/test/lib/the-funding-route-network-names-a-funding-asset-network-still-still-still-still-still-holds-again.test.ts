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

it(`reads a project where the funding route network names a funding asset network still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "bitcoin", asset: "BTC", address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "solana", asset: "USDC", address: "11111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
});

it(`refuses a project where the funding route network names a funding asset network still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "polygon", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "Base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: " base ", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "bitcoin", asset: "USDC", address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "BTC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "robinhood", asset: "USDG", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "constructor" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "toString" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "__proto__" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "constructor", asset: "USDC" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "not-an-address", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }, { network: "base", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-06-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }, { network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
});
