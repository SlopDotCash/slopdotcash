// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const ledger = (padded: boolean) => ({
  bought: padded ? " 0 " : "0",
  burned: padded ? " 0 " : "0",
  lines: [{
    id: padded ? " line-1 " : "line-1",
    kind: padded ? " Burn " : "burn",
    network: padded ? " Base " : "base",
    finalizedAt: padded ? " 2026-12-22T12:00:00Z " : "2026-12-22T12:00:00Z",
    amountIn: padded ? " 1000 " : "1000",
    amountOut: "0",
    token: padded ? " 0xabc " : "0xabc",
    targetToken: "0xabc",
    outcome: null,
    landedTxId: null,
    txId: padded ? " tx-1 " : "tx-1",
    orderId: null,
  }],
  legs: [],
  next: padded ? " cursor-2 " : "cursor-2",
  balance: null,
});

describe("burn ledger recording spelling", () => {
  it("pages a padded ledger the same as an ordinary one", () => {
    expect(ledgerView(ledger(true) as never)).toEqual(ledgerView(ledger(false) as never));
    expect(ledgerView(ledger(false) as never)?.entries).toHaveLength(1);
    expect(ledgerView(ledger(false) as never)?.next).toBe("cursor-2");
  });

  it("still yields no view for an unknown network", () => {
    const unknown = ledger(true);
    unknown.lines[0]!.network = " nowhere ";
    expect(ledgerView(unknown as never)).toBeUndefined();
  });
});
