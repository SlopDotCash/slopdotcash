import { Schema } from "effect";
import { expect, it } from "vitest";
import { EvmAwardBatchPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const digest = (digit: string) => `0x${digit.repeat(64)}`;
const awardOf = (digit: string, actor: string) => ({ id: digest(digit), actor, source: digest(digit === "1" ? "3" : "4"), gross: "333333", fee: "6667" });
const callOf = () => ({ to: "0x6c1297c3b96a00347cb501f572cb5811c2a8ed36", data: "0x", value: "0x0" });
const planOf = (overrides: Record<string, unknown>) => ({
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
  awards: [awardOf("1", "42"), awardOf("2", "43")],
  calls: [callOf(), callOf()],
  prePromptBlock: "123",
  ...overrides,
});

it(`reads an October award batch naming each actor, award and source once (spec/frontend/ownerMonthly.md, "An October award batch preserves every reviewed source and requires an exact finalized receipt")`, () => {
  expect(Schema.is(EvmAwardBatchPlan)(planOf({}))).toBe(true);
});

it(`refuses an October award batch naming an actor, award or source twice (spec/frontend/ownerMonthly.md, "An October award batch preserves every reviewed source and requires an exact finalized receipt")`, () => {
  const first = awardOf("1", "42");
  expect(Schema.is(EvmAwardBatchPlan)(planOf({ awards: [first, { ...awardOf("2", "43"), id: first.id }] }))).toBe(false);
  expect(Schema.is(EvmAwardBatchPlan)(planOf({ awards: [first, awardOf("2", "42")] }))).toBe(false);
  expect(Schema.is(EvmAwardBatchPlan)(planOf({ awards: [first, { ...awardOf("2", "43"), source: first.source }] }))).toBe(false);
});
