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

  it("shows no balance for a non-canonical block or block time", () => {
    const balance = (change: Record<string, unknown>) =>
      ledgerView({
        schemaVersion: "1",
        bought: "0",
        burned: "0",
        legs: [],
        lines: [],
        next: null,
        balance: {
          amount: "1000",
          block: "123",
          blockHash: `0x${"a".repeat(64)}`,
          blockTime: "2026-12-10T00:00:00.000Z",
          ...change,
        },
      })?.balance;
    expect(balance({})).toBeDefined();
    expect(balance({ block: "000123" })).toBeUndefined();
    expect(balance({ blockTime: "2026-02-30T00:00:00.000Z" })).toBeUndefined();
    expect(balance({ blockTime: "2026-12-10" })).toBeUndefined();
  });

  it("shows no order for a blank order id", () => {
    for (const orderId of ["", "   ", null]) {
      expect(view({ orderId })?.entries[0]?.order).toBeUndefined();
    }
  });
});
