// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { expect, it } from "vitest";
import { planOf } from "../../src/wallets/owner/ownerPlans.schema.ts";

const plan = (reference: unknown) => JSON.stringify({
  kind: "evmBatch",
  from: "0x5e1f0000000000000000000000000000000000aa",
  chainId: "0x2105",
  calls: [{ to: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", data: "0xa9059cbb", value: "0x0" }],
  reference,
  transaction: "",
});

it("reads a saved EVM batch plan before and after its reference is filled", () => {
  expect(planOf(plan(""))).toBeDefined();
  expect(planOf(plan("deposit-2026-12"))).toBeDefined();
});

it("refuses a saved EVM batch plan with a blank or padded reference", () => {
  for (const bad of [" ", " deposit-2026-12", "deposit-2026-12 ", "\n"]) {
    expect(planOf(plan(bad))).toBeUndefined();
  }
});
