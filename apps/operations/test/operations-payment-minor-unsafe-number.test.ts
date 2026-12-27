// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { payment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

function row(netBase: unknown) {
  return {
    id: "pay-1",
    projectId: "slop",
    network: "base-mainnet",
    assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    transactionId: `0x${"a".repeat(64)}`,
    assetDecimals: 6,
    netBase,
    indexedAt: "2026-11-01T00:00:00.000Z",
    contributionMonth: "2026-11",
  };
}

describe("vault payment minor units", () => {
  it(`accepts exact minor units as a string or a safe-integer number (${citation})`, () => {
    expect(payment(row("9007199254740993"))?.net).toBe(9007199254740993n);
    expect(payment(row(1234567))?.net).toBe(1234567n);
    expect(payment(row(Number.MAX_SAFE_INTEGER))?.net).toBe(BigInt(Number.MAX_SAFE_INTEGER));
  });

  it(`does not publish a minor-unit number a double cannot carry exactly (${citation})`, () => {
    // 9007199254740993 already reads back as ...992 as a JS number, and
    // 123456789012345670000 is a rounded double; only the string form is exact.
    for (const netBase of [9007199254740993, 123456789012345670000, 1.5, -1, Number.NaN]) {
      expect(payment(row(netBase))).toBeNull();
    }
  });
});
