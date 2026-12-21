import { describe, expect, it } from "vitest";
import { rateOf } from "../src/route/price.ts";

describe("price keys", () => {
  it("finds the rate for a padded key", () => {
    expect(rateOf(" surplus/gpt-6.1-sol ")?.input).toBe(2000000n);
    expect(rateOf(" surplus/unknown ")).toBeNull();
    expect(rateOf("  ")).toBeNull();
  });
});
