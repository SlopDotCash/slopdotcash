// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";
const usdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const hash = `0x${"a".repeat(64)}`;
const ledgerOf = (padded: boolean) =>
  ({
    bought: padded ? " 1500000000000000000 " : "1500000000000000000",
    burned: "500000000000000000",
    lines: [
      {
        id: padded ? " line-1 " : "line-1",
        kind: padded ? " Burn " : "burn",
        network: padded ? " Base " : "base",
        finalizedAt: "2026-12-01T00:00:00Z",
        amountIn: padded ? " 1500000 " : "1500000",
        amountOut: "0",
        token: padded ? ` ${usdc} ` : usdc,
        targetToken: usdc,
        outcome: null,
        orderId: null,
        landedTxId: padded ? " 0xabc " : "0xabc",
        txId: null,
      },
      {
        id: "line-2",
        kind: padded ? "BRIDGE" : "bridge",
        network: padded ? "BASE" : "base",
        finalizedAt: "2026-12-01T01:00:00Z",
        amountIn: "2500000",
        amountOut: "0",
        token: usdc,
        targetToken: usdc,
        outcome: padded ? " Refunded " : "refunded",
        orderId: padded ? " order-1 " : "order-1",
        landedTxId: null,
        txId: "0xdef",
      },
    ],
    legs: [
      {
        kind: padded ? " Bridge " : "bridge",
        network: padded ? " Base " : "base",
        token: padded ? ` ${usdc} ` : usdc,
        inTransit: padded ? " 1500000 " : "1500000",
        refunded: "500000",
      },
    ],
    next: null,
    balance: {
      amount: padded ? " 2000000000000000000 " : "2000000000000000000",
      block: padded ? " 123 " : "123",
      blockHash: padded ? ` ${hash} ` : hash,
      blockTime: "2026-12-01T02:00:00Z",
    },
  }) as unknown as Parameters<typeof ledgerView>[0];
describe("ledger view recording spelling", () => {
  it("shows a padded ledger the same as an ordinary one", () => {
    expect(ledgerView(ledgerOf(true))).toEqual(ledgerView(ledgerOf(false)));
  });
  it("still shows an ordinary ledger as before", () => {
    const view = ledgerView(ledgerOf(false));
    expect(view?.bought).toBe("1.5 SLOP");
    expect(view?.burned).toBe("0.5 SLOP");
    expect(view?.entries).toEqual([
      {
        id: "line-1", kind: "burn", network: "Base", finalizedAt: "2026-12-01T00:00:00Z",
        amount: "1.5 USDC", result: { kind: "None" }, order: undefined,
        transaction: { id: "0xabc", url: "https://basescan.org/tx/0xabc" },
      },
      {
        id: "line-2", kind: "bridge", network: "Base", finalizedAt: "2026-12-01T01:00:00Z",
        amount: "2.5 USDC", result: { kind: "Refunded" }, order: "order-1",
        transaction: { id: "0xdef", url: "https://basescan.org/tx/0xdef" },
      },
    ]);
    expect(view?.bridgeLegs).toEqual([{ network: "Base", unarrived: "1.5 USDC in transit · 0.5 USDC refunded" }]);
    expect(view?.balance).toEqual({ amount: "2 SLOP", block: "123", time: "2026-12-01T02:00:00Z" });
    const unknown = ledgerOf(false) as unknown as { lines: Array<Record<string, unknown>> };
    unknown.lines[0] = { ...unknown.lines[0], network: "nowhere" };
    expect(ledgerView(unknown as unknown as Parameters<typeof ledgerView>[0])).toBeUndefined();
  });
});
