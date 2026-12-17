import { describe, expect, it } from "vitest";
import { gasLimitWithMargin, maxFeePerGasFor, reservedWei } from "../src/referrals/gas.ts";
describe("negative poster gas", () => {
  it("a negative gas estimate reserves nothing", () => {
    expect(gasLimitWithMargin(-100n)).toBe(0n);
    expect(maxFeePerGasFor(-100n, -5n)).toBe(0n);
    expect(reservedWei(-2n, 3n)).toBe(0n);
    expect(gasLimitWithMargin(100n)).toBe(130n);
    expect(reservedWei(2n, 3n)).toBe(6n);
  });
});
