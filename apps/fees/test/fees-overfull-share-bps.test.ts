import { describe, expect, it } from "vitest";
import { shareOf } from "../src/kernels/buybackShares.ts";
describe("overfull share bps", () => {
  it("a share past the whole income does not exceed the income", () => {
    expect(shareOf(100n, 15000n)).toBe(100n);
    expect(shareOf(100n, -500n)).toBe(0n);
    expect(shareOf(-100n, 5000n)).toBe(0n);
    expect(shareOf(100n, 2500n)).toBe(25n);
  });
});
