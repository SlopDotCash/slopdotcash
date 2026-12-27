// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { payment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const base = {
  id: "p1",
  projectId: "feed",
  network: "base-mainnet",
  contributionMonth: "2026-10",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  assetDecimals: 6,
  netBase: "100000000",
  transactionId: `0x${"a".repeat(64)}`,
};

describe("vault payment indexedAt", () => {
  it(`keeps a payment stamped with an exact UTC instant (${citation})`, () => {
    expect(payment({ ...base, indexedAt: "2026-11-01T00:00:00.000Z" })?.indexedAt).toBe(
      "2026-11-01T00:00:00.000Z",
    );
    expect(payment({ ...base, indexedAt: "2026-11-01T00:00:00Z" })?.indexedAt).toBe(
      "2026-11-01T00:00:00Z",
    );
  });

  it(`drops a payment whose stamp is not an exact UTC instant (${citation})`, () => {
    for (const indexedAt of [
      "2026-11-01T05:00:00+05:00",
      "2026-11-01",
      "11/01/2026",
      "Nov 1 2026",
      "2026-02-30T00:00:00.000Z",
      "2026-11-01T24:00:00.000Z",
      "2026-11-01T00:00:00.000+00:00",
      1735689600000,
      null,
    ]) {
      expect(payment({ ...base, indexedAt })).toBeNull();
    }
  });
});
