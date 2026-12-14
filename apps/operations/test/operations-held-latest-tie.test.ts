// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { heldOnLatest, type ReceiptItem } from "../src/release/record/receipts.ts";

const item = (anchor: string, month: string): ReceiptItem => ({
  anchor, url: `https://example.com/#${anchor}`, projectId: "feed", project: "Feed", month,
  network: "base-mainnet", networkName: "Base", asset: "USDC",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", stable: true, contributors: 1,
  total: "1.00", fee: "0.02", feeExact: true, recipients: [], own: null, privateRecords: false,
  reserved: "10.00", firstSentAt: "2026-12-01T00:00:00.000Z", lastSentAt: "2026-12-01T00:00:00.000Z",
  publishedAt: "2026-12-02T00:00:00.000Z", merges: null,
});

describe("operations receipt held amount", () => {
  it("receipts tied for the latest month both keep the held amount", () => {
    const items = heldOnLatest([item("oct", "2026-10"), item("nov-a", "2026-11"), item("nov-b", "2026-11")]);
    expect(items.map((entry) => [entry.anchor, entry.reserved])).toEqual([
      ["oct", null],
      ["nov-a", "10.00"],
      ["nov-b", "10.00"],
    ]);
  });
});
