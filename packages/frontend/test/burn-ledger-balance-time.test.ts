// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"
import { describe, expect, it } from "vitest";
import { ledgerView } from "../src/kernels/burnLedger.ts";

const view = (blockTime: string) =>
  ledgerView({
    schemaVersion: "1",
    bought: "0",
    burned: "0",
    legs: [],
    lines: [],
    next: null,
    balance: {
      amount: "1000",
      block: "123",
      blockHash: `0x${"a".repeat(64)}`,
      blockTime,
    },
  });

describe("burn ledger finalized balance time", () => {
  it("shows the balance for a real ISO block time", () => {
    expect(view("2026-12-25T10:00:00.000Z")?.balance?.time).toBe("2026-12-25T10:00:00.000Z");
    expect(view("2024-02-29T23:59:59+07:00")?.balance?.time).toBe("2024-02-29T23:59:59+07:00");
  });

  it("shows no balance for a block time on a day that does not exist", () => {
    expect(view("2026-02-30T00:00:00.000Z")?.balance).toBeUndefined();
    expect(view("2025-02-29T00:00:00.000Z")?.balance).toBeUndefined();
    expect(view("2026-12-25T24:00:00.000Z")?.balance).toBeUndefined();
  });

  it("shows no balance for a non-ISO block time", () => {
    expect(view("Dec 25 2026")?.balance).toBeUndefined();
    expect(view("2026-12-25")?.balance).toBeUndefined();
  });
});
