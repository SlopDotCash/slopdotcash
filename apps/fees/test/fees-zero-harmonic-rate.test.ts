import { describe, expect, it } from "vitest";
import { harmonicRate } from "../src/kernels/slopRate.ts";
describe("zero harmonic rate", () => {
  it("a zero harmonic price sum names no rate instead of throwing", () => {
    expect(harmonicRate(2n, 0n)).toBe(0n);
    expect(harmonicRate(-2n, 5n)).toBe(0n);
    expect(harmonicRate(2n, -5n)).toBe(0n);
    expect(harmonicRate(2n, 2000000000000000000000000000000000000n)).toBe(1n);
  });
});
