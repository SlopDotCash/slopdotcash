import { describe, expect, it } from "vitest";
import { networkConversions, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const report = (status: string, targetToken: string | null) =>
  ({ routes: [{ network: "base", status, targetToken }], totals: [] }) as never;

describe("a fee route recorded with hyphens or capitals", () => {
  it("still reads as well-formed", () => {
    expect(wellFormedReport(report("not-converted", null))).toBe(true);
    expect(wellFormedReport(report("Not Converted", null))).toBe(true);
    expect(wellFormedReport(report("not_converted", null))).toBe(true);
    expect(wellFormedReport(report("USDC", "0xabc"))).toBe(true);
  });
  it("still names its target", () => {
    expect(networkConversions(report("not-converted", null))[0].target).toBe("Not converted");
    expect(networkConversions(report("USDC", "0xabc"))[0]).toMatchObject({ target: "USDC", none: true });
  });
  it("still rejects a not-converted route naming a target token", () => {
    expect(wellFormedReport(report("not-converted", "0xabc"))).toBe(false);
  });
});
