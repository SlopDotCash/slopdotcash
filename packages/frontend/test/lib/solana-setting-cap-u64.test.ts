import { Schema } from "effect";
import { expect, it } from "vitest";
import { SolanaSettingPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const planOf = (cap: string) => ({ kind: "solanaSetting", cap, enabled: true, blockhash: "11111111111111111111111111111111" });

it('reads a Solana monthly cap at the u64 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(SolanaSettingPlan)(planOf("18446744073709551615"))).toBe(true);
  expect(Schema.is(SolanaSettingPlan)(planOf("0"))).toBe(true);
});

it('refuses a Solana monthly cap past the u64 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(SolanaSettingPlan)(planOf("18446744073709551616"))).toBe(false);
});
