// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

describe("burn ledger chain spelling", () => {
  it("reads a cased or padded chain name instead of dropping the ledger", () => {
    const view = ledgerView({
      bought: "0",
      burned: "0",
      lines: [{
        id: "line-1", kind: "burn", network: "BASE", finalizedAt: "2026-12-25T00:00:00Z",
        token: "token-x", amountIn: "0", amountOut: "0", outcome: null,
        landedTxId: null, txId: null, orderId: null, targetToken: "token-x",
      }],
      legs: [{ kind: "bridge", network: " base ", token: "token-x", inTransit: "0", refunded: "5" }],
      next: null,
      balance: null,
    } as never);
    expect(view).toBeDefined();
    expect(view?.entries).toHaveLength(1);
    expect(view?.entries[0]?.network).toBe("Base");
    expect(view?.bridgeLegs).toEqual([{ network: "Base", unarrived: "5 base units of token-x refunded" }]);
  });

  it("still drops a ledger naming a genuinely unknown chain", () => {
    const view = ledgerView({
      bought: "0", burned: "0", lines: [],
      legs: [{ kind: "bridge", network: "nowhere", token: "token-x", inTransit: "0", refunded: "5" }],
      next: null, balance: null,
    } as never);
    expect(view).toBeUndefined();
  });
});
