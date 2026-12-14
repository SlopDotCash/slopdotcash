// spec/fees/conversion.md, "A claim delivers the accrued amount to the configured fee wallet and shares the native budget"
import { describe, expect, it } from "vitest";
import { feesClaimedLogs, transferLogs } from "../src/claims/escrowAbi.ts";

describe("escrow logs", () => {
  it("matches nothing for a blank vault or asset", () => {
    const log = { address: "", topics: [], data: "0x" as const };
    expect(feesClaimedLogs([log], "")).toEqual([]);
    expect(transferLogs([log], " ")).toEqual([]);
  });
});
