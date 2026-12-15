import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { VaultCreationPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const decode = Schema.decodeUnknownResult(VaultCreationPlan);
const plan = (overrides: Record<string, unknown>) => ({
  kind: "vaultCreation",
  network: "base-mainnet",
  claimId: "claim-1",
  automatic: false,
  payoutPolicy: "ordinary",
  expectedRevision: 3,
  owner: "0x0000000000000000000000000000000000000001",
  asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  capDisplay: "100 USDC",
  ...overrides,
});

it("reads a vault creation plan naming its network, owner, asset and cap", () => {
  expect(Result.isSuccess(decode(plan({})))).toBe(true);
});

it("refuses a vault creation plan with an unnamed or padded network, owner, asset or cap", () => {
  for (const field of ["network", "owner", "asset", "capDisplay"]) {
    for (const bad of ["", " ", " named", "named "]) {
      expect(Result.isSuccess(decode(plan({ [field]: bad })))).toBe(false);
    }
  }
});
