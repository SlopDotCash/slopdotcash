import { describe, expect, it } from "vitest";
import { networkConversions } from "../src/screens/admin/feeReport.ts";
const route = (network: string) => ({ network, status: "usdc", targetToken: "0x1" });
describe("fee report duplicate route", () => {
  it("a network route named twice shows once", () => {
    const report = { routes: [route("base"), route("base"), route("ethereum")], totals: [] } as never;
    expect(networkConversions(report).map((entry) => entry.network)).toEqual(["base", "ethereum"]);
    const distinct = { routes: [route("base"), route("ethereum")], totals: [] } as never;
    expect(networkConversions(distinct)).toHaveLength(2);
  });
});
