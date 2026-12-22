// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("converted amount recording spelling", () => {
  it("converts a padded amount the same as an ordinary one", () => {
    expect(convertedAmount(" Base ", ` ${usdc} `, " 1500000 ")).toBe(convertedAmount("base", usdc, "1500000"));
    expect(convertedAmount("base", usdc, "1500000")).toBe("1.5 USDC");
  });

  it("still falls back to base units for an unreviewed token", () => {
    expect(convertedAmount(" base ", " 0xabc ", " 100 ")).toBe("100 base units of token 0xabc");
  });
});
