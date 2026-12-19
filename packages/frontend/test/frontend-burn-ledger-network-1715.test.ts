// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

describe("burn ledger networks", () => {
  it("shows a line whose network is recorded in another case or padded", () => {
    const view = ledgerView({
      schemaVersion: "1",
      bought: "0",
      burned: "0",
      legs: [],
      lines: [{
        id: "line-1",
        kind: "bridge",
        network: " Base ",
        token: "0x0000000000000000000000000000000000000001",
        targetToken: "0x0000000000000000000000000000000000000002",
        amountIn: "1000",
        amountOut: "1000",
        txId: "0xsubmitted",
        landedTxId: "0xlanded",
        finalizedAt: "2026-12-10T00:00:00.000Z",
        orderId: "0xorder",
        outcome: "arrived",
      }],
      next: null,
      balance: null,
    } as never);
    expect(view?.entries[0]?.network).toBe("Base");
    expect(view?.entries[0]?.transaction?.url).toBe("https://basescan.org/tx/0xlanded");
  });
});
