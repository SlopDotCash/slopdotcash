// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { wellFormedReport } from "../src/screens/admin/feeReport.ts";

const report = (pad: (value: string) => string) => ({
  routes: [{ network: pad("base"), status: pad("usdc"), targetToken: pad("0xtarget") }],
  totals: [{ network: pad("base"), token: pad("0xtoken"), targetToken: pad("0xtarget"), conversions: 2, amountIn: pad("100"), amountOut: pad("99") }],
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("fee report recording spelling", () => {
  it("reads a padded report as well-formed the same as an ordinary one", () => {
    expect(wellFormedReport(report(padded))).toBe(true);
    expect(wellFormedReport(report((value) => ` ${value.toUpperCase()} `))).toBe(true);
    expect(wellFormedReport(report(plain))).toBe(true);
    expect(wellFormedReport({ routes: [{ network: " base ", status: " Not_Converted ", targetToken: null }], totals: [] } as never)).toBe(true);
  });

  it("still reads a blank or unknown recording as malformed", () => {
    expect(wellFormedReport({ routes: [{ network: "   ", status: "usdc", targetToken: "0xtarget" }], totals: [] } as never)).toBe(false);
    expect(wellFormedReport({ routes: [{ network: "base", status: "usdc", targetToken: "   " }], totals: [] } as never)).toBe(false);
    expect(wellFormedReport({ routes: [], totals: [{ network: "base", token: "   ", targetToken: "0xtarget", conversions: 1, amountIn: "1", amountOut: "1" }] } as never)).toBe(false);
    expect(wellFormedReport({ routes: [{ network: "base", status: " weird ", targetToken: null }], totals: [] } as never)).toBe(false);
  });
});
