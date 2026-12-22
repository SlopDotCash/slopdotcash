// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { wellFormedReport } from "../src/screens/admin/feeReport.ts";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const report = (pad: (value: string) => string) => ({
  routes: [{ network: pad("base"), targetToken: pad(usdc), status: pad("usdc") }],
  totals: [{
    network: pad("base"), token: pad("0x4200000000000000000000000000000000000006"),
    targetToken: pad(usdc), conversions: 2, amountIn: pad("1000000000000000000"), amountOut: pad("3150250000"),
  }],
}) as never;

describe("fee report recording spelling", () => {
  it("reads a padded report as well-formed the same as an ordinary one", () => {
    expect(wellFormedReport(report((value) => ` ${value} `))).toBe(true);
    expect(wellFormedReport(report((value) => value))).toBe(true);
  });

  it("still reads a report whose token is only padding as malformed", () => {
    const blank = report((value) => value) as { totals: Array<{ token: string }> };
    blank.totals[0]!.token = "   ";
    expect(wellFormedReport(blank as never)).toBe(false);
  });
});
