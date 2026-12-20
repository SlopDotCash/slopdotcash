import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71bda02913";

describe("converted fee amount", () => {
  it("falls back instead of throwing on a non-canonical amount", () => {
    expect(convertedAmount("base", usdc, "1.5")).toBe(`1.5 base units of token ${usdc}`);
    expect(convertedAmount("base", usdc, "")).toBe(` base units of token ${usdc}`);
  });

  it("still formats a canonical amount in the reviewed stablecoin", () => {
    expect(convertedAmount("base", usdc, "1500000")).toBe("1.5 USDC");
  });
});
