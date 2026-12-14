import { describe, expect, it } from "vitest";
import { decimal } from "../src/evm/abi.ts";

describe("fees EVM decimal amount parsing", () => {
  it("a decimal past the uint256 range is not an EVM amount", () => {
    const max = (1n << 256n) - 1n;
    expect(decimal(max.toString())).toBe(max);
    expect(decimal((max + 1n).toString())).toBeUndefined();
    expect(decimal("9".repeat(78))).toBeUndefined();
    expect(decimal("0")).toBe(0n);
  });
});
