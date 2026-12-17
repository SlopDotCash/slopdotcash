// spec/slopbot/spendAlerts.md, "Each new call appends an immutable cost row with zero customer charge"
import { describe, expect, it } from "vitest";
import { rateOf } from "../src/route/price.ts";

describe("rateOf whitespace", () => {
  it("prices a model key spelled with surrounding whitespace as the same model", () => {
    expect(rateOf("  surplus/claude-opus-5.5\n")).toEqual(rateOf("surplus/claude-opus-5.5"));
    expect(rateOf("surplus/claude-opus-5.5")?.input).toBe(600000n);
    expect(rateOf("   ")).toBeNull();
    expect(rateOf(" surplus/unknown ")).toBeNull();
  });
});
