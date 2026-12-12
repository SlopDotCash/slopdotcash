// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { shortAddress, wellFormedReport, type FeeReport } from "../src/screens/admin/feeReport.ts";

describe("a blank recorded fee field is not a well-formed report", () => {
  it("refuses whitespace-only route and total fields", () => {
    const blankRoute = {
      routes: [{ network: " ", status: "usdc", targetToken: "  " }],
      totals: [],
    } as unknown as FeeReport;
    const blankTotal = {
      routes: [{ network: "base", status: "usdc", targetToken: "0xabc" }],
      totals: [{ network: "\t", token: " ", targetToken: " ", amountIn: "1", amountOut: "1", conversions: 1 }],
    } as unknown as FeeReport;
    expect(wellFormedReport(blankRoute)).toBe(false);
    expect(wellFormedReport(blankTotal)).toBe(false);
  });

  it("still accepts padded but real recorded fields", () => {
    const padded = {
      routes: [{ network: " base ", status: "usdc", targetToken: " 0xabc " }],
      totals: [{ network: "base", token: "0x1111111111111111111111111111111111111111", targetToken: "0xabc", amountIn: "1", amountOut: "1", conversions: 1 }],
    } as unknown as FeeReport;
    expect(wellFormedReport(padded)).toBe(true);
  });

  it("previews a padded token address without the padding", () => {
    expect(shortAddress(" 0x1111111111111111111111111111111111111111 ")).toBe("0x1111…1111");
    expect(shortAddress(" 0xabc ")).toBe("0xabc");
  });
});
