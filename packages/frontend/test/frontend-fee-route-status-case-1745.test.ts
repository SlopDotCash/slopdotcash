// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { networkConversions, wellFormedReport } from "../src/screens/admin/feeReport.ts";

describe("fee conversion route statuses", () => {
  it("reads a route status recorded in another case as its target", () => {
    const report = {
      routes: [
        { network: "base", status: " USDC ", targetToken: "0xabc" },
        { network: "solana", status: "NOT_CONVERTED", targetToken: null },
      ],
      totals: [],
    } as never;
    expect(wellFormedReport(report)).toBe(true);
    expect(networkConversions(report).map((entry) => entry.target)).toEqual(["USDC", "Not converted"]);
    expect(networkConversions(report)[0]?.none).toBe(true);
  });
});
