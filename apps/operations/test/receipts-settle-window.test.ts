// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { SETTLE_MS, feeOn, receiptsFrom, type ReceiptItem, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

function makePayment(id: string, indexedAt: string): VaultPayment {
  return {
    id,
    projectId: "vault-demo",
    network: "base-mainnet",
    month: "2026-11",
    asset: BASE_USDC,
    decimals: 6,
    net: 50_000_000n,
    tx: `0x${id.padStart(64, "0")}`,
    indexedAt,
  };
}

function runReceipts(
  rows: ReadonlyArray<VaultPayment>,
  now: Date,
  options: { readonly previous?: ReadonlyArray<ReceiptItem>; readonly ownIds?: ReadonlySet<string> } = {},
) {
  const recipients = new Map(
    rows.map((row, idx) => [
      row.id,
      options.ownIds?.has(row.id)
        ? { actor: "90001", login: "steward" }
        : { actor: String(70_001 + idx), login: `contrib${String(idx)}` },
    ]),
  );
  const netTotal = rows.reduce((sum, row) => sum + row.net, 0n);
  return receiptsFrom({
    payments: rows,
    recipients,
    projects: new Map([
      ["vault-demo", { id: "vault-demo", name: "Vault Demo", steward: { github: { type: "User", actorId: "90001" } } }],
    ]),
    totals: new Map([
      [`vault-demo|base-mainnet|${BASE_USDC}`, { paid: netTotal, fees: feeOn(netTotal, "2026-11"), reserved: 0n }],
    ]),
    confirmed: new Set(rows.map((row) => `${row.network}:${row.tx}`)),
    previous: options.previous,
    now,
    teamIds: [],
  });
}

describe("receipt settle window", () => {
  it(`refuses to publish a new receipt when any row has an unparseable or blank indexedAt (${citation})`, () => {
    const now = new Date("2026-11-10T01:00:00.000Z");
    expect(runReceipts([makePayment("1", "")], now)).toEqual([]);
    expect(runReceipts([makePayment("2", "not-a-timestamp")], now)).toEqual([]);
    expect(
      runReceipts(
        [
          makePayment("3", new Date(now.getTime() - 5 * 60 * 1000).toISOString()),
          makePayment("4", "invalid-date"),
        ],
        now,
      ),
    ).toEqual([]);
    expect(
      runReceipts(
        [
          makePayment("5", new Date(now.getTime() - 5 * 60 * 1000).toISOString()),
          makePayment("6", "invalid-own-date"),
        ],
        now,
        { ownIds: new Set(["6"]) },
      ),
    ).toEqual([]);
  });

  it(`publishes a new receipt only once the newest valid indexedAt reaches SETTLE_MS (${citation})`, () => {
    const indexedMs = Date.parse("2026-11-10T00:00:00.000Z");
    const rows = [
      makePayment("a", "2026-11-09T23:00:00.000Z"),
      makePayment("b", new Date(indexedMs).toISOString()),
    ];
    expect(runReceipts(rows, new Date(indexedMs + SETTLE_MS - 1))).toEqual([]);
    const settled = runReceipts(rows, new Date(indexedMs + SETTLE_MS));
    expect(settled).toHaveLength(1);
    expect(settled[0]?.anchor).toBe("vault-demo-2026-11");
  });

  it(`preserves an already published receipt even when a row carries an invalid indexedAt (${citation})`, () => {
    const firstNow = new Date("2026-11-10T01:00:00.000Z");
    const published = runReceipts([makePayment("a", "2026-11-10T00:00:00.000Z")], firstNow);
    expect(published).toHaveLength(1);
    const rebuilt = runReceipts(
      [makePayment("a", "2026-11-10T00:00:00.000Z"), makePayment("b", "bad-timestamp")],
      new Date("2026-11-10T02:00:00.000Z"),
      { previous: published },
    );
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0]?.anchor).toBe(published[0]?.anchor);
  });
});
