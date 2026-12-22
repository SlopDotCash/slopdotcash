// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { networkConversions } from "../src/screens/admin/feeReport.ts";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const report = (pad: (value: string) => string) => ({
  routes: [{ network: pad("base"), targetToken: pad(usdc), status: pad("usdc") }],
  totals: [{
    network: pad("base"), token: pad("0x4200000000000000000000000000000000000006"),
    targetToken: pad(usdc), conversions: 2, amountIn: pad("1000000000000000000"), amountOut: pad("1500000"),
  }],
}) as never;

describe("network conversions recording spelling", () => {
  it("groups a padded report the same as an ordinary one", () => {
    expect(networkConversions(report((value) => ` ${value} `))).toEqual(networkConversions(report((value) => value)));
    expect(networkConversions(report((value) => value))[0]?.target).toBe("USDC");
    expect(networkConversions(report((value) => value))[0]?.totals[0]?.converted).toBe("1.5 USDC");
  });

  it("still reads a padded not-converted route as not converted", () => {
    const none = { routes: [{ network: " base ", targetToken: null, status: " not_converted " }], totals: [] } as never;
    expect(networkConversions(none)[0]?.target).toBe("Not converted");
    expect(networkConversions(none)[0]?.none).toBe(false);
  });
});
