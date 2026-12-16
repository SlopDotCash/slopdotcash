import { describe, expect, it } from "vitest";
import { units } from "../src/qualification/escrow/contracts.ts";
describe("escrow units", () => {
  it("a negative amount is no units", () => {
    expect(units(-5)).toBe(-1n);
    expect(units(-1)).toBe(-1n);
    expect(units(1.5)).toBe(-1n);
  });
  it("a whole amount keeps its units", () => {
    expect(units(0)).toBe(0n);
    expect(units(7)).toBe(7n);
  });
});
