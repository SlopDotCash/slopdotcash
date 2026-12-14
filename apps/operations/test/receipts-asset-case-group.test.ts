// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { expect, test } from "vitest";
import { feeOn, groupKey, receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const lower = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const checksummed = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

test('one EVM asset spelled in two cases is one receipt group (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")', () => {
  expect(groupKey("feed", "2026-10", "base-mainnet", checksummed)).toBe(groupKey("feed", "2026-10", "base-mainnet", lower));
  expect(groupKey("feed", "2026-10", "solana-mainnet", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).not.toBe(groupKey("feed", "2026-10", "solana-mainnet", "epjfwdD5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
  const payments: VaultPayment[] = [
    { id: "p1", projectId: "feed", network: "base-mainnet", month: "2026-10", asset: checksummed, decimals: 6, net: 100_000_000n, tx: `0x${"a".repeat(64)}`, indexedAt: "2026-11-03T00:00:00.000Z" },
    { id: "p2", projectId: "feed", network: "base-mainnet", month: "2026-10", asset: lower, decimals: 6, net: 100_000_000n, tx: `0x${"b".repeat(64)}`, indexedAt: "2026-11-04T00:00:00.000Z" },
  ];
  const totals = { paid: 200_000_000n, fees: feeOn(100_000_000n, "2026-10") * 2n, reserved: 0n };
  const items = receiptsFrom({
    payments,
    recipients: new Map([["p1", { actor: "111", login: "alice" }], ["p2", { actor: "222", login: "bob" }]]),
    projects: new Map([["feed", { name: "Feed" }]]),
    totals: new Map([[`feed|base-mainnet|${lower}`, totals]]),
    confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
    now: new Date("2026-11-10T00:00:00.000Z"),
    teamIds: [],
  });
  expect(items.map((item) => [item.month, item.total, item.contributors, item.privateRecords, item.feeExact])).toEqual([["2026-10", "200", 2, false, true]]);
});
