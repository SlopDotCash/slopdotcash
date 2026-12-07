// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const pay = (id: string, month: string, net: bigint, tx: string, at: string): VaultPayment => ({
  id, projectId: "feed", network: "solana-mainnet", month, asset: USDC_SOL, decimals: 6, net, tx, indexedAt: at,
});

describe("Release receipt reserved amount", () => {
  it(`shows the project-wide held amount only on the latest month receipt (${citation})`, () => {
    const payments = [
      pay("p-oct", "2026-10", 107_560_000n, "sigOct", "2026-11-18T04:10:16.706Z"),
      pay("p-nov", "2026-11", 375_840_000n, "sigNov", "2026-12-06T01:05:24.099Z"),
    ];
    const items = receiptsFrom({
      payments,
      recipients: new Map([
        ["p-oct", { actor: "111", login: "alice" }],
        ["p-nov", { actor: "222", login: "bob" }],
      ]),
      projects: new Map([["feed", { name: "Feed" }]]),
      totals: new Map([[`feed|solana-mainnet|${USDC_SOL}`, { paid: 483_400_000n, fees: 9_865_000n, reserved: 102_326_112n }]]),
      confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
      now: new Date("2026-12-07T01:48:02.661Z"),
    });
    expect(items.map((r) => [r.month, r.total, r.reserved])).toEqual([
      ["2026-10", "107.56", null],
      ["2026-11", "375.84", "102.33"],
    ]);
  });
});
