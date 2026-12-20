// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const ledger = (network: string) =>
  ({
    bought: "0",
    burned: "0",
    lines: [
      {
        id: "line-1",
        kind: "burn",
        network,
        finalizedAt: "2026-12-01T00:00:00.000Z",
        token: "0x0000000000000000000000000000000000000000",
        amountIn: "0",
        amountOut: "0",
        landedTxId: null,
        txId: null,
        orderId: null,
        outcome: null,
        targetToken: "0x0000000000000000000000000000000000000000",
      },
    ],
    legs: [],
    next: null,
    balance: null,
  }) as unknown as Parameters<typeof ledgerView>[0];

describe("burn ledger network recorded padded or in another case", () => {
  it("keeps the ledger view", () => {
    expect(ledgerView(ledger(" Base "))?.entries[0]?.network).toBe("Base");
    expect(ledgerView(ledger("SOLANA"))?.entries[0]?.network).toBe("Solana");
  });

  it("still drops an unknown network", () => {
    expect(ledgerView(ledger("unknown"))).toBeUndefined();
  });
});
