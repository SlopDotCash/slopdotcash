// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const leg = (change: Record<string, unknown>) => ({
  network: "base",
  kind: "bridge",
  token: "0x0000000000000000000000000000000000000001",
  sends: 1,
  amountIn: "1000",
  amountOut: "1000",
  inTransit: "1000",
  refunded: "0",
  ...change,
});

const view = (legs: ReadonlyArray<Record<string, unknown>>) =>
  ledgerView({ schemaVersion: "1", bought: "0", burned: "0", legs, lines: [], next: null, balance: null } as never);

describe("burn ledger bridge legs", () => {
  it("shows one bridge leg per network and token", () => {
    expect(view([leg({})])?.bridgeLegs).toHaveLength(1);
    expect(view([leg({}), leg({ token: "0x0000000000000000000000000000000000000002" })])?.bridgeLegs).toHaveLength(2);
  });

  it("refuses a repeated bridge leg for the same network and token, in either address case", () => {
    expect(view([leg({}), leg({})])).toBeUndefined();
    expect(view([leg({ token: "0xABCDEF0000000000000000000000000000000001" }), leg({ token: "0xabcdef0000000000000000000000000000000001" })])).toBeUndefined();
  });
});
