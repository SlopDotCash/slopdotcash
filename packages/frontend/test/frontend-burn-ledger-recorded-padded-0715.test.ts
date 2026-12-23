// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const line = (pad: boolean) => {
  const wrap = (value: string) => (pad ? ` ${value} ` : value);
  return {
    id: wrap("line-1"),
    kind: pad ? " Bridge " : "bridge",
    network: pad ? " Base " : "base",
    token: wrap("0x0000000000000000000000000000000000000001"),
    targetToken: wrap("0x0000000000000000000000000000000000000002"),
    amountIn: wrap("1000"),
    amountOut: wrap("1000"),
    txId: wrap("0xsubmitted"),
    landedTxId: wrap("0xlanded"),
    finalizedAt: wrap("2026-12-10T00:00:00.000Z"),
    orderId: wrap("0xorder"),
    outcome: pad ? " Refunded " : "refunded",
  } as never;
};
const leg = (pad: boolean) => {
  const wrap = (value: string) => (pad ? ` ${value} ` : value);
  return { kind: pad ? " Bridge " : "bridge", network: pad ? " Base " : "base", token: wrap("0x0000000000000000000000000000000000000001"), inTransit: wrap("5"), refunded: wrap("0") } as never;
};
const view = (pad: boolean) => ledgerView({
  schemaVersion: "1",
  bought: pad ? " 0 " : "0",
  burned: pad ? " 0 " : "0",
  legs: [leg(pad)],
  lines: [line(pad)],
  next: pad ? " cursor-2 " : "cursor-2",
  balance: {
    amount: pad ? " 0 " : "0",
    block: pad ? " 123 " : "123",
    blockHash: pad ? ` 0x${"a".repeat(64)} ` : `0x${"a".repeat(64)}`,
    blockTime: pad ? " 2026-12-10T00:00:00.000Z " : "2026-12-10T00:00:00.000Z",
  },
} as never);

describe("burn ledger recording spelling", () => {
  it("pages a padded ledger the same as an ordinary one", () => {
    expect(view(true)).toEqual(view(false));
    expect(view(true)?.entries[0]?.result).toEqual({ kind: "Refunded" });
    expect(view(true)?.bridgeLegs).toHaveLength(1);
    expect(view(true)?.next).toBe("cursor-2");
  });

  it("still pages an ordinary ledger as before", () => {
    expect(view(false)?.entries[0]?.transaction?.id).toBe("0xlanded");
    expect(view(false)?.entries[0]?.order).toBe("0xorder");
    expect(ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [], next: null, balance: null } as never)?.entries).toEqual([]);
  });
});
