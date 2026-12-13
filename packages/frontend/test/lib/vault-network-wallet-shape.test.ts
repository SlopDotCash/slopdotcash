import { Schema } from "effect";
import { expect, it } from "vitest";
import { VaultCreationPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const planOf = (overrides: Record<string, unknown>) => ({
  kind: "vaultCreation",
  network: "base-mainnet",
  claimId: "claim-1",
  automatic: false,
  payoutPolicy: "ordinary",
  expectedRevision: 3,
  owner: "0x0000000000000000000000000000000000000001",
  asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  capDisplay: "100",
  ...overrides,
});

it('reads a vault creation whose wallets belong to its network (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(Schema.is(VaultCreationPlan)(planOf({}))).toBe(true);
  expect(Schema.is(VaultCreationPlan)(planOf({ network: "solana-mainnet", owner: "11111111111111111111111111111111", asset: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }))).toBe(true);
});

it('refuses a vault creation naming another network or its wallets (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(Schema.is(VaultCreationPlan)(planOf({ network: "solana-mainnet" }))).toBe(false);
  expect(Schema.is(VaultCreationPlan)(planOf({ owner: "11111111111111111111111111111111" }))).toBe(false);
  expect(Schema.is(VaultCreationPlan)(planOf({ network: "bitcoin-mainnet" }))).toBe(false);
  expect(Schema.is(VaultCreationPlan)(planOf({ owner: "not-a-wallet" }))).toBe(false);
});
