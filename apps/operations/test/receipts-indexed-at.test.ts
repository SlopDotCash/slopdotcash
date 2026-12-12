// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { feeOn, payment, receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const citation =
  'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const asset = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

function row(id: string, indexedAt: string): VaultPayment {
  const parsed = payment({
    id,
    projectId: "feed",
    network: "base-mainnet",
    contributionMonth: "2026-10",
    assetAddress: asset,
    assetDecimals: 6,
    netBase: "100000000",
    transactionId: `0x${id.repeat(64)}`,
    indexedAt,
  });
  if (parsed === null) throw new Error(`payment ${id} refused`);
  return parsed;
}

describe("receipt payment indexedAt", () => {
  it(`orders sent times by instant, not by spelling (${citation})`, () => {
    // 01:00 at +02:00 is 23:00Z the day before, earlier than 00:30Z, although
    // its text sorts after it.
    const payments = [row("a", "2026-11-02T01:00:00+02:00"), row("b", "2026-11-02T00:30:00.000Z")];
    const items = receiptsFrom({
      payments,
      recipients: new Map(payments.map((p, index) => [p.id, { actor: String(55_551 + index), login: `user${index}` }])),
      projects: new Map([
        ["feed", { id: "feed", name: "Feed", steward: { github: { type: "User", actorId: "99999" } } }],
      ]),
      totals: new Map([
        [
          `feed|base-mainnet|${asset}`,
          { paid: 200_000_000n, fees: 2n * feeOn(100_000_000n, "2026-10"), reserved: 0n },
        ],
      ]),
      confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
      previous: [],
      now: new Date("2026-11-10T00:00:00.000Z"),
      teamIds: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.firstSentAt).toBe("2026-11-01T23:00:00.000Z");
    expect(items[0]?.lastSentAt).toBe("2026-11-02T00:30:00.000Z");
  });

  it(`accepts sub-millisecond and lowercase ISO spellings (${citation})`, () => {
    expect(row("c", "2026-11-02T00:30:00.123456Z").indexedAt).toBe("2026-11-02T00:30:00.123Z");
    expect(row("d", "2026-11-02t00:30:00z").indexedAt).toBe("2026-11-02T00:30:00.000Z");
  });

  it(`refuses an indexedAt that is not a real zoned instant (${citation})`, () => {
    for (const indexedAt of [
      "2026-02-30T00:00:00.000Z",
      "2026-11-02T24:00:00Z",
      "2026-11-02T00:30:00",
      "11/02/2026",
      "2026-11-02T00:30:00+15:00",
    ]) {
      expect(payment({
        id: "a",
        projectId: "feed",
        network: "base-mainnet",
        contributionMonth: "2026-10",
        assetAddress: asset,
        assetDecimals: 6,
        netBase: "100000000",
        transactionId: `0x${"a".repeat(64)}`,
        indexedAt,
      })).toBeNull();
    }
  });
});
