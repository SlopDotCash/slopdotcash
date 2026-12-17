import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";
describe("cased ledger network", () => {
  it("a cased ledger network still names its chain", () => {
    const line = { id: "line-1", kind: "burn", network: " Robinhood ", finalizedAt: "2026-12-17T00:00:00.000Z", amountIn: "0", amountOut: "0", token: "0x0000000000000000000000000000000000000001", landedTxId: null, txId: null };
    const view = ledgerView({ bought: "0", burned: "0", lines: [line], legs: [], next: null, balance: null } as never);
    expect(view?.entries.map((entry) => entry.id)).toEqual(["line-1"]);
    expect(ledgerView({ bought: "0", burned: "0", lines: [{ ...line, network: "nowhere" }], legs: [], next: null, balance: null } as never)).toBeUndefined();
  });
});
