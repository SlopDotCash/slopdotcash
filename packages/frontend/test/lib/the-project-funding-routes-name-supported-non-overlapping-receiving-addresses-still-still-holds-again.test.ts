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

it('reads a project where the project funding routes name supported non-overlapping receiving addresses still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: "2027-01-01T00:00:00.000Z" }, { address: "0x2222222222222222222222222222222222222222", asset: "USDC", effectiveAt: "2027-01-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "solana", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", asset: "BTC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "bitcoin", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: "2027-01-01T00:00:00.000Z" }, { address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2027-01-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeDefined();
});

it('refuses a project where the project funding routes name supported non-overlapping receiving addresses still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "robinhood", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "BTC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "polygon", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }, { address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }, { address: "0x2222222222222222222222222222222222222222", asset: "USDC", effectiveAt: "2027-01-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x1111111111111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: "2026-12-01T00:00:00.000Z" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: " ", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: Array.from({ length: 33 }, (_, index) => ({ address: `0x${String(index).padStart(40, "0")}`, asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: "2026-12-02T00:00:00.000Z" })) } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "hello", asset: "BTC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "bitcoin", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "hello", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "solana", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0x123", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: " 0x1111111111111111111111111111111111111111 ", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "11111111111111111111111111111111", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "solana", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdp", asset: "BTC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "bitcoin", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ address: "0xEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE", asset: "USDC", effectiveAt: "2026-12-01T00:00:00.000Z", network: "base", replacedAt: null }] } }))).toBeUndefined();
});
