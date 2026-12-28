// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const line = (change: Record<string, unknown>) => ({
  id: "line-1",
  kind: "bridge" as const,
  network: "base",
  token: `0x${"0".repeat(39)}1`,
  targetToken: `0x${"0".repeat(39)}2`,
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

describe("burn ledger invisible ids", () => {
  it("does not let an invisible landed id shadow the submitted transaction", () => {
    for (const landedTxId of ["\u200b\uufeff", "\u0001\u0002\u007f", " \u200b ", "\ufe0f", "\u034f"]) {
      expect(view({ landedTxId })?.entries[0]?.transaction?.id).toBe("0xsubmitted");
    }
  });

  it("shows no transaction or order for invisible-only ids", () => {
    for (const invisible of ["\u200b", "\u0001\u007f"]) {
      const entry = view({ landedTxId: invisible, txId: invisible, orderId: invisible })?.entries[0];
      expect(entry?.transaction).toBeUndefined();
      expect(entry?.order).toBeUndefined();
    }
  });

  it("still prefers a real landed id and shows a real order id", () => {
    const entry = view({})?.entries[0];
    expect(entry?.transaction?.id).toBe("0xlanded");
    expect(entry?.order).toBe("0xorder");
  });
});
