import { describe, expect, it } from "vitest";
import { callTimeoutMs } from "../src/scanner/review/batches.ts";
describe("review call timeout", () => {
  it("an impossible estimate keeps the floor", () => {
    expect(callTimeoutMs(Number.NaN)).toBe(120000);
    expect(callTimeoutMs(-5000)).toBe(120000);
    expect(callTimeoutMs(Number.POSITIVE_INFINITY)).toBe(120000);
  });
  it("a real estimate still extends and caps", () => {
    expect(callTimeoutMs(0)).toBe(120000);
    expect(callTimeoutMs(1000)).toBe(121000);
    expect(callTimeoutMs(999999)).toBe(600000);
  });
});
