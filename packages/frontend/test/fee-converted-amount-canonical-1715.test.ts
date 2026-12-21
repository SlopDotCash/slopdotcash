// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";

describe("converted fee amount", () => {
  it("shows a non-canonical amount as recorded instead of throwing", () => {
    expect(convertedAmount("base-mainnet", "0xabc", "1.5")).toBe("1.5 base units of token 0xabc");
  });
  it("still shows an ordinary whole amount for an unreviewed token", () => {
    expect(convertedAmount("unknown-network", "tok", "100")).toBe("100 base units of token tok");
  });
});
