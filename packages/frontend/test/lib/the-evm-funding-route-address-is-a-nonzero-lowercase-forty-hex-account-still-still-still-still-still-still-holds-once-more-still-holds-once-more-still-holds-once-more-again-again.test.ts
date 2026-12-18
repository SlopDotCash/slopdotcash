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

it(`reads a project where the evm funding route address is a nonzero lowercase forty hex account still still still still still still holds once more still holds once more still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "ethereum", asset: "USDC", address: "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "robinhood", asset: "USDC", address: "0x2222222222222222222222222222222222222222", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeDefined();
});

it(`refuses a project where the evm funding route address is a nonzero lowercase forty hex account still still still still still still holds once more still holds once more still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x0000000000000000000000000000000000000000", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0xABCDEFABCDEFABCDEFABCDEFABCDEFABCDEFABCD", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "base", asset: "USDC", address: "0x1111", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: "Base", asset: "USDC", address: "0x0000000000000000000000000000000000000000", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ funding: { addresses: [{ network: " base", asset: "USDC", address: "0xABCDEFABCDEFABCDEFABCDEFABCDEFABCDEFABCD", effectiveAt: "2026-01-01T00:00:00.000Z", replacedAt: null }] } }))).toBeUndefined();
});
