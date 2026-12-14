// spec/slopbot/spendAlerts.md, "Each new call appends an immutable cost row with zero customer charge"
import { describe, expect, it } from "vitest";
import { costMicroUsd, rateOf } from "../src/route/price.ts";

describe("token cost", () => {
  it("never prices a call below zero", () => {
    const rate = rateOf("surplus/claude-sonnet-5.5");
    if (rate === null) throw new Error("rate missing");
    expect(costMicroUsd(rate, { input: 1_000_000n, cacheWrite: 0n, cacheRead: 0n, output: 0n })).toBe(2_000_000n);
    expect(costMicroUsd(rate, { input: -1_000_000n, cacheWrite: 0n, cacheRead: 0n, output: 0n })).toBe(0n);
    expect(costMicroUsd({ ...rate, input: -2_000_000n }, { input: 1_000_000n, cacheWrite: 0n, cacheRead: 0n, output: 0n })).toBe(0n);
  });
});
