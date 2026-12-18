// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const line = (id: string) => ({
  id,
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
});

const view = (ids: string[]) =>
  ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: ids.map(line), next: null, balance: null });

describe("burn ledger entry ids", () => {
  it("shows distinct entries", () => {
    expect(view(["line-1", "line-2"])?.entries.map((entry) => entry.id)).toEqual(["line-1", "line-2"]);
  });

  it("refuses a page that repeats an entry id instead of showing the send twice", () => {
    expect(view(["line-1", "line-1"])).toBeUndefined();
  });
});
