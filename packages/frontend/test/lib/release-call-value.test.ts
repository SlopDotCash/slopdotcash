import { Schema } from "effect";
import { expect, it } from "vitest";
import { EvmReleasePlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const callOf = (value: string) => ({ kind: "evmCall", from: "0x0000000000000000000000000000000000000001", chainId: "0x2105", to: "0x6c1297c3b96a00347cb501f572cb5811c2a8ed36", data: "0x", value });
const planOf = (overrides: Record<string, unknown>) => ({ kind: "evmRelease", planId: "a".repeat(64), ...overrides });

it('reads a reserve release plan whose call carries no value (spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve")', () => {
  expect(Schema.is(EvmReleasePlan)(planOf({ call: callOf("0x0") }))).toBe(true);
  expect(Schema.is(EvmReleasePlan)(planOf({}))).toBe(true);
});

it('refuses a reserve release plan whose call carries value (spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve")', () => {
  expect(Schema.is(EvmReleasePlan)(planOf({ call: callOf("0x1") }))).toBe(false);
});
