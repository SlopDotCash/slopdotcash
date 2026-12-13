import { Schema } from "effect";
import { expect, it } from "vitest";
import { EvmSettingPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const planOf = (cap: string) => ({ kind: "evmSetting", from: "0x0000000000000000000000000000000000000001", cap, enabled: true });

it('reads an EVM monthly cap at the uint128 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(EvmSettingPlan)(planOf("340282366920938463463374607431768211455"))).toBe(true);
  expect(Schema.is(EvmSettingPlan)(planOf("0"))).toBe(true);
});

it('refuses an EVM monthly cap past the uint128 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(EvmSettingPlan)(planOf("340282366920938463463374607431768211456"))).toBe(false);
});
