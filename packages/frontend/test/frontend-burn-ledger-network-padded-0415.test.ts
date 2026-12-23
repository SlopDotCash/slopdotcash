// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";
const line = (change: Record<string, unknown>) => ({
  id: "line-1",
  kind: "bridge" as const,
  network: "base",
  token: "XYZ",
  targetToken: "XYZ",
  amountIn: "1000",
  amountOut: "1000",
  txId: "0xsubmitted",
  landedTxId: "0xlanded",
  finalizedAt: "2026-12-10T00:00:00.000Z",
  orderId: "0xorder",
  outcome: "arrived" as const,
  ...change,
});
const view = (change: Record<string, unknown>, legs: ReadonlyArray<Record<string, unknown>> = []) =>
  ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs, lines: [line(change)], next: null, balance: null } as never);
describe("burn ledger network recorded padded", () => {
  it("still pages the send under its chain", () => {
    expect(view({})?.entries[0]?.network).toBe("Base");
    expect(view({ network: " Base " })?.entries[0]?.network).toBe("Base");
    expect(view({ network: "BASE" })?.entries[0]?.network).toBe("Base");
    expect(view({ network: "\tbase\n" })?.entries[0]?.transaction?.url).toBe(view({})?.entries[0]?.transaction?.url);
    const withLeg = view({}, [{ kind: "bridge", network: " Solana ", token: "XYZ", inTransit: "5", refunded: "0" }]);
    expect(withLeg?.bridgeLegs[0]?.network).toBe("Solana");
    expect(withLeg?.bridgeLegs[0]?.unarrived).toContain("in transit");
  });
  it("still shows nothing for an unknown or blank network", () => {
    expect(view({ network: " nowhere " })).toBeUndefined();
    expect(view({ network: "" })).toBeUndefined();
    expect(view({}, [{ kind: "bridge", network: " nowhere ", token: "XYZ", inTransit: "5", refunded: "0" }])).toBeUndefined();
  });
});
