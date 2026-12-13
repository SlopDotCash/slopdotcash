import { Schema } from "effect";
import { expect, it } from "vitest";
import { EvmSettingPlan, SolanaSettingPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const evmOf = (cap: string, enabled: boolean) => ({ kind: "evmSetting", from: "0x0000000000000000000000000000000000000001", cap, enabled });
const solanaOf = (cap: string, enabled: boolean) => ({ kind: "solanaSetting", cap, enabled, blockhash: "11111111111111111111111111111111" });

it('reads a monthly setting turned on with a positive cap or off (spec/settlement/escrow.md, "The owner turns monthly commitments on with a positive cap or off")', () => {
  expect(Schema.is(EvmSettingPlan)(evmOf("100", true))).toBe(true);
  expect(Schema.is(EvmSettingPlan)(evmOf("0", false))).toBe(true);
  expect(Schema.is(EvmSettingPlan)(evmOf("100", false))).toBe(true);
  expect(Schema.is(SolanaSettingPlan)(solanaOf("100", true))).toBe(true);
  expect(Schema.is(SolanaSettingPlan)(solanaOf("0", false))).toBe(true);
});

it('refuses a monthly setting turned on with no cap (spec/settlement/escrow.md, "The owner turns monthly commitments on with a positive cap or off")', () => {
  expect(Schema.is(EvmSettingPlan)(evmOf("0", true))).toBe(false);
  expect(Schema.is(SolanaSettingPlan)(solanaOf("0", true))).toBe(false);
});
