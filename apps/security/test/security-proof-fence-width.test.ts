import { describe, expect, it } from "vitest";
import { fenceWidth } from "../src/client/proof.ts";
describe("proof fence width", () => {
  it("an impossible longest run keeps the minimum fence", () => {
    expect(fenceWidth(Number.NaN)).toBe(3);
    expect(fenceWidth(Number.POSITIVE_INFINITY)).toBe(3);
    expect(fenceWidth(-5)).toBe(3);
    expect(fenceWidth(2.5)).toBe(3);
    expect(fenceWidth(3.5)).toBe(4);
  });
  it("a real longest run still widens the fence", () => {
    expect(fenceWidth(0)).toBe(3);
    expect(fenceWidth(5)).toBe(6);
  });
});
