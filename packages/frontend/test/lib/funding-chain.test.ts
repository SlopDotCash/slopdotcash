import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const assetOf = (network: unknown) => ({ network, address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", decimals: 6 });

const projectRecordOf = (reward: Record<string, unknown> = {}, escrow: Record<string, unknown> = {}) => ({
  id: "slop",
  slug: "slop",
  reward: { kind: "monthly-pool", chain: "base", monthlyCapMinor: "250000000", asset: assetOf("base"), ...reward },
  escrow: { chain: "base", deployments: [], ...escrow },
});

it('reads a funding project whose chains name a settlement chain (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf())).toBeDefined();
  expect(fundingProjectOf(projectRecordOf({ chain: "ethereum", asset: assetOf("ethereum") }, { chain: "ethereum" }))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf({ chain: "robinhood", asset: assetOf("robinhood") }, { chain: "robinhood" }))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf({ chain: "solana", asset: assetOf("solana") }, { chain: "solana" }))).toBeDefined();
  expect(fundingProjectOf({ id: "slop", slug: "slop", reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", asset: null }, escrow: { deployments: [] } })).toBeDefined();
});

it('refuses a funding project whose chain names no settlement chain (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf({ chain: "base-mainnet" }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ chain: "Base" }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ chain: "" }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ asset: assetOf("solana-mainnet") }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ asset: assetOf("mainnet") }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({}, { chain: " base" }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({}, { chain: "polygon" }))).toBeUndefined();
});
