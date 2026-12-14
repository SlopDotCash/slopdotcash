// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { payment } from "../src/release/record/receipts.ts";

function row(indexedAt: string): unknown {
  return {
    id: "pay-1", projectId: "feed", network: "base-mainnet", contributionMonth: "2026-10",
    assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", assetDecimals: 6,
    netBase: "100000000", transactionId: `0x${"a".repeat(64)}`, indexedAt,
  };
}

describe("payment indexedAt", () => {
  it("keeps the canonical UTC instant", () => {
    expect(payment(row("2026-11-02T00:00:00.000Z"))?.indexedAt).toBe("2026-11-02T00:00:00.000Z");
  });

  it("refuses an instant spelled in another form", () => {
    for (const indexedAt of ["2026-11-02T09:00:00.000+09:00", "2026-11-02T00:00:00Z", "2026-11-02", "Nov 2 2026", "2026-02-30T00:00:00.000Z"]) {
      expect(payment(row(indexedAt)), indexedAt).toBeNull();
    }
  });
});
