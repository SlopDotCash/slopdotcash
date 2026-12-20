import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const line = (change: Record<string, unknown>) => ({
  id: "line-1",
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
  ...change,
});

const view = (change: Record<string, unknown>) =>
  ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [line(change)], next: null, balance: null } as never);

describe("burn ledger bridge outcome", () => {
  it("shows only known outcomes", () => {
    expect(view({})?.entries[0]?.result.kind).toBe("Received");
    expect(view({ outcome: "refunded" })?.entries[0]?.result.kind).toBe("Refunded");
    expect(view({ outcome: null })?.entries[0]?.result.kind).toBe("InTransit");
  });

  it("does not read an unknown outcome or kind as received", () => {
    for (const outcome of ["failed", "pending", "", "ARRIVED"]) {
      expect(view({ outcome })).toBeUndefined();
    }
    expect(view({ kind: "transfer" })).toBeUndefined();
  });
});
