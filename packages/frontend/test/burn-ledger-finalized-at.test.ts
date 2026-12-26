// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const line = (change: Record<string, unknown>) => ({
  id: "line-1",
  kind: "bridge" as const,
  network: "base",
  token: "0x0000000000000000000000000000000000000001",
  targetToken: "0x0000000000000000000000000000000000000002",
  amountIn: "1000",
  amountOut: "1000",
  txId: "0xsubmitted",
  landedTxId: "0xlanded",
  finalizedAt: "2026-12-10T00:00:00.000Z",
  orderId: "0xorder",
  outcome: "arrived" as const,
  ...change,
});

const view = (change: Record<string, unknown>) =>
  ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [line(change)], next: null, balance: null });

describe("burn ledger finalized time", () => {
  it("pages a line whose finalizedAt parses", () => {
    expect(view({})?.entries[0]?.finalizedAt).toBe("2026-12-10T00:00:00.000Z");
  });

  it("refuses the view when finalizedAt does not parse", () => {
    for (const finalizedAt of ["", "not-a-date", "2026-13-45T00:00:00.000Z"]) {
      expect(view({ finalizedAt })).toBeUndefined();
    }
  });
});
