// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const line = (network: string) => ({
  id: "line-1",
  kind: "bridge" as const,
  network,
  token: "0x0000000000000000000000000000000000000001",
  targetToken: "0x0000000000000000000000000000000000000002",
  amountIn: "1000",
  amountOut: "1000",
  txId: "0xsubmitted",
  landedTxId: "0xlanded",
  finalizedAt: "2026-12-10T00:00:00.000Z",
  orderId: "0xorder",
  outcome: "arrived" as const,
});

describe("burn ledger chain spelling", () => {
  it("pages a line whose chain is capitalised or padded", () => {
    const view = ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [line(" Base ")], next: null, balance: null });
    expect(view?.entries[0]?.network).toBe("Base");
  });

  it("still refuses a line on an unknown chain", () => {
    expect(ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [line("mars")], next: null, balance: null })).toBeUndefined();
  });
});
