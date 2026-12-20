// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount, type FeeReport, networkConversions, shortAddress, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("fee conversion recorded blank, padded or unusable", () => {
  it("reads a padded reviewed amount and does not throw on an unusable one", () => {
    expect(convertedAmount(" base ", ` ${usdc} `, " 3150250000 ")).toBe("3,150.25 USDC");
    expect(convertedAmount("base", usdc, "1.5")).toBe(`1.5 base units of token ${usdc}`);
    expect(convertedAmount("base", "  ", "  ")).toBe("— base units of token —");
    expect(shortAddress(" 0x4200000000000000000000000000000000000006 ")).toBe("0x4200…0006");
    expect(shortAddress("  ")).toBe("—");
  });

  it("lists each network once and refuses a padded report field", () => {
    const report = {
      routes: [
        { network: " base ", targetToken: usdc, status: "usdc" },
        { network: "base", targetToken: usdc, status: "usdc" },
      ],
      totals: [{ network: "base", token: " 0x4200000000000000000000000000000000000006 ", targetToken: usdc, conversions: 2, amountIn: " 100 ", amountOut: "3150250000" }],
    } as unknown as FeeReport;
    const networks = networkConversions(report);
    expect(networks).toHaveLength(1);
    expect(networks[0]?.totals[0]?.converted).toBe("3,150.25 USDC");
    expect(wellFormedReport(report)).toBe(false);
  });
});
