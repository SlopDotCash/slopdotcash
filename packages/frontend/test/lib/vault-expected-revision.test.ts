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

it('reads a vault creation expecting a positive revision (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(Schema.is(VaultCreationPlan)(planOf({ expectedRevision: 1 }))).toBe(true);
  expect(Schema.is(VaultCreationPlan)(planOf({}))).toBe(true);
});

it('refuses a vault creation expecting no real revision (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(Schema.is(VaultCreationPlan)(planOf({ expectedRevision: 0 }))).toBe(false);
  expect(Schema.is(VaultCreationPlan)(planOf({ expectedRevision: -1 }))).toBe(false);
  expect(Schema.is(VaultCreationPlan)(planOf({ expectedRevision: 1.5 }))).toBe(false);
  expect(Schema.is(VaultCreationPlan)(planOf({ expectedRevision: 9007199254740992 }))).toBe(false);
});
