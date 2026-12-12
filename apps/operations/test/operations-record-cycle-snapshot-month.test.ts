// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycleSnapshot } from "../src/release/record/agg.ts";

const citation =
  'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("cycle snapshot calendar counts", () => {
  it(`counts an entry in the UTC month it happened, not the month it spells (${citation})`, () => {
    const out = aggregateCycleSnapshot(
      {
        ledger: [
          // 00:30 at +02:00 on Nov 1 is Oct 31 in UTC.
          { category: "merged-pull-request", occurredAt: "2026-11-01T00:30:00+02:00" },
          // 23:30 at -02:00 on Nov 30 is Dec 1 in UTC.
          { category: "merged-pull-request", occurredAt: "2026-11-30T23:30:00-02:00" },
          { category: "merged-pull-request", occurredAt: "2026-11-15T12:00:00.000Z" },
          { category: "substantive-review", occurredAt: "2026-11-15T12:00:00.000Z" },
        ],
      },
      "2026-11",
    );
    expect(out.merged).toBe(3);
    expect(out.calendarMerged).toBe(1);
    expect(out.calendarReviews).toBe(1);
  });

  it(`counts no calendar month for an entry that names no real instant (${citation})`, () => {
    const out = aggregateCycleSnapshot(
      {
        ledger: [
          { category: "merged-pull-request", occurredAt: "2026-11-99T00:00:00Z" },
          { category: "merged-pull-request", occurredAt: "2026-11" },
          { category: "merged-pull-request", occurredAt: "2026-11-15T12:00:00" },
        ],
      },
      "2026-11",
    );
    expect(out.merged).toBe(3);
    expect(out.calendarMerged).toBe(0);
  });
});
