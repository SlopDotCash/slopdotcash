import { Schema } from "effect";
import { expect, it } from "vitest";
import { EvmAwardBatchPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const awardOf = (gross: string) => ({ id: `0x${"1".repeat(64)}`, actor: "42", source: `0x${"3".repeat(64)}`, gross, fee: "1" });
const planOf = (awards: ReadonlyArray<Record<string, unknown>>) => ({
  kind: "evmAwardBatch",
  scope: {
    project: "slopdotcash",
    cycle: "2026-10",
    network: "base-mainnet",
    chainId: 8453,
    owner: "0x0000000000000000000000000000000000000001",
    vault: "0x6c1297c3b96a00347cb501f572cb5811c2a8ed36",
    asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    revision: 14,
    manifest: "a".repeat(64),
    snapshot: "b".repeat(64),
  },
  awards,
  calls: [{ to: "0x6c1297c3b96a00347cb501f572cb5811c2a8ed36", data: "0x", value: "0x0" }],
  prePromptBlock: "123",
});

it('reads an October award batch whose total gross is the uint128 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(EvmAwardBatchPlan)(planOf([awardOf("340282366920938463463374607431768211454"), awardOf("1")]))).toBe(true);
});

it('refuses an October award batch whose total gross passes the uint128 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(EvmAwardBatchPlan)(planOf([awardOf("340282366920938463463374607431768211455"), awardOf("1")]))).toBe(false);
  expect(Schema.is(EvmAwardBatchPlan)(planOf([awardOf("abc")]))).toBe(false);
});
