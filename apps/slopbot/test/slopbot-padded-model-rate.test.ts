import { describe, expect, it } from "vitest";
import { rateOf } from "../src/route/price.ts";
describe("padded model rate", () => {
  it("a model key reads through case and surrounding space", () => {
    expect(rateOf(" Surplus/Claude-Sonnet-5.5 ")?.input).toBe(2000000n);
    expect(rateOf("surplus/claude-sonnet-5.5")?.input).toBe(2000000n);
    expect(rateOf("surplus/unknown")).toBeNull();
  });
});
