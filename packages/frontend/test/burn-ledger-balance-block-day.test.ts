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
    balance: { amount: "0", block: "123", blockHash: `0x${"a".repeat(64)}`, blockTime },
  });

describe("burn ledger balance block day", () => {
  it("shows a balance read on a day that exists, leap day included", () => {
    expect(view("2026-12-10T00:00:00.000Z")?.balance?.time).toBe("2026-12-10T00:00:00.000Z");
    expect(view("2024-02-29T00:00:00.000Z")?.balance?.time).toBe("2024-02-29T00:00:00.000Z");
  });

  it("shows no balance read on a day that does not exist", () => {
    for (const blockTime of ["2026-02-30T00:00:00.000Z", "2026-04-31T00:00:00.000Z", "2026-02-29T00:00:00.000Z"]) {
      expect(view(blockTime)?.balance).toBeUndefined();
    }
  });
});
