// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { feeOn, receiptsFrom, type ReceiptItem, type VaultPayment } from "../src/release/record/receipts.ts";

const lower = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const upper = "0x833589FCD6EDB6E08F4C7C32D4F71B54BDA02913";

const payment: VaultPayment = {
  id: "a",
  projectId: "feed",
  network: "base-mainnet",
  month: "2026-10",
  asset: lower,
  decimals: 6,
  net: 100_000_000n,
  tx: `0x${"a".repeat(64)}`,
  indexedAt: "2026-11-01T00:00:00.000Z",
};

const previous: ReceiptItem = {
  anchor: "feed-2026-10",
  url: "https://slop.cash/receipts#feed-2026-10",
  projectId: "feed",
  project: "Feed",
  month: "2026-10",
  network: "base-mainnet",
  networkName: "Base",
  asset: "USDC",
  assetAddress: upper,
  stable: false,
  contributors: 1,
  total: "100",
  fee: "2.04",
  feeExact: true,
  recipients: [],
  own: null,
  privateRecords: false,
  reserved: null,
  firstSentAt: "2026-11-03T00:00:00.000Z",
  lastSentAt: "2026-11-03T00:00:00.000Z",
  publishedAt: "2026-11-03T01:00:00.000Z",
  merges: null,
};

describe("receipt asset identity", () => {
  it("matches a previous receipt whose EVM asset address differs only by case", () => {
    const items = receiptsFrom({
      payments: [payment],
      recipients: new Map([[payment.id, { actor: "55551", login: "user0" }]]),
      projects: new Map([
        [
          "feed",
          {
            id: "feed",
            name: "Feed",
            steward: { github: { type: "User", actorId: "99999" } },
            rewardAsset: { address: lower, symbol: "USDC" },
          },
        ],
      ]),
      totals: new Map([[`feed|${payment.network}|${lower}`, { paid: 100_000_000n, fees: feeOn(100_000_000n), reserved: 0n }]]),
      confirmed: new Set([`${payment.network}:${payment.tx}`]),
      previous: [previous],
      now: new Date("2026-11-10T00:00:00.000Z"),
      teamIds: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0].anchor).toBe(previous.anchor);
    expect(items[0].publishedAt).toBe(previous.publishedAt);
  });
});
