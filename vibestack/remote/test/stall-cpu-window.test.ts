import { describe, expect, it } from "vitest";
import { stallCpuMs } from "../job.ts";
describe("stallCpuMs", () => {
  it("floors a non-finite or non-positive stall window", () => {
    expect(stallCpuMs(Number.NaN)).toBe(1000);
    expect(stallCpuMs(Number.POSITIVE_INFINITY)).toBe(1000);
    expect(stallCpuMs(0)).toBe(1000);
    expect(stallCpuMs(-5000)).toBe(1000);
  });
  it("keeps two percent of a real window", () => {
    expect(stallCpuMs(100_000)).toBe(2000);
    expect(stallCpuMs(10_000)).toBe(1000);
  });
});
