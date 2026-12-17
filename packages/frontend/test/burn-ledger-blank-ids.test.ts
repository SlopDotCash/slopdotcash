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

describe("burn ledger transaction and order ids", () => {
  it("prefers the landed transaction and shows the order", () => {
    const entry = view({})?.entries[0];
    expect(entry?.transaction?.id).toBe("0xlanded");
    expect(entry?.order).toBe("0xorder");
  });

  it("does not let a blank landed id shadow the submitted transaction", () => {
    for (const landedTxId of ["", "   "]) {
      expect(view({ landedTxId })?.entries[0]?.transaction?.id).toBe("0xsubmitted");
    }
    expect(view({ landedTxId: null })?.entries[0]?.transaction?.id).toBe("0xsubmitted");
  });

  it("shows no transaction when both ids are blank", () => {
    for (const txId of ["", "   ", null]) {
      expect(view({ landedTxId: "", txId })?.entries[0]?.transaction).toBeUndefined();
    }
  });

  it("trims padded transaction and order ids before showing them", () => {
    const entry = view({ landedTxId: " 0xlanded ", orderId: " 0xorder " })?.entries[0];
    expect(entry?.transaction?.id).toBe("0xlanded");
    expect(entry?.order).toBe("0xorder");
  });

  it("shows no order for a blank order id", () => {
    for (const orderId of ["", "   ", null]) {
      expect(view({ orderId })?.entries[0]?.order).toBeUndefined();
    }
  });
});

describe("burn ledger next cursor", () => {
  it("offers no older page for a blank next cursor", () => {
    for (const next of ["", "   "]) {
      expect(ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [], next, balance: null })?.next).toBeNull();
    }
    expect(ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [], next: "cursor-1", balance: null })?.next).toBe("cursor-1");
    expect(ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [], next: null, balance: null })?.next).toBeNull();
  });
});
