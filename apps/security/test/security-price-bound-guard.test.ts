// spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"
import { describe, expect, it } from "vitest";
import { maximumMicroUsd, priceBoundMicroUsd } from "../src/qualification/screeningWire.ts";

describe("priceBoundMicroUsd", () => {
  it("bounds the price of a request by its byte length", () => {
    expect(priceBoundMicroUsd(0)).toBe(10240);
    expect(priceBoundMicroUsd(16384)).toBeLessThanOrEqual(maximumMicroUsd);
  });

  it("reads an invalid byte length as over the bound instead of throwing or going negative", () => {
    expect(priceBoundMicroUsd(Number.NaN)).toBeGreaterThan(maximumMicroUsd);
    expect(priceBoundMicroUsd(Number.POSITIVE_INFINITY)).toBeGreaterThan(maximumMicroUsd);
    expect(priceBoundMicroUsd(1.5)).toBeGreaterThan(maximumMicroUsd);
    expect(priceBoundMicroUsd(-100000)).toBeGreaterThan(maximumMicroUsd);
  });
});
