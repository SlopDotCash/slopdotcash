// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { networkConversions, shortAddress, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const report = {
  routes: [{ network: " Base ", status: " USDC ", targetToken: " 0xabc " }],
  totals: [{ network: "base", token: " token1 ", targetToken: "0xabc", conversions: 1, amountIn: " 10 ", amountOut: "9" }],
} as never;

describe("fee report recording spelling", () => {
  it("reads a padded route the same as an ordinary one", () => {
    expect(wellFormedReport(report)).toBe(true);
    const [row] = networkConversions(report);
    expect(row?.target).toBe("USDC");
    expect(row?.none).toBe(false);
    expect(row?.totals).toHaveLength(1);
  });

  it("still shows a route that is not converted and trims a short address", () => {
    const [row] = networkConversions({ routes: [{ network: "base", status: "not_converted", targetToken: null }], totals: [] } as never);
    expect(row?.target).toBe("Not converted");
    expect(shortAddress(" 0x1234567890abcdef ")).toBe("0x1234…cdef");
  });
});
