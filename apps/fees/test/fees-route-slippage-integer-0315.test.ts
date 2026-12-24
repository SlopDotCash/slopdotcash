import { describe, expect, it } from "vitest";
import { routeAmountsMatch } from "../src/kernels/jupiterPolicy.ts";

describe("routeAmountsMatch", () => {
  it("refuses non-integer slippage bps instead of throwing", () => {
    expect(routeAmountsMatch(100n, 10000n, 0.5, 0, 0, 100n, 10000n, 0.5, 1n)).toBe(false);
    expect(routeAmountsMatch(100n, 10000n, 50, 0, 0, 100n, 10000n, 50, 1n)).toBe(true);
  });
});
