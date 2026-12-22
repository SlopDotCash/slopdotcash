// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const ledger = (pad: (value: string) => string) =>
  ({
    bought: pad("0"),
    burned: pad("0"),
    lines: [
      {
        id: pad("line-1"),
        kind: pad("bridge"),
        network: pad("base"),
        finalizedAt: pad("2026-12-01T00:00:00.000Z"),
        token: pad("0x0000000000000000000000000000000000000000"),
        amountIn: pad("0"),
        amountOut: pad("0"),
        landedTxId: null,
        txId: pad("tx-1"),
        orderId: pad("order-1"),
        outcome: pad("refunded"),
        targetToken: pad("0x0000000000000000000000000000000000000000"),
      },
    ],
    legs: [{ kind: pad("bridge"), network: pad("base"), token: pad("0x0000000000000000000000000000000000000000"), inTransit: pad("0"), refunded: pad("0") }],
    next: pad("cursor-1"),
    balance: {
      amount: pad("0"), block: pad("123"),
      blockHash: pad(`0x${"a".repeat(64)}`), blockTime: pad("2026-12-01T00:00:00.000Z"),
    },
  }) as unknown as Parameters<typeof ledgerView>[0];
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("burn ledger recording spelling", () => {
  it("shows a padded ledger the same as an ordinary one", () => {
    expect(ledgerView(ledger(padded))).toEqual(ledgerView(ledger(plain)));
    expect(ledgerView(ledger(plain))?.entries[0]?.result).toEqual({ kind: "Refunded" });
    expect(ledgerView(ledger(plain))?.next).toBe("cursor-1");
  });

  it("still drops an unknown network", () => {
    const unknown = ledger(plain) as { lines: Array<{ network: string }> };
    unknown.lines[0]!.network = "unknown";
    expect(ledgerView(unknown as never)).toBeUndefined();
  });
});
