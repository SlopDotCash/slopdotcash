// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";
type Ledger = Parameters<typeof ledgerView>[0];
const zero = "0x0000000000000000000000000000000000000000";
const ledgerOf = (padded: boolean, outcome = "arrived"): Ledger => {
  const pad = (value: string): string => (padded ? ` ${value} ` : value);
  const shout = (value: string): string => (padded ? ` ${value.toUpperCase()} ` : value);
  return {
    schemaVersion: "1",
    bought: pad("1000000000000000000"),
    burned: pad("2000000000000000000"),
    legs: [{
      network: shout("base"),
      kind: shout("bridge"),
      token: pad(zero),
      sends: 1,
      amountIn: "0",
      amountOut: "0",
      inTransit: pad("1000000000000000000"),
      refunded: pad("0"),
    }],
    lines: [{
      id: pad("line-1"),
      kind: shout("bridge"),
      network: shout("base"),
      token: pad(zero),
      targetToken: pad(zero),
      amountIn: pad("1000000000000000000"),
      amountOut: pad("2000000000000000000"),
      txId: pad("0xabc"),
      landedTxId: null,
      finalizedAt: pad("2026-12-23T00:00:00.000Z"),
      orderId: pad("order-1"),
      outcome: shout(outcome),
    }],
    next: pad("next-1"),
    balance: {
      amount: pad("1000000000000000000"),
      block: pad("123"),
      blockHash: pad(`0x${"a".repeat(64)}`),
      blockTime: pad("2026-12-23T00:00:00.000Z"),
    },
  } as unknown as Ledger;
};
describe("burn ledger recording spelling", () => {
  it("reads a padded ledger the same as an ordinary one", () => {
    expect(ledgerView(ledgerOf(true))).toEqual(ledgerView(ledgerOf(false)));
    expect(ledgerView(ledgerOf(true))?.entries[0]).toMatchObject({
      id: "line-1",
      kind: "bridge",
      network: "Base",
      amount: "1 ETH",
      result: { kind: "Received", amount: "2 ETH" },
      order: "order-1",
    });
    expect(ledgerView(ledgerOf(true))?.bridgeLegs).toEqual([{ network: "Base", unarrived: "1 ETH in transit" }]);
    expect(ledgerView(ledgerOf(true, "refunded"))).toEqual(ledgerView(ledgerOf(false, "refunded")));
    expect(ledgerView(ledgerOf(true, "refunded"))?.entries[0]?.result).toEqual({ kind: "Refunded" });
  });
  it("still reads an ordinary ledger as before", () => {
    expect(ledgerView(ledgerOf(false))?.entries[0]?.network).toBe("Base");
    expect(ledgerView(ledgerOf(false))?.next).toBe("next-1");
    const unknown = { ...ledgerOf(false), lines: ledgerOf(false).lines.map((line) => ({ ...line, network: "nowhere" })) };
    expect(ledgerView(unknown as Ledger)).toBeUndefined();
  });
});
