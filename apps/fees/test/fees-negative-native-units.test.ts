import { describe, expect, it } from "vitest";
import { nativeUnits } from "../src/journal/amounts.ts";
describe("negative native units", () => {
  it("a negative native amount reserves no units", () => {
    expect(nativeUnits(-2000000n, false)).toBe(0n);
    expect(nativeUnits(-5n, true)).toBe(0n);
    expect(nativeUnits(1000001n, false)).toBe(2n);
    expect(nativeUnits(5n, true)).toBe(5n);
  });
});
