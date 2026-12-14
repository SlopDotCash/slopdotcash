// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { assert, describe, it } from "@effect/vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString();
const line = (id: string, finalizedAt: string) => ({
  id,
  finalizedAt,
  network: "solana-mainnet" as const,
  amount: "1",
  signature: "sig-" + id,
  explorerUrl: null,
});
const ledger = (lines: ReturnType<typeof line>[], next: string | null = null) => ({
  schemaVersion: "1" as const,
  lines,
  bought: "0",
  burned: "0",
  legs: [],
  balance: "0",
  next,
});

describe("burn ledger page", () => {
  it("accepts newest-first unique sends and a full page whose next names its last send", () => {
    assert.isDefined(ledgerView(ledger([line("2", at(20)), line("1", at(10))])));
    const full = Array.from({ length: 100 }, (_, i) => line(String(100 - i), at(1000 - i)));
    const last = full[99]!;
    const next = "9999999999999." + String(Date.parse(last.finalizedAt)) + "." + last.id;
    assert.isDefined(ledgerView(ledger(full, next)));
  });

  it("refuses duplicate, out-of-order and non-positive finalized sends", () => {
    assert.isUndefined(ledgerView(ledger([line("1", at(20)), line("1", at(10))])));
    assert.isUndefined(ledgerView(ledger([line("1", at(10)), line("2", at(20))])));
    assert.isUndefined(ledgerView(ledger([line("1", "1970-01-01T00:00:00.000Z")])));
    assert.isUndefined(ledgerView(ledger([line("1", "not-a-time")])));
  });

  it("orders equal finalized times by sequence descending and refuses a next the server would refuse", () => {
    assert.isDefined(ledgerView(ledger([line("2", at(10)), line("1", at(10))])));
    assert.isUndefined(ledgerView(ledger([line("1", at(10)), line("2", at(10))])));
    const full = Array.from({ length: 100 }, (_, i) => line(String(100 - i), at(1000 - i)));
    const last = full[99]!;
    const before = Date.parse(last.finalizedAt);
    assert.isUndefined(ledgerView(ledger(full, String(before - 1) + "." + String(before) + "." + last.id)));
  });

  it("refuses an overlong page and a next that is not a full page ending at its last send", () => {
    const over = Array.from({ length: 101 }, (_, i) => line(String(101 - i), at(2000 - i)));
    assert.isUndefined(ledgerView(ledger(over)));
    assert.isUndefined(ledgerView(ledger([line("1", at(10))], "9999999999999." + String(Date.parse(at(10))) + ".1")));
    const full = Array.from({ length: 100 }, (_, i) => line(String(100 - i), at(1000 - i)));
    assert.isUndefined(ledgerView(ledger(full, "9999999999999.1.1")));
    assert.isUndefined(ledgerView(ledger(full, "bogus")));
  });
});
