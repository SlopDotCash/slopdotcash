// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const line = (network: string) => ({
  id: "line-1",
  kind: "bridge" as const,
  network,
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

const view = (network: string) =>
  ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs: [], lines: [line(network)], next: null, balance: null });

describe("burn ledger network name", () => {
  it("shows a line whose network is named with capitals, padding or its mainnet key", () => {
    expect(view("Base")?.entries[0]?.network).toBe("Base");
    expect(view(" base ")?.entries[0]?.network).toBe("Base");
    expect(view("base-mainnet")?.entries[0]?.network).toBe("Base");
    expect(view("SOLANA-MAINNET")?.entries[0]?.network).toBe("Solana");
  });

  it("still shows an ordinary line and hides the ledger for an unknown network", () => {
    expect(view("base")?.entries[0]?.network).toBe("Base");
    expect(view("unknown-network")).toBeUndefined();
  });
});
