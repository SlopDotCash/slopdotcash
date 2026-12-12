// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { payment } from "../src/release/record/receipts.ts";

const base = {
  id: "p-1",
  projectId: "feed",
  network: "base-mainnet",
  contributionMonth: "2026-11",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  assetDecimals: 18,
  transactionId: `0x${"a".repeat(64)}`,
  indexedAt: "2026-11-18T04:10:16.706Z",
};

describe("Release receipt minor units", () => {
  it("refuses a numeric net amount too large to be exact, keeps the string form exact", () => {
    // 9007199254740993 cannot survive JSON.parse as a number: it arrives as
    // 9007199254740992, so accepting it would publish a receipt one minor
    // unit short. The same amount as a string is exact and must be kept.
    expect(payment({ ...base, netBase: 9007199254740993 })).toBeNull();
    expect(payment({ ...base, netBase: "9007199254740993" })?.net).toBe(9007199254740993n);
    expect(payment({ ...base, netBase: 5000000 })?.net).toBe(5000000n);
    expect(payment({ ...base, netBase: "5000000" })?.net).toBe(5000000n);
  });
});
