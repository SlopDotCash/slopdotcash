// spec/fees/buyback.md, "An unfilled order stays in transit until fulfillment or refund is proven"
import { describe, expect, it } from "vitest";
import { giveOrderOf, takeStatusOf } from "../src/dln/evmCalldata.ts";

const word = (value: number) => value.toString(16).padStart(64, "0");
const give = (status: number) => `0x${word(status)}${word(0).repeat(7)}` as const;
const take = (status: number) => `0x${word(status)}${word(0).repeat(3)}` as const;

describe("DLN order statuses", () => {
  it("refuses a status naming no known state", () => {
    expect(giveOrderOf(give(99))).toBeUndefined();
    expect(takeStatusOf(take(99))).toBeUndefined();
    expect(giveOrderOf(give(1))?.status).toBe(1);
    expect(takeStatusOf(take(3))).toBe(3);
    expect(takeStatusOf(take(0))).toBe(0);
  });
});
