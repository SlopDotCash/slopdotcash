// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const view = (finalizedAt: string) =>
  ledgerView({
    schemaVersion: "1",
    bought: "0",
    burned: "0",
    legs: [],
    lines: [{
      id: "line-1",
      kind: "bridge" as const,
      network: "base",
      token: "0x0000000000000000000000000000000000000001",
      targetToken: "0x0000000000000000000000000000000000000002",
      amountIn: "1000",
      amountOut: "1000",
      txId: "0xsubmitted",
      landedTxId: "0xlanded",
      finalizedAt,
      orderId: "0xorder",
      outcome: "arrived" as const,
    }],
    next: null,
    balance: null,
  });

describe("burn ledger finalized day", () => {
  it("pages a send finalized on a day that exists, leap day included", () => {
    expect(view("2026-12-10T00:00:00.000Z")?.entries).toHaveLength(1);
    expect(view("2024-02-29T00:00:00.000Z")?.entries).toHaveLength(1);
  });

  it("refuses a send finalized on a day that does not exist", () => {
    for (const finalizedAt of ["2026-02-30T00:00:00.000Z", "2026-04-31T00:00:00.000Z", "2026-02-29T00:00:00.000Z"]) {
      expect(view(finalizedAt)).toBeUndefined();
    }
  });
});
