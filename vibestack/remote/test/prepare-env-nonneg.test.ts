import { afterEach, describe, expect, it } from "vitest";
import { envNonNeg } from "../prepare.ts";
describe("envNonNeg", () => {
  afterEach(() => { delete process.env.VS_TEST_NONNEG; });
  it("falls back for blank, hex, and exponential spellings", () => {
    for (const raw of [" ", "0x10", "1e3", "-1", "1.5"]) {
      process.env.VS_TEST_NONNEG = raw;
      expect(envNonNeg("VS_TEST_NONNEG", 42)).toBe(42);
    }
  });
  it("accepts a plain non-negative integer", () => {
    process.env.VS_TEST_NONNEG = " 250 ";
    expect(envNonNeg("VS_TEST_NONNEG", 42)).toBe(250);
    process.env.VS_TEST_NONNEG = "0";
    expect(envNonNeg("VS_TEST_NONNEG", 42)).toBe(0);
  });
});
